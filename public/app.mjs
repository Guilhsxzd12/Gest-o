import {signIn, restore, logout, readCatalog, saveCatalog} from './supabase.mjs';
import {
  money, num, number, round, date, decimal, dataRows, displayStatus, isProduct, emptyShopee, shopeeField,
  shopeeCalc, shopeeConfig, updateProduct, updateClient, updateShopee, paymentModes, saleAmounts, registerSale,
  reverseSale, deliverSale, settleSale,
} from './gestao.mjs';

const $ = selector => document.querySelector(selector);
const workspace = $('#workspace');
const editor = $('#editor');
const pages = {
  inicio:'Início', produtos:'Pesquisa de Produtos', clientes:'Cadastro de Clientes', vendas:'Gerenciamento de notas de venda',
  shopee:'SHOPEE • Simulador de preços', empresa:'Dados da empresa',
};
let snapshot;
let syncing;
let saving = false;
let active = 'inicio';
const filter = {};
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[ch]);
const sortText = (a,b) => String(a).localeCompare(String(b),'pt-BR',{sensitivity:'base',numeric:true});
const match = (query, ...values) => {
  const clean = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  return values.some(value => clean(value).includes(clean(query.trim())));
};
const feature = (key, caption, style = '') => `<button class="${style}" type="button" data-action="${key}">${esc(caption)}</button>`;
const statusTag = value => `<span class="status" data-state="${esc(value)}">${esc(value)}</span>`;
const company = () => dataRows(snapshot,'Empresa')[0] || {};
const products = () => Object.entries(snapshot.produtos).filter(([,p]) => isProduct(p))
  .sort((a,b) => sortText(a[0],b[0]));
const clients = () => dataRows(snapshot,'Clientes').sort((a,b) => sortText(a.Nome,b.Nome));
const sales = () => dataRows(snapshot,'Vendas').sort((a,b) => number(b.Id) - number(a.Id));
const code = row => String(row['Número da nota'] || row.Id).padStart(6,'0');
const currentDate = () => new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});

function report(text, error = false) {
  const node = $('#connection');
  node.textContent = text;
  node.classList.toggle('message',error);
}

function loginView() {
  snapshot = undefined;
  workspace.replaceChildren();
  $('#system').hidden = true;
  $('#login').hidden = false;
  $('#password').value = '';
}

function showSystem() {
  $('#login').hidden = true;
  $('#system').hidden = false;
  render();
}

async function pull() {
  if (saving || syncing) return syncing;
  report('Sincronizando…');
  syncing = (async () => {
    try {
      const fresh = await readCatalog();
      const changed = !snapshot || fresh.revisao > snapshot.revisao;
      if (changed && !saving) snapshot = fresh;
      if ($('#system').hidden) showSystem();
      else if (changed && !editor.open && !saving) render();
      report('Sincronizado às ' + currentDate());
    } catch (error) {
      if ($('#system').hidden) throw error;
      if (snapshot) report(error.message, true);
    }
  })().finally(() => { syncing = undefined; });
  return syncing;
}

async function save(change) {
  saving = true;
  report('Salvando online…');
  try {
    await syncing;
    snapshot = await saveCatalog(change);
    report('Salvo online às ' + currentDate());
  } catch (error) {
    report(error.message,true);
    throw error;
  } finally {
    saving = false;
  }
}

function loginMessage(text) {
  $('#login-message').textContent = text;
  $('#login-message').hidden = !text;
}

$('#credentials').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  loginMessage('');
  try {
    await signIn($('#user').value,$('#password').value);
    await pull();
    $('#password').value = '';
  } catch (error) { loginMessage(error.message); }
  finally { button.disabled = false; }
});

$('#logout').addEventListener('click', () => {
  const exit = () => { logout(); loginView(); loginMessage(''); };
  if (syncing) syncing.finally(exit);
  else exit();
});

$('#sync').addEventListener('click', pull);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && snapshot && !editor.open) void pull();
});
setInterval(() => {
  if (!document.hidden && snapshot && !editor.open) void pull();
}, 8000);

