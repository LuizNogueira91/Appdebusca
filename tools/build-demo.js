// Gera um único HTML (modo demonstração offline) para publicar em ambientes
// que bloqueiam serviços externos. Uso: node tools/build-demo.js <leaflet.css> <saida.html>
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
const [leafletCss, saida] = process.argv.slice(2);
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const corpo = html.split('<body>')[1].split('<script')[0];
const out = `<title>Busca Lar</title>
<style>
${fs.readFileSync(leafletCss, 'utf8')}
${fs.readFileSync(path.join(raiz, 'css/style.css'), 'utf8')}
</style>
${corpo}
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>window.MODO_OFFLINE = true;</script>
<script>
${fs.readFileSync(path.join(raiz, 'js/data.js'), 'utf8')}
</script>
<script>
${fs.readFileSync(path.join(raiz, 'js/app.js'), 'utf8')}
</script>
`;
fs.writeFileSync(saida, out);
console.log('ok', saida, out.length);
