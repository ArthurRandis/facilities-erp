CREATE SCHEMA IF NOT EXISTS facilities_piloto;
SET search_path TO facilities_piloto, public;

CREATE TABLE IF NOT EXISTS clientes (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nome text NOT NULL, chave text NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS unidades_origem (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cliente_id integer NOT NULL REFERENCES clientes(id),
  nome text NOT NULL, chave text NOT NULL,
  UNIQUE (cliente_id, chave)
);
CREATE TABLE IF NOT EXISTS demandas (
  id text PRIMARY KEY, unidade_id integer NOT NULL REFERENCES unidades_origem(id),
  competencia date NOT NULL, chave_origem text NOT NULL UNIQUE,
  codigo text, folha text, ticket text, servico text, situacao text NOT NULL,
  venda_centavos integer, material_centavos integer, mao_obra_centavos integer,
  dados jsonb NOT NULL, linha_mensal jsonb NOT NULL, origem_hash text NOT NULL
);
CREATE INDEX IF NOT EXISTS demandas_unidade_competencia ON demandas(unidade_id, competencia);
ALTER TABLE facilities_piloto.demandas ADD COLUMN IF NOT EXISTS linha_consolidado integer;
ALTER TABLE facilities_piloto.demandas ADD COLUMN IF NOT EXISTS divergencias_origem text[] NOT NULL DEFAULT ARRAY[]::text[];
CREATE TABLE IF NOT EXISTS revisoes (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  demanda_id text NOT NULL REFERENCES demandas(id),
  anterior text NOT NULL, situacao text NOT NULL, observacao text NOT NULL,
  autor text NOT NULL, criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS revisoes_da_demanda ON revisoes(demanda_id, id DESC);

-- SLA histórico: somente conclusão registrada e coerente pode ser aferida.
-- Uma revisão de situação não inventa uma data de conclusão nem muda a origem.
CREATE OR REPLACE FUNCTION facilities_piloto.sla_dias(p_original text,p_situacao text,p_dados jsonb)
RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE inicio text:=p_dados->>'Abertura'; fim text:=p_dados->>'Conclusão'; dias integer;
BEGIN
  IF p_original IS DISTINCT FROM 'Concluído' OR p_situacao IS DISTINCT FROM 'Concluído'
    OR inicio IS NULL OR fim IS NULL OR inicio !~ '^\d{4}-\d{2}-\d{2}$' OR fim !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN NULL; END IF;
  dias=fim::date-inicio::date;
  IF dias<0 THEN RETURN NULL; END IF;
  RETURN dias;
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION facilities_piloto.sla_faixa(p_situacao text,p_dias integer)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT CASE WHEN p_situacao='Cancelado' THEN 'cancelado'
    WHEN p_situacao IS DISTINCT FROM 'Concluído' THEN 'andamento'
    WHEN p_dias IS NULL OR p_dias<0 THEN 'sem_dados'
    WHEN p_dias<=10 THEN 'bom' WHEN p_dias<=15 THEN 'alerta'
    WHEN p_dias<=29 THEN 'perigoso' ELSE 'extremo' END
$$;
