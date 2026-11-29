/* Busca Lar — busca de imóveis para locação
 * Mapa: Leaflet + OpenStreetMap
 * Bairros (polígonos) e imobiliárias: Overpass API (OpenStreetMap)
 * CEP: ViaCEP | Geocodificação: Nominatim
 */
(function () {
  'use strict';

  // ---------- Configuração ----------
  const API = {
    viacep: (cep) => `https://viacep.com.br/ws/${cep}/json/`,
    nominatim: 'https://nominatim.openstreetmap.org/search',
    overpass: ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
  };
  const LS = { anuncios: 'buscalar.anuncios', favoritos: 'buscalar.favoritos', bairros: 'buscalar.bairros.' };
  const ICONES = { 'Apartamento': '🏢', 'Casa': '🏠', 'Casa em condomínio': '🏘️', 'Sobrado': '🏡', 'Kitnet': '🛏️', 'Studio': '🛋️', 'Cobertura': '🌇', 'Loft': '🏙️' };
  const CORES = { 'Apartamento': '#2f6fb0', 'Casa': '#b0632f', 'Casa em condomínio': '#2f8f5b', 'Sobrado': '#8a5bb0', 'Kitnet': '#b03f5e', 'Studio': '#3f8fa0', 'Cobertura': '#a07a2f', 'Loft': '#5b6b8a' };

  // ---------- Estado ----------
  const state = {
    cidade: { ...window.CIDADE_PADRAO },
    imoveis: [],
    filtrados: [],
    tipos: new Set(),
    bairro: null,           // nome do bairro selecionado
    texto: '',              // filtro textual (rua etc.)
    soFavoritos: false,
    favoritos: new Set(lsGet(LS.favoritos, [])),
    bairros: new Map(),     // nomeNormalizado -> { nome, layer, aneis, bounds }
    marcadores: new Map(),  // id -> marker
  };

  // ---------- Utilidades ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const norm = (s) => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const brl = (v) => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const curto = (v) => v >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : 'R$ ' + v;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const digitos = (s) => (s || '').replace(/\D/g, '');
  const total = (i) => (i.aluguel || 0) + (i.condominio || 0) + (i.iptu || 0);
  function lsGet(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
  function toast(msg, ms = 3200) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
  }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  async function getJSON(url, opts) {
    const r = await fetch(url, opts);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  // ---------- Serviços externos ----------
  const OFFLINE = !!window.MODO_OFFLINE;

  // Modo demonstração offline: CEP pelos prefixos dos bairros de exemplo
  function cepLocal(c) {
    const i = state.imoveis.find((x) => digitos(x.cep).slice(0, 5) === c.slice(0, 5));
    if (!i) throw new Error('Na versão de demonstração, só os CEPs dos bairros de exemplo são reconhecidos (ex.: 80420-090).');
    return { cep: c.slice(0, 5) + '-' + c.slice(5), logradouro: '', bairro: i.bairro, localidade: i.cidade, uf: i.uf };
  }

  // Modo demonstração offline: contornos esquemáticos (Voronoi) a partir do centro de cada bairro
  function bairrosEsquematicos() {
    const centros = new Map();
    for (const i of state.imoveis) {
      if (norm(i.cidade) !== norm(state.cidade.nome)) continue;
      const c = centros.get(i.bairro) || { lat: 0, lng: 0, n: 0 };
      c.lat += i.lat; c.lng += i.lng; c.n++; centros.set(i.bairro, c);
    }
    const sitios = [...centros].map(([nome, c]) => ({ nome, y: c.lat / c.n, x: c.lng / c.n }));
    const k = Math.cos((state.cidade.lat * Math.PI) / 180);
    const R = 0.028;
    const clip = (poly, a, b, c) => { // mantém pontos com a*x + b*y <= c
      const out = [];
      for (let j = 0; j < poly.length; j++) {
        const p = poly[j], q = poly[(j + 1) % poly.length];
        const fp = a * p[0] + b * p[1] - c, fq = a * q[0] + b * q[1] - c;
        if (fp <= 0) out.push(p);
        if ((fp < 0) !== (fq < 0) && fp !== 0 && fq !== 0) { const t = fp / (fp - fq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
      }
      return out;
    };
    const poligonos = sitios.map((s) => {
      let poly = [];
      for (let a = 0; a < 16; a++) poly.push([s.x * k + R * Math.cos((a * Math.PI) / 8), s.y + R * Math.sin((a * Math.PI) / 8)]);
      for (const o of sitios) {
        if (o === s) continue;
        const ax = o.x * k - s.x * k, ay = o.y - s.y;
        const mx = (o.x * k + s.x * k) / 2, my = (o.y + s.y) / 2;
        poly = clip(poly, ax, ay, ax * mx + ay * my);
        if (poly.length < 3) break;
      }
      return { nome: s.nome, aneis: [poly.map(([x, y]) => [y, x / k])] };
    });
    return { poligonos, pontos: [] };
  }

  async function buscarCEP(cep) {
    const c = digitos(cep);
    if (c.length !== 8) throw new Error('CEP inválido');
    if (OFFLINE) return cepLocal(c);
    const d = await getJSON(API.viacep(c));
    if (d.erro) throw new Error('CEP não encontrado');
    return d; // { logradouro, bairro, localidade, uf, ... }
  }

  async function geocodificar(q, limitarCidade = false) {
    if (OFFLINE) return null;
    const p = new URLSearchParams({ q, format: 'json', limit: '1', countrycodes: 'br', 'accept-language': 'pt-BR' });
    if (limitarCidade && mapa) {
      const b = mapa.getBounds().pad(1);
      p.set('viewbox', [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].join(','));
      p.set('bounded', '1');
    }
    const r = await getJSON(`${API.nominatim}?${p}`, { headers: { 'Accept': 'application/json' } });
    return r[0] ? { lat: +r[0].lat, lng: +r[0].lon, nome: r[0].display_name } : null;
  }

  async function overpass(query) {
    let erro;
    for (const url of API.overpass) {
      try {
        const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(query), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.json();
      } catch (e) { erro = e; }
    }
    throw erro;
  }

  // Monta anéis (polígonos) a partir das vias "outer" de uma relação do OSM
  function montarAneis(rel) {
    const vias = (rel.members || []).filter((m) => m.type === 'way' && m.geometry && m.role !== 'inner')
      .map((m) => m.geometry.map((p) => [p.lat, p.lon]));
    const aneis = [];
    const igual = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
    while (vias.length) {
      let anel = vias.shift().slice();
      let mudou = true;
      while (!igual(anel[0], anel[anel.length - 1]) && mudou) {
        mudou = false;
        for (let i = 0; i < vias.length; i++) {
          const v = vias[i], fim = anel[anel.length - 1];
          if (igual(fim, v[0])) anel = anel.concat(v.slice(1));
          else if (igual(fim, v[v.length - 1])) anel = anel.concat(v.slice(0, -1).reverse());
          else if (igual(anel[0], v[v.length - 1])) anel = v.slice(0, -1).concat(anel);
          else if (igual(anel[0], v[0])) anel = v.slice(1).reverse().concat(anel);
          else continue;
          vias.splice(i, 1); mudou = true; break;
        }
      }
      if (anel.length > 3) aneis.push(anel);
    }
    return aneis;
  }

  function pontoNoAnel(lat, lng, anel) {
    let dentro = false;
    for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      const [yi, xi] = anel[i], [yj, xj] = anel[j];
      if (((yi > lat) !== (yj > lat)) && (lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi)) dentro = !dentro;
    }
    return dentro;
  }
  function bairroDoPonto(lat, lng) {
    for (const b of state.bairros.values()) {
      if (b.aneis && b.bounds.contains([lat, lng]) && b.aneis.some((a) => pontoNoAnel(lat, lng, a))) return b.nome;
    }
    return null;
  }

  // ---------- Mapa ----------
  let mapa, camadaBairros, camadaImoveis, camadaImob, marcadorBusca;

  function iniciarMapa() {
    mapa = L.map('mapa', { zoomControl: true }).setView([state.cidade.lat, state.cidade.lng], 12);
    if (!OFFLINE) L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(mapa);
    else mapa.attributionControl.addAttribution('Mapa esquemático de demonstração');
    camadaBairros = L.featureGroup().addTo(mapa);
    camadaImoveis = L.featureGroup().addTo(mapa);
    camadaImob = L.featureGroup().addTo(mapa);
    mapa.on('moveend', atualizarLinkGmaps);
    atualizarLinkGmaps();
  }

  function estiloBairro(sel) {
    return sel
      ? { color: '#e08a00', weight: 3, fillColor: '#e08a00', fillOpacity: 0.18 }
      : { color: '#0f7b6c', weight: 1, fillColor: '#0f7b6c', fillOpacity: 0.04 };
  }

  async function carregarBairros() {
    camadaBairros.clearLayers();
    state.bairros.clear();
    const { nome, uf } = state.cidade;
    const chave = LS.bairros + norm(nome) + '-' + uf;
    $('#status-mapa').textContent = 'Carregando bairros do OpenStreetMap…';

    let dados = OFFLINE ? bairrosEsquematicos() : lsGet(chave, null);
    if (!dados) {
      const estado = window.UFS[uf] || uf;
      const q = `[out:json][timeout:60];
        area["boundary"="administrative"]["admin_level"="4"]["name"="${estado}"]->.uf;
        rel(area.uf)["boundary"="administrative"]["admin_level"="8"]["name"="${nome}"]->.mun;
        .mun map_to_area->.cid;
        ( rel(area.cid)["boundary"="administrative"]["admin_level"~"^(9|10)$"];
          rel(area.cid)["place"~"^(suburb|neighbourhood|quarter)$"]; )->.b;
        .b out geom;
        node(area.cid)["place"~"^(suburb|neighbourhood|quarter)$"];
        out;`;
      try {
        const r = await overpass(q);
        dados = { poligonos: [], pontos: [] };
        for (const el of r.elements) {
          const n = el.tags && el.tags.name;
          if (!n) continue;
          if (el.type === 'relation') {
            const aneis = montarAneis(el).map((a) => a.map(([la, lo]) => [+la.toFixed(5), +lo.toFixed(5)]));
            if (aneis.length) dados.poligonos.push({ nome: n, aneis });
          } else if (el.type === 'node') dados.pontos.push({ nome: n, lat: el.lat, lng: el.lon });
        }
        lsSet(chave, dados);
      } catch (e) {
        console.warn('Overpass falhou', e);
        dados = null;
      }
    }

    if (dados && dados.poligonos.length) {
      for (const p of dados.poligonos) {
        const layer = L.polygon(p.aneis, estiloBairro(false));
        if (OFFLINE) layer.bindTooltip(p.nome, { permanent: true, direction: 'center', className: 'rotulo-bairro' });
        else layer.bindTooltip(p.nome, { sticky: true });
        layer.on('click', () => selecionarBairro(p.nome));
        camadaBairros.addLayer(layer);
        state.bairros.set(norm(p.nome), { nome: p.nome, layer, aneis: p.aneis, bounds: layer.getBounds() });
      }
    }
    // pontos (bairros sem polígono no OSM) e bairros dos anúncios sem polígono
    const pontos = (dados && dados.pontos) || [];
    for (const p of pontos) adicionarBairroPonto(p.nome, p.lat, p.lng);
    for (const i of state.imoveis) {
      if (norm(i.cidade) === norm(nome) && !state.bairros.has(norm(i.bairro))) adicionarBairroPonto(i.bairro, i.lat, i.lng);
    }

    const nPol = dados ? dados.poligonos.length : 0;
    $('#status-mapa').textContent = nPol
      ? `${nPol} bairros carregados — clique no mapa para filtrar`
      : (dados ? 'Bairros sem contorno no OSM: use os pontos ou a lista' : 'Não foi possível carregar os contornos dos bairros (usando bairros dos anúncios)');
    preencherSelectBairros();
    if (state.bairro) destacarBairro(state.bairro);
  }

  function adicionarBairroPonto(nome, lat, lng) {
    if (state.bairros.has(norm(nome))) return;
    const layer = L.circleMarker([lat, lng], { radius: 9, color: '#0f7b6c', weight: 1, fillOpacity: 0.12 });
    layer.bindTooltip(nome, { permanent: false });
    layer.on('click', () => selecionarBairro(nome));
    camadaBairros.addLayer(layer);
    state.bairros.set(norm(nome), { nome, layer, aneis: null, bounds: L.latLngBounds([[lat - 0.006, lng - 0.006], [lat + 0.006, lng + 0.006]]) });
  }

  function preencherSelectBairros() {
    const sel = $('#sel-bairro');
    const nomes = Array.from(state.bairros.values()).map((b) => b.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    sel.innerHTML = '<option value="">Selecione um bairro…</option>' + nomes.map((n) => `<option>${esc(n)}</option>`).join('');
    sel.value = state.bairro || '';
  }

  function destacarBairro(nome) {
    for (const b of state.bairros.values()) {
      const sel = nome && norm(b.nome) === norm(nome);
      if (b.layer.setStyle) b.layer.setStyle(b.aneis ? estiloBairro(sel) : { color: sel ? '#e08a00' : '#0f7b6c', fillOpacity: sel ? 0.35 : 0.12, weight: sel ? 3 : 1 });
      if (sel && b.layer.bringToFront) b.layer.bringToFront();
    }
  }

  function selecionarBairro(nome, { zoom = true } = {}) {
    state.bairro = nome || null;
    destacarBairro(state.bairro);
    $('#chip-bairro').hidden = !state.bairro;
    $('#chip-bairro-nome').textContent = state.bairro || '';
    $('#sel-bairro').value = state.bairro && state.bairros.has(norm(state.bairro)) ? state.bairros.get(norm(state.bairro)).nome : '';
    if (state.bairro && zoom) {
      const b = state.bairros.get(norm(state.bairro));
      if (b) mapa.fitBounds(b.bounds, { padding: [30, 30], maxZoom: 15 });
    }
    aplicarFiltros();
  }

  function renderMarcadores() {
    camadaImoveis.clearLayers();
    state.marcadores.clear();
    for (const i of state.filtrados) {
      const icon = L.divIcon({ className: '', html: `<span class="marcador-preco">${curto(total(i))}</span>`, iconSize: [0, 0] });
      const m = L.marker([i.lat, i.lng], { icon, title: i.titulo, riseOnHover: true });
      m.on('click', () => abrirDetalhe(i.id));
      m.on('mouseover', () => destacarCard(i.id, true));
      m.on('mouseout', () => destacarCard(i.id, false));
      camadaImoveis.addLayer(m);
      state.marcadores.set(i.id, m);
    }
  }
  function destacarCard(id, on) {
    const c = document.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
    if (c) c.classList.toggle('destaque', on);
  }
  function destacarMarcador(id, on) {
    const m = state.marcadores.get(id);
    if (!m) return;
    const el = m.getElement && m.getElement();
    const s = el && el.querySelector('.marcador-preco');
    if (s) s.classList.toggle('ativo', on);
    if (on) m.setZIndexOffset(1000); else m.setZIndexOffset(0);
  }

  // Imobiliárias e corretores cadastrados no OpenStreetMap na área visível
  async function buscarImobiliarias() {
    const b = mapa.getBounds();
    const area = (b.getNorth() - b.getSouth()) * (b.getEast() - b.getWest());
    if (area > 0.08) { toast('Aproxime o mapa (zoom) para buscar imobiliárias na área.'); return; }
    const bbox = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map((n) => n.toFixed(5)).join(',');
    const btn = $('#btn-imobiliarias'); btn.disabled = true; btn.textContent = 'Buscando…';
    try {
      const r = await overpass(`[out:json][timeout:25];(nwr["office"="estate_agent"](${bbox});nwr["shop"="estate_agent"](${bbox}););out center tags;`);
      camadaImob.clearLayers();
      const itens = r.elements.filter((e) => e.tags);
      for (const e of itens) {
        const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
        if (lat == null) continue;
        const t = e.tags;
        const tel = t.phone || t['contact:phone'] || t['contact:mobile'] || '';
        const site = t.website || t['contact:website'] || '';
        const end = [t['addr:street'], t['addr:housenumber'], t['addr:suburb']].filter(Boolean).join(', ');
        const html = `<strong>${esc(t.name || 'Imobiliária')}</strong><br>${end ? esc(end) + '<br>' : ''}
          ${tel ? `<a href="tel:${esc(digitos(tel))}">${esc(tel)}</a><br>` : ''}
          ${site ? `<a href="${esc(site.startsWith('http') ? site : 'https://' + site)}" target="_blank" rel="noopener">Site ↗</a><br>` : ''}
          <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((t.name || 'imobiliária') + ' ' + lat + ',' + lng)}" target="_blank" rel="noopener">Ver no Google Maps ↗</a>`;
        L.marker([lat, lng], { icon: L.divIcon({ className: '', html: '<span class="marcador-imob">🔑</span>', iconSize: [26, 26], iconAnchor: [13, 13] }) })
          .bindPopup(html).addTo(camadaImob);
      }
      toast(itens.length ? `${itens.length} imobiliária(s) encontrada(s) nesta área.` : 'Nenhuma imobiliária cadastrada no OpenStreetMap nesta área. Tente o Google Maps.');
    } catch (e) {
      toast('Não foi possível consultar o OpenStreetMap agora. Tente novamente.');
    } finally { btn.disabled = false; btn.textContent = 'Imobiliárias nesta área'; }
  }

  function atualizarLinkGmaps() {
    const alvo = state.bairro ? `${state.bairro}, ${state.cidade.nome} - ${state.cidade.uf}` : `${state.cidade.nome} - ${state.cidade.uf}`;
    const c = mapa.getCenter();
    $('#link-gmaps').href = `https://www.google.com/maps/search/${encodeURIComponent('imóveis para alugar ' + alvo)}/@${c.lat.toFixed(5)},${c.lng.toFixed(5)},${mapa.getZoom()}z`;
  }

  // ---------- Filtros e lista ----------
  function lerFiltros() {
    return {
      mobiliado: $('#f-mobiliado').value,
      max: +$('#f-max').value || 0,
      quartos: +$('#f-quartos').value,
      vagas: +$('#f-vagas').value,
      pets: $('#f-pets').checked,
      acessivel: $('#f-acessivel').checked,
      venda: $('#f-venda').checked,
      ordem: $('#f-ordem').value
    };
  }

  function aplicarFiltros() {
    const f = lerFiltros();
    const t = norm(state.texto);
    const cidade = norm(state.cidade.nome);
    const bairroSel = state.bairro && state.bairros.get(norm(state.bairro));
    let r = state.imoveis.filter((i) => {
      if (norm(i.cidade) !== cidade) return false;
      if (state.soFavoritos && !state.favoritos.has(i.id)) return false;
      if (state.tipos.size && !state.tipos.has(i.tipo)) return false;
      if (f.mobiliado && i.mobiliado !== f.mobiliado) return false;
      if (f.max && total(i) > f.max) return false;
      if (f.quartos && i.quartos < f.quartos) return false;
      if (f.vagas && i.vagas < f.vagas) return false;
      if (f.pets && !i.pets) return false;
      if (f.acessivel && !i.acessivel) return false;
      if (f.venda && !i.aceitaVenda) return false;
      if (state.bairro) {
        const porNome = norm(i.bairro) === norm(state.bairro);
        const porArea = bairroSel && bairroSel.aneis && bairroSel.bounds.contains([i.lat, i.lng]) && bairroSel.aneis.some((a) => pontoNoAnel(i.lat, i.lng, a));
        if (!porNome && !porArea) return false;
      }
      if (t && !norm(`${i.titulo} ${i.rua} ${i.bairro} ${i.cep} ${i.descricao}`).includes(t)) return false;
      return true;
    });
    const ord = {
      recentes: (a, b) => (b.publicadoEm || '').localeCompare(a.publicadoEm || ''),
      menor: (a, b) => total(a) - total(b),
      maior: (a, b) => total(b) - total(a),
      m2: (a, b) => a.aluguel / a.area - b.aluguel / b.area,
      area: (a, b) => b.area - a.area
    }[f.ordem];
    r.sort(ord);
    state.filtrados = r;
    renderLista();
    renderMarcadores();
    atualizarLinkGmaps();
  }

  function renderLista() {
    const el = $('#lista');
    const n = state.filtrados.length;
    const partes = [`${n} imóve${n === 1 ? 'l' : 'is'} para alugar em ${state.cidade.nome}`];
    if (state.texto) partes.push(`com “${state.texto}”`);
    if (state.soFavoritos) partes.push('(favoritos)');
    $('#status-resultados').textContent = partes.join(' ');
    if (!n) {
      el.innerHTML = `<div class="vazio"><p><strong>Nenhum imóvel encontrado com esses filtros.</strong></p>
        <p>Tente remover filtros, escolher outro bairro ou
        <a href="${$('#link-gmaps').href}" target="_blank" rel="noopener">procurar no Google Maps ↗</a>.</p></div>`;
      return;
    }
    el.innerHTML = state.filtrados.map(card).join('');
  }

  function card(i) {
    const fav = state.favoritos.has(i.id);
    const wa = linkWhats(i);
    return `<article class="card" data-id="${esc(i.id)}" tabindex="0" aria-label="${esc(i.titulo)}">
      <div class="card-capa" style="background:linear-gradient(135deg, ${CORES[i.tipo] || '#555'}, #1d2733)">
        <span aria-hidden="true">${ICONES[i.tipo] || '🏠'}</span>
        <div class="selos">
          <span class="selo">${esc(i.tipo)}</span>
          <span class="selo">${esc(i.mobiliado)}</span>
          ${i.aceitaVenda ? '<span class="selo">Também à venda</span>' : ''}
          ${i.exemplo ? '' : '<span class="selo">Seu anúncio</span>'}
        </div>
        <button class="fav ${fav ? 'on' : ''}" data-fav="${esc(i.id)}" aria-label="${fav ? 'Remover dos' : 'Adicionar aos'} favoritos">${fav ? '♥' : '♡'}</button>
      </div>
      <div class="card-corpo">
        <div class="card-preco">${brl(i.aluguel)} <small>/mês</small></div>
        <div class="card-sub">Total ${brl(total(i))} (cond. ${brl(i.condominio)} + IPTU ${brl(i.iptu)})</div>
        <div class="card-titulo">${esc(i.titulo)}</div>
        <div class="card-sub">${esc(i.rua)} — ${esc(i.bairro)} · CEP ${esc(i.cep)}</div>
        <div class="card-info">
          <span>📐 ${i.area} m²</span>
          <span>🛏 ${i.quartos || 'Studio'}${i.quartos ? ' qto' : ''}</span>
          <span>🚿 ${i.banheiros}</span>
          <span>🚗 ${i.vagas}</span>
          ${i.pets ? '<span>🐾 Pets</span>' : ''}
          ${i.acessivel ? '<span>♿ Acessível</span>' : ''}
        </div>
        <div class="card-contato">
          <a class="btn" href="${wa}" target="_blank" rel="noopener" data-parar>WhatsApp</a>
          <a class="btn" href="tel:+55${digitos(i.proprietario.telefone)}" data-parar>Ligar</a>
          <button class="btn btn-primario" type="button">Detalhes</button>
        </div>
      </div>
    </article>`;
  }

  function linkWhats(i) {
    const msg = `Olá, ${i.proprietario.nome.split(' ')[0]}! Vi o anúncio "${i.titulo}" (${i.rua}, ${i.bairro}) no Busca Lar e gostaria de mais informações.`;
    return `https://wa.me/55${digitos(i.proprietario.telefone)}?text=${encodeURIComponent(msg)}`;
  }

  // ---------- Detalhe do imóvel ----------
  function abrirDetalhe(id) {
    const i = state.imoveis.find((x) => x.id === id);
    if (!i) return;
    const venda = i.venda || 0;
    const rent = venda ? ((i.aluguel * 12) / venda) * 100 : 0;
    const gmaps = `https://www.google.com/maps/search/?api=1&query=${i.lat},${i.lng}`;
    const street = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${i.lat},${i.lng}`;
    $('#detalhe-conteudo').innerHTML = `
      <header class="dlg-topo"><h2>${esc(i.titulo)}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></header>
      <div class="dlg-corpo">
        ${i.exemplo ? '<p class="aviso">Anúncio de demonstração: dados e contatos fictícios.</p>' : ''}
        <p style="margin:0">${esc(i.rua)}${i.numero ? ', ' + esc(i.numero) : ''} — ${esc(i.bairro)}, ${esc(i.cidade)}/${esc(i.uf)} · CEP ${esc(i.cep)}<br>
          <a href="${gmaps}" target="_blank" rel="noopener">Ver no Google Maps ↗</a> ·
          <a href="${street}" target="_blank" rel="noopener">Street View ↗</a></p>

        <div class="det-precos">
          <div><span>Aluguel</span><strong>${brl(i.aluguel)}</strong></div>
          <div><span>Condomínio</span><strong>${brl(i.condominio)}</strong></div>
          <div><span>IPTU (mensal)</span><strong>${brl(i.iptu)}</strong></div>
          <div class="total"><span>Total mensal</span><strong>${brl(total(i))}</strong></div>
          <div><span>Aluguel por m²</span><strong>${brl(i.aluguel / i.area)}</strong></div>
        </div>

        <section class="contato-box">
          <strong>Contato do proprietário</strong>
          <div>${esc(i.proprietario.nome)} · ${esc(i.proprietario.telefone)}${i.proprietario.email ? ' · ' + esc(i.proprietario.email) : ''}</div>
          <div class="botoes">
            <a class="btn btn-primario" href="${linkWhats(i)}" target="_blank" rel="noopener">WhatsApp</a>
            <a class="btn" href="tel:+55${digitos(i.proprietario.telefone)}">Ligar</a>
            ${i.proprietario.email ? `<a class="btn" href="mailto:${esc(i.proprietario.email)}?subject=${encodeURIComponent('Interesse: ' + i.titulo)}">E-mail</a>` : ''}
          </div>
        </section>

        <section class="det-secao">
          <h3>Características</h3>
          <table class="tabela"><tbody>
            <tr><td>Tipo</td><td>${esc(i.tipo)}</td></tr>
            <tr><td>Mobília</td><td>${esc(i.mobiliado)}</td></tr>
            <tr><td>Área útil</td><td>${i.area} m²</td></tr>
            <tr><td>Quartos / suítes</td><td>${i.quartos} / ${i.suites || 0}</td></tr>
            <tr><td>Banheiros</td><td>${i.banheiros}</td></tr>
            <tr><td>Vagas de garagem</td><td>${i.vagas}</td></tr>
            ${i.andar ? `<tr><td>Andar</td><td>${i.andar}º</td></tr>` : ''}
            <tr><td>Ano de construção</td><td>${i.anoConstrucao || '—'}</td></tr>
            <tr><td>Aceita pets</td><td>${i.pets ? 'Sim' : 'Não'}</td></tr>
            <tr><td>Acessibilidade</td><td>${i.acessivel ? 'Sim (mobilidade reduzida)' : 'Não informado'}</td></tr>
            <tr><td>Garantias aceitas</td><td>${esc((i.garantias || []).join(', ') || 'A combinar')}</td></tr>
          </tbody></table>
          ${(i.comodidades || []).length ? `<div class="tags" style="margin-top:10px">${i.comodidades.map((c) => `<span class="tag">${esc(c)}</span>`).join('')}</div>` : ''}
          ${i.descricao ? `<p>${esc(i.descricao)}</p>` : ''}
        </section>

        <section class="det-secao">
          <h3>Dados para compra e venda</h3>
          <table class="tabela"><tbody>
            <tr><td>Disponível para venda</td><td>${i.aceitaVenda ? 'Sim' : 'Não (somente locação)'}</td></tr>
            <tr><td>${i.aceitaVenda ? 'Valor de venda' : 'Valor de mercado estimado'}</td><td>${venda ? brl(venda) : '—'}</td></tr>
            <tr><td>Preço por m²</td><td>${venda ? brl(venda / i.area) : '—'}</td></tr>
            <tr><td>Rentabilidade bruta do aluguel</td><td>${rent ? rent.toFixed(2).replace('.', ',') + '% ao ano' : '—'}</td></tr>
            <tr><td>Aceita financiamento</td><td>${i.aceitaFinanciamento ? 'Sim' : 'Não'}</td></tr>
            <tr><td>Documentação</td><td>${esc(i.documentacao || '—')}</td></tr>
            <tr><td>Matrícula</td><td>${esc(i.matricula || 'Solicitar ao proprietário')}</td></tr>
            <tr><td>IPTU anual</td><td>${brl(i.iptu * 12)}</td></tr>
          </tbody></table>
        </section>

        ${venda ? simuladorHTML(venda) : ''}

        <p class="aviso">Antes de fechar negócio: peça a matrícula atualizada (até 30 dias), certidões negativas do proprietário e do imóvel, débitos de IPTU e condomínio e, na locação, faça a vistoria de entrada com fotos.</p>
      </div>`;
    const dlg = $('#dlg-detalhe');
    dlg.showModal();
    if (venda) ligarSimulador(venda);
  }

  function simuladorHTML(venda) {
    return `<section class="det-secao">
      <h3>Simulador de custos de compra</h3>
      <div class="simulador">
        <label>Valor do imóvel (R$)<input id="sim-valor" type="number" value="${venda}" step="1000"></label>
        <label>Entrada (%)<input id="sim-entrada" type="number" value="20" min="0" max="100"></label>
        <label>ITBI (%)<input id="sim-itbi" type="number" value="2.7" step="0.1"></label>
        <label>Juros (% a.a.)<input id="sim-juros" type="number" value="11.5" step="0.1"></label>
        <label>Prazo (anos)<input id="sim-prazo" type="number" value="30" min="1" max="35"></label>
      </div>
      <div id="sim-resultado" class="det-precos sim-resultado"></div>
      <p class="ajuda">Estimativa: ITBI conforme alíquota do município; escritura e registro ≈ 1,5%; 1ª parcela pelo sistema SAC. Confirme com o banco e o cartório.</p>
    </section>`;
  }
  function ligarSimulador() {
    const calc = () => {
      const v = +$('#sim-valor').value || 0;
      const ent = v * (+$('#sim-entrada').value || 0) / 100;
      const itbi = v * (+$('#sim-itbi').value || 0) / 100;
      const cart = v * 0.015;
      const fin = Math.max(0, v - ent);
      const n = (+$('#sim-prazo').value || 30) * 12;
      const jm = Math.pow(1 + (+$('#sim-juros').value || 0) / 100, 1 / 12) - 1;
      const p1 = fin / n + fin * jm;
      $('#sim-resultado').innerHTML = `
        <div><span>Entrada</span><strong>${brl(ent)}</strong></div>
        <div><span>ITBI</span><strong>${brl(itbi)}</strong></div>
        <div><span>Escritura + registro</span><strong>${brl(cart)}</strong></div>
        <div class="total"><span>Dinheiro na mão</span><strong>${brl(ent + itbi + cart)}</strong></div>
        <div><span>Financiado</span><strong>${brl(fin)}</strong></div>
        <div><span>1ª parcela (SAC)</span><strong>${brl(p1)}</strong></div>`;
    };
    $$('.simulador input').forEach((inp) => inp.addEventListener('input', calc));
    calc();
  }

  // ---------- Busca ----------
  async function buscar(q) {
    q = q.trim();
    state.texto = '';
    if (marcadorBusca) { mapa.removeLayer(marcadorBusca); marcadorBusca = null; }
    if (!q) { selecionarBairro(null, { zoom: false }); return; }

    // 1) CEP (referência postal)
    if (/^\d{5}-?\d{3}$/.test(q)) {
      try {
        const d = await buscarCEP(q);
        if (norm(d.localidade) !== norm(state.cidade.nome) || d.uf !== state.cidade.uf) {
          await trocarCidade(d.localidade, d.uf, { silencioso: true });
        }
        const pos = await geocodificar(`${d.logradouro ? d.logradouro + ', ' : ''}${d.bairro ? d.bairro + ', ' : ''}${d.localidade} - ${d.uf}, Brasil`).catch(() => null)
          || (d.bairro && await geocodificar(`${d.bairro}, ${d.localidade} - ${d.uf}`).catch(() => null));
        let bairro = d.bairro;
        if (pos) {
          marcadorBusca = L.marker([pos.lat, pos.lng]).bindPopup(`<strong>CEP ${esc(d.cep)}</strong><br>${esc(d.logradouro || '')}<br>${esc(d.bairro || '')} — ${esc(d.localidade)}/${esc(d.uf)}`).addTo(mapa).openPopup();
          bairro = bairroDoPonto(pos.lat, pos.lng) || bairro;
          mapa.setView([pos.lat, pos.lng], 15);
        }
        if (bairro) selecionarBairro(bairro, { zoom: !pos });
        toast(`CEP ${d.cep}: ${d.logradouro || 'logradouro geral'}, ${d.bairro || '—'} — ${d.localidade}/${d.uf}`);
      } catch (e) {
        toast(/HTTP|fetch|network/i.test(e.message) ? 'Não foi possível consultar o CEP agora.' : e.message, 5000);
      }
      return;
    }

    // 2) Nome de bairro
    const nq = norm(q);
    const nomesBairro = new Set([...state.bairros.values()].map((b) => b.nome).concat(state.imoveis.map((i) => i.bairro)));
    let achado = [...nomesBairro].find((n) => norm(n) === nq) || [...nomesBairro].find((n) => norm(n).startsWith(nq) && nq.length >= 3);
    if (achado) { selecionarBairro(achado); return; }

    // 3) Texto livre (rua, ponto de referência): filtra anúncios e centraliza o mapa
    state.texto = q;
    selecionarBairro(null, { zoom: false });
    try {
      const pos = await geocodificar(`${q}, ${state.cidade.nome} - ${state.cidade.uf}, Brasil`);
      if (pos) {
        marcadorBusca = L.marker([pos.lat, pos.lng]).bindPopup(esc(pos.nome)).addTo(mapa);
        mapa.setView([pos.lat, pos.lng], 15);
        if (!state.filtrados.length) {
          // nada pelo texto: mostra o bairro onde fica o local encontrado
          const b = bairroDoPonto(pos.lat, pos.lng);
          state.texto = '';
          if (b) { selecionarBairro(b, { zoom: false }); toast(`Mostrando imóveis no bairro ${b}, onde fica “${q}”.`); }
          else aplicarFiltros();
        }
      }
    } catch { /* geocodificação indisponível: mantém só o filtro textual */ }
  }

  async function trocarCidade(nome, uf, { silencioso = false } = {}) {
    nome = (nome || '').trim(); uf = (uf || '').toUpperCase();
    if (!nome) return;
    try {
      const pos = await geocodificar(`${nome}, ${window.UFS[uf] || uf}, Brasil`);
      if (!pos) { toast('Cidade não encontrada.'); return; }
      state.cidade = { nome, uf, lat: pos.lat, lng: pos.lng };
    } catch {
      if (!silencioso) toast('Não foi possível localizar a cidade agora.');
      return;
    }
    $('#cidade-nome').value = nome; $('#cidade-uf').value = uf;
    state.bairro = null; state.texto = '';
    $('#chip-bairro').hidden = true;
    camadaImob.clearLayers();
    mapa.setView([state.cidade.lat, state.cidade.lng], 12);
    aplicarFiltros();
    await carregarBairros();
  }

  // ---------- Anunciar ----------
  function iniciarFormulario() {
    const form = $('#form-anunciar');
    $('#anuncio-tipo').innerHTML = window.TIPOS.map((t) => `<option>${t}</option>`).join('');
    const cep = form.elements.cep;
    cep.addEventListener('input', debounce(async () => {
      let v = digitos(cep.value).slice(0, 8);
      cep.value = v.length > 5 ? v.slice(0, 5) + '-' + v.slice(5) : v;
      if (v.length !== 8) return;
      $('#cep-status').textContent = 'Consultando CEP…';
      try {
        const d = await buscarCEP(v);
        form.elements.rua.value = d.logradouro || form.elements.rua.value;
        form.elements.bairro.value = d.bairro || form.elements.bairro.value;
        form.elements.cidade.value = d.localidade;
        form.elements.uf.value = d.uf;
        $('#cep-status').textContent = `Endereço encontrado: ${d.logradouro || '—'}, ${d.bairro || '—'} — ${d.localidade}/${d.uf}`;
        form.elements.numero.focus();
      } catch (e) {
        $('#cep-status').textContent = e.message === 'CEP não encontrado' ? 'CEP não encontrado — preencha o endereço manualmente.' : 'Serviço de CEP indisponível — preencha manualmente.';
      }
    }, 300));

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = form.elements;
      const btn = $('#btn-publicar'); btn.disabled = true; btn.textContent = 'Localizando endereço…';
      const end = `${f.rua.value}${f.numero.value ? ', ' + f.numero.value : ''}, ${f.bairro.value}, ${f.cidade.value} - ${f.uf.value}, Brasil`;
      let pos = await geocodificar(end).catch(() => null);
      if (!pos) pos = await geocodificar(`${f.bairro.value}, ${f.cidade.value} - ${f.uf.value}, Brasil`).catch(() => null);
      if (!pos) {
        const b = state.bairros.get(norm(f.bairro.value));
        const c = b ? b.bounds.getCenter() : mapa.getCenter();
        pos = { lat: c.lat, lng: c.lng };
      }
      const n = (k) => +f[k].value || 0;
      const tipo = f.tipo.value;
      const anuncio = {
        id: 'u-' + Date.now(),
        titulo: `${tipo}${n('quartos') ? ` ${n('quartos')} quarto${n('quartos') > 1 ? 's' : ''}` : ''} no ${f.bairro.value}`,
        tipo, mobiliado: f.mobiliado.value, acessivel: f.acessivel.checked,
        cidade: f.cidade.value.trim(), uf: f.uf.value.trim().toUpperCase(), bairro: f.bairro.value.trim(),
        rua: f.rua.value.trim(), numero: f.numero.value.trim(), cep: f.cep.value,
        lat: pos.lat, lng: pos.lng,
        aluguel: n('aluguel'), condominio: n('condominio'), iptu: n('iptu'), venda: n('venda'),
        area: n('area') || 1, quartos: n('quartos'), suites: n('suites'), banheiros: n('banheiros') || 1, vagas: n('vagas'),
        pets: f.pets.checked, anoConstrucao: n('anoConstrucao') || null,
        aceitaVenda: f.aceitaVenda.checked, aceitaFinanciamento: f.aceitaFinanciamento.checked,
        documentacao: f.documentacao.value, matricula: '', garantias: [], comodidades: [],
        proprietario: { nome: f.nome.value.trim(), telefone: f.telefone.value.trim(), email: f.email.value.trim() },
        descricao: f.descricao.value.trim(),
        publicadoEm: new Date().toISOString().slice(0, 10)
      };
      const meus = lsGet(LS.anuncios, []);
      meus.push(anuncio);
      if (!lsSet(LS.anuncios, meus)) toast('Não foi possível salvar no navegador (armazenamento bloqueado).');
      state.imoveis.push(anuncio);
      btn.disabled = false; btn.textContent = 'Publicar anúncio';
      $('#dlg-anunciar').close();
      form.reset();
      if (norm(anuncio.cidade) !== norm(state.cidade.nome)) await trocarCidade(anuncio.cidade, anuncio.uf);
      if (!state.bairros.has(norm(anuncio.bairro))) { adicionarBairroPonto(anuncio.bairro, anuncio.lat, anuncio.lng); preencherSelectBairros(); }
      limparFiltros(anuncio.bairro);
      mapa.setView([anuncio.lat, anuncio.lng], 16);
      toast('Anúncio publicado!');
    });
  }

  // ---------- Eventos ----------
  function ligarEventos() {
    // chips de tipo
    $('#filtro-tipos').innerHTML = `<button type="button" class="tipo-chip" data-tipo="" aria-pressed="true">Todos</button>` +
      window.TIPOS.map((t) => `<button type="button" class="tipo-chip" data-tipo="${esc(t)}" aria-pressed="false">${ICONES[t]} ${esc(t)}</button>`).join('');
    $('#filtro-tipos').addEventListener('click', (e) => {
      const b = e.target.closest('.tipo-chip'); if (!b) return;
      const t = b.dataset.tipo;
      if (!t) state.tipos.clear(); else state.tipos.has(t) ? state.tipos.delete(t) : state.tipos.add(t);
      $$('.tipo-chip').forEach((c) => c.setAttribute('aria-pressed', c.dataset.tipo ? String(state.tipos.has(c.dataset.tipo)) : String(!state.tipos.size)));
      aplicarFiltros();
    });

    $$('.linha-filtros select, .linha-filtros input').forEach((el) => el.addEventListener(el.type === 'number' ? 'input' : 'change', debounce(aplicarFiltros, 150)));
    $('#btn-limpar').addEventListener('click', () => limparFiltros());

    $('#form-busca').addEventListener('submit', (e) => { e.preventDefault(); buscar($('#q').value); mostrarVista('lista', true); });
    $('#q').addEventListener('search', () => { if (!$('#q').value) buscar(''); });
    $('#btn-limpar-bairro').addEventListener('click', () => selecionarBairro(null, { zoom: false }));
    $('#sel-bairro').addEventListener('change', (e) => selecionarBairro(e.target.value || null));
    $('#btn-imobiliarias').addEventListener('click', buscarImobiliarias);

    if (OFFLINE) {
      $('.cidade').hidden = true;
      $('#btn-imobiliarias').hidden = true;
      $('.dica-mapa').textContent = 'Demonstração: mapa esquemático dos bairros. Clique em um bairro para filtrar.';
    }
    $('#cidade-uf').innerHTML =Object.keys(window.UFS).map((u) => `<option>${u}</option>`).join('');
    $('#cidade-uf').value = state.cidade.uf;
    $('#btn-cidade').addEventListener('click', () => trocarCidade($('#cidade-nome').value, $('#cidade-uf').value));
    $('#cidade-nome').addEventListener('keydown', (e) => { if (e.key === 'Enter') trocarCidade($('#cidade-nome').value, $('#cidade-uf').value); });

    $('#btn-favoritos').addEventListener('click', (e) => {
      state.soFavoritos = !state.soFavoritos;
      e.currentTarget.setAttribute('aria-pressed', String(state.soFavoritos));
      aplicarFiltros();
    });
    $('#btn-anunciar').addEventListener('click', () => {
      const f = $('#form-anunciar').elements;
      if (!f.cidade.value) { f.cidade.value = state.cidade.nome; f.uf.value = state.cidade.uf; }
      if (!f.bairro.value && state.bairro) f.bairro.value = state.bairro;
      $('#dlg-anunciar').showModal();
    });

    // lista: clique em card / favorito
    const lista = $('#lista');
    lista.addEventListener('click', (e) => {
      const fav = e.target.closest('[data-fav]');
      if (fav) { e.stopPropagation(); alternarFavorito(fav.dataset.fav); return; }
      if (e.target.closest('[data-parar]')) return;
      const c = e.target.closest('.card'); if (c) abrirDetalhe(c.dataset.id);
    });
    lista.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('card')) abrirDetalhe(e.target.dataset.id); });
    lista.addEventListener('mouseover', (e) => { const c = e.target.closest('.card'); if (c) destacarMarcador(c.dataset.id, true); });
    lista.addEventListener('mouseout', (e) => { const c = e.target.closest('.card'); if (c && !c.contains(e.relatedTarget)) destacarMarcador(c.dataset.id, false); });

    // diálogos
    $$('.dlg').forEach((d) => {
      d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-fechar]')) d.close(); });
    });

    // alternar lista/mapa (celular)
    $$('.alternar button').forEach((b) => b.addEventListener('click', () => mostrarVista(b.dataset.vista)));
  }

  function limparFiltros(bairro = null) {
    $$('.linha-filtros select').forEach((s) => (s.selectedIndex = 0));
    $$('.linha-filtros input').forEach((i) => (i.type === 'checkbox' ? (i.checked = false) : (i.value = '')));
    state.tipos.clear(); state.texto = ''; state.soFavoritos = false; $('#q').value = '';
    $('#btn-favoritos').setAttribute('aria-pressed', 'false');
    $$('.tipo-chip').forEach((c) => c.setAttribute('aria-pressed', String(!c.dataset.tipo)));
    selecionarBairro(bairro, { zoom: false });
  }

  function mostrarVista(v, soSeMobile = false) {
    if (soSeMobile && window.innerWidth > 900) return;
    $('.conteudo').dataset.vista = v;
    $$('.alternar button').forEach((b) => b.classList.toggle('ativo', b.dataset.vista === v));
    if (v === 'mapa') setTimeout(() => { mapa.invalidateSize(); if (window.innerWidth <= 900) $('.barra-status').scrollIntoView({ block: 'start' }); }, 50);
  }

  function alternarFavorito(id) {
    state.favoritos.has(id) ? state.favoritos.delete(id) : state.favoritos.add(id);
    lsSet(LS.favoritos, [...state.favoritos]);
    $('#qtd-fav').textContent = state.favoritos.size;
    aplicarFiltros();
  }

  // ---------- Início ----------
  function iniciar() {
    state.imoveis = [...window.IMOVEIS_EXEMPLO, ...lsGet(LS.anuncios, [])];
    $('#qtd-fav').textContent = state.favoritos.size;
    iniciarMapa();
    ligarEventos();
    iniciarFormulario();
    aplicarFiltros();
    carregarBairros();
    window.addEventListener('resize', debounce(() => mapa.invalidateSize(), 200));
  }

  if (window.L) iniciar();
  else document.addEventListener('DOMContentLoaded', () => {
    if (!window.L) { document.getElementById('lista').innerHTML = '<div class="vazio">Não foi possível carregar o mapa. Verifique sua conexão.</div>'; return; }
    iniciar();
  });
})();
