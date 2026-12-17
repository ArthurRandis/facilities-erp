-- Executar depois do esquema Facilities e do cadastro de perfis e carteiras.
CREATE TABLE IF NOT EXISTS facilities_piloto.acessos (
  perfil_id uuid PRIMARY KEY REFERENCES public.profiles(id),
  nivel text NOT NULL CHECK (nivel IN ('consulta','gestor'))
);
CREATE TABLE IF NOT EXISTS facilities_piloto.clientes_vinculados (
  origem_id integer PRIMARY KEY REFERENCES facilities_piloto.clientes(id),
  cliente_id uuid NOT NULL REFERENCES public.clients(id)
);
ALTER TABLE facilities_piloto.revisoes ADD COLUMN IF NOT EXISTS autor_perfil_id uuid REFERENCES public.profiles(id);
REVOKE ALL ON SCHEMA facilities_piloto FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA facilities_piloto FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA facilities_piloto FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE VIEW facilities_piloto.minha_carteira AS
SELECT CASE WHEN gpo_acesso.nivel('facilities.demandas')='EDIT' THEN 'gestor' ELSE 'consulta' END AS nivel, p.full_name AS nome, v.origem_id
FROM public.profiles p
JOIN facilities_piloto.clientes_vinculados v ON v.cliente_id=ANY(gpo_acesso.carteira(p.id))
WHERE p.id=auth.uid() AND p.is_active;

CREATE OR REPLACE VIEW facilities_piloto.fichas_da_carteira AS
SELECT d.id,d.codigo,d.folha,d.ticket,d.servico,d.situacao AS original,
       coalesce(r.situacao,d.situacao) AS situacao,coalesce(r.id,0) AS versao,
       d.venda_centavos AS venda,d.material_centavos AS material,d.mao_obra_centavos AS mao_obra,
       c.nome AS cliente,u.nome AS unidade,u.id AS unidade_id,d.dados->>'Conclusão' AS conclusao,
       d.dados,d.linha_mensal,
       sla.dias AS sla_dias,facilities_piloto.sla_faixa(coalesce(r.situacao,d.situacao),sla.dias) AS sla_faixa,
       d.competencia,d.linha_consolidado,d.divergencias_origem
FROM facilities_piloto.demandas d
JOIN facilities_piloto.unidades_origem u ON u.id=d.unidade_id
JOIN facilities_piloto.clientes c ON c.id=u.cliente_id
LEFT JOIN LATERAL (SELECT id,situacao FROM facilities_piloto.revisoes rev
                    WHERE rev.demanda_id=d.id ORDER BY id DESC LIMIT 1) r ON true
CROSS JOIN LATERAL (SELECT facilities_piloto.sla_dias(d.situacao,coalesce(r.situacao,d.situacao),d.dados) AS dias) sla
WHERE EXISTS (SELECT 1 FROM facilities_piloto.minha_carteira m WHERE m.origem_id=c.id);

CREATE OR REPLACE FUNCTION public.facilities_painel() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE nivel text; nome text; lista jsonb; valores boolean;
BEGIN
  PERFORM gpo_acesso.exigir('facilities.demandas');
  SELECT CASE WHEN gpo_acesso.nivel('facilities.demandas')='EDIT' THEN 'gestor' ELSE 'consulta' END,p.full_name INTO nivel,nome
    FROM public.profiles p WHERE p.id=auth.uid() AND p.is_active;
  valores=gpo_acesso.pode('facilities.valores');
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.cliente,q.unidade,q.codigo,q.id),'[]'::jsonb) INTO lista FROM
    (SELECT id,codigo,folha,ticket,servico,original,situacao,versao,CASE WHEN valores THEN venda END AS venda,
      CASE WHEN valores THEN material END AS material,CASE WHEN valores THEN mao_obra END AS mao_obra,cliente,unidade,unidade_id,conclusao,sla_dias,sla_faixa,competencia
     FROM facilities_piloto.fichas_da_carteira) q;
  RETURN jsonb_build_object('perfil',nivel,'usuario',nome,'demandas',lista,'mostrarValores',valores);
END $$;

