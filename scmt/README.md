# SCMT — Sistema de Controle de Materiais de Terceiros | ABF Engenharia

Almoxarifado virtual para materiais fornecidos pelos clientes (inicialmente a CMPC) nos serviços de
industrialização de estruturas metálicas. Esses materiais ficam **separados do estoque próprio da ABF**:
o SCMT controla recebimentos, armazenamento, requisições, saídas, devoluções, sobras e saldos,
com rastreabilidade completa e prestação de contas por cliente e por OF.

Aplicação web em HTML5, CSS e JavaScript puro, sem etapa de build. As bibliotecas (Supabase, SheetJS,
jsPDF, QR Code) ficam em `vendor/`, então o app funciona sem CDN.

## Como executar

```bash
cd scmt
python3 -m http.server 8080      # ou qualquer servidor de arquivos estáticos
# abra http://localhost:8080
```

Primeiro acesso no modo local: **admin@abf.local / admin123**. O sistema pede a troca da senha.
Em *Configurações → Backup e banco de dados → Carregar dados de exemplo* há um conjunto de demonstração
para treinamento.

> A câmera do leitor de QR Code só funciona em **HTTPS** (ou em `localhost`). Em produção, publique o app
> com HTTPS (Supabase Hosting, Netlify, Vercel, GitHub Pages, IIS/Apache com certificado etc.).

## Bancos de dados

| Modo | Para quê | Onde ficam os dados |
|---|---|---|
| **Local** (padrão) | implantação, testes, treinamento, uso em um único computador | IndexedDB do navegador (inclui fotos e PDFs) |
| **Supabase** (recomendado em produção) | banco compartilhado, multiusuário, celulares e tablets | PostgreSQL + Auth + Storage |

### Configurar o Supabase
1. Crie um projeto em supabase.com.
2. No **SQL Editor**, execute `sql/schema.sql`. Ele cria as tabelas, os gatilhos, as regras de segurança (RLS),
   o bucket `scmt-arquivos` e os dados iniciais (cliente CMPC e locais A01, A02, B01 e B02).
3. Em *Authentication → Providers*, deixe o login por e-mail ativo. Se preferir, desative a confirmação de e-mail.
4. Preencha `js/config.js` com a URL e a chave **anon** (pública), ou informe-as pela tela de login
   (*Conectar ao Supabase…*). Nunca use a chave `service_role` no navegador.
5. O **primeiro usuário** que criar conta vira administrador ativo. Os demais entram inativos e o
   administrador os libera em *Configurações → Usuários* (ou cadastra-os diretamente por lá).
6. Ative os backups automáticos do projeto Supabase. O botão de backup do SCMT exporta as tabelas em JSON.

## Como a integridade é garantida
- **Razão de movimentações imutável** (`movimentos`): cada entrada, reserva, saída, retorno, devolução,
  ajuste ou transferência é um lançamento com usuário, data e hora. Correções e cancelamentos são
  **estornos** (lançamento inverso); o registro original é preservado.
- **Saldos** (`estoque`) por cliente × OF × material × local × corrida × unidade, atualizados por gatilho
  a cada movimentação. Restrições do banco impedem saldo negativo e reserva maior que o saldo físico.
- **Gravação atômica**: cada operação (por exemplo, um romaneio com vários itens) é gravada num único lote
  (`scmt_commit`). Se qualquer item falhar, nada é gravado.
- **Movimentações duplicadas**: cada formulário gera uma chave de idempotência; um clique duplo ou um reenvio é recusado.
- **Concorrência**: as alterações de documentos conferem a versão do registro. Se outro usuário alterou antes,
  a operação é recusada. As movimentações simultâneas no mesmo saldo são serializadas pelo bloqueio de linha do PostgreSQL.
