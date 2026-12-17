// SCMT — Recebimentos, Estoque virtual e Requisições
'use strict';
const esc = U.esc;
const matDe = (id) => DB.get('materiais', id);
const linhaMat = (id) => { const m = matDe(id); return m ? `<b>${esc(m.codigo)}</b> ${esc(m.descricao)}` : '—'; };
const qtdTxt = (q, un) => `${U.num(q, 3)} ${un || ''}`;
const voltar = (href, txt = 'Voltar') => `<a class="voltar" href="${href}">← ${txt}</a>`;

// ====================================================================== RECEBIMENTOS
PAGES.recebimentos = (el, p, q) => {
  if (p[0] === 'novo') return recebimentoNovo(el, q);
  if (p[0]) return recebimentoDetalhe(el, p[0]);
  const cli = q.cliente ?? App.clienteAtivo(); const busca = q.q || '';
  const itens = DB.all('recebimento_itens');
  const rows = DB.all('recebimentos').filter((r) => (!cli || r.cliente_id === cli) && (!busca || U.norm(`${r.numero_abf} ${r.romaneio_cliente} ${r.responsavel_nome} ${UI.nomeOf(r.of_id)}`).includes(U.norm(busca))))
    .sort((a, b) => b.data_hora.localeCompare(a.data_hora));
  const its = (r) => itens.filter((i) => i.recebimento_id === r.id);
  const cols = [{ t: 'Nº ABF', v: (r) => r.numero_abf }, { t: 'Data/hora', v: (r) => U.dt(r.data_hora) }, { t: 'Cliente', v: (r) => UI.nomeCliente(r.cliente_id) }, { t: 'OF', v: (r) => UI.nomeOf(r.of_id) },
    { t: 'Romaneio cliente', v: (r) => r.romaneio_cliente || '—' }, { t: 'Itens', v: (r) => its(r).length, num: 1 }, { t: 'Peso teórico', v: (r) => U.kg(U.sum(its(r), (i) => i.peso_total_teorico)), num: 1 },
    { t: 'Situação', h: (r) => (r.status === 'estornado' ? UI.badge('Estornado', 'neutro') : r.tem_divergencia ? UI.badge('Com divergência', 'err') : UI.badge('Conforme', 'ok')), v: (r) => (r.status === 'estornado' ? 'Estornado' : r.tem_divergencia ? 'Com divergência' : 'Conforme') }, { t: 'Responsável', v: (r) => r.responsavel_nome }];
  el.innerHTML = `<div class="tit"><h1>Recebimentos</h1>${PERM.tem('recebimento.registrar') ? '<a class="btn grande" href="#/recebimentos/novo">＋ Novo recebimento</a>' : ''}</div>
    <form class="filtros" id="f">${UI.fld('Cliente', `<select name="cliente">${UI.opts(UI.clientes(), (x) => x.id, (x) => x.nome, cli, 'Todos')}</select>`)}${UI.fld('Buscar', `<input type="search" name="q" value="${esc(busca)}" placeholder="Nº ABF, romaneio, OF, responsável">`)}<div class="acoes"><button class="btn">Filtrar</button>${UI.botoesExport()}</div></form>
    ${UI.tabela(cols, rows, { onRow: 1 })}`;
  U.$('#f', el).onsubmit = (e) => { e.preventDefault(); location.hash = '#/recebimentos?' + new URLSearchParams(UI.dados(e.target)); };
  UI.ligarTabela(el, rows, (r) => (location.hash = '#/recebimentos/' + r.id));
  UI.ligarExport(el, () => ({ titulo: 'Recebimentos', cols, rows }));
};

