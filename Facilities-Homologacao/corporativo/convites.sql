-- Convites de homologação: somente identidades fictícias. O token bruto nunca é persistido.
CREATE TABLE IF NOT EXISTS gpo_acesso.convites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK(email ~ '^[a-z0-9][a-z0-9._+-]{0,63}@facilities[.]invalid$'),
  nome text NOT NULL, permissoes jsonb NOT NULL, carteira uuid[] NOT NULL,
  hash text UNIQUE CHECK(hash ~ '^[a-f0-9]{64}$'),
  estado text NOT NULL DEFAULT 'pendente' CHECK(estado IN ('pendente','processando','aceito','cancelado')),
  reserva uuid, autor uuid NOT NULL REFERENCES public.profiles(id),
  perfil_id uuid REFERENCES public.profiles(id), criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(), expira_em timestamptz NOT NULL DEFAULT now()+interval '24 hours'
);
CREATE UNIQUE INDEX IF NOT EXISTS convites_email_aberto ON gpo_acesso.convites(email) WHERE estado IN ('pendente','processando');
CREATE TABLE IF NOT EXISTS gpo_acesso.convite_eventos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, convite_id uuid NOT NULL REFERENCES gpo_acesso.convites(id),
  acao text NOT NULL, autor uuid NOT NULL REFERENCES public.profiles(id), registrado_em timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION gpo_acesso.validar_convite(p_nome text,p_permissoes jsonb,p_carteira uuid[]) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF p_nome IS NULL OR length(btrim(p_nome)) NOT BETWEEN 1 AND 120
    OR p_permissoes IS NULL OR jsonb_typeof(p_permissoes)<>'object' OR p_carteira IS NULL OR array_position(p_carteira,NULL) IS NOT NULL
    THEN RAISE EXCEPTION 'Confira os dados do usuário.' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_each_text(p_permissoes) j LEFT JOIN gpo_acesso.recursos r ON r.chave=j.key
    WHERE r.chave IS NULL OR j.value IS NULL OR j.value NOT IN ('EDIT','VIEW','BLOCKED') OR (j.value='EDIT' AND NOT r.editavel))
    OR EXISTS(SELECT 1 FROM unnest(p_carteira) c(id) WHERE NOT EXISTS(SELECT 1 FROM public.clients x WHERE x.id=c.id AND x.is_active))
    THEN RAISE EXCEPTION 'Permissão ou cliente inválido.' USING ERRCODE='22023'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.gpo_admin_criar_convite(p_email text,p_nome text,p_permissoes jsonb,p_carteira uuid[],p_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE novo uuid; email_normal text:=lower(btrim(p_email));
BEGIN
  IF NOT gpo_acesso.e_admin() THEN RAISE EXCEPTION 'Acesso exclusivo do administrador.' USING ERRCODE='42501'; END IF;
  IF email_normal IS NULL OR email_normal !~ '^[a-z0-9][a-z0-9._+-]{0,63}@facilities[.]invalid$' OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$'
    THEN RAISE EXCEPTION 'Use um e-mail fictício @facilities.invalid.' USING ERRCODE='22023'; END IF;
  PERFORM gpo_acesso.validar_convite(p_nome,p_permissoes,p_carteira);
  IF EXISTS(SELECT 1 FROM auth.users u WHERE lower(u.email)=email_normal) THEN RAISE EXCEPTION 'Já existe uma conta com este e-mail.' USING ERRCODE='22023'; END IF;
  INSERT INTO gpo_acesso.convites(email,nome,permissoes,carteira,hash,autor)
    VALUES(email_normal,btrim(p_nome),p_permissoes,p_carteira,p_hash,auth.uid()) RETURNING id INTO novo;
  INSERT INTO gpo_acesso.convite_eventos(convite_id,acao,autor) VALUES(novo,'criado',auth.uid());
  RETURN novo;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Já existe um convite em aberto para este e-mail.' USING ERRCODE='23505';
END $$;
CREATE OR REPLACE FUNCTION public.gpo_admin_convites() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT gpo_acesso.e_admin() THEN RAISE EXCEPTION 'Acesso exclusivo do administrador.' USING ERRCODE='42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'email',c.email,'nome',c.nome,
    'estado',CASE WHEN c.estado='pendente' AND c.expira_em<=now() THEN 'expirado' WHEN c.estado='processando' AND c.atualizado_em<now()-interval '5 minutes' THEN 'interrompido' ELSE c.estado END,
    'expira_em',c.expira_em,'criado_em',c.criado_em,'carteira',cardinality(c.carteira),
    'eventos',(SELECT jsonb_agg(jsonb_build_object('acao',e.acao,'autor',p.full_name,'data',e.registrado_em) ORDER BY e.id DESC)
      FROM gpo_acesso.convite_eventos e JOIN public.profiles p ON p.id=e.autor WHERE e.convite_id=c.id)) ORDER BY c.criado_em DESC)
    FROM gpo_acesso.convites c),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.gpo_admin_reemitir_convite(p_id uuid,p_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT gpo_acesso.e_admin() THEN RAISE EXCEPTION 'Acesso exclusivo do administrador.' USING ERRCODE='42501'; END IF;
  IF p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Convite inválido.' USING ERRCODE='22023'; END IF;
  UPDATE gpo_acesso.convites SET hash=p_hash,estado='pendente',reserva=NULL,autor=auth.uid(),expira_em=now()+interval '24 hours',atualizado_em=now()
    WHERE id=p_id AND (estado='pendente' OR (estado='processando' AND atualizado_em<now()-interval '5 minutes'));
  IF NOT FOUND THEN RAISE EXCEPTION 'Este convite não pode ser reemitido.' USING ERRCODE='22023'; END IF;
  INSERT INTO gpo_acesso.convite_eventos(convite_id,acao,autor) VALUES(p_id,'reemitido',auth.uid());
  RETURN p_id;
END $$;
CREATE OR REPLACE FUNCTION public.gpo_admin_cancelar_convite(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT gpo_acesso.e_admin() THEN RAISE EXCEPTION 'Acesso exclusivo do administrador.' USING ERRCODE='42501'; END IF;
  -- Se a criação de Auth foi interrompida, reemitir é a forma de concluir sem redefinir a senha.
  UPDATE gpo_acesso.convites c SET hash=NULL,estado='cancelado',reserva=NULL,atualizado_em=now()
    WHERE id=p_id AND (estado='pendente' OR (estado='processando' AND atualizado_em<now()-interval '5 minutes'))
    AND NOT EXISTS(SELECT 1 FROM auth.users u WHERE lower(u.email)=c.email AND u.raw_app_meta_data->>'gpo_convite_id'=c.id::text);
  IF NOT FOUND THEN RAISE EXCEPTION 'Não foi possível cancelar. Se o primeiro acesso foi interrompido, reemita o convite.' USING ERRCODE='22023'; END IF;
  INSERT INTO gpo_acesso.convite_eventos(convite_id,acao,autor) VALUES(p_id,'cancelado',auth.uid());
END $$;
CREATE OR REPLACE FUNCTION public.gpo_convite_reservar(p_hash text,p_reserva uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c gpo_acesso.convites%ROWTYPE; existente uuid;
BEGIN
  IF p_reserva IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO c FROM gpo_acesso.convites WHERE hash=p_hash AND expira_em>now()
    AND (estado='pendente' OR (estado='processando' AND atualizado_em<now()-interval '5 minutes')) FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM gpo_acesso.administradores a JOIN public.profiles p ON p.id=a.perfil_id AND p.is_active WHERE a.perfil_id=c.autor) THEN RETURN NULL; END IF;
  PERFORM gpo_acesso.validar_convite(c.nome,c.permissoes,c.carteira);
  SELECT u.id INTO existente FROM auth.users u WHERE lower(u.email)=c.email;
  IF existente IS NOT NULL AND NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=existente AND u.deleted_at IS NULL
    AND u.raw_app_meta_data->>'gpo_convite_id'=c.id::text AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=u.id)) THEN RETURN NULL; END IF;
  UPDATE gpo_acesso.convites SET estado='processando',reserva=p_reserva,atualizado_em=now() WHERE id=c.id;
  RETURN jsonb_build_object('id',c.id,'email',c.email,'existente',existente);
