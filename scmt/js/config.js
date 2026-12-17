// SCMT — configuração do banco de dados.
// Deixe em branco para usar o banco LOCAL (IndexedDB do navegador: implantação, teste e treinamento).
// Para o banco COMPARTILHADO multiusuário, crie um projeto Supabase, execute sql/schema.sql e preencha:
window.SCMT_CONFIG = {
  supabaseUrl: '',      // ex.: 'https://abcdefgh.supabase.co'
  supabaseAnonKey: '',  // chave pública "anon" (nunca a service_role)
};