function recebimentoNovo(el, q) {
  if (!PERM.tem('recebimento.registrar')) { el.innerHTML = '<div class="vazio">Sem permissão.</div>'; return; }
  const tok = App.token(); const itens = [];
  const locais = DB.all('locais').filter((l) => l.ativo !== false).sort((a, b) => a.codigo.localeCompare(b.codigo));
  el.innerHTML = `${voltar('#/recebimentos')}<div class="tit"><h1>Novo recebimento</h1></div>
  <form id="f-rec" class="cartao" novalidate>
    <h3>Identificação</h3><div class="grid3">
      ${UI.clienteOfHtml(q.cliente)}
      ${UI.fld('Data e horário do recebimento', `<input type="datetime-local" name="data_hora" value="${U.localInput()}" required>`)}
      ${UI.fld('Nº do romaneio do cliente', '<input name="romaneio_cliente" required placeholder="Ex.: 458712">')}
      ${UI.fld('Nº do romaneio de entrada ABF', `<input name="numero_abf" placeholder="Automático: ${S.proximoNumero('RE', 'recebimentos', 'numero_abf')}">`)}
      ${UI.fld('Responsável pelo recebimento', `<input name="responsavel_nome" value="${esc(DB.usuario.nome)}" required>`)}</div>
    <h3>Materiais recebidos</h3><div id="itens"></div>
    <div class="row-in"><button type="button" class="btn sec grande" id="add">＋ Adicionar material</button><button type="button" class="btn sec grande" id="add-cat">📚 Novo pelo catálogo</button></div>
    <h3>Documentos e fotografias</h3><div class="grid2">
      ${UI.arquivoCampo('Foto do material', 'Fotografia do material recebido', { camera: true, accept: 'image/*' })}
      ${UI.arquivoCampo('Romaneio do cliente', 'Foto ou PDF do romaneio do cliente', { camera: true })}
      ${UI.arquivoCampo('Romaneio ABF', 'Foto ou PDF do romaneio de entrada ABF', { camera: true })}
      ${UI.arquivoCampo('Certificado de qualidade', 'Certificado de qualidade (quando disponível)')}</div>
    <div class="grid2">${UI.fld('Observações', '<textarea name="obs" rows="2"></textarea>')}${UI.fld('Divergências gerais', '<textarea name="divergencias" rows="2" placeholder="Ex.: material sem identificação de corrida, avaria na amarração…"></textarea>')}</div>
    <div class="resumo" id="resumo"></div>
    <div class="acoes"><a class="btn sec" href="#/recebimentos">Cancelar</a><button class="btn grande" id="salvar">✔ Registrar recebimento</button></div></form>`;
  const form = U.$('#f-rec', el); UI.ligarClienteOf(form); UI.ligarArquivos(form);
  const desenhar = () => {
    U.$('#itens', el).innerHTML = itens.length ? itens.map((it, i) => { const m = matDe(it.material_id); const pu = CAT.pesoPorUnidade(m, it.unidade);
      return `<div class="item" data-i="${i}"><div class="item-top"><div>${linhaMat(it.material_id)}<small class="mut">${esc(CAT.dimensoesTexto(m))}</small></div><button type="button" class="btn-ic" data-rm aria-label="Remover">🗑</button></div>
      <div class="grid4">${UI.fld('Qtd. no romaneio', `<input data-k="qtd_romaneio" inputmode="decimal" value="${it.qtd_romaneio ?? ''}">`)}${UI.fld('Qtd. recebida *', `<input data-k="qtd" inputmode="decimal" value="${it.qtd ?? ''}" required>`)}
      ${UI.fld('Unidade', `<select data-k="unidade">${UI.opts(UI.unidadesDe(m), (x) => x, (x) => `${x} — ${CAT.UNIDADES[x]}`, it.unidade)}</select>`)}
      ${UI.fld('Localização física', `<select data-k="local_id">${UI.opts(locais, (x) => x.id, (x) => `${x.codigo} — ${x.descricao || ''}`, it.local_id, 'Selecione…')}</select>`)}
      ${UI.fld('Lote / corrida', `<input data-k="corrida" value="${esc(it.corrida || '')}" placeholder="quando disponível">`)}${UI.fld('Peso aferido total (kg)', `<input data-k="peso_aferido" inputmode="decimal" value="${it.peso_aferido ?? ''}" placeholder="balança">`)}
      ${UI.fld('Divergência', `<select data-k="divergencia_tipo">${UI.opts(TIPOS_DIVERG, (x) => x, (x) => x, it.divergencia_tipo, 'Nenhuma / automática')}</select>`)}${UI.fld('Obs. da divergência', `<input data-k="divergencia_obs" value="${esc(it.divergencia_obs || '')}">`)}</div>
      <div class="item-peso">Peso teórico: <b>${pu != null && it.qtd ? U.kg(pu * it.qtd) : '—'}</b> ${pu != null ? `(${U.num(pu, 3)} kg/${it.unidade})` : '(sem peso teórico)'}${it.peso_aferido ? ` · Aferido: <b>${U.kg(it.peso_aferido)}</b>${pu && it.qtd ? ` (dif. ${U.num(((it.peso_aferido - pu * it.qtd) / (pu * it.qtd)) * 100, 1)}%)` : ''}` : ''}
      ${it.qtd_romaneio != null && it.qtd != null && Math.abs(it.qtd_romaneio - it.qtd) > 1e-9 ? UI.badge(it.qtd < it.qtd_romaneio ? 'Falta em relação ao romaneio' : 'Excesso em relação ao romaneio', 'err') : ''}</div></div>`; }).join('')
      : '<div class="vazio">Nenhum material incluído. Um romaneio pode ter vários materiais.</div>';
    U.$$('.item', el).forEach((d) => { const it = itens[Number(d.dataset.i)];
      U.$('[data-rm]', d).onclick = () => { itens.splice(Number(d.dataset.i), 1); desenhar(); };
      U.$$('[data-k]', d).forEach((inp) => inp.addEventListener('change', () => { const k = inp.dataset.k; it[k] = ['qtd', 'qtd_romaneio', 'peso_aferido'].includes(k) ? U.parseNum(inp.value) : inp.value; desenhar(); })); });
    const tot = U.qtdPorUnidade(itens, (i) => i.qtd, (i) => i.unidade);
    U.$('#resumo', el).innerHTML = `<b>${itens.length}</b> itens · ${esc(U.fmtUnidades(tot))} · peso teórico ${U.kg(U.sum(itens, (i) => (CAT.pesoPorUnidade(matDe(i.material_id), i.unidade) || 0) * (i.qtd || 0)))}`;
  };
  const add = (m) => { if (!m) return; itens.push({ material_id: m.id, unidade: m.unidade_padrao || UI.unidadesDe(m)[0], local_id: q.local || '' }); desenhar(); };
  U.$('#add', el).onclick = async () => add(await UI.escolherMaterial());
  U.$('#add-cat', el).onclick = async () => { const m = await UI.montarMaterial(); if (m?.status === 'ativo') add(m); else if (m) UI.toast('Material especial aguarda autorização.', 'warn'); };
  form.onsubmit = (e) => e.preventDefault();
  U.$('#salvar', el).onclick = (ev) => UI.acao(ev.currentTarget, async () => {
    const h = UI.dados(form); if (!form.reportValidity()) return;
    if (itens.some((i) => !(i.qtd > 0))) throw new ErroSCMT('Informe a quantidade recebida de todos os itens.');
    if (itens.some((i) => !i.local_id) && !(await UI.confirmar('Há itens sem localização física. Registrar mesmo assim?'))) return;
    let arquivos = null;
    const salvar = async (confirmarDuplicado) => { arquivos = arquivos || await UI.enviarArquivos(form, 'recebimentos'); return S.registrarRecebimento({ ...h, confirmarDuplicado }, itens, arquivos, tok); };
    let id;
    try { id = await salvar(false); } catch (e) {
      if (!String(e.message).startsWith('DUP:')) throw e;
      if (!(await UI.confirmar(e.message.slice(4) + '\nTrata-se de uma nova entrega com o mesmo romaneio (ex.: entrega fracionada)?', { ok: 'Sim, registrar' }))) return;
      id = await salvar(true);
    }
    UI.toast('Recebimento registrado. Saldos atualizados.'); location.hash = '#/recebimentos/' + id;
  });
  desenhar();
}

