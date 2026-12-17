BEGIN;
CREATE TEMP TABLE lote ON COMMIT DROP AS SELECT x.* FROM jsonb_to_recordset(
  convert_from(decode('__LOTE__','base64'),'utf8')::jsonb
) AS x(dados jsonb, origem text, custos integer[], mensal jsonb, hash text, cliente text, unidade text);
DO $$ BEGIN
  IF (SELECT count(*) FROM lote)<>21 OR (SELECT count(DISTINCT dados->>'ID') FROM lote)<>21 THEN
    RAISE EXCEPTION 'A cópia de junho precisa ter 21 demandas distintas.';
  END IF;
  IF EXISTS(SELECT 1 FROM facilities_piloto.demandas d LEFT JOIN lote l ON d.id=l.dados->>'ID'
    WHERE d.competencia=date '2026-06-01' AND (l.hash IS NULL OR d.origem_hash<>l.hash))
    THEN RAISE EXCEPTION 'A origem mudou. A carga anterior foi preservada.'; END IF;
END $$;
INSERT INTO facilities_piloto.clientes(nome,chave)
SELECT DISTINCT ON (cliente) dados->>'Cliente',cliente FROM lote ORDER BY cliente,origem ON CONFLICT(chave) DO NOTHING;
INSERT INTO facilities_piloto.unidades_origem(cliente_id,nome,chave)
SELECT DISTINCT ON(c.id,l.unidade) c.id,l.dados->>'Loja',l.unidade FROM lote l JOIN facilities_piloto.clientes c ON c.chave=l.cliente
ORDER BY c.id,l.unidade,l.origem ON CONFLICT(cliente_id,chave) DO NOTHING;
INSERT INTO facilities_piloto.demandas(id,unidade_id,competencia,chave_origem,codigo,folha,ticket,servico,situacao,
   venda_centavos,material_centavos,mao_obra_centavos,dados,linha_mensal,origem_hash)
SELECT l.dados->>'ID',u.id,date '2026-06-01',l.origem,l.dados->>'Código Pavão',l.dados->>'Código de folha',
   l.dados->>'Ticket',l.dados->>'Tipo de serviço',l.dados->>'Status',l.custos[1],l.custos[2],l.custos[3],l.dados,l.mensal,l.hash
FROM lote l JOIN facilities_piloto.clientes c ON c.chave=l.cliente
JOIN facilities_piloto.unidades_origem u ON u.cliente_id=c.id AND u.chave=l.unidade ON CONFLICT(id) DO NOTHING;
-- Neste ambiente recém-criado o cadastro de redes nasce da própria cópia de Facilities.
INSERT INTO public.clients(name) SELECT nome FROM facilities_piloto.clientes ON CONFLICT(name) DO NOTHING;
INSERT INTO facilities_piloto.clientes_vinculados(origem_id,cliente_id)
SELECT o.id,c.id FROM facilities_piloto.clientes o JOIN public.clients c ON c.name=o.nome ON CONFLICT(origem_id) DO NOTHING;
COMMIT;
