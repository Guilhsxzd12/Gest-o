import test from 'node:test';
import assert from 'node:assert/strict';
import {updateProduct,updateClient,updateShopee,shopeeConfig,shopeeCalc,
  registerSale,reverseSale,settleSale,displayStatus,shopeeField,moveStock} from '../public/gestao.mjs';

function base() {
  return {
    revisao:1, produtos:{
      '1':{nome:'Vinho Malbec 750 ml',preco:'120',detalhes:{Confirmado:'true',Custo:'70',Estoque:'8',
        Ativo:'Sim','Embalagem unitária':'3','Outros custos unitários':'0.5','Volume ml':'750'}},
    },
    dados:{
      Empresa:{'1':{'Id':'1','Nome fantasia':'Videira','Stone até 3x da loja':'Sim','Taxas Shopify separadas':'Sim'}},
      Clientes:{'1':{Id:'1',Nome:'Cliente Teste',Telefone:'',Email:''}},
      Taxas:{'1':{Id:'1',Modalidade:'PIX'},'2':{Id:'2',Modalidade:'Link Stone • 2x', Percentual:'7.26',Parcelas:'2'},
        '3':{Id:'3',Modalidade:'À PRAZO'}},
      'Orçamento local':{'1':{Id:'1',Cliente:'dados de exemplo'}},
      Caixas:{'1':{Id:'1',Abertura:'2026-01-01T11:00:00-03:00',Fechamento:'0001-01-01T00:00:00'}},
    },
  };
}

test('gravar Shopee conserva o catálogo e a taxa de vendas', () => {
  const current = base();
  const settings = {Percent:20,Fixed:4,Margin:20,ManualPrice:0};
  const patch = updateShopee(current,[{code:'1'}],settings);
  assert.equal(patch.dados,undefined);
  const product = patch.produtos['1'];
  assert.equal(product.preco,'120');
  assert.equal(product.detalhes.Estoque,'8');
  assert.deepEqual(shopeeConfig(product),settings);
  const sim = shopeeCalc(product,settings);
  assert.deepEqual([sim.suggested,sim.fee,sim.received,sim.profit],[129.17,29.83,99.34,25.84]);
  assert.throws(() => shopeeCalc(product,{...settings,Margin:80}),/menor que 100/);
  assert.equal(updateShopee({...current,...patch},[{code:'1',before:product.detalhes[shopeeField]}],null)
    .produtos['1'].detalhes[shopeeField],'');
});

test('estoque gera movimento único e não sobrescreve uma edição simultânea', () => {
  const current = base();
  const original = current.produtos['1'];
  const draft = {...original,detalhes:{Estoque:'11'}};
  const patch = updateProduct(current,'1',original,draft);
  assert.equal(patch.produtos['1'].detalhes.Estoque,'11');
  assert.deepEqual([patch.dados.Movimentos['1'].Produto,patch.dados.Movimentos['1'].Quantidade],['1','3']);
  const newer = structuredClone(current);
  newer.produtos['1'].detalhes.Estoque = '9';
  assert.throws(() => updateProduct(newer,'1',original,draft),/mudou/);
  newer.produtos['1'].detalhes.Estoque = '8';
  newer.produtos['1'].detalhes.PIS = '49';
  assert.equal(updateProduct(newer,'1',original,draft).produtos['1'].detalhes.PIS,'49');
  const customer = updateClient(current,'1',current.dados.Clientes['1'],{Nome:'Cliente Editado'});
  assert.equal(customer.dados.Clientes['1'].Nome,'Cliente Editado');
  assert.deepEqual(customer.dados.Empresa,current.dados.Empresa);
});

test('lançamento e devolução geram movimentos compatíveis com o PC', () => {
  const current = base();
  const order = {operationId:'op-1', client:'1', mode:'Link Stone • 2x',freight:15,cep:'',state:'',
    city:'',address:'',observations:'',lines:[{code:'1',baselinePrice:'120',quantity:2,discount:10}]};
  const update = registerSale(current,order);
  const saved = {...current,...update};
  const sale = update.dados.Vendas['1'];
  assert.deepEqual([sale.Total,sale['Taxa da loja R$'],sale['Litros alcoólicos'],sale['Código cliente']],['231','16.77','1.5','1']);
  assert.equal(update.dados.Itens['1'].Produto,'1');
  assert.equal(update.dados.Itens['1']['Preço original'],'120');
  assert.equal(update.produtos['1'].detalhes.Estoque,'6');
  assert.equal(update.dados.Movimentos['1'].Quantidade,'-2');
  assert.equal(displayStatus(sale),'ENTREGUE');
  assert.deepEqual(registerSale(saved,order),{});
  assert.throws(() => registerSale(saved,{...order,operationId:'op-2',lines:[{...order.lines[0],quantity:8}]}),/insuficiente/);
  const returned = reverseSale(saved,'1',true);
  assert.equal(displayStatus(returned.dados.Vendas['1']),'DEVOLVIDA');
  assert.equal(returned.produtos['1'].detalhes.Estoque,'8');
  assert.throws(() => reverseSale({...current,...returned},'1',true),/encerrada/);
});

test('venda a prazo fica pendente até o recebimento', () => {
  const current = base();
  const sale = registerSale(current,{operationId:'op-2',client:'1',mode:'À PRAZO',freight:0,
    lines:[{code:'1',baselinePrice:'120',quantity:1,discount:0}]});
  assert.equal(sale.dados.Vendas['1'].Recebimento,'Pendente');
  const paid = settleSale({...current,...sale},'1');
  assert.equal(paid.dados.Vendas['1'].Recebimento,'PAGO');
  assert.match(paid.dados.Vendas['1']['Recebido em'],/T00:00:00-03:00$/);
});

test('entrada e saída são idempotentes e registram o código compartilhado', () => {
  const current = base();
  const entry = moveStock(current,'1','Entrada',3,'Recebimento','entrada-1');
  assert.equal(entry.produtos['1'].detalhes.Estoque,'11');
  assert.deepEqual([entry.dados.Movimentos['1'].Produto,entry.dados.Movimentos['1'].Tipo,
    entry.dados.Movimentos['1'].Quantidade],['1','Entrada','3']);
  const updated = {...current,...entry};
  assert.deepEqual(moveStock(updated,'1','Entrada',3,'Recebimento','entrada-1'),{});
  const exit = moveStock(updated,'1','Saída',2,'Contagem','saida-1');
  assert.equal(exit.produtos['1'].detalhes.Estoque,'9');
  assert.equal(exit.dados.Movimentos['2'].Quantidade,'-2');
  assert.throws(() => moveStock(updated,'1','Saída',12,'','saida-2'),/não cobre/);
  assert.equal(current.produtos['1'].detalhes.Estoque,'8');
});