END $$;
CREATE OR REPLACE FUNCTION public.gpo_convite_concluir(p_hash text,p_reserva uuid,p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c gpo_acesso.convites%ROWTYPE;
BEGIN
  SELECT * INTO c FROM gpo_acesso.convites WHERE hash=p_hash AND estado='processando' AND reserva=p_reserva FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM gpo_acesso.administradores a JOIN public.profiles p ON p.id=a.perfil_id AND p.is_active WHERE a.perfil_id=c.autor)
    THEN RAISE EXCEPTION 'Convite indisponível.' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM auth.users u WHERE u.id=p_id AND lower(u.email)=c.email AND u.deleted_at IS NULL
    AND u.raw_app_meta_data->>'gpo_convite_id'=c.id::text FOR UPDATE;
  IF NOT FOUND OR EXISTS(SELECT 1 FROM public.profiles WHERE id=p_id) THEN RAISE EXCEPTION 'Identidade inválida.' USING ERRCODE='22023'; END IF;
  PERFORM gpo_acesso.validar_convite(c.nome,c.permissoes,c.carteira);
  INSERT INTO public.profiles(id,full_name,is_active) VALUES(p_id,c.nome,true);
  INSERT INTO gpo_acesso.perfis(perfil_id,versao) VALUES(p_id,1);
  INSERT INTO gpo_acesso.permissoes(perfil_id,recurso,nivel) SELECT p_id,key,value FROM jsonb_each_text(c.permissoes) WHERE value<>'BLOCKED';
  INSERT INTO public.client_portfolio_owners(profile_id,client_id) SELECT p_id,id FROM public.clients WHERE id=ANY(c.carteira);
  INSERT INTO gpo_acesso.auditoria(alvo,autor,anterior,posterior) VALUES(p_id,c.autor,'{}'::jsonb,
    jsonb_build_object('nome',c.nome,'ativo',true,'permissoes',gpo_acesso.matriz(p_id),'carteira',gpo_acesso.carteira(p_id)));
  UPDATE gpo_acesso.convites SET estado='aceito',hash=NULL,reserva=NULL,perfil_id=p_id,atualizado_em=now() WHERE id=c.id;
  INSERT INTO gpo_acesso.convite_eventos(convite_id,acao,autor) VALUES(c.id,'aceito',c.autor);
END $$;
CREATE OR REPLACE FUNCTION public.gpo_convite_liberar(p_hash text,p_reserva uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  UPDATE gpo_acesso.convites SET estado='pendente',reserva=NULL,atualizado_em=now() WHERE hash=p_hash AND reserva=p_reserva AND estado='processando'
$$;
REVOKE ALL ON ALL TABLES IN SCHEMA gpo_acesso FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA gpo_acesso FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gpo_acesso FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.gpo_admin_criar_convite(text,text,jsonb,uuid[],text),public.gpo_admin_convites(),public.gpo_admin_reemitir_convite(uuid,text),public.gpo_admin_cancelar_convite(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gpo_admin_criar_convite(text,text,jsonb,uuid[],text),public.gpo_admin_convites(),public.gpo_admin_reemitir_convite(uuid,text),public.gpo_admin_cancelar_convite(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.gpo_convite_reservar(text,uuid),public.gpo_convite_concluir(text,uuid,uuid),public.gpo_convite_liberar(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gpo_convite_reservar(text,uuid),public.gpo_convite_concluir(text,uuid,uuid),public.gpo_convite_liberar(text,uuid) TO service_role;
