// SCMT — núcleo: autenticação, layout, rotas e dashboard
'use strict';
const MENU = [
  { r: 'dashboard', t: 'Dashboard', i: '📊', p: ['dashboard.ver'] },
  { r: 'recebimentos', t: 'Recebimentos', i: '📥', p: ['recebimento.registrar', 'relatorios.ver'] },
  { r: 'estoque', t: 'Estoque', i: '📦', p: ['estoque.ver'] },
  { r: 'requisicoes', t: 'Requisições e saídas', i: '📝', p: ['requisicao.registrar', 'requisicao.digital', 'requisicao.aprovar', 'requisicao.entregar'] },
  { r: 'proprios', t: 'Materiais próprios aplicados', i: '🏭', p: ['proprios.registrar', 'proprios.status'] },
  { r: 'retornos', t: 'Devoluções e sobras', i: '♻️', p: ['retornos.registrar', 'retornos.conferir'] },
  { r: 'inventario', t: 'Inventário', i: '📋', p: ['inventario.registrar', 'inventario.ajustar'] },
  { r: 'locais', t: 'Localização e QR Code', i: '📍', p: ['locais.gerenciar', 'estoque.ver'] },
  { r: 'catalogo', t: 'Catálogo de materiais', i: '📚', p: ['catalogo.cadastrar', 'catalogo.gerenciar', 'catalogo.autorizar', 'estoque.ver'] },
  { r: 'relatorios', t: 'Relatórios', i: '📑', p: ['relatorios.ver'] },
  { r: 'config', t: 'Configurações', i: '⚙️', p: ['usuarios.gerenciar', 'config.gerenciar'] },
];
const PAGES = {};