function route(next) {
  active = Object.hasOwn(pages,next) ? next : 'inicio';
  if (location.hash.slice(1) !== active) history.pushState(null,'','#' + active);
  if (snapshot) render();
}
window.addEventListener('popstate', () => route(location.hash.slice(1)));
$('#nav').addEventListener('click', event => {
  const button = event.target.closest('[data-page]');
  if (button) route(button.dataset.page);
});

function screen(content) {
  workspace.innerHTML = `<section class="screen"><header class="title-strip"><h2>${esc(pages[active])}</h2></header>${content}</section>`;
}

function search(value) {
  return `<label class="search">Pesquisar<input id="search" type="search" value="${esc(value)}" autocomplete="off"></label>`;
}
function table(headers, rows, empty) {
  return rows.length ? `<div class="table-scroll"><table><thead><tr>${headers.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('')}</tbody></table></div>` : `<div class="table-scroll"><p class="empty">${esc(empty)}</p></div>`;
}
const info = cells => `<div class="info">${cells.map(([label,value]) => `<div><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`).join('')}</div>`;

function render() {
  for (const button of $('#nav').querySelectorAll('button')) {
    if (button.dataset.page === active) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  const view = {inicio:home, produtos:productsPage, clientes:clientsPage, vendas:salesPage, shopee:shopeePage, empresa:companyPage};
  view[active]();
}

function home() {
  const name = company()['Nome fantasia'] || 'Videira Vinhoteca';
  workspace.innerHTML = `<section class="screen wallpaper"><header class="title-strip"><h2>${esc(name)}</h2></header>
  <div class="home-inner">
    <fieldset class="company"><legend>Empresa</legend>${info([['Produtos',products().length],['Clientes',clients().length],['Vendas',sales().length]])}</fieldset>
    <fieldset class="quick"><legend>Menu Rápido</legend><div class="quick-buttons">
      ${Object.entries({produtos:'Produtos',clientes:'Clientes',vendas:'Vendas',nova:'Nova venda',shopee:'Shopee',empresa:'Empresa'})
        .map(([id,label]) => feature(id === 'nova' ? 'sale-new' : 'go:' + id,label)).join('')}
    </div></fieldset>
  </div></section>`;
}

function filteredPage(actions, renderRows, options = '') {
  const state = filter[active] ||= {term:'', state:''};
  screen(`<div class="content"><div class="toolbar">${search(state.term)}${options}${actions}</div><div id="rows"></div></div>`);
  const refresh = () => { $('#rows').innerHTML = renderRows(state); };
  $('#search').addEventListener('input', event => { state.term = event.target.value; refresh(); });
  const select = $('#state-filter');
  if (select) {
    select.value = state.state;
    select.addEventListener('change', event => { state.state = event.target.value; refresh(); });
  }
  refresh();
}

function productsPage() {
  filteredPage(feature('product-new','Novo produto','primary'), ({term}) =>
    table(['Código','Descrição','Estoque','Preço','Situação'], products()
      .filter(([id,p]) => match(term,id,p.nome,p.detalhes.EAN,p.detalhes.NCM))
      .map(([id,p]) => {
        const status = p.detalhes.Ativo === 'Sim' && number(p.detalhes.Estoque) > 0 ? 'ATIVO' : 'INATIVO';
        return `<tr tabindex="0" data-action="product:${esc(id)}"><td>${esc(id)}</td><td class="name">${esc(p.nome)}</td>
        <td class="right">${num(number(p.detalhes.Estoque))}</td><td class="right">${money(number(p.preco))}</td><td>${statusTag(status)}</td></tr>`;
      }), 'Nenhum produto encontrado.'));
}
function clientsPage() {
  filteredPage(feature('client-new','Novo cliente','primary'), ({term}) =>
    table(['Código','Nome','Telefone'], clients().filter(c => match(term,c.Id,c.Nome,c.Telefone,c.Email))
      .map(c => `<tr tabindex="0" data-action="client:${esc(c.Id)}"><td>${esc(c.Id)}</td><td class="name">${esc(c.Nome)}</td><td>${esc(c.Telefone)}</td></tr>`),
    'Nenhum cliente encontrado.'));
}
function salesPage() {
  const options = `<label>Situação<select id="state-filter" aria-label="Situação da venda">
    ${[['','Todas'],['CANCELADA','CANCELADA'],['DEVOLVIDA','DEVOLVIDA'],['ENTREGUE','ENTREGUE']]
      .map(([id,name]) => `<option value="${id}">${name}</option>`).join('')}
    </select></label>`;
  filteredPage(feature('sale-new','Nova venda','primary'),({term,state}) =>
    table(['Nº da nota','Cliente','Total','Situação','Data'], sales().filter(s =>
      (!state || displayStatus(s) === state) && match(term,code(s),s.Cliente,s.Pagamento,s.Recebimento))
      .map(s => `<tr tabindex="0" data-action="sale:${esc(s.Id)}"><td>${esc(code(s))}</td><td class="name">${esc(s.Cliente)}</td>
      <td class="right">${money(number(s.Total))}</td><td>${statusTag(displayStatus(s))}</td><td>${esc(date(s.Data))}</td></tr>`), 'Nenhuma nota encontrada.'), options);
}
function shopeePage() {
  filteredPage(feature('shopee-add','Adicionar produtos','primary'), ({term}) =>
    table(['Produto','Preço sugerido','A receber','Taxa','Custo','Embalagem','Lucro estimado'],
      products().filter(([id,p]) => shopeeConfig(p) && match(term,id,p.nome)).map(([id,p]) => {
        const value = shopeeCalc(p,shopeeConfig(p));
        return `<tr tabindex="0" data-action="shopee:${esc(id)}"><td class="name"><span class="subtitle">${esc(id)}</span>${esc(p.nome)}</td>
          ${[value.suggested,value.received,value.fee,value.cost,value.packaging,value.profit].map(n => `<td class="right">${money(n)}</td>`).join('')}</tr>`;
      }), 'Adicione produtos para iniciar a simulação.'));
}
function companyPage() {
  const c = company();
  screen(`<div class="content">${info(['Nome fantasia','Razão social','CNPJ','Telefone','Email','Endereço','Cidade','UF']
    .map(key => [key,c[key] || '—']))}</div>`);
}

function field(label,key,value='',properties='') {
  return `<label>${esc(label)}<input name="${key}" value="${esc(value)}" ${properties}></label>`;
}
const amount = (label,key,value='') => field(label,key,value,'inputmode="decimal" maxlength="16"');
const optionsFor = pairs => pairs.map(([value,name]) => `<option value="${esc(value)}">${esc(name)}</option>`).join('');
function select(label,key,pairs) { return `<label>${esc(label)}<select name="${key}" aria-label="${esc(label)}">${optionsFor(pairs)}</select></label>`; }
function textarea(label,key,value='') { return `<label>${esc(label)}<textarea name="${key}" maxlength="400">${esc(value)}</textarea></label>`; }
const draftText = (form,key) => String(form.get(key) ?? '').trim();
const quantity = (val,label) => decimal(val,{digits:0,max:10000000,label});

function openEditor(title, markup, submit, caption = 'Salvar', actions = '') {
  if (editor.open) editor.close();
  editor.innerHTML = `<form><header class="title-strip modal-title"><h2 id="dialog-title">${esc(title)}</h2></header>
    <div class="dialog-body vgroup">${markup}<p class="message" role="status" hidden></p></div>
    <div class="dialog-actions">${actions}<button type="button" data-close>Sair</button>
    ${submit ? `<button class="primary" type="submit">${esc(caption)}</button>` : ''}</div></form>`;
  editor.setAttribute('aria-labelledby','dialog-title');
  const form = editor.querySelector('form');
  const message = form.querySelector('.message');
  form.querySelector('[data-close]').addEventListener('click', () => editor.close());
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (!submit || saving) return;
    const buttons = [...form.querySelectorAll('button')];
    const data = new FormData(form);
    for (const button of buttons) button.disabled = true;
    message.hidden = true;
    try {
      const keep = await submit(data,form);
      if (!keep && editor.contains(form)) editor.close();
      if (!editor.open) render();
    } catch (error) {
      message.textContent = error.message;
      message.hidden = false;
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  });
  editor.showModal();
  return form;
}
editor.addEventListener('cancel', event => { if (saving) event.preventDefault(); });

