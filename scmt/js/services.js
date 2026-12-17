// SCMT — regras de negócio. Cada operação monta um lote de ops e grava com DB.commit (atômico).
'use strict';
const TIPOS_MOV = {
  ENTRADA: 'Entrada (recebimento)', INVENTARIO: 'Saldo inicial (inventário)', RESERVA: 'Reserva', LIB_RESERVA: 'Liberação de reserva',
  SAIDA: 'Saída para fabricação', RETORNO: 'Retorno da fabricação', SOBRA: 'Entrada de sobra/retalho', DEV_CLIENTE: 'Devolução ao cliente',
  BAIXA: 'Baixa (danificado)', AJUSTE_MAIS: 'Ajuste de inventário (+)', AJUSTE_MENOS: 'Ajuste de inventário (−)', TRANSF_S: 'Transferência (saída do local)', TRANSF_E: 'Transferência (entrada no local)',
};
const tipoMovTexto = (t) => (t.startsWith('ESTORNO_') ? 'Estorno — ' + (TIPOS_MOV[t.slice(8)] || t.slice(8)) : TIPOS_MOV[t] || t);
const ETAPAS = ['Preparação', 'Corte', 'Dobra', 'Pré-montagem', 'Montagem', 'Soldagem', 'Usinagem', 'Acabamento', 'Outras atividades'];
const STATUS_REQ = { pendente: 'Pendente', aprovada: 'Aprovada', em_separacao: 'Em separação', parcial: 'Parcialmente atendida', entregue: 'Entregue', reprovada: 'Reprovada', cancelada: 'Cancelada' };
const STATUS_PROP = { aguardando_analise: 'Aguardando análise', aguardando_aprovacao_cliente: 'Aguardando aprovação do cliente', aguardando_reposicao: 'Aguardando reposição', aguardando_ressarcimento: 'Aguardando ressarcimento', regularizado: 'Regularizado', encerrado_sem_ressarcimento: 'Encerrado sem ressarcimento' };
const TIPOS_RET = { nao_utilizado: 'Material não utilizado', devolucao_fabricacao: 'Devolução da fabricação', sobra_chapa: 'Sobra de chapa', retalho_perfil: 'Retalho de perfil', reaproveitavel: 'Material reaproveitável', sucata: 'Sucata', danificado: 'Material danificado', devolucao_cliente: 'Devolução ao cliente' };
const STATUS_RET = { aguardando_conferencia: 'Aguardando conferência', conferido: 'Conferido / no saldo', registrado: 'Registrado (sem saldo)', baixado: 'Baixado do estoque', concluido: 'Concluído', recusado: 'Recusado na conferência' };
const TIPOS_DIVERG = ['Falta', 'Excesso', 'Avaria', 'Especificação divergente', 'Sem identificação', 'Documento divergente', 'Outra'];

