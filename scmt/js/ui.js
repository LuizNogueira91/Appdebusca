// SCMT — permissões e componentes de interface reutilizáveis
'use strict';
const PERFIS = { admin: 'Administrador', almoxarife: 'Almoxarife', encarregado: 'Encarregado', planejamento: 'Planejamento e supervisão' };
const PERMISSOES = {
  'dashboard.ver': 'Ver dashboard e indicadores', 'recebimento.registrar': 'Registrar recebimentos', 'estoque.ver': 'Consultar estoque e disponibilidade',
  'estoque.transferir': 'Transferir material entre locais', 'requisicao.registrar': 'Registrar requisições em papel', 'requisicao.digital': 'Emitir requisições digitais',
  'requisicao.aprovar': 'Aprovar/reprovar requisições (reserva)', 'requisicao.entregar': 'Separar e entregar materiais', 'proprios.registrar': 'Registrar materiais próprios aplicados',
  'proprios.status': 'Atualizar situação comercial (ressarcimento)', 'retornos.registrar': 'Registrar devoluções, sobras e sucatas', 'retornos.conferir': 'Conferir devoluções e sobras',
  'inventario.registrar': 'Registrar contagens de inventário', 'inventario.ajustar': 'Ajustes autorizados de saldo', 'locais.gerenciar': 'Cadastrar locais e gerar QR Codes',
  'catalogo.cadastrar': 'Cadastrar materiais pelo catálogo', 'catalogo.autorizar': 'Autorizar materiais especiais', 'catalogo.gerenciar': 'Gerenciar catálogo (importar, inativar)',
  'movimento.estornar': 'Estornar movimentações', 'relatorios.ver': 'Relatórios e exportações', 'usuarios.gerenciar': 'Gerenciar usuários e permissões', 'config.gerenciar': 'Configurações gerais, clientes e OFs, backup',
};
const PERM_PADRAO = {
  almoxarife: ['dashboard.ver', 'recebimento.registrar', 'estoque.ver', 'estoque.transferir', 'requisicao.registrar', 'requisicao.aprovar', 'requisicao.entregar', 'proprios.registrar', 'retornos.registrar', 'retornos.conferir', 'inventario.registrar', 'locais.gerenciar', 'catalogo.cadastrar', 'relatorios.ver'],
  encarregado: ['estoque.ver', 'requisicao.digital'],
  planejamento: ['dashboard.ver', 'estoque.ver', 'requisicao.aprovar', 'proprios.registrar', 'proprios.status', 'catalogo.autorizar', 'relatorios.ver', 'inventario.ajustar'],
};
const PERM = {
  matriz() { return DB.config('permissoes', PERM_PADRAO); },
  tem(k) {
    const u = DB.usuario; if (!u) return false; if (u.perfil === 'admin') return true;
    if (k === 'requisicao.digital' && !DB.config('requisicao_digital', true)) return false;
    return (this.matriz()[u.perfil] || []).includes(k);
  },
  algum(...ks) { return ks.some((k) => this.tem(k)); },
};

