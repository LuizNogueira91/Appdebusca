// SCMT — Materiais próprios ABF aplicados, Devoluções/sobras/retalhos e Inventário
'use strict';

// ====================================================================== MATERIAIS PRÓPRIOS ABF
PAGES.proprios = (el, p, q) => {
  if (p[0] === 'novo') return proprioNovo(el, q);
  const cli = q.cliente ?? App.clienteAtivo(); const st = q.status || '';
  const rows = DB.all('materiais_proprios').filter((x) => (!cli || x.cliente_id === cli) && (!st || x.status === st) && (!q.of || x.of_id === q.of)).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  const cols = [{ t: 'Data', v: (x) => U.d(x.criado_em) }, { t: 'Cliente / OF', v: (x) => `${UI.nomeCliente(x.cliente_id)} / ${UI.nomeOf(x.of_id)}` }, { t: 'Material', v: (x) => (x.material_id ? matDe(x.material_id)?.codigo + ' ' + matDe(x.material_id)?.descricao : x.material_descricao) },
    { t: 'Qtd', v: (x) => qtdTxt(x.qtd, x.unidade), num: 1 }, { t: 'Peso', v: (x) => U.kg(x.peso_kg), num: 1 }, { t: 'Custo total', v: (x) => U.brl(x.custo_total), x: (x) => x.custo_total, num: 1 }, { t: 'Motivo', v: (x) => x.motivo },
    { t: 'Requisição', v: (x) => x.requisicao_numero || '—' }, { t: 'Ref. ERP', v: (x) => x.ref_erp || '—' }, { t: 'Previsão reposição', v: (x) => U.d(x.previsao_reposicao) }, { t: 'Situação', h: (x) => UI.badge(STATUS_PROP[x.status], UI.corProp[x.status]), v: (x) => STATUS_PROP[x.status] }];
  const porSt = U.groupBy(DB.all('materiais_proprios').filter((x) => !cli || x.cliente_id === cli), (x) => x.status);
  el.innerHTML = `<div class="tit"><h1>Materiais próprios da ABF aplicados</h1>${PERM.tem('proprios.registrar') ? '<a class="btn grande" href="#/proprios/novo">＋ Registrar aplicação</a>' : ''}</div>
   <p class="aviso info">A baixa do estoque próprio continua sendo feita no <b>ERP da ABF</b>. Aqui o registro serve à rastreabilidade e ao acompanhamento comercial (reposição/ressarcimento), sem duplicar a baixa.</p>
   <div class="kpis mini">${Object.entries(STATUS_PROP).map(([k, t]) => `<a class="kpi ${UI.corProp[k]}" href="#/proprios?status=${k}&cliente=${cli}"><span>${t}</span><b>${(porSt[k] || []).length}</b><small>${U.brl(U.sum(porSt[k] || [], (x) => x.custo_total))}</small></a>`).join('')}</div>
   <form class="filtros" id="f">${UI.clienteOfHtml(cli, q.of, { todos: true, nomeC: 'cliente', nomeO: 'of' })}${UI.fld('Situação', `<select name="status">${UI.opts(Object.entries(STATUS_PROP), ([k]) => k, ([, v]) => v, st, 'Todas')}</select>`)}<div class="acoes"><button class="btn">Filtrar</button>${UI.botoesExport()}</div></form>
   ${UI.tabela(cols, rows, { onRow: 1 })}`;
  UI.ligarClienteOf(U.$('#f', el), { todos: true });
  U.$('#f', el).onsubmit = (e) => { e.preventDefault(); location.hash = '#/proprios?' + new URLSearchParams(UI.dados(e.target)); };
  UI.ligarTabela(el, rows, (x) => proprioDetalhe(x));
  UI.ligarExport(el, () => ({ titulo: 'Materiais próprios ABF aplicados', cols, rows, sub: `Cliente: ${UI.nomeCliente(cli)} — total ${U.brl(U.sum(rows, (x) => x.custo_total))}` }));
};
function proprioNovo(el, q) {
  let material = q.material ? matDe(q.material) : null;
  el.innerHTML = `${voltar('#/proprios')}<div class="tit"><h1>Registrar material próprio da ABF aplicado</h1></div>
  <form id="f" class="cartao"><div class="grid3">${UI.clienteOfHtml(q.cliente)}
    <div class="fld span2"><span>Material</span><div class="row-in"><div id="mat" class="mat-sel">${material ? linhaMat(material.id) : '<span class="mut">Selecione no catálogo ou descreva abaixo</span>'}</div><button type="button" class="btn sec" id="pick">Selecionar</button></div></div>
    ${UI.fld('Descrição (se não houver no catálogo)', '<input name="material_descricao">')}
    ${UI.fld('Quantidade', '<input name="qtd" data-num inputmode="decimal" required>')}${UI.fld('Unidade', `<select name="unidade">${UI.opts(Object.keys(CAT.UNIDADES), (x) => x, (x) => x, material?.unidade_padrao || 'PC')}</select>`)}
    ${UI.fld('Peso (kg)', '<input name="peso_kg" data-num inputmode="decimal" placeholder="teórico automático">')}
    ${UI.fld('Custo unitário (R$)', '<input name="custo_unit" data-num inputmode="decimal">')}${UI.fld('Custo total', '<input id="ct" readonly>')}
    ${UI.fld('Motivo da utilização', '<select name="motivo" required>' + UI.opts(['Material não fornecido pelo cliente', 'Fornecimento parcial do cliente', 'Atraso na entrega do cliente', 'Material do cliente danificado/fora de especificação', 'Necessidade adicional de projeto', 'Outro'], (x) => x, (x) => x, '', 'Selecione…') + '</select>')}
    ${UI.fld('Nº da requisição', `<input name="requisicao_numero" value="${U.esc(q.req || '')}">`)}${UI.fld('Referência da movimentação no ERP', '<input name="ref_erp" required placeholder="Nº do documento de baixa no ERP">')}
    ${UI.fld('Responsável pela autorização', '<input name="autorizado_por" required>')}${UI.fld('Previsão de reposição', '<input type="date" name="previsao_reposicao">')}
    ${UI.fld('Situação de ressarcimento / negociação', '<textarea name="situacao_comercial" rows="2"></textarea>', 'span2')}</div>
    <div class="grid2">${UI.arquivoCampo('Evidência', 'Evidências documentais e fotográficas', { camera: true })}</div>
    <div class="acoes"><a class="btn sec" href="#/proprios">Cancelar</a><button class="btn grande">✔ Registrar</button></div></form>`;
  const f = U.$('#f', el); UI.ligarClienteOf(f); UI.ligarArquivos(f);
  const recalc = () => { const d = UI.dados(f); U.$('#ct', el).value = d.custo_unit != null && d.qtd ? U.brl(d.custo_unit * d.qtd) : '';
    if (material && d.qtd && !f.elements.peso_kg.dataset.man) { const p = S.pesoDe(material.id, d.unidade, d.qtd); f.elements.peso_kg.value = p != null ? String(p).replace('.', ',') : ''; } };
  f.addEventListener('input', (e) => { if (e.target.name === 'peso_kg') e.target.dataset.man = 1; recalc(); }); f.addEventListener('change', recalc);
  U.$('#pick', el).onclick = async () => { const m = await UI.escolherMaterial(); if (m) { material = m; U.$('#mat', el).innerHTML = linhaMat(m.id); f.elements.unidade.value = m.unidade_padrao; recalc(); } };
  f.onsubmit = (e) => { e.preventDefault(); const d = UI.dados(f);
    UI.acao(e.submitter, async () => { if (!material && !d.material_descricao) throw new ErroSCMT('Selecione o material ou informe a descrição.');
      const arqs = await UI.enviarArquivos(f, 'proprios'); await S.registrarProprio({ ...d, material_id: material?.id || null, of_id: d.of_id || null, previsao_reposicao: d.previsao_reposicao || null }, arqs);
      UI.toast('Aplicação de material próprio registrada.'); location.hash = '#/proprios'; }); };
}
function proprioDetalhe(x) {
  const m = UI.modal('Material próprio aplicado', `<dl class="dl"><dt>Cliente / OF</dt><dd>${U.esc(UI.nomeCliente(x.cliente_id))} / ${U.esc(UI.nomeOf(x.of_id))}</dd><dt>Material</dt><dd>${x.material_id ? linhaMat(x.material_id) : U.esc(x.material_descricao)}</dd>
    <dt>Quantidade / peso</dt><dd>${qtdTxt(x.qtd, x.unidade)} · ${U.kg(x.peso_kg)}</dd><dt>Custo</dt><dd>${U.brl(x.custo_unit)} × ${U.num(x.qtd, 3)} = <b>${U.brl(x.custo_total)}</b></dd><dt>Motivo</dt><dd>${U.esc(x.motivo)}</dd>
    <dt>Requisição / ERP</dt><dd>${U.esc(x.requisicao_numero || '—')} / ${U.esc(x.ref_erp || '—')}</dd><dt>Autorizado por</dt><dd>${U.esc(x.autorizado_por || '—')}</dd><dt>Previsão de reposição</dt><dd>${U.d(x.previsao_reposicao)}</dd>
    <dt>Situação comercial</dt><dd>${U.esc(x.situacao_comercial || '—')}</dd><dt>Situação</dt><dd>${UI.badge(STATUS_PROP[x.status], UI.corProp[x.status])}</dd></dl>
    <h3>Histórico</h3><ul class="hist">${(x.historico || []).map((h) => `<li><b>${U.dt(h.em)}</b> ${U.esc(h.txt)} <span class="mut">(${U.esc(h.por)})</span></li>`).join('')}</ul>
    <h3>Evidências</h3>${UI.anexosHtml('materiais_proprios', x.id)}
    ${PERM.tem('proprios.status') ? `<form id="fs" class="grid2"><h3 class="span2">Atualizar situação</h3>${UI.fld('Nova situação', `<select name="status">${UI.opts(Object.entries(STATUS_PROP), ([k]) => k, ([, v]) => v, x.status)}</select>`)}
      ${UI.fld('Previsão de reposição', `<input type="date" name="previsao_reposicao" value="${x.previsao_reposicao || ''}">`)}${UI.fld('Negociação / ressarcimento', `<textarea name="situacao_comercial">${U.esc(x.situacao_comercial || '')}</textarea>`, 'span2')}
      ${UI.fld('Anotação', '<input name="nota">', 'span2')}<div class="acoes span2"><button class="btn">Salvar situação</button></div></form>` : ''}`, { largo: true });
  UI.hidratarAnexos(m);
  const fs = U.$('#fs', m); if (fs) fs.onsubmit = (e) => { e.preventDefault(); const d = UI.dados(fs);
    UI.acao(e.submitter, async () => { await S.statusProprio(x, d.status, d.nota, { previsao_reposicao: d.previsao_reposicao || null, situacao_comercial: d.situacao_comercial }); m.fechar(); UI.toast('Situação atualizada.'); App.rota(); }); };
}

