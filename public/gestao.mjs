export const number = value => Number(value || 0);
export const round = n => Math.sign(n) * Math.round((Math.abs(n) + 1e-10) * 100) / 100;
export const money = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'}).format;
export const num = new Intl.NumberFormat('pt-BR', {maximumFractionDigits:4}).format;
export const date = value => value ? (new Date(value)).toLocaleString('pt-BR', {dateStyle:'short', timeStyle:'short'}) : '';
export const dataRows = (snapshot, key) => Object.values(snapshot.dados[key] || {});
export const displayStatus = row => {
  const values = [row['Situação entrega'], row['Situação']].map(value => (value || '').toUpperCase());
  return values.includes('DEVOLVIDA') ? 'DEVOLVIDA' : values.includes('CANCELADA') ? 'CANCELADA' : 'ENTREGUE';
};
export const isProduct = p => String(p.detalhes?.Confirmado ?? 'false').toLowerCase() === 'true';
export const shopeeField = 'Simulação Shopee';
export const emptyShopee = {Percent:0, Fixed:0, Margin:0, ManualPrice:0};
export function shopeeConfig(product) {
  const raw = product?.detalhes?.[shopeeField];
  return raw ? {...emptyShopee, ...JSON.parse(raw)} : null;
}

export function shopeeCalc(product, settings) {
  const {Percent, Fixed, Margin, ManualPrice} = settings;
  if ([Percent, Fixed, Margin, ManualPrice].some(x => !Number.isFinite(x) || x < 0) || Percent + Margin >= 100)
    throw new Error('A soma da taxa percentual e da margem deve ser menor que 100%.');
  const cost = number(product.detalhes?.Custo);
  const packaging = number(product.detalhes?.['Embalagem unitária']);
  const other = number(product.detalhes?.['Outros custos unitários']);
  const totalCost = cost + packaging + other;
  const suggested = Math.ceil((totalCost + Fixed) * 100 / (1 - (Percent + Margin)/100) - 1e-8) / 100;
  const price = ManualPrice || suggested;
  const fee = round(price * Percent / 100 + Fixed);
  const received = round(price - fee);
  return {cost, packaging, other, suggested, price, fee, received, profit:round(received - totalCost)};
}

export function decimal(input, {
  digits = 2, max = 100000000, label = 'valor',
} = {}) {
  const value = String(input ?? '').trim() || '0';
  if (!/^\d+(?:[.,]\d+)?$/.test(value) || (value.split(/[.,]/)[1] || '').length > digits ||
      Number(value.replace(',', '.')) > max)
    throw new Error('Confira o campo ' + label + '.');
  return Number(value.replace(',', '.'));
}

export function dateLocal(now = new Date()) {
  const clock = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit'}).format(now);
  return clock.replace(' ', 'T') + '-03:00';
}

function next(entries) {
  const id = Object.keys(entries).reduce((acc, key) => /^\d+$/.test(key) ? Math.max(acc, Number(key)) : acc, 0) + 1;
  if (id > 2147483647) throw new Error('O limite de códigos foi atingido.');
  return String(id);
}

function addRow(data, table, values) {
  const entries = data[table] ||= {};
  const Id = next(entries);
  entries[Id] = {Id, ...values};
  return Id;
}

function different(actual, base, desired, key) {
  if (String(actual ?? '') !== String(base ?? '') && String(actual ?? '') !== String(desired ?? ''))
    throw new Error('O campo ' + key + ' mudou em outro dispositivo. Reabra o cadastro para revisar.');
}