const UI = (() => {
  const { esc } = U;
  // ---------------------------------------------- toasts, modais, confirmação
  function toast(msg, tipo = 'ok', ms = 4200) {
    const t = document.createElement('div'); t.className = `toast ${tipo}`; t.setAttribute('role', tipo === 'err' ? 'alert' : 'status'); t.textContent = msg;
    document.getElementById('toasts').appendChild(t); setTimeout(() => t.remove(), ms);
  }
  const pilha = [];
  function modal(titulo, html, { largo = false, onClose } = {}) {
    const w = document.createElement('div'); w.className = 'modal-bg';
    w.innerHTML = `<div class="modal ${largo ? 'largo' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><header><h2>${esc(titulo)}</h2><button class="btn-ic" data-x aria-label="Fechar">✕</button></header><div class="modal-body">${html}</div></div>`;
    document.body.appendChild(w); pilha.push(w);
    const fechar = () => { w.remove(); pilha.splice(pilha.indexOf(w), 1); onClose && onClose(); };
    w.querySelector('[data-x]').onclick = fechar; w.addEventListener('mousedown', (e) => { if (e.target === w) fechar(); });
    w.fechar = fechar; w.body = w.querySelector('.modal-body');
    setTimeout(() => w.querySelector('input:not([type=hidden]),select,textarea')?.focus(), 50);
    return w;
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pilha.length) pilha[pilha.length - 1].fechar(); });
  function confirmar(msg, { ok = 'Confirmar', perigo = false, pedirTexto = null } = {}) {
    return new Promise((res) => {
      const m = modal('Confirmação', `<p class="pre">${esc(msg)}</p>${pedirTexto ? `<label class="fld"><span>${esc(pedirTexto)}</span><textarea id="cf-txt" rows="2" required></textarea></label>` : ''}
        <div class="acoes"><button class="btn sec" data-n>Voltar</button><button class="btn ${perigo ? 'perigo' : ''}" data-s>${esc(ok)}</button></div>`, { onClose: () => res(null) });
      m.querySelector('[data-n]').onclick = () => m.fechar();
      m.querySelector('[data-s]').onclick = () => { const t = pedirTexto ? m.querySelector('#cf-txt').value.trim() : true; if (pedirTexto && !t) return toast('Preencha a justificativa.', 'warn'); const r = t; m.onclose = null; m.remove(); pilha.pop(); res(r); };
    });
  }
  // Executa ação com botão bloqueado (evita duplo clique) e trata erros
  async function acao(btn, fn) {
    if (btn?.disabled) return; const txt = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Processando…'; }
    try { return await fn(); } catch (e) { console.error(e); toast(e.message || String(e), 'err', 7000); return undefined; } finally { if (btn) { btn.disabled = false; btn.innerHTML = txt; } }
  }
  // ---------------------------------------------- formulários
  const opts = (lista, val, txt, sel, vazio) => (vazio != null ? `<option value="">${esc(vazio)}</option>` : '') + lista.map((x) => { const v = val(x); return `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(txt(x))}</option>`; }).join('');
  const fld = (label, inner, cls = '') => `<label class="fld ${cls}"><span>${label}</span>${inner}</label>`;
  function dados(form) {
    const o = {};
    U.$$('[name]', form).forEach((el) => {
      if (el.type === 'file') return; const k = el.name;
      if (el.type === 'checkbox') o[k] = el.checked;
      else if (el.dataset.num != null) o[k] = U.parseNum(el.value);
      else o[k] = el.value.trim();
    });
    return o;
  }
  const clientes = () => DB.all('clientes').filter((c) => c.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome));
  const ofsDe = (cid) => DB.all('ofs').filter((o) => o.cliente_id === cid && o.status !== 'encerrada').sort((a, b) => a.numero.localeCompare(b.numero, 'pt', { numeric: true }));
  const nomeCliente = (id) => DB.get('clientes', id)?.nome || '—';
  const nomeOf = (id) => (id ? DB.get('ofs', id)?.numero || '—' : '—');
  const nomeLocal = (id) => (id ? DB.get('locais', id)?.codigo || '—' : '—');
  // Campos cliente + OF encadeados
  function clienteOfHtml(cid, ofid, { obrigOf = false, nomeC = 'cliente_id', nomeO = 'of_id', todos = false } = {}) {
    const c = cid ?? App.clienteAtivo();
    return fld('Cliente', `<select name="${nomeC}" ${todos ? '' : 'required'} data-cli>${opts(clientes(), (x) => x.id, (x) => x.nome, c, todos ? 'Todos' : 'Selecione…')}</select>`)
      + fld('Ordem de fabricação (OF)', `<div class="row-in"><select name="${nomeO}" ${obrigOf ? 'required' : ''} data-of>${opts(c ? ofsDe(c) : [], (x) => x.id, (x) => x.numero + (x.descricao ? ' — ' + x.descricao : ''), ofid, todos ? 'Todas' : 'Sem OF / não informada')}</select>${!todos && PERM.algum('config.gerenciar', 'recebimento.registrar') ? '<button type="button" class="btn-ic" data-nova-of title="Nova OF">＋</button>' : ''}</div>`);
  }
  function ligarClienteOf(root, { todos = false, onChange } = {}) {
    const sc = U.$('[data-cli]', root), so = U.$('[data-of]', root); if (!sc) return;
    const refill = () => { so.innerHTML = opts(ofsDe(sc.value), (x) => x.id, (x) => x.numero + (x.descricao ? ' — ' + x.descricao : ''), '', todos ? 'Todas' : 'Sem OF / não informada'); onChange && onChange(); };
    sc.addEventListener('change', refill); so.addEventListener('change', () => onChange && onChange());
    const b = U.$('[data-nova-of]', root);
    if (b) b.onclick = async () => {
      if (!sc.value) return toast('Selecione o cliente primeiro.', 'warn');
      const num = await confirmar(`Nova OF para ${nomeCliente(sc.value)}`, { ok: 'Cadastrar', pedirTexto: 'Número da OF' }); if (!num) return;
      await acao(b, async () => { const id = U.uuid(); await DB.commit([{ op: 'insert', table: 'ofs', row: { id, cliente_id: sc.value, numero: num, status: 'ativa' } }], { acao: 'Cadastro de OF ' + num }); refill(); so.value = id; toast('OF cadastrada.'); });
    };
  }
  // ---------------------------------------------- arquivos (fotos/PDF)
  const arquivoCampo = (categoria, label, { multiplo = true, accept = 'image/*,application/pdf', camera = false } = {}) =>
    `<div class="fld arq"><span>${esc(label)}</span><label class="btn sec arq-btn">📎 Anexar${camera ? ' / fotografar' : ''}<input type="file" data-categoria="${esc(categoria)}" ${multiplo ? 'multiple' : ''} accept="${accept}" ${camera ? 'capture="environment"' : ''} hidden></label><div class="arq-lista"></div></div>`;
  function ligarArquivos(root) {
    U.$$('input[type=file][data-categoria]', root).forEach((inp) => {
      inp._files = [];
      inp.addEventListener('change', () => {
        [...inp.files].forEach((f) => { if (f.size > 20 * 1024 * 1024) return toast(`${f.name}: limite de 20 MB.`, 'warn'); inp._files.push(f); });
        inp.value = ''; desenhar();
      });
      const lista = inp.closest('.arq').querySelector('.arq-lista');
      const desenhar = () => { lista.innerHTML = inp._files.map((f, i) => `<span class="chip">${f.type.startsWith('image') ? '🖼️' : '📄'} ${esc(f.name)} <button type="button" data-rm="${i}" aria-label="Remover">✕</button></span>`).join('');
        U.$$('[data-rm]', lista).forEach((b) => (b.onclick = () => { inp._files.splice(Number(b.dataset.rm), 1); desenhar(); })); };
    });
  }
  async function enviarArquivos(root, pasta) {
    const out = [];
    for (const inp of U.$$('input[type=file][data-categoria]', root)) for (const f of inp._files || []) out.push({ categoria: inp.dataset.categoria, path: await DB.putFile(f, pasta), nome: f.name, tipo: f.type });
    return out;
  }
  const anexosDe = (tabela, id) => DB.all('anexos').filter((a) => a.ref_tabela === tabela && a.ref_id === id);
  function anexosHtml(tabela, id) {
    const l = anexosDe(tabela, id); if (!l.length) return '<p class="mut">Nenhum documento anexado.</p>';
    return `<div class="anexos">${l.map((a) => `<a class="anexo" data-path="${esc(a.path)}" data-img="${a.tipo_mime?.startsWith('image') ? 1 : ''}" href="#" target="_blank" rel="noopener"><span class="thumb">${a.tipo_mime?.startsWith('image') ? '' : '📄'}</span><small><b>${esc(a.categoria || '')}</b><br>${esc(a.nome)}</small></a>`).join('')}</div>`;
  }
  async function hidratarAnexos(root) {
    for (const a of U.$$('.anexo[data-path]', root)) {
      const url = await DB.fileURL(a.dataset.path).catch(() => null); if (!url) continue;
      a.href = url; if (a.dataset.img) a.querySelector('.thumb').innerHTML = `<img src="${url}" alt="">`;
    }
  }
  // ---------------------------------------------- badges e tabelas
  const badge = (t, k = 'neutro') => `<span class="badge ${k}">${esc(t)}</span>`;
  const corReq = { pendente: 'warn', aprovada: 'info', em_separacao: 'info', parcial: 'warn', entregue: 'ok', reprovada: 'err', cancelada: 'neutro' };
  const corProp = { aguardando_analise: 'warn', aguardando_aprovacao_cliente: 'warn', aguardando_reposicao: 'warn', aguardando_ressarcimento: 'warn', regularizado: 'ok', encerrado_sem_ressarcimento: 'neutro' };
  const corRet = { aguardando_conferencia: 'warn', conferido: 'ok', registrado: 'info', baixado: 'err', concluido: 'ok', recusado: 'neutro' };
  function tabela(cols, rows, { onRow, vazio = 'Nenhum registro encontrado.', limite = 500, id = '' } = {}) {
    if (!rows.length) return `<div class="vazio">${esc(vazio)}</div>`;
    const r = rows.slice(0, limite);
    return `<div class="tbl-wrap"><table class="tbl" ${id ? `id="${id}"` : ''}><thead><tr>${cols.map((c) => `<th class="${c.num ? 'n' : ''}">${esc(c.t)}</th>`).join('')}</tr></thead><tbody>${r.map((x, i) => `<tr ${onRow ? `data-i="${i}" class="clic" tabindex="0"` : ''}>${cols.map((c) => `<td class="${c.num ? 'n' : ''}" data-l="${esc(c.t)}">${c.h ? c.h(x) : esc(c.v(x) ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${rows.length > limite ? `<p class="mut">Exibindo ${limite} de ${rows.length}. Use os filtros ou exporte o relatório completo.</p>` : ''}`;
  }
  function ligarTabela(root, rows, onRow) {
    U.$$('tr[data-i]', root).forEach((tr) => { const go = () => onRow(rows[Number(tr.dataset.i)]); tr.onclick = go; tr.onkeydown = (e) => { if (e.key === 'Enter') go(); }; });
  }
  // ---------------------------------------------- exportação Excel / PDF
  function exportar(fmt, titulo, cols, rows, subtitulo = '') {
    const head = cols.map((c) => c.t); const body = rows.map((r) => cols.map((c) => { const v = c.x ? c.x(r) : c.v(r); return v == null ? '' : v; }));
    const nome = `SCMT_${titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_')}_${U.today()}`;
    if (fmt === 'xlsx') {
      const ws = XLSX.utils.aoa_to_sheet([[`ABF Engenharia — SCMT — ${titulo}`], [subtitulo || `Gerado em ${U.dt(U.nowISO())} por ${DB.usuario?.nome}`], [], head, ...body]);
      ws['!cols'] = head.map((h, i) => ({ wch: Math.min(60, Math.max(h.length, ...body.slice(0, 200).map((r) => String(r[i]).length)) + 2) }));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, titulo.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
      XLSX.writeFile(wb, nome + '.xlsx');
    } else {
      const { jsPDF } = window.jspdf; const doc = new jsPDF({ orientation: cols.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
      doc.setFillColor(11, 31, 58); doc.rect(0, 0, doc.internal.pageSize.getWidth(), 18, 'F');
      doc.setTextColor(255); doc.setFontSize(12); doc.text('ABF Engenharia — SCMT', 10, 8); doc.setFontSize(9); doc.text('Sistema de Controle de Materiais de Terceiros', 10, 13);
      doc.setTextColor(20); doc.setFontSize(13); doc.text(titulo, 10, 26); doc.setFontSize(8); doc.setTextColor(90);
      doc.text(doc.splitTextToSize(subtitulo || '', doc.internal.pageSize.getWidth() - 20), 10, 31);
      doc.autoTable({ head: [head], body: body.map((r) => r.map((v) => (typeof v === 'number' ? U.num(v, 3) : String(v)))), startY: 36, styles: { fontSize: 7, cellPadding: 1.2 }, headStyles: { fillColor: [31, 95, 174] }, alternateRowStyles: { fillColor: [244, 246, 250] },
        didDrawPage: () => { const p = doc.internal.getNumberOfPages(); doc.setFontSize(7); doc.setTextColor(120); doc.text(`Gerado em ${U.dt(U.nowISO())} por ${DB.usuario?.nome || ''} — página ${p}`, 10, doc.internal.pageSize.getHeight() - 5); } });
      doc.save(nome + '.pdf');
    }
  }
  const botoesExport = () => `<div class="exp"><button class="btn sec" data-exp="xlsx">⬇ Excel</button><button class="btn sec" data-exp="pdf">⬇ PDF</button></div>`;
  function ligarExport(root, fn) { U.$$('[data-exp]', root).forEach((b) => (b.onclick = () => { try { const { titulo, cols, rows, sub } = fn(); exportar(b.dataset.exp, titulo, cols, rows, sub); } catch (e) { toast(e.message, 'err'); } })); }

  // ---------------------------------------------- materiais: seletor e montador do catálogo
  const matTxt = (m) => (m ? `${m.codigo} — ${m.descricao}` : '—');
  function disponivel(cid, mid, un) { return U.sum(DB.all('estoque').filter((e) => e.cliente_id === cid && e.material_id === mid && (!un || e.unidade === un)), (e) => S.disp(e)); }
  // Abre modal de busca; retorna material escolhido (ou criado pelo catálogo)
  function escolherMaterial({ clienteId = null, somenteComSaldo = false, titulo = 'Selecionar material' } = {}) {
    return new Promise((res) => {
      let escolhido = null;
      const m = modal(titulo, `<div class="row-in"><input type="search" id="pm-q" placeholder="Código, descrição, dimensão ou aço…" autocomplete="off">
        ${PERM.tem('catalogo.cadastrar') && !somenteComSaldo ? '<button class="btn" id="pm-novo">＋ Pelo catálogo</button>' : ''}</div>
        <div class="row-in fam-filtro"><select id="pm-fam">${opts(Object.entries(CAT.FAMILIAS), ([k]) => k, ([, f]) => f.nome, '', 'Todas as famílias')}</select>
        ${clienteId ? `<label class="chk"><input type="checkbox" id="pm-saldo" ${somenteComSaldo ? 'checked disabled' : ''}> Somente com saldo de ${esc(nomeCliente(clienteId))}</label>` : ''}</div>
        <div id="pm-res" class="pm-res"></div>`, { largo: true, onClose: () => res(escolhido) });
      const q = U.$('#pm-q', m), fam = U.$('#pm-fam', m), sal = U.$('#pm-saldo', m);
      const render = () => {
        const t = U.norm(q.value).split(/\s+/).filter(Boolean);
        let l = DB.all('materiais').filter((x) => x.status !== 'inativo' && (!fam.value || x.familia === fam.value) && t.every((w) => U.norm(`${x.codigo} ${x.descricao} ${CAT.dimensoesTexto(x)}`).includes(w)));
        if (clienteId && (somenteComSaldo || sal?.checked)) l = l.filter((x) => disponivel(clienteId, x.id) > 0 || DB.all('estoque').some((e) => e.cliente_id === clienteId && e.material_id === x.id && e.qtd_fisica > 0));
        l.sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt', { numeric: true }));
        U.$('#pm-res', m).innerHTML = l.length ? l.slice(0, 120).map((x) => {
          const est = clienteId ? DB.all('estoque').filter((e) => e.cliente_id === clienteId && e.material_id === x.id) : [];
          const d = U.qtdPorUnidade(est, (e) => S.disp(e), (e) => e.unidade);
          return `<button class="pm-item" data-id="${x.id}" ${x.status !== 'ativo' ? 'data-pend=1' : ''}><b>${esc(x.codigo)}</b> ${esc(x.descricao)}${x.status !== 'ativo' ? ' ' + badge('Aguardando autorização', 'warn') : ''}${x.retalho_de ? ' ' + badge('Retalho', 'info') : ''}
            ${clienteId ? `<small>Disponível: ${esc(U.fmtUnidades(d))}</small>` : ''}</button>`;
        }).join('') : '<div class="vazio">Nenhum material encontrado. Use "Pelo catálogo" para cadastrar sem digitar a descrição.</div>';
        U.$$('.pm-item', m).forEach((b) => (b.onclick = () => { if (b.dataset.pend) return toast('Material especial aguardando autorização.', 'warn'); escolhido = DB.get('materiais', b.dataset.id); m.fechar(); }));
      };
      q.oninput = U.debounce(render, 150); fam.onchange = render; if (sal) sal.onchange = render; render();
      const nb = U.$('#pm-novo', m); if (nb) nb.onclick = async () => { const novo = await montarMaterial(); if (novo) { if (novo.status !== 'ativo') { toast('Material especial enviado para autorização.', 'warn'); render(); return; } escolhido = novo; m.fechar(); } };
    });
  }
  function parseDim(s) {
    if (s == null || s === '') return null; let t = String(s).trim();
    if (/["/]/.test(t) || /pol/i.test(t)) { t = t.replace(/pol|"/gi, '').trim(); const p = t.split(/[\s.\-]+/).filter(Boolean); let v = 0;
      p.forEach((x) => { if (x.includes('/')) { const [a, b] = x.split('/').map(Number); v += a / b; } else v += Number(x.replace(',', '.')); }); return isNaN(v) ? null : U.round(v * 25.4, 2); }
    return U.parseNum(t);
  }
  // Montador dinâmico: família -> campos compatíveis -> descrição/código/peso automáticos
  function montarMaterial(famInicial = null) {
    return new Promise((res) => {
      let resultado = null; const catRows = () => [...CAT.CATALOGO_REF, ...DB.all('catalogo_dimensoes')];
      const m = modal('Catálogo de materiais — novo item', `<div class="fam-grid">${Object.entries(CAT.FAMILIAS).map(([k, f]) => `<button type="button" class="fam" data-fam="${k}"><b>${esc(f.nome)}</b><small>${f.pref}</small></button>`).join('')}</div>
        <form id="mm-form" class="grid2" hidden></form><div id="mm-prev" class="prev" hidden></div>
        <div class="acoes" id="mm-acoes" hidden><button type="button" class="btn sec" id="mm-voltar">← Família</button><button type="button" class="btn" id="mm-ok">Usar este material</button></div>`, { largo: true, onClose: () => res(resultado) });
      let fam = null; const form = U.$('#mm-form', m);
      const lerAttrs = () => {
        const a = {};
        CAT.FAMILIAS[fam].campos.forEach((c) => {
          const el = form.elements[c.k]; if (!el) return; let v = el.value;
          if (v === '__outro') { const o = form.elements[c.k + '__o']?.value; v = c.k === 'dims' ? o : (c.tipo === 'dim' ? parseDim(o) : U.parseNum(o)); }
          else if (['dim', 'comp', 'num'].includes(c.tipo) || (c.tipo === 'select' && typeof c.opcoes?.[0]?.v === 'number')) v = U.parseNum(v);
          a[c.k] = v === '' ? null : v;
        });
        return a;
      };
      const campoHtml = (c, a) => {
        const outro = (sel) => `<input name="${c.k}__o" class="mt" placeholder="${c.tipo === 'dim' ? 'mm ou pol (ex.: 38,1 ou 1 1/2")' : c.k === 'dims' ? 'ex.: 100x60' : 'mm'}" ${sel ? '' : 'hidden'}>`;
        if (c.tipo === 'aco') return fld(c.label, `<select name="aco">${opts(CAT.ACOS, (x) => x.id, (x) => x.id, a.aco || 'ASTM A36', null)}</select>`);
        if (c.tipo === 'texto') return fld(c.label, `<input name="${c.k}" value="${esc(a[c.k] || '')}">`, 'span2');
        if (c.tipo === 'num') return fld(c.label, `<input name="${c.k}" inputmode="decimal" value="${a[c.k] ?? ''}">`);
        if (c.tipo === 'comp') return fld(c.label, `<select name="comp">${CAT.COMPS.map((v) => `<option value="${v}" ${a.comp === v ? 'selected' : ''}>${U.num(v, 0)} mm</option>`).join('')}<option value="__outro" ${a.comp && !CAT.COMPS.includes(a.comp) ? 'selected' : ''}>Outro comprimento…</option></select>${outro(a.comp && !CAT.COMPS.includes(a.comp))}`);
        if (c.tipo === 'serie' || c.tipo === 'designacao') {
          const catSel = form.elements.catalogo?.value || CAT.REF; const rows = catRows().filter((r) => r.familia === fam && r.catalogo === catSel);
          if (c.tipo === 'serie') { const series = [...new Set(rows.map((r) => r.serie))]; return fld(c.label, `<select name="serie">${opts(series, (x) => x, (x) => x, a.serie, 'Selecione…')}</select>`); }
          const ds = rows.filter((r) => r.serie === a.serie);
          return fld(c.label, `<select name="desig">${opts(ds, (x) => x.designacao, (x) => `${x.designacao} — ${U.num(x.peso_kg_m, 2)} kg/m`, a.desig, a.serie ? 'Selecione…' : 'Escolha a série')}</select>`);
        }
        const ops = c.opcoes || []; const temVal = a[c.k] != null && a[c.k] !== '';
        const naLista = temVal && ops.some((o) => String(o.v) === String(a[c.k]));
        return fld(c.label, `<select name="${c.k}">${opts(ops, (x) => x.v, (x) => x.t, a[c.k], 'Selecione…')}${c.livre ? `<option value="__outro" ${temVal && !naLista ? 'selected' : ''}>Outra medida…</option>` : ''}</select>${c.livre ? outro(temVal && !naLista) : ''}`);
      };
      const desenhar = (a = {}) => {
        const F = CAT.FAMILIAS[fam]; const cats = [...new Set(catRows().filter((r) => r.familia === fam).map((r) => r.catalogo))];
        const catAtual = form.elements.catalogo?.value || CAT.REF;
        form.innerHTML = (F.catalogo ? fld('Catálogo técnico', `<select name="catalogo">${opts(cats, (x) => x, (x) => x, catAtual)}</select>`) : '')
          + CAT.camposAtivos(fam, a).map((c) => campoHtml(c, a)).join('')
          + fld('Unidade de medida padrão', `<select name="unidade">${opts(F.un, (x) => x, (x) => `${x} — ${CAT.UNIDADES[x]}`, a.unidade || F.un[0])}</select>`)
          + (F.especial ? fld('Justificativa do material especial', `<textarea name="motivo" rows="2">${esc(a.motivo || '')}</textarea>`, 'span2') : '');
        form.hidden = false; U.$('#mm-acoes', m).hidden = false; U.$('.fam-grid', m).hidden = true;
        // valores "outro"
        CAT.FAMILIAS[fam].campos.forEach((c) => { const o = form.elements[c.k + '__o']; if (o && a[c.k] != null && form.elements[c.k].value === '__outro') o.value = c.tipo === 'dim' ? String(a[c.k]).replace('.', ',') : a[c.k]; });
        previa();
      };
      const previa = () => {
        const a = lerAttrs(); const pv = U.$('#mm-prev', m); pv.hidden = false;
        const erros = CAT.validar(fam, CAT.normalizar(fam, a));
        if (erros.length) { pv.innerHTML = `<p class="mut">${erros.map(esc).join('<br>')}</p>`; return; }
        const mm = CAT.montarMaterial(fam, a, catRows()); const ja = DB.all('materiais').find((x) => x.chave === mm.chave);
        pv.innerHTML = `<div class="prev-cod">${esc(mm.codigo)}</div><div class="prev-desc">${esc(mm.descricao)}</div>
          <div class="prev-pesos">${mm.peso_kg_m != null ? `<span>${U.num(mm.peso_kg_m, 3)} kg/m</span>` : ''}${mm.peso_kg_m2 != null ? `<span>${U.num(mm.peso_kg_m2, 2)} kg/m²</span>` : ''}${mm.peso_peca != null ? `<span>${U.num(mm.peso_peca, 2)} kg/peça</span>` : ''}<span class="mut">Peso teórico — ${esc(mm.origem_peso)}</span></div>
          <small class="mut">${esc(CAT.dimensoesTexto({ familia: fam, atributos: mm.atributos }))}</small>
          ${ja ? `<p>${badge('Já cadastrado', 'ok')} O código existente será reutilizado — sem duplicidade.</p>` : CAT.FAMILIAS[fam].especial ? `<p>${badge('Material especial', 'warn')} ${PERM.tem('catalogo.autorizar') ? 'Será autorizado por você.' : 'Exige autorização antes do uso.'}</p>` : ''}`;
      };
      U.$$('.fam', m).forEach((b) => (b.onclick = () => { fam = b.dataset.fam; form.innerHTML = ''; desenhar({}); }));
      form.addEventListener('change', (e) => {
        const a = lerAttrs(); a.unidade = form.elements.unidade?.value; a.motivo = form.elements.motivo?.value;
        if (e.target.name === 'catalogo') { a.serie = null; a.desig = null; }
        if (e.target.name === 'serie') a.desig = null;
        if (e.target.value === '__outro') { const o = form.elements[e.target.name + '__o']; if (o) { o.hidden = false; o.focus(); } previa(); return; }
        if (['serie', 'catalogo', 'tipo'].includes(e.target.name)) desenhar(a); else previa();
      });
      form.addEventListener('input', U.debounce(previa, 200));
      U.$('#mm-voltar', m).onclick = () => { form.hidden = true; U.$('#mm-prev', m).hidden = true; U.$('#mm-acoes', m).hidden = true; U.$('.fam-grid', m).hidden = false; };
      U.$('#mm-ok', m).onclick = (ev) => acao(ev.currentTarget, async () => {
        const a = lerAttrs(); const F = CAT.FAMILIAS[fam];
        if (F.especial && !form.elements.motivo.value.trim()) throw new ErroSCMT('Informe a justificativa do material especial.');
        const r = await S.garantirMaterial(fam, a, { motivo: form.elements.motivo?.value, unidade_padrao: form.elements.unidade.value });
        toast(r.existente ? `Material já existente reutilizado: ${r.material.codigo}` : `Material cadastrado: ${r.material.codigo}`);
        resultado = r.material; m.fechar();
      });
      if (famInicial) { fam = famInicial; desenhar({}); }
    });
  }
  // Linha de item com material (usada em recebimento, requisição etc.)
  const unidadesDe = (m) => (m ? CAT.FAMILIAS[m.familia]?.un || ['PC'] : ['PC']);
  return { toast, modal, confirmar, acao, opts, fld, dados, clientes, ofsDe, nomeCliente, nomeOf, nomeLocal, clienteOfHtml, ligarClienteOf, arquivoCampo, ligarArquivos, enviarArquivos, anexosHtml, hidratarAnexos,
    badge, corReq, corProp, corRet, tabela, ligarTabela, exportar, botoesExport, ligarExport, matTxt, disponivel, escolherMaterial, montarMaterial, unidadesDe, parseDim };
})();
