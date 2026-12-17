// SCMT — camada de dados com dois adaptadores com a mesma interface:
//  • Local (IndexedDB): funciona sem servidor, num único navegador (implantação/teste).
//  • Supabase (PostgreSQL + Auth + Storage): banco compartilhado multiusuário.
// Toda gravação passa por DB.commit(ops): lote atômico de inserts/updates. Movimentações
// (tabela "movimentos") atualizam os saldos de "estoque"; saldo negativo, reserva maior que o
// saldo, chave de idempotência repetida e versão desatualizada abortam o lote inteiro.
'use strict';
const TABELAS = ['config', 'usuarios', 'clientes', 'ofs', 'materiais', 'catalogo_dimensoes', 'locais', 'estoque', 'movimentos',
  'recebimentos', 'recebimento_itens', 'requisicoes', 'requisicao_itens', 'materiais_proprios', 'retornos',
  'inventarios', 'inventario_itens', 'pendencias', 'anexos', 'auditoria'];
// Tabelas imutáveis (somente inclusão). Em "movimentos" só é permitido marcar estornado_por.
const SOMENTE_INSERCAO = { auditoria: [], movimentos: ['estornado_por'] };
const UNICOS = { materiais: [['codigo'], ['chave']], locais: [['codigo']], clientes: [['nome']], ofs: [['cliente_id', 'numero']],
  movimentos: [['idem_key']], recebimentos: [['numero_abf'], ['idem_key']], retornos: [['idem_key']], requisicoes: [['cliente_id', 'numero']], usuarios: [['email']], inventarios: [['codigo']],
  estoque: [['cliente_id', 'of_id', 'material_id', 'local_id', 'corrida', 'unidade']] };

class ErroSCMT extends Error {}

function aplicarMovimentoEmEstoque(est, m) {
  const e = est.find((x) => x.id === m.estoque_id);
  if (!e) throw new ErroSCMT('Registro de estoque inexistente para a movimentação.');
  const f = U.round((e.qtd_fisica || 0) + (m.d_fisico || 0), 6), r = U.round((e.qtd_reservada || 0) + (m.d_reservado || 0), 6);
  if (f < -1e-9) throw new ErroSCMT(`Saldo físico insuficiente (${U.num(e.qtd_fisica, 3)} ${e.unidade}). Movimentação recusada.`);
  if (r < -1e-9) throw new ErroSCMT('Reserva insuficiente para a operação.');
  if (r > f + 1e-9) throw new ErroSCMT(`Saldo disponível insuficiente: físico ${U.num(f, 3)}, reservado ${U.num(r, 3)} ${e.unidade}.`);
  e.qtd_fisica = Math.max(0, f); e.qtd_reservada = Math.max(0, r); e.atualizado_em = m.criado_em; e.versao = (e.versao || 0) + 1;
}

