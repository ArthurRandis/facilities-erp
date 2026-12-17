REVOKE ALL ON SCHEMA cadastro FROM anon,authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA cadastro FROM anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA cadastro FROM anon,authenticated;

-- Identidade corporativa para todos os clientes importados, inclusive os que não
-- possuem demandas de junho. A chave exata preserva os vínculos já homologados.
CREATE TABLE IF NOT EXISTS gpo_acesso.clientes_catalogo (
  chave text PRIMARY KEY REFERENCES cadastro.clientes(chave), cliente_id uuid NOT NULL UNIQUE REFERENCES public.clients(id)
);
CREATE OR REPLACE FUNCTION gpo_acesso.sincronizar_clientes() RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item record; novo uuid;
BEGIN
  LOCK TABLE gpo_acesso.clientes_catalogo IN SHARE ROW EXCLUSIVE MODE;
  INSERT INTO gpo_acesso.clientes_catalogo(chave,cliente_id)
    SELECT c.chave,v.cliente_id FROM cadastro.clientes c JOIN facilities_piloto.clientes f ON f.chave=c.chave
      JOIN facilities_piloto.clientes_vinculados v ON v.origem_id=f.id WHERE NOT c.interno
    ON CONFLICT(chave) DO NOTHING;
  IF EXISTS(SELECT 1 FROM gpo_acesso.clientes_catalogo m JOIN facilities_piloto.clientes f ON f.chave=m.chave
    JOIN facilities_piloto.clientes_vinculados v ON v.origem_id=f.id WHERE v.cliente_id<>m.cliente_id)
    THEN RAISE EXCEPTION 'Identidade de cliente divergente. Preserve a carteira e confira a origem.'; END IF;
  FOR item IN SELECT c.chave,c.nome FROM cadastro.clientes c WHERE c.ativo AND NOT c.interno
    AND NOT EXISTS(SELECT 1 FROM gpo_acesso.clientes_catalogo m WHERE m.chave=c.chave)
  LOOP
    -- Não associa por nome um cliente previamente criado e ainda sem correspondência.
    INSERT INTO public.clients(name) VALUES(item.nome) RETURNING id INTO novo;
    INSERT INTO gpo_acesso.clientes_catalogo VALUES(item.chave,novo);
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION gpo_acesso.redes_catalogo() RETURNS text[] LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(array_agg(c.chave),ARRAY[]::text[]) FROM cadastro.clientes c
    LEFT JOIN gpo_acesso.clientes_catalogo m ON m.chave=c.chave
    WHERE c.ativo AND (m.cliente_id=ANY(gpo_acesso.carteira(auth.uid())) OR (c.interno AND gpo_acesso.e_admin()))