function recebimentoDetalhe(el, id) {
  const r = DB.get('recebimentos', id); if (!r) { el.innerHTML = '<div class="vazio">Recebimento não encontrado.</div>'; return; }
  const its = DB.all('recebimento_itens').filter((i) => i.recebimento_id === id);
  const movs = DB.all('movimentos').filter((m) => m.ref_tabela === 'recebimentos' && m.ref_id === id);
  el.innerHTML = `${voltar('#/recebimentos')}<div class="tit"><h1>Recebimento ${esc(r.numero_abf)}</h1>${r.status === 'estornado' ? UI.badge('Estornado', 'neutro') : r.tem_divergencia ? UI.badge('Com divergência', 'err') : UI.badge('Conforme', 'ok')}</div>
  <div class="cartao"><dl class="dl">
    <dt>Cliente</dt><dd>${esc(UI.nomeCliente(r.cliente_id))}</dd><dt>OF</dt><dd>${esc(UI.nomeOf(r.of_id))}</dd><dt>Data/hora</dt><dd>${U.dt(r.data_hora)}</dd>
    <dt>Romaneio do cliente</dt><dd>${esc(r.romaneio_cliente || '—')}</dd><dt>Romaneio de entrada ABF</dt><dd>${esc(r.numero_abf)}</dd><dt>Responsável</dt><dd>${esc(r.responsavel_nome)}</dd>
    <dt>Observações</dt><dd>${esc(r.obs || '—')}</dd><dt>Divergências</dt><dd>${esc(r.divergencias || '—')}</dd></dl>
    <div class="acoes">${PERM.tem('recebimento.registrar') ? '<button class="btn sec" id="corrigir">✎ Corrigir dados do documento</button>' : ''}${PERM.tem('movimento.estornar') && r.status !== 'estornado' ? '<button class="btn perigo" id="estornar">↺ Estornar recebimento</button>' : ''}<button class="btn sec" onclick="print()">🖨 Imprimir</button></div></div>
  <div class="cartao"><h3>Itens</h3>${UI.tabela([{ t: 'Código', v: (i) => matDe(i.material_id)?.codigo }, { t: 'Descrição', v: (i) => matDe(i.material_id)?.descricao }, { t: 'Aço', v: (i) => matDe(i.material_id)?.aco || '—' },
    { t: 'Qtd. romaneio', v: (i) => (i.qtd_romaneio != null ? qtdTxt(i.qtd_romaneio, i.unidade) : '—'), num: 1 }, { t: 'Qtd. recebida', v: (i) => qtdTxt(i.qtd, i.unidade), num: 1 }, { t: 'Peso teórico', v: (i) => U.kg(i.peso_total_teorico), num: 1 }, { t: 'Peso aferido', v: (i) => U.kg(i.peso_aferido), num: 1 },
    { t: 'Lote/corrida', v: (i) => i.corrida || '—' }, { t: 'Local', v: (i) => UI.nomeLocal(i.local_id) }, { t: 'Divergência', h: (i) => (i.divergencia_tipo ? UI.badge(i.divergencia_tipo, 'err') + ' ' + esc(i.divergencia_obs || '') : UI.badge('—', 'ok')) }], its)}</div>
  <div class="cartao"><h3>Documentos e fotografias</h3>${UI.anexosHtml('recebimentos', id)}${PERM.tem('recebimento.registrar') ? `<form id="f-anx" class="row-in">${UI.arquivoCampo('Documento complementar', 'Anexar documento complementar')}<button class="btn sec">Enviar</button></form>` : ''}</div>
  <div class="cartao"><h3>Movimentações geradas</h3>${tabelaMovs(movs)}</div>`;
  UI.hidratarAnexos(el); ligarEstornos(el, movs);
  const fa = U.$('#f-anx', el); if (fa) { UI.ligarArquivos(fa); fa.onsubmit = (e) => { e.preventDefault(); UI.acao(e.submitter, async () => { const arqs = await UI.enviarArquivos(fa, 'recebimentos'); if (!arqs.length) throw new ErroSCMT('Selecione um arquivo.');
    await DB.commit(arqs.map((a) => ({ op: 'insert', table: 'anexos', row: { ref_tabela: 'recebimentos', ref_id: id, categoria: a.categoria, path: a.path, nome: a.nome, tipo_mime: a.tipo, enviado_por_nome: DB.usuario.nome } })), { acao: 'Anexo em ' + r.numero_abf }); UI.toast('Documento anexado.'); App.rota(); }); }; }
  const bc = U.$('#corrigir', el); if (bc) bc.onclick = () => {
    const m = UI.modal('Corrigir dados do recebimento', `<form class="grid2">${UI.fld('Romaneio do cliente', `<input name="romaneio_cliente" value="${esc(r.romaneio_cliente || '')}">`)}${UI.fld('Data/hora', `<input type="datetime-local" name="data_hora" value="${U.localInput(new Date(r.data_hora))}">`)}
      ${UI.fld('Observações', `<textarea name="obs">${esc(r.obs || '')}</textarea>`)}${UI.fld('Divergências', `<textarea name="divergencias">${esc(r.divergencias || '')}</textarea>`)}${UI.fld('Justificativa da correção *', '<input name="just" required>', 'span2')}
      <p class="mut span2">Quantidades não são alteradas aqui: use estorno e novo registro. O valor anterior fica preservado na auditoria.</p><div class="acoes span2"><button class="btn">Salvar correção</button></div></form>`);
    U.$('form', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); if (!d.just) return UI.toast('Informe a justificativa.', 'warn');
      UI.acao(e.submitter, async () => { await DB.commit([{ op: 'update', table: 'recebimentos', id, versao: r.versao, patch: { romaneio_cliente: d.romaneio_cliente, data_hora: new Date(d.data_hora).toISOString(), obs: d.obs, divergencias: d.divergencias, tem_divergencia: r.tem_divergencia || !!d.divergencias } }], { acao: 'Correção: ' + d.just }); m.fechar(); UI.toast('Correção registrada na auditoria.'); App.rota(); }); };
  };
  const be = U.$('#estornar', el); if (be) be.onclick = async () => {
    const mot = await UI.confirmar('Estornar todas as entradas deste recebimento? Só é possível se o material ainda estiver disponível em estoque.', { perigo: true, ok: 'Estornar', pedirTexto: 'Motivo do estorno' }); if (!mot) return;
    await UI.acao(be, async () => { const tok = App.token(); const ops = []; let n = 0;
      movs.filter((m) => !m.estornado_por && !m.tipo.startsWith('ESTORNO_')).forEach((m) => { const e = DB.get('estoque', m.estoque_id); const est = S.mov(tok, n++, { ...e, _pu: m.qtd ? (m.peso_kg || 0) / m.qtd : null }, 'ESTORNO_' + m.tipo, m.qtd, -m.d_fisico, -m.d_reservado, { documento: m.documento, ref_tabela: 'recebimentos', ref_id: id, estorno_de: m.id, obs: 'Estorno: ' + mot }); ops.push(est, { op: 'update', table: 'movimentos', id: m.id, patch: { estornado_por: est.row.id } }); });
      ops.push({ op: 'update', table: 'recebimentos', id, versao: r.versao, patch: { status: 'estornado', obs: [r.obs, 'ESTORNADO: ' + mot].filter(Boolean).join(' | ') } });
      await DB.commit(ops, { acao: 'Estorno do recebimento ' + r.numero_abf + ': ' + mot }); UI.toast('Recebimento estornado. Histórico original preservado.'); App.rota(); });
  };
}