const App = {
  clienteAtivo() { const c = localStorage.getItem('scmt-cliente'); return UI.clientes().some((x) => x.id === c) ? c : UI.clientes()[0]?.id || ''; },
  token() { return U.uuid(); },
  async init() {
    try { await DB.init(); } catch (e) { document.body.innerHTML = `<div class="fatal"><h1>SCMT</h1><p>Falha ao iniciar o banco de dados: ${U.esc(e.message)}</p></div>`; return; }
    DB.usuario = await DB.a.sessao().catch(() => null);
    window.addEventListener('hashchange', () => this.rota());
    this.rota();
  },
  layout() {
    const u = DB.usuario; const itens = MENU.filter((m) => PERM.algum(...m.p));
    document.getElementById('app').innerHTML = `
      <header class="topo"><button class="btn-ic menu-bt" id="bt-menu" aria-label="Menu">☰</button>
        <a href="#/${itens[0]?.r || ''}" class="marca"><span class="logo">ABF</span><span><b>SCMT</b><small>Controle de Materiais de Terceiros</small></span></a>
        <div class="topo-dir"><label class="cli-ativo" title="Cliente ativo"><span>Cliente</span><select id="cli-ativo">${UI.opts(UI.clientes(), (x) => x.id, (x) => x.nome, this.clienteAtivo())}</select></label>
        <a class="btn-ic" href="#/scan" title="Ler QR Code" aria-label="Ler QR Code">⌗</a>
        <span class="modo ${DB.modo}" title="${DB.modo === 'local' ? 'Banco local neste navegador' : 'Banco compartilhado Supabase'}">${DB.modo === 'local' ? 'Local' : 'Online'}</span>
        <button class="usr" id="bt-usr">${U.esc(u.nome.split(' ')[0])}<small>${U.esc(PERFIS[u.perfil])}</small></button></div></header>
      <nav class="lateral" id="lateral">${itens.map((m) => `<a href="#/${m.r}" data-r="${m.r}"><span class="ic">${m.i}</span>${m.t}</a>`).join('')}
        <div class="nav-rod">SCMT v1.0 · ABF Engenharia</div></nav>
      <main id="view" class="view" tabindex="-1"></main><div class="nav-veu" id="veu"></div>`;
    U.$('#bt-menu').onclick = () => document.body.classList.toggle('menu-aberto');
    U.$('#veu').onclick = () => document.body.classList.remove('menu-aberto');
    U.$('#cli-ativo').onchange = (e) => { localStorage.setItem('scmt-cliente', e.target.value); this.rota(); };
    U.$('#bt-usr').onclick = () => this.menuUsuario();
    this._layout = true;
  },
  menuUsuario() {
    const u = DB.usuario;
    const m = UI.modal('Minha conta', `<p><b>${U.esc(u.nome)}</b><br>${U.esc(u.email)}<br>${UI.badge(PERFIS[u.perfil], 'info')}</p>
      <form id="f-senha" class="grid2">${UI.fld('Nova senha', '<input type="password" name="s1" minlength="6" required autocomplete="new-password">')}${UI.fld('Repita a senha', '<input type="password" name="s2" minlength="6" required autocomplete="new-password">')}
      <div class="acoes span2"><button class="btn sec" type="button" id="sair">Sair do sistema</button><button class="btn">Alterar senha</button></div></form>`);
    U.$('#sair', m).onclick = async () => { await DB.a.logout(); DB.usuario = null; m.fechar(); location.hash = '#/login'; this._layout = false; this.rota(); };
    U.$('#f-senha', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); if (d.s1 !== d.s2) return UI.toast('As senhas não conferem.', 'warn');
      UI.acao(e.submitter, async () => { await DB.a.trocarSenha(u, d.s1); DB.usuario = { ...u, trocar_senha: false }; UI.toast('Senha alterada.'); m.fechar(); }); };
  },
  async rota() {
    const hash = location.hash.replace(/^#\/?/, '') || ''; const [path, qs] = hash.split('?'); const partes = path.split('/').filter(Boolean);
    const params = Object.fromEntries(new URLSearchParams(qs || ''));
    if (!DB.usuario) { if (partes[0] !== 'login' && hash) sessionStorage.setItem('scmt-volta', hash); return this.login(); }
    if (!this._layout) this.layout();
    if (DB.usuario.trocar_senha && DB.modo === 'local' && !this._avisouSenha) { this._avisouSenha = true; UI.toast('Por segurança, altere sua senha inicial (clique no seu nome).', 'warn', 9000); }
    let r = partes[0] || ''; const permitido = MENU.filter((m) => PERM.algum(...m.p));
    if (!r || r === 'login') r = permitido[0]?.r || 'estoque';
    U.$$('#lateral a').forEach((a) => a.classList.toggle('ativo', a.dataset.r === r));
    document.body.classList.remove('menu-aberto');
    const view = U.$('#view'); const fn = PAGES[r];
    const item = MENU.find((m) => m.r === r);
    if (!fn || (item && !PERM.algum(...item.p))) { view.innerHTML = '<div class="vazio">Página não encontrada ou sem permissão de acesso.</div>'; return; }
    try { if (DB.modo === 'supabase') await DB.sync(false); await fn(view, partes.slice(1), params); view.focus({ preventScroll: true }); }
    catch (e) { console.error(e); view.innerHTML = `<div class="vazio err">Erro ao carregar: ${U.esc(e.message)}</div>`; }
  },
  login() {
    this._layout = false;
    document.getElementById('app').innerHTML = `<div class="login"><form class="login-box" id="f-login">
      <div class="login-marca"><span class="logo g">ABF</span><div><b>SCMT</b><small>Sistema de Controle de Materiais de Terceiros</small><small>ABF Engenharia</small></div></div>
      ${UI.fld('E-mail', '<input type="email" name="email" required autocomplete="username" autofocus>')}
      ${UI.fld('Senha', '<input type="password" name="senha" required autocomplete="current-password">')}
      <button class="btn grande">Entrar</button>
      <p class="mut">${DB.modo === 'local' ? 'Modo local (dados neste navegador). Primeiro acesso: <b>admin@abf.local</b> / <b>admin123</b>.' : 'Banco compartilhado (Supabase).'} </p>
      ${DB.modo === 'supabase' ? '<button type="button" class="btn sec" id="bt-cadastro">Solicitar acesso (criar conta)</button>' : '<button type="button" class="btn sec" id="bt-sup">Conectar ao Supabase…</button>'}
    </form></div>`;
    U.$('#f-login').onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target);
      UI.acao(e.submitter, async () => { DB.usuario = await DB.a.login(d.email, U.$('[name=senha]').value); const volta = sessionStorage.getItem('scmt-volta'); sessionStorage.removeItem('scmt-volta'); location.hash = volta ? '#/' + volta : '#/'; this.rota(); }); };
    const bs = U.$('#bt-sup'); if (bs) bs.onclick = () => PAGES._supabaseCfg();
    const bc = U.$('#bt-cadastro'); if (bc) bc.onclick = () => {
      const m = UI.modal('Solicitar acesso', `<form class="grid2">${UI.fld('Nome', '<input name="nome" required>')}${UI.fld('E-mail', '<input type="email" name="email" required>')}${UI.fld('Senha (mín. 6)', '<input type="password" name="senha" minlength="6" required>', 'span2')}
        <p class="mut span2">A conta fica inativa até o administrador liberar e definir o perfil. O primeiro usuário do sistema torna-se administrador.</p><div class="acoes span2"><button class="btn">Criar conta</button></div></form>`);
      U.$('form', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); d.senha = U.$('[name=senha]', m).value;
        UI.acao(e.submitter, async () => { const { error } = await DB.a.sb.auth.signUp({ email: d.email, password: d.senha, options: { data: { nome: d.nome } } }); if (error) throw new ErroSCMT(error.message); await DB.a.sb.auth.signOut(); UI.toast('Conta criada. Aguarde a liberação do administrador (verifique também o e-mail de confirmação, se exigido).', 'ok', 9000); m.fechar(); }); };
    };
  },
};

