// SCMT — Catálogo inteligente de materiais: famílias, dimensões comerciais,
// normalização mm/pol, descrição padronizada, código único e peso teórico.
'use strict';
const CAT = (() => {
  const MM_POR_POL = 25.4;
  // Frações comerciais em polegadas
  const POL = ['1/8', '3/16', '1/4', '5/16', '3/8', '7/16', '1/2', '9/16', '5/8', '3/4', '7/8', '1', '1.1/8', '1.1/4', '1.3/8', '1.1/2', '1.3/4', '2', '2.1/4', '2.1/2', '3', '3.1/2', '4', '4.1/2', '5', '6', '7', '8', '10', '12'];
  const polVal = (t) => { const [a, b] = t.includes('.') ? t.split('.') : (t.includes('/') ? ['0', t] : [t, null]); let v = Number(a); if (b) { const [n, d] = b.split('/'); v += Number(n) / Number(d); } return v; };
  const polLista = (de, ate) => POL.filter((t) => polVal(t) >= polVal(de) - 1e-9 && polVal(t) <= polVal(ate) + 1e-9);
  const r2 = (v) => Math.round(v * 100) / 100;
  const polToMm = (t) => r2(polVal(t) * MM_POR_POL);
  // Se um valor em mm corresponde a uma fração comercial (±0,05 mm), retorna o texto em polegadas
  const mmToPol = (mm) => { for (const t of POL) if (Math.abs(polToMm(t) - mm) <= 0.05) return t; return null; };
  const fmtMm = (mm) => U.num(mm, 2).replace(/,00$/, '');
  const fmtDim = (mm) => { const p = mmToPol(mm); return p ? `${p.replace('.', ' ')}"` : `${fmtMm(mm)} mm`; };
  const fmtDimFull = (mm) => { const p = mmToPol(mm); return p ? `${p.replace('.', ' ')}" (${fmtMm(mm)} mm)` : `${fmtMm(mm)} mm`; };

  const ACOS = [
    { id: 'ASTM A36', rho: 7850 }, { id: 'ASTM A572 Gr.50', rho: 7850 }, { id: 'ASTM A588', rho: 7850 }, { id: 'ASTM A283 Gr.C', rho: 7850 },
    { id: 'ASTM A242', rho: 7850 }, { id: 'USI-SAC 300', rho: 7850 }, { id: 'USI-SAC 350', rho: 7850 }, { id: 'SAE 1010/1020', rho: 7850 },
    { id: 'SAE 1045', rho: 7850 }, { id: 'ASTM A500 Gr.B', rho: 7850 }, { id: 'ASTM A53 Gr.B', rho: 7850 }, { id: 'ASTM A106 Gr.B', rho: 7850 },
    { id: 'NBR 8261', rho: 7850 }, { id: 'AISI 304', rho: 7930 }, { id: 'AISI 316', rho: 7980 }, { id: 'Não identificado', rho: 7850 },
  ];
  const rhoDe = (aco) => (ACOS.find((a) => a.id === aco) || { rho: 7850 }).rho;

  const UNIDADES = { PC: 'Peça', BR: 'Barra', CH: 'Chapa', M: 'Metro', M2: 'm²', KG: 'kg', CJ: 'Conjunto', UN: 'Unidade', CX: 'Caixa' };

  // Catálogo de referência (valores nominais; para valores oficiais importe o catálogo do fabricante)
  const REF = 'Referência SCMT (nominal)';
  const w = (s) => s.split(' ').map((x) => { const h = x.endsWith('H'); const t = x.replace('H', ''); const [d, kgm] = t.split('x'); return { serie: 'W' + d, designacao: `W${d} x ${kgm.replace('.', ',')}`, peso_kg_m: Number(kgm), h }; });
  const WS = w('150x13.0 150x18.0 150x22.5H 150x24.0 150x29.8H 150x37.1H 200x15.0 200x19.3 200x22.5 200x26.6 200x31.3 200x35.9H 200x41.7H 200x46.1H 200x52.0H 250x17.9 250x22.3 250x25.3 250x28.4 250x32.7 250x38.5 250x44.8 250x73.0H 250x80.0H 310x21.0 310x23.8 310x28.3 310x32.7 310x38.7 310x44.5 310x52.0 310x97.0H 360x32.9 360x39.0 360x44.0 360x51.0 360x57.8 360x64.0 410x38.8 410x46.1 410x53.0 410x60.0 410x67.0 460x52.0 460x60.0 460x68.0 460x74.0 530x66.0 530x72.0 530x85.0 610x101.0');
  const CATALOGO_REF = [
    ...WS.filter((x) => !x.h).map((x) => ({ familia: 'PERFIL_W', catalogo: REF, serie: x.serie, designacao: x.designacao, peso_kg_m: x.peso_kg_m })),
    ...WS.filter((x) => x.h).map((x) => ({ familia: 'PERFIL_H', catalogo: REF, serie: x.serie + ' (H)', designacao: x.designacao + ' (H)', peso_kg_m: x.peso_kg_m })),
    ...[['HP200', 53], ['HP250', 62], ['HP250', 85], ['HP310', 79], ['HP310', 93], ['HP310', 110], ['HP310', 125]].map(([s, k]) => ({ familia: 'PERFIL_H', catalogo: REF, serie: s, designacao: `${s} x ${k},0`, peso_kg_m: k })),
    ...[['3"', 8.45], ['4"', 11.46], ['5"', 14.88], ['6"', 18.6], ['8"', 27.38], ['10"', 37.8], ['12"', 60.6]].map(([s, k]) => ({ familia: 'PERFIL_I', catalogo: REF, serie: 'I ' + s, designacao: `I ${s} x ${U.num(k, 2)} kg/m (1ª alma)`, peso_kg_m: k })),
    ...[['3"', 6.1], ['4"', 7.95], ['5"', 9.1], ['6"', 12.2], ['8"', 17.1], ['10"', 22.7], ['12"', 30.7]].map(([s, k]) => ({ familia: 'PERFIL_U', catalogo: REF, serie: 'U ' + s, designacao: `U ${s} x ${U.num(k, 2)} kg/m (1ª alma)`, peso_kg_m: k })),
  ].map((x) => ({ ...x, id: 'ref-' + U.hash36(x.familia + x.designacao) }));

  const COMPS = [6000, 12000, 3000];
  const CHAPA_ESP = [...polLista('3/16', '2').map(polToMm), 2.0, 2.25, 2.65, 3.0, 3.35, 3.75, 4.25, 4.75, 6.3, 8.0, 9.5, 12.5, 16.0, 19.0, 22.4, 25.0, 31.5, 37.5, 50.0];
  const TUBO_OD = { '1/2': 21.3, '3/4': 26.7, '1': 33.4, '1.1/4': 42.2, '1.1/2': 48.3, '2': 60.3, '2.1/2': 73.0, '3': 88.9, '4': 114.3, '5': 141.3, '6': 168.3, '8': 219.1, '10': 273.1, '12': 323.9 };
  const TUBO_ESP = [1.5, 2.0, 2.25, 2.65, 3.0, 3.35, 3.75, 4.25, 4.75, 5.0, 5.54, 6.02, 6.35, 7.11, 8.18, 9.53];
  const TQ_LADO = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 120, 140, 150, 200];
  const TR_DIM = [[30, 20], [40, 20], [50, 30], [60, 40], [70, 30], [80, 40], [100, 40], [100, 50], [120, 60], [150, 50], [150, 100], [200, 100]];
  const TQ_ESP = [1.5, 2.0, 2.25, 2.65, 3.0, 3.35, 3.75, 4.25, 4.75, 6.3, 8.0];
  const FIX_DIAM = ['M6', 'M8', 'M10', 'M12', 'M16', 'M20', 'M22', 'M24', 'M27', 'M30', '1/4"', '5/16"', '3/8"', '1/2"', '5/8"', '3/4"', '7/8"', '1"'];

  // Opções de dimensão: lista de mm, rótulo com pol + mm
  const opcoesPol = (de, ate) => polLista(de, ate).map((t) => ({ v: polToMm(t), t: `${t.replace('.', ' ')}" (${fmtMm(polToMm(t))} mm)` }));
  const opcoesMm = (lst) => [...new Set(lst.map(r2))].sort((a, b) => a - b).map((v) => ({ v, t: fmtDimFull(v) }));
  const linear = (fn) => (a) => fn(a); // área em mm²

  /*
   Campo: { k, label, tipo: 'dim'|'comp'|'aco'|'select'|'texto'|'num'|'serie'|'designacao', opcoes?, livre?(aceita mm digitado), obrig?, quando?(attrs)=>bool }
  */
  const AC = { k: 'aco', label: 'Especificação do aço', tipo: 'aco', obrig: true };
  const CP = { k: 'comp', label: 'Comprimento (mm)', tipo: 'comp', obrig: true };
  const FAMILIAS = {
    CHAPA: { nome: 'Chapas', pref: 'CHP', un: ['CH', 'PC', 'M2', 'KG'], campos: [
      { k: 'esp', label: 'Espessura', tipo: 'dim', opcoes: opcoesMm(CHAPA_ESP), livre: true, obrig: true },
      { k: 'larg', label: 'Largura (mm)', tipo: 'select', opcoes: [1000, 1200, 1500, 1800, 2000, 2440, 2500].map((v) => ({ v, t: fmtMm(v) + ' mm' })), livre: true, obrig: true },
      { k: 'comp', label: 'Comprimento (mm)', tipo: 'select', opcoes: [2000, 3000, 6000, 12000].map((v) => ({ v, t: fmtMm(v) + ' mm' })), livre: true, obrig: true }, AC],
      area: (a) => null, m2: (a, rho) => a.esp * rho * 1e-3, peca: (a, rho) => a.esp * a.larg * a.comp * rho * 1e-9,
      desc: (a) => `Chapa ${fmtDim(a.esp)} x ${fmtMm(a.larg)} x ${fmtMm(a.comp)} mm` },
    BARRA_CHATA: { nome: 'Barras chatas', pref: 'BCH', un: ['BR', 'PC', 'M', 'KG'], campos: [
      { k: 'larg', label: 'Largura', tipo: 'dim', opcoes: opcoesPol('1/2', '6'), livre: true, obrig: true },
      { k: 'esp', label: 'Espessura', tipo: 'dim', opcoes: opcoesPol('1/8', '2'), livre: true, obrig: true }, CP, AC],
      area: linear((a) => a.larg * a.esp), desc: (a) => `Barra chata ${fmtDim(a.larg)} x ${fmtDim(a.esp)} x ${fmtMm(a.comp)} mm` },
    BARRA_REDONDA: { nome: 'Barras redondas', pref: 'BRD', un: ['BR', 'PC', 'M', 'KG'], campos: [
      { k: 'diam', label: 'Diâmetro', tipo: 'dim', opcoes: opcoesPol('1/4', '12'), livre: true, obrig: true }, CP, AC],
      area: (a) => Math.PI * a.diam ** 2 / 4, desc: (a) => `Barra redonda Ø ${fmtDim(a.diam)} x ${fmtMm(a.comp)} mm` },
    BARRA_QUADRADA: { nome: 'Barras quadradas', pref: 'BQD', un: ['BR', 'PC', 'M', 'KG'], campos: [
      { k: 'lado', label: 'Lado', tipo: 'dim', opcoes: opcoesPol('1/4', '6'), livre: true, obrig: true }, CP, AC],
      area: (a) => a.lado ** 2, desc: (a) => `Barra quadrada ${fmtDim(a.lado)} x ${fmtMm(a.comp)} mm` },
    PERFIL_W: { nome: 'Perfis W', pref: 'PFW', un: ['BR', 'PC', 'M', 'KG'], catalogo: true, campos: [
      { k: 'serie', label: 'Série do perfil', tipo: 'serie', obrig: true }, { k: 'desig', label: 'Peso nominal por metro', tipo: 'designacao', obrig: true }, CP, AC],
      desc: (a) => `Perfil ${a.desig} kg/m x ${fmtMm(a.comp)} mm` },
    PERFIL_I: { nome: 'Perfis I', pref: 'PFI', un: ['BR', 'PC', 'M', 'KG'], catalogo: true, campos: [
      { k: 'serie', label: 'Série (altura)', tipo: 'serie', obrig: true }, { k: 'desig', label: 'Peso nominal por metro', tipo: 'designacao', obrig: true }, CP, AC],
      desc: (a) => `Perfil ${a.desig} x ${fmtMm(a.comp)} mm` },
    PERFIL_H: { nome: 'Perfis H', pref: 'PFH', un: ['BR', 'PC', 'M', 'KG'], catalogo: true, campos: [
      { k: 'serie', label: 'Série do perfil', tipo: 'serie', obrig: true }, { k: 'desig', label: 'Peso nominal por metro', tipo: 'designacao', obrig: true }, CP, AC],
      desc: (a) => `Perfil ${a.desig} kg/m x ${fmtMm(a.comp)} mm` },
    PERFIL_U: { nome: 'Perfis U', pref: 'PFU', un: ['BR', 'PC', 'M', 'KG'], catalogo: true, campos: [
      { k: 'serie', label: 'Série (altura)', tipo: 'serie', obrig: true }, { k: 'desig', label: 'Peso nominal por metro', tipo: 'designacao', obrig: true }, CP, AC],
      desc: (a) => `Perfil ${a.desig} x ${fmtMm(a.comp)} mm` },
    CANTONEIRA: { nome: 'Cantoneiras', pref: 'CNT', un: ['BR', 'PC', 'M', 'KG'], campos: [
      { k: 'aba', label: 'Aba (abas iguais)', tipo: 'dim', opcoes: opcoesPol('1/2', '8'), livre: true, obrig: true },
      { k: 'esp', label: 'Espessura', tipo: 'dim', opcoes: opcoesPol('1/8', '1'), livre: true, obrig: true }, CP, AC],
      area: (a) => a.esp * (2 * a.aba - a.esp), desc: (a) => `Cantoneira L ${fmtDim(a.aba)} x ${fmtDim(a.esp)} x ${fmtMm(a.comp)} mm` },
    TUBO_REDONDO: { nome: 'Tubos redondos', pref: 'TBR', un: ['BR', 'PC', 'M', 'KG'], campos: [
      { k: 'od', label: 'Diâmetro externo', tipo: 'dim', opcoes: Object.entries(TUBO_OD).map(([p, mm]) => ({ v: mm, t: `${p.replace('.', ' ')}" NPS (OD ${fmtMm(mm)} mm)` })), livre: true, obrig: true },
      { k: 'esp', label: 'Espessura da parede', tipo: 'dim', opcoes: opcoesMm(TUBO_ESP), livre: true, obrig: true }, CP, AC],
      area: (a) => Math.PI * (a.od - a.esp) * a.esp, desc: (a) => `Tubo redondo OD ${fmtMm(a.od)} x ${fmtMm(a.esp)} mm x ${fmtMm(a.comp)} mm` },
    TUBO_QUADRADO: { nome: 'Tubos quadrados', pref: 'TBQ', un: ['BR', 'PC', 'M', 'KG'], campos: [
      { k: 'lado', label: 'Lado (mm)', tipo: 'dim', opcoes: opcoesMm(TQ_LADO), livre: true, obrig: true },
      { k: 'esp', label: 'Espessura da parede', tipo: 'dim', opcoes: opcoesMm(TQ_ESP), livre: true, obrig: true }, CP, AC],
      area: (a) => 4 * a.esp * (a.lado - a.esp), desc: (a) => `Tubo quadrado ${fmtMm(a.lado)} x ${fmtMm(a.lado)} x ${fmtMm(a.esp)} mm x ${fmtMm(a.comp)} mm` },
    TUBO_RETANGULAR: { nome: 'Tubos retangulares', pref: 'TBT', un: ['BR', 'PC', 'M', 'KG'], campos: [
      { k: 'dims', label: 'Dimensões (mm)', tipo: 'select', opcoes: TR_DIM.map(([b, h]) => ({ v: `${b}x${h}`, t: `${b} x ${h} mm` })), livre: true, obrig: true },
      { k: 'esp', label: 'Espessura da parede', tipo: 'dim', opcoes: opcoesMm(TQ_ESP), livre: true, obrig: true }, CP, AC],
      area: (a) => { const [b, h] = String(a.dims).split(/x/i).map(Number); return 2 * a.esp * (b + h - 2 * a.esp); },
      desc: (a) => { const [b, h] = String(a.dims).split(/x/i).map(Number); return `Tubo retangular ${fmtMm(Math.max(b, h))} x ${fmtMm(Math.min(b, h))} x ${fmtMm(a.esp)} mm x ${fmtMm(a.comp)} mm`; } },
    FIXACAO: { nome: 'Elementos de fixação', pref: 'FIX', un: ['PC', 'CJ', 'CX', 'KG'], campos: [
      { k: 'tipo', label: 'Tipo', tipo: 'select', obrig: true, opcoes: ['Parafuso sextavado', 'Porca sextavada', 'Arruela lisa', 'Arruela de pressão', 'Barra roscada', 'Chumbador', 'Conjunto parafuso + porca + arruela'].map((v) => ({ v, t: v })) },
      { k: 'diam', label: 'Diâmetro / rosca', tipo: 'select', obrig: true, opcoes: FIX_DIAM.map((v) => ({ v, t: v })) },
      { k: 'comp', label: 'Comprimento (mm)', tipo: 'num', obrig: true, quando: (a) => !/Porca|Arruela/.test(a.tipo || '') },
      { k: 'classe', label: 'Classe / norma', tipo: 'select', obrig: true, opcoes: ['ASTM A325', 'ASTM A490', 'ASTM A307', 'ISO 8.8', 'ISO 10.9', 'ISO 4.6', 'AISI 304', 'Não identificada'].map((v) => ({ v, t: v })) },
      { k: 'acab', label: 'Acabamento', tipo: 'select', obrig: true, opcoes: ['Preto', 'Zincado', 'Galvanizado a fogo', 'Inox'].map((v) => ({ v, t: v })) },
      { k: 'peso_pc', label: 'Peso unitário (kg) — opcional', tipo: 'num', informativo: true }],
      desc: (a) => `${a.tipo} ${a.diam}${a.comp && !/Porca|Arruela/.test(a.tipo) ? ' x ' + fmtMm(a.comp) + ' mm' : ''} ${a.classe} ${a.acab}` },
    OUTROS: { nome: 'Outros materiais', pref: 'OUT', un: ['PC', 'UN', 'M', 'M2', 'KG', 'CJ', 'CX'], especial: true, campos: [
      { k: 'descricao', label: 'Descrição técnica', tipo: 'texto', obrig: true },
      { k: 'espec', label: 'Especificação / norma', tipo: 'texto' },
      { k: 'peso_pc', label: 'Peso unitário (kg) — opcional', tipo: 'num', informativo: true }],
      desc: (a) => `${a.descricao}${a.espec ? ' — ' + a.espec : ''}` },
  };

  const camposAtivos = (fam, attrs) => FAMILIAS[fam].campos.filter((c) => !c.quando || c.quando(attrs));

  // Normaliza atributos: dimensões sempre em mm com 2 casas; textos aparados
  function normalizar(fam, attrs) {
    const out = {};
    for (const c of camposAtivos(fam, attrs)) {
      let v = attrs[c.k];
      if (v == null || v === '') continue;
      if (['dim', 'comp', 'num'].includes(c.tipo) || (c.tipo === 'select' && typeof c.opcoes?.[0]?.v === 'number')) v = r2(U.parseNum(v));
      else if (c.k === 'dims') { const [b, h] = String(v).split(/x/i).map((n) => r2(U.parseNum(n))); v = `${Math.max(b, h)}x${Math.min(b, h)}`; }
      else v = String(v).trim().replace(/\s+/g, ' ');
      out[c.k] = v;
    }
    return out;
  }
  function validar(fam, attrs) {
    const erros = [];
    for (const c of camposAtivos(fam, attrs)) {
      const v = attrs[c.k];
      if (c.obrig && (v == null || v === '' || (typeof v === 'number' && isNaN(v)))) erros.push(`Informe: ${c.label}`);
      if (['dim', 'comp', 'num'].includes(c.tipo) && v != null && v !== '' && !(Number(v) > 0)) erros.push(`${c.label} deve ser maior que zero`);
    }
    if (fam === 'TUBO_REDONDO' && attrs.esp * 2 >= attrs.od) erros.push('Espessura incompatível com o diâmetro');
    if (fam === 'CANTONEIRA' && attrs.esp >= attrs.aba) erros.push('Espessura incompatível com a aba');
    if (fam === 'TUBO_QUADRADO' && attrs.esp * 2 >= attrs.lado) erros.push('Espessura incompatível com o lado');
    return erros;
  }
  const chave = (fam, a) => {
    const n = normalizar(fam, a);
    const partes = Object.keys(n).filter((k) => !FAMILIAS[fam].campos.find((c) => c.k === k)?.informativo).sort().map((k) => `${k}=${U.norm(n[k])}`);
    return `${fam}|${partes.join('|')}`;
  };
  const codigo = (fam, a) => `${FAMILIAS[fam].pref}-${U.hash36(chave(fam, a)).slice(0, 6)}`;
  const descricao = (fam, a) => { const n = normalizar(fam, a); const base = FAMILIAS[fam].desc(n); return (n.aco ? `${base} — ${n.aco}` : base).replace(/\s+/g, ' ').trim(); };

  // Pesos teóricos (kg): por metro, por m² e por peça
  function pesos(fam, a, catalogoRows = []) {
    const n = normalizar(fam, a); const F = FAMILIAS[fam]; const rho = rhoDe(n.aco);
    let kgm = null, kgm2 = null, peca = null, origem = 'calculado';
    if (fam === 'CHAPA') { kgm2 = F.m2(n, rho); peca = F.peca(n, rho); }
    else if (F.catalogo) { const row = catalogoRows.find((r) => r.familia === fam && r.designacao === n.desig); if (row) { kgm = Number(row.peso_kg_m); origem = 'catálogo: ' + row.catalogo; } }
    else if (F.area) kgm = F.area(n) * rho * 1e-6;
    if (kgm != null && n.comp) peca = kgm * n.comp / 1000;
    if (n.peso_pc) { peca = Number(n.peso_pc); origem = 'informado'; }
    return { peso_kg_m: kgm != null ? U.round(kgm, 4) : null, peso_kg_m2: kgm2 != null ? U.round(kgm2, 4) : null, peso_peca: peca != null ? U.round(peca, 4) : null, origem_peso: peca != null || kgm != null ? origem : 'sem peso teórico' };
  }
  // Peso teórico de 1 unidade de medida do material
  function pesoPorUnidade(mat, un) {
    if (!mat) return null;
    switch (un) {
      case 'KG': return 1;
      case 'M': return mat.peso_kg_m ?? null;
      case 'M2': return mat.peso_kg_m2 ?? null;
      default: return mat.peso_peca ?? null;
    }
  }
  const montarMaterial = (fam, attrs, catalogoRows) => {
    const a = normalizar(fam, attrs);
    return { familia: fam, atributos: a, aco: a.aco || null, chave: chave(fam, a), codigo: codigo(fam, a), descricao: descricao(fam, a), unidade_padrao: FAMILIAS[fam].un[0], ...pesos(fam, a, catalogoRows) };
  };
  // Dimensões legíveis (pol e mm) para relatórios
  const dimensoesTexto = (mat) => {
    if (!mat) return '';
    const F = FAMILIAS[mat.familia]; if (!F) return '';
    return F.campos.filter((c) => c.k !== 'aco' && mat.atributos?.[c.k] != null && !c.informativo).map((c) => {
      const v = mat.atributos[c.k];
      return `${c.label.replace(/ \(.*\)/, '')}: ${c.tipo === 'dim' ? fmtDimFull(v) : (typeof v === 'number' ? fmtMm(v) + ' mm' : v)}`;
    }).join('; ');
  };
  return { POL, ACOS, UNIDADES, FAMILIAS, CATALOGO_REF, REF, COMPS, polToMm, mmToPol, fmtDim, fmtDimFull, fmtMm, camposAtivos, normalizar, validar, chave, codigo, descricao, pesos, pesoPorUnidade, montarMaterial, dimensoesTexto, rhoDe };
})();