// ---------------------------------------------------------------- Adaptador local
const LocalAdapter = {
  modo: 'local', data: {}, idb: null,
  open() {
    return new Promise((res, rej) => {
      const rq = indexedDB.open('scmt-abf', 1);
      rq.onupgradeneeded = () => { const d = rq.result; d.createObjectStore('tabelas'); d.createObjectStore('arquivos'); };
      rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => { const t = this.idb.transaction(store, mode); const s = t.objectStore(store); const out = fn(s); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); });
  },
  async carregar() {
    const out = {};
    await new Promise((res, rej) => { const t = this.idb.transaction('tabelas'); const s = t.objectStore('tabelas'); const rq = s.openCursor();
      rq.onsuccess = () => { const c = rq.result; if (c) { out[c.key] = c.value; c.continue(); } }; t.oncomplete = res; t.onerror = () => rej(t.error); });
    TABELAS.forEach((t) => { out[t] = out[t] || []; });
    this.data = out;
  },
  async init() {
    this.idb = await this.open(); await this.carregar();
    if (!this.data.usuarios.length) await this.seed();
  },
  async seed() {
    const agora = U.nowISO(); const salt = U.uuid();
    const admin = { id: U.uuid(), nome: 'Administrador', email: 'admin@abf.local', perfil: 'admin', ativo: true, salt, senha_hash: await U.sha256(salt + 'admin123'), trocar_senha: true, criado_em: agora, versao: 1 };
    const cmpc = { id: U.uuid(), nome: 'CMPC', cnpj: '', ativo: true, criado_em: agora, versao: 1 };
    const locais = [['A01', 'A', '01', '', 'Barra chata 1" x 1/8"'], ['A02', 'A', '02', '', 'Barra chata 1 1/2" x 1/8"'], ['B01', 'B', '01', '', 'Chapas'], ['B02', 'B', '02', '', 'Perfis estruturais']]
      .map(([codigo, area, posicao, prateleira, descricao]) => ({ id: U.uuid(), codigo, area, posicao, prateleira, descricao, ativo: true, criado_em: agora, versao: 1 }));
    const ops = [{ op: 'insert', table: 'usuarios', row: admin }, { op: 'insert', table: 'clientes', row: cmpc }, ...locais.map((row) => ({ op: 'insert', table: 'locais', row }))];
    await this.commit(ops, { usuario: admin, acao: 'Implantação inicial' });
  },
  all(t) { return this.data[t] || []; },
  async sync() { await this.carregar(); },
  async commit(ops, meta = {}) {
    const run = async () => {
      await this.carregar();
      const draft = {}; const get = (t) => (draft[t] = draft[t] || U.clone(this.data[t] || []));
      const agora = U.nowISO(); const audit = [];
      for (const o of ops) {
        if (!TABELAS.includes(o.table)) throw new ErroSCMT('Tabela inválida: ' + o.table);
        const arr = get(o.table);
        if (o.op === 'insert') {
          const row = { criado_em: agora, ...o.row }; if (!row.id) row.id = U.uuid(); if (row.versao == null && o.table !== 'movimentos' && o.table !== 'auditoria') row.versao = 1;
          for (const cols of UNICOS[o.table] || []) {
            if (cols.length === 1 && row[cols[0]] == null) continue;
            const dup = arr.find((x) => cols.every((c) => (x[c] ?? null) === (row[c] ?? null)));
            if (dup) throw new ErroSCMT(o.table === 'movimentos' ? 'Movimentação duplicada bloqueada (já registrada).' : `Registro duplicado em ${o.table} (${cols.join(', ')}).`);
          }
          arr.push(row);
          if (o.table === 'movimentos') aplicarMovimentoEmEstoque(get('estoque'), row);
          if (o.table !== 'auditoria' && o.table !== 'movimentos') audit.push({ tabela: o.table, registro_id: row.id, acao: 'inclusão', depois: row });
        } else if (o.op === 'update') {
          const row = arr.find((x) => x.id === o.id); if (!row) throw new ErroSCMT('Registro não encontrado para atualização.');
          if (SOMENTE_INSERCAO[o.table]) { const ok = SOMENTE_INSERCAO[o.table]; if (Object.keys(o.patch).some((k) => !ok.includes(k))) throw new ErroSCMT('Registro de auditoria não pode ser alterado.'); if (o.table === 'movimentos' && row.estornado_por) throw new ErroSCMT('Movimentação já estornada.'); }
          if (o.versao != null && (row.versao || 0) !== o.versao) throw new ErroSCMT('Registro alterado por outro usuário. Atualize a tela e tente novamente.');
          const antes = U.clone(row); Object.assign(row, o.patch); if (!SOMENTE_INSERCAO[o.table]) { row.versao = (row.versao || 0) + 1; row.atualizado_em = agora; }
          for (const cols of UNICOS[o.table] || []) if (arr.some((x) => x !== row && cols.every((c) => (x[c] ?? null) === (row[c] ?? null)) && !(cols.length === 1 && row[cols[0]] == null))) throw new ErroSCMT(`Registro duplicado em ${o.table}.`);
          audit.push({ tabela: o.table, registro_id: row.id, acao: 'alteração', antes, depois: U.clone(row) });
        } else throw new ErroSCMT('Operação inválida');
      }
      const u = meta.usuario || DB.usuario;
      const aud = get('auditoria');
      audit.forEach((a) => aud.push({ id: U.uuid(), criado_em: agora, usuario_id: u?.id || null, usuario_nome: u?.nome || 'sistema', descricao: meta.acao || '', ...a }));
      await new Promise((res, rej) => { const t = this.idb.transaction('tabelas', 'readwrite'); const s = t.objectStore('tabelas'); Object.entries(draft).forEach(([k, v]) => s.put(v, k)); t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
      Object.assign(this.data, draft);
    };
    // Web Locks: serializa gravações entre abas do mesmo navegador
    if (navigator.locks) return navigator.locks.request('scmt-commit', run);
    return run();
  },
  async putFile(file, pasta = 'geral') {
    const path = `${pasta}/${U.today().slice(0, 7)}/${U.uuid()}-${file.name}`;
    await this.tx('arquivos', 'readwrite', (s) => s.put({ blob: file, nome: file.name, tipo: file.type }, path));
    return path;
  },
  async fileURL(path) {
    const v = await new Promise((res, rej) => { const t = this.idb.transaction('arquivos'); const rq = t.objectStore('arquivos').get(path); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
    return v ? URL.createObjectURL(v.blob) : null;
  },
  async login(email, senha) {
    await this.carregar();
    const u = this.all('usuarios').find((x) => U.norm(x.email) === U.norm(email));
    if (!u || !u.ativo || (await U.sha256(u.salt + senha)) !== u.senha_hash) throw new ErroSCMT('E-mail ou senha inválidos, ou usuário inativo.');
    localStorage.setItem('scmt-sessao', u.id); return u;
  },
  async sessao() { const id = localStorage.getItem('scmt-sessao'); const u = this.all('usuarios').find((x) => x.id === id && x.ativo); return u || null; },
  async logout() { localStorage.removeItem('scmt-sessao'); },
  async criarUsuario({ nome, email, perfil, senha }) {
    const salt = U.uuid();
    await this.commit([{ op: 'insert', table: 'usuarios', row: { id: U.uuid(), nome, email: email.trim().toLowerCase(), perfil, ativo: true, salt, senha_hash: await U.sha256(salt + senha), trocar_senha: true } }], { acao: 'Cadastro de usuário' });
  },
  async trocarSenha(u, nova) {
    const salt = U.uuid();
    await this.commit([{ op: 'update', table: 'usuarios', id: u.id, patch: { salt, senha_hash: await U.sha256(salt + nova), trocar_senha: false } }], { acao: 'Troca de senha' });
  },
  async backup() {
    await this.carregar();
    const arquivos = {};
    await new Promise((res, rej) => { const t = this.idb.transaction('arquivos'); const rq = t.objectStore('arquivos').openCursor();
      rq.onsuccess = async () => { const c = rq.result; if (c) { arquivos[c.key] = c.value; c.continue(); } }; t.oncomplete = res; t.onerror = () => rej(t.error); });
    const arqs = {}; for (const [k, v] of Object.entries(arquivos)) arqs[k] = { nome: v.nome, tipo: v.tipo, dataurl: await U.fileToDataURL(v.blob) };
    return { sistema: 'SCMT', versao: 1, gerado_em: U.nowISO(), tabelas: this.data, arquivos: arqs };
  },
  async restaurar(bk) {
    if (bk?.sistema !== 'SCMT') throw new ErroSCMT('Arquivo de backup inválido.');
    await new Promise((res, rej) => { const t = this.idb.transaction(['tabelas', 'arquivos'], 'readwrite');
      const s = t.objectStore('tabelas'); s.clear(); TABELAS.forEach((k) => s.put(bk.tabelas[k] || [], k));
      t.objectStore('arquivos').clear();
      t.oncomplete = res; t.onerror = () => rej(t.error); });
    // arquivos (gravados em transação separada por serem assíncronos)
    for (const [k, v] of Object.entries(bk.arquivos || {})) { const blob = await (await fetch(v.dataurl)).blob(); await this.tx('arquivos', 'readwrite', (s) => s.put({ nome: v.nome, tipo: v.tipo, blob }, k)); }
    await this.carregar();
  },
};

// ---------------------------------------------------------------- Adaptador Supabase
const SupabaseAdapter = {
  modo: 'supabase', data: {}, sb: null, ultimaSync: 0, BUCKET: 'scmt-arquivos',
  async init(cfg) {
    this.cfg = cfg;
    this.sb = supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true } });
    TABELAS.forEach((t) => { this.data[t] = []; });
  },
  all(t) { return this.data[t] || []; },
  async fetchTable(t) {
    const out = []; const step = 1000;
    for (let i = 0; ; i += step) {
      const { data, error } = await this.sb.from(t).select('*').range(i, i + step - 1);
      if (error) throw new ErroSCMT(`Erro ao ler ${t}: ${error.message}`);
      out.push(...data); if (data.length < step) break;
    }
    return out;
  },
  async sync(forcar = true) {
    if (!forcar && Date.now() - this.ultimaSync < 4000) return;
    const tabs = TABELAS.filter((t) => t !== 'auditoria');
    const res = await Promise.all(tabs.map((t) => this.fetchTable(t)));
    tabs.forEach((t, i) => { this.data[t] = res[i]; });
    this.ultimaSync = Date.now();
  },
  async carregarAuditoria(limite = 2000) {
    const { data, error } = await this.sb.from('auditoria').select('*').order('criado_em', { ascending: false }).limit(limite);
    if (error) throw new ErroSCMT(error.message); this.data.auditoria = data; return data;
  },
  async commit(ops, meta = {}) {
    const agora = U.nowISO();
    const payload = ops.map((o) => (o.op === 'insert' ? { ...o, row: { criado_em: agora, ...o.row, id: o.row.id || U.uuid() } } : o));
    const { error } = await this.sb.rpc('scmt_commit', { p_ops: payload, p_acao: meta.acao || '' });
    if (error) {
      const m = error.message || '';
      if (/idem_key/.test(m)) throw new ErroSCMT('Movimentação duplicada bloqueada (já registrada).');
      if (/qtd_fisica|estoque_check|ck_estoque/.test(m)) throw new ErroSCMT('Saldo insuficiente: a movimentação deixaria o estoque negativo ou a reserva maior que o saldo. Atualize a tela.');
      if (/row-level security|permission denied/.test(m)) throw new ErroSCMT('Sem permissão para esta operação no seu perfil.');
      if (/duplicate key/.test(m)) throw new ErroSCMT('Registro duplicado: ' + m);
      throw new ErroSCMT(m.replace(/^SCMT: /, ''));
    }
    await this.sync(true);
  },
  async putFile(file, pasta = 'geral') {
    const nome = file.name.normalize('NFD').replace(/[^\w.\-]/g, '_');
    const path = `${pasta}/${U.today().slice(0, 7)}/${U.uuid()}-${nome}`;
    const { error } = await this.sb.storage.from(this.BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw new ErroSCMT('Falha no envio do arquivo: ' + error.message);
    return path;
  },
  async fileURL(path) { const { data } = await this.sb.storage.from(this.BUCKET).createSignedUrl(path, 3600); return data?.signedUrl || null; },
  async login(email, senha) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password: senha });
    if (error) throw new ErroSCMT('E-mail ou senha inválidos.');
    const u = await this.sessao(); if (!u) { await this.sb.auth.signOut(); throw new ErroSCMT('Usuário sem perfil ativo. Solicite liberação ao administrador.'); }
    return u;
  },
  async sessao() {
    const { data } = await this.sb.auth.getSession(); const uid = data?.session?.user?.id; if (!uid) return null;
    const { data: p } = await this.sb.from('usuarios').select('*').eq('id', uid).maybeSingle();
    if (!p || !p.ativo) return null; await this.sync(true); return p;
  },
  async logout() { await this.sb.auth.signOut(); },
  async criarUsuario({ nome, email, perfil, senha }) {
    // cliente secundário sem sessão persistida, para não desconectar o administrador
    const tmp = supabase.createClient(this.cfg.url, this.cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'scmt-tmp' } });
    const { data, error } = await tmp.auth.signUp({ email, password: senha, options: { data: { nome } } });
    if (error) throw new ErroSCMT(error.message);
    const id = data.user?.id; if (!id) throw new ErroSCMT('Usuário não criado.');
    await this.sync(true);
    const u = this.all('usuarios').find((x) => x.id === id);
    if (u) await this.commit([{ op: 'update', table: 'usuarios', id, patch: { nome, perfil, ativo: true } }], { acao: 'Liberação de usuário' });
  },
  async trocarSenha(_u, nova) { const { error } = await this.sb.auth.updateUser({ password: nova }); if (error) throw new ErroSCMT(error.message); },
  async backup() { await this.sync(true); await this.carregarAuditoria(100000); return { sistema: 'SCMT', versao: 1, modo: 'supabase', gerado_em: U.nowISO(), tabelas: this.data, arquivos: 'Arquivos permanecem no bucket ' + this.BUCKET }; },
  async restaurar() { throw new ErroSCMT('No modo Supabase a restauração é feita pelo painel do Supabase (backups do PostgreSQL).'); },
};