$$;
REVOKE ALL ON gpo_acesso.clientes_catalogo FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION gpo_acesso.sincronizar_clientes(),gpo_acesso.redes_catalogo() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.cadastro_carteira()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE redes text[];
BEGIN
  IF NOT (gpo_acesso.pode('clientes.unidades') OR gpo_acesso.pode('clientes.visao') OR gpo_acesso.pode('regulatorio.documentos') OR gpo_acesso.pode('higienizacao.ocorrencias')) THEN RETURN '[]'::jsonb; END IF;
  redes=gpo_acesso.redes_catalogo();
  IF gpo_acesso.pode('clientes.unidades') OR gpo_acesso.pode('clientes.visao') THEN RETURN cadastro.listar(coalesce(redes,ARRAY[]::text[])); END IF;
  -- Módulos de consulta recebem somente os clientes e as unidades de que precisam.
  RETURN coalesce((SELECT jsonb_agg(c || jsonb_build_object('unidades',coalesce((SELECT jsonb_agg(u)
      FROM jsonb_array_elements(c->'unidades') u WHERE u->>'id' IN (
        SELECT v->>'id' FROM jsonb_array_elements(c->'unidades') v WHERE
          (v->>'sistema'='Regulatório' AND gpo_acesso.pode('regulatorio.documentos')) OR
          (v->>'sistema'='Higienização' AND gpo_acesso.pode('higienizacao.ocorrencias'))
        UNION SELECT v->>'unidadeId' FROM jsonb_array_elements(c->'unidades') v WHERE
          (v->>'sistema'='Regulatório' AND gpo_acesso.pode('regulatorio.documentos')) OR
          (v->>'sistema'='Higienização' AND gpo_acesso.pode('higienizacao.ocorrencias'))
      )),'[]'::jsonb))) FROM jsonb_array_elements(cadastro.listar(coalesce(redes,ARRAY[]::text[]))) c),'[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.cadastro_conferir(p_origem text,p_destino text,p_acao text,p_versao integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE redes text[]; autor text;
BEGIN
  PERFORM gpo_acesso.exigir('clientes.unidades',true);
  redes=gpo_acesso.redes_catalogo();
  SELECT p.full_name INTO autor FROM public.profiles p WHERE p.id=auth.uid() AND p.is_active;
  PERFORM cadastro.decidir(p_origem,p_destino,p_acao,p_versao,autor,coalesce(redes,ARRAY[]::text[]));
END $$;
REVOKE ALL ON FUNCTION public.cadastro_carteira(), public.cadastro_conferir(text,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cadastro_carteira(), public.cadastro_conferir(text,text,text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.cadastro_cliente(p_cliente text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE redes text[]; detalhe jsonb; cliente jsonb;
BEGIN
  IF NOT (gpo_acesso.pode('clientes.visao') OR gpo_acesso.pode('regulatorio.documentos') OR gpo_acesso.pode('higienizacao.ocorrencias')) THEN
    RAISE EXCEPTION 'Ficha indisponível para seu perfil.' USING ERRCODE='42501';
  END IF;
  redes=gpo_acesso.redes_catalogo();
  detalhe=cadastro.detalhar(p_cliente,coalesce(redes,ARRAY[]::text[]));
  SELECT c INTO cliente FROM jsonb_array_elements(public.cadastro_carteira()) c WHERE c->>'chave'=p_cliente;
  RETURN jsonb_build_object('cliente',cliente,'registros',coalesce((SELECT jsonb_agg(r) FROM jsonb_array_elements(detalhe->'registros') r WHERE
    (r->>'sistema'='Facilities' AND gpo_acesso.pode('clientes.visao') AND gpo_acesso.pode('facilities.demandas')) OR
    (r->>'sistema'='Regulatório' AND gpo_acesso.pode('regulatorio.documentos')) OR
    (r->>'sistema'='Higienização' AND gpo_acesso.pode('higienizacao.ocorrencias'))),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.cadastro_cliente(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cadastro_cliente(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.gpo_painel_consulta(p_area text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM gpo_acesso.exigir(p_area);
  RETURN cadastro.painel_consulta(p_area,coalesce(gpo_acesso.redes_catalogo(),ARRAY[]::text[]));
END $$;
REVOKE ALL ON FUNCTION public.gpo_painel_consulta(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gpo_painel_consulta(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.gpo_regulatorio_salvar(p_id uuid,p_origem text,p_versao integer,p_dados jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE autor text;
BEGIN
  PERFORM gpo_acesso.exigir('regulatorio.documentos',true);
  SELECT full_name INTO autor FROM public.profiles WHERE id=auth.uid() AND is_active;
  RETURN cadastro.regulatorio_salvar(p_id,p_origem,p_versao,p_dados,autor,auth.uid(),gpo_acesso.redes_catalogo());
END $$;
CREATE OR REPLACE FUNCTION public.gpo_regulatorio_historico(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM gpo_acesso.exigir('regulatorio.documentos');
  RETURN cadastro.regulatorio_historico(p_id,gpo_acesso.redes_catalogo());
END $$;
REVOKE ALL ON FUNCTION public.gpo_regulatorio_salvar(uuid,text,integer,jsonb),public.gpo_regulatorio_historico(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gpo_regulatorio_salvar(uuid,text,integer,jsonb),public.gpo_regulatorio_historico(uuid) TO authenticated;