export function updateProduct(snapshot, code, baseline, draft) {
  const products = structuredClone(snapshot.produtos);
  const previous = code ? products[code] : null;
  if (code && !previous) throw new Error('O produto foi removido do catálogo.');
  const id = code || next(products);
  const detail = {...previous?.detalhes};
  let changed = !previous;
  for (const key of Object.keys(draft.detalhes)) {
    const before = baseline?.detalhes?.[key] ?? '';
    const desired = draft.detalhes[key];
    if (String(before) === desired && previous) continue;
    different(detail[key], before, desired, key);
    changed ||= String(detail[key] ?? '') !== desired;
    detail[key] = desired;
  }
  let name = previous?.nome ?? '';
  let price = previous?.preco ?? '';
  if (draft.nome !== baseline?.nome) {
    different(name, baseline?.nome, draft.nome, 'Nome'); name = draft.nome;
  }
  if (draft.preco !== baseline?.preco) {
    different(price, baseline?.preco, draft.preco, 'Preço'); price = draft.preco;
  }
  if (!previous) {
    detail.Cadastro = dateLocal();
    detail.Confirmado = 'true';
    detail['Precificação automática'] = 'Não';
    detail['Taxa padrão'] = 'Dinheiro';
    detail.Unidade ||= 'UN';
  } else if (price !== previous.preco) {
    detail['Precificação automática'] = 'Não';
  }
  if (!changed && previous?.nome === name && previous?.preco === price) return {};
  products[id] = {...previous, nome:name, preco:price, detalhes:detail};
  const delta = number(detail.Estoque) - number(previous?.detalhes?.Estoque);
  if (!delta) return {produtos:products};
  const dados = structuredClone(snapshot.dados);
  addRow(dados, 'Movimentos', {
    Data:dateLocal(), Produto:id, Código:id, Nome:name, Quantidade:String(delta),
    Tipo:previous ? 'Ajuste' : 'Inicial',
    Observações:previous ? 'Ajuste de estoque pelo Videira no iPhone' : 'Cadastro pelo Videira no iPhone',
  });
  return {produtos:products, dados};
}

export function updateClient(snapshot, code, baseline, draft) {
  const dados = structuredClone(snapshot.dados);
  if (!code) {
    addRow(dados, 'Clientes', draft);
    return {dados};
  }
  const row = dados.Clientes?.[code];
  if (!row) throw new Error('O cliente foi removido do cadastro.');
  let changed = false;
  for (const [key,value] of Object.entries(draft)) {
    if ((baseline[key] ?? '') === value) continue;
    different(row[key], baseline[key], value, key);
    changed ||= row[key] !== value;
    row[key] = value;
  }
  return changed ? {dados} : {};
}

export function moveStock(snapshot, code, type, quantity, note, operationId) {
  const product = snapshot.produtos[code];
  if (!product || !isProduct(product)) throw new Error('Produto indisponível no catálogo.');
  if (!['Entrada','Saída'].includes(type) || !Number.isSafeInteger(quantity) || quantity < 1)
    throw new Error('Informe uma quantidade inteira maior que zero.');
  if (operationId && dataRows(snapshot,'Movimentos').some(row => row['Operação mobile'] === operationId)) return {};
  const delta = type === 'Entrada' ? quantity : -quantity;
  const balance = number(product.detalhes.Estoque) + delta;
  if (balance < 0) throw new Error('O estoque atual não cobre esta saída.');
  if (balance > 10000000) throw new Error('O estoque excede a quantidade permitida.');
  const produtos = structuredClone(snapshot.produtos);
  const dados = structuredClone(snapshot.dados);
  produtos[code].detalhes.Estoque = String(balance);
  addRow(dados,'Movimentos',{
    Data:dateLocal(), Produto:code, Código:code, Nome:product.nome, Quantidade:String(delta),
    Tipo:type, Observações:note, 'Operação mobile':operationId,
  });
  return {produtos,dados};
}

export function updateShopee(snapshot, selections, settings) {
  const products = structuredClone(snapshot.produtos);
  const serialized = settings ? JSON.stringify(settings) : '';
  let changed = false;
  for (const {code, before} of selections) {
    const product = products[code];
    if (!product) throw new Error('Um produto mudou em outro dispositivo.');
    if (settings) shopeeCalc(product, settings);
    product.detalhes ??= {};
    different(product.detalhes[shopeeField], before, serialized, 'Simulação Shopee');
    changed ||= (product.detalhes[shopeeField] ?? '') !== serialized;
    product.detalhes[shopeeField] = serialized;
  }
  return changed ? {produtos:products} : {};
}

export function deliverSale(snapshot, code) {
  const dados = structuredClone(snapshot.dados);
  const sale = dados.Vendas?.[code];
  if (!sale || sale['Situação'] !== 'Concluída') throw new Error('Esta venda está encerrada.');
  if (sale['Situação entrega'] === 'Entregue') return {};
  sale['Situação entrega'] = 'Entregue';
  return {dados};
}

