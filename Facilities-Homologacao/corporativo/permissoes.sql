-- Catálogo de recursos ativos e permissões independentes do antigo perfil de Facilities.
CREATE SCHEMA IF NOT EXISTS gpo_acesso;
CREATE TABLE IF NOT EXISTS gpo_acesso.recursos (
  chave text PRIMARY KEY, modulo text NOT NULL, nome text NOT NULL,
  ordem integer NOT NULL UNIQUE, editavel boolean NOT NULL
);
INSERT INTO gpo_acesso.recursos VALUES
 ('clientes.unidades','Clientes','Clientes e unidades',10,true),
 ('clientes.visao','Clientes','Visão 360°',20,false),
 ('facilities.dashboard','Facilities','Dashboard',30,false),
 ('facilities.demandas','Facilities','Demandas',40,true),
 ('facilities.relatorios','Facilities','Relatório avançado',50,false),
 ('facilities.valores','Facilities','Valores financeiros',60,false),
 ('regulatorio.documentos','Regulatório','Carteiras e demandas',70,true),
 ('higienizacao.ocorrencias','Higienização','Dashboard',80,false),
 ('higienizacao.central','Higienização','Central de pendências',81,false),
 ('higienizacao.faltas','Higienização','Faltas',82,false),
 ('higienizacao.substituicoes','Higienização','Substituições',83,false),
 ('higienizacao.clientes','Higienização','Clientes',84,false),
 ('higienizacao.operadores','Higienização','Operadores',85,false),
 ('higienizacao.relatorios','Higienização','Relatórios avançados',86,false)
ON CONFLICT(chave) DO UPDATE SET modulo=excluded.modulo,nome=excluded.nome,ordem=excluded.ordem,editavel=excluded.editavel;

