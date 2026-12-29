# Videira Gestão para iPhone

Web app instalável no iOS, com a identidade da Videira Vinhoteca, navegação flutuante no celular e menu lateral em telas maiores. O projeto é independente do executável do Windows.

## Vercel

Importe o repositório na Vercel e selecione a raiz do projeto. O preset é **Other** e o diretório de saída é `public`. A configuração já está em `vercel.json`. O front-end usa apenas a chave pública do mesmo projeto Supabase do Videira Gestão. O acesso aos dados depende do login e das políticas de acesso do catálogo.

No iPhone, abra o endereço no Safari e use **Compartilhar → Adicionar à Tela de Início**. Entre com o usuário e a senha que você utiliza no Windows.

## O que está disponível

- Consulte, cadastre e edite produtos, estoque e clientes. Ajustes de estoque geram movimentações.
- Lance vendas com produtos, descontos, modalidade de pagamento e frete. Consulte e imprima a nota interna pelo navegador. Cancelamentos e devoluções repõem o estoque.
- Guarde simulações Shopee por produto. As simulações aparecem na versão Windows com a aba Shopee. Taxa percentual, tarifa fixa e margem podem ser ajustadas para cada produto ou na seleção inicial em lote.
- Consulte os dados da empresa. Os módulos de orçamentos locais, configurações completas e relatórios do Windows ainda ficam no EXE. PDFs já salvos em Downloads são locais. O web app mostra a nota usando os dados sincronizados da venda.
- O serviço de dados é online. O app pode abrir a tela inicial com o cache do navegador; consultar e gravar dados exige conexão.

## Teste local

```sh
node --test
python -m http.server 3000 --directory public
```

As gravações conferem a revisão do catálogo antes de gravar no Supabase. Os testes incluem edição concorrente de estoque, cálculo isolado da Shopee, lançamento de venda e devolução.