function tabelaMovs(movs, { estornar = true } = {}) {
  const l = [...movs].sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  return UI.tabela([{ t: 'Data/hora', v: (m) => U.dt(m.criado_em) }, { t: 'Tipo', h: (m) => tipoBadge(m) }, { t: 'Material', v: (m) => matDe(m.material_id)?.codigo }, { t: 'Qtd', v: (m) => qtdTxt(m.qtd, m.unidade), num: 1 },
    { t: 'Δ físico', v: (m) => U.num(m.d_fisico, 3), num: 1 }, { t: 'Δ reservado', v: (m) => U.num(m.d_reservado, 3), num: 1 }, { t: 'Peso', v: (m) => U.kg(m.peso_kg), num: 1 }, { t: 'Local', v: (m) => UI.nomeLocal(m.local_id) },
    { t: 'Documento', v: (m) => m.documento }, { t: 'Usuário', v: (m) => m.usuario_nome }, { t: 'Obs.', v: (m) => m.obs },
    ...(estornar && PERM.tem('movimento.estornar') ? [{ t: '', h: (m) => (!m.estornado_por && !m.tipo.startsWith('ESTORNO_') && !['RESERVA', 'LIB_RESERVA', 'SAIDA'].includes(m.tipo) ? `<button class="btn-ic" data-est="${m.id}" title="Estornar">↺</button>` : '') }] : [])], l, { vazio: 'Sem movimentações.' });
}
function ligarEstornos(root) {
  U.$$('[data-est]', root).forEach((b) => (b.onclick = async (ev) => { ev.stopPropagation(); const m = DB.get('movimentos', b.dataset.est);
    const mot = await UI.confirmar(`Estornar "${tipoMovTexto(m.tipo)}" de ${qtdTxt(m.qtd, m.unidade)}? O registro original é preservado e um lançamento inverso é criado.`, { perigo: true, ok: 'Estornar', pedirTexto: 'Motivo' }); if (!mot) return;
    UI.acao(b, async () => { await S.estornar(m, mot, App.token()); UI.toast('Estorno registrado.'); App.rota(); }); }));
}

// ====================================================================== ESTOQUE VIRTUAL
PAGES.estoque = (el, p, q) => {
  if (p[0]) return estoqueMaterial(el, p[0], q);
  const cli = q.cliente ?? App.clienteAtivo(); const f = { q: q.q || '', fam: q.fam || '', local: q.local || '', of: q.of || '', saldo: q.saldo !== '0' };
  const est = DB.all('estoque').filter((e) => e.cliente_id === cli && (!f.of || e.of_id === f.of) && (!f.local || e.local_id === f.local));
  const movs = DB.all('movimentos').filter((m) => m.cliente_id === cli && (!f.of || m.of_id === f.of) && (!f.local || m.local_id === f.local));
  const grupos = U.groupBy(est, (e) => e.material_id + '|' + e.unidade);
  const recItens = DB.all('recebimento_itens');
  let rows = Object.entries(grupos).map(([k, es]) => {
    const [mid, un] = k.split('|'); const m = matDe(mid); const ids = new Set(es.map((e) => e.id)); const a = S.agregar(movs.filter((x) => ids.has(x.estoque_id)));
    const roms = [...new Set(recItens.filter((i) => ids.has(i.estoque_id)).map((i) => DB.get('recebimentos', i.recebimento_id)).filter(Boolean).map((r) => r.romaneio_cliente || r.numero_abf))];
    return { m, mid, un, es, a, fis: U.sum(es, (e) => e.qtd_fisica), res: U.sum(es, (e) => e.qtd_reservada), disp: U.sum(es, (e) => S.disp(e)), peso: U.sum(es, (e) => S.pesoEstoque(e)),
      locais: [...new Set(es.filter((e) => e.qtd_fisica > 0).map((e) => UI.nomeLocal(e.local_id)))].join(', '), roms: roms.join(', ') };
  }).filter((r) => r.m && (!f.fam || r.m.familia === f.fam) && (!f.saldo || r.fis > 1e-9) && (!f.q || U.norm(`${r.m.codigo} ${r.m.descricao} ${r.locais} ${r.roms}`).includes(U.norm(f.q))))
    .sort((a, b) => a.m.descricao.localeCompare(b.m.descricao, 'pt', { numeric: true }));
  const cols = [{ t: 'Código', v: (r) => r.m.codigo }, { t: 'Descrição', v: (r) => r.m.descricao }, { t: 'Un.', v: (r) => r.un }, { t: 'Recebido', v: (r) => U.num(r.a.recebido, 3), x: (r) => U.round(r.a.recebido, 3), num: 1 },
    { t: 'Retirado (fabricação)', v: (r) => U.num(r.a.fabricacao - r.a.retornado, 3), x: (r) => U.round(r.a.fabricacao - r.a.retornado, 3), num: 1 }, { t: 'Reservado', v: (r) => U.num(r.res, 3), x: (r) => r.res, num: 1 },
    { t: 'Devolvido ao cliente', v: (r) => U.num(r.a.devolvido, 3), x: (r) => r.a.devolvido, num: 1 }, { t: 'Saldo físico', h: (r) => `<b>${U.num(r.fis, 3)}</b>`, v: (r) => U.num(r.fis, 3), x: (r) => r.fis, num: 1 },
    { t: 'Disponível', h: (r) => `<b class="${r.disp > 0 ? 'txt-ok' : 'txt-warn'}">${U.num(r.disp, 3)}</b>`, v: (r) => U.num(r.disp, 3), x: (r) => r.disp, num: 1 }, { t: 'Peso (kg)', v: (r) => U.num(r.peso, 2), x: (r) => U.round(r.peso, 2), num: 1 },
    { t: 'Localização', v: (r) => r.locais || '—' }, { t: 'Romaneios de origem', v: (r) => r.roms || '—' }];
  const locais = DB.all('locais').sort((a, b) => a.codigo.localeCompare(b.codigo));
  el.innerHTML = `<div class="tit"><h1>Estoque virtual — ${esc(UI.nomeCliente(cli))}</h1><span class="mut">Materiais de propriedade do cliente. Não inclui estoque próprio da ABF.</span></div>
    <form class="filtros" id="f">${UI.fld('Cliente', `<select name="cliente">${UI.opts(UI.clientes(), (x) => x.id, (x) => x.nome, cli)}</select>`)}${UI.fld('OF', `<select name="of">${UI.opts(UI.ofsDe(cli), (x) => x.id, (x) => x.numero, f.of, 'Todas')}</select>`)}
      ${UI.fld('Família', `<select name="fam">${UI.opts(Object.entries(CAT.FAMILIAS), ([k]) => k, ([, v]) => v.nome, f.fam, 'Todas')}</select>`)}${UI.fld('Local', `<select name="local">${UI.opts(locais, (x) => x.id, (x) => x.codigo, f.local, 'Todos')}</select>`)}
      ${UI.fld('Buscar', `<input type="search" name="q" value="${esc(f.q)}" placeholder="código, descrição, romaneio">`)}
      ${UI.fld('Saldo', `<select name="saldo"><option value="1">Somente com saldo</option><option value="0" ${!f.saldo ? 'selected' : ''}>Incluir zerados</option></select>`)}
      <div class="acoes"><button class="btn">Filtrar</button>${UI.botoesExport()}</div></form>
    <div class="kpis mini"><div class="kpi"><span>Itens</span><b>${rows.length}</b></div><div class="kpi"><span>Saldo físico</span><b>${esc(U.fmtUnidades(U.qtdPorUnidade(rows, (r) => r.fis, (r) => r.un)))}</b></div>
    <div class="kpi info"><span>Reservado</span><b>${esc(U.fmtUnidades(U.qtdPorUnidade(rows, (r) => r.res, (r) => r.un)))}</b></div><div class="kpi"><span>Peso físico</span><b>${U.kg(U.sum(rows, (r) => r.peso))}</b></div></div>
    ${UI.tabela(cols, rows, { onRow: 1 })}`;
  U.$('#f', el).onsubmit = (e) => { e.preventDefault(); location.hash = '#/estoque?' + new URLSearchParams(UI.dados(e.target)); };
  U.$('[name=cliente]', el).onchange = (e) => { localStorage.setItem('scmt-cliente', e.target.value); location.hash = '#/estoque?cliente=' + e.target.value; };
  UI.ligarTabela(el, rows, (r) => (location.hash = `#/estoque/${r.mid}?cliente=${cli}`));
  UI.ligarExport(el, () => ({ titulo: 'Estoque ' + UI.nomeCliente(cli), cols, rows, sub: `Cliente ${UI.nomeCliente(cli)} — posição em ${U.dt(U.nowISO())}` }));
};