const starts = (value, prefix) => value.toLowerCase().startsWith(prefix);
const same = (a,b) => (a || '').toLocaleLowerCase('pt-BR') === (b || '').toLocaleLowerCase('pt-BR');
const free = name => ['PIX', 'Dinheiro', 'À PRAZO'].some(value => same(value,name));
const installments = rate => Math.max(1, number(rate?.Parcelas), Number(rate?.Modalidade?.match(/\b([1-9][0-9]?)\s*x\b/i)?.[1] || 0));
const ratePercent = rate => String(rate?.Detalhada).toLowerCase() === 'true' ?
  number(rate['Gateway %']) + number(rate['Shopify %']) : number(rate?.Percentual);
const company = snapshot => dataRows(snapshot,'Empresa')[0] || {};

export function paymentModes(snapshot) {
  const shop = company(snapshot);
  const store = shop['Stone até 3x da loja'] === 'Sim';
  const defaults = shop['Taxas Shopify separadas'] === 'Sim' ? ['PIX','PIX SITE','Dinheiro']
    : shop['Stripe Shopify configurado'] === 'Sim' ? [] : ['Dinheiro','Pix'];
  const modes = dataRows(snapshot,'Taxas').filter(row => !store ||
    (String(row.Arquivada).toLowerCase() !== 'true' && installments(row) <= 3)).map(row => row.Modalidade);
  return [...new Map([...defaults, ...modes].filter(Boolean).map(mode => [mode.toLowerCase(),mode])).values()];
}

function chargeFor(snapshot, mode, amount) {
  if (!paymentModes(snapshot).some(payment => same(payment,mode))) throw new Error('A forma de pagamento mudou.');
  const all = dataRows(snapshot,'Taxas');
  const rate = all.find(row => same(row.Modalidade,mode));
  const store = company(snapshot)['Stone até 3x da loja'] === 'Sim';
  const parts = (name, config) => {
    if (!amount || free(name)) return {gateway:0, shopify:0, fixed:0};
    if (!config) throw new Error('Cadastre a taxa desta modalidade no Videira.');
    return String(config.Detalhada).toLowerCase() === 'true'
      ? {gateway:round(amount * number(config['Gateway %']) / 100), shopify:round(amount * number(config['Shopify %']) / 100), fixed:number(config['Fixa por pagamento R$'])}
      : {gateway:round(amount * ratePercent(config) / 100), shopify:0, fixed:0};
  };
  const count = installments(rate);
  const percent = free(mode) ? 0 : ratePercent(rate);
  if (starts(mode,'crédito') && percent <= 0) throw new Error('Confirme a taxa dessa modalidade no Videira.');
  let interest = 0;
  let paidWith = rate;
  if (!store && amount && count > 1) {
    let cash = rate['Modalidade à vista']?.trim() || '';
    if (!cash) {
      cash = mode.replace(/\b[1-9][0-9]?\s*x\b/i,'1x').replace(' com juros',' sem juros');
      if (cash === mode && starts(mode,'crédito')) cash = 'Crédito à vista';
    }
    paidWith = all.find(row => same(row.Modalidade,cash));
    if (!paidWith || installments(paidWith) !== 1) throw new Error('Configure a modalidade à vista no Videira.');
    if ([percent,ratePercent(paidWith)].some(value => value < 0 || value >= 100)) throw new Error('Confira os percentuais da maquininha.');
    interest = round(amount * Math.max(0,percent - ratePercent(paidWith)) / 100);
  } else if (!store && amount && (String(rate?.['Repasse adicional']).toLowerCase() === 'true' || /parcelado/i.test(mode))) {
    throw new Error('Configure a quantidade de parcelas no Videira.');
  }
  const {gateway,shopify,fixed} = parts(paidWith?.Modalidade || mode,paidWith);
  return {count, percent, gateway, shopify, fixed, interest, total:round(amount + interest),
    merchant:round(gateway + shopify + fixed)};
}