function productEditor(id) {
  const before = id ? snapshot.produtos[id] : null;
  if (id && !before) return;
  const d = before?.detalhes || {};
  const numeric = (form,key,max,digits) => String(decimal(form.get(key),{label:key,max,digits}));
  const form = openEditor(id ? 'Produto ' + id : 'Novo produto', `
    ${field('Descrição','name',before?.nome,'required maxlength="220"')}
    <div class="two">${field('EAN','ean',d.EAN,'inputmode="numeric" maxlength="14"')}${field('NCM','ncm',d.NCM,'inputmode="numeric" maxlength="10"')}
    ${field('PIS','pis',d.PIS,'inputmode="numeric" maxlength="3"')}${amount('Estoque','stock',d.Estoque)}
    ${amount('Preço de venda (R$)','price',before?.preco)}${amount('Custo do produto (R$)','cost',d.Custo)}
    ${amount('Embalagem (R$)','pack',d['Embalagem unitária'])}${amount('Outros custos (R$)','other',d['Outros custos unitários'])}
    ${amount('Volume (ml)','ml',d['Volume ml'])}
    ${select('Situação','active',[['Sim','ATIVO'],['Não','INATIVO'],['Rever','REVER']])}</div>`,
    async values => {
      const name = draftText(values,'name');
      const ncm = draftText(values,'ncm').replaceAll('.','');
      const ean = draftText(values,'ean');
      if (!name) throw new Error('Informe a descrição.');
      if (ncm && !/^\d{8}$/.test(ncm)) throw new Error('Informe um NCM com 8 dígitos.');
      if (ean && !/^\d{1,14}$/.test(ean)) throw new Error('Use apenas números no EAN.');
      const attributes = {EAN:ean,NCM:ncm,PIS:draftText(values,'pis'),Estoque:String(quantity(values.get('stock'),'Estoque')),
        Custo:numeric(values,'cost',100000000,2), 'Embalagem unitária':numeric(values,'pack',1000000,4),
        'Outros custos unitários':numeric(values,'other',1000000,4),'Volume ml':numeric(values,'ml',10000000,3),Ativo:draftText(values,'active')};
      const price = numeric(values,'price',100000000,2);
      await save(current => updateProduct(current,id,before,{nome:name, preco:price,detalhes:attributes}));
    });
  form.elements.active.value = d.Ativo || 'Sim';
}

