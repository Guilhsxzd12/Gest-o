import {signIn, restore, logout, readCatalog, saveCatalog} from './supabase.mjs';
import {icon} from './icons.mjs';
import {
  money, num, number, round, date, dateLocal, decimal, dataRows, displayStatus, isProduct, emptyShopee, shopeeField,
  shopeeCalc, shopeeConfig, updateProduct, updateClient, updateShopee, paymentModes, saleAmounts, registerSale,
  reverseSale, settleSale, moveStock,
} from './gestao.mjs';

const $ = selector => document.querySelector(selector);
const workspace = $('#workspace');
const editor = $('#editor');
const pages = {
  inicio:'Início', produtos:'Produtos', produto:'Produto', clientes:'Clientes', vendas:'Histórico de vendas',
  shopee:'Shopee', empresa:'Perfil', outros:'Outros', fornecedores:'Fornecedores',
};
const tabs = [
  ['inicio','Início','home'], ['produtos','Produtos','box'], ['vendas','Histórico','history'],
  ['outros','Outros','grid'], ['empresa','Perfil','user'],
];
let snapshot;
let syncing;
let saving = false;
let active = 'inicio';
let productId = '';
let hideTotals = false;
let movementHistory = false;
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
const addButton = (key,label) => `<button class="primary add-button" type="button" data-action="${key}">${icon('plus')}${esc(label)}</button>`;
const iconButton = (key, label, glyph) => `<button class="icon-button" type="button" data-action="${esc(key)}" aria-label="${esc(label)}">${icon(glyph)}</button>`;
const badge = (glyph, tone = 'rose') => `<span class="icon-badge ${tone}">${icon(glyph)}</span>`;
const statusTag = value => `<span class="status" data-state="${esc(value)}">${esc(value)}</span>`;
const company = () => dataRows(snapshot,'Empresa')[0] || {};
const companyName = () => company()['Nome fantasia'] || 'Videira Vinhoteca';
const products = () => Object.entries(snapshot.produtos).filter(([,p]) => isProduct(p))
  .sort((a,b) => sortText(a[0],b[0]));
const clients = () => dataRows(snapshot,'Clientes').sort((a,b) => sortText(a.Nome,b.Nome));
const sales = () => dataRows(snapshot,'Vendas').sort((a,b) => number(b.Id) - number(a.Id));
const code = row => String(row['Número da nota'] || row.Id).padStart(6,'0');
const currentDate = () => new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});

function report(text, error = false) {
  const node = $('#connection');
  node.textContent = text;
  node.classList.toggle('is-error',error);
  node.classList.toggle('is-busy',!error && text.endsWith('…'));
  const profile = $('#profile-connection');
  if (profile) profile.textContent = text;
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

function signOut() {
  const exit = () => { logout(); loginView(); loginMessage(''); };
  if (syncing) syncing.finally(exit);
  else exit();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && snapshot && !editor.open) void pull();
});
setInterval(() => {
  if (!document.hidden && snapshot && !editor.open) void pull();
}, 8000);

function route(next) {
  const previous = location.hash.slice(1);
  const detailRoute = next.startsWith('produto/');
  productId = '';
  if (detailRoute) {
    try { productId = decodeURIComponent(next.slice(8)); } catch { /* Use the catalog instead. */ }
  }
  if (detailRoute) active = productId ? 'produto' : 'produtos';
  else active = Object.hasOwn(pages,next) && next !== 'produto' ? next : 'inicio';
  const hash = productId ? 'produto/' + encodeURIComponent(productId) : active;
  if (previous !== hash) history.pushState(null,'','#' + hash);
  if (snapshot) render();
  if (previous !== hash) window.scrollTo(0,0);
}
window.addEventListener('popstate', () => route(location.hash.slice(1)));
$('#nav').innerHTML = tabs.map(([key,label,glyph]) =>
  `<button type="button" data-page="${key}">${icon(glyph)}<span>${label}</span></button>`).join('');
$('#nav').addEventListener('click', event => {
  const button = event.target.closest('[data-page]');
  if (button) route(button.dataset.page);
});

function screen(content, actions = '') {
  workspace.innerHTML = `<section class="screen"><header class="page-head"><h1>${pages[active]}</h1>${actions}</header>${content}</section>`;
}