const S = (() => {
  const u = () => DB.usuario;
  const mat = (id) => DB.get('materiais', id);
  const pesoUnit = (e) => (e?.peso_unit_aferido != null ? Number(e.peso_unit_aferido) : CAT.pesoPorUnidade(mat(e?.material_id), e?.unidade));
  const pesoDe = (materialId, un, qtd, pesoUnitAferido) => { const pu = pesoUnitAferido ?? CAT.pesoPorUnidade(mat(materialId), un); return pu == null ? null : U.round(pu * qtd, 3); };
  const disp = (e) => U.round((e.qtd_fisica || 0) - (e.qtd_reservada || 0), 6);

  function mov(tok, n, est, tipo, qtd, dF, dR, extra = {}) {
    return { op: 'insert', table: 'movimentos', row: {
      id: U.uuid(), tipo, estoque_id: est.id, cliente_id: est.cliente_id, of_id: est.of_id ?? null, material_id: est.material_id, local_id: est.local_id ?? null,
      unidade: est.unidade, qtd: U.round(qtd, 6), peso_kg: est._pu != null ? U.round(est._pu * qtd, 3) : (pesoUnit(est) != null ? U.round(pesoUnit(est) * qtd, 3) : null),
      d_fisico: U.round(dF, 6), d_reservado: U.round(dR, 6), usuario_id: u()?.id, usuario_nome: u()?.nome, idem_key: `${tok}:${n}`, ...extra } };
  }
  // Localiza (ou cria no lote) a posição de estoque cliente/OF/material/local/corrida/unidade
  function posicao(ops, k) {
    const key = { cliente_id: k.cliente_id, of_id: k.of_id || null, material_id: k.material_id, local_id: k.local_id || null, corrida: (k.corrida || '').trim() || null, unidade: k.unidade };
    const igual = (e) => Object.keys(key).every((c) => (e[c] ?? null) === key[c]);
    let e = DB.all('estoque').find(igual) || ops.filter((o) => o.op === 'insert' && o.table === 'estoque').map((o) => o.row).find(igual);
    if (!e) { e = { id: U.uuid(), ...key, qtd_fisica: 0, qtd_reservada: 0, origem: k.origem || null, peso_unit_aferido: k.peso_unit_aferido ?? null }; ops.push({ op: 'insert', table: 'estoque', row: e }); }
    return e;
  }
  const anexosOps = (arqs, ref_tabela, ref_id) => (arqs || []).map((a) => ({ op: 'insert', table: 'anexos', row: { ref_tabela, ref_id, categoria: a.categoria, path: a.path, nome: a.nome, tipo_mime: a.tipo, enviado_por_nome: u()?.nome } }));
  const histOp = (h, txt) => [...(h || []), { em: U.nowISO(), por: u()?.nome, txt }];

  // ------------------------------------------------ catálogo
  async function garantirMaterial(fam, attrs, extra = {}) {
    const catRows = [...CAT.CATALOGO_REF, ...DB.all('catalogo_dimensoes')];
    const erros = CAT.validar(fam, CAT.normalizar(fam, attrs)); if (erros.length) throw new ErroSCMT(erros.join('\n'));
    const m = CAT.montarMaterial(fam, attrs, catRows);
    const ja = DB.all('materiais').find((x) => x.chave === m.chave);
    if (ja) return { material: ja, existente: true };
    const especial = !!(CAT.FAMILIAS[fam].especial || extra.especial);
    const podeAutorizar = PERM.tem('catalogo.autorizar');
    const row = { id: U.uuid(), ...m, especial, status: especial && !podeAutorizar ? 'aguardando_autorizacao' : 'ativo', motivo_especial: extra.motivo || null,
      autorizado_por_nome: especial && podeAutorizar ? u().nome : null, autorizado_em: especial && podeAutorizar ? U.nowISO() : null,
      retalho_de: extra.retalho_de || null, criado_por_nome: u()?.nome };
    if (extra.unidade_padrao) row.unidade_padrao = extra.unidade_padrao;
    if (extra.pesoManual != null) { row.peso_peca = extra.pesoManual; row.origem_peso = 'informado'; }
    await DB.commit([{ op: 'insert', table: 'materiais', row }], { acao: 'Cadastro de material ' + row.codigo });
    return { material: DB.get('materiais', row.id), existente: false };
  }

  // ------------------------------------------------ recebimento
  function proximoNumero(prefixo, tabela, campo) {
    const ano = new Date().getFullYear(); const re = new RegExp(`^${prefixo}-${ano}-(\\d+)$`);
    const max = DB.all(tabela).reduce((mx, r) => { const m = re.exec(r[campo] || ''); return m ? Math.max(mx, Number(m[1])) : mx; }, 0);
    return `${prefixo}-${ano}-${String(max + 1).padStart(4, '0')}`;
  }
  async function registrarRecebimento(h, itens, arquivos, tok) {
    if (!h.cliente_id) throw new ErroSCMT('Selecione o cliente.');
    if (!itens.length) throw new ErroSCMT('Inclua ao menos um material.');
    const dup = DB.all('recebimentos').find((r) => r.cliente_id === h.cliente_id && h.romaneio_cliente && U.norm(r.romaneio_cliente) === U.norm(h.romaneio_cliente) && r.status !== 'cancelado');
    if (dup && !h.confirmarDuplicado) throw new ErroSCMT(`DUP:O romaneio ${h.romaneio_cliente} já foi registrado em ${dup.numero_abf}.`);
    const ops = []; const recId = U.uuid();
    const numero = (h.numero_abf || '').trim() || proximoNumero('RE', 'recebimentos', 'numero_abf');
    let temDiv = !!(h.divergencias || '').trim();
    itens.forEach((it, i) => {
      const m = mat(it.material_id); if (!m) throw new ErroSCMT(`Item ${i + 1}: material inválido.`);
      if (m.status !== 'ativo') throw new ErroSCMT(`Item ${i + 1}: material ${m.codigo} aguardando autorização.`);
      if (!(it.qtd > 0)) throw new ErroSCMT(`Item ${i + 1}: quantidade deve ser maior que zero.`);
      const puAfer = it.peso_aferido != null && it.qtd > 0 ? U.round(it.peso_aferido / it.qtd, 4) : null;
      const est = posicao(ops, { cliente_id: h.cliente_id, of_id: h.of_id, material_id: m.id, local_id: it.local_id, corrida: it.corrida, unidade: it.unidade, origem: 'recebimento' });
      const div = it.divergencia_tipo || (it.qtd_romaneio != null && Math.abs(it.qtd_romaneio - it.qtd) > 1e-9 ? (it.qtd < it.qtd_romaneio ? 'Falta' : 'Excesso') : null);
      if (div) temDiv = true;
      const movOp = mov(tok, i, { ...est, _pu: puAfer ?? CAT.pesoPorUnidade(m, it.unidade) }, 'ENTRADA', it.qtd, it.qtd, 0, { documento: numero + (h.romaneio_cliente ? ' / Rom. ' + h.romaneio_cliente : ''), ref_tabela: 'recebimentos', ref_id: recId });
      const pu = CAT.pesoPorUnidade(m, it.unidade);
      ops.push({ op: 'insert', table: 'recebimento_itens', row: { recebimento_id: recId, material_id: m.id, estoque_id: est.id, local_id: it.local_id || null, corrida: it.corrida || null,
        qtd_romaneio: it.qtd_romaneio ?? null, qtd: it.qtd, unidade: it.unidade, peso_unit_teorico: pu, peso_total_teorico: pu != null ? U.round(pu * it.qtd, 3) : null,
        peso_aferido: it.peso_aferido ?? null, divergencia_tipo: div, divergencia_obs: it.divergencia_obs || null, movimento_id: movOp.row.id } });
      ops.push(movOp);
    });
    ops.unshift({ op: 'insert', table: 'recebimentos', row: { id: recId, numero_abf: numero, cliente_id: h.cliente_id, of_id: h.of_id || null, data_hora: new Date(h.data_hora).toISOString(),
      romaneio_cliente: h.romaneio_cliente || null, responsavel_nome: h.responsavel_nome || u().nome, obs: h.obs || null, divergencias: h.divergencias || null, tem_divergencia: temDiv, status: 'registrado', idem_key: tok } });
    ops.push(...anexosOps(arquivos, 'recebimentos', recId));
    await DB.commit(ops, { acao: 'Recebimento ' + numero });
    return recId;
  }

  // ------------------------------------------------ requisições
  function candidatos(req, it) {
    return DB.all('estoque').filter((e) => e.cliente_id === req.cliente_id && e.material_id === it.material_id && e.unidade === it.unidade && disp(e) > 1e-9
      && (req.permitir_outra_of || !req.of_id || e.of_id === req.of_id || !e.of_id))
      .sort((a, b) => ((a.of_id === req.of_id ? 0 : 1) - (b.of_id === req.of_id ? 0 : 1)) || String(a.criado_em).localeCompare(String(b.criado_em)));
  }
  function opsReserva(req, itens, tok, n0 = 0) {
    const ops = []; let n = n0; const faltas = []; const usado = {};
    itens.forEach((it) => {
      let falta = U.round(it.qtd_solicitada - it.qtd_entregue - it.qtd_reservada, 6); if (falta <= 0) return;
      const reservas = [...(it.reservas || [])]; let reservou = 0;
      for (const e of candidatos(req, it)) {
        const d = U.round(disp(e) - (usado[e.id] || 0), 6); if (d <= 0) continue;
        const q = Math.min(d, falta); usado[e.id] = (usado[e.id] || 0) + q;
        ops.push(mov(tok, n++, e, 'RESERVA', q, 0, q, { documento: 'Req. ' + req.numero, ref_tabela: 'requisicoes', ref_id: req.id }));
        const r = reservas.find((x) => x.estoque_id === e.id); if (r) r.qtd = U.round(r.qtd + q, 6); else reservas.push({ estoque_id: e.id, qtd: q });
        falta = U.round(falta - q, 6); reservou += q; if (falta <= 0) break;
      }
      if (reservou > 0) ops.push({ op: 'update', table: 'requisicao_itens', id: it.id, versao: it.versao, patch: { reservas, qtd_reservada: U.round(it.qtd_reservada + reservou, 6) } });
      if (falta > 0) faltas.push(`${mat(it.material_id)?.codigo}: faltam ${U.num(falta, 3)} ${it.unidade}`);
    });
    return { ops, faltas, n };
  }
  async function criarRequisicao(h, itens, arquivos, tok, aprovarJa) {
    if (!h.cliente_id) throw new ErroSCMT('Selecione o cliente.');
    if (!itens.length) throw new ErroSCMT('Inclua ao menos um material.');
    if (!h.numero) throw new ErroSCMT('Informe o número da requisição física.');
    if (DB.all('requisicoes').some((r) => r.cliente_id === h.cliente_id && U.norm(r.numero) === U.norm(h.numero))) throw new ErroSCMT(`A requisição nº ${h.numero} já foi registrada para este cliente.`);
    const id = U.uuid(); const ops = [];
    const req = { id, numero: h.numero.trim(), origem: h.origem || 'papel', data_solicitacao: h.data_solicitacao, encarregado: h.encarregado, encarregado_id: h.encarregado_id || null,
      cliente_id: h.cliente_id, of_id: h.of_id || null, etapa: h.etapa, finalidade: h.finalidade, status: 'pendente', resp_entrega: h.resp_entrega || null, resp_recebimento: h.resp_recebimento || null,
      obs: h.obs || null, permitir_outra_of: !!h.permitir_outra_of, criado_por: u().id, criado_por_nome: u().nome, historico: histOp([], `Registrada (${h.origem === 'digital' ? 'digital' : 'papel'})`) };
    ops.push({ op: 'insert', table: 'requisicoes', row: req });
    const itRows = itens.map((it) => { if (!(it.qtd > 0)) throw new ErroSCMT('Quantidade inválida.'); return { id: U.uuid(), requisicao_id: id, material_id: it.material_id, unidade: it.unidade, qtd_solicitada: it.qtd, qtd_reservada: 0, qtd_entregue: 0, reservas: [], obs: it.obs || null, versao: 1 }; });
    itRows.forEach((row) => ops.push({ op: 'insert', table: 'requisicao_itens', row }));
    ops.push(...anexosOps(arquivos, 'requisicoes', id));
    let faltas = [];
    if (aprovarJa) {
      const r = opsReserva(req, itRows, tok);
      // atualização dos itens recém-incluídos: aplica direto no insert
      r.ops.filter((o) => o.op === 'update').forEach((o) => { const row = itRows.find((x) => x.id === o.id); Object.assign(row, o.patch); });
      ops.push(...r.ops.filter((o) => o.op !== 'update')); faltas = r.faltas;
      Object.assign(req, { status: 'aprovada', aprovado_por_nome: u().nome, aprovado_em: U.nowISO(), historico: histOp(req.historico, 'Aprovada e reservada no registro' + (faltas.length ? ' (reserva parcial)' : '')) });
    }
    await DB.commit(ops, { acao: 'Requisição ' + req.numero });
    return { id, faltas };
  }
  const itensReq = (id) => DB.all('requisicao_itens').filter((i) => i.requisicao_id === id);
  async function aprovarRequisicao(req, tok) {
    if (!['pendente', 'aprovada', 'em_separacao', 'parcial'].includes(req.status) || req.encerrada) throw new ErroSCMT('Status não permite reserva.');
    const r = opsReserva(req, itensReq(req.id), tok);
    const patch = req.status === 'pendente' ? { status: 'aprovada', aprovado_por_nome: u().nome, aprovado_em: U.nowISO(), historico: histOp(req.historico, 'Aprovada' + (r.faltas.length ? ' — reserva parcial' : ' — reserva total')) }
      : { historico: histOp(req.historico, 'Reserva complementada') };
    await DB.commit([{ op: 'update', table: 'requisicoes', id: req.id, versao: req.versao, patch }, ...r.ops], { acao: 'Aprovação/reserva da requisição ' + req.numero });
    return r.faltas;
  }
  async function mudarStatusReq(req, status, txt, extra = {}) {
    await DB.commit([{ op: 'update', table: 'requisicoes', id: req.id, versao: req.versao, patch: { status, ...extra, historico: histOp(req.historico, txt) } }], { acao: `Requisição ${req.numero}: ${txt}` });
  }
  function opsLiberar(req, tok, n0 = 0) {
    const ops = []; let n = n0;
    itensReq(req.id).forEach((it) => {
      (it.reservas || []).forEach((r) => { if (r.qtd > 1e-9) { const e = DB.get('estoque', r.estoque_id); ops.push(mov(tok, n++, e, 'LIB_RESERVA', r.qtd, 0, -r.qtd, { documento: 'Req. ' + req.numero, ref_tabela: 'requisicoes', ref_id: req.id })); } });
      if (it.qtd_reservada > 0) ops.push({ op: 'update', table: 'requisicao_itens', id: it.id, versao: it.versao, patch: { reservas: [], qtd_reservada: 0 } });
    });
    return ops;
  }
  async function cancelarRequisicao(req, motivo, tok) {
    if (itensReq(req.id).some((i) => i.qtd_entregue > 0)) throw new ErroSCMT('Há entregas registradas. Use "Encerrar atendimento" para liberar o saldo restante.');
    await DB.commit([...opsLiberar(req, tok), { op: 'update', table: 'requisicoes', id: req.id, versao: req.versao, patch: { status: 'cancelada', motivo, historico: histOp(req.historico, 'Cancelada: ' + motivo) } }], { acao: 'Cancelamento da requisição ' + req.numero });
  }
  async function encerrarRequisicao(req, motivo, tok) {
    await DB.commit([...opsLiberar(req, tok), { op: 'update', table: 'requisicoes', id: req.id, versao: req.versao, patch: { status: 'parcial', encerrada: true, motivo, historico: histOp(req.historico, 'Atendimento encerrado parcialmente: ' + motivo) } }], { acao: 'Encerramento da requisição ' + req.numero });
  }
  // entregas: [{item, qtd}] — baixa definitiva somente aqui, consumindo as reservas
  async function entregar(req, entregas, h, tok, arquivos) {
    const ops = []; let n = 0; const its = itensReq(req.id);
    entregas.filter((x) => x.qtd > 0).forEach(({ item, qtd }) => {
      if (qtd > item.qtd_reservada + 1e-9) throw new ErroSCMT(`${mat(item.material_id)?.codigo}: entrega maior que a reserva (${U.num(item.qtd_reservada, 3)}).`);
      let falta = qtd; const reservas = (item.reservas || []).map((r) => ({ ...r }));
      for (const r of reservas) { if (falta <= 0) break; const q = Math.min(r.qtd, falta); if (q <= 0) continue;
        ops.push(mov(tok, n++, DB.get('estoque', r.estoque_id), 'SAIDA', q, -q, -q, { documento: 'Req. ' + req.numero + (req.etapa ? ' — ' + req.etapa : ''), ref_tabela: 'requisicoes', ref_id: req.id, obs: `Entregue por ${h.resp_entrega || '-'} a ${h.resp_recebimento || '-'}` }));
        r.qtd = U.round(r.qtd - q, 6); falta = U.round(falta - q, 6); }
      const it = its.find((x) => x.id === item.id); it._ent = U.round(item.qtd_entregue + qtd, 6);
      ops.push({ op: 'update', table: 'requisicao_itens', id: item.id, versao: item.versao, patch: { reservas: reservas.filter((r) => r.qtd > 1e-9), qtd_reservada: U.round(item.qtd_reservada - qtd, 6), qtd_entregue: it._ent } });
    });
    if (!ops.length) throw new ErroSCMT('Informe a quantidade entregue.');
    if (!h.resp_entrega || !h.resp_recebimento) throw new ErroSCMT('Informe o responsável pela entrega e pelo recebimento.');
    const completo = its.every((i) => (i._ent ?? i.qtd_entregue) >= i.qtd_solicitada - 1e-9);
    ops.push({ op: 'update', table: 'requisicoes', id: req.id, versao: req.versao, patch: { status: completo ? 'entregue' : 'parcial', resp_entrega: h.resp_entrega, resp_recebimento: h.resp_recebimento, historico: histOp(req.historico, (completo ? 'Entrega concluída' : 'Entrega parcial') + ` (${h.resp_entrega} → ${h.resp_recebimento})`) } });
    ops.push(...anexosOps(arquivos, 'requisicoes', req.id));
    await DB.commit(ops, { acao: 'Entrega da requisição ' + req.numero });
  }

  // ------------------------------------------------ materiais próprios ABF
  async function registrarProprio(d, arquivos) {
    if (!d.cliente_id || !(d.qtd > 0) || !d.motivo) throw new ErroSCMT('Preencha cliente, quantidade e motivo.');
    const id = U.uuid(); const custo_total = d.custo_unit != null ? U.round(d.custo_unit * d.qtd, 2) : null;
    await DB.commit([{ op: 'insert', table: 'materiais_proprios', row: { id, ...d, custo_total, status: 'aguardando_analise', criado_por_nome: u().nome, historico: histOp([], 'Registrado — baixa do estoque próprio feita no ERP' + (d.ref_erp ? ' (' + d.ref_erp + ')' : '')) } },
      ...anexosOps(arquivos, 'materiais_proprios', id)], { acao: 'Material próprio ABF aplicado' });
  }
  async function statusProprio(p, status, txt, extra = {}) {
    await DB.commit([{ op: 'update', table: 'materiais_proprios', id: p.id, versao: p.versao, patch: { status, ...extra, historico: histOp(p.historico, `${STATUS_PROP[status]}${txt ? ': ' + txt : ''}`) } }], { acao: 'Situação de material próprio' });
  }

  // ------------------------------------------------ devoluções, sobras e retalhos
  // Quantidade/peso líquidos entregues à fabricação (saídas − estornos − retornos − sobras já reentradas − sucatas registradas)
  function liquidoFabricacao(cliente_id, material_id, of_id) {
    const movs = DB.all('movimentos').filter((m) => m.cliente_id === cliente_id && (!of_id || m.of_id === of_id));
    const dm = movs.filter((m) => m.material_id === material_id); let q = 0, p = 0;
    dm.forEach((m) => { const s = m.tipo === 'SAIDA' ? 1 : m.tipo === 'ESTORNO_SAIDA' || m.tipo === 'RETORNO' ? -1 : m.tipo === 'ESTORNO_RETORNO' ? 1 : 0; q += s * m.qtd; p += s * (m.peso_kg || 0); });
    // pesos de sobras/sucatas originadas desse material
    const rets = DB.all('retornos').filter((r) => r.cliente_id === cliente_id && r.material_origem_id === material_id && (!of_id || r.of_id === of_id) && !['recusado'].includes(r.status) && ['sobra_chapa', 'retalho_perfil', 'reaproveitavel', 'sucata', 'danificado'].includes(r.tipo) && r.estoque_origem_id == null);
    const pr = U.sum(rets, (r) => r.peso_kg);
    return { qtd: U.round(q, 6), peso: U.round(p, 3), pesoRetornado: U.round(pr, 3), pesoLivre: U.round(p - pr, 3) };
  }
  async function registrarRetorno(d, arquivos, tok) {
    if (!d.cliente_id || !(d.qtd > 0)) throw new ErroSCMT('Informe cliente e quantidade.');
    const ops = []; const id = U.uuid(); let status = 'aguardando_conferencia';
    const base = { id, tipo: d.tipo, cliente_id: d.cliente_id, of_id: d.of_id || null, material_origem_id: d.material_origem_id || null, material_id: d.material_id || d.material_origem_id || null,
      estoque_origem_id: d.estoque_origem_id || null, dimensoes_rem: d.dimensoes_rem || null, qtd: d.qtd, unidade: d.unidade, peso_kg: d.peso_kg ?? null, condicao: d.condicao || null,
      local_id: d.local_id || null, responsavel_nome: d.responsavel_nome || u().nome, obs: d.obs || null, idem_key: tok, requisicao_id: d.requisicao_id || null };
    if (['nao_utilizado', 'devolucao_fabricacao'].includes(d.tipo)) {
      const liq = liquidoFabricacao(d.cliente_id, d.material_origem_id, d.of_id);
      const pend = U.sum(DB.all('retornos').filter((r) => r.status === 'aguardando_conferencia' && r.cliente_id === d.cliente_id && r.material_origem_id === d.material_origem_id && ['nao_utilizado', 'devolucao_fabricacao'].includes(r.tipo)), (r) => r.qtd);
      if (d.qtd > liq.qtd - pend + 1e-9) throw new ErroSCMT(`Quantidade maior que o saldo entregue à fabricação (${U.num(liq.qtd - pend, 3)}). Evita duplicidade de quantidade.`);
    } else if (['sobra_chapa', 'retalho_perfil', 'reaproveitavel', 'sucata'].includes(d.tipo) || (d.tipo === 'danificado' && !d.estoque_origem_id)) {
      if (d.material_origem_id) {
        const liq = liquidoFabricacao(d.cliente_id, d.material_origem_id, d.of_id);
        if (d.peso_kg != null && liq.peso > 0 && d.peso_kg > liq.pesoLivre + 1e-6) throw new ErroSCMT(`Peso informado (${U.kg(d.peso_kg)}) maior que o peso entregue à fabricação ainda não retornado (${U.kg(liq.pesoLivre)}). Evita duplicidade de peso.`);
      }
      if (['sucata', 'danificado'].includes(d.tipo)) status = 'registrado';
    } else if (d.tipo === 'danificado' || d.tipo === 'devolucao_cliente') {
      const e = DB.get('estoque', d.estoque_origem_id); if (!e) throw new ErroSCMT('Selecione o lote/posição de estoque.');
      if (d.qtd > disp(e) + 1e-9) throw new ErroSCMT(`Saldo disponível insuficiente (${U.num(disp(e), 3)} ${e.unidade}).`);
      Object.assign(base, { material_id: e.material_id, material_origem_id: e.material_id, unidade: e.unidade, estoque_id: e.id, local_id: e.local_id, peso_kg: d.peso_kg ?? pesoDe(e.material_id, e.unidade, d.qtd, e.peso_unit_aferido) });
      const mv = mov(tok, 0, e, d.tipo === 'danificado' ? 'BAIXA' : 'DEV_CLIENTE', d.qtd, -d.qtd, 0, { documento: d.documento || TIPOS_RET[d.tipo], ref_tabela: 'retornos', ref_id: id, obs: d.obs || null });
      ops.push(mv); base.movimento_id = mv.row.id; status = d.tipo === 'danificado' ? 'baixado' : 'concluido';
    }
    ops.unshift({ op: 'insert', table: 'retornos', row: { ...base, status } });
    ops.push(...anexosOps(arquivos, 'retornos', id));
    await DB.commit(ops, { acao: TIPOS_RET[d.tipo] });
  }
  // Conferência: material reaproveitável volta ao saldo disponível
  async function conferirRetorno(r, aprovado, obs, tok) {
    if (r.status !== 'aguardando_conferencia') throw new ErroSCMT('Registro já conferido.');
    const ops = [];
    if (aprovado) {
      if (!r.local_id) throw new ErroSCMT('Defina a localização física antes de conferir.');
      const tipo = ['nao_utilizado', 'devolucao_fabricacao'].includes(r.tipo) ? 'RETORNO' : 'SOBRA';
      const pu = r.peso_kg != null && r.qtd > 0 && tipo === 'SOBRA' ? U.round(r.peso_kg / r.qtd, 4) : null;
      const e = posicao(ops, { cliente_id: r.cliente_id, of_id: r.of_id, material_id: r.material_id, local_id: r.local_id, corrida: null, unidade: r.unidade, origem: tipo === 'SOBRA' ? 'sobra' : 'retorno', peso_unit_aferido: pu });
      const mv = mov(tok, 0, { ...e, _pu: pu ?? undefined }, tipo, r.qtd, r.qtd, 0, { documento: TIPOS_RET[r.tipo], ref_tabela: 'retornos', ref_id: r.id, obs });
      if (pu == null) delete mv.row._pu;
      ops.push(mv);
      ops.push({ op: 'update', table: 'retornos', id: r.id, versao: r.versao, patch: { status: 'conferido', estoque_id: e.id, movimento_id: mv.row.id, conferido_por_nome: u().nome, conferido_em: U.nowISO(), obs: [r.obs, obs].filter(Boolean).join(' | ') } });
    } else ops.push({ op: 'update', table: 'retornos', id: r.id, versao: r.versao, patch: { status: 'recusado', conferido_por_nome: u().nome, conferido_em: U.nowISO(), obs: [r.obs, 'Recusado: ' + obs].filter(Boolean).join(' | ') } });
    await DB.commit(ops, { acao: 'Conferência de ' + TIPOS_RET[r.tipo] });
  }

  // ------------------------------------------------ estoque: transferência, estorno
  async function transferir(e, localDestino, qtd, tok) {
    if (!(qtd > 0) || qtd > disp(e) + 1e-9) throw new ErroSCMT(`Quantidade inválida (disponível ${U.num(disp(e), 3)}).`);
    if (localDestino === e.local_id) throw new ErroSCMT('Local de destino igual ao de origem.');
    const ops = []; const dest = posicao(ops, { ...e, local_id: localDestino, peso_unit_aferido: e.peso_unit_aferido });
    const l = (id) => DB.get('locais', id)?.codigo || 'sem local';
    ops.push(mov(tok, 0, e, 'TRANSF_S', qtd, -qtd, 0, { documento: `${l(e.local_id)} → ${l(localDestino)}` }), mov(tok, 1, dest, 'TRANSF_E', qtd, qtd, 0, { documento: `${l(e.local_id)} → ${l(localDestino)}` }));
    await DB.commit(ops, { acao: 'Transferência de local' });
  }
  async function estornar(m, motivo, tok) {
    if (m.estornado_por) throw new ErroSCMT('Movimentação já estornada.');
    if (m.tipo.startsWith('ESTORNO_')) throw new ErroSCMT('Não é possível estornar um estorno.');
    if (['RESERVA', 'LIB_RESERVA', 'SAIDA', 'TRANSF_S', 'TRANSF_E'].includes(m.tipo) && m.ref_tabela === 'requisicoes') throw new ErroSCMT('Movimentações de requisição são corrigidas pela própria requisição (cancelar/encerrar) ou por devolução da fabricação.');
    const e = DB.get('estoque', m.estoque_id);
    const est = mov(tok, 0, { ...e, _pu: m.qtd ? (m.peso_kg || 0) / m.qtd : null }, 'ESTORNO_' + m.tipo, m.qtd, -m.d_fisico, -m.d_reservado, { documento: m.documento, ref_tabela: m.ref_tabela, ref_id: m.ref_id, estorno_de: m.id, obs: 'Estorno: ' + motivo });
    await DB.commit([est, { op: 'update', table: 'movimentos', id: m.id, patch: { estornado_por: est.row.id } }], { acao: 'Estorno de movimentação: ' + motivo });
  }

  // ------------------------------------------------ inventário
  function saldoSistema(cliente_id, material_id, local_id, unidade) {
    return U.round(U.sum(DB.all('estoque').filter((e) => e.cliente_id === cliente_id && e.material_id === material_id && (e.local_id || null) === (local_id || null) && e.unidade === unidade), (e) => e.qtd_fisica), 6);
  }
  async function registrarContagem(inv, d, arquivos) {
    if (!(d.qtd_contada >= 0)) throw new ErroSCMT('Informe a quantidade contada.');
    const id = U.uuid(); const ops = [];
    const rastreavel = d.cliente_id && d.material_id && d.origem_conhecida;
    const row = { id, inventario_id: inv.id, cliente_id: d.cliente_id || null, of_id: d.of_id || null, material_id: d.material_id || null, material_texto: d.material_texto || null,
      classificacao: d.classificacao || null, local_id: d.local_id || null, qtd_contada: d.qtd_contada, unidade: d.unidade, corrida: d.corrida || null, romaneio_ref: d.romaneio_ref || null,
      sem_romaneio: !!d.sem_romaneio, origem_conhecida: !!d.origem_conhecida, obs: d.obs || null, contado_por_nome: u().nome,
      peso_kg: d.peso_kg ?? (d.material_id ? pesoDe(d.material_id, d.unidade, d.qtd_contada) : null) };
    if (rastreavel) {
      row.qtd_sistema = saldoSistema(d.cliente_id, d.material_id, d.local_id, d.unidade); row.divergencia = U.round(d.qtd_contada - row.qtd_sistema, 6); row.status = 'contado';
    } else {
      const pid = U.uuid(); row.status = 'pendencia'; row.pendencia_id = pid;
      const falta = [!d.cliente_id && 'proprietário (cliente)', !d.material_id && 'classificação/especificação do material', !d.origem_conhecida && 'origem/documento'].filter(Boolean).join(', ');
      ops.push({ op: 'insert', table: 'pendencias', row: { id: pid, tipo: 'rastreabilidade', descricao: `Inventário ${inv.codigo}: sem comprovação de ${falta}. ${d.material_texto || ''}`.trim(), ref_tabela: 'inventario_itens', ref_id: id, status: 'aberta', criado_por_nome: u().nome } });
    }
    ops.unshift({ op: 'insert', table: 'inventario_itens', row });
    ops.push(...anexosOps(arquivos, 'inventario_itens', id));
    await DB.commit(ops, { acao: 'Contagem de inventário ' + inv.codigo });
  }
  // Efetiva contagem: saldo inicial (sem estoque prévio) ou ajuste de divergência (permissão inventario.ajustar)
  async function efetivarContagem(inv, it, tok) {
    if (it.status !== 'contado') throw new ErroSCMT('Item não está pronto para efetivação.');
    const ops = []; const sist = saldoSistema(it.cliente_id, it.material_id, it.local_id, it.unidade); const dif = U.round(it.qtd_contada - sist, 6);
    const doc = `Inventário ${inv.codigo}`; let mvId = null;
    if (sist === 0 && it.qtd_contada > 0) {
      const e = posicao(ops, { cliente_id: it.cliente_id, of_id: it.of_id, material_id: it.material_id, local_id: it.local_id, corrida: it.corrida, unidade: it.unidade, origem: 'inventario' });
      const m = mov(tok, 0, e, 'INVENTARIO', it.qtd_contada, it.qtd_contada, 0, { documento: doc + (it.romaneio_ref ? ' / Rom. ' + it.romaneio_ref : ''), ref_tabela: 'inventario_itens', ref_id: it.id }); ops.push(m); mvId = m.row.id;
    } else if (Math.abs(dif) > 1e-9) {
      if (!PERM.tem('inventario.ajustar')) throw new ErroSCMT('Divergência com o saldo do sistema: o ajuste exige autorização (perfil com "ajustes autorizados").');
      const e = dif > 0 ? posicao(ops, { cliente_id: it.cliente_id, of_id: it.of_id, material_id: it.material_id, local_id: it.local_id, corrida: it.corrida, unidade: it.unidade, origem: 'inventario' })
        : DB.all('estoque').filter((x) => x.cliente_id === it.cliente_id && x.material_id === it.material_id && (x.local_id || null) === (it.local_id || null) && x.unidade === it.unidade).sort((a, b) => disp(b) - disp(a))[0];
      if (dif < 0 && disp(e) < -dif - 1e-9) throw new ErroSCMT('Parte do saldo está reservada; libere as reservas antes do ajuste.');
      const m = mov(tok, 0, e, dif > 0 ? 'AJUSTE_MAIS' : 'AJUSTE_MENOS', Math.abs(dif), dif, 0, { documento: doc, ref_tabela: 'inventario_itens', ref_id: it.id, obs: `Sistema ${sist} → contado ${it.qtd_contada}` }); ops.push(m); mvId = m.row.id;
    }
    ops.push({ op: 'update', table: 'inventario_itens', id: it.id, versao: it.versao, patch: { status: mvId ? (sist === 0 ? 'efetivado' : 'ajustado') : 'conferido', qtd_sistema: sist, divergencia: dif, movimento_id: mvId } });
    await DB.commit(ops, { acao: 'Efetivação de contagem ' + doc });
  }
  async function resolverPendencia(p, it, d) {
    const ops = [{ op: 'update', table: 'pendencias', id: p.id, versao: p.versao, patch: { status: 'resolvida', resolucao: d.resolucao, resolvido_por_nome: u().nome, resolvido_em: U.nowISO() } }];
    if (it) {
      if (!d.cliente_id || !d.material_id) throw new ErroSCMT('Para liberar o item informe cliente e material comprovados.');
      ops.push({ op: 'update', table: 'inventario_itens', id: it.id, versao: it.versao, patch: { cliente_id: d.cliente_id, of_id: d.of_id || null, material_id: d.material_id, origem_conhecida: true, romaneio_ref: d.romaneio_ref || it.romaneio_ref, status: 'contado', qtd_sistema: saldoSistema(d.cliente_id, d.material_id, it.local_id, it.unidade), obs: [it.obs, 'Rastreabilidade: ' + d.resolucao].filter(Boolean).join(' | ') } });
    }
    await DB.commit(ops, { acao: 'Resolução de pendência' });
  }

  // ------------------------------------------------ agregações
  const SINAL = { ENTRADA: 'recebido', INVENTARIO: 'recebido', SAIDA: 'fabricacao', RETORNO: 'retornado', SOBRA: 'sobras', DEV_CLIENTE: 'devolvido', BAIXA: 'danificado', AJUSTE_MAIS: 'ajuste', AJUSTE_MENOS: 'ajuste' };
  function agregar(movs) {
    const a = { recebido: 0, fabricacao: 0, retornado: 0, sobras: 0, devolvido: 0, danificado: 0, ajuste: 0, p_recebido: 0, p_fabricacao: 0, p_retornado: 0, p_sobras: 0, p_devolvido: 0, p_danificado: 0, p_ajuste: 0 };
    movs.forEach((m) => {
      const est = m.tipo.startsWith('ESTORNO_'); const t = est ? m.tipo.slice(8) : m.tipo; const k = SINAL[t]; if (!k) return;
      let s = est ? -1 : 1; if (t === 'AJUSTE_MENOS') s = -s;
      a[k] += s * m.qtd; a['p_' + k] += s * (m.peso_kg || 0);
    });
    return a;
  }
  const pesoEstoque = (e, campo = 'qtd_fisica') => { const pu = pesoUnit(e); return pu == null ? null : U.round(pu * (e[campo] || 0), 3); };
  return { mov, posicao, disp, pesoUnit, pesoDe, pesoEstoque, garantirMaterial, proximoNumero, registrarRecebimento, criarRequisicao, aprovarRequisicao, mudarStatusReq, cancelarRequisicao, encerrarRequisicao, entregar, itensReq, candidatos,
    registrarProprio, statusProprio, registrarRetorno, conferirRetorno, liquidoFabricacao, transferir, estornar, registrarContagem, efetivarContagem, resolverPendencia, saldoSistema, agregar };
})();