CREATE TABLE IF NOT EXISTS gpo_acesso.perfis (
  perfil_id uuid PRIMARY KEY REFERENCES public.profiles(id), versao integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS gpo_acesso.permissoes (
  perfil_id uuid REFERENCES gpo_acesso.perfis(perfil_id), recurso text REFERENCES gpo_acesso.recursos(chave),
  nivel text NOT NULL CHECK (nivel IN ('EDIT','VIEW','BLOCKED')), PRIMARY KEY(perfil_id,recurso)
);
CREATE TABLE IF NOT EXISTS gpo_acesso.administradores (perfil_id uuid PRIMARY KEY REFERENCES public.profiles(id));

-- A expansão de uma página em várias não reativa bloqueios em reinicializações.
CREATE TABLE IF NOT EXISTS gpo_acesso.migracoes (chave text PRIMARY KEY);
WITH mig AS (
  INSERT INTO gpo_acesso.migracoes VALUES('higiene-paineis-v1') ON CONFLICT DO NOTHING RETURNING chave
)
INSERT INTO gpo_acesso.permissoes(perfil_id,recurso,nivel)
SELECT p.perfil_id,r.chave,'VIEW' FROM gpo_acesso.permissoes p CROSS JOIN gpo_acesso.recursos r
WHERE p.recurso='higienizacao.ocorrencias' AND p.nivel IN ('VIEW','EDIT')
  AND r.chave LIKE 'higienizacao.%' AND r.chave<>'higienizacao.ocorrencias' AND EXISTS(SELECT 1 FROM mig)
ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS gpo_acesso.auditoria (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, alvo uuid NOT NULL REFERENCES public.profiles(id),
  autor uuid NOT NULL REFERENCES public.profiles(id), anterior jsonb NOT NULL, posterior jsonb NOT NULL,
  registrado_em timestamptz NOT NULL DEFAULT now()
);

-- Migra uma vez o acesso já concedido; nunca volta a conceder permissões após edição do administrador.
CREATE OR REPLACE FUNCTION gpo_acesso.migrar_legado() RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  WITH novos AS (
    INSERT INTO gpo_acesso.perfis(perfil_id) SELECT perfil_id FROM facilities_piloto.acessos
      ON CONFLICT DO NOTHING RETURNING perfil_id
  )
  INSERT INTO gpo_acesso.permissoes(perfil_id,recurso,nivel)
    SELECT n.perfil_id,r.chave, CASE WHEN a.nivel='gestor' AND r.editavel THEN 'EDIT' ELSE 'VIEW' END
      FROM novos n JOIN facilities_piloto.acessos a ON a.perfil_id=n.perfil_id CROSS JOIN gpo_acesso.recursos r
      WHERE r.chave IN ('facilities.demandas','facilities.dashboard','facilities.relatorios','facilities.valores')
        OR (a.nivel='gestor' AND (r.chave IN ('clientes.unidades','clientes.visao','regulatorio.documentos') OR r.chave LIKE 'higienizacao.%'));
END $$;

-- O papel administrativo é atribuído exclusivamente no servidor e abrange
-- automaticamente os recursos cadastrados, inclusive os adicionados no futuro.
CREATE OR REPLACE FUNCTION gpo_acesso.admin_ativo(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM gpo_acesso.administradores a JOIN public.profiles p ON p.id=a.perfil_id WHERE p.id=p_id AND p.is_active)
$$;
CREATE OR REPLACE FUNCTION gpo_acesso.nivel(p_recurso text) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce((SELECT CASE WHEN gpo_acesso.admin_ativo(p.id) THEN
    CASE WHEN r.editavel THEN 'EDIT' ELSE 'VIEW' END ELSE coalesce(a.nivel,'BLOCKED') END
    FROM gpo_acesso.recursos r CROSS JOIN public.profiles p
    LEFT JOIN gpo_acesso.permissoes a ON a.perfil_id=p.id AND a.recurso=r.chave
    WHERE p.id=auth.uid() AND p.is_active AND r.chave=p_recurso),'BLOCKED')
$$;
CREATE OR REPLACE FUNCTION gpo_acesso.pode(p_recurso text) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT gpo_acesso.nivel(p_recurso) IN ('VIEW','EDIT')
$$;
CREATE OR REPLACE FUNCTION gpo_acesso.e_admin() RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT gpo_acesso.admin_ativo(auth.uid())
$$;
CREATE OR REPLACE FUNCTION gpo_acesso.exigir(p_recurso text, p_editar boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
  IF NOT gpo_acesso.pode(p_recurso) OR (p_editar AND gpo_acesso.nivel(p_recurso)<>'EDIT') THEN
    RAISE EXCEPTION 'Você não tem permissão para esta funcionalidade.' USING ERRCODE='42501';
  END IF;
END $$;
CREATE OR REPLACE FUNCTION gpo_acesso.matriz(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(jsonb_object_agg(r.chave,CASE WHEN gpo_acesso.admin_ativo(p_id) THEN
    CASE WHEN r.editavel THEN 'EDIT' ELSE 'VIEW' END ELSE coalesce(a.nivel,'BLOCKED') END),'{}'::jsonb)
    FROM gpo_acesso.recursos r LEFT JOIN gpo_acesso.permissoes a ON a.perfil_id=p_id AND a.recurso=r.chave
$$;
CREATE OR REPLACE FUNCTION gpo_acesso.catalogo() RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.ordem),'[]'::jsonb) FROM gpo_acesso.recursos r
$$;
CREATE OR REPLACE FUNCTION gpo_acesso.carteira(p_id uuid) RETURNS uuid[] LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(array_agg(c.id ORDER BY c.id),ARRAY[]::uuid[])
    FROM public.clients c WHERE c.is_active AND (gpo_acesso.admin_ativo(p_id) OR EXISTS(
      SELECT 1 FROM public.client_portfolio_owners o WHERE o.client_id=c.id AND o.profile_id=p_id
        AND o.is_active AND o.started_at<=current_date AND o.ended_at IS NULL))
$$;

CREATE OR REPLACE FUNCTION public.gpo_sessao() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE nome text;
BEGIN
  SELECT p.full_name INTO nome FROM public.profiles p WHERE p.id=auth.uid() AND p.is_active;
  IF nome IS NULL THEN RAISE EXCEPTION 'Perfil ainda não liberado ou desativado. Procure o administrador.' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('usuario',nome,'admin',gpo_acesso.e_admin(),
    'permissoes',gpo_acesso.matriz(auth.uid()),'recursos',gpo_acesso.catalogo(),
    'carteira',gpo_acesso.carteira(auth.uid()),'versao',coalesce((SELECT versao FROM gpo_acesso.perfis WHERE perfil_id=auth.uid()),0));
END $$;

CREATE OR REPLACE FUNCTION public.gpo_admin_lista() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT gpo_acesso.e_admin() THEN RAISE EXCEPTION 'Acesso exclusivo do administrador.' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('recursos',gpo_acesso.catalogo(),
    'usuarios',coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'nome',coalesce(p.full_name,u.email),
      'ativo',coalesce(p.is_active,false),'admin',a.perfil_id IS NOT NULL,'versao',coalesce(v.versao,0),
      'permissoes',gpo_acesso.matriz(u.id),'carteira',gpo_acesso.carteira(u.id)) ORDER BY coalesce(p.full_name,u.email),u.id)
      FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id LEFT JOIN gpo_acesso.perfis v ON v.perfil_id=p.id
      LEFT JOIN gpo_acesso.administradores a ON a.perfil_id=p.id WHERE u.email IS NOT NULL AND u.deleted_at IS NULL
      AND (p.id IS NOT NULL OR u.raw_app_meta_data->>'gpo_convite_id' IS NULL)),'[]'::jsonb),
    'clientes',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'nome',c.name) ORDER BY c.name) FROM public.clients c WHERE c.is_active),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.gpo_admin_salvar(p_id uuid,p_versao integer,p_nome text,p_ativo boolean,p_permissoes jsonb,p_carteira uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v integer; anterior jsonb; posterior jsonb;
BEGIN
  IF NOT gpo_acesso.e_admin() OR p_id IS NULL OR p_id=auth.uid() OR EXISTS(SELECT 1 FROM gpo_acesso.administradores WHERE perfil_id=p_id) THEN
    RAISE EXCEPTION 'Não é permitido alterar uma conta administrativa por este painel.' USING ERRCODE='42501';
  END IF;
  -- Bloqueia a identidade e a versão para impedir duas alterações concorrentes.
  PERFORM 1 FROM auth.users WHERE id=p_id AND email IS NOT NULL AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conta não encontrada.' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_id AND u.raw_app_meta_data->>'gpo_convite_id' IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=u.id))
    THEN RAISE EXCEPTION 'Conclua o primeiro acesso pelo convite.' USING ERRCODE='42501'; END IF;
  IF p_nome IS NULL OR length(btrim(p_nome)) NOT BETWEEN 1 AND 120 OR p_ativo IS NULL OR p_versao IS NULL
    OR p_permissoes IS NULL OR jsonb_typeof(p_permissoes)<>'object' OR p_carteira IS NULL
    OR array_position(p_carteira,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Confira os dados do usuário.' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_each_text(p_permissoes) j LEFT JOIN gpo_acesso.recursos r ON r.chave=j.key
    WHERE r.chave IS NULL OR j.value IS NULL OR j.value NOT IN ('EDIT','VIEW','BLOCKED') OR (j.value='EDIT' AND NOT r.editavel))
    OR EXISTS(SELECT 1 FROM unnest(p_carteira) c(id) WHERE NOT EXISTS(SELECT 1 FROM public.clients x WHERE x.id=c.id AND x.is_active))
    THEN RAISE EXCEPTION 'Permissão ou cliente inválido.' USING ERRCODE='22023'; END IF;
  SELECT jsonb_build_object('nome',p.full_name,'ativo',p.is_active,'permissoes',gpo_acesso.matriz(p_id),'carteira',gpo_acesso.carteira(p_id))
    INTO anterior FROM public.profiles p WHERE p.id=p_id;
  INSERT INTO public.profiles(id,full_name,is_active) VALUES(p_id,btrim(p_nome),false) ON CONFLICT DO NOTHING;
  INSERT INTO gpo_acesso.perfis(perfil_id) VALUES(p_id) ON CONFLICT DO NOTHING;
  SELECT versao INTO v FROM gpo_acesso.perfis WHERE perfil_id=p_id FOR UPDATE;
  IF v<>p_versao THEN RAISE EXCEPTION 'Outro administrador alterou este acesso. Atualize e confira.' USING ERRCODE='40001'; END IF;
  UPDATE public.profiles SET full_name=btrim(p_nome),is_active=p_ativo WHERE id=p_id;
  DELETE FROM gpo_acesso.permissoes WHERE perfil_id=p_id;
  INSERT INTO gpo_acesso.permissoes(perfil_id,recurso,nivel) SELECT p_id,key,value FROM jsonb_each_text(p_permissoes) WHERE value<>'BLOCKED';
  UPDATE public.client_portfolio_owners SET is_active=false,ended_at=current_date WHERE profile_id=p_id AND is_active AND NOT(client_id=ANY(p_carteira));
  UPDATE public.client_portfolio_owners SET started_at=current_date WHERE profile_id=p_id AND is_active AND started_at>current_date AND client_id=ANY(p_carteira);
  INSERT INTO public.client_portfolio_owners(profile_id,client_id) SELECT p_id,c.id FROM public.clients c
    WHERE c.id=ANY(p_carteira) AND NOT EXISTS(SELECT 1 FROM public.client_portfolio_owners o WHERE o.profile_id=p_id AND o.client_id=c.id AND o.is_active);
  UPDATE gpo_acesso.perfis SET versao=v+1 WHERE perfil_id=p_id;
  posterior=jsonb_build_object('nome',btrim(p_nome),'ativo',p_ativo,'permissoes',gpo_acesso.matriz(p_id),'carteira',gpo_acesso.carteira(p_id));
  INSERT INTO gpo_acesso.auditoria(alvo,autor,anterior,posterior) VALUES(p_id,auth.uid(),coalesce(anterior,'{}'::jsonb),posterior);
END $$;

CREATE OR REPLACE FUNCTION public.gpo_admin_auditoria() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE lista jsonb;
BEGIN
  IF NOT gpo_acesso.e_admin() THEN RAISE EXCEPTION 'Acesso exclusivo do administrador.' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.id DESC),'[]'::jsonb) INTO lista FROM (
    SELECT a.id,a.registrado_em,p.full_name AS usuario,r.full_name AS autor,a.anterior,a.posterior
    FROM gpo_acesso.auditoria a JOIN public.profiles p ON p.id=a.alvo JOIN public.profiles r ON r.id=a.autor
    ORDER BY a.id DESC LIMIT 100) q;
  RETURN lista;
END $$;

REVOKE ALL ON SCHEMA gpo_acesso FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA gpo_acesso FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA gpo_acesso FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gpo_acesso FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.gpo_sessao(),public.gpo_admin_lista(),public.gpo_admin_salvar(uuid,integer,text,boolean,jsonb,uuid[]),public.gpo_admin_auditoria() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gpo_sessao(),public.gpo_admin_lista(),public.gpo_admin_salvar(uuid,integer,text,boolean,jsonb,uuid[]),public.gpo_admin_auditoria() TO authenticated;