CREATE OR REPLACE FUNCTION public.facilities_ficha(p_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE registro jsonb; valores boolean;
BEGIN
  PERFORM gpo_acesso.exigir('facilities.demandas');
  valores=gpo_acesso.pode('facilities.valores');
  SELECT to_jsonb(f) INTO registro FROM facilities_piloto.fichas_da_carteira f WHERE f.id=p_id;
  IF registro IS NULL THEN RAISE EXCEPTION 'Demanda indisponível para esta carteira.' USING ERRCODE='42501'; END IF;
  IF NOT valores THEN
    -- Não devolve o consolidado bruto nem a linha mensal, que podem conter preços e anotações financeiras.
    registro=registro || jsonb_build_object('venda',NULL,'material',NULL,'mao_obra',NULL,'linha_mensal',NULL,'linha_consolidado',NULL,'divergencias_origem',ARRAY[]::text[],
      'dados',(SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb) FROM jsonb_each(registro->'dados')
        WHERE key IN ('Código Pavão','Código de folha','Ticket','Família','Vendedor','Operador','Técnico','Abertura','Recebimento','Prazo','Conclusão','Status','Data peça','Data mão de obra','Envio p/ pagto. de material','Receb. operação pós-pagto. material','Envio p/ pagto. de mão de obra') OR key LIKE 'SLA %'));
  END IF;
  RETURN registro || jsonb_build_object('revisoes',(
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id DESC),'[]'::jsonb) FROM
      (SELECT id,anterior,situacao,CASE WHEN valores THEN observacao ELSE NULL END AS observacao,autor,criado_em FROM facilities_piloto.revisoes WHERE demanda_id=p_id) r));
END $$;

CREATE OR REPLACE FUNCTION public.facilities_revisar(p_id text,p_situacao text,p_observacao text,p_versao integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE versao integer; situacao text; nome text;
BEGIN
  PERFORM gpo_acesso.exigir('facilities.demandas',true);
  SELECT m.nome INTO nome FROM facilities_piloto.demandas d JOIN facilities_piloto.unidades_origem u ON u.id=d.unidade_id
    JOIN facilities_piloto.minha_carteira m ON m.origem_id=u.cliente_id
    WHERE d.id=p_id FOR UPDATE OF d;
  IF NOT FOUND THEN RAISE EXCEPTION 'Edição indisponível para esta carteira.' USING ERRCODE='42501'; END IF;
  IF p_situacao IS NULL OR p_situacao NOT IN ('Pendente','Em atendimento','Aguardando orçamento','Aguardando aprovação','Execução agendada','Em execução','Concluído','Cancelado','Sem histórico')
    OR nullif(btrim(p_observacao),'') IS NULL OR length(btrim(p_observacao))>2000 OR p_versao IS NULL OR p_versao<0
    THEN RAISE EXCEPTION 'Confira a situação, a observação e a versão da ficha.' USING ERRCODE='22023'; END IF;
  SELECT f.versao,f.situacao INTO versao,situacao FROM facilities_piloto.fichas_da_carteira f WHERE f.id=p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demanda indisponível para esta carteira.' USING ERRCODE='42501'; END IF;
  IF versao<>p_versao THEN RAISE EXCEPTION 'Esta ficha recebeu outra revisão. Reabra e confira os dados.' USING ERRCODE='40001'; END IF;
  INSERT INTO facilities_piloto.revisoes(demanda_id,anterior,situacao,observacao,autor,autor_perfil_id)
    VALUES(p_id,situacao,p_situacao,btrim(p_observacao),nome,auth.uid());
  RETURN public.facilities_ficha(p_id);
END $$;
REVOKE ALL ON FUNCTION public.facilities_painel(),public.facilities_ficha(text),public.facilities_revisar(text,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.facilities_painel(),public.facilities_ficha(text),public.facilities_revisar(text,text,text,integer) TO authenticated;

-- Dashboard e relatório não precisam receber nenhuma ficha ou valor individual.
CREATE OR REPLACE FUNCTION public.facilities_resumo(p_area text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE matriz jsonb;
BEGIN
  IF p_area IS NULL OR p_area NOT IN ('dashboard','relatorios') THEN RAISE EXCEPTION 'Área inválida.' USING ERRCODE='22023'; END IF;
  PERFORM gpo_acesso.exigir('facilities.'||p_area);
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.competencia,q.cliente,q.situacao,q.sla_faixa),'[]'::jsonb) INTO matriz FROM (
    SELECT cliente,situacao,sla_faixa,competencia,count(*)::int AS quantidade,coalesce(sum(sla_dias),0)::bigint AS dias_total
      FROM facilities_piloto.fichas_da_carteira GROUP BY competencia,cliente,situacao,sla_faixa
  ) q;
  RETURN jsonb_build_object('linhas',matriz,'slaDisponivel',true);
END $$;
REVOKE ALL ON FUNCTION public.facilities_resumo(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.facilities_resumo(text) TO authenticated;
