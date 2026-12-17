# Busca Lar — busca de imóveis para alugar

Página web para buscar imóveis para locação por **bairro no mapa**, **rua** ou **CEP**.

## Funcionalidades
- **Tipos de residência:** Apartamento, Casa, Casa em condomínio, Sobrado, Kitnet, Studio, Cobertura, Loft (vários ao mesmo tempo).
- **Mobília:** Mobiliado, Semimobiliado ou Sem mobília. Há também o filtro **Acessível (mobilidade reduzida)**.
- **Bairros no mapa:** os contornos dos bairros da cidade vêm do OpenStreetMap (Overpass API). Clique em um bairro para filtrar. Também dá para escolher o bairro numa lista.
- **Busca por CEP (referência postal):** consulta o ViaCEP, localiza o endereço no mapa (Nominatim) e filtra o bairro correspondente.
- **Busca por texto:** nome do bairro, rua ou ponto de referência.
- **Trocar de cidade:** digite a cidade e a UF; os bairros dela são carregados do mapa.
- **Imobiliárias nesta área:** busca no OpenStreetMap as imobiliárias e corretores da área visível do mapa, com telefone e site quando cadastrados.
- **Valores:** aluguel, condomínio, IPTU, total mensal e R$/m².
- **Contato do proprietário:** WhatsApp (com mensagem pronta), ligação e e-mail.
- **Dados para compra e venda:** valor de venda ou de mercado, R$/m², rentabilidade do aluguel, aceita financiamento, documentação, matrícula e IPTU anual, além de um **simulador** de entrada, ITBI, escritura e 1ª parcela (SAC).
- Links para **Google Maps** e **Street View** de cada imóvel, além de busca no Google Maps pelo bairro.
- **Anunciar imóvel:** formulário com preenchimento automático pelo CEP. Nesta versão de demonstração o anúncio fica salvo no navegador.
- Favoritos, ordenação, layout para celular (alternância Lista/Mapa) e tema escuro automático.

## Como rodar
É uma página estática, sem build:

```bash
python3 -m http.server 8080
# abra http://localhost:8080
```

Também pode ser publicada no GitHub Pages (Settings → Pages → branch).

## Dados
`js/data.js` traz 56 anúncios **fictícios** em Curitiba/PR, só para demonstração. Os telefones e e-mails são falsos.
Para produção, troque por uma API/banco próprio (ex.: Supabase/Firebase/Postgres) com anúncios cadastrados pelos proprietários ou por feeds XML de imobiliárias parceiras.

> Não é possível listar automaticamente "todos os imóveis para alugar" a partir do Google Maps: o Maps não publica anúncios de locação, e copiar anúncios de outros portais viola os termos de uso deles. O app usa o mapa para bairros, CEP, geolocalização e imobiliárias da região. A oferta de imóveis precisa vir de anúncios próprios ou parceiros.

## Serviços externos (gratuitos)
| Serviço | Uso | Observação |
|---|---|---|
| OpenStreetMap tiles + Leaflet | mapa | exige atribuição |
| Overpass API | contornos dos bairros, imobiliárias | resultado salvo em cache no navegador |
| Nominatim | endereço → coordenadas | máx. 1 req/s; em produção use servidor próprio ou provedor pago |
| ViaCEP | CEP → endereço | gratuito |

## Versão de demonstração (arquivo único, offline)
`node tools/build-demo.js node_modules/leaflet/dist/leaflet.css saida.html` gera uma página única que não depende de serviços externos: mapa esquemático dos bairros e CEP apenas dos bairros de exemplo. Serve para publicar em ambientes que bloqueiam APIs externas.

## Monetização
Veja [MONETIZACAO.md](MONETIZACAO.md).

## Outro projeto neste repositório
[`scmt/`](scmt/README.md) — SCMT, Sistema de Controle de Materiais de Terceiros da ABF Engenharia (almoxarifado virtual de materiais de clientes).