// ====================================================================== DEVOLUÇÕES, SOBRAS E RETALHOS
PAGES.retornos = (el, p, q) => {
  if (p[0] === 'novo') return retornoNovo(el, q);
  const cli = q.cliente ?? App.clienteAtivo(); const tp = q.tipo || ''; const st = q.status || '';
  const rows = DB.all('retornos').filter((r) => (!cli || r.cliente_id === cli) && (!tp || r.tipo === tp) && (!st || r.status === st)).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  const cols = [{ t: 'Data', v: (r) => U.dt(r.criado_em) }, { t: 'Tipo', v: (r) => TIPOS_RET[r.tipo] }, { t: 'Material de origem', v: (r) => matDe(r.material_origem_id)?.codigo || '—' }, { t: 'Material resultante', v: (r) => (r.material_id && r.material_id !== r.material_origem_id ? matDe(r.material_id)?.codigo + ' ' + matDe(r.material_id)?.descricao : '—') },
    { t: 'Dimensões remanescentes', v: (r) => r.dimensoes_rem || '—' }, { t: 'Qtd', v: (r) => qtdTxt(r.qtd, r.unidade), num: 1 }, { t: 'Peso', v: (r) => U.kg(r.peso_kg), num: 1 }, { t: 'Condição', v: (r) => r.condicao || '—' },
    { t: 'Local', v: (r) => UI.nomeLocal(r.local_id) }, { t: 'Cliente/OF', v: (r) => `${UI.nomeCliente(r.cliente_id)} / ${UI.nomeOf(r.of_id)}` }, { t: 'Responsável', v: (r) => r.responsavel_nome }, { t: 'Situação', h: (r) => UI.badge(STATUS_RET[r.status], UI.corRet[r.status]), v: (r) => STATUS_RET[r.status] }];
  const aguard = DB.all('retornos').filter((r) => r.status === 'aguardando_conferencia' && (!cli || r.cliente_id === cli)).length;
  el.innerHTML = `<div class="tit"><h1>Devoluções, sobras e retalhos</h1></div>
   ${PERM.tem('retornos.registrar') ? `<div class="tiles">${Object.entries(TIPOS_RET).map(([k, t]) => `<a class="tile" href="#/retornos/novo?tipo=${k}">${{ nao_utilizado: '↩️', devolucao_fabricacao: '🔁', sobra_chapa: '▭', retalho_perfil: '⌶', reaproveitavel: '♻️', sucata: '🗑', danificado: '⚠️', devolucao_cliente: '🚚' }[k]}<b>${t}</b></a>`).join('')}</div>` : ''}
   ${aguard ? `<p class="aviso">${aguard} registro(s) aguardando conferência. Materiais reaproveitáveis só retornam ao saldo disponível após a conferência.</p>` : ''}
   <form class="filtros" id="f">${UI.fld('Cliente', `<select name="cliente">${UI.opts(UI.clientes(), (x) => x.id, (x) => x.nome, cli, 'Todos')}</select>`)}${UI.fld('Tipo', `<select name="tipo">${UI.opts(Object.entries(TIPOS_RET), ([k]) => k, ([, v]) => v, tp, 'Todos')}</select>`)}
   ${UI.fld('Situação', `<select name="status">${UI.opts(Object.entries(STATUS_RET), ([k]) => k, ([, v]) => v, st, 'Todas')}</select>`)}<div class="acoes"><button class="btn">Filtrar</button>${UI.botoesExport()}</div></form>
   ${UI.tabela(cols, rows, { onRow: 1 })}`;
  U.$('#f', el).onsubmit = (e) => { e.preventDefault(); location.hash = '#/retornos?' + new URLSearchParams(UI.dados(e.target)); };
  UI.ligarTabela(el, rows, (r) => retornoDetalhe(r));
  UI.ligarExport(el, () => ({ titulo: 'Devoluções sobras e retalhos', cols, rows }));
};
function retornoNovo(el, q) {
  const tipo = q.tipo || 'devolucao_fabricacao'; const tok = App.token();
  let origem = q.material ? matDe(q.material) : null; let estOrig = q.estoque ? DB.get('estoque', q.estoque) : null;
  const usaEstoque = tipo === 'devolucao_cliente'; const dimRem = ['sobra_chapa', 'retalho_perfil', 'reaproveitavel'].includes(tipo);
  const locais = DB.all('locais').filter((l) => l.ativo !== false).sort((a, b) => a.codigo.localeCompare(b.codigo));
  el.innerHTML = `${voltar('#/retornos')}<div class="tit"><h1>${U.esc(TIPOS_RET[tipo])}</h1></div>
  <form id="f" class="cartao"><div class="grid3">${UI.clienteOfHtml(estOrig?.cliente_id || q.cliente, estOrig?.of_id)}
    ${tipo === 'danificado' ? UI.fld('Origem do material danificado', '<select name="orig_dano"><option value="estoque">Em estoque (baixa do saldo)</option><option value="fabricacao">Na fabricação (somente registro)</option></select>') : ''}
    <div class="fld span2"><span>${usaEstoque ? 'Lote / posição em estoque' : 'Material de origem'}</span><div class="row-in"><div id="mat" class="mat-sel"></div><button type="button" class="btn sec" id="pick">Selecionar</button></div><small id="info" class="mut"></small></div>
    <div id="dims" class="span2 grid3"></div>
    ${UI.fld(tipo === 'sucata' ? 'Quantidade (peças/volumes)' : 'Quantidade', `<input name="qtd" data-num inputmode="decimal" value="${tipo === 'sucata' ? 1 : ''}" required>`)}
    ${UI.fld('Unidade', `<select name="unidade">${UI.opts(Object.keys(CAT.UNIDADES), (x) => x, (x) => x, dimRem ? 'PC' : tipo === 'sucata' ? 'KG' : 'PC')}</select>`)}
    ${UI.fld(tipo === 'sucata' ? 'Peso (kg) *' : 'Peso (kg)', '<input name="peso_kg" data-num inputmode="decimal" placeholder="teórico automático / aferido">')}
    ${UI.fld('Condição física', `<select name="condicao">${UI.opts(['Boa — reaproveitável', 'Com marcas/riscos — reaproveitável', 'Oxidada superficialmente', 'Deformada', 'Inservível'], (x) => x, (x) => x, tipo === 'sucata' ? 'Inservível' : '')}</select>`)}
    ${['sucata', 'devolucao_cliente'].includes(tipo) ? '' : UI.fld('Localização física', `<select name="local_id">${UI.opts(locais, (x) => x.id, (x) => `${x.codigo} — ${x.descricao || ''}`, '', 'Selecione…')}</select>`)}
    ${usaEstoque ? UI.fld('Romaneio/nota de devolução', '<input name="documento" required>') : ''}
    ${UI.fld('Responsável pelo registro', `<input name="responsavel_nome" value="${U.esc(DB.usuario.nome)}">`)}${UI.fld('Observações', '<input name="obs">', 'span2')}</div>
    <div class="grid2">${UI.arquivoCampo('Foto', 'Fotografias', { camera: true, accept: 'image/*' })}${usaEstoque ? UI.arquivoCampo('Documento de devolução', 'Romaneio de devolução assinado') : ''}</div>
    <div class="acoes"><a class="btn sec" href="#/retornos">Cancelar</a><button class="btn grande">✔ Registrar</button></div></form>`;
  const f = U.$('#f', el); UI.ligarClienteOf(f, { onChange: () => info() }); UI.ligarArquivos(f);
  const modoEst = () => usaEstoque || (tipo === 'danificado' && f.elements.orig_dano?.value === 'estoque');
  const info = () => {
    const cid = f.elements.cliente_id.value;
    if (modoEst()) { U.$('#mat', el).innerHTML = estOrig ? `${linhaMat(estOrig.material_id)}<br><small>Local ${U.esc(UI.nomeLocal(estOrig.local_id))} · OF ${U.esc(UI.nomeOf(estOrig.of_id))} · disponível ${qtdTxt(S.disp(estOrig), estOrig.unidade)}</small>` : '<span class="mut">Selecione o material e o lote</span>'; U.$('#info', el).textContent = ''; return; }
    U.$('#mat', el).innerHTML = origem ? linhaMat(origem.id) : '<span class="mut">Selecione</span>';
    if (origem && cid) { const l = S.liquidoFabricacao(cid, origem.id, f.elements.of_id.value || null); U.$('#info', el).textContent = `Entregue à fabricação (líquido): ${U.num(l.qtd, 3)} · ${U.kg(l.peso)} — já retornado como sobra/sucata: ${U.kg(l.pesoRetornado)}`; }
    // dimensões remanescentes
    const d = U.$('#dims', el); d.innerHTML = '';
    if (dimRem && origem) {
      const a = origem.atributos || {};
      if (origem.familia === 'CHAPA') d.innerHTML = UI.fld('Largura remanescente (mm)', `<input name="r_larg" data-num value="${a.larg}">`) + UI.fld('Comprimento remanescente (mm)', `<input name="r_comp" data-num value="">`) + '<p class="mut span2">Espessura e aço são herdados da chapa de origem.</p>';
      else if (a.comp) d.innerHTML = UI.fld('Comprimento remanescente (mm)', '<input name="r_comp" data-num>') + '<p class="mut span2">Seção e aço herdados do material de origem.</p>';
      else d.innerHTML = '<p class="mut span2">Material sem dimensão linear: retorna com o mesmo código.</p>';
    }
    pesoAuto();
  };
  const pesoAuto = () => {
    if (f.elements.peso_kg.dataset.man) return; const qtd = U.parseNum(f.elements.qtd.value); if (!qtd) return;
    let p = null;
    if (modoEst() && estOrig) p = S.pesoDe(estOrig.material_id, estOrig.unidade, qtd, estOrig.peso_unit_aferido);
    else if (origem) { const a = remAttrs(); if (a) { try { const mm = CAT.montarMaterial(origem.familia, a, [...CAT.CATALOGO_REF, ...DB.all('catalogo_dimensoes')]); p = mm.peso_peca != null ? U.round(mm.peso_peca * qtd, 3) : null; } catch { p = null; } } else if (tipo !== 'sucata') p = S.pesoDe(origem.id, f.elements.unidade.value, qtd); }
    f.elements.peso_kg.value = p != null ? String(p).replace('.', ',') : '';
  };
  const remAttrs = () => { if (!dimRem || !origem) return null; const a = { ...origem.atributos }; const rl = U.parseNum(f.elements.r_larg?.value), rc = U.parseNum(f.elements.r_comp?.value);
    if (origem.familia === 'CHAPA') { if (!rl || !rc) return null; a.larg = rl; a.comp = rc; } else if (a.comp) { if (!rc) return null; a.comp = rc; } return a; };
  f.addEventListener('input', (e) => { if (e.target.name === 'peso_kg') e.target.dataset.man = 1; else pesoAuto(); });
  if (f.elements.orig_dano) f.elements.orig_dano.onchange = () => { estOrig = null; info(); };
  U.$('#pick', el).onclick = async () => {
    const cid = f.elements.cliente_id.value; if (!cid) return UI.toast('Selecione o cliente.', 'warn');
    const m = await UI.escolherMaterial({ clienteId: cid, somenteComSaldo: modoEst() }); if (!m) return;
    if (modoEst()) { const lotes = DB.all('estoque').filter((e) => e.cliente_id === cid && e.material_id === m.id && S.disp(e) > 0);
      if (!lotes.length) return UI.toast('Sem saldo disponível deste material.', 'warn');
      if (lotes.length === 1) { estOrig = lotes[0]; info(); return; }
      const mm = UI.modal('Escolha o lote / posição', lotes.map((e) => `<button class="pm-item" data-e="${e.id}">${U.esc(UI.nomeLocal(e.local_id))} · OF ${U.esc(UI.nomeOf(e.of_id))} · corrida ${U.esc(e.corrida || '—')} · disponível ${qtdTxt(S.disp(e), e.unidade)}</button>`).join(''));
      U.$$('[data-e]', mm).forEach((b) => (b.onclick = () => { estOrig = DB.get('estoque', b.dataset.e); mm.fechar(); info(); }));
    } else { origem = m; if (!dimRem && tipo !== 'sucata') f.elements.unidade.value = DB.all('estoque').find((e) => e.cliente_id === cid && e.material_id === m.id)?.unidade || m.unidade_padrao; info(); }
  };
  f.onsubmit = (e) => { e.preventDefault(); const d = UI.dados(f);
    UI.acao(e.submitter, async () => {
      const reg = { tipo, cliente_id: d.cliente_id, of_id: d.of_id || null, qtd: d.qtd, unidade: d.unidade, peso_kg: d.peso_kg, condicao: d.condicao, local_id: d.local_id || null, responsavel_nome: d.responsavel_nome, obs: d.obs, documento: d.documento };
      if (modoEst()) { if (!estOrig) throw new ErroSCMT('Selecione o lote em estoque.'); reg.estoque_origem_id = estOrig.id; reg.material_origem_id = estOrig.material_id; }
      else { if (!origem && tipo !== 'sucata') throw new ErroSCMT('Selecione o material de origem.'); reg.material_origem_id = origem?.id || null; reg.material_id = origem?.id || null; }
      if (tipo === 'sucata' && !(d.peso_kg > 0)) throw new ErroSCMT('Informe o peso da sucata.');
      if (dimRem && origem) { const a = remAttrs();
        if (a) { const r = await S.garantirMaterial(origem.familia, a, { retalho_de: origem.id, unidade_padrao: 'PC' }); reg.material_id = r.material.id; reg.dimensoes_rem = CAT.dimensoesTexto(r.material); reg.unidade = 'PC'; }
        else if (origem.familia === 'CHAPA' || origem.atributos?.comp) throw new ErroSCMT('Informe as dimensões remanescentes.'); }
      const arqs = await UI.enviarArquivos(f, 'retornos'); await S.registrarRetorno(reg, arqs, tok);
      UI.toast(['devolucao_cliente', 'danificado'].includes(tipo) && reg.estoque_origem_id ? 'Registrado e baixado do estoque.' : ['sucata', 'danificado'].includes(tipo) ? 'Registrado (sem retorno ao saldo).' : 'Registrado. Aguardando conferência para retornar ao saldo.');
      location.hash = '#/retornos';
    }); };
  info();
}
function retornoDetalhe(r) {
  const locais = DB.all('locais').filter((l) => l.ativo !== false);
  const m = UI.modal(TIPOS_RET[r.tipo], `<dl class="dl"><dt>Situação</dt><dd>${UI.badge(STATUS_RET[r.status], UI.corRet[r.status])}</dd><dt>Cliente / OF</dt><dd>${U.esc(UI.nomeCliente(r.cliente_id))} / ${U.esc(UI.nomeOf(r.of_id))}</dd>
    <dt>Material de origem</dt><dd>${r.material_origem_id ? linhaMat(r.material_origem_id) : '—'}</dd>${r.material_id && r.material_id !== r.material_origem_id ? `<dt>Material resultante</dt><dd>${linhaMat(r.material_id)}</dd>` : ''}
    <dt>Dimensões remanescentes</dt><dd>${U.esc(r.dimensoes_rem || '—')}</dd><dt>Quantidade / peso</dt><dd>${qtdTxt(r.qtd, r.unidade)} · ${U.kg(r.peso_kg)}</dd><dt>Condição</dt><dd>${U.esc(r.condicao || '—')}</dd>
    <dt>Local</dt><dd>${U.esc(UI.nomeLocal(r.local_id))}</dd><dt>Registrado por</dt><dd>${U.esc(r.responsavel_nome)} em ${U.dt(r.criado_em)}</dd><dt>Conferência</dt><dd>${r.conferido_por_nome ? U.esc(r.conferido_por_nome) + ' em ' + U.dt(r.conferido_em) : '—'}</dd><dt>Obs.</dt><dd>${U.esc(r.obs || '—')}</dd></dl>
    <h3>Fotografias</h3>${UI.anexosHtml('retornos', r.id)}
    ${r.status === 'aguardando_conferencia' && PERM.tem('retornos.conferir') ? `<form id="fc" class="grid2"><h3 class="span2">Conferência</h3>${UI.fld('Localização física', `<select name="local_id">${UI.opts(locais, (x) => x.id, (x) => x.codigo, r.local_id, 'Selecione…')}</select>`)}${UI.fld('Observação', '<input name="obs">')}
      <div class="acoes span2"><button type="button" class="btn perigo" data-c="0">Recusar</button><button type="button" class="btn ok" data-c="1">✔ Conferido — retornar ao saldo disponível</button></div></form>` : ''}`, { largo: true });
  UI.hidratarAnexos(m); const tok = App.token();
  U.$$('[data-c]', m).forEach((b) => (b.onclick = () => { const d = UI.dados(U.$('#fc', m)); const ok = b.dataset.c === '1';
    UI.acao(b, async () => { const atual = d.local_id && d.local_id !== r.local_id ? { ...r, local_id: d.local_id } : r; if (!ok && !d.obs) throw new ErroSCMT('Informe o motivo da recusa.');
      await S.conferirRetorno(atual, ok, d.obs, tok); m.fechar(); UI.toast(ok ? 'Conferido. Material disponível no estoque.' : 'Registro recusado.'); App.rota(); }); }));
}