function clientEditor(id) {
  const before = id ? snapshot.dados.Clientes?.[id] : null;
  if (id && !before) return;
  openEditor(id ? 'Cliente ' + id : 'Novo cliente', `${field('Nome','Nome',before?.Nome,'required maxlength="200"')}
    ${field('Telefone','Telefone',before?.Telefone,'type="tel" maxlength="40"')}
    ${field('E-mail','Email',before?.Email,'type="email" maxlength="150"')}
    ${field('Endereço','Endereço',before?.Endereço,'maxlength="250"')}
    ${textarea('Observações','Observações',before?.Observações)}`, async values => {
    const item = Object.fromEntries([...values].map(([key,value]) => [key,value.trim()]));
    if (!item.Nome) throw new Error('Informe o nome.');
    await save(current => updateClient(current,id,before,item));
  });
}

function shopeePicker() {
  const available = products().filter(([,p]) => !shopeeConfig(p));
  const selected = new Set();
  const form = openEditor('Shopee • Selecionar produtos', `${field('Pesquisar produto','query','','type="search"')}
    <div id="selection-list"></div>`, async () => {
      if (!selected.size) throw new Error('Marque ao menos um produto.');
      shopeeEditor([...selected]);
      return true;
    }, 'Avançar');
  const list = form.querySelector('#selection-list');
  const refresh = () => {
    list.innerHTML = available.filter(([id,p]) => match(form.elements.query.value,id,p.nome))
      .map(([id,p]) => `<label class="check"><input type="checkbox" value="${esc(id)}"${selected.has(id)?' checked':''}> <span>${esc(id)} · ${esc(p.nome)}</span></label>`)
      .join('') || '<p class="empty">Nenhum produto disponível.</p>';
  };
  form.elements.query.addEventListener('input',refresh);
  list.addEventListener('change', event => {
    if (event.target.checked) selected.add(event.target.value);
    else selected.delete(event.target.value);
  });
  refresh();
}