// ====================================================================== DASHBOARD
PAGES.dashboard = (el, _p, q) => {
  const f = { cliente: q.cliente ?? App.clienteAtivo(), of: q.of || '', de: q.de || '', ate: q.ate || '', material: q.material || '', romaneio: q.romaneio || '', resp: q.resp || '', status: q.status || '', per: q.per || 'dia' };
  const movsAll = DB.all('movimentos');
  const resps = [...new Set(movsAll.map((m) => m.usuario_nome).filter(Boolean))].sort();
  const flt = (m) => (!f.cliente || m.cliente_id === f.cliente) && (!f.of || m.of_id === f.of) && (!f.material || m.material_id === f.material)
    && (!f.de || m.criado_em.slice(0, 10) >= f.de) && (!f.ate || m.criado_em.slice(0, 10) <= f.ate) && (!f.resp || m.usuario_nome === f.resp)
    && (!f.romaneio || U.norm(m.documento).includes(U.norm(f.romaneio)));
  const movs = movsAll.filter(flt);
  const estoque = DB.all('estoque').filter((e) => (!f.cliente || e.cliente_id === f.cliente) && (!f.of || e.of_id === f.of) && (!f.material || e.material_id === f.material));
  const a = S.agregar(movs);
  const entradas = movs.filter((m) => ['ENTRADA', 'INVENTARIO'].includes(m.tipo) && !m.estornado_por);
  const pesoFis = U.sum(estoque, (e) => S.pesoEstoque(e)); const pesoRes = U.sum(estoque, (e) => S.pesoEstoque(e, 'qtd_reservada'));
  const reqs = DB.all('requisicoes').filter((r) => (!f.cliente || r.cliente_id === f.cliente) && (!f.of || r.of_id === f.of) && (!f.status || r.status === f.status));
  const reqPend = reqs.filter((r) => ['pendente', 'aprovada', 'em_separacao'].includes(r.status) || (r.status === 'parcial' && !r.encerrada));
  const recs = DB.all('recebimentos').filter((r) => (!f.cliente || r.cliente_id === f.cliente) && (!f.of || r.of_id === f.of) && (!f.de || r.data_hora.slice(0, 10) >= f.de) && (!f.ate || r.data_hora.slice(0, 10) <= f.ate) && (!f.romaneio || U.norm(`${r.romaneio_cliente} ${r.numero_abf}`).includes(U.norm(f.romaneio))));
  const recDiv = recs.filter((r) => r.tem_divergencia);
  const props = DB.all('materiais_proprios').filter((p) => (!f.cliente || p.cliente_id === f.cliente) && (!f.of || p.of_id === f.of));
  const propsAbertos = props.filter((p) => !['regularizado', 'encerrado_sem_ressarcimento'].includes(p.status));
  const pend = DB.all('pendencias').filter((p) => p.status === 'aberta');
  const qtdUn = (rows, fq) => U.fmtUnidades(U.qtdPorUnidade(rows, fq, (r) => r.unidade));
  const card = (t, v, sub, cor = '', link = '') => `<${link ? `a href="${link}"` : 'div'} class="kpi ${cor}"><span>${t}</span><b>${v}</b><small>${sub}</small></${link ? 'a' : 'div'}>`;

  // séries temporais (kg) — entradas vs saídas
  const chave = (iso) => { const d = new Date(iso); if (f.per === 'mes') return iso.slice(0, 7); if (f.per === 'semana') return U.startOfWeek(d).toISOString().slice(0, 10); return iso.slice(0, 10); };
  const serie = {};
  movs.forEach((m) => { const t = m.tipo.replace('ESTORNO_', ''); const s = m.tipo.startsWith('ESTORNO_') ? -1 : 1; const k = chave(m.criado_em);
    serie[k] = serie[k] || { e: 0, s: 0, n: 0 }; serie[k].n++;
    if (['ENTRADA', 'INVENTARIO', 'RETORNO', 'SOBRA'].includes(t)) serie[k].e += s * (m.peso_kg || 0);
    if (['SAIDA', 'DEV_CLIENTE', 'BAIXA'].includes(t)) serie[k].s += s * (m.peso_kg || 0); });
  const pts = Object.entries(serie).sort(([x], [y]) => x.localeCompare(y)).slice(-(f.per === 'dia' ? 30 : f.per === 'semana' ? 16 : 12));
  const rotulo = (k) => (f.per === 'mes' ? `${k.slice(5, 7)}/${k.slice(2, 4)}` : `${k.slice(8, 10)}/${k.slice(5, 7)}`);

  const ult = [...movs].sort((x, y) => y.criado_em.localeCompare(x.criado_em)).slice(0, 15);
  const sel = (n, lista, v, t, vazio, atual) => `<select name="${n}">${UI.opts(lista, v, t, atual, vazio)}</select>`;
  el.innerHTML = `<div class="tit"><h1>Dashboard gerencial</h1><span class="mut">Atualizado em ${U.dt(U.nowISO())}</span></div>
  <form class="filtros" id="f-dash">
    ${UI.fld('Cliente', sel('cliente', UI.clientes(), (x) => x.id, (x) => x.nome, 'Todos', f.cliente))}
    ${UI.fld('OF', sel('of', f.cliente ? UI.ofsDe(f.cliente) : DB.all('ofs'), (x) => x.id, (x) => x.numero, 'Todas', f.of))}
    ${UI.fld('De', `<input type="date" name="de" value="${f.de}">`)}${UI.fld('Até', `<input type="date" name="ate" value="${f.ate}">`)}
    ${UI.fld('Material', sel('material', DB.all('materiais').filter((m) => estoqueTem(m.id)), (x) => x.id, (x) => x.codigo + ' ' + x.descricao, 'Todos', f.material))}
    ${UI.fld('Romaneio / documento', `<input name="romaneio" value="${U.esc(f.romaneio)}">`)}
    ${UI.fld('Responsável', sel('resp', resps, (x) => x, (x) => x, 'Todos', f.resp))}
    ${UI.fld('Status da requisição', sel('status', Object.entries(STATUS_REQ), ([k]) => k, ([, v]) => v, 'Todos', f.status))}
    <div class="acoes"><button class="btn">Filtrar</button><a class="btn sec" href="#/dashboard?cliente=">Limpar</a></div></form>
  <section class="kpis">
    ${card('Recebido', U.kg(a.p_recebido), `${entradas.length} entradas · ${qtdUn(entradas, (m) => m.qtd)}`, 'azul')}
    ${card('Saldo físico em estoque', U.kg(pesoFis), qtdUn(estoque, (e) => e.qtd_fisica), '', '#/estoque')}
    ${card('Reservado', U.kg(pesoRes), qtdUn(estoque, (e) => e.qtd_reservada), 'info')}
    ${card('Destinado à fabricação', U.kg(a.p_fabricacao - a.p_retornado), `saídas líquidas de retornos · não significa consumo`)}
    ${card('Devolvido ao cliente', U.kg(a.p_devolvido), `retornos da fabricação: ${U.kg(a.p_retornado)}`)}
    ${card('Materiais próprios ABF aplicados', U.brl(U.sum(props, (p) => p.custo_total)), `${props.length} registros · ${propsAbertos.length} em aberto`, propsAbertos.length ? 'warn' : 'ok', '#/proprios')}
    ${card('Requisições pendentes', reqPend.length, `${reqs.filter((r) => r.status === 'pendente').length} aguardando aprovação`, reqPend.length ? 'warn' : 'ok', '#/requisicoes')}
    ${card('Divergências de recebimento', recDiv.length, `${pend.length} pendências de rastreabilidade abertas`, recDiv.length || pend.length ? 'err' : 'ok', '#/relatorios?r=div_receb')}
  </section>
  <section class="painel"><div class="painel-tit"><h2>Entradas e saídas (kg)</h2>
    <div class="seg" role="tablist">${[['dia', 'Diário'], ['semana', 'Semanal'], ['mes', 'Mensal']].map(([k, t]) => `<button class="${f.per === k ? 'on' : ''}" data-per="${k}">${t}</button>`).join('')}</div>
    <button class="btn sec pq" id="bt-tab">Ver tabela</button></div>
    ${graficoBarras(pts.map(([k, v]) => ({ r: rotulo(k), a: U.round(v.e, 1), b: U.round(v.s, 1), n: v.n })), 'Entradas', 'Saídas')}
    <div id="tab-graf" hidden>${UI.tabela([{ t: 'Período', v: (x) => x[0] }, { t: 'Entradas (kg)', v: (x) => U.num(x[1].e, 1), num: 1 }, { t: 'Saídas (kg)', v: (x) => U.num(x[1].s, 1), num: 1 }, { t: 'Movimentações', v: (x) => x[1].n, num: 1 }], pts)}</div>
    <p class="mut">Pesos teóricos (ou aferidos quando informados). Quantidades em unidades diferentes nunca são somadas entre si.</p></section>
  <section class="painel"><div class="painel-tit"><h2>Últimas movimentações</h2><a class="btn sec pq" href="#/relatorios?r=historico">Histórico completo</a></div>
    ${UI.tabela([{ t: 'Data/hora', v: (m) => U.dt(m.criado_em) }, { t: 'Tipo', h: (m) => tipoBadge(m) }, { t: 'Material', v: (m) => DB.get('materiais', m.material_id)?.codigo + ' ' + (DB.get('materiais', m.material_id)?.descricao || '') },
      { t: 'Qtd', v: (m) => `${U.num(m.qtd, 3)} ${m.unidade}`, num: 1 }, { t: 'Peso', v: (m) => U.kg(m.peso_kg), num: 1 }, { t: 'Documento', v: (m) => m.documento }, { t: 'Cliente/OF', v: (m) => `${UI.nomeCliente(m.cliente_id)} / ${UI.nomeOf(m.of_id)}` }, { t: 'Usuário', v: (m) => m.usuario_nome }], ult, { vazio: 'Nenhuma movimentação no período.' })}</section>`;
  function estoqueTem(mid) { return DB.all('estoque').some((e) => e.material_id === mid); }
  const ir = (extra = {}) => { const d = { ...UI.dados(U.$('#f-dash', el)), per: f.per, ...extra }; location.hash = '#/dashboard?' + new URLSearchParams(d).toString(); };
  U.$('#f-dash', el).onsubmit = (e) => { e.preventDefault(); ir(); };
  U.$('[name=cliente]', el).onchange = () => { U.$('[name=of]', el).value = ''; ir({ of: '' }); };
  U.$$('[data-per]', el).forEach((b) => (b.onclick = () => ir({ per: b.dataset.per })));
  U.$('#bt-tab', el).onclick = (e) => { const t = U.$('#tab-graf', el); t.hidden = !t.hidden; e.target.textContent = t.hidden ? 'Ver tabela' : 'Ocultar tabela'; };
  ligarGrafico(el);
};
function tipoBadge(m) {
  const t = m.tipo.replace('ESTORNO_', ''); const k = m.tipo.startsWith('ESTORNO_') ? 'neutro' : ['ENTRADA', 'INVENTARIO', 'RETORNO', 'SOBRA', 'AJUSTE_MAIS', 'TRANSF_E'].includes(t) ? 'ok' : ['RESERVA', 'LIB_RESERVA'].includes(t) ? 'info' : ['BAIXA', 'AJUSTE_MENOS'].includes(t) ? 'err' : 'warn';
  return UI.badge(tipoMovTexto(m.tipo), k) + (m.estornado_por ? ' ' + UI.badge('estornado', 'neutro') : '');
}
// Gráfico de barras agrupadas (SVG) com legenda, rótulos de eixo e dica ao passar o mouse
function graficoBarras(pts, la, lb) {
  if (!pts.length) return '<div class="vazio">Sem movimentações com peso no período.</div>';
  const W = 760, H = 240, P = { l: 56, r: 10, t: 10, b: 28 }; const max = Math.max(1, ...pts.map((p) => Math.max(p.a, p.b)));
  const pot = 10 ** Math.floor(Math.log10(max)); const passo = [1, 2, 2.5, 5, 10].map((x) => x * pot).find((s) => max / s <= 5); const topo = Math.ceil(max / passo) * passo;
  const iw = (W - P.l - P.r) / pts.length; const bw = Math.max(3, Math.min(22, iw / 2 - 3)); const y = (v) => P.t + (H - P.t - P.b) * (1 - Math.max(0, v) / topo);
  const grid = []; for (let v = 0; v <= topo + 1e-9; v += passo) grid.push(`<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="g-grid"/><text x="${P.l - 6}" y="${y(v) + 3}" class="g-ax" text-anchor="end">${U.num(v, 0)}</text>`);
  const barra = (x, v, cls) => { const h = Math.max(0, y(0) - y(v)); if (h <= 0) return ''; const r = Math.min(4, bw / 2, h); return `<path class="${cls}" d="M${x},${y(0)} v${-(h - r)} q0,${-r} ${r},${-r} h${bw - 2 * r} q${r},0 ${r},${r} v${h - r} z"/>`; };
  const passoRot = Math.ceil(pts.length / 12);
  const barras = pts.map((p, i) => { const x0 = P.l + i * iw + iw / 2 - bw - 1; return `<g class="g-col" data-tip="${U.esc(`${p.r} · ${la}: ${U.num(p.a, 1)} kg · ${lb}: ${U.num(p.b, 1)} kg · ${p.n} mov.`)}">
    <rect x="${P.l + i * iw}" y="${P.t}" width="${iw}" height="${H - P.t - P.b}" class="g-hit"/>${barra(x0, p.a, 'g-a')}${barra(x0 + bw + 2, p.b, 'g-b')}
    ${i % passoRot === 0 ? `<text x="${P.l + i * iw + iw / 2}" y="${H - 10}" class="g-ax" text-anchor="middle">${p.r}</text>` : ''}</g>`; }).join('');
  return `<div class="graf"><div class="legenda"><span><i class="sw a"></i>${la} (kg)</span><span><i class="sw b"></i>${lb} (kg)</span></div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de ${la} e ${lb} em kg por período">${grid.join('')}<line x1="${P.l}" x2="${W - P.r}" y1="${y(0)}" y2="${y(0)}" class="g-base"/>${barras}</svg><div class="g-tip" hidden></div></div>`;
}
function ligarGrafico(root) {
  U.$$('.graf', root).forEach((g) => { const tip = U.$('.g-tip', g);
    U.$$('.g-col', g).forEach((c) => { c.addEventListener('mousemove', (e) => { const r = g.getBoundingClientRect(); tip.hidden = false; tip.textContent = c.dataset.tip; tip.style.left = Math.min(r.width - 220, e.clientX - r.left + 12) + 'px'; tip.style.top = e.clientY - r.top - 34 + 'px'; c.classList.add('hov'); });
      c.addEventListener('mouseleave', () => { tip.hidden = true; c.classList.remove('hov'); }); }); });
}
document.addEventListener('DOMContentLoaded', () => App.init());