function estoqueMaterial(el, mid, q) {
  const m = matDe(mid); const cli = q.cliente || App.clienteAtivo(); if (!m) { el.innerHTML = '<div class="vazio">Material não encontrado.</div>'; return; }
  const es = DB.all('estoque').filter((e) => e.material_id === mid && e.cliente_id === cli);
  const movs = DB.all('movimentos').filter((x) => x.material_id === mid && x.cliente_id === cli);
  const recs = DB.all('recebimento_itens').filter((i) => i.material_id === mid).map((i) => ({ i, r: DB.get('recebimentos', i.recebimento_id) })).filter((x) => x.r?.cliente_id === cli);
  el.innerHTML = `${voltar('#/estoque?cliente=' + cli, 'Estoque')}<div class="tit"><h1>${esc(m.codigo)}</h1>${m.retalho_de ? UI.badge('Retalho/sobra de ' + (matDe(m.retalho_de)?.codigo || ''), 'info') : ''}</div>
  <div class="cartao"><p class="desc-g">${esc(m.descricao)}</p><p class="mut">${esc(CAT.dimensoesTexto(m))}</p>
    <p>Peso teórico: ${m.peso_kg_m != null ? U.num(m.peso_kg_m, 3) + ' kg/m · ' : ''}${m.peso_kg_m2 != null ? U.num(m.peso_kg_m2, 2) + ' kg/m² · ' : ''}${m.peso_peca != null ? U.num(m.peso_peca, 2) + ' kg/peça' : ''} <span class="mut">(${esc(m.origem_peso || '')})</span></p>
    <div class="acoes">${PERM.algum('requisicao.registrar', 'requisicao.digital') ? `<a class="btn grande" href="#/requisicoes/nova?cliente=${cli}&material=${mid}">📝 Iniciar retirada (requisição)</a>` : ''}</div></div>
  <div class="cartao"><h3>Lotes e posições — ${esc(UI.nomeCliente(cli))}</h3>${UI.tabela([{ t: 'Local', v: (e) => UI.nomeLocal(e.local_id) }, { t: 'OF', v: (e) => UI.nomeOf(e.of_id) }, { t: 'Lote/corrida', v: (e) => e.corrida || '—' }, { t: 'Origem', v: (e) => e.origem || '—' },
    { t: 'Físico', v: (e) => qtdTxt(e.qtd_fisica, e.unidade), num: 1 }, { t: 'Reservado', v: (e) => qtdTxt(e.qtd_reservada, e.unidade), num: 1 }, { t: 'Disponível', h: (e) => `<b>${qtdTxt(S.disp(e), e.unidade)}</b>`, num: 1 }, { t: 'Peso', v: (e) => U.kg(S.pesoEstoque(e)), num: 1 },
    { t: 'Ações', h: (e) => `<div class="mini-acoes">${PERM.tem('estoque.transferir') && S.disp(e) > 0 ? `<button class="btn sec pq" data-tr="${e.id}">Transferir</button>` : ''}${PERM.tem('retornos.registrar') && S.disp(e) > 0 ? `<button class="btn sec pq" data-dev="${e.id}">Devolver ao cliente</button>` : ''}<a class="btn sec pq" href="#/locais/qr-lote/${e.id}">QR do lote</a></div>` }], es.filter((e) => e.qtd_fisica > 0 || e.qtd_reservada > 0), { vazio: 'Sem saldo físico.' })}</div>
  <div class="cartao"><h3>Romaneios de origem</h3>${UI.tabela([{ t: 'Nº ABF', h: (x) => `<a href="#/recebimentos/${x.r.id}">${esc(x.r.numero_abf)}</a>` }, { t: 'Romaneio cliente', v: (x) => x.r.romaneio_cliente }, { t: 'Data', v: (x) => U.dt(x.r.data_hora) }, { t: 'Qtd', v: (x) => qtdTxt(x.i.qtd, x.i.unidade), num: 1 }, { t: 'Corrida', v: (x) => x.i.corrida || '—' }], recs)}</div>
  <div class="cartao"><h3>Histórico de movimentações</h3>${tabelaMovs(movs)}</div>`;
  ligarEstornos(el);
  U.$$('[data-tr]', el).forEach((b) => (b.onclick = () => modalTransferir(DB.get('estoque', b.dataset.tr))));
  U.$$('[data-dev]', el).forEach((b) => (b.onclick = () => (location.hash = `#/retornos/novo?tipo=devolucao_cliente&estoque=${b.dataset.dev}`)));
}
function modalTransferir(e) {
  const locais = DB.all('locais').filter((l) => l.ativo !== false && l.id !== e.local_id);
  const m = UI.modal('Transferir de local', `<form class="grid2"><p class="span2">${linhaMat(e.material_id)}<br>Origem: <b>${esc(UI.nomeLocal(e.local_id))}</b> · disponível ${qtdTxt(S.disp(e), e.unidade)}</p>
    ${UI.fld('Local de destino', `<select name="local" required>${UI.opts(locais, (x) => x.id, (x) => `${x.codigo} — ${x.descricao || ''}`, '', 'Selecione…')}</select>`)}${UI.fld('Quantidade', `<input name="qtd" data-num inputmode="decimal" value="${S.disp(e)}" required>`)}
    <div class="acoes span2"><button class="btn">Transferir</button></div></form>`);
  const tok = App.token();
  U.$('form', m).onsubmit = (ev) => { ev.preventDefault(); const d = UI.dados(ev.target); UI.acao(ev.submitter, async () => { await S.transferir(e, d.local, d.qtd, tok); m.fechar(); UI.toast('Transferência registrada.'); App.rota(); }); };
}