function liters(product, quantity) {
  const d = product.detalhes;
  const desc = product.nome + ' ' + (d.Grupo || '');
  if (/\b(?:sem\s+[aá]lcool|zero\s+[aá]lcool|desalcoolizad[oa]s?\b|0[,.]0+\s*%|sucos?\b|[aá]guas?\b)/i.test(desc)) return 0;
  const beverage = /\b(?:vinhos?|espumantes?|frisantes?|sangrias?|sidras?|cervejas?|destilados?|licores?)\b/i.test(desc) ||
    ['tinto','branco','rose','laranja'].includes((d['Família'] || '').normalize('NFD').replace(/\p{M}/gu,'').replace(/^\d+\s*[-•:]\s*/, '').toLowerCase()) ||
    d.Subgrupo || d['Observações']?.startsWith('Importado do portfólio Duquintal');
  return beverage ? quantity * number(d['Volume ml']) / 1000 : 0;
}

function cash(snapshotData, sale, amount, deposit, when) {
  const latest = Object.values(snapshotData.Caixas || {}).sort((a,b) => String(b.Abertura).localeCompare(String(a.Abertura)))[0];
  if (!latest || (latest.Fechamento && !latest.Fechamento.startsWith('0001')) || !amount) return;
  addRow(snapshotData,'Movimentos caixa',{
    Caixa:latest.Id, Data:when, Tipo:deposit?'Entrada':'Saída',
    Descrição:(deposit?'Venda nº ':'Estorno da venda nº ') + sale, Valor:String(amount),
    Origem:deposit?'Venda':'Estorno', Referência:sale,
  });
}

function movement(dados, code, product, quantity, type, reference, when) {
  addRow(dados,'Movimentos',{Data:when, Produto:code, Código:code, Nome:product.nome, Quantidade:String(quantity), Tipo:type,
    Observações:'Venda nº ' + reference});
}

export function saleAmounts(snapshot, lines, mode, freight) {
  if (!lines.length) throw new Error('Adicione ao menos um produto.');
  let revenue = 0, cost = 0, packaging = 0, extra = 0, volume = 0;
  const items = [];
  const accumulated = new Map();
  for (const line of lines) {
    const p = snapshot.produtos[line.code];
    if (!p || !isProduct(p) || p.detalhes.Ativo !== 'Sim')
      throw new Error('Produto indisponível. Atualize a lista.');
    if (line.baselinePrice !== p.preco) throw new Error('O preço de ' + p.nome + ' mudou. Remova e adicione o item novamente.');
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.discount < 0 || line.discount > 100)
      throw new Error('Confira a quantidade e o desconto.');
    const sold = line.quantity + (accumulated.get(line.code) || 0);
    if (sold > number(p.detalhes.Estoque)) throw new Error('Estoque insuficiente de ' + p.nome + '.');
    accumulated.set(line.code,sold);
    const unit = round(number(p.preco) * (1 - line.discount / 100));
    const total = round(unit * line.quantity);
    const packagingUnit = number(p.detalhes['Embalagem unitária']);
    const costUnit = number(p.detalhes.Custo);
    const extraLine = round(line.quantity * number(p.detalhes['Outros custos unitários']) + total * number(p.detalhes['Despesa variável %']) / 100);
    revenue = round(revenue + total);
    cost = round(cost + round(line.quantity * costUnit));
    packaging = round(packaging + round(line.quantity * packagingUnit));
    extra = round(extra + extraLine);
    volume += liters(p,line.quantity);
    items.push({code:line.code, p, quantity:line.quantity, discount:line.discount, unit, total, costUnit, packagingUnit, extraLine});
  }
  const base = round(revenue + freight);
  const charge = chargeFor(snapshot,mode,base);
  return {revenue, base, cost, packaging, extra, volume, charge, items};
}

