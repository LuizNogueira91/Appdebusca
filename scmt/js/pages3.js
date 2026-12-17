// SCMT — Localização/QR Code, Catálogo, Relatórios e Configurações
'use strict';
const urlQR = (tipo, id) => `${location.origin}${location.pathname}#/qr/${tipo}/${encodeURIComponent(id)}`;
const svgQR = (txt, cel = 4) => { const qr = qrcode(0, 'M'); qr.addData(txt); qr.make(); return qr.createSvgTag({ cellSize: cel, margin: 2, scalable: true }); };

// ====================================================================== LOCAIS E QR CODE
PAGES.locais = (el, p) => {
  if (p[0] === 'qr-lote') return etiquetas(el, [{ tipo: 'E', id: p[1] }]);
  const locais = DB.all('locais').sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt', { numeric: true }));
  const est = DB.all('estoque'); const cli = App.clienteAtivo(); const pode = PERM.tem('locais.gerenciar');
  const resumo = (l) => { const es = est.filter((e) => e.local_id === l.id && e.qtd_fisica > 0); return { n: new Set(es.map((e) => e.material_id)).size, peso: U.sum(es, (e) => S.pesoEstoque(e)) }; };
  el.innerHTML = `<div class="tit"><h1>Localização física e QR Code</h1><div class="row-in"><a class="btn grande" href="#/scan">📷 Ler QR Code</a>${pode ? '<button class="btn sec" id="novo">＋ Novo local</button>' : ''}</div></div>
  <p class="aviso info">Os QR Codes identificam <b>posições de armazenamento</b>, <b>agrupamentos de materiais</b> ou <b>lotes</b> — não é necessário etiquetar cada peça. O uso é opcional: todas as operações também funcionam por pesquisa manual.</p>
  <div class="acoes">${pode ? '<button class="btn sec" id="imp-sel">🖨 Imprimir etiquetas selecionadas</button><button class="btn sec" id="imp-grp">🖨 Etiquetas por agrupamento de material (cliente ativo)</button>' : ''}</div>
  <div class="tbl-wrap"><table class="tbl"><thead><tr>${pode ? '<th><input type="checkbox" id="todos" aria-label="Selecionar todos"></th>' : ''}<th>Código</th><th>Área</th><th>Posição</th><th>Prateleira</th><th>Descrição</th><th class="n">Materiais</th><th class="n">Peso</th><th></th></tr></thead><tbody>
  ${locais.map((l) => { const r = resumo(l); return `<tr class="${l.ativo === false ? 'inativo' : ''}">${pode ? `<td><input type="checkbox" data-sel="${l.id}" aria-label="Selecionar ${U.esc(l.codigo)}"></td>` : ''}<td data-l="Código"><b>${U.esc(l.codigo)}</b>${l.ativo === false ? ' ' + UI.badge('inativo', 'neutro') : ''}</td><td data-l="Área">${U.esc(l.area || '')}</td><td data-l="Posição">${U.esc(l.posicao || '')}</td><td data-l="Prateleira">${U.esc(l.prateleira || '')}</td>
    <td data-l="Descrição">${U.esc(l.descricao || '')}</td><td class="n" data-l="Materiais">${r.n}</td><td class="n" data-l="Peso">${U.kg(r.peso)}</td><td><div class="mini-acoes"><a class="btn sec pq" href="#/qr/L/${encodeURIComponent(l.codigo)}">Abrir</a>${pode ? `<button class="btn sec pq" data-ed="${l.id}">Editar</button>` : ''}</div></td></tr>`; }).join('')}</tbody></table></div>`;
  const editar = (l = {}) => { const m = UI.modal(l.id ? 'Editar local' : 'Novo local', `<form class="grid2">${UI.fld('Código (ex.: A01)', `<input name="codigo" value="${U.esc(l.codigo || '')}" required>`)}${UI.fld('Área', `<input name="area" value="${U.esc(l.area || '')}">`)}
      ${UI.fld('Posição', `<input name="posicao" value="${U.esc(l.posicao || '')}">`)}${UI.fld('Prateleira / nível', `<input name="prateleira" value="${U.esc(l.prateleira || '')}">`)}${UI.fld('Descrição / uso', `<input name="descricao" value="${U.esc(l.descricao || '')}">`, 'span2')}
      <label class="chk"><input type="checkbox" name="ativo" ${l.ativo !== false ? 'checked' : ''}> Ativo</label><div class="acoes span2"><button class="btn">Salvar</button></div></form>`);
    U.$('form', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); d.codigo = d.codigo.toUpperCase();
      UI.acao(e.submitter, async () => { await DB.commit([l.id ? { op: 'update', table: 'locais', id: l.id, versao: l.versao, patch: d } : { op: 'insert', table: 'locais', row: d }], { acao: 'Local ' + d.codigo }); m.fechar(); App.rota(); }); }; };
  const bn = U.$('#novo', el); if (bn) bn.onclick = () => editar();
  U.$$('[data-ed]', el).forEach((b) => (b.onclick = () => editar(DB.get('locais', b.dataset.ed))));
  const td = U.$('#todos', el); if (td) td.onchange = () => U.$$('[data-sel]', el).forEach((c) => (c.checked = td.checked));
  const is = U.$('#imp-sel', el); if (is) is.onclick = () => { const sel = U.$$('[data-sel]:checked', el).map((c) => ({ tipo: 'L', id: c.dataset.sel })); if (!sel.length) return UI.toast('Selecione os locais.', 'warn'); etiquetas(el, sel); };
  const ig = U.$('#imp-grp', el); if (ig) ig.onclick = () => { const mats = [...new Set(est.filter((e) => e.cliente_id === cli && e.qtd_fisica > 0).map((e) => e.material_id))]; if (!mats.length) return UI.toast('Cliente sem saldo.', 'warn'); etiquetas(el, mats.map((m) => ({ tipo: 'M', id: `${cli}~${m}` }))); };
};
function etiquetas(el, lista) {
  const info = (x) => {
    if (x.tipo === 'L') { const l = DB.get('locais', x.id); return { url: urlQR('L', l.codigo), t1: l.codigo, t2: l.descricao || `Área ${l.area || ''} ${l.posicao || ''}` }; }
    if (x.tipo === 'E') { const e = DB.get('estoque', x.id); const m = matDe(e?.material_id); return { url: urlQR('E', x.id), t1: `${m?.codigo} · ${UI.nomeLocal(e?.local_id)}`, t2: `${m?.descricao} — ${UI.nomeCliente(e?.cliente_id)} ${e?.corrida ? '· corrida ' + e.corrida : ''}` }; }
    const [c, mid] = x.id.split('~'); const m = matDe(mid); return { url: urlQR('M', x.id), t1: m?.codigo, t2: `${m?.descricao} — ${UI.nomeCliente(c)}` };
  };
  el.innerHTML = `${voltar('#/locais')}<div class="tit noprint"><h1>Etiquetas QR Code</h1><button class="btn grande" onclick="print()">🖨 Imprimir</button></div>
    <div class="etiquetas">${lista.map((x) => { const i = info(x); return `<div class="etq"><div class="etq-qr">${svgQR(i.url)}</div><div><b>${U.esc(i.t1)}</b><small>${U.esc(i.t2)}</small><span class="etq-rod">ABF Engenharia · SCMT · material de terceiros</span></div></div>`; }).join('')}</div>`;
}
// Visualização pela leitura do QR Code
PAGES.qr = (el, [tipo, idRaw]) => {
  const id = decodeURIComponent(idRaw || ''); let es = [], titulo = '', sub = '';
  if (tipo === 'L') { const l = DB.all('locais').find((x) => x.codigo === id); if (!l) { el.innerHTML = '<div class="vazio">Local não encontrado.</div>'; return; } es = DB.all('estoque').filter((e) => e.local_id === l.id); titulo = 'Local ' + l.codigo; sub = l.descricao || ''; }
  else if (tipo === 'E') { const e = DB.get('estoque', id); if (!e) { el.innerHTML = '<div class="vazio">Lote não encontrado.</div>'; return; } es = [e]; titulo = 'Lote ' + (e.corrida || matDe(e.material_id)?.codigo); sub = UI.nomeCliente(e.cliente_id); }
  else if (tipo === 'M') { const [c, mid] = id.split('~'); es = DB.all('estoque').filter((e) => e.cliente_id === c && e.material_id === mid); titulo = matDe(mid)?.codigo || 'Material'; sub = UI.nomeCliente(c); }
  const grupos = U.groupBy(es.filter((e) => e.qtd_fisica > 0 || e.qtd_reservada > 0), (e) => `${e.cliente_id}|${e.material_id}`);
  const recIt = DB.all('recebimento_itens'); const movs = DB.all('movimentos');
  el.innerHTML = `<div class="tit"><h1>📍 ${U.esc(titulo)}</h1><span class="mut">${U.esc(sub)}</span></div>
  ${Object.keys(grupos).length ? Object.entries(grupos).map(([k, lotes]) => { const [cid, mid] = k.split('|'); const m = matDe(mid); const ids = new Set(lotes.map((e) => e.id));
    const roms = [...new Set(recIt.filter((i) => ids.has(i.estoque_id)).map((i) => DB.get('recebimentos', i.recebimento_id)).filter(Boolean).map((r) => `${r.numero_abf}${r.romaneio_cliente ? ' / ' + r.romaneio_cliente : ''}`))];
    const hist = movs.filter((x) => ids.has(x.estoque_id)).sort((a, b) => b.criado_em.localeCompare(a.criado_em)).slice(0, 8);
    return `<div class="cartao qr-card"><p class="desc-g">${U.esc(m?.descricao)}</p><p><b>${U.esc(m?.codigo)}</b> · ${U.esc(m?.aco || '')} · Cliente <b>${U.esc(UI.nomeCliente(cid))}</b></p><p class="mut">${U.esc(CAT.dimensoesTexto(m))}</p>
      <div class="kpis mini"><div class="kpi ok"><span>Disponível</span><b>${U.esc(U.fmtUnidades(U.qtdPorUnidade(lotes, (e) => S.disp(e), (e) => e.unidade)))}</b></div><div class="kpi"><span>Físico</span><b>${U.esc(U.fmtUnidades(U.qtdPorUnidade(lotes, (e) => e.qtd_fisica, (e) => e.unidade)))}</b></div><div class="kpi info"><span>Reservado</span><b>${U.esc(U.fmtUnidades(U.qtdPorUnidade(lotes, (e) => e.qtd_reservada, (e) => e.unidade)))}</b></div><div class="kpi"><span>Peso</span><b>${U.kg(U.sum(lotes, (e) => S.pesoEstoque(e)))}</b></div></div>
      <p><b>Localização:</b> ${U.esc([...new Set(lotes.map((e) => UI.nomeLocal(e.local_id)))].join(', '))} · <b>Lotes/corridas:</b> ${U.esc(lotes.map((e) => e.corrida).filter(Boolean).join(', ') || 'não identificados')}</p>
      <p><b>Romaneios de origem:</b> ${U.esc(roms.join('; ') || '—')}</p>
      <div class="acoes">${PERM.algum('requisicao.registrar', 'requisicao.digital') ? `<a class="btn grande" href="#/requisicoes/nova?cliente=${cid}&material=${mid}">📝 Iniciar retirada</a>` : ''}<a class="btn sec" href="#/estoque/${mid}?cliente=${cid}">Ver no estoque</a></div>
      <details><summary>Histórico de movimentações</summary>${tabelaMovs(hist, { estornar: false })}</details></div>`; }).join('') : '<div class="vazio">Nenhum material com saldo nesta posição.</div>'}`;
};
// Leitor de QR Code pela câmera (com alternativa manual)
PAGES.scan = (el) => {
  el.innerHTML = `<div class="tit"><h1>Ler QR Code</h1></div><div class="cartao scan"><video id="cam" playsinline muted></video><canvas id="cv" hidden></canvas><p id="st" class="mut">Iniciando câmera…</p>
    <p class="mut">Também é possível apontar a câmera nativa do celular para a etiqueta: o link abre direto no SCMT.</p>
    <form id="man" class="row-in"><input name="cod" placeholder="Ou digite o código do local (ex.: A01)" required><button class="btn">Abrir</button></form></div>`;
  U.$('#man', el).onsubmit = (e) => { e.preventDefault(); location.hash = '#/qr/L/' + encodeURIComponent(e.target.cod.value.trim().toUpperCase()); };
  const video = U.$('#cam', el), cv = U.$('#cv', el), st = U.$('#st', el); let stream, ativo = true;
  const parar = () => { ativo = false; stream?.getTracks().forEach((t) => t.stop()); };
  window.addEventListener('hashchange', parar, { once: true });
  const achou = (txt) => { const i = txt.indexOf('#/qr/'); if (i >= 0) { parar(); location.hash = txt.slice(i); } else if (/^[A-Z0-9\-]{2,12}$/i.test(txt)) { parar(); location.hash = '#/qr/L/' + encodeURIComponent(txt); } else st.textContent = 'QR Code não pertence ao SCMT: ' + txt; };
  if (!navigator.mediaDevices?.getUserMedia) { st.textContent = 'Câmera indisponível (exige HTTPS). Use a busca manual.'; return; }
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then((s) => {
    stream = s; video.srcObject = s; video.play(); st.textContent = 'Aponte para a etiqueta QR Code…';
    const det = 'BarcodeDetector' in window ? new BarcodeDetector({ formats: ['qr_code'] }) : null; const ctx = cv.getContext('2d', { willReadFrequently: true });
    const loop = async () => { if (!ativo) return;
      if (video.readyState >= 2) {
        try { if (det) { const r = await det.detect(video); if (r[0]) return achou(r[0].rawValue); }
          else { cv.width = video.videoWidth; cv.height = video.videoHeight; ctx.drawImage(video, 0, 0); const img = ctx.getImageData(0, 0, cv.width, cv.height); const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' }); if (r) return achou(r.data); } } catch (e) { console.warn(e); }
      }
      setTimeout(loop, 180); };
    loop();
  }).catch((e) => { st.textContent = 'Não foi possível acessar a câmera: ' + e.message + '. Use a busca manual.'; });
};

// ====================================================================== CATÁLOGO
PAGES.catalogo = (el, p, q) => {
  const aba = q.aba || 'materiais';
  const tabs = `<div class="seg grande"><a class="${aba === 'materiais' ? 'on' : ''}" href="#/catalogo">Materiais cadastrados</a><a class="${aba === 'tecnico' ? 'on' : ''}" href="#/catalogo?aba=tecnico">Catálogos técnicos (dimensões e pesos)</a><a class="${aba === 'familias' ? 'on' : ''}" href="#/catalogo?aba=familias">Famílias e campos</a></div>`;
  if (aba === 'tecnico') return catalogoTecnico(el, tabs);
  if (aba === 'familias') { el.innerHTML = `<div class="tit"><h1>Catálogo de materiais</h1></div>${tabs}<div class="fam-doc">${Object.entries(CAT.FAMILIAS).map(([k, f]) => `<div class="cartao"><h3>${f.nome} <small class="mut">${f.pref}</small></h3><p>${f.campos.map((c) => U.esc(c.label)).join(' · ')}</p><p class="mut">Unidades: ${f.un.join(', ')} · Peso: ${f.catalogo ? 'peso nominal do catálogo técnico' : f.area ? 'calculado pela seção × densidade do aço' : k === 'CHAPA' ? 'espessura × área × densidade' : 'informado'}${f.especial ? ' · exige autorização' : ''}</p></div>`).join('')}</div>`; return; }
  const st = q.status || ''; const fam = q.fam || ''; const busca = q.q || '';
  const rows = DB.all('materiais').filter((m) => (!st || m.status === st) && (!fam || m.familia === fam) && (!busca || U.norm(`${m.codigo} ${m.descricao}`).includes(U.norm(busca)))).sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt', { numeric: true }));
  const stc = { ativo: ['Ativo', 'ok'], aguardando_autorizacao: ['Aguardando autorização', 'warn'], reprovado: ['Reprovado', 'err'], inativo: ['Inativo', 'neutro'] };
  const cols = [{ t: 'Código', v: (m) => m.codigo }, { t: 'Família', v: (m) => CAT.FAMILIAS[m.familia]?.nome }, { t: 'Descrição padronizada', v: (m) => m.descricao }, { t: 'Aço', v: (m) => m.aco || '—' }, { t: 'kg/m', v: (m) => U.num(m.peso_kg_m, 3), num: 1 }, { t: 'kg/peça', v: (m) => U.num(m.peso_peca, 3), num: 1 },
    { t: 'Origem do peso', v: (m) => m.origem_peso }, { t: 'Situação', h: (m) => UI.badge(...stc[m.status]) + (m.especial ? ' ' + UI.badge('especial', 'info') : '') + (m.retalho_de ? ' ' + UI.badge('retalho', 'info') : ''), v: (m) => stc[m.status][0] }];
  const pend = DB.all('materiais').filter((m) => m.status === 'aguardando_autorizacao').length;
  el.innerHTML = `<div class="tit"><h1>Catálogo de materiais</h1>${PERM.tem('catalogo.cadastrar') ? '<button class="btn grande" id="novo">＋ Novo material pelo catálogo</button>' : ''}</div>${tabs}
   ${pend ? `<p class="aviso">${pend} material(is) especial(is) aguardando autorização. <a href="#/catalogo?status=aguardando_autorizacao">Ver</a></p>` : ''}
   <p class="mut">O catálogo descreve o material (dimensão + especificação). Propriedade, saldos, lotes e movimentações ficam em registros separados, por cliente.</p>
   <form class="filtros" id="f">${UI.fld('Família', `<select name="fam">${UI.opts(Object.entries(CAT.FAMILIAS), ([k]) => k, ([, v]) => v.nome, fam, 'Todas')}</select>`)}${UI.fld('Situação', `<select name="status">${UI.opts(Object.entries(stc), ([k]) => k, ([, v]) => v[0], st, 'Todas')}</select>`)}
   ${UI.fld('Buscar', `<input type="search" name="q" value="${U.esc(busca)}">`)}<div class="acoes"><input type="hidden" name="aba" value="materiais"><button class="btn">Filtrar</button>${UI.botoesExport()}</div></form>${UI.tabela(cols, rows, { onRow: 1 })}`;
  U.$('#f', el).onsubmit = (e) => { e.preventDefault(); location.hash = '#/catalogo?' + new URLSearchParams(UI.dados(e.target)); };
  const bn = U.$('#novo', el); if (bn) bn.onclick = async () => { await UI.montarMaterial(); App.rota(); };
  UI.ligarExport(el, () => ({ titulo: 'Catalogo de materiais', cols, rows }));
  UI.ligarTabela(el, rows, (m) => {
    const usos = DB.all('estoque').filter((e) => e.material_id === m.id).length;
    const md = UI.modal(m.codigo, `<p class="desc-g">${U.esc(m.descricao)}</p><p class="mut">${U.esc(CAT.dimensoesTexto(m))}</p><dl class="dl"><dt>Família</dt><dd>${U.esc(CAT.FAMILIAS[m.familia]?.nome)}</dd><dt>Chave normalizada</dt><dd><code>${U.esc(m.chave)}</code></dd>
      <dt>Peso teórico</dt><dd>${m.peso_kg_m != null ? U.num(m.peso_kg_m, 4) + ' kg/m · ' : ''}${m.peso_kg_m2 != null ? U.num(m.peso_kg_m2, 3) + ' kg/m² · ' : ''}${m.peso_peca != null ? U.num(m.peso_peca, 3) + ' kg/peça' : ''} (${U.esc(m.origem_peso)})</dd><dt>Unidade padrão</dt><dd>${m.unidade_padrao}</dd>
      <dt>Cadastrado por</dt><dd>${U.esc(m.criado_por_nome || '—')} em ${U.dt(m.criado_em)}</dd>${m.especial ? `<dt>Justificativa</dt><dd>${U.esc(m.motivo_especial || '—')}</dd><dt>Autorização</dt><dd>${m.autorizado_por_nome ? U.esc(m.autorizado_por_nome) + ' em ' + U.dt(m.autorizado_em) : '—'}</dd>` : ''}
      ${m.retalho_de ? `<dt>Retalho de</dt><dd>${linhaMat(m.retalho_de)}</dd>` : ''}<dt>Posições de estoque</dt><dd>${usos}</dd></dl>
      <div class="acoes">${m.status === 'aguardando_autorizacao' && PERM.tem('catalogo.autorizar') ? '<button class="btn perigo" data-s="reprovado">Reprovar</button><button class="btn ok" data-s="ativo">✔ Autorizar</button>' : ''}
      ${PERM.tem('catalogo.gerenciar') && m.status === 'ativo' ? '<button class="btn sec" data-s="inativo">Inativar</button>' : ''}${PERM.tem('catalogo.gerenciar') && m.status === 'inativo' ? '<button class="btn sec" data-s="ativo">Reativar</button>' : ''}</div>`, { largo: true });
    U.$$('[data-s]', md).forEach((b) => (b.onclick = () => UI.acao(b, async () => { const patch = { status: b.dataset.s }; if (m.status === 'aguardando_autorizacao') Object.assign(patch, { autorizado_por_nome: DB.usuario.nome, autorizado_em: U.nowISO() });
      await DB.commit([{ op: 'update', table: 'materiais', id: m.id, versao: m.versao, patch }], { acao: `Material ${m.codigo}: ${b.textContent}` }); md.fechar(); App.rota(); })));
  });
};
function catalogoTecnico(el, tabs) {
  const rows = [...CAT.CATALOGO_REF.map((r) => ({ ...r, ref: true })), ...DB.all('catalogo_dimensoes')];
  const cols = [{ t: 'Catálogo', v: (r) => r.catalogo }, { t: 'Família', v: (r) => CAT.FAMILIAS[r.familia]?.nome || r.familia }, { t: 'Série', v: (r) => r.serie }, { t: 'Designação', v: (r) => r.designacao }, { t: 'kg/m', v: (r) => U.num(r.peso_kg_m, 2), x: (r) => r.peso_kg_m, num: 1 }, { t: 'Dimensões', v: (r) => (r.dims ? Object.entries(r.dims).map(([k, v]) => `${k}=${v}`).join(' ') : '') }];
  el.innerHTML = `<div class="tit"><h1>Catálogo de materiais</h1></div>${tabs}
  <div class="cartao"><h3>Importar catálogo de fabricante</h3><p>Planilha Excel (.xlsx) ou CSV com as colunas <code>familia, catalogo, serie, designacao, peso_kg_m</code> e, opcionalmente, colunas de dimensões (<code>d_mm, bf_mm, tw_mm, tf_mm</code>…). Famílias aceitas: ${Object.keys(CAT.FAMILIAS).filter((k) => CAT.FAMILIAS[k].catalogo).join(', ')}.</p>
  <p class="mut">Ao cadastrar um perfil, o usuário escolhe o catálogo e só vê as séries e pesos existentes nele. O catálogo "${U.esc(CAT.REF)}" traz valores nominais de referência; para prestação de contas, prefira o catálogo do fabricante.</p>
  <div class="acoes"><button class="btn sec" id="modelo">⬇ Baixar modelo</button>${PERM.tem('catalogo.gerenciar') ? '<label class="btn">⬆ Importar planilha<input type="file" id="imp" accept=".xlsx,.xls,.csv" hidden></label>' : ''}${UI.botoesExport()}</div></div>
  ${UI.tabela(cols, rows, { limite: 300 })}`;
  U.$('#modelo', el).onclick = () => { const ws = XLSX.utils.aoa_to_sheet([['familia', 'catalogo', 'serie', 'designacao', 'peso_kg_m', 'd_mm', 'bf_mm', 'tw_mm', 'tf_mm'], ['PERFIL_W', 'Fabricante X 2026', 'W200', 'W200 x 26,6', 26.6, 207, 133, 5.8, 8.4]]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'catalogo'); XLSX.writeFile(wb, 'modelo_catalogo_SCMT.xlsx'); };
  UI.ligarExport(el, () => ({ titulo: 'Catalogos tecnicos', cols, rows }));
  const imp = U.$('#imp', el); if (imp) imp.onchange = async () => {
    const f = imp.files[0]; if (!f) return;
    try {
      const wb = XLSX.read(await f.arrayBuffer()); const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      const exist = new Set(DB.all('catalogo_dimensoes').map((r) => `${r.familia}|${r.catalogo}|${r.designacao}`)); const ops = []; const erros = [];
      linhas.forEach((l, i) => { const fam = String(l.familia).trim().toUpperCase(); const cat = String(l.catalogo).trim(); const des = String(l.designacao).trim(); const kg = U.parseNum(l.peso_kg_m);
        if (!CAT.FAMILIAS[fam]?.catalogo) return erros.push(`Linha ${i + 2}: família inválida`); if (!cat || !des || !(kg > 0)) return erros.push(`Linha ${i + 2}: dados incompletos`);
        const k = `${fam}|${cat}|${des}`; if (exist.has(k)) return; exist.add(k);
        const dims = Object.fromEntries(Object.entries(l).filter(([c]) => !['familia', 'catalogo', 'serie', 'designacao', 'peso_kg_m'].includes(c) && l[c] !== '').map(([c, v]) => [c, U.parseNum(v) ?? v]));
        ops.push({ op: 'insert', table: 'catalogo_dimensoes', row: { familia: fam, catalogo: cat, serie: String(l.serie || des.split(' ')[0]).trim(), designacao: des, peso_kg_m: kg, dims } }); });
      if (!ops.length) throw new ErroSCMT('Nenhuma linha nova para importar. ' + erros.slice(0, 3).join('; '));
      await DB.commit(ops, { acao: 'Importação de catálogo técnico ' + f.name });
      UI.toast(`${ops.length} linha(s) importada(s).${erros.length ? ` ${erros.length} ignorada(s).` : ''}`, erros.length ? 'warn' : 'ok', 8000); App.rota();
    } catch (e) { UI.toast(e.message, 'err', 8000); }
  };
}

// ====================================================================== RELATÓRIOS
const RELATORIOS = {
  inventario: { t: 'Inventário atualizado', d: 'Saldo físico, reservado e disponível por lote e local.' },
  entradas: { t: 'Entradas por romaneio', d: 'Itens recebidos com romaneio do cliente e da ABF.' },
  saidas: { t: 'Saídas por OF', d: 'Materiais entregues à fabricação (não significa consumo).' },
  historico: { t: 'Histórico de materiais', d: 'Todas as movimentações, por material, com usuário e data.' },
  requisicoes: { t: 'Requisições pendentes e atendidas', d: 'Itens solicitados, reservados e entregues.' },
  proprios: { t: 'Materiais próprios da ABF utilizados', d: 'Por cliente e OF, com custo e situação de ressarcimento.' },
  sobras: { t: 'Controle de sobras e retalhos', d: 'Sobras, retalhos, sucatas, danificados e devoluções.' },
  div_receb: { t: 'Divergências de recebimento', d: 'Faltas, excessos, avarias e divergências documentais.' },
  div_inv: { t: 'Divergências de inventário', d: 'Diferenças contagem × sistema e pendências de rastreabilidade.' },
  conciliacao: { t: 'Conciliação de materiais por cliente', d: 'Recebido, disponível, destinado à fabricação, devolvido, sobras e sucatas.' },
  auditoria: { t: 'Trilha de auditoria', d: 'Inclusões e alterações com usuário, data e valores anteriores.' },
};
PAGES.relatorios = async (el, _p, q) => {
  const r = q.r; if (!r || !RELATORIOS[r]) {
    el.innerHTML = `<div class="tit"><h1>Relatórios e prestação de contas</h1></div><div class="tiles rel">${Object.entries(RELATORIOS).filter(([k]) => k !== 'auditoria' || PERM.algum('usuarios.gerenciar', 'requisicao.aprovar')).map(([k, v]) => `<a class="tile" href="#/relatorios?r=${k}"><b>${v.t}</b><small>${v.d}</small></a>`).join('')}</div>`; return;
  }
  if (r === 'auditoria' && DB.modo === 'supabase') await DB.a.carregarAuditoria();
  const f = { cliente: q.cliente ?? App.clienteAtivo(), of: q.of || '', de: q.de || '', ate: q.ate || '', q: q.q || '', st: q.st || '' };
  const noPer = (iso) => (!f.de || (iso || '').slice(0, 10) >= f.de) && (!f.ate || (iso || '').slice(0, 10) <= f.ate);
  const okCO = (x) => (!f.cliente || x.cliente_id === f.cliente) && (!f.of || x.of_id === f.of);
  const txt = (s) => !f.q || U.norm(s).includes(U.norm(f.q));
  const mt = (id) => matDe(id) || {}; const mdesc = (id) => `${mt(id).codigo || ''} ${mt(id).descricao || ''}`;
  let cols = [], rows = [], extra = '';
  const C = { cli: { t: 'Cliente', v: (x) => UI.nomeCliente(x.cliente_id) }, of: { t: 'OF', v: (x) => UI.nomeOf(x.of_id) }, cod: { t: 'Código', v: (x) => mt(x.material_id).codigo }, desc: { t: 'Descrição', v: (x) => mt(x.material_id).descricao } };
  switch (r) {
    case 'inventario':
      rows = DB.all('estoque').filter((e) => okCO(e) && e.qtd_fisica > 0 && txt(mdesc(e.material_id) + UI.nomeLocal(e.local_id)));
      cols = [C.cli, C.of, C.cod, C.desc, { t: 'Aço', v: (e) => mt(e.material_id).aco }, { t: 'Local', v: (e) => UI.nomeLocal(e.local_id) }, { t: 'Corrida', v: (e) => e.corrida || '' }, { t: 'Un.', v: (e) => e.unidade },
        { t: 'Físico', v: (e) => U.num(e.qtd_fisica, 3), x: (e) => e.qtd_fisica, num: 1 }, { t: 'Reservado', v: (e) => U.num(e.qtd_reservada, 3), x: (e) => e.qtd_reservada, num: 1 }, { t: 'Disponível', v: (e) => U.num(S.disp(e), 3), x: (e) => S.disp(e), num: 1 }, { t: 'Peso (kg)', v: (e) => U.num(S.pesoEstoque(e), 2), x: (e) => S.pesoEstoque(e), num: 1 }];
      extra = totaisUn(rows, (e) => e.qtd_fisica, (e) => S.pesoEstoque(e)); break;
    case 'entradas': {
      const recs = U.byId(DB.all('recebimentos'));
      rows = DB.all('recebimento_itens').map((i) => ({ ...i, rec: recs[i.recebimento_id] })).filter((i) => i.rec && okCO(i.rec) && noPer(i.rec.data_hora) && txt(`${i.rec.numero_abf} ${i.rec.romaneio_cliente} ${mdesc(i.material_id)}`)).sort((a, b) => a.rec.data_hora.localeCompare(b.rec.data_hora));
      cols = [{ t: 'Data', v: (i) => U.dt(i.rec.data_hora) }, { t: 'Rom. ABF', v: (i) => i.rec.numero_abf }, { t: 'Rom. cliente', v: (i) => i.rec.romaneio_cliente }, { t: 'Cliente', v: (i) => UI.nomeCliente(i.rec.cliente_id) }, { t: 'OF', v: (i) => UI.nomeOf(i.rec.of_id) }, C.cod, C.desc,
        { t: 'Qtd', v: (i) => U.num(i.qtd, 3), x: (i) => i.qtd, num: 1 }, { t: 'Un.', v: (i) => i.unidade }, { t: 'Peso teórico', v: (i) => U.num(i.peso_total_teorico, 2), x: (i) => i.peso_total_teorico, num: 1 }, { t: 'Peso aferido', v: (i) => U.num(i.peso_aferido, 2), x: (i) => i.peso_aferido, num: 1 }, { t: 'Corrida', v: (i) => i.corrida || '' }, { t: 'Status', v: (i) => (i.rec.status === 'estornado' ? 'Estornado' : 'Ativo') }];
      extra = totaisUn(rows.filter((i) => i.rec.status !== 'estornado'), (i) => i.qtd, (i) => i.peso_total_teorico); break; }
    case 'saidas': case 'historico': {
      const tipos = r === 'saidas' ? ['SAIDA', 'ESTORNO_SAIDA', 'RETORNO', 'ESTORNO_RETORNO'] : null;
      rows = DB.all('movimentos').filter((m) => okCO(m) && noPer(m.criado_em) && (!tipos || tipos.includes(m.tipo)) && txt(`${mdesc(m.material_id)} ${m.documento} ${m.usuario_nome}`)).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
      cols = [{ t: 'Data/hora', v: (m) => U.dt(m.criado_em) }, { t: 'Tipo', v: (m) => tipoMovTexto(m.tipo) }, C.cli, C.of, C.cod, C.desc, { t: 'Qtd', v: (m) => U.num(m.qtd, 3), x: (m) => m.qtd, num: 1 }, { t: 'Un.', v: (m) => m.unidade },
        { t: 'Δ físico', v: (m) => U.num(m.d_fisico, 3), x: (m) => m.d_fisico, num: 1 }, { t: 'Peso (kg)', v: (m) => U.num(m.peso_kg, 2), x: (m) => m.peso_kg, num: 1 }, { t: 'Local', v: (m) => UI.nomeLocal(m.local_id) }, { t: 'Documento', v: (m) => m.documento }, { t: 'Usuário', v: (m) => m.usuario_nome }, { t: 'Obs.', v: (m) => m.obs || '' }];
      if (r === 'saidas') { const a = S.agregar(rows); extra = `<p><b>Destinado à fabricação (líquido de retornos):</b> ${U.kg(a.p_fabricacao - a.p_retornado)} — materiais entregues não são considerados consumidos.</p>`; }
      break; }
    case 'requisicoes': {
      const reqs = U.byId(DB.all('requisicoes'));
      rows = DB.all('requisicao_itens').map((i) => ({ ...i, req: reqs[i.requisicao_id] })).filter((i) => i.req && okCO(i.req) && noPer(i.req.data_solicitacao) && (!f.st || (f.st === 'pend' ? i.qtd_entregue < i.qtd_solicitada && !['cancelada', 'reprovada'].includes(i.req.status) && !i.req.encerrada : i.qtd_entregue > 0)) && txt(`${i.req.numero} ${i.req.encarregado} ${mdesc(i.material_id)}`));
      cols = [{ t: 'Requisição', v: (i) => i.req.numero }, { t: 'Data', v: (i) => U.d(i.req.data_solicitacao) }, { t: 'Encarregado', v: (i) => i.req.encarregado }, { t: 'Cliente', v: (i) => UI.nomeCliente(i.req.cliente_id) }, { t: 'OF', v: (i) => UI.nomeOf(i.req.of_id) }, { t: 'Etapa', v: (i) => i.req.etapa }, C.cod, C.desc,
        { t: 'Solicitado', v: (i) => U.num(i.qtd_solicitada, 3), x: (i) => i.qtd_solicitada, num: 1 }, { t: 'Reservado', v: (i) => U.num(i.qtd_reservada, 3), x: (i) => i.qtd_reservada, num: 1 }, { t: 'Entregue', v: (i) => U.num(i.qtd_entregue, 3), x: (i) => i.qtd_entregue, num: 1 }, { t: 'Un.', v: (i) => i.unidade }, { t: 'Status', v: (i) => STATUS_REQ[i.req.status] }];
      extra = `<div class="row-in">${UI.fld('Situação', `<select id="st-sel"><option value="">Todas</option><option value="pend" ${f.st === 'pend' ? 'selected' : ''}>Pendentes de atendimento</option><option value="atend" ${f.st === 'atend' ? 'selected' : ''}>Atendidas (com entrega)</option></select>`)}</div>`; break; }
    case 'proprios':
      rows = DB.all('materiais_proprios').filter((x) => okCO(x) && noPer(x.criado_em) && txt(`${x.material_descricao || mdesc(x.material_id)} ${x.ref_erp} ${x.requisicao_numero}`));
      cols = [{ t: 'Data', v: (x) => U.d(x.criado_em) }, C.cli, C.of, { t: 'Material', v: (x) => (x.material_id ? mdesc(x.material_id) : x.material_descricao) }, { t: 'Qtd', v: (x) => U.num(x.qtd, 3), x: (x) => x.qtd, num: 1 }, { t: 'Un.', v: (x) => x.unidade }, { t: 'Peso (kg)', v: (x) => U.num(x.peso_kg, 2), x: (x) => x.peso_kg, num: 1 },
        { t: 'Custo unit.', v: (x) => U.brl(x.custo_unit), x: (x) => x.custo_unit, num: 1 }, { t: 'Custo total', v: (x) => U.brl(x.custo_total), x: (x) => x.custo_total, num: 1 }, { t: 'Motivo', v: (x) => x.motivo }, { t: 'Requisição', v: (x) => x.requisicao_numero }, { t: 'Ref. ERP', v: (x) => x.ref_erp },
        { t: 'Autorizado por', v: (x) => x.autorizado_por }, { t: 'Previsão reposição', v: (x) => U.d(x.previsao_reposicao) }, { t: 'Situação', v: (x) => STATUS_PROP[x.status] }, { t: 'Negociação', v: (x) => x.situacao_comercial || '' }];
      extra = `<div class="kpis mini">${Object.entries(U.groupBy(rows, (x) => `${UI.nomeCliente(x.cliente_id)} / OF ${UI.nomeOf(x.of_id)}`)).map(([k, l]) => `<div class="kpi"><span>${U.esc(k)}</span><b>${U.brl(U.sum(l, (x) => x.custo_total))}</b><small>${l.length} registros · ${U.kg(U.sum(l, (x) => x.peso_kg))}</small></div>`).join('')}</div>`; break;
    case 'sobras':
      rows = DB.all('retornos').filter((x) => okCO(x) && noPer(x.criado_em) && txt(`${mdesc(x.material_origem_id)} ${mdesc(x.material_id)} ${x.dimensoes_rem}`));
      cols = [{ t: 'Data', v: (x) => U.dt(x.criado_em) }, { t: 'Tipo', v: (x) => TIPOS_RET[x.tipo] }, C.cli, C.of, { t: 'Material de origem', v: (x) => mdesc(x.material_origem_id) }, { t: 'Material resultante', v: (x) => (x.material_id !== x.material_origem_id ? mdesc(x.material_id) : '') }, { t: 'Dimensões remanescentes', v: (x) => x.dimensoes_rem || '' },
        { t: 'Qtd', v: (x) => U.num(x.qtd, 3), x: (x) => x.qtd, num: 1 }, { t: 'Un.', v: (x) => x.unidade }, { t: 'Peso (kg)', v: (x) => U.num(x.peso_kg, 2), x: (x) => x.peso_kg, num: 1 }, { t: 'Condição', v: (x) => x.condicao }, { t: 'Local', v: (x) => UI.nomeLocal(x.local_id) }, { t: 'Responsável', v: (x) => x.responsavel_nome }, { t: 'Situação', v: (x) => STATUS_RET[x.status] }];
      extra = `<div class="kpis mini">${Object.entries(U.groupBy(rows, (x) => x.tipo)).map(([k, l]) => `<div class="kpi"><span>${TIPOS_RET[k]}</span><b>${U.kg(U.sum(l, (x) => x.peso_kg))}</b><small>${l.length} registros</small></div>`).join('')}</div>`; break;
    case 'div_receb': {
      const recs = U.byId(DB.all('recebimentos'));
      rows = [...DB.all('recebimento_itens').filter((i) => i.divergencia_tipo).map((i) => ({ rec: recs[i.recebimento_id], i })), ...DB.all('recebimentos').filter((x) => x.divergencias).map((x) => ({ rec: x, i: null }))]
        .filter((x) => x.rec && okCO(x.rec) && noPer(x.rec.data_hora) && txt(`${x.rec.numero_abf} ${x.rec.romaneio_cliente} ${x.i ? mdesc(x.i.material_id) : ''}`)).sort((a, b) => a.rec.data_hora.localeCompare(b.rec.data_hora));
      cols = [{ t: 'Data', v: (x) => U.dt(x.rec.data_hora) }, { t: 'Rom. ABF', v: (x) => x.rec.numero_abf }, { t: 'Rom. cliente', v: (x) => x.rec.romaneio_cliente }, { t: 'Cliente', v: (x) => UI.nomeCliente(x.rec.cliente_id) }, { t: 'OF', v: (x) => UI.nomeOf(x.rec.of_id) },
        { t: 'Material', v: (x) => (x.i ? mdesc(x.i.material_id) : '(geral)') }, { t: 'Qtd romaneio', v: (x) => (x.i ? U.num(x.i.qtd_romaneio, 3) : ''), num: 1 }, { t: 'Qtd recebida', v: (x) => (x.i ? U.num(x.i.qtd, 3) : ''), num: 1 }, { t: 'Diferença', v: (x) => (x.i && x.i.qtd_romaneio != null ? U.num(x.i.qtd - x.i.qtd_romaneio, 3) : ''), num: 1 },
        { t: 'Tipo', v: (x) => (x.i ? x.i.divergencia_tipo : 'Divergência geral') }, { t: 'Descrição', v: (x) => (x.i ? x.i.divergencia_obs : x.rec.divergencias) || '' }, { t: 'Responsável', v: (x) => x.rec.responsavel_nome }]; break; }
    case 'div_inv': {
      const invs = U.byId(DB.all('inventarios'));
      rows = DB.all('inventario_itens').filter((i) => (i.status === 'pendencia' || (i.qtd_sistema > 0 && Math.abs(i.divergencia || 0) > 1e-9)) && (!f.cliente || !i.cliente_id || i.cliente_id === f.cliente) && noPer(i.criado_em) && txt(`${mdesc(i.material_id)} ${i.material_texto}`));
      cols = [{ t: 'Inventário', v: (i) => invs[i.inventario_id]?.codigo }, { t: 'Data', v: (i) => U.dt(i.criado_em) }, { t: 'Local', v: (i) => UI.nomeLocal(i.local_id) }, { t: 'Cliente', v: (i) => (i.cliente_id ? UI.nomeCliente(i.cliente_id) : 'Não identificado') }, { t: 'Material', v: (i) => (i.material_id ? mdesc(i.material_id) : `[não classificado] ${i.material_texto || ''}`) },
        { t: 'Contado', v: (i) => U.num(i.qtd_contada, 3), num: 1 }, { t: 'Sistema', v: (i) => U.num(i.qtd_sistema, 3), num: 1 }, { t: 'Diferença', v: (i) => U.num(i.divergencia, 3), num: 1 }, { t: 'Un.', v: (i) => i.unidade }, { t: 'Situação', v: (i) => (i.status === 'pendencia' ? 'Pendência de rastreabilidade' : i.status) }, { t: 'Obs.', v: (i) => i.obs || '' }, { t: 'Contado por', v: (i) => i.contado_por_nome }]; break; }
    case 'conciliacao': {
      const movs = DB.all('movimentos').filter((m) => okCO(m) && (!f.ate || m.criado_em.slice(0, 10) <= f.ate));
      const est = DB.all('estoque').filter(okCO); const rets = DB.all('retornos').filter((x) => okCO(x) && x.status !== 'recusado' && (!f.ate || x.criado_em.slice(0, 10) <= f.ate));
      const chaves = new Set([...movs.map((m) => `${m.material_id}|${m.unidade}`), ...est.map((e) => `${e.material_id}|${e.unidade}`)]);
      rows = [...chaves].map((k) => { const [mid, un] = k.split('|'); const a = S.agregar(movs.filter((m) => m.material_id === mid && m.unidade === un)); const es = est.filter((e) => e.material_id === mid && e.unidade === un);
        const sobOrig = rets.filter((x) => x.material_origem_id === mid && ['sobra_chapa', 'retalho_perfil', 'reaproveitavel'].includes(x.tipo)); const suc = rets.filter((x) => x.material_origem_id === mid && x.tipo === 'sucata'); const dan = rets.filter((x) => x.material_origem_id === mid && x.tipo === 'danificado');
        return { material_id: mid, un, a, fis: U.sum(es, (e) => e.qtd_fisica), res: U.sum(es, (e) => e.qtd_reservada), disp: U.sum(es, (e) => S.disp(e)), peso: U.sum(es, (e) => S.pesoEstoque(e)),
          sobras: U.sum(sobOrig, (x) => x.peso_kg), sucata: U.sum(suc, (x) => x.peso_kg), danif: U.sum(dan, (x) => x.peso_kg), recalc: U.round(a.recebido + a.retornado + a.sobras + a.ajuste - a.fabricacao - a.devolvido - a.danificado, 6) };
      }).filter((x) => txt(mdesc(x.material_id))).sort((a, b) => (mt(a.material_id).descricao || '').localeCompare(mt(b.material_id).descricao || '', 'pt', { numeric: true }));
      cols = [C.cod, C.desc, { t: 'Un.', v: (x) => x.un }, { t: 'Recebido', v: (x) => U.num(x.a.recebido, 3), x: (x) => U.round(x.a.recebido, 3), num: 1 }, { t: 'Destinado à fabricação', v: (x) => U.num(x.a.fabricacao, 3), x: (x) => U.round(x.a.fabricacao, 3), num: 1 },
        { t: 'Retornado da fabricação', v: (x) => U.num(x.a.retornado, 3), x: (x) => U.round(x.a.retornado, 3), num: 1 }, { t: 'Devolvido ao cliente', v: (x) => U.num(x.a.devolvido, 3), x: (x) => U.round(x.a.devolvido, 3), num: 1 }, { t: 'Baixa danificado', v: (x) => U.num(x.a.danificado, 3), num: 1 },
        { t: 'Entrada de sobra/retalho', v: (x) => U.num(x.a.sobras, 3), num: 1 }, { t: 'Ajustes inventário', v: (x) => U.num(x.a.ajuste, 3), num: 1 }, { t: 'Saldo físico', v: (x) => U.num(x.fis, 3), x: (x) => U.round(x.fis, 3), num: 1 }, { t: 'Reservado', v: (x) => U.num(x.res, 3), num: 1 }, { t: 'Disponível', v: (x) => U.num(x.disp, 3), x: (x) => U.round(x.disp, 3), num: 1 },
        { t: 'Peso em estoque (kg)', v: (x) => U.num(x.peso, 2), x: (x) => U.round(x.peso, 2), num: 1 }, { t: 'Peso fabricação (kg)', v: (x) => U.num(x.a.p_fabricacao - x.a.p_retornado, 2), x: (x) => U.round(x.a.p_fabricacao - x.a.p_retornado, 2), num: 1 }, { t: 'Sobras geradas (kg)', v: (x) => U.num(x.sobras, 2), num: 1 }, { t: 'Sucata (kg)', v: (x) => U.num(x.sucata, 2), num: 1 },
        { t: 'Conferência', h: (x) => (f.ate || Math.abs(x.recalc - x.fis) < 1e-6 ? UI.badge('OK', 'ok') : UI.badge('Verificar', 'err')), v: (x) => (f.ate || Math.abs(x.recalc - x.fis) < 1e-6 ? 'OK' : 'Verificar') }];
      const pR = U.sum(rows, (x) => x.a.p_recebido), pF = U.sum(rows, (x) => x.a.p_fabricacao - x.a.p_retornado), pD = U.sum(rows, (x) => x.a.p_devolvido);
      extra = `<div class="kpis mini"><div class="kpi azul"><span>Recebido</span><b>${U.kg(pR)}</b></div><div class="kpi"><span>Em estoque (físico)</span><b>${U.kg(U.sum(rows, (x) => x.peso))}</b></div><div class="kpi"><span>Destinado à fabricação</span><b>${U.kg(pF)}</b><small>entregue ≠ consumido</small></div>
        <div class="kpi"><span>Devolvido ao cliente</span><b>${U.kg(pD)}</b></div><div class="kpi"><span>Sobras/retalhos gerados</span><b>${U.kg(U.sum(rows, (x) => x.sobras))}</b></div><div class="kpi"><span>Sucatas</span><b>${U.kg(U.sum(rows, (x) => x.sucata))}</b></div></div>
        <p class="mut">Conferência: recebido + retornos + entradas de sobra ± ajustes − fabricação − devoluções − baixas = saldo físico. Quantidades por unidade de medida de cada material; pesos teóricos/aferidos em kg.</p>`; break; }
    case 'auditoria':
      rows = DB.all('auditoria').filter((x) => noPer(x.criado_em) && txt(`${x.usuario_nome} ${x.tabela} ${x.descricao} ${x.acao}`)).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
      cols = [{ t: 'Data/hora', v: (x) => U.dt(x.criado_em) }, { t: 'Usuário', v: (x) => x.usuario_nome }, { t: 'Ação', v: (x) => x.acao }, { t: 'Tabela', v: (x) => x.tabela }, { t: 'Descrição', v: (x) => x.descricao },
        { t: 'Alterações', v: (x) => (x.antes ? Object.keys(x.depois || {}).filter((k) => !['versao', 'atualizado_em'].includes(k) && JSON.stringify(x.antes[k]) !== JSON.stringify(x.depois[k])).map((k) => `${k}: ${JSON.stringify(x.antes[k])} → ${JSON.stringify(x.depois[k])}`).join('; ').slice(0, 400) : '') }]; break;
  }
  const filtroPer = !['inventario'].includes(r);
  el.innerHTML = `${voltar('#/relatorios', 'Relatórios')}<div class="tit"><h1>${RELATORIOS[r].t}</h1></div>
   <form class="filtros" id="f"><input type="hidden" name="r" value="${r}"><input type="hidden" name="st" value="${f.st}">${r !== 'auditoria' ? UI.clienteOfHtml(f.cliente, f.of, { todos: true, nomeC: 'cliente', nomeO: 'of' }) : ''}
   ${filtroPer ? UI.fld(r === 'conciliacao' ? 'Posição até' : 'De', r === 'conciliacao' ? `<input type="date" name="ate" value="${f.ate}">` : `<input type="date" name="de" value="${f.de}">`) + (r !== 'conciliacao' ? UI.fld('Até', `<input type="date" name="ate" value="${f.ate}">`) : '') : ''}
   ${UI.fld('Material / documento', `<input type="search" name="q" value="${U.esc(f.q)}">`)}<div class="acoes"><button class="btn">Aplicar</button>${UI.botoesExport()}</div></form>${extra}
   <p class="mut">${rows.length} registro(s).</p>${UI.tabela(cols, rows, { limite: 400 })}`;
  UI.ligarClienteOf(U.$('#f', el), { todos: true });
  U.$('#f', el).onsubmit = (e) => { e.preventDefault(); location.hash = '#/relatorios?' + new URLSearchParams(UI.dados(e.target)); };
  const ss = U.$('#st-sel', el); if (ss) ss.onchange = () => { U.$('[name=st]', el).value = ss.value; U.$('#f', el).requestSubmit(); };
  const sub = [f.cliente ? 'Cliente: ' + UI.nomeCliente(f.cliente) : 'Todos os clientes', f.of ? 'OF ' + UI.nomeOf(f.of) : '', f.de ? 'de ' + U.d(f.de) : '', f.ate ? 'até ' + U.d(f.ate) : '', f.q ? 'filtro: ' + f.q : ''].filter(Boolean).join(' · ') + ` — gerado em ${U.dt(U.nowISO())} por ${DB.usuario.nome}`;
  UI.ligarExport(el, () => ({ titulo: RELATORIOS[r].t, cols: cols.map((c) => ({ ...c, v: c.v || ((x) => (c.h ? c.h(x).replace(/<[^>]+>/g, '') : '')) })), rows, sub }));
};
function totaisUn(rows, fq, fp) { return `<p><b>Totais:</b> ${U.esc(U.fmtUnidades(U.qtdPorUnidade(rows, fq, (x) => x.unidade)))} · <b>${U.kg(U.sum(rows, fp))}</b></p>`; }

// ====================================================================== CONFIGURAÇÕES
PAGES.config = (el, _p, q) => {
  const abas = [['usuarios', 'Usuários', 'usuarios.gerenciar'], ['permissoes', 'Permissões', 'usuarios.gerenciar'], ['clientes', 'Clientes e OFs', 'config.gerenciar'], ['geral', 'Geral', 'config.gerenciar'], ['backup', 'Backup e banco de dados', 'config.gerenciar']].filter((a) => PERM.tem(a[2]));
  const aba = abas.find((a) => a[0] === q.aba)?.[0] || abas[0]?.[0];
  el.innerHTML = `<div class="tit"><h1>Configurações</h1></div><div class="seg grande">${abas.map(([k, t]) => `<a class="${aba === k ? 'on' : ''}" href="#/config?aba=${k}">${t}</a>`).join('')}</div><div id="cfg"></div>`;
  const c = U.$('#cfg', el); ({ usuarios: cfgUsuarios, permissoes: cfgPermissoes, clientes: cfgClientes, geral: cfgGeral, backup: cfgBackup })[aba]?.(c);
};
function cfgUsuarios(el) {
  const us = DB.all('usuarios').sort((a, b) => a.nome.localeCompare(b.nome));
  el.innerHTML = `<div class="acoes"><button class="btn" id="novo">＋ Novo usuário</button></div>${DB.modo === 'supabase' ? '<p class="mut">Usuários que criaram conta pela tela de login aparecem como inativos até serem liberados aqui.</p>' : ''}
   ${UI.tabela([{ t: 'Nome', v: (u) => u.nome }, { t: 'E-mail', v: (u) => u.email }, { t: 'Perfil', v: (u) => PERFIS[u.perfil] }, { t: 'Situação', h: (u) => UI.badge(u.ativo ? 'Ativo' : 'Inativo', u.ativo ? 'ok' : 'neutro') }, { t: 'Cadastro', v: (u) => U.d(u.criado_em) }], us, { onRow: 1 })}`;
  U.$('#novo', el).onclick = () => { const m = UI.modal('Novo usuário', `<form class="grid2">${UI.fld('Nome', '<input name="nome" required>')}${UI.fld('E-mail', '<input type="email" name="email" required>')}${UI.fld('Perfil', `<select name="perfil">${UI.opts(Object.entries(PERFIS), ([k]) => k, ([, v]) => v, 'almoxarife')}</select>`)}
    ${UI.fld('Senha inicial (mín. 6)', '<input name="senha" minlength="6" required>')}<p class="mut span2">O usuário deverá trocar a senha no primeiro acesso.</p><div class="acoes span2"><button class="btn">Cadastrar</button></div></form>`);
    U.$('form', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); UI.acao(e.submitter, async () => { await DB.a.criarUsuario(d); m.fechar(); UI.toast('Usuário cadastrado.'); App.rota(); }); }; };
  UI.ligarTabela(el, us, (u) => { const m = UI.modal('Usuário: ' + u.nome, `<form class="grid2">${UI.fld('Nome', `<input name="nome" value="${U.esc(u.nome)}" required>`)}${UI.fld('Perfil', `<select name="perfil" ${u.id === DB.usuario.id ? 'disabled' : ''}>${UI.opts(Object.entries(PERFIS), ([k]) => k, ([, v]) => v, u.perfil)}</select>`)}
    <label class="chk"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''} ${u.id === DB.usuario.id ? 'disabled' : ''}> Ativo</label>${DB.modo === 'local' ? UI.fld('Redefinir senha (opcional)', '<input name="senha" minlength="6">') : ''}<div class="acoes span2"><button class="btn">Salvar</button></div></form>`);
    U.$('form', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); UI.acao(e.submitter, async () => { const patch = { nome: d.nome }; if (u.id !== DB.usuario.id) Object.assign(patch, { perfil: d.perfil, ativo: d.ativo });
      if (d.senha) { const salt = U.uuid(); Object.assign(patch, { salt, senha_hash: await U.sha256(salt + d.senha), trocar_senha: true }); }
      await DB.commit([{ op: 'update', table: 'usuarios', id: u.id, versao: u.versao, patch }], { acao: 'Alteração de usuário ' + u.email }); m.fechar(); App.rota(); }); }; });
}
function cfgPermissoes(el) {
  const mz = U.clone(PERM.matriz()); const perfis = ['almoxarife', 'encarregado', 'planejamento'];
  el.innerHTML = `<p class="mut">O administrador possui todas as permissões. No banco compartilhado, as regras de segurança (RLS) também restringem gravações por perfil.</p>
   <div class="tbl-wrap"><table class="tbl perm"><thead><tr><th>Permissão</th>${perfis.map((p) => `<th>${PERFIS[p]}</th>`).join('')}</tr></thead><tbody>${Object.entries(PERMISSOES).map(([k, t]) => `<tr><td>${t}</td>${perfis.map((p) => `<td class="c"><input type="checkbox" data-p="${p}" data-k="${k}" ${(mz[p] || []).includes(k) ? 'checked' : ''} aria-label="${U.esc(t)} — ${PERFIS[p]}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
   <div class="acoes"><button class="btn sec" id="padrao">Restaurar padrão</button><button class="btn" id="salvar">Salvar permissões</button></div>`;
  const salvar = (v) => DB.commit([DB.configOp('permissoes', v)], { acao: 'Alteração de permissões' });
  U.$('#salvar', el).onclick = (e) => UI.acao(e.currentTarget, async () => { const n = {}; perfis.forEach((p) => (n[p] = U.$$(`[data-p=${p}]:checked`, el).map((c) => c.dataset.k))); await salvar(n); UI.toast('Permissões salvas.'); App._layout = false; App.rota(); });
  U.$('#padrao', el).onclick = (e) => UI.acao(e.currentTarget, async () => { await salvar(PERM_PADRAO); UI.toast('Padrão restaurado.'); App._layout = false; App.rota(); });
}
function cfgClientes(el) {
  const cs = DB.all('clientes').sort((a, b) => a.nome.localeCompare(b.nome));
  el.innerHTML = `<div class="acoes"><button class="btn" id="novo-c">＋ Novo cliente</button></div>${cs.map((c) => `<div class="cartao"><div class="tit"><h3>${U.esc(c.nome)} ${c.ativo === false ? UI.badge('inativo', 'neutro') : ''}</h3><div class="row-in"><button class="btn sec pq" data-ec="${c.id}">Editar</button><button class="btn sec pq" data-no="${c.id}">＋ OF</button></div></div>
    ${UI.tabela([{ t: 'OF', v: (o) => o.numero }, { t: 'Descrição', v: (o) => o.descricao || '' }, { t: 'Situação', h: (o) => UI.badge(o.status === 'encerrada' ? 'Encerrada' : 'Ativa', o.status === 'encerrada' ? 'neutro' : 'ok') }, { t: '', h: (o) => `<button class="btn sec pq" data-eo="${o.id}">Editar</button>` }], DB.all('ofs').filter((o) => o.cliente_id === c.id), { vazio: 'Nenhuma OF cadastrada.' })}</div>`).join('')}`;
  const edC = (c = {}) => { const m = UI.modal(c.id ? 'Editar cliente' : 'Novo cliente', `<form class="grid2">${UI.fld('Nome', `<input name="nome" value="${U.esc(c.nome || '')}" required>`)}${UI.fld('CNPJ', `<input name="cnpj" value="${U.esc(c.cnpj || '')}">`)}${UI.fld('Contato', `<input name="contato" value="${U.esc(c.contato || '')}">`)}
    <label class="chk"><input type="checkbox" name="ativo" ${c.ativo !== false ? 'checked' : ''}> Ativo</label><div class="acoes span2"><button class="btn">Salvar</button></div></form>`);
    U.$('form', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); UI.acao(e.submitter, async () => { await DB.commit([c.id ? { op: 'update', table: 'clientes', id: c.id, versao: c.versao, patch: d } : { op: 'insert', table: 'clientes', row: d }], { acao: 'Cliente ' + d.nome }); m.fechar(); App._layout = false; App.rota(); }); }; };
  const edO = (o, cid) => { const m = UI.modal(o?.id ? 'Editar OF' : 'Nova OF — ' + UI.nomeCliente(cid), `<form class="grid2">${UI.fld('Número da OF', `<input name="numero" value="${U.esc(o?.numero || '')}" required>`)}${UI.fld('Descrição', `<input name="descricao" value="${U.esc(o?.descricao || '')}">`)}
    ${UI.fld('Situação', `<select name="status"><option value="ativa">Ativa</option><option value="encerrada" ${o?.status === 'encerrada' ? 'selected' : ''}>Encerrada</option></select>`)}<div class="acoes span2"><button class="btn">Salvar</button></div></form>`);
    U.$('form', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); UI.acao(e.submitter, async () => { await DB.commit([o?.id ? { op: 'update', table: 'ofs', id: o.id, versao: o.versao, patch: d } : { op: 'insert', table: 'ofs', row: { ...d, cliente_id: cid } }], { acao: 'OF ' + d.numero }); m.fechar(); App.rota(); }); }; };
  U.$('#novo-c', el).onclick = () => edC();
  U.$$('[data-ec]', el).forEach((b) => (b.onclick = () => edC(DB.get('clientes', b.dataset.ec))));
  U.$$('[data-no]', el).forEach((b) => (b.onclick = () => edO(null, b.dataset.no)));
  U.$$('[data-eo]', el).forEach((b) => (b.onclick = () => { const o = DB.get('ofs', b.dataset.eo); edO(o, o.cliente_id); }));
}
function cfgGeral(el) {
  el.innerHTML = `<form class="cartao grid2" id="f"><label class="chk span2 destaque"><input type="checkbox" name="req_dig" ${DB.config('requisicao_digital', true) ? 'checked' : ''}> Habilitar requisições digitais pelos encarregados (o procedimento em papel continua disponível)</label>
    <div class="acoes span2"><button class="btn">Salvar</button></div></form>
    <div class="cartao"><h3>Auditoria</h3><p>Todas as inclusões e alterações são registradas com usuário, data e horário, preservando o valor anterior. Movimentações não podem ser alteradas nem excluídas: correções são feitas por estorno. <a href="#/relatorios?r=auditoria">Ver trilha de auditoria</a></p></div>`;
  U.$('#f', el).onsubmit = (e) => { e.preventDefault(); UI.acao(e.submitter, async () => { await DB.commit([DB.configOp('requisicao_digital', e.target.req_dig.checked)], { acao: 'Configuração geral' }); UI.toast('Configuração salva.'); App._layout = false; App.rota(); }); };
}
function cfgBackup(el) {
  const sup = JSON.parse(localStorage.getItem('scmt-supabase') || 'null');
  el.innerHTML = `<div class="cartao"><h3>Backup</h3><p>Banco atual: <b>${DB.modo === 'local' ? 'Local (IndexedDB deste navegador)' : 'Supabase (PostgreSQL compartilhado)'}</b>.</p>
    <p class="mut">${DB.modo === 'local' ? 'O backup inclui tabelas, fotografias e documentos. Faça backups periódicos: limpar os dados do navegador apaga o banco local.' : 'O backup exporta as tabelas em JSON. Fotos e documentos permanecem no Storage do Supabase; ative também os backups automáticos do projeto Supabase.'}</p>
    <div class="acoes"><button class="btn" id="bk">⬇ Gerar backup completo</button>${DB.modo === 'local' ? '<label class="btn sec">⬆ Restaurar backup<input type="file" id="rs" accept=".json" hidden></label>' : ''}</div></div>
    <div class="cartao"><h3>Banco de dados compartilhado (Supabase)</h3><p>Para uso multiusuário, crie um projeto Supabase, execute <code>sql/schema.sql</code> no SQL Editor e informe abaixo a URL e a chave pública (anon). Cada dispositivo precisa dessa configuração — ou defina-a uma vez em <code>js/config.js</code>.</p>
    <div class="acoes"><button class="btn sec" id="sup">Configurar conexão…</button>${sup ? '<button class="btn sec perigo-t" id="sup-off">Voltar ao banco local</button>' : ''}</div></div>
    ${DB.modo === 'local' ? `<div class="cartao"><h3>Dados de exemplo</h3><p class="mut">Cria OFs, materiais, recebimentos, requisições e devoluções de demonstração para treinamento. Use apenas em ambiente de teste.</p><div class="acoes"><button class="btn sec" id="demo">Carregar dados de exemplo</button><button class="btn sec perigo-t" id="zerar">Apagar banco local</button></div></div>` : ''}`;
  U.$('#bk', el).onclick = (e) => UI.acao(e.currentTarget, async () => { const b = await DB.a.backup(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: 'application/json' })); a.download = `SCMT_backup_${U.today()}.json`; a.click();
    await DB.commit([DB.configOp('ultimo_backup', U.nowISO())], { acao: 'Backup gerado' }).catch(() => {}); UI.toast('Backup gerado.'); });
  const rs = U.$('#rs', el); if (rs) rs.onchange = async () => { const f = rs.files[0]; if (!f || !(await UI.confirmar('Restaurar substitui TODOS os dados atuais deste navegador. Continuar?', { perigo: true, ok: 'Restaurar' }))) return;
    try { await DB.a.restaurar(JSON.parse(await f.text())); UI.toast('Backup restaurado.'); await DB.a.logout(); location.reload(); } catch (e) { UI.toast(e.message, 'err'); } };
  U.$('#sup', el).onclick = () => PAGES._supabaseCfg();
  const so = U.$('#sup-off', el); if (so) so.onclick = async () => { if (await UI.confirmar('Desconectar do Supabase neste navegador e voltar ao banco local?')) { localStorage.removeItem('scmt-supabase'); location.reload(); } };
  const dm = U.$('#demo', el); if (dm) dm.onclick = () => UI.acao(dm, async () => { await carregarExemplo(); UI.toast('Dados de exemplo carregados.'); App._layout = false; location.hash = '#/dashboard'; App.rota(); });
  const zr = U.$('#zerar', el); if (zr) zr.onclick = async () => { const t = await UI.confirmar('Apagar TODO o banco local deste navegador? Gere um backup antes.', { perigo: true, ok: 'Apagar tudo', pedirTexto: 'Digite APAGAR para confirmar' }); if (t !== 'APAGAR') return;
    indexedDB.deleteDatabase('scmt-abf'); localStorage.clear(); location.reload(); };
}
PAGES._supabaseCfg = () => {
  const s = JSON.parse(localStorage.getItem('scmt-supabase') || 'null') || {};
  const m = UI.modal('Conexão com o Supabase', `<form class="grid2">${UI.fld('URL do projeto', `<input name="url" value="${U.esc(s.url || '')}" placeholder="https://xxxx.supabase.co" required>`, 'span2')}${UI.fld('Chave pública (anon key)', `<input name="anonKey" value="${U.esc(s.anonKey || '')}" required>`, 'span2')}
    <p class="mut span2">Use apenas a chave <b>anon</b> (pública). Nunca informe a chave service_role. Antes, execute o arquivo sql/schema.sql no projeto.</p><div class="acoes span2"><button class="btn">Testar e conectar</button></div></form>`);
  U.$('form', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); UI.acao(e.submitter, async () => {
    const sb = supabase.createClient(d.url, d.anonKey, { auth: { persistSession: false } }); const { error } = await sb.from('clientes').select('id').limit(1);
    if (error && !/permission|JWT|RLS|row-level/i.test(error.message)) throw new ErroSCMT('Falha na conexão: ' + error.message + '. Verifique a URL, a chave e se o schema.sql foi executado.');
    localStorage.setItem('scmt-supabase', JSON.stringify(d)); UI.toast('Conexão salva. Recarregando…'); setTimeout(() => location.reload(), 800); }); };
};
// Dados de demonstração (somente banco local)
async function carregarExemplo() {
  const cmpc = DB.all('clientes').find((c) => c.nome === 'CMPC') || DB.all('clientes')[0];
  const ofs = ['OF-2026-101', 'OF-2026-102'];
  const ops = ofs.filter((n) => !DB.all('ofs').some((o) => o.numero === n && o.cliente_id === cmpc.id)).map((numero, i) => ({ op: 'insert', table: 'ofs', row: { cliente_id: cmpc.id, numero, descricao: i ? 'Plataforma de acesso — caldeira' : 'Estrutura suporte de tubulação', status: 'ativa' } }));
  if (ops.length) await DB.commit(ops, { acao: 'Exemplo: OFs' });
  const of1 = DB.all('ofs').find((o) => o.numero === 'OF-2026-101'), of2 = DB.all('ofs').find((o) => o.numero === 'OF-2026-102');
  const L = (c) => DB.all('locais').find((l) => l.codigo === c)?.id;
  const mk = async (fam, a) => (await S.garantirMaterial(fam, a)).material;
  const bc1 = await mk('BARRA_CHATA', { larg: CAT.polToMm('1'), esp: CAT.polToMm('1/8'), comp: 6000, aco: 'ASTM A36' });
  const bc2 = await mk('BARRA_CHATA', { larg: CAT.polToMm('1.1/2'), esp: CAT.polToMm('1/8'), comp: 6000, aco: 'ASTM A36' });
  const ch = await mk('CHAPA', { esp: CAT.polToMm('3/8'), larg: 1500, comp: 6000, aco: 'ASTM A36' });
  const w = await mk('PERFIL_W', { catalogo: CAT.REF, serie: 'W200', desig: 'W200 x 26,6', comp: 12000, aco: 'ASTM A572 Gr.50' });
  const cant = await mk('CANTONEIRA', { aba: CAT.polToMm('2'), esp: CAT.polToMm('1/4'), comp: 6000, aco: 'ASTM A36' });
  const par = await mk('FIXACAO', { tipo: 'Parafuso sextavado', diam: 'M16', comp: 50, classe: 'ASTM A325', acab: 'Galvanizado a fogo' });
  const hoje = new Date(); const dia = (n) => { const d = new Date(hoje); d.setDate(d.getDate() - n); return d.toISOString(); };
  await S.registrarRecebimento({ cliente_id: cmpc.id, of_id: of1.id, data_hora: dia(20), romaneio_cliente: 'CMPC-45871', responsavel_nome: DB.usuario.nome }, [
    { material_id: bc1.id, qtd_romaneio: 20, qtd: 20, unidade: 'BR', local_id: L('A01'), corrida: 'C2245' }, { material_id: bc2.id, qtd_romaneio: 15, qtd: 15, unidade: 'BR', local_id: L('A02') },
    { material_id: ch.id, qtd_romaneio: 10, qtd: 8, unidade: 'CH', local_id: L('B01'), corrida: 'U77812', divergencia_obs: 'Romaneio indica 10 chapas; recebidas 8.' }], [], U.uuid());
  await S.registrarRecebimento({ cliente_id: cmpc.id, of_id: of2.id, data_hora: dia(9), romaneio_cliente: 'CMPC-46102', responsavel_nome: DB.usuario.nome }, [
    { material_id: w.id, qtd_romaneio: 6, qtd: 6, unidade: 'BR', local_id: L('B02'), peso_aferido: 1930 }, { material_id: cant.id, qtd_romaneio: 12, qtd: 12, unidade: 'BR', local_id: L('B02') }, { material_id: par.id, qtd_romaneio: 200, qtd: 200, unidade: 'PC', local_id: L('B02') }], [], U.uuid());
  const r1 = await S.criarRequisicao({ numero: '00451', data_solicitacao: U.today(), encarregado: 'João (caldeiraria)', cliente_id: cmpc.id, of_id: of1.id, etapa: 'Corte', finalidade: 'Chapas de base dos suportes', resp_entrega: DB.usuario.nome, resp_recebimento: 'João' }, [{ material_id: ch.id, unidade: 'CH', qtd: 3 }, { material_id: bc1.id, unidade: 'BR', qtd: 5 }], [], U.uuid(), true);
  const req = DB.get('requisicoes', r1.id); await S.entregar(req, S.itensReq(req.id).map((i) => ({ item: i, qtd: i.material_id === ch.id ? 3 : 4 })), { resp_entrega: DB.usuario.nome, resp_recebimento: 'João' }, U.uuid(), []);
  await S.criarRequisicao({ numero: '00452', data_solicitacao: U.today(), encarregado: 'Marcos (montagem)', cliente_id: cmpc.id, of_id: of2.id, etapa: 'Montagem', finalidade: 'Montagem das vigas principais' }, [{ material_id: w.id, unidade: 'BR', qtd: 2 }, { material_id: par.id, unidade: 'PC', qtd: 48 }], [], U.uuid(), false);
  await S.registrarProprio({ cliente_id: cmpc.id, of_id: of1.id, material_id: ch.id, qtd: 2, unidade: 'CH', peso_kg: S.pesoDe(ch.id, 'CH', 2), custo_unit: 3850, motivo: 'Fornecimento parcial do cliente', requisicao_numero: '00451', ref_erp: 'ERP-REQ-88213', autorizado_por: 'Planejamento', previsao_reposicao: U.today() }, []);
  await S.registrarRetorno({ tipo: 'sobra_chapa', cliente_id: cmpc.id, of_id: of1.id, material_origem_id: ch.id, material_id: (await S.garantirMaterial('CHAPA', { ...ch.atributos, larg: 1500, comp: 1200 }, { retalho_de: ch.id, unidade_padrao: 'PC' })).material.id, dimensoes_rem: 'Sobra 1500 x 1200 mm', qtd: 1, unidade: 'PC', peso_kg: 134.1, condicao: 'Boa — reaproveitável', local_id: L('B01') }, [], U.uuid());
}