- **Auditoria**: inclusões e alterações gravam o antes e o depois em `auditoria`. O usuário e a data são definidos no servidor.
- **Catálogo separado da propriedade**: `materiais` descreve apenas o item (dimensão + especificação), com código
  único gerado a partir da chave normalizada (mm e polegadas convergem: 1" = 25,4 mm é o mesmo material).
  Propriedade, lotes, saldos e movimentações ficam em tabelas próprias, por cliente.
- **Unidades de medida**: quantidades em unidades diferentes nunca são somadas; os totais aparecem por unidade
  (ex.: `53 BR · 8 CH · 200 PC`). O peso (kg) é o único total consolidado.

## Fluxos principais
- **Recebimento**: um romaneio com vários materiais. Reutiliza o código quando o material já existe.
  Registra a quantidade do romaneio e a recebida (a divergência é marcada automaticamente), o peso teórico e o aferido,
  a corrida, o local, as fotos, os PDFs e o certificado.
- **Requisições**: o procedimento em papel continua. O almoxarife identifica a propriedade (material da ABF →
  ERP; material do cliente → SCMT). A reserva acontece na aprovação e a baixa só na entrega física.
  O atendimento pode ser parcial ou integral. Requisições digitais dos encarregados são opcionais (*Configurações → Geral*).
- **Materiais próprios da ABF aplicados**: registro para rastreabilidade e cobrança. A baixa continua no ERP.
- **Devoluções, sobras e retalhos**: retornos da fabricação e sobras reaproveitáveis só voltam ao saldo depois da
  conferência. Retalhos ganham código próprio vinculado ao material de origem. O sistema recusa quantidade ou peso
  acima do que foi entregue à fabricação.
- **Inventário inicial**: contagem física, saldo inicial, divergências e ajustes autorizados. Itens sem origem ou
  especificação comprovada viram **pendência de rastreabilidade**, sem informação fictícia.
- **QR Code** (opcional) por local, agrupamento de material ou lote. A leitura mostra o material, o saldo, os lotes,
  os romaneios e o histórico, e permite iniciar uma retirada. Tudo também funciona por busca manual.
- **Relatórios** em Excel e PDF: inventário, entradas por romaneio, saídas por OF, histórico, requisições,
  materiais próprios, sobras e retalhos, divergências (recebimento e inventário), conciliação por cliente e auditoria.
  A conciliação **não trata material entregue à fabricação como consumido**.

## Perfis
| Perfil | Acesso padrão |
|---|---|
| Almoxarife | recebimento, cadastro, requisições, entregas, movimentações, devoluções, inventário, locais/QR |
| Encarregado | consulta de disponibilidade, requisição digital, acompanhamento das próprias solicitações |
| Planejamento e supervisão | indicadores, saldos, relatórios, aprovações, autorização de materiais especiais, ajustes de inventário |
| Administrador | tudo, incluindo usuários, permissões, catálogo, estornos, configurações e backup |

A matriz de permissões pode ser ajustada em *Configurações → Permissões*. No banco compartilhado, o RLS do
PostgreSQL também restringe as gravações por perfil (o encarregado não grava movimentações, por exemplo).

## Estrutura
```
scmt/
  index.html            página única
  css/app.css           identidade visual e layout responsivo
  js/config.js          conexão com o Supabase (vazio = banco local)
  js/util.js            formatação e utilitários
  js/catalog.js         famílias, dimensões pol/mm, normalização, código, descrição, peso teórico
  js/db.js              adaptadores Local (IndexedDB) e Supabase, gravação atômica
  js/services.js        regras de negócio (recebimento, reservas, entregas, retornos, inventário, estornos)
  js/ui.js              permissões, componentes, seletor e montador de materiais, exportação Excel/PDF
  js/app.js             login, menu, rotas e dashboard
  js/pages1.js          recebimentos, estoque, requisições
  js/pages2.js          materiais próprios, devoluções/sobras, inventário
  js/pages3.js          locais/QR, catálogo, relatórios, configurações
  sql/schema.sql        esquema PostgreSQL/Supabase
  vendor/               bibliotecas de terceiros (MIT/Apache-2.0)
```

## Observações
- O catálogo de referência de perfis W, H, I e U traz **valores nominais aproximados**. Para a prestação de contas,
  importe o catálogo do fabricante em *Catálogo → Catálogos técnicos* (modelo de planilha disponível na tela).
- No modo local, os dados ficam só naquele navegador. Limpar os dados do navegador apaga o banco, por isso
  faça backups periódicos ou use o Supabase.
- A importação de planilhas usa o SheetJS 0.18.5 (versão do npm, com alertas de segurança conhecidos para arquivos
  maliciosos). Ela fica restrita ao administrador. Importe apenas planilhas de origem confiável.