export function registerSale(snapshot, draft) {
  if (draft.operationId && dataRows(snapshot,'Vendas').some(row => row['Operação mobile'] === draft.operationId)) return {};
  const produtos = structuredClone(snapshot.produtos);
  const dados = structuredClone(snapshot.dados);
  const customer = draft.client ? dados.Clientes?.[draft.client] : null;
  if (draft.client && !customer) throw new Error('Cliente indisponível. Atualize a lista.');
  const {base,cost,packaging,extra,volume,charge,items} = saleAmounts(snapshot,draft.lines,draft.mode,draft.freight);
  const when = dateLocal();
  const Id = next(dados.Vendas || {});
  const note = String(Math.max(Number(Id), 1 + Math.max(0,...dataRows(snapshot,'Vendas').map(row => number(row['Número da nota'])))));
  for (const {code,p,quantity,discount,unit,total,costUnit,packagingUnit,extraLine} of items) {
    const detail = produtos[code].detalhes;
    detail.Estoque = String(number(detail.Estoque) - quantity);
    addRow(dados,'Itens',{Venda:Id, Produto:code, Código:code, Nome:p.nome, Quantidade:String(quantity), Preço:String(unit),
      Custo:String(costUnit), Total:String(total), 'Embalagem unitária':String(packagingUnit),'Outras despesas':String(extraLine),
      'Preço original':p.preco, 'Desconto %':String(discount)});
    movement(dados,code,p,-quantity,'Venda',Id,when);
  }
  const totalFee = round(charge.merchant + charge.interest);
  addRow(dados,'Vendas',{
    Data:when, Cliente:customer?.Nome || 'Consumidor', Pagamento:draft.mode, 'Taxa %':String(charge.percent),
    Total:String(charge.total), Custo:String(cost), Embalagem:String(packaging), 'Taxa R$':String(totalFee),
    Resultado:String(round(charge.total - cost - packaging - totalFee - extra)), 'Situação':'Concluída',
    'Outras despesas':String(extra), 'Base sem juros R$':String(base), 'Juros R$':String(charge.interest),
    Parcelas:String(charge.count), 'Taxa da loja R$':String(charge.merchant), 'Gateway R$':String(round(charge.gateway + charge.interest)),
    'Shopify R$':String(charge.shopify), 'Fixa pagamento R$':String(charge.fixed),
    'Litros alcoólicos':String(Math.round(volume * 100000)/100000), 'Número da nota':note, 'Código cliente':draft.client || '0',
    'Entrega R$':String(draft.freight), 'Observações da venda':draft.observations, 'Endereço entrega':draft.address,
    'CEP entrega':draft.cep, 'Cidade entrega':draft.city, 'UF entrega':draft.state,
    'Operação mobile':draft.operationId,
    Recebimento:same(draft.mode,'À PRAZO')?'Pendente':'',
  });
  if (same(draft.mode,'Dinheiro')) cash(dados,Id,charge.total,true,when);
  return {produtos,dados};
}

export function reverseSale(snapshot, code, returned) {
  const dados = structuredClone(snapshot.dados);
  const produtos = structuredClone(snapshot.produtos);
  const sale = dados.Vendas?.[code];
  if (!sale || sale['Situação'] !== 'Concluída') throw new Error('Esta venda já está encerrada.');
  const items = dataRows(snapshot,'Itens').filter(row => row.Venda === code);
  if (!items.length) throw new Error('Venda sem itens para repor.');
  const when = dateLocal();
  for (const item of items) {
    const p = produtos[item.Produto] || produtos[item.Código];
    if (!p?.detalhes) throw new Error('Produto indisponível para reposição. Confira o cadastro no PC.');
    const productCode = produtos[item.Produto] ? item.Produto : item.Código;
    const amount = number(item.Quantidade);
    p.detalhes.Estoque = String(number(p.detalhes.Estoque) + amount);
    movement(dados,productCode,p,amount,returned?'Devolução':'Cancelamento',code,when);
  }
  if (dataRows(snapshot,'Movimentos caixa').some(row => row.Origem === 'Venda' && row.Referência === code))
    cash(dados,code,number(sale.Total),false,when);
  sale['Situação'] = 'Cancelada';
  sale['Situação entrega'] = returned ? 'Devolvida' : 'Cancelada';
  return {produtos,dados};
}

export function settleSale(snapshot, code) {
  const dados = structuredClone(snapshot.dados);
  const row = dados.Vendas?.[code];
  if (!row || row['Situação'] !== 'Concluída' || !same(row.Pagamento,'À PRAZO') || row.Recebimento === 'PAGO')
    throw new Error('Selecione uma venda a prazo pendente.');
  row.Recebimento = 'PAGO';
  row['Recebido em'] = dateLocal().slice(0,10) + 'T00:00:00-03:00';
  return {dados};
}