// ====================================================================== REQUISIÇÕES
PAGES.requisicoes = (el, p, q) => {
  if (p[0] === 'nova') return requisicaoNova(el, q);
  if (p[0]) return requisicaoDetalhe(el, p[0]);
  const cli = q.cliente ?? App.clienteAtivo(); const st = q.status || 'abertas'; const busca = q.q || '';
  const soMinhas = !PERM.algum('requisicao.registrar', 'requisicao.aprovar', 'requisicao.entregar');
  const its = DB.all('requisicao_itens');
  const abertas = (r) => ['pendente', 'aprovada', 'em_separacao'].includes(r.status) || (r.status === 'parcial' && !r.encerrada);
  const rows = DB.all('requisicoes').filter((r) => (!cli || r.cliente_id === cli) && (!soMinhas || r.criado_por === DB.usuario.id) && (st === 'todas' || (st === 'abertas' ? abertas(r) : r.status === st))
    && (!busca || U.norm(`${r.numero} ${r.encarregado} ${r.etapa} ${r.finalidade} ${UI.nomeOf(r.of_id)}`).includes(U.norm(busca)))).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  const cols = [{ t: 'Nº requisição', h: (r) => `<b>${esc(r.numero)}</b> ${r.origem === 'digital' ? UI.badge('digital', 'info') : ''}`, v: (r) => r.numero }, { t: 'Data', v: (r) => U.d(r.data_solicitacao) }, { t: 'Encarregado', v: (r) => r.encarregado },
    { t: 'Cliente / OF', v: (r) => `${UI.nomeCliente(r.cliente_id)} / ${UI.nomeOf(r.of_id)}` }, { t: 'Etapa', v: (r) => r.etapa }, { t: 'Itens', v: (r) => its.filter((i) => i.requisicao_id === r.id).length, num: 1 },
    { t: 'Status', h: (r) => UI.badge(STATUS_REQ[r.status] + (r.encerrada ? ' (encerrada)' : ''), UI.corReq[r.status]), v: (r) => STATUS_REQ[r.status] }];
  const pode = PERM.tem('requisicao.registrar'); const dig = PERM.tem('requisicao.digital');
  el.innerHTML = `<div class="tit"><h1>Requisições e saídas</h1><div class="row-in">${pode ? '<a class="btn grande" href="#/requisicoes/nova">＋ Registrar requisição em papel</a>' : ''}${dig ? '<a class="btn grande sec" href="#/requisicoes/nova?origem=digital">📱 Requisição digital</a>' : ''}</div></div>
   <div class="seg grande">${[['abertas', 'Em aberto'], ['pendente', 'Pendentes'], ['aprovada', 'Aprovadas'], ['em_separacao', 'Em separação'], ['parcial', 'Parciais'], ['entregue', 'Entregues'], ['reprovada', 'Reprovadas'], ['cancelada', 'Canceladas'], ['todas', 'Todas']].map(([k, t]) => `<a class="${st === k ? 'on' : ''}" href="#/requisicoes?status=${k}&cliente=${cli}">${t}</a>`).join('')}</div>
   <form class="filtros" id="f"><input type="hidden" name="status" value="${st}">${UI.fld('Cliente', `<select name="cliente">${UI.opts(UI.clientes(), (x) => x.id, (x) => x.nome, cli, 'Todos')}</select>`)}${UI.fld('Buscar', `<input type="search" name="q" value="${esc(busca)}" placeholder="nº, encarregado, OF, etapa">`)}<div class="acoes"><button class="btn">Filtrar</button>${UI.botoesExport()}</div></form>
   ${UI.tabela(cols, rows, { onRow: 1 })}`;
  U.$('#f', el).onsubmit = (e) => { e.preventDefault(); location.hash = '#/requisicoes?' + new URLSearchParams(UI.dados(e.target)); };
  UI.ligarTabela(el, rows, (r) => (location.hash = '#/requisicoes/' + r.id));
  UI.ligarExport(el, () => ({ titulo: 'Requisições', cols, rows }));
};