function shopeeEditor(ids) {
  const selection = ids.map(id => ({code:id, before:snapshot.produtos[id].detalhes?.[shopeeField]}));
  const first = snapshot.produtos[ids[0]];
  const config = ids.length === 1 ? shopeeConfig(first) || emptyShopee : emptyShopee;
  const read = values => ({
    Percent:decimal(values.get('Percent'),{max:99.99,label:'Taxa Shopee'}),
    Fixed:decimal(values.get('Fixed'),{label:'Tarifa fixa'}),
    Margin:decimal(values.get('Margin'),{max:99.99,label:'Margem'}),
    ManualPrice:decimal(values.get('ManualPrice'),{label:'Preço manual'}),
  });
  const form = openEditor('Shopee • Condições da simulação', `
    <h3>${esc(ids.length === 1 ? first.nome : ids.length + ' produtos')}</h3><div class="two">
    ${amount('Taxa Shopee (%)','Percent',config.Percent)}${amount('Tarifa fixa por item (R$)','Fixed',config.Fixed)}
    ${amount('Margem sobre a venda (%)','Margin',config.Margin)}${amount('Preço manual (0 usa o sugerido)','ManualPrice',config.ManualPrice)}</div>
    <div id="shopee-values"></div>`, async values => {
    const settings = read(values);
    await save(current => updateShopee(current,selection,settings));
  }, 'Salvar', selection.some(entry => entry.before) ? feature('shopee-remove','Remover','danger') : '');
  const preview = () => {
    const target = form.querySelector('#shopee-values');
    try {
      const results = ids.map(id => shopeeCalc(snapshot.produtos[id],read(new FormData(form))));
      const range = key => {
        const values = results.map(result => result[key]);
        const low = Math.min(...values), high = Math.max(...values);
        return money(low) + (low === high ? '' : ' a ' + money(high));
      };
      target.innerHTML = info([['Preço sugerido',range('suggested')],['Preço usado',range('price')],['Taxa total',range('fee')],
        ['A receber',range('received')],['Custo do produto',range('cost')],['Embalagem',range('packaging')],['Outros custos',range('other')],
        ['Lucro estimado',range('profit')]]);
    } catch (error) { target.textContent = error.message; }
  };
  form.addEventListener('input',preview);
  preview();
  form.querySelector('[data-action="shopee-remove"]')?.addEventListener('click',() => confirmChange(
    'Remover simulação?', 'O preço de venda do seu catálogo continua igual.',
    current => updateShopee(current,selection,null)));
}