const DB = {
  a: null, usuario: null,
  get modo() { return this.a.modo; },
  async init() {
    const cfg = window.SCMT_CONFIG || {};
    const salvo = JSON.parse(localStorage.getItem('scmt-supabase') || 'null');
    const sup = cfg.supabaseUrl ? { url: cfg.supabaseUrl, anonKey: cfg.supabaseAnonKey } : salvo;
    if (sup?.url && sup?.anonKey && window.supabase) { this.a = SupabaseAdapter; await this.a.init(sup); }
    else { this.a = LocalAdapter; await this.a.init(); }
  },
  all(t) { return this.a.all(t); },
  get(t, id) { return this.a.all(t).find((x) => x.id === id); },
  sync(f) { return this.a.sync(f); },
  commit(ops, meta) { return this.a.commit(ops, meta); },
  putFile(f, p) { return this.a.putFile(f, p); },
  fileURL(p) { return this.a.fileURL(p); },
  config(k, padrao) { const c = this.all('config').find((x) => x.chave === k); return c ? c.valor : padrao; },
  configOp(k, valor) { const c = this.all('config').find((x) => x.chave === k); return c ? { op: 'update', table: 'config', id: c.id, patch: { valor } } : { op: 'insert', table: 'config', row: { chave: k, valor } }; },
};