function search(value) {
  return `<label class="search">${icon('search')}<input aria-label="Pesquisar" id="search" type="search" value="${esc(value)}" autocomplete="off" placeholder="Pesquisar"></label>`;
}
function table(headers, rows, empty) {
  if (!rows.length) return `<div class="card empty-state">${icon('box')}<p class="empty">${esc(empty)}</p></div>`;
  const body = rows.map(({cells, action}) => `<tr role="row"${action ? ` tabindex="0" data-action="${esc(action)}"` : ''}>${cells.map((cell,index) => {
    const [value, style = ''] = Array.isArray(cell) ? cell : [cell];
    return `<td role="cell" class="${style}" data-label="${esc(headers[index])}">${value}</td>`;
  }).join('')}</tr>`).join('');
  return `<div class="table-scroll"><table role="table"><thead role="rowgroup"><tr role="row">${headers.map(label => `<th role="columnheader" scope="col">${esc(label)}</th>`).join('')}</tr></thead>
    <tbody role="rowgroup">${body}</tbody></table></div>`;
}
const info = cells => `<div class="info">${cells.map(([label,value]) => `<div><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`).join('')}</div>`;

function render() {
  $('#system').dataset.page = active;
  const tab = ({produto:'produtos', clientes:'outros', shopee:'outros', fornecedores:'outros'})[active] || active;
  for (const button of $('#nav').querySelectorAll('button')) {
    if (button.dataset.page === tab) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  const view = {inicio:home, produtos:productsPage, produto:productPage, clientes:clientsPage, fornecedores:suppliersPage,
    vendas:salesPage, shopee:shopeePage, empresa:companyPage, outros:otherPage};
  view[active]();
}

function toolsList(items) {
  return `<div class="card tools-list">${items.map(([action,label,detail,glyph,tone]) =>
    `<button type="button" data-action="${action}">${badge(glyph,tone)}<span><strong>${label}</strong>${detail ? `<small>${detail}</small>` : ''}</span>${icon('next')}</button>`).join('')}</div>`;
}

function home() {
  const today = dateLocal().slice(0,10);
  const allSales = sales();
  const todaySales = allSales.filter(row => row['Situação'] === 'Concluída' && Number.isFinite(Date.parse(row.Data)) &&
    dateLocal(new Date(row.Data)).slice(0,10) === today);
  const catalog = products();
  const low = catalog.filter(([,p]) => p.detalhes.Ativo === 'Sim' && lowStock(p.detalhes)).length;
  const totals = ['Total','Resultado'].map(key => hideTotals ? '••••' :
    money(todaySales.reduce((sum,row) => sum + number(row[key]),0)));
  const shortcuts = [
    ['sale-new','Nova venda','cart','rose'], ['product-new','Novo produto','plus','gold'],
    ['stock-in','Entrada','in','green'], ['stock-out','Saída','out','plum'],
    ['go:produtos','Produtos','box','gold'], ['go:clientes','Clientes','users','plum'],
    ['go:fornecedores','Fornecedores','shop','green'], ['go:shopee','Shopee','tag','rose'],
  ];
  workspace.innerHTML = `<section class="screen dashboard">
    <header class="brand-head page-head">
      <img class="brand-mark" src="/marca-videira.png" width="48" height="48" alt="">
      <div><span class="eyebrow">Painel de gestão</span><h1>${esc(companyName())}</h1></div>
      ${iconButton('sync','Sincronizar agora','sync')}
    </header>
    <div class="content home-content">
      <form class="quick-search" role="search" aria-label="Catálogo de produtos">
        <label class="search">${icon('search')}<input type="search" name="term" aria-label="Buscar no catálogo" placeholder="Buscar produto, código ou EAN" autocomplete="off" required></label>
        <button class="icon-button" type="submit" aria-label="Buscar">${icon('arrow')}</button>
      </form>
      <section class="daily" aria-labelledby="daily-title">
        <div class="daily-head"><div><span>${esc(new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'long',timeZone:'America/Sao_Paulo'}).format(new Date()))}</span>
          <h2 id="daily-title">Resumo de hoje</h2></div>
          <button class="glass" type="button" data-action="toggle-totals" aria-pressed="${hideTotals}">${icon(hideTotals ? 'eye' : 'hide')}<span>${hideTotals ? 'Mostrar' : 'Ocultar'}</span></button></div>
        <dl class="daily-values">
          <div><dt>${icon('wallet')} Faturamento</dt><dd>${totals[0]}</dd></div>
          <div><dt>${icon('trend')} Resultado</dt><dd>${totals[1]}</dd></div>
        </dl>
      </section>
      <section class="page-section quick-section">
        <h2>Acesso rápido</h2>
        <div class="shortcuts">${shortcuts.map(([action,label,glyph,tone]) =>
          `<button type="button" data-action="${action}">${badge(glyph,tone)}<span>${label}</span></button>`).join('')}</div>
      </section>
      <section class="page-section overview-section">
        <h2>Operação</h2>
        <div class="card overview">
          <button type="button" data-action="go:produtos">${badge('box','green')}<span>Produtos cadastrados</span><strong>${num(catalog.length)}</strong></button>
          <button type="button" data-action="stock-low">${badge('alert','gold')}<span>Em estoque baixo</span><strong>${num(low)}</strong></button>
          <button type="button" data-action="sales-history">${badge('cart','rose')}<span>Vendas de hoje</span><strong>${num(todaySales.length)}</strong></button>
        </div>
      </section>
      <section class="page-section recent-section">
        <header><h2>Vendas recentes</h2><button type="button" class="text-button" data-action="sales-history">Ver histórico ${icon('next')}</button></header>
        ${allSales.length ? `<ul class="card recent-sales">${allSales.slice(0,4).map(row => `<li><button type="button" data-action="sale:${esc(row.Id)}">
          ${badge('note','rose')}<span class="sale-name"><strong>${esc(row.Cliente || 'Consumidor')}</strong><small>Nota ${esc(code(row))} · ${esc(date(row.Data))}</small></span>
          <span class="sale-amount"><strong>${hideTotals ? '••••' : money(number(row.Total))}</strong>${statusTag(displayStatus(row))}</span>
        </button></li>`).join('')}</ul>` : '<div class="card empty-state">' + icon('note') + '<p class="empty">Nenhuma venda registrada.</p></div>'}
      </section>
    </div>
  </section>`;
  workspace.querySelector('.quick-search').addEventListener('submit',event => {
    event.preventDefault();
    Object.assign(productFilter(),{term:event.target.elements.term.value.trim(),state:'',family:''});
    route('produtos');
  });
}

function otherPage() {
  screen(`<div class="content">${toolsList([
    ['go:clientes','Clientes','','users','plum'], ['go:fornecedores','Fornecedores','','shop','gold'],
    ['go:shopee','Shopee','Simulador de preços','tag','rose'], ['stock-low','Estoque baixo','','alert','gold'],
    ['go:empresa','Dados da empresa','','user','green'],
  ])}</div>`);
}

function filteredPage(actions, renderRows, options = '', header = '') {
  const state = filter[active] ||= {term:'', state:''};
  screen(`<div class="content">${header}<div class="toolbar">${search(state.term)}${options}</div><div class="responsive-table" id="rows"></div></div>`, actions);
  const refresh = () => { $('#rows').innerHTML = renderRows(state); };
  $('#search').addEventListener('input', event => { state.term = event.target.value; refresh(); });
  const select = $('#state-filter');
  if (select) {
    select.value = state.state;
    select.addEventListener('change', event => { state.state = event.target.value; refresh(); });
  }
  refresh();
}

const wineValue = (d,key) => d[key] || ({'Família':d['Tipo de vinho'], Marca:d.Fabricante, Subgrupo:d.Uva})[key] || '';
const lowStock = d => number(d.Estoque) <= number(d['Estoque mínimo']);
const productFilter = () => filter.produtos ||= {term:'', state:'', order:'recent', family:''};
const stockFilters = [['','Todos os produtos'],['active','Ativos'],['inactive','Inativos'],['low','Estoque baixo']];
const productOrder = [['recent','Mais recentes'],['name','Nome A–Z'],['stock','Menor estoque']];
const catalogCard = ([id,p]) => {
  const d = p.detalhes;
  const balance = number(d.Estoque);
  return `<li><button type="button" class="card product-card" data-action="product:${esc(id)}">
    <span class="product-content"><strong>${esc(p.nome)}</strong>
      <small>Cód. ${esc(id)}${wineValue(d,'Família') ? ' · ' + esc(wineValue(d,'Família')) : ''}${d.Ativo === 'Rever' ? ' · Em revisão' : d.Ativo !== 'Sim' ? ' · Inativo' : ''}</small>
      <span class="card-price">${money(number(p.preco))}<small>Custo ${money(number(d.Custo))}</small></span>
    </span>
    <span class="stock-count${lowStock(d) ? ' stock-low' : ''}"><strong>${num(balance)}</strong><small>${esc(d.Unidade || 'UN')}</small></span>
    ${icon('next')}
  </button></li>`;
};

function productsPage() {
  const state = productFilter();
  screen(`<div class="content product-catalog">
    <div class="catalog-tools">
      ${search(state.term)}
      <div class="catalog-control catalog-order">${icon('sort')}<select name="order" aria-label="Ordenar produtos">${optionsFor(productOrder)}</select>${icon('next')}</div>
      <button type="button" data-action="product-filter" class="catalog-control">${icon('filter')}Filtros${state.state || state.family ? '<span class="filter-dot"></span>' : ''}</button>
    </div>
    <div id="catalog-totals" class="catalog-totals"></div>
    <ul class="catalog-list" id="catalog-results" aria-label="Lista de produtos"></ul>
  </div>`, `<div class="catalog-add">${addButton('product-new','Adicionar produto')}</div>`);
  const order = workspace.querySelector('select[name=order]');
  const input = $('#search');
  order.value = state.order;
  input.placeholder = 'Buscar por nome, código ou EAN';
  const refresh = () => {
    const rows = products().filter(([id,p]) => {
      const d = p.detalhes;
      const matchesState = !state.state || (state.state === 'active' && d.Ativo === 'Sim') ||
        (state.state === 'inactive' && d.Ativo !== 'Sim') || (state.state === 'low' && d.Ativo === 'Sim' && lowStock(d));
      return matchesState && (!state.family || wineValue(d,'Família') === state.family) && match(state.term,id,p.nome,d.EAN,d.NCM,d.Marca);
    }).sort(([a,p],[b,q]) => {
      if (state.order === 'name') return sortText(p.nome,q.nome);
      if (state.order === 'stock') return number(p.detalhes.Estoque) - number(q.detalhes.Estoque) || sortText(p.nome,q.nome);
      return sortText(q.detalhes.Cadastro || '',p.detalhes.Cadastro || '') || sortText(b,a);
    });
    const units = rows.reduce((total,[,p]) => total + number(p.detalhes.Estoque),0);
    const cost = rows.reduce((total,[,p]) => total + number(p.detalhes.Estoque) * number(p.detalhes.Custo),0);
    $('#catalog-totals').innerHTML = `<span><strong>${rows.length}</strong> ${rows.length === 1 ? 'produto' : 'produtos'}</span>
      <span><strong>${num(units)}</strong> ${units === 1 ? 'unidade' : 'unidades'}</span><span><strong>${money(cost)}</strong> em estoque</span>`;
    $('#catalog-results').innerHTML = rows.length ? rows.map(catalogCard).join('') : '<li class="card empty">Nenhum produto encontrado.</li>';
  };
  input.addEventListener('input', () => { state.term = input.value; refresh(); });
  order.addEventListener('change', () => { state.order = order.value; refresh(); });
  refresh();
}

function productFilters() {
  const state = productFilter();
  const families = [...new Set(products().map(([,p]) => wineValue(p.detalhes,'Família')).filter(Boolean))].sort(sortText);
  const form = openEditor('Filtrar produtos', `${select('Situação','state',stockFilters)}
    ${select('Família','family',[['','Todas as famílias'],...families.map(name => [name,name])])}`,
  values => {
    state.state = draftText(values,'state');
    state.family = draftText(values,'family');
  }, 'Aplicar filtros');
  form.elements.state.value = state.state;
  form.elements.family.value = state.family;
}

const attributes = [['País','País'],['Bodega','Marca'],['Família','Família'],['Uva','Subgrupo'],['Safra','Safra'],['Região','Região']];
const cardHeading = (label,glyph,tone = '') => `<h2 class="card-heading">${badge(glyph,tone)}${label}</h2>`;
const keyValues = pairs => `<dl class="key-values">${pairs.map(([label,value]) =>
  `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;

function productPage() {
  const id = productId;
  const p = snapshot.produtos[id];
  if (!p || !isProduct(p)) {
    screen(`<div class="content"><p class="card empty">Produto indisponível.</p>${feature('go:produtos','Voltar aos produtos')}</div>`);
    return;
  }
  const d = p.detalhes;
  const balance = number(d.Estoque);
  const isActive = d.Ativo === 'Sim';
  const rows = dataRows(snapshot,'Movimentos').filter(row => row.Produto === id || row['Código'] === id)
    .sort((a,b) => number(b.Id) - number(a.Id)).slice(0,12);
  const note = d['Observações'];
  const details = attributes.map(([name,key]) => [name,wineValue(d,key)]).filter(([,value]) => value);
  workspace.innerHTML = `<section class="screen product-detail">
    <header class="sub-head">
      ${iconButton('go:produtos','Voltar aos produtos','back')}<span>Ficha do produto</span>
      ${iconButton('product-edit:' + id,'Editar produto','edit')}
    </header>
    <div class="content detail-grid">
      <section class="card detail-identity">
        <p class="eyebrow">Produto ${esc(id)}</p><h1>${esc(p.nome)}</h1>
        <div class="identity-meta">
          <div>${icon('barcode')}<small>EAN</small><strong>${esc(d.EAN || '—')}</strong></div>
          <div>${icon('alert')}<small>Estoque mínimo</small><strong>${num(number(d['Estoque mínimo']))} ${esc(d.Unidade || 'UN')}</strong></div>
        </div>
        <div class="state-line"><span><span class="state-dot${isActive ? ' active' : ''}"></span>
          <strong>${isActive ? 'Ativo' : d.Ativo === 'Rever' ? 'Em revisão' : 'Inativo'}</strong></span>
          <button class="switch" type="button" role="switch" aria-checked="${isActive}" aria-label="Produto ativo" data-action="product-state:${esc(id)}"></button></div>
      </section>
      <section class="card detail-card detail-prices">
        ${cardHeading('Preços','tag','green')}
        ${keyValues([['Preço de venda',money(number(p.preco))],['Custo do produto',money(number(d.Custo))],
          ['Custo de embalagem',money(number(d['Embalagem unitária']))]])}
      </section>
      ${details.length ? `<section class="card detail-card">${cardHeading('Atributos','grid','plum')}${keyValues(details)}</section>` : ''}
      ${d.NCM || d.PIS || d['Volume ml'] || note ? `<section class="card detail-card">
        ${cardHeading('Mais detalhes','note','gold')}
        ${keyValues([['NCM',d.NCM],['PIS',d.PIS],['Volume',number(d['Volume ml']) ? num(number(d['Volume ml'])) + ' ml' : '']].filter(([,value]) => value))}
        ${note ? `<p class="product-note">${esc(note)}</p>` : ''}
      </section>` : ''}
      <section class="card detail-card detail-movements">
        ${cardHeading('Histórico de movimentações','history','rose')}
        ${rows.length ? `<ul class="movement-list">${rows.map(row => {
          const qty = number(row.Quantidade);
          return `<li><div><strong>${esc(row.Tipo)}</strong><small>${esc(date(row.Data))}</small></div>
            <span class="${qty > 0 ? 'positive' : 'negative'}">${qty > 0 ? '+' : ''}${num(qty)}</span></li>`;
        }).join('')}</ul>` : '<p class="empty">Nenhuma movimentação registrada.</p>'}
      </section>
    </div>
    <div class="detail-actions"><div><small>Em estoque</small><strong>${num(balance)} <span>${esc(d.Unidade || 'UN')}</span></strong></div>
      <button type="button" class="primary" data-action="stock-change:${esc(id)}">${icon('sort')}Entrada / Saída</button></div>
  </section>`;
}

async function toggleProductState(id) {
  if (saving) return;
  const before = snapshot.produtos[id];
  if (!before) return;
  const control = workspace.querySelector('button[role=switch]');
  control.disabled = true;
  const next = before.detalhes.Ativo === 'Sim' ? 'Não' : 'Sim';
  try {
    await save(current => updateProduct(current,id,before,{...before, detalhes:{Ativo:next}}));
    if (active === 'produto' && productId === id) render();
  } catch { /* save() displays the error. */ }
  finally { control.disabled = false; }
}

function clientsPage() {
  filteredPage(addButton('client-new','Novo cliente'), ({term}) =>
    table(['Código','Nome','Telefone'], clients().filter(c => match(term,c.Id,c.Nome,c.Telefone,c.Email))
      .map(c => ({action:'client:' + c.Id, cells:[esc(c.Id),[esc(c.Nome),'name'],esc(c.Telefone || '—')]})),
    'Nenhum cliente encontrado.'));
}
function suppliersPage() {
  filteredPage('',({term}) => table(['Nome','Telefone','E-mail'], dataRows(snapshot,'Fornecedores')
    .filter(row => match(term,row.Nome,row.Telefone,row.Email)).sort((a,b) => sortText(a.Nome,b.Nome))
    .map(row => ({cells:[[esc(row.Nome),'name'],esc(row.Telefone || '—'),esc(row.Email || '—')]})),
  'Nenhum fornecedor encontrado.'));
}
function salesPage() {
  const panels = `<div class="history-tabs" aria-label="Tipo de histórico">
    <button type="button" data-action="history-sales" aria-pressed="${!movementHistory}">Vendas</button>
    <button type="button" data-action="history-stock" aria-pressed="${movementHistory}">Estoque</button>
  </div>`;
  if (movementHistory) {
    screen(`<div class="content vgroup">${panels}<section class="history-results responsive-table"><h2>Movimentações recentes</h2>
      ${table(['Produto','Movimento','Unidades','Data'], dataRows(snapshot,'Movimentos').sort((a,b) => number(b.Id) - number(a.Id)).slice(0,60)
        .map(row => ({cells:[[esc(row.Nome),'name'],esc(row.Tipo),[num(number(row.Quantidade)),'right'],esc(date(row.Data))]})),
      'Nenhuma movimentação registrada.')}</section></div>`, addButton('sale-new','Nova venda'));
    return;
  }
  const options = `<label>Situação<select id="state-filter" aria-label="Situação da venda">
    ${[['','Todas'],['CANCELADA','CANCELADA'],['DEVOLVIDA','DEVOLVIDA'],['ENTREGUE','ENTREGUE']]
      .map(([id,name]) => `<option value="${id}">${name}</option>`).join('')}
    </select></label>`;
  filteredPage(addButton('sale-new','Nova venda'),({term,state}) =>
    table(['Nº da nota','Cliente','Total','Situação','Data'], sales().filter(s =>
      (!state || displayStatus(s) === state) && match(term,code(s),s.Cliente,s.Pagamento,s.Recebimento))
      .map(s => ({action:'sale:' + s.Id, cells:[esc(code(s)),[esc(s.Cliente || 'Consumidor'),'name'],
        [money(number(s.Total)),'right'],statusTag(displayStatus(s)),esc(date(s.Data))]})), 'Nenhuma nota encontrada.'), options, panels);
}
function shopeePage() {
  filteredPage(addButton('shopee-add','Adicionar produtos'), ({term}) =>
    table(['Produto','Preço sugerido','A receber','Taxa','Custo','Embalagem','Lucro estimado'],
      products().filter(([id,p]) => shopeeConfig(p) && match(term,id,p.nome)).map(([id,p]) => {
        const value = shopeeCalc(p,shopeeConfig(p));
        return {action:'shopee:' + id, cells:[[`<span class="subtitle">Cód. ${esc(id)}</span>${esc(p.nome)}`,'name'],
          ...[value.suggested,value.received,value.fee,value.cost,value.packaging,value.profit].map(n => [money(n),'right'])]};
      }), 'Adicione produtos para iniciar a simulação.'));
}
function companyPage() {
  const c = company();
  screen(`<div class="content profile-grid">
    <section class="card detail-card">
      <div class="profile-head"><img class="brand-mark" src="/marca-videira.png" width="52" height="52" alt=""><div>
        <h2>${esc(companyName())}</h2><p id="profile-connection">${esc($('#connection').textContent)}</p></div></div>
      ${keyValues(['Razão social','CNPJ','Telefone','Email','Endereço','Cidade','UF'].filter(key => c[key]).map(key => [key,c[key]]))}
    </section>
    ${toolsList([['sync','Sincronizar agora','','sync','green'],['logout','Sair da conta','','logout','rose']])}
  </div>`);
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

function openEditor(title, markup, submit, caption = 'Salvar', actions = '', layout = '') {
  if (editor.open) editor.close();
  editor.className = layout;
  editor.innerHTML = `<form><header class="modal-title"><button type="button" class="icon-button" data-close aria-label="Voltar" autofocus>${icon('back')}</button>
    <h2 id="dialog-title">${esc(title)}</h2></header>
    <div class="dialog-body vgroup">${markup}<p class="message" role="status" hidden></p></div>
    <div class="dialog-actions">${actions}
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
  const numeric = (form,key,label,max,digits) => String(decimal(form.get(key),{label,max,digits}));
  const attributeFields = attributes.filter(([,key]) => key !== 'Família');
  const section = (title,glyph,tone,body) => `<section class="card form-card">${cardHeading(title,glyph,tone)}<div class="vgroup">${body}</div></section>`;
  const units = [...new Set(['UN','GF','CX','LT','KG',d.Unidade].filter(Boolean))];
  const form = openEditor(id ? 'Editar produto' : 'Novo produto', `
    ${section('Detalhes do produto','box','rose',`
      ${field('Nome do produto','name',before?.nome,'required maxlength="220"')}
      <div class="two">${field('Código interno','code',id || 'Automático','readonly')}
       ${field('EAN','ean',d.EAN,'inputmode="numeric" maxlength="14"')}</div>
      ${field('Família','family',wineValue(d,'Família'),'maxlength="90"')}
      ${amount('Preço de custo (R$)','cost',d.Custo)}
    `)}
    ${section('Preço de venda','tag','green',`
      ${amount('Preço base (R$)','price',before?.preco)}
      <div class="margin-estimate" id="product-margin">${icon('trend')}<span></span></div>
      <div class="two">${amount('Embalagem (R$)','pack',d['Embalagem unitária'])}
      ${amount('Outros custos (R$)','other',d['Outros custos unitários'])}</div>
    `)}
    ${section('Estoque e unidades','ruler','gold',`
      <div class="two">${amount('Estoque','stock',d.Estoque)}${amount('Estoque mínimo','minimum',d['Estoque mínimo'])}
      ${select('Unidade','unit',units.map(unit => [unit,unit]))}${amount('Volume (ml)','ml',d['Volume ml'])}</div>
      ${select('Situação','active',[['Sim','Ativo'],['Não','Inativo'],['Rever','Em revisão']])}
    `)}
    ${section('Atributos','grid','plum',`<div class="two">
      ${attributeFields.map(([label,key],i) => field(label,'attribute' + i,wineValue(d,key),'maxlength="90"')).join('')}</div>`)}
    ${section('Mais detalhes','note','gold',`<div class="two">
      ${field('NCM','ncm',d.NCM,'inputmode="numeric" maxlength="10"')}${field('PIS','pis',d.PIS,'inputmode="numeric" maxlength="3"')}
      </div>${textarea('Observações','notes',d['Observações'])}`)}
    `,
    async values => {
      const name = draftText(values,'name');
      const ncm = draftText(values,'ncm').replaceAll('.','');
      const ean = draftText(values,'ean');
      if (!name) throw new Error('Informe a descrição.');
      if (ncm && !/^\d{8}$/.test(ncm)) throw new Error('Informe um NCM com 8 dígitos.');
      if (ean && !/^\d{1,14}$/.test(ean)) throw new Error('Use apenas números no EAN.');
      const details = {EAN:ean,NCM:ncm,PIS:draftText(values,'pis'),Estoque:String(quantity(values.get('stock'),'Estoque')),
        'Estoque mínimo':String(quantity(values.get('minimum'),'Estoque mínimo')), Unidade:draftText(values,'unit'),
        Custo:numeric(values,'cost','Preço de custo',100000000,2),
        'Embalagem unitária':numeric(values,'pack','Embalagem',1000000,4),
        'Outros custos unitários':numeric(values,'other','Outros custos',1000000,4),
        'Volume ml':numeric(values,'ml','Volume',10000000,3),Ativo:draftText(values,'active'),Observações:draftText(values,'notes')};
      for (const [key,value] of [['Família',draftText(values,'family')],
        ...attributeFields.map(([,key],i) => [key,draftText(values,'attribute' + i)])]) {
        if (value !== wineValue(d,key)) details[key] = value;
      }
      const price = numeric(values,'price','Preço de venda',100000000,2);
      await save(current => updateProduct(current,id,before,{nome:name, preco:price,detalhes:details}));
    }, 'Salvar alterações', '', 'product-editor');
  form.elements.active.value = d.Ativo || 'Sim';
  form.elements.unit.value = d.Unidade || 'UN';
  const preview = () => {
    const target = form.querySelector('#product-margin');
    try {
      const base = decimal(form.elements.price.value);
      const cost = decimal(form.elements.cost.value);
      const gross = round(base - cost);
      target.querySelector('span').textContent = 'Margem bruta ' + money(gross) + (base ? ' (' + num(round(gross/base*100)) + '%)' : '');
      target.classList.toggle('negative',gross < 0);
    } catch { target.querySelector('span').textContent = 'Confira os valores de custo e venda.'; }
  };
  form.elements.price.addEventListener('input',preview);
  form.elements.cost.addEventListener('input',preview);
  preview();
}

function stockEditor(direction, id) {
  const available = products();
  const product = id ? snapshot.produtos[id] : null;
  const operationId = crypto.randomUUID();
  const productField = product
    ? field('Produto','productName',product.nome,'readonly')
    : select('Produto','product',[['','Selecione o produto'],...available.map(([key,p]) => [key,key + ' · ' + p.nome])]);
  const form = openEditor(direction ? direction + ' de estoque' : 'Movimentar estoque', `
    ${productField}${direction ? '' : select('Movimento','direction',[['Entrada','Entrada'],['Saída','Saída']])}
    ${amount('Quantidade','qty')}${field('Observações','notes','','maxlength="250"')}
    <p class="movement-balance"><span>Estoque atual</span><strong>—</strong></p>`, async values => {
      const code = id || draftText(values,'product');
      const qty = quantity(values.get('qty'),'Quantidade');
      const type = direction || draftText(values,'direction');
      await save(current => moveStock(current,code,type,qty,draftText(values,'notes'),operationId));
    }, 'Confirmar movimento');
  const refresh = () => {
    const p = product || snapshot.produtos[form.elements.product?.value];
    form.querySelector('.movement-balance strong').textContent = p ? num(number(p.detalhes.Estoque)) : '—';
  };
  form.elements.product?.addEventListener('change',refresh);
  refresh();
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
      return {cells:[[esc(p.nome),'name'],[line.quantity,'right'],[money(total),'right'],feature('line-remove:'+index,'Remover')]};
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
    go:route, product:id => route('produto/' + encodeURIComponent(id)),
    'product-new':() => productEditor(), 'product-edit':productEditor, 'product-filter':productFilters,
    'product-state':toggleProductState, 'stock-change':id => stockEditor('',id),
    'stock-in':() => stockEditor('Entrada'), 'stock-out':() => stockEditor('Saída'),
    'stock-low':() => { Object.assign(productFilter(),{state:'low',term:'',family:''}); route('produtos'); },
    'sales-history':() => { movementHistory = false; route('vendas'); },
    'history-sales':() => { movementHistory = false; render(); },
    'history-stock':() => { movementHistory = true; render(); },
    'toggle-totals':() => { hideTotals = !hideTotals; render(); },
    sync:pull, logout:signOut, client:clientEditor, 'client-new':clientEditor,
    sale:saleView, 'sale-new':saleEditor, shopee:key => shopeeEditor([key]), 'shopee-add':shopeePicker,
  };
  methods[action]?.(id);
}
workspace.addEventListener('click',event => {
  const target = event.target.closest('[data-action]');
  if (target) act(target.dataset.action);
});
workspace.addEventListener('keydown',event => {
  if (event.key === 'Enter' && event.target.matches('tr[data-action]')) {
    event.preventDefault();
    act(event.target.dataset.action);
  }
});

route(location.hash.slice(1));
if (restore()) void pull().catch(error => loginMessage(error.message));
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});