// ====================================================================== INVENTÁRIO
PAGES.inventario = (el, p) => {
  if (p[0]) return inventarioDetalhe(el, p[0]);
  const invs = DB.all('inventarios').sort((a, b) => b.criado_em.localeCompare(a.criado_em)); const its = DB.all('inventario_itens');
  const pend = DB.all('pendencias').filter((x) => x.status === 'aberta');
  el.innerHTML = `<div class="tit"><h1>Inventário</h1>${PERM.tem('inventario.registrar') ? '<button class="btn grande" id="novo">＋ Novo inventário</button>' : ''}</div>
  <p class="aviso info">Use o inventário de <b>implantação</b> para registrar o saldo inicial dos materiais de clientes já armazenados na fábrica. Quando não houver comprovação de origem ou especificação, o item fica como <b>pendência de rastreabilidade</b> — sem atribuir informações fictícias.</p>
  ${UI.tabela([{ t: 'Código', v: (x) => x.codigo }, { t: 'Descrição', v: (x) => x.descricao }, { t: 'Tipo', v: (x) => (x.tipo === 'implantacao' ? 'Implantação (saldo inicial)' : 'Contagem periódica') }, { t: 'Início', v: (x) => U.dt(x.data_inicio) },
    { t: 'Itens contados', v: (x) => its.filter((i) => i.inventario_id === x.id).length, num: 1 }, { t: 'Pendências', v: (x) => its.filter((i) => i.inventario_id === x.id && i.status === 'pendencia').length, num: 1 }, { t: 'Situação', h: (x) => UI.badge(x.status === 'aberto' ? 'Aberto' : 'Encerrado', x.status === 'aberto' ? 'warn' : 'ok') }], invs, { onRow: 1, vazio: 'Nenhum inventário iniciado.' })}
  <div class="cartao"><h3>Pendências de rastreabilidade abertas (${pend.length})</h3>${UI.tabela([{ t: 'Data', v: (x) => U.d(x.criado_em) }, { t: 'Descrição', v: (x) => x.descricao }, { t: 'Registrada por', v: (x) => x.criado_por_nome }, { t: '', h: (x) => (PERM.tem('inventario.registrar') ? `<button class="btn sec pq" data-p="${x.id}">Resolver</button>` : '') }], pend, { vazio: 'Nenhuma pendência aberta.' })}</div>`;
  UI.ligarTabela(el, invs, (x) => (location.hash = '#/inventario/' + x.id));
  U.$$('[data-p]', el).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); resolverPendencia(DB.get('pendencias', b.dataset.p)); }));
  const bn = U.$('#novo', el); if (bn) bn.onclick = () => {
    const m = UI.modal('Novo inventário', `<form class="grid2">${UI.fld('Código', `<input name="codigo" value="${S.proximoNumero('INV', 'inventarios', 'codigo')}" required>`)}${UI.fld('Tipo', '<select name="tipo"><option value="implantacao">Implantação — saldo inicial</option><option value="ciclico">Contagem periódica / conferência</option></select>')}
      ${UI.fld('Descrição', '<input name="descricao" placeholder="Ex.: Implantação SCMT — pátio e galpão" required>', 'span2')}<div class="acoes span2"><button class="btn">Iniciar</button></div></form>`);
    U.$('form', m).onsubmit = (e) => { e.preventDefault(); const d = UI.dados(e.target); UI.acao(e.submitter, async () => { const id = U.uuid();
      await DB.commit([{ op: 'insert', table: 'inventarios', row: { id, ...d, status: 'aberto', responsavel_nome: DB.usuario.nome, data_inicio: U.nowISO() } }], { acao: 'Abertura de inventário ' + d.codigo }); m.fechar(); location.hash = '#/inventario/' + id; }); };
  };
};
function inventarioDetalhe(el, id) {
  const inv = DB.get('inventarios', id); if (!inv) { el.innerHTML = '<div class="vazio">Inventário não encontrado.</div>'; return; }
  const its = DB.all('inventario_itens').filter((i) => i.inventario_id === id).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  const aberto = inv.status === 'aberto'; const stTxt = { contado: ['Contado — a efetivar', 'warn'], pendencia: ['Pendência de rastreabilidade', 'err'], efetivado: ['Saldo inicial lançado', 'ok'], ajustado: ['Ajustado', 'ok'], conferido: ['Conferido sem divergência', 'ok'] };
  const cols = [{ t: 'Local', v: (i) => UI.nomeLocal(i.local_id) }, { t: 'Cliente', v: (i) => (i.cliente_id ? UI.nomeCliente(i.cliente_id) : 'Não identificado') }, { t: 'Material', v: (i) => (i.material_id ? `${matDe(i.material_id)?.codigo} ${matDe(i.material_id)?.descricao}` : `[não classificado] ${i.material_texto || ''} ${i.classificacao ? '(' + i.classificacao + ')' : ''}`) },
    { t: 'Contado', v: (i) => qtdTxt(i.qtd_contada, i.unidade), num: 1 }, { t: 'Sistema', v: (i) => (i.qtd_sistema != null ? qtdTxt(i.qtd_sistema, i.unidade) : '—'), num: 1 }, { t: 'Divergência', h: (i) => (i.divergencia ? `<b class="${i.divergencia ? 'txt-err' : ''}">${U.num(i.divergencia, 3)}</b>` : '—'), v: (i) => i.divergencia, num: 1 },
    { t: 'Peso', v: (i) => U.kg(i.peso_kg), num: 1 }, { t: 'Romaneio', v: (i) => (i.sem_romaneio ? 'Sem romaneio' : i.romaneio_ref || '—') }, { t: 'Corrida', v: (i) => i.corrida || '—' }, { t: 'Situação', h: (i) => UI.badge(...(stTxt[i.status] || [i.status, 'neutro'])), v: (i) => stTxt[i.status]?.[0] },
    { t: '', h: (i) => (aberto && i.status === 'contado' ? `<button class="btn sec pq" data-ef="${i.id}">${i.qtd_sistema > 0 ? 'Ajustar' : 'Lançar saldo'}</button>` : i.status === 'pendencia' && PERM.tem('inventario.registrar') ? `<button class="btn sec pq" data-p="${i.pendencia_id}">Resolver</button>` : '') }];
  el.innerHTML = `${voltar('#/inventario', 'Inventários')}<div class="tit"><h1>${U.esc(inv.codigo)} — ${U.esc(inv.descricao)}</h1>${UI.badge(aberto ? 'Aberto' : 'Encerrado', aberto ? 'warn' : 'ok')}</div>
  <div class="kpis mini"><div class="kpi"><span>Itens contados</span><b>${its.length}</b></div><div class="kpi warn"><span>A efetivar</span><b>${its.filter((i) => i.status === 'contado').length}</b></div>
  <div class="kpi err"><span>Pendências</span><b>${its.filter((i) => i.status === 'pendencia').length}</b></div><div class="kpi err"><span>Com divergência</span><b>${its.filter((i) => i.divergencia && Math.abs(i.divergencia) > 1e-9 && i.qtd_sistema > 0).length}</b></div></div>
  <div class="acoes">${aberto && PERM.tem('inventario.registrar') ? '<button class="btn grande" id="contar">＋ Registrar contagem</button><button class="btn sec" id="efetivar">Lançar todos os saldos iniciais</button><button class="btn sec" id="encerrar">Encerrar inventário</button>' : ''}${UI.botoesExport()}</div>
  ${UI.tabela(cols, its, { vazio: 'Nenhuma contagem registrada.' })}`;
  const tok = App.token();
  U.$$('[data-ef]', el).forEach((b) => (b.onclick = () => UI.acao(b, async () => { await S.efetivarContagem(inv, DB.get('inventario_itens', b.dataset.ef), tok + b.dataset.ef); UI.toast('Contagem efetivada.'); App.rota(); })));
  U.$$('[data-p]', el).forEach((b) => (b.onclick = () => resolverPendencia(DB.get('pendencias', b.dataset.p))));
  UI.ligarExport(el, () => ({ titulo: 'Inventario ' + inv.codigo, cols: cols.slice(0, -1), rows: its, sub: inv.descricao }));
  const bc = U.$('#contar', el); if (bc) bc.onclick = () => modalContagem(inv);
  const be = U.$('#efetivar', el); if (be) be.onclick = () => UI.acao(be, async () => { let n = 0, err = [];
    for (const i of its.filter((x) => x.status === 'contado' && !(x.qtd_sistema > 0))) { try { await S.efetivarContagem(inv, DB.get('inventario_itens', i.id), tok + i.id); n++; } catch (e) { err.push(e.message); } }
    UI.toast(`${n} saldo(s) inicial(is) lançado(s).${err.length ? ' ' + err.length + ' com erro: ' + err[0] : ''}`, err.length ? 'warn' : 'ok', 8000); App.rota(); });
  const bf = U.$('#encerrar', el); if (bf) bf.onclick = async () => { const pend = its.filter((i) => ['contado'].includes(i.status)).length;
    if (!(await UI.confirmar(`Encerrar o inventário?${pend ? ` Há ${pend} contagem(ns) não efetivada(s).` : ''} Pendências de rastreabilidade continuam abertas até sua resolução.`))) return;
    UI.acao(bf, async () => { await DB.commit([{ op: 'update', table: 'inventarios', id, versao: inv.versao, patch: { status: 'encerrado', data_fim: U.nowISO() } }], { acao: 'Encerramento de inventário' }); App.rota(); }); };
}
function modalContagem(inv) {
  let material = null; const locais = DB.all('locais').filter((l) => l.ativo !== false).sort((a, b) => a.codigo.localeCompare(b.codigo));
  const m = UI.modal('Registrar contagem física', `<form class="grid2">
    ${UI.fld('Localização física', `<select name="local_id" required>${UI.opts(locais, (x) => x.id, (x) => `${x.codigo} — ${x.descricao || ''}`, '', 'Selecione…')}</select>`)}
    ${UI.fld('Proprietário (cliente)', `<select name="cliente_id" data-cli>${UI.opts(UI.clientes(), (x) => x.id, (x) => x.nome, App.clienteAtivo(), 'Não identificado / sem comprovação')}</select>`)}
    ${UI.fld('OF (se conhecida)', `<select name="of_id" data-of>${UI.opts(UI.ofsDe(App.clienteAtivo()), (x) => x.id, (x) => x.numero, '', 'Não informada')}</select>`)}
    <div class="fld"><span>Material (classificação)</span><div class="row-in"><div id="mat" class="mat-sel"><span class="mut">Não classificado</span></div><button type="button" class="btn sec" id="pick">Classificar</button></div></div>
    ${UI.fld('Descrição observada (se não classificado)', '<input name="material_texto" placeholder="Ex.: perfil I aprox. 6&quot;, sem identificação de aço">')}
    ${UI.fld('Família provável', `<select name="classificacao">${UI.opts(Object.values(CAT.FAMILIAS), (x) => x.nome, (x) => x.nome, '', 'Não definida')}</select>`)}
    ${UI.fld('Quantidade contada', '<input name="qtd_contada" data-num inputmode="decimal" required>')}${UI.fld('Unidade', `<select name="unidade">${UI.opts(Object.keys(CAT.UNIDADES), (x) => x, (x) => x, 'PC')}</select>`)}
    ${UI.fld('Peso aferido (kg)', '<input name="peso_kg" data-num inputmode="decimal" placeholder="opcional">')}${UI.fld('Lote / corrida', '<input name="corrida">')}
    ${UI.fld('Romaneio existente', '<input name="romaneio_ref" placeholder="Nº do romaneio identificado">')}<label class="chk"><input type="checkbox" name="sem_romaneio"> Sem romaneio localizado</label>
    <label class="chk span2 destaque"><input type="checkbox" name="origem_conhecida"> Origem e especificação comprovadas (romaneio, marcação, certificado ou confirmação do cliente)</label>
    ${UI.fld('Observações / divergências', '<textarea name="obs" rows="2"></textarea>', 'span2')}${UI.arquivoCampo('Evidência', 'Evidências fotográficas', { camera: true, accept: 'image/*' })}
    <p class="mut span2">Sem cliente, material ou comprovação de origem, o item é registrado como pendência de rastreabilidade e não entra no saldo.</p>
    <div class="acoes span2"><button class="btn grande">✔ Registrar contagem</button></div></form>`, { largo: true });
  const f = U.$('form', m); UI.ligarClienteOf(f); UI.ligarArquivos(f);
  U.$('#pick', m).onclick = async () => { const x = await UI.escolherMaterial(); if (x) { material = x; U.$('#mat', m).innerHTML = linhaMat(x.id); f.elements.unidade.value = x.unidade_padrao; } };
  f.onsubmit = (e) => { e.preventDefault(); const d = UI.dados(f);
    UI.acao(e.submitter, async () => { const arqs = await UI.enviarArquivos(f, 'inventario'); await S.registrarContagem(inv, { ...d, material_id: material?.id || null }, arqs); m.fechar(); UI.toast('Contagem registrada.'); App.rota(); }); };
}
function resolverPendencia(p) {
  const it = p.ref_tabela === 'inventario_itens' ? DB.get('inventario_itens', p.ref_id) : null; let material = it?.material_id ? matDe(it.material_id) : null;
  const m = UI.modal('Resolver pendência de rastreabilidade', `<p>${U.esc(p.descricao)}</p>${it ? `<p class="mut">Contado: ${qtdTxt(it.qtd_contada, it.unidade)} em ${U.esc(UI.nomeLocal(it.local_id))} · ${U.esc(it.material_texto || '')}</p>` : ''}
    <form class="grid2">${it ? `${UI.clienteOfHtml(it.cliente_id, it.of_id)}<div class="fld span2"><span>Material comprovado</span><div class="row-in"><div id="mat" class="mat-sel">${material ? linhaMat(material.id) : '<span class="mut">Selecione</span>'}</div><button type="button" class="btn sec" id="pick">Selecionar</button></div></div>
      ${UI.fld('Romaneio / documento comprobatório', `<input name="romaneio_ref" value="${U.esc(it.romaneio_ref || '')}">`)}` : ''}
    ${UI.fld('Como foi comprovado / resolução', '<textarea name="resolucao" required rows="2"></textarea>', 'span2')}<div class="acoes span2"><button class="btn">Resolver</button></div></form>`, { largo: true });
  const f = U.$('form', m); UI.ligarClienteOf(f);
  const pk = U.$('#pick', m); if (pk) pk.onclick = async () => { const x = await UI.escolherMaterial(); if (x) { material = x; U.$('#mat', m).innerHTML = linhaMat(x.id); } };
  f.onsubmit = (e) => { e.preventDefault(); const d = UI.dados(f); UI.acao(e.submitter, async () => { await S.resolverPendencia(p, it, { ...d, material_id: material?.id }); m.fechar(); UI.toast('Pendência resolvida.'); App.rota(); }); };
}