function requisicaoNova(el, q) {
  const digital = q.origem === 'digital' || !PERM.tem('requisicao.registrar');
  if (digital && !PERM.tem('requisicao.digital')) { el.innerHTML = '<div class="vazio">Requisições digitais não estão habilitadas para o seu perfil.</div>'; return; }
  const tok = App.token(); const itens = []; const cli0 = q.cliente || App.clienteAtivo();
  el.innerHTML = `${voltar('#/requisicoes')}<div class="tit"><h1>${digital ? 'Requisição digital' : 'Registrar requisição em papel'}</h1></div>
  ${digital ? '' : `<div class="cartao prop"><h3>1. Identificação da propriedade do material</h3><div class="row-in">
    <label class="radio-g"><input type="radio" name="prop" value="cliente" checked> <span><b>Material do cliente</b><small>Movimentação no SCMT</small></span></label>
    <label class="radio-g"><input type="radio" name="prop" value="abf"> <span><b>Material próprio da ABF</b><small>Movimentação no ERP da ABF</small></span></label></div>
    <div id="abf-info" class="aviso" hidden>Material da ABF: realize a requisição e a baixa <b>no ERP da ABF</b>. O SCMT não movimenta estoque próprio.<br>
    Se o material da ABF está suprindo falta de material que deveria ser fornecido pelo cliente, registre a aplicação para rastreabilidade e acompanhamento comercial:
    <div class="acoes"><a class="btn" href="#/proprios/novo">🏭 Registrar material próprio aplicado</a></div></div></div>`}
  <form id="f-req" class="cartao" novalidate><h3>${digital ? '' : '2. '}Dados da requisição</h3><div class="grid3">
    ${UI.fld('Nº da requisição física', `<input name="numero" required ${digital ? `value="D-${Date.now().toString(36).toUpperCase()}" readonly` : 'placeholder="Número impresso no formulário"'}>`)}
    ${UI.fld('Data da solicitação', `<input type="date" name="data_solicitacao" value="${U.today()}" required>`)}
    ${UI.fld('Encarregado solicitante', `<input name="encarregado" value="${digital ? esc(DB.usuario.nome) : ''}" ${digital ? 'readonly' : ''} required>`)}
    ${UI.clienteOfHtml(cli0, q.of)}
    ${UI.fld('Etapa de fabricação', `<select name="etapa" required>${UI.opts(ETAPAS, (x) => x, (x) => x, '', 'Selecione…')}</select>`)}
    ${UI.fld('Finalidade da utilização', '<input name="finalidade" required placeholder="Ex.: reforço da base do equipamento">', 'span2')}
    ${digital ? '' : UI.fld('Responsável pela entrega', `<input name="resp_entrega" value="${esc(DB.usuario.nome)}">`) + UI.fld('Responsável pelo recebimento', '<input name="resp_recebimento" placeholder="Quem retira na fábrica">')}
    <label class="chk"><input type="checkbox" name="permitir_outra_of"> Permitir atender com material de outra OF do mesmo cliente</label></div>
    <h3>Materiais solicitados</h3><div id="itens"></div><button type="button" class="btn sec grande" id="add">＋ Adicionar material</button>
    ${UI.fld('Observações', '<textarea name="obs" rows="2"></textarea>')}
    ${digital ? '' : `<div class="grid2">${UI.arquivoCampo('Requisição assinada', 'Fotografia da requisição assinada', { camera: true })}</div>`}
    ${!digital && PERM.tem('requisicao.aprovar') ? '<label class="chk destaque"><input type="checkbox" id="aprovar" checked> Requisição assinada e autorizada: aprovar e reservar o material agora</label>' : ''}
    <div class="acoes"><a class="btn sec" href="#/requisicoes">Cancelar</a><button class="btn grande" id="salvar">✔ ${digital ? 'Enviar requisição' : 'Registrar requisição'}</button></div></form>`;
  const form = U.$('#f-req', el); UI.ligarClienteOf(form, { onChange: () => desenhar() }); UI.ligarArquivos(form);
  U.$$('[name=prop]', el).forEach((r) => (r.onchange = () => { const abf = U.$('[name=prop]:checked', el).value === 'abf'; U.$('#abf-info', el).hidden = !abf; form.hidden = abf; }));
  const desenhar = () => {
    const cid = U.$('[name=cliente_id]', form).value;
    U.$('#itens', el).innerHTML = itens.length ? itens.map((it, i) => { const m = matDe(it.material_id); const d = UI.disponivel(cid, it.material_id, it.unidade);
      return `<div class="item" data-i="${i}"><div class="item-top"><div>${linhaMat(it.material_id)}<small class="${d > 0 ? 'txt-ok' : 'txt-err'}">Disponível para ${esc(UI.nomeCliente(cid))}: ${qtdTxt(d, it.unidade)}</small></div><button type="button" class="btn-ic" data-rm aria-label="Remover">🗑</button></div>
      <div class="grid3">${UI.fld('Quantidade', `<input data-k="qtd" inputmode="decimal" value="${it.qtd ?? ''}" required>`)}${UI.fld('Unidade', `<select data-k="unidade">${UI.opts(UI.unidadesDe(m), (x) => x, (x) => x, it.unidade)}</select>`)}${UI.fld('Obs. do item', `<input data-k="obs" value="${esc(it.obs || '')}">`)}</div></div>`; }).join('')
      : '<div class="vazio">Inclua os materiais da requisição.</div>';
    U.$$('.item', el).forEach((d) => { const it = itens[Number(d.dataset.i)]; U.$('[data-rm]', d).onclick = () => { itens.splice(Number(d.dataset.i), 1); desenhar(); };
      U.$$('[data-k]', d).forEach((inp) => inp.addEventListener('change', () => { it[inp.dataset.k] = inp.dataset.k === 'qtd' ? U.parseNum(inp.value) : inp.value; if (inp.dataset.k === 'unidade') desenhar(); })); });
  };
  const add = (m) => { if (!m) return; const cid = U.$('[name=cliente_id]', form).value; const e = DB.all('estoque').find((x) => x.cliente_id === cid && x.material_id === m.id && S.disp(x) > 0); itens.push({ material_id: m.id, unidade: e?.unidade || m.unidade_padrao, qtd: null }); desenhar(); };
  U.$('#add', el).onclick = async () => add(await UI.escolherMaterial({ clienteId: U.$('[name=cliente_id]', form).value || null }));
  if (q.material) add(matDe(q.material));
  form.onsubmit = (e) => e.preventDefault();
  U.$('#salvar', el).onclick = (ev) => UI.acao(ev.currentTarget, async () => {
    if (!form.reportValidity()) return; const h = UI.dados(form); h.origem = digital ? 'digital' : 'papel'; if (digital) h.encarregado_id = DB.usuario.id;
    if (itens.some((i) => !(i.qtd > 0))) throw new ErroSCMT('Informe a quantidade de todos os itens.');
    const arqs = await UI.enviarArquivos(form, 'requisicoes');
    const r = await S.criarRequisicao(h, itens, arqs, tok, !digital && U.$('#aprovar', el)?.checked);
    UI.toast(r.faltas.length ? 'Requisição aprovada com reserva parcial: ' + r.faltas.join('; ') : 'Requisição registrada.', r.faltas.length ? 'warn' : 'ok', 8000);
    location.hash = '#/requisicoes/' + r.id;
  });
  desenhar();
}

