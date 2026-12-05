-- Grupo de igrejas vale nos dois sentidos (Patrick, 05/12/2026; caso da 156/198).
--
-- Antes, so a conta principal enxergava as vinculadas. Agora quem entra com
-- QUALQUER codigo do grupo (principal ou vinculada) ve, aprova e confere o
-- grupo inteiro. A igreja do login vem sempre primeiro na lista.
-- Nao ha corrente de vinculos (definir_igrejas_da_conta impede): o grupo e a
-- principal + as vinculadas a ela.

create or replace function public.igrejas_do_parceiro()
returns text[] language sql stable security definer set search_path = public as $$
  with eu as (select public.jwt_igreja() as codigo),
  principal as (
    select coalesce((select x.conta_codigo from public.igrejas_responsavel_extra x
                      where x.igreja_codigo = eu.codigo), eu.codigo) as codigo
      from eu
  ),
  grupo as (
    select codigo from principal
    union
    select x.igreja_codigo from public.igrejas_responsavel_extra x, principal p
     where x.conta_codigo = p.codigo
  )
  select case when eu.codigo = '' then '{}'::text[]
              else array[eu.codigo]
                   || array(select g.codigo from grupo g where g.codigo <> eu.codigo order by lpad(g.codigo, 4, '0'))
         end
    from eu;
$$;
revoke all on function public.igrejas_do_parceiro() from public, anon;
grant execute on function public.igrejas_do_parceiro() to authenticated;

-- Listas do parceiro na ordem do grupo (a do login primeiro).
create or replace function public.minhas_igrejas_parceiro()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('codigo', i.codigo, 'nome', i.nome)
                            order by array_position(public.igrejas_do_parceiro(), i.codigo)), '[]'::jsonb)
    from public.igrejas_parceiras i
   where public.eh_parceiro() and i.codigo = any(public.igrejas_do_parceiro());
$$;

do $mig$
declare
  v text := pg_get_functiondef('public.minhas_solicitacoes_fichas()'::regprocedure);
begin
  if position('order by i.codigo)' in v) = 0 then
    raise exception 'minhas_solicitacoes_fichas: trecho nao encontrado';
  end if;
  execute replace(v, 'order by i.codigo)', 'order by array_position(public.igrejas_do_parceiro(), i.codigo))');
end
$mig$;