function saleEditor() {
  const available = products().filter(([,p]) => p.detalhes.Ativo === 'Sim' && number(p.detalhes.Estoque) > 0);
  const lookup = new Map(available);
  const payments = paymentModes(snapshot);
  const lines = [];
  const operationId = crypto.randomUUID();
  const form = openEditor('Lançamento de Venda', `
    <div class="two">${select('Cliente','client',[['','Consumidor'],...clients().map(c => [c.Id,c.Nome])])}
    ${select('Forma de pagamento','payment',payments.map(mode => [mode,mode]))}</div>
    <fieldset><legend>Produto</legend><div class="vgroup">
      ${field('Pesquisar produto','query','','type="search" autocomplete="off"')}
      ${select('Produto','product',available.map(([id,p])=>[id,id+' · '+p.nome]))}
      <div class="two">${field('Quantidade','quantity','1','inputmode="numeric" maxlength="7"')}${amount('Desconto (%)','discount','0')}</div>
      ${feature('line-add','Adicionar produto','primary')}</div></fieldset>
    <div id="cart"></div>
    <details><summary>Frete e entrega</summary><div class="vgroup">
      <div class="two">${amount('Frete (R$)','freight','0')}${field('CEP','cep','','inputmode="numeric" maxlength="9"')}</div>
      ${field('Endereço com número','address','','maxlength="230"')}
      <div class="two">${field('Cidade','city','','maxlength="80"')}${field('UF','state','','maxlength="2"')}</div>
    </div></details>
    ${textarea('Observações','observations')}
    <div id="sale-totals"></div>`, async values => {
    const freight = decimal(values.get('freight'),{label:'Frete',max:1000000});
    const cep = draftText(values,'cep');
    const state = draftText(values,'state').toUpperCase();
    if (cep && !/^\d{5}-?\d{3}$/.test(cep)) throw new Error('Informe um CEP com 8 dígitos.');
    if (state && !/^[A-Z]{2}$/.test(state)) throw new Error('Informe a UF com duas letras.');
    const draft = {operationId, lines:lines.slice(), client:draftText(values,'client'), mode:draftText(values,'payment'),
      freight, cep:cep.replace('-',''), state, city:draftText(values,'city'), address:draftText(values,'address'),
      observations:draftText(values,'observations')};
    await save(current => registerSale(current,draft));
    route('vendas');
  }, 'Salvar venda');

  const product = form.elements.product;
  const preferred = payments.find(mode => mode.toUpperCase() === 'PIX');
  if (preferred) form.elements.payment.value = preferred;
  form.elements.query.addEventListener('input', () => {
    product.innerHTML = optionsFor(available.filter(([id,p]) => match(form.elements.query.value,id,p.nome,p.detalhes.EAN))
      .map(([id,p])=>[id,id+' · '+p.nome]));
  });
  const paint = () => {
    const cart = form.querySelector('#cart');
    const totals = form.querySelector('#sale-totals');
    cart.innerHTML = table(['Produto','Qtd.','Total',''],lines.map((line,index) => {
      const p = lookup.get(line.code);
      const total = round(number(p.preco) * (1-line.discount/100)) * line.quantity;
      return `<tr><td class="name">${esc(p.nome)}</td><td class="right">${line.quantity}</td><td class="right">${money(total)}</td>
        <td>${feature('line-remove:'+index,'Remover')}</td></tr>`;
    }),'Nenhum produto adicionado.');
    if (!lines.length) { totals.replaceChildren(); return; }
    try {
      const freight = decimal(form.elements.freight.value,{label:'Frete',max:1000000});
      const total = saleAmounts(snapshot,lines,form.elements.payment.value,freight);
      totals.innerHTML = info([['Taxa da loja',money(total.charge.merchant)],['Frete',money(freight)],
        ['Litros alcoólicos',num(total.volume)],['Total',money(total.charge.total)]]);
    } catch (error) { totals.textContent = error.message; }
  };
  form.querySelector('[data-action="line-add"]').addEventListener('click', () => {
    const message = form.querySelector('.message');
    message.hidden = true;
    try {
      const code = product.value;
      const p = lookup.get(code);
      if (!p) throw new Error('Selecione um produto.');
      const line = {code, quantity:quantity(form.elements.quantity.value,'Quantidade'),
        discount:decimal(form.elements.discount.value,{label:'Desconto',max:100}),baselinePrice:p.preco};
      saleAmounts(snapshot,[...lines,line],form.elements.payment.value,
        decimal(form.elements.freight.value,{label:'Frete',max:1000000}));
      lines.push(line);
      form.elements.quantity.value = '1';
      form.elements.discount.value = '0';
      paint();
    } catch (error) {
      message.textContent = error.message;
      message.hidden = false;
    }
  });
  form.querySelector('#cart').addEventListener('click', event => {
    const action = event.target.closest('button[data-action]');
    if (!action) return;
    lines.splice(Number(action.dataset.action.split(':')[1]),1);
    paint();
  });
  form.elements.payment.addEventListener('change',paint);
  form.elements.freight.addEventListener('input',paint);
  paint();
}

function confirmChange(title, question, update) {
  openEditor(title,`<p>${esc(question)}</p>`,async () => { await save(update); },'Confirmar');
}