function requisicaoDetalhe(el, id) {
  const r = DB.get('requisicoes', id); if (!r) { el.innerHTML = '<div class="vazio">Requisição não encontrada.</div>'; return; }
  const its = S.itensReq(id); const movs = DB.all('movimentos').filter((m) => m.ref_tabela === 'requisicoes' && m.ref_id === id);
  const aberta = !r.encerrada && ['pendente', 'aprovada', 'em_separacao', 'parcial'].includes(r.status);
  const ap = PERM.tem('requisicao.aprovar'), en = PERM.tem('requisicao.entregar');
  const temReserva = its.some((i) => i.qtd_reservada > 0); const falta = its.some((i) => i.qtd_solicitada - i.qtd_entregue - i.qtd_reservada > 1e-9);
  const bts = [];
  if (r.status === 'pendente' && ap) bts.push('<button class="btn ok" data-a="aprovar">✔ Aprovar e reservar</button>', '<button class="btn perigo" data-a="reprovar">✖ Reprovar</button>');
  if (aberta && r.status !== 'pendente' && falta && ap) bts.push('<button class="btn sec" data-a="aprovar">↻ Complementar reserva</button>');
  if (['aprovada'].includes(r.status) && en) bts.push('<button class="btn sec" data-a="separar">📦 Iniciar separação</button>');
  if (aberta && r.status !== 'pendente' && temReserva && en) bts.push('<button class="btn grande" data-a="entregar">🚚 Registrar entrega física</button>');
  if (aberta && r.status !== 'pendente' && its.some((i) => i.qtd_entregue > 0) && en) bts.push('<button class="btn sec" data-a="encerrar">Encerrar atendimento parcial</button>');
  if (aberta && !its.some((i) => i.qtd_entregue > 0) && (ap || en || r.criado_por === DB.usuario.id)) bts.push('<button class="btn sec perigo-t" data-a="cancelar">Cancelar requisição</button>');
  el.innerHTML = `${voltar('#/requisicoes')}<div class="tit"><h1>Requisição ${esc(r.numero)}</h1>${UI.badge(STATUS_REQ[r.status] + (r.encerrada ? ' (encerrada)' : ''), UI.corReq[r.status])}${r.origem === 'digital' ? UI.badge('digital', 'info') : UI.badge('papel', 'neutro')}</div>
  <div class="cartao"><dl class="dl"><dt>Data</dt><dd>${U.d(r.data_solicitacao)}</dd><dt>Encarregado</dt><dd>${esc(r.encarregado)}</dd><dt>Cliente / OF</dt><dd>${esc(UI.nomeCliente(r.cliente_id))} / ${esc(UI.nomeOf(r.of_id))}</dd>
    <dt>Etapa</dt><dd>${esc(r.etapa)}</dd><dt>Finalidade</dt><dd>${esc(r.finalidade)}</dd><dt>Entrega / recebimento</dt><dd>${esc(r.resp_entrega || '—')} → ${esc(r.resp_recebimento || '—')}</dd>
    <dt>Aprovação</dt><dd>${r.aprovado_por_nome ? esc(r.aprovado_por_nome) + ' em ' + U.dt(r.aprovado_em) : '—'}</dd><dt>Observações</dt><dd>${esc(r.obs || '—')}${r.motivo ? '<br><b>Motivo:</b> ' + esc(r.motivo) : ''}</dd></dl>
    <div class="acoes">${bts.join('')}<button class="btn sec" onclick="print()">🖨 Imprimir</button></div>
    <p class="mut">A reserva ocorre na aprovação; a baixa definitiva só ocorre na confirmação da entrega física. Material entregue à fabricação não é considerado consumido.</p></div>
  <div class="cartao"><h3>Itens</h3>${UI.tabela([{ t: 'Material', h: (i) => linhaMat(i.material_id) }, { t: 'Solicitado', v: (i) => qtdTxt(i.qtd_solicitada, i.unidade), num: 1 }, { t: 'Reservado', v: (i) => qtdTxt(i.qtd_reservada, i.unidade), num: 1 },
    { t: 'Entregue', v: (i) => qtdTxt(i.qtd_entregue, i.unidade), num: 1 }, { t: 'Pendente', h: (i) => { const p = U.round(i.qtd_solicitada - i.qtd_entregue, 6); return p > 0 ? `<b class="txt-warn">${qtdTxt(p, i.unidade)}</b>` : UI.badge('atendido', 'ok'); }, num: 1 },
    { t: 'Disponível em estoque', v: (i) => qtdTxt(UI.disponivel(r.cliente_id, i.material_id, i.unidade), i.unidade), num: 1 }, { t: 'Reservado em', v: (i) => (i.reservas || []).map((x) => { const e = DB.get('estoque', x.estoque_id); return `${UI.nomeLocal(e?.local_id)}${e?.corrida ? ' (' + e.corrida + ')' : ''}: ${U.num(x.qtd, 3)}`; }).join('; ') || '—' }], its)}</div>
  <div class="cartao"><h3>Histórico</h3><ul class="hist">${(r.historico || []).map((h) => `<li><b>${U.dt(h.em)}</b> — ${esc(h.txt)} <span class="mut">(${esc(h.por)})</span></li>`).join('')}</ul></div>
  <div class="cartao"><h3>Documentos</h3>${UI.anexosHtml('requisicoes', id)}</div>
  <div class="cartao"><h3>Movimentações</h3>${tabelaMovs(movs, { estornar: false })}</div>`;
  UI.hidratarAnexos(el);
  const tok = App.token();
  U.$$('[data-a]', el).forEach((b) => (b.onclick = async () => {
    const a = b.dataset.a;
    if (a === 'aprovar') return UI.acao(b, async () => { const f = await S.aprovarRequisicao(r, tok); UI.toast(f.length ? 'Reserva parcial — ' + f.join('; ') : 'Aprovada. Material reservado.', f.length ? 'warn' : 'ok', 8000); App.rota(); });
    if (a === 'reprovar') { const mot = await UI.confirmar('Reprovar a requisição?', { perigo: true, ok: 'Reprovar', pedirTexto: 'Motivo' }); if (mot) UI.acao(b, async () => { await S.mudarStatusReq(r, 'reprovada', 'Reprovada: ' + mot, { motivo: mot }); App.rota(); }); return; }
    if (a === 'separar') return UI.acao(b, async () => { await S.mudarStatusReq(r, 'em_separacao', 'Em separação'); App.rota(); });
    if (a === 'cancelar') { const mot = await UI.confirmar('Cancelar a requisição? As reservas serão liberadas.', { perigo: true, ok: 'Cancelar requisição', pedirTexto: 'Motivo' }); if (mot) UI.acao(b, async () => { await S.cancelarRequisicao(r, mot, tok); App.rota(); }); return; }
    if (a === 'encerrar') { const mot = await UI.confirmar('Encerrar o atendimento? O saldo não entregue deixa de ser atendido e as reservas restantes são liberadas.', { ok: 'Encerrar', pedirTexto: 'Motivo' }); if (mot) UI.acao(b, async () => { await S.encerrarRequisicao(r, mot, tok); App.rota(); }); return; }
    if (a === 'entregar') modalEntrega(r, its, tok);
  }));
}
function modalEntrega(r, its, tok) {
  const m = UI.modal('Registrar entrega física', `<form><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Material</th><th class="n">Reservado</th><th class="n">Entregar agora</th></tr></thead><tbody>
    ${its.filter((i) => i.qtd_reservada > 0).map((i) => `<tr><td>${linhaMat(i.material_id)}</td><td class="n">${qtdTxt(i.qtd_reservada, i.unidade)}</td><td class="n"><input class="qtd-in" data-it="${i.id}" inputmode="decimal" value="${U.round(i.qtd_reservada, 3)}"></td></tr>`).join('')}</tbody></table></div>
    <div class="grid2">${UI.fld('Responsável pela entrega', `<input name="resp_entrega" value="${esc(r.resp_entrega || DB.usuario.nome)}" required>`)}${UI.fld('Responsável pelo recebimento', `<input name="resp_recebimento" value="${esc(r.resp_recebimento || '')}" required>`)}
    ${UI.arquivoCampo('Comprovante de entrega', 'Foto da requisição assinada / comprovante', { camera: true })}</div>
    <p class="mut">Entrega parcial é permitida: a quantidade restante permanece reservada.</p><div class="acoes"><button class="btn grande">✔ Confirmar entrega</button></div></form>`, { largo: true });
  const f = U.$('form', m); UI.ligarArquivos(f);
  f.onsubmit = (e) => { e.preventDefault(); const h = UI.dados(f);
    UI.acao(e.submitter, async () => { const ent = U.$$('[data-it]', f).map((inp) => ({ item: its.find((i) => i.id === inp.dataset.it), qtd: U.parseNum(inp.value) || 0 }));
      const arqs = await UI.enviarArquivos(f, 'requisicoes'); await S.entregar(r, ent, h, tok, arqs); m.fechar(); UI.toast('Entrega registrada. Saldo baixado.'); App.rota(); }); };
}
