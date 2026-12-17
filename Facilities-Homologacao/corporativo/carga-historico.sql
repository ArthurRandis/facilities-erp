-- Executar em uma transação junto da sincronização do cadastro corporativo.
-- A chave do cliente é a única associação admitida; não cria carteiras nem associa por nome.
LOCK TABLE facilities_piloto.demandas, facilities_piloto.clientes, facilities_piloto.unidades_origem, facilities_piloto.clientes_vinculados IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE lote_historico ON COMMIT DROP AS SELECT x.* FROM jsonb_to_recordset(
  convert_from(decode('__LOTE__','base64'),'utf8')::jsonb
) AS x(dados jsonb, origem text, custos integer[], mensal jsonb, hash text, cliente text, unidade text,
       competencia date, linha_consolidado integer, divergencias text[]);
DO $$ BEGIN
  IF (SELECT count(*) FROM lote_historico)<>169 OR
     (SELECT count(DISTINCT dados->>'ID') FROM lote_historico)<>169 OR
     (SELECT count(DISTINCT origem) FROM lote_historico)<>169 OR
     (SELECT count(DISTINCT linha_consolidado) FROM lote_historico)<>169 OR
     (SELECT count(*) FROM lote_historico WHERE mensal IS NULL)<>32 OR
     (SELECT count(*) FROM lote_historico WHERE cardinality(divergencias)>0)<>7 OR
     EXISTS(SELECT 1 FROM lote_historico WHERE competencia IS NULL OR cliente IS NULL OR unidade IS NULL OR hash IS NULL
       OR cardinality(custos) IS DISTINCT FROM 3 OR linha_consolidado<2 OR divergencias IS NULL)
    THEN RAISE EXCEPTION 'O lote histórico não corresponde à cópia conferida.'; END IF;
  IF EXISTS(SELECT 1 FROM (VALUES (date '2026-06-01',21),(date '2026-07-01',37),(date '2026-08-01',27),
      (date '2026-09-01',27),(date '2026-10-01',16),(date '2026-11-01',26),(date '2026-12-01',15)) e(competencia,n)
      FULL JOIN (SELECT competencia,count(*) n FROM lote_historico GROUP BY competencia) l USING(competencia)
      WHERE e.n IS DISTINCT FROM l.n) THEN RAISE EXCEPTION 'Competências divergentes da cópia conferida.'; END IF;
  IF EXISTS(SELECT 1 FROM facilities_piloto.demandas d LEFT JOIN lote_historico l ON d.id=l.dados->>'ID'
    WHERE l.hash IS NULL OR d.origem_hash<>l.hash OR d.competencia<>l.competencia OR d.chave_origem<>l.origem)
    THEN RAISE EXCEPTION 'A origem mudou. Nenhuma demanda ou revisão anterior foi alterada.'; END IF;
  IF EXISTS(SELECT 1 FROM lote_historico l LEFT JOIN gpo_acesso.clientes_catalogo m ON m.chave=l.cliente
    LEFT JOIN cadastro.clientes c ON c.chave=m.chave AND NOT c.interno AND c.ativo WHERE c.chave IS NULL)
    THEN RAISE EXCEPTION 'Cliente de Facilities sem identidade exata no cadastro central.'; END IF;
END $$;
INSERT INTO facilities_piloto.clientes(nome,chave)
SELECT DISTINCT ON (cliente) dados->>'Cliente',cliente FROM lote_historico ORDER BY cliente,linha_consolidado ON CONFLICT(chave) DO NOTHING;
INSERT INTO facilities_piloto.clientes_vinculados(origem_id,cliente_id)
SELECT f.id,m.cliente_id FROM facilities_piloto.clientes f JOIN gpo_acesso.clientes_catalogo m ON m.chave=f.chave
ON CONFLICT(origem_id) DO NOTHING;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM facilities_piloto.clientes f JOIN gpo_acesso.clientes_catalogo m ON m.chave=f.chave
    LEFT JOIN facilities_piloto.clientes_vinculados v ON v.origem_id=f.id WHERE v.cliente_id IS DISTINCT FROM m.cliente_id)
    THEN RAISE EXCEPTION 'Identidade corporativa divergente. Carteiras preservadas.'; END IF;
END $$;
INSERT INTO facilities_piloto.unidades_origem(cliente_id,nome,chave)
SELECT DISTINCT ON(c.id,l.unidade) c.id,l.dados->>'Loja',l.unidade FROM lote_historico l JOIN facilities_piloto.clientes c ON c.chave=l.cliente
ORDER BY c.id,l.unidade,l.linha_consolidado ON CONFLICT(cliente_id,chave) DO NOTHING;
INSERT INTO facilities_piloto.demandas(id,unidade_id,competencia,chave_origem,codigo,folha,ticket,servico,situacao,
  venda_centavos,material_centavos,mao_obra_centavos,dados,linha_mensal,origem_hash,linha_consolidado,divergencias_origem)
SELECT l.dados->>'ID',u.id,l.competencia,l.origem,l.dados->>'Código Pavão',l.dados->>'Código de folha',l.dados->>'Ticket',
  l.dados->>'Tipo de serviço',l.dados->>'Status',l.custos[1],l.custos[2],l.custos[3],l.dados,coalesce(l.mensal,'null'::jsonb),l.hash,l.linha_consolidado,l.divergencias
FROM lote_historico l JOIN facilities_piloto.clientes c ON c.chave=l.cliente
JOIN facilities_piloto.unidades_origem u ON u.cliente_id=c.id AND u.chave=l.unidade ON CONFLICT(id) DO NOTHING;
-- Apenas metadados novos da conferência são preenchidos em registros preexistentes.
UPDATE facilities_piloto.demandas d SET linha_consolidado=l.linha_consolidado,divergencias_origem=l.divergencias
FROM lote_historico l WHERE d.id=l.dados->>'ID' AND (d.linha_consolidado IS DISTINCT FROM l.linha_consolidado OR d.divergencias_origem IS DISTINCT FROM l.divergencias);
DO $$ BEGIN
  IF (SELECT count(*) FROM facilities_piloto.demandas)<>169 THEN RAISE EXCEPTION 'Total após importação divergente.'; END IF;
END $$;