function saleView(id) {
  const row = snapshot.dados.Vendas?.[id];
  if (!row) return;
  const items = dataRows(snapshot,'Itens').filter(item => item.Venda === id);
  const c = company();
  const status = displayStatus(row);
  const discount = round(items.reduce((total,item) =>
    total + Math.max(number(item['Preço original']) * number(item.Quantidade) - number(item.Total),0),0));
  const freight = number(row['Entrega R$']);
  const interest = number(row['Juros R$']);
  const open = row['Situação'] === 'Concluída';
  const actions = feature('note-print','Imprimir NF') + (open ? feature('sale-cancel','Excluir NF','danger') + feature('sale-return','Devolver NF') : '') +
    (open && row.Pagamento?.toUpperCase() === 'À PRAZO' && row.Recebimento !== 'PAGO' ? feature('sale-paid','Marcar pago') : '');
  const form = openEditor('Nota ' + code(row), `<p class="no-print">${statusTag(status)}${row.Recebimento ? ' · ' + esc(row.Recebimento) : ''}</p>
    <article class="note">
      <header class="note-head">
        <h3>${esc(c['Nome fantasia'] || 'Videira Vinhoteca')}</h3>
        ${c.CNPJ ? `<div>CNPJ ${esc(c.CNPJ)}</div>` : ''}
        <div>${esc(c.Endereço)}</div>
        <div>${esc([c.Cidade,c.UF].filter(Boolean).join(' · '))}</div>
      </header>
      <h3 class="split">NOTA INTERNA DE VENDA</h3>
      <p><b>Nº ${esc(code(row))}</b> <span>${esc(date(row.Data))}</span></p>
      ${row.Cliente && row.Cliente !== 'Consumidor' ? `<div>Cliente ${esc(row.Cliente)}</div>` : ''}
      <table class="split"><thead><tr><th>Descrição</th><th>Qtd.</th><th class="right">Total</th></tr></thead>
      <tbody>${items.map(item => `<tr><td>${esc(item.Nome)}</td><td>${num(number(item.Quantidade))}</td><td class="right">${money(number(item.Total))}</td></tr>`).join('')}</tbody></table>
      <div class="split">
      ${discount ? `<p><span>Descontos</span><span>− ${money(discount)}</span></p>` : ''}
      ${freight ? `<p><span>Frete</span><span>${money(freight)}</span></p>` : ''}
      ${interest ? `<p><span>Juros</span><span>${money(interest)}</span></p>` : ''}
      <p><b>VALOR TOTAL</b><b>${money(number(row.Total))}</b></p>
      <div>${esc(row.Pagamento)}</div></div>
      <h3 class="split">SEM VALOR FISCAL</h3>
    </article>`, null, '', actions);
  form.querySelector('[data-action="note-print"]').addEventListener('click', () => window.print());
  for (const [action,title] of [['sale-cancel','Excluir NF'],['sale-return','Devolver NF']]) {
    form.querySelector(`[data-action="${action}"]`)?.addEventListener('click', () => confirmChange(title,
      'Confirme a situação da nota ' + code(row) + ' e a reposição dos itens no estoque.',
      current => reverseSale(current,id,action === 'sale-return')));
  }
  form.querySelector('[data-action="sale-paid"]')?.addEventListener('click', () =>
    confirmChange('Confirmar recebimento?', 'A venda será marcada como paga hoje.', current => settleSale(current,id)));
}

function act(key) {
  const divider = key.indexOf(':');
  const action = divider < 0 ? key : key.slice(0,divider);
  const id = divider < 0 ? undefined : key.slice(divider+1);
  const methods = {
    go:route, product:productEditor, 'product-new':productEditor, client:clientEditor, 'client-new':clientEditor,
    sale:saleView, 'sale-new':saleEditor, shopee:key => shopeeEditor([key]), 'shopee-add':shopeePicker,
  };
  methods[action]?.(id);
}
workspace.addEventListener('click',event => {
  const target = event.target.closest('[data-action]');
  if (target) act(target.dataset.action);
});
workspace.addEventListener('keydown',event => {
  if (event.key === 'Enter' && event.target.matches('tr[data-action]')) act(event.target.dataset.action);
});

route(location.hash.slice(1));
if (restore()) void pull().catch(error => loginMessage(error.message));
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});
