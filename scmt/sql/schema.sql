-- =====================================================================
-- SCMT — Sistema de Controle de Materiais de Terceiros | ABF Engenharia
-- Esquema PostgreSQL para Supabase (executar no SQL Editor do projeto)
-- Requisitos: PostgreSQL 15+ (UNIQUE NULLS NOT DISTINCT)
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tabelas
create table if not exists public.usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '', email text unique not null,
  perfil text not null default 'encarregado' check (perfil in ('admin','almoxarife','encarregado','planejamento')),
  ativo boolean not null default false, trocar_senha boolean default false,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.config (
  id uuid primary key default gen_random_uuid(), chave text unique not null, valor jsonb,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(), nome text unique not null, cnpj text, contato text, ativo boolean not null default true,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.ofs (
  id uuid primary key default gen_random_uuid(), cliente_id uuid not null references public.clientes(id),
  numero text not null, descricao text, status text not null default 'ativa',
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1,
  unique (cliente_id, numero));

create table if not exists public.materiais (
  id uuid primary key default gen_random_uuid(), codigo text unique not null, chave text unique not null,
  familia text not null, descricao text not null, atributos jsonb not null default '{}', aco text, unidade_padrao text,
  peso_kg_m numeric, peso_kg_m2 numeric, peso_peca numeric, origem_peso text,
  especial boolean not null default false, status text not null default 'ativo' check (status in ('ativo','aguardando_autorizacao','reprovado','inativo')),
  motivo_especial text, autorizado_por_nome text, autorizado_em timestamptz, retalho_de uuid references public.materiais(id),
  criado_por_nome text, criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.catalogo_dimensoes (
  id uuid primary key default gen_random_uuid(), familia text not null, catalogo text not null, serie text, designacao text not null,
  peso_kg_m numeric, dims jsonb, criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1,
  unique (familia, catalogo, designacao));

create table if not exists public.locais (
  id uuid primary key default gen_random_uuid(), codigo text unique not null, area text, posicao text, prateleira text, descricao text,
  ativo boolean not null default true, criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

-- Saldo por cliente / OF / material / local / corrida (lote) / unidade. Nunca negativo.
create table if not exists public.estoque (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id), of_id uuid references public.ofs(id),
  material_id uuid not null references public.materiais(id), local_id uuid references public.locais(id),
  corrida text, unidade text not null, origem text,
  qtd_fisica numeric not null default 0, qtd_reservada numeric not null default 0, peso_unit_aferido numeric,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1,
  constraint ck_estoque_fisico_nao_negativo check (qtd_fisica >= 0),
  constraint ck_estoque_reserva_nao_negativa check (qtd_reservada >= 0),
  constraint ck_estoque_reserva_ate_fisico check (qtd_reservada <= qtd_fisica),
  constraint uq_estoque_posicao unique nulls not distinct (cliente_id, of_id, material_id, local_id, corrida, unidade));

-- Razão de movimentações (imutável; correções por estorno)
create table if not exists public.movimentos (
  id uuid primary key default gen_random_uuid(), tipo text not null,
  estoque_id uuid not null references public.estoque(id), cliente_id uuid references public.clientes(id), of_id uuid references public.ofs(id),
  material_id uuid references public.materiais(id), local_id uuid references public.locais(id), unidade text,
  qtd numeric not null default 0, peso_kg numeric, d_fisico numeric not null default 0, d_reservado numeric not null default 0,
  documento text, ref_tabela text, ref_id uuid, obs text,
  usuario_id uuid, usuario_nome text, estorno_de uuid references public.movimentos(id), estornado_por uuid references public.movimentos(id),
  idem_key text unique not null, criado_em timestamptz not null default now());
create index if not exists ix_mov_estoque on public.movimentos(estoque_id);
create index if not exists ix_mov_data on public.movimentos(criado_em);

create table if not exists public.recebimentos (
  id uuid primary key default gen_random_uuid(), numero_abf text unique not null,
  cliente_id uuid not null references public.clientes(id), of_id uuid references public.ofs(id),
  data_hora timestamptz not null, romaneio_cliente text, responsavel_nome text, obs text, divergencias text,
  tem_divergencia boolean not null default false, status text not null default 'registrado', idem_key text unique,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.recebimento_itens (
  id uuid primary key default gen_random_uuid(), recebimento_id uuid not null references public.recebimentos(id),
  material_id uuid not null references public.materiais(id), estoque_id uuid references public.estoque(id), local_id uuid references public.locais(id),
  corrida text, qtd_romaneio numeric, qtd numeric not null, unidade text not null,
  peso_unit_teorico numeric, peso_total_teorico numeric, peso_aferido numeric,
  divergencia_tipo text, divergencia_obs text, movimento_id uuid,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.requisicoes (
  id uuid primary key default gen_random_uuid(), numero text not null, origem text not null default 'papel',
  data_solicitacao date, encarregado text, encarregado_id uuid, cliente_id uuid not null references public.clientes(id), of_id uuid references public.ofs(id),
  etapa text, finalidade text, status text not null default 'pendente'
    check (status in ('pendente','aprovada','em_separacao','parcial','entregue','reprovada','cancelada')),
  resp_entrega text, resp_recebimento text, obs text, motivo text, aprovado_por_nome text, aprovado_em timestamptz,
  permitir_outra_of boolean default false, encerrada boolean default false, criado_por uuid, criado_por_nome text, historico jsonb default '[]',
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1,
  unique (cliente_id, numero));

create table if not exists public.requisicao_itens (
  id uuid primary key default gen_random_uuid(), requisicao_id uuid not null references public.requisicoes(id),
  material_id uuid not null references public.materiais(id), unidade text not null,
  qtd_solicitada numeric not null check (qtd_solicitada > 0), qtd_reservada numeric not null default 0, qtd_entregue numeric not null default 0,
  reservas jsonb default '[]', obs text,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.materiais_proprios (
  id uuid primary key default gen_random_uuid(), cliente_id uuid not null references public.clientes(id), of_id uuid references public.ofs(id),
  material_id uuid references public.materiais(id), material_descricao text, qtd numeric not null, unidade text, peso_kg numeric,
  custo_unit numeric, custo_total numeric, motivo text, requisicao_numero text, ref_erp text, autorizado_por text,
  previsao_reposicao date, status text not null default 'aguardando_analise', situacao_comercial text, historico jsonb default '[]',
  criado_por_nome text, criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.retornos (
  id uuid primary key default gen_random_uuid(), tipo text not null, cliente_id uuid not null references public.clientes(id), of_id uuid references public.ofs(id),
  material_origem_id uuid references public.materiais(id), material_id uuid references public.materiais(id), estoque_id uuid references public.estoque(id),
  estoque_origem_id uuid references public.estoque(id), dimensoes_rem text, qtd numeric not null, unidade text, peso_kg numeric, condicao text,
  local_id uuid references public.locais(id), status text not null, responsavel_nome text, conferido_por_nome text, conferido_em timestamptz,
  obs text, movimento_id uuid, requisicao_id uuid, idem_key text unique,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.inventarios (
  id uuid primary key default gen_random_uuid(), codigo text unique not null, descricao text, tipo text not null default 'implantacao',
  status text not null default 'aberto', responsavel_nome text, data_inicio timestamptz, data_fim timestamptz,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.inventario_itens (
  id uuid primary key default gen_random_uuid(), inventario_id uuid not null references public.inventarios(id),
  cliente_id uuid references public.clientes(id), of_id uuid references public.ofs(id), material_id uuid references public.materiais(id),
  material_texto text, classificacao text, local_id uuid references public.locais(id), qtd_contada numeric not null, unidade text, peso_kg numeric,
  corrida text, romaneio_ref text, sem_romaneio boolean default false, origem_conhecida boolean default true,
  qtd_sistema numeric, divergencia numeric, status text not null default 'contado', obs text,
  pendencia_id uuid, movimento_id uuid, contado_por_nome text,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.pendencias (
  id uuid primary key default gen_random_uuid(), tipo text not null, descricao text, ref_tabela text, ref_id uuid,
  status text not null default 'aberta', resolucao text, resolvido_por_nome text, resolvido_em timestamptz, criado_por_nome text,
  criado_em timestamptz not null default now(), atualizado_em timestamptz, versao int not null default 1);

create table if not exists public.anexos (
  id uuid primary key default gen_random_uuid(), ref_tabela text not null, ref_id uuid not null, categoria text, path text not null,
  nome text, tipo_mime text, enviado_por_nome text, criado_em timestamptz not null default now(), versao int not null default 1);
create index if not exists ix_anexos_ref on public.anexos(ref_tabela, ref_id);

create table if not exists public.auditoria (
  id uuid primary key default gen_random_uuid(), criado_em timestamptz not null default now(),
  usuario_id uuid, usuario_nome text, tabela text, registro_id uuid, acao text, descricao text, antes jsonb, depois jsonb);

-- ---------------------------------------------------------------- funções auxiliares
create or replace function public.scmt_perfil() returns text language sql stable security definer set search_path = public as $$
  select perfil from public.usuarios where id = auth.uid() and ativo
$$;

-- Novo usuário do Auth -> perfil inativo (o primeiro usuário do sistema vira administrador ativo)
create or replace function public.scmt_novo_usuario() returns trigger language plpgsql security definer set search_path = public as $$
declare primeiro boolean;
begin
  select not exists(select 1 from public.usuarios) into primeiro;
  insert into public.usuarios(id, email, nome, perfil, ativo)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1)),
          case when primeiro then 'admin' else 'encarregado' end, primeiro);
  return new;
end $$;
drop trigger if exists tr_scmt_novo_usuario on auth.users;
create trigger tr_scmt_novo_usuario after insert on auth.users for each row execute function public.scmt_novo_usuario();

-- Movimentos: carimbo de usuário/data no servidor e atualização atômica do saldo
create or replace function public.scmt_mov_antes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.usuario_id := auth.uid();
  new.usuario_nome := coalesce((select nome from public.usuarios where id = auth.uid()), new.usuario_nome);
  new.criado_em := now();
  return new;
end $$;
create or replace function public.scmt_mov_depois() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.estoque set qtd_fisica = qtd_fisica + coalesce(new.d_fisico,0), qtd_reservada = qtd_reservada + coalesce(new.d_reservado,0),
         versao = versao + 1, atualizado_em = now()
   where id = new.estoque_id;             -- bloqueio de linha serializa movimentações simultâneas
  if not found then raise exception 'SCMT: registro de estoque inexistente'; end if;
  return new;
end $$;
create or replace function public.scmt_mov_imutavel() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'SCMT: registros de auditoria não podem ser excluídos'; end if;
  if tg_table_name = 'auditoria' then raise exception 'SCMT: auditoria não pode ser alterada'; end if;
  if old.estornado_por is not null then raise exception 'SCMT: movimentação já estornada'; end if;
  if (to_jsonb(new) - 'estornado_por') <> (to_jsonb(old) - 'estornado_por') then raise exception 'SCMT: movimentação não pode ser alterada; use estorno'; end if;
  return new;
end $$;
drop trigger if exists tr_mov_antes on public.movimentos;
create trigger tr_mov_antes before insert on public.movimentos for each row execute function public.scmt_mov_antes();
drop trigger if exists tr_mov_depois on public.movimentos;
create trigger tr_mov_depois after insert on public.movimentos for each row execute function public.scmt_mov_depois();
drop trigger if exists tr_mov_imutavel on public.movimentos;
create trigger tr_mov_imutavel before update or delete on public.movimentos for each row execute function public.scmt_mov_imutavel();
drop trigger if exists tr_aud_imutavel on public.auditoria;
create trigger tr_aud_imutavel before update or delete on public.auditoria for each row execute function public.scmt_mov_imutavel();

-- ---------------------------------------------------------------- gravação atômica em lote
-- Executa inserts/updates numa única transação (com RLS do usuário). Qualquer erro desfaz tudo.
create or replace function public.scmt_commit(p_ops jsonb, p_acao text default '') returns void
language plpgsql security invoker set search_path = public as $$
declare
  o jsonb; t text; r jsonb; cols text; pcols text; n int; v_nome text; antes jsonb; depois jsonb; v_id uuid;
  permitidas text[] := array['config','usuarios','clientes','ofs','materiais','catalogo_dimensoes','locais','estoque','movimentos',
    'recebimentos','recebimento_itens','requisicoes','requisicao_itens','materiais_proprios','retornos','inventarios','inventario_itens','pendencias','anexos'];
begin
  if public.scmt_perfil() is null then raise exception 'SCMT: usuário sem permissão ou inativo'; end if;
  select nome into v_nome from public.usuarios where id = auth.uid();
  for o in select * from jsonb_array_elements(p_ops) loop
    t := o->>'table';
    if not (t = any(permitidas)) then raise exception 'SCMT: tabela não permitida: %', t; end if;
    if o->>'op' = 'insert' then
      r := o->'row';
      select string_agg(quote_ident(k), ','), string_agg('p.' || quote_ident(k), ',') into cols, pcols
        from jsonb_object_keys(r) k
       where k in (select column_name from information_schema.columns where table_schema='public' and table_name=t);
      execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1) p returning to_jsonb(%I.*)', t, cols, pcols, t, t)
        using r into depois;
      if t <> 'movimentos' then
        insert into public.auditoria(usuario_id, usuario_nome, tabela, registro_id, acao, descricao, depois)
        values (auth.uid(), v_nome, t, (depois->>'id')::uuid, 'inclusão', p_acao, depois);
      end if;
    elsif o->>'op' = 'update' then
      v_id := (o->>'id')::uuid; r := o->'patch';
      if t = 'movimentos' then
        update public.movimentos set estornado_por = (r->>'estornado_por')::uuid where id = v_id;
        get diagnostics n = row_count;
        if n = 0 then raise exception 'SCMT: movimentação não encontrada'; end if;
        continue;
      end if;
      execute format('select to_jsonb(x) from public.%I x where id = $1 for update', t) using v_id into antes;
      if antes is null then raise exception 'SCMT: registro não encontrado para atualização'; end if;
      if o ? 'versao' and o->>'versao' is not null and (antes->>'versao')::int <> (o->>'versao')::int then
        raise exception 'SCMT: registro alterado por outro usuário. Atualize a tela e tente novamente.';
      end if;
      select string_agg(quote_ident(k), ','), string_agg('p.' || quote_ident(k), ',') into cols, pcols
        from jsonb_object_keys(r) k
       where k in (select column_name from information_schema.columns where table_schema='public' and table_name=t)
         and k not in ('id','versao','criado_em');
      if cols is null then continue; end if;
      execute format('update public.%I x set (%s, versao, atualizado_em) = (select %s, x.versao + 1, now() from jsonb_populate_record(null::public.%I, $1) p) where x.id = $2 returning to_jsonb(x)',
                     t, cols, pcols, t) using r, v_id into depois;
      insert into public.auditoria(usuario_id, usuario_nome, tabela, registro_id, acao, descricao, antes, depois)
      values (auth.uid(), v_nome, t, v_id, 'alteração', p_acao, antes, depois);
    else
      raise exception 'SCMT: operação inválida';
    end if;
  end loop;
end $$;
grant execute on function public.scmt_commit(jsonb, text) to authenticated;

-- ---------------------------------------------------------------- privilégios e RLS (segurança por perfil)
grant usage on schema public to authenticated;
grant select, insert, update on all tables in schema public to authenticated;
revoke delete on all tables in schema public from authenticated;

do $$
declare t text;
begin
  foreach t in array array['usuarios','config','clientes','ofs','materiais','catalogo_dimensoes','locais','estoque','movimentos','recebimentos',
    'recebimento_itens','requisicoes','requisicao_itens','materiais_proprios','retornos','inventarios','inventario_itens','pendencias','anexos','auditoria'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists scmt_ler on public.%I', t);
    execute format('create policy scmt_ler on public.%I for select to authenticated using (public.scmt_perfil() is not null or (%L = ''usuarios'' and id = auth.uid()))', t, t);
  end loop;
  -- operação de almoxarifado: admin, almoxarife e planejamento
  foreach t in array array['clientes','ofs','materiais','locais','estoque','movimentos','recebimentos','recebimento_itens','requisicoes',
    'requisicao_itens','materiais_proprios','retornos','inventarios','inventario_itens','pendencias','anexos'] loop
    execute format('drop policy if exists scmt_ins on public.%I', t);
    execute format('drop policy if exists scmt_upd on public.%I', t);
    execute format('create policy scmt_ins on public.%I for insert to authenticated with check (public.scmt_perfil() in (''admin'',''almoxarife'',''planejamento''))', t);
    execute format('create policy scmt_upd on public.%I for update to authenticated using (public.scmt_perfil() in (''admin'',''almoxarife'',''planejamento''))', t);
  end loop;
  -- configuração, usuários e catálogo de dimensões: somente administrador
  foreach t in array array['config','usuarios','catalogo_dimensoes'] loop
    execute format('drop policy if exists scmt_ins on public.%I', t);
    execute format('drop policy if exists scmt_upd on public.%I', t);
    execute format('create policy scmt_ins on public.%I for insert to authenticated with check (public.scmt_perfil() = ''admin'')', t);
    execute format('create policy scmt_upd on public.%I for update to authenticated using (public.scmt_perfil() = ''admin'')', t);
  end loop;
end $$;
-- encarregado: requisições digitais (somente inclusão, status pendente)
drop policy if exists scmt_req_digital on public.requisicoes;
create policy scmt_req_digital on public.requisicoes for insert to authenticated
  with check (public.scmt_perfil() = 'encarregado' and origem = 'digital' and status = 'pendente');
drop policy if exists scmt_reqi_digital on public.requisicao_itens;
create policy scmt_reqi_digital on public.requisicao_itens for insert to authenticated
  with check (public.scmt_perfil() = 'encarregado' and qtd_reservada = 0 and qtd_entregue = 0);
drop policy if exists scmt_anexo_enc on public.anexos;
create policy scmt_anexo_enc on public.anexos for insert to authenticated with check (public.scmt_perfil() = 'encarregado');
drop policy if exists scmt_aud_ins on public.auditoria;
create policy scmt_aud_ins on public.auditoria for insert to authenticated with check (public.scmt_perfil() is not null);
-- auditoria: leitura só para admin e planejamento
drop policy if exists scmt_ler on public.auditoria;
create policy scmt_ler on public.auditoria for select to authenticated using (public.scmt_perfil() in ('admin','planejamento'));

-- ---------------------------------------------------------------- Storage (fotos e documentos)
insert into storage.buckets (id, name, public) values ('scmt-arquivos', 'scmt-arquivos', false) on conflict (id) do nothing;
drop policy if exists scmt_arq_ler on storage.objects;
create policy scmt_arq_ler on storage.objects for select to authenticated using (bucket_id = 'scmt-arquivos' and public.scmt_perfil() is not null);
drop policy if exists scmt_arq_ins on storage.objects;
create policy scmt_arq_ins on storage.objects for insert to authenticated with check (bucket_id = 'scmt-arquivos' and public.scmt_perfil() is not null);
-- (sem política de update/delete: documentos enviados são permanentes)

-- ---------------------------------------------------------------- dados iniciais
insert into public.clientes(nome) values ('CMPC') on conflict do nothing;
insert into public.locais(codigo, area, posicao, descricao) values
  ('A01','A','01','Barra chata 1" x 1/8"'), ('A02','A','02','Barra chata 1 1/2" x 1/8"'),
  ('B01','B','01','Chapas'), ('B02','B','02','Perfis estruturais')
on conflict do nothing;
