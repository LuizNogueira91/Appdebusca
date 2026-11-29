/* Dados de exemplo (fictícios) para demonstração.
 * Em produção, substitua por uma API própria (ver README).
 * Telefones e e-mails abaixo são FICTÍCIOS. */
window.CIDADE_PADRAO = { nome: 'Curitiba', uf: 'PR', lat: -25.4284, lng: -49.2733 };

window.UFS = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará',
  DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão',
  MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará',
  PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro',
  RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima',
  SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins'
};

window.TIPOS = ['Apartamento', 'Casa', 'Casa em condomínio', 'Sobrado', 'Kitnet', 'Studio', 'Cobertura', 'Loft'];

window.IMOVEIS_EXEMPLO = (function () {
  // gerador pseudoaleatório determinístico (mesmos dados a cada carregamento)
  let seed = 20261129;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const round = (v, step) => Math.round(v / step) * step;

  const bairros = [
    { nome: 'Batel', lat: -25.4425, lng: -49.2905, cep: '80420', tier: 1.6, ruas: ['Av. do Batel', 'R. Comendador Araújo', 'R. Bispo Dom José'] },
    { nome: 'Centro', lat: -25.4300, lng: -49.2713, cep: '80010', tier: 1.0, ruas: ['R. XV de Novembro', 'R. Marechal Deodoro', 'R. Emiliano Perneta'] },
    { nome: 'Água Verde', lat: -25.4530, lng: -49.2835, cep: '80240', tier: 1.35, ruas: ['Av. República Argentina', 'R. Guilherme Pugsley', 'Av. Água Verde'] },
    { nome: 'Bigorrilho', lat: -25.4370, lng: -49.2985, cep: '80730', tier: 1.5, ruas: ['R. Padre Anchieta', 'R. Martim Afonso', 'R. Gal. Mário Tourinho'] },
    { nome: 'Cabral', lat: -25.4080, lng: -49.2560, cep: '80035', tier: 1.3, ruas: ['R. Bom Jesus', 'R. Augusto Stresser', 'R. Holanda'] },
    { nome: 'Portão', lat: -25.4740, lng: -49.2970, cep: '80320', tier: 1.05, ruas: ['Av. República Argentina', 'R. João Bettega', 'R. Carlos Klemtz'] },
    { nome: 'Santa Felicidade', lat: -25.4010, lng: -49.3330, cep: '82015', tier: 1.1, ruas: ['Av. Manoel Ribas', 'R. Via Vêneto', 'R. Itália'] },
    { nome: 'Mossunguê', lat: -25.4440, lng: -49.3340, cep: '81200', tier: 1.55, ruas: ['R. Prof. Pedro Viriato P. de Souza', 'R. Monsenhor Ivo Zanlorenzi', 'R. Eduardo Sprada'] },
    { nome: 'Cristo Rei', lat: -25.4350, lng: -49.2440, cep: '80050', tier: 1.15, ruas: ['R. Itupava', 'R. Fernando Amaro', 'Av. Sete de Setembro'] },
    { nome: 'Juvevê', lat: -25.4180, lng: -49.2590, cep: '80030', tier: 1.3, ruas: ['R. Pe. Agostinho', 'Av. João Gualberto', 'R. Alberto Folloni'] },
    { nome: 'Bacacheri', lat: -25.3960, lng: -49.2380, cep: '82510', tier: 1.0, ruas: ['R. Rio Grande do Norte', 'R. Marechal Mallet', 'R. Costa Rica'] },
    { nome: 'Boa Vista', lat: -25.3860, lng: -49.2520, cep: '82540', tier: 0.95, ruas: ['Av. Paraná', 'R. Fernando de Noronha', 'R. Nilo Peçanha'] },
    { nome: 'Rebouças', lat: -25.4450, lng: -49.2650, cep: '80230', tier: 1.15, ruas: ['Av. Getúlio Vargas', 'R. Brigadeiro Franco', 'R. Engenheiros Rebouças'] },
    { nome: 'Hugo Lange', lat: -25.4170, lng: -49.2430, cep: '80040', tier: 1.25, ruas: ['R. Mamoré', 'R. Jacarezinho', 'R. Prof. Brasílio Ovídio da Costa'] },
    { nome: 'Campo Comprido', lat: -25.4470, lng: -49.3480, cep: '81220', tier: 1.1, ruas: ['R. Monsenhor Ivo Zanlorenzi', 'R. Raul Pompéia', 'R. Pedro Gusso'] },
    { nome: 'Alto da XV', lat: -25.4270, lng: -49.2480, cep: '80045', tier: 1.2, ruas: ['R. XV de Novembro', 'R. Dr. Alexandre Gutierrez', 'R. Itupava'] },
    { nome: 'Mercês', lat: -25.4230, lng: -49.2960, cep: '80410', tier: 1.2, ruas: ['R. Desembargador Motta', 'Av. Manoel Ribas', 'R. Bruno Filgueira'] },
    { nome: 'Seminário', lat: -25.4560, lng: -49.3040, cep: '80310', tier: 1.25, ruas: ['R. Lodovico Geronazzo', 'R. Ângelo Sampaio', 'R. Ébano Pereira'] },
    { nome: 'Jardim Botânico', lat: -25.4410, lng: -49.2380, cep: '80210', tier: 1.1, ruas: ['R. Ubaldino do Amaral', 'Av. Pref. Lothário Meissner', 'R. Eng. Ostoja Roguski'] },
    { nome: 'Boqueirão', lat: -25.5080, lng: -49.2440, cep: '81650', tier: 0.8, ruas: ['R. Maestro Carlos Frank', 'Av. Marechal Floriano Peixoto', 'R. Prof. Nivaldo Braga'] },
    { nome: 'Xaxim', lat: -25.5070, lng: -49.2650, cep: '81810', tier: 0.8, ruas: ['R. Francisco Derosso', 'R. Omílio Monteiro Soares', 'R. Waldemar Kost'] },
    { nome: 'Cajuru', lat: -25.4590, lng: -49.2140, cep: '82900', tier: 0.8, ruas: ['Av. Pres. Affonso Camargo', 'R. Benjamin Lins', 'R. Trajano Reis'] }
  ];

  // perfil de cada tipo: área (m²), quartos, fator de preço, se tem condomínio
  const perfil = {
    'Apartamento':        { area: [50, 130], q: [1, 3], f: 1.0, cond: 8 },
    'Casa':               { area: [90, 220], q: [2, 4], f: 0.85, cond: 0 },
    'Casa em condomínio': { area: [120, 280], q: [3, 4], f: 1.05, cond: 4 },
    'Sobrado':            { area: [100, 200], q: [2, 4], f: 0.9, cond: 0 },
    'Kitnet':             { area: [22, 35], q: [0, 0], f: 1.15, cond: 8 },
    'Studio':             { area: [25, 42], q: [0, 1], f: 1.15, cond: 10 },
    'Cobertura':          { area: [150, 300], q: [3, 4], f: 1.1, cond: 9 },
    'Loft':               { area: [45, 80], q: [1, 1], f: 1.15, cond: 10 }
  };

  const nomes = ['Ana Paula Ribeiro', 'Carlos Eduardo Lima', 'Mariana Costa', 'João Pedro Alves', 'Fernanda Souza', 'Ricardo Mendes', 'Juliana Martins', 'Paulo Henrique Rocha', 'Beatriz Fernandes', 'Rafael Gomes', 'Camila Barbosa', 'Luciana Teixeira', 'Marcos Vieira', 'Patrícia Moreira', 'Gustavo Cardoso', 'Sandra Oliveira'];
  const comodidadesPool = ['Portaria 24h', 'Academia', 'Piscina', 'Churrasqueira', 'Salão de festas', 'Elevador', 'Sacada com churrasqueira', 'Ar-condicionado', 'Aquecimento a gás', 'Quintal', 'Jardim', 'Playground', 'Bicicletário', 'Lavanderia', 'Armários planejados', 'Energia solar', 'Coworking', 'Pet place'];
  const garantiasPool = ['Fiador', 'Seguro fiança', 'Caução (3 meses)', 'Título de capitalização', 'Garantia digital (fintech)'];

  const lista = [];
  for (let i = 0; i < 56; i++) {
    const b = bairros[i % bairros.length];
    const tipo = i < 8 ? window.TIPOS[i] : pick(window.TIPOS);
    const p = perfil[tipo];
    const area = between(p.area[0], p.area[1]);
    const quartos = between(p.q[0], p.q[1]);
    const temPredio = p.cond > 0 && tipo !== 'Casa em condomínio';
    const mobRoll = rnd();
    const mobiliado = (tipo === 'Kitnet' || tipo === 'Studio' || tipo === 'Loft') ? (mobRoll < 0.65 ? 'Mobiliado' : mobRoll < 0.85 ? 'Semimobiliado' : 'Sem mobília')
      : (mobRoll < 0.22 ? 'Mobiliado' : mobRoll < 0.45 ? 'Semimobiliado' : 'Sem mobília');
    const mobFator = mobiliado === 'Mobiliado' ? 1.18 : mobiliado === 'Semimobiliado' ? 1.07 : 1;
    const aluguel = round(area * 32 * p.f * b.tier * mobFator * (0.88 + rnd() * 0.24), 50);
    const venda = round(area * 9500 * b.tier * (tipo === 'Kitnet' || tipo === 'Studio' ? 1.15 : 1) * (0.88 + rnd() * 0.24), 5000);
    const condominio = p.cond ? round(area * p.cond * (0.85 + rnd() * 0.3), 10) : 0;
    const iptu = round((venda * 0.0055) / 12, 5);
    const ano = between(1985, 2024);
    const comodidades = [];
    const nCom = between(2, 6);
    while (comodidades.length < nCom) { const c = pick(comodidadesPool); if (!comodidades.includes(c)) comodidades.push(c); }
    const garantias = garantiasPool.filter(() => rnd() < 0.5);
    if (!garantias.length) garantias.push('Seguro fiança');
    const nome = nomes[i % nomes.length];
    const rua = pick(b.ruas);
    const docRoll = rnd();

    lista.push({
      id: 'ex-' + (i + 1),
      exemplo: true,
      titulo: `${tipo}${quartos ? ` ${quartos} quarto${quartos > 1 ? 's' : ''}` : ''} no ${b.nome}`,
      tipo,
      mobiliado,
      acessivel: temPredio ? rnd() < 0.55 : rnd() < 0.2,
      cidade: 'Curitiba', uf: 'PR',
      bairro: b.nome,
      rua,
      cep: `${b.cep}-${String(between(0, 999)).padStart(3, '0')}`,
      lat: b.lat + (rnd() - 0.5) * 0.012,
      lng: b.lng + (rnd() - 0.5) * 0.012,
      aluguel, condominio, iptu, venda,
      area, quartos,
      suites: quartos > 1 ? between(0, Math.min(2, quartos - 1)) : 0,
      banheiros: Math.max(1, Math.ceil(quartos * 0.7)),
      vagas: tipo === 'Kitnet' ? between(0, 1) : between(quartos > 2 ? 1 : 0, Math.max(1, quartos - 1)),
      pets: rnd() < 0.6,
      andar: temPredio ? between(1, 18) : null,
      anoConstrucao: ano,
      aceitaFinanciamento: docRoll < 0.85,
      documentacao: docRoll < 0.85 ? 'Regular — matrícula atualizada, sem ônus' : docRoll < 0.95 ? 'Regular — inventário concluído recentemente' : 'Em regularização (averbação de construção pendente)',
      matricula: `${between(1, 9)}º Registro de Imóveis — Matrícula nº ${between(10000, 99999)}`,
      aceitaVenda: rnd() < 0.45,
      garantias,
      comodidades,
      proprietario: {
        nome,
        telefone: `(41) 99999-${String(1000 + i).padStart(4, '0')}`,
        email: nome.split(' ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '.proprietario@exemplo.com'
      },
      descricao: `${tipo} ${mobiliado.toLowerCase()} com ${area} m² em ${rua}, ${b.nome}. Construído em ${ano}. Próximo a comércio, transporte público e serviços.`,
      publicadoEm: new Date(2026, 9, 1 + (i % 55)).toISOString().slice(0, 10)
    });
  }
  return lista;
})();
