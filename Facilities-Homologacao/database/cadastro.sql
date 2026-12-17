CREATE SCHEMA IF NOT EXISTS cadastro;
REVOKE ALL ON SCHEMA cadastro FROM PUBLIC;

CREATE TABLE IF NOT EXISTS cadastro.clientes (
  chave text PRIMARY KEY, nome text NOT NULL, interno boolean NOT NULL,
  ativo boolean NOT NULL DEFAULT true
);
ALTER TABLE cadastro.clientes ADD COLUMN IF NOT EXISTS higiene boolean NOT NULL DEFAULT false;
ALTER TABLE cadastro.clientes ADD COLUMN IF NOT EXISTS cor_higiene text;
CREATE TABLE IF NOT EXISTS cadastro.origens (
  id text PRIMARY KEY, cliente text NOT NULL REFERENCES cadastro.clientes(chave),
  dados jsonb NOT NULL, ativo boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS origens_cliente ON cadastro.origens(cliente);
CREATE TABLE IF NOT EXISTS cadastro.decisoes (
  versao integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  origem text NOT NULL REFERENCES cadastro.origens(id),
  destino text REFERENCES cadastro.origens(id),
  acao text NOT NULL CHECK (acao IN ('vincular','separar','reabrir')),
  autor text NOT NULL, registrado_em timestamptz NOT NULL DEFAULT now(),
  opcoes jsonb NOT NULL,
  CHECK ((acao='vincular') = (destino IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS decisoes_origem ON cadastro.decisoes(origem,versao DESC);

-- Documentos operacionais têm identidade própria, separada da linha da planilha.
CREATE TABLE IF NOT EXISTS cadastro.regulatorio_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origem text NOT NULL REFERENCES cadastro.origens(id),
  aba text, linha integer, original jsonb,
  registro jsonb NOT NULL, versao integer NOT NULL DEFAULT 0 CHECK(versao>=0),
  UNIQUE(aba,linha),
  CHECK((aba IS NULL AND linha IS NULL AND original IS NULL) OR
        (aba IS NOT NULL AND linha>0 AND original IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS regulator_documentos_origem ON cadastro.regulatorio_documentos(origem);
CREATE TABLE IF NOT EXISTS cadastro.regulatorio_historico (
  documento uuid NOT NULL REFERENCES cadastro.regulatorio_documentos(id),
  versao integer NOT NULL CHECK(versao>0), autor text NOT NULL, autor_id uuid,
  anterior jsonb, posterior jsonb NOT NULL, registrado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(documento,versao)
);

CREATE OR REPLACE FUNCTION cadastro.importar(lote jsonb) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF jsonb_array_length(lote) < 1 THEN RAISE EXCEPTION 'Cadastro vazio.'; END IF;
  LOCK TABLE cadastro.origens IN SHARE ROW EXCLUSIVE MODE;
  UPDATE cadastro.clientes SET ativo=false WHERE ativo;
  UPDATE cadastro.origens SET ativo=false WHERE ativo;
  INSERT INTO cadastro.clientes(chave,nome,interno,higiene,cor_higiene)
    SELECT c->>'chave',c->>'nome',(c->>'interno')::boolean,c ? 'higiene',c->'higiene'->>'cor' FROM jsonb_array_elements(lote) c
    ON CONFLICT(chave) DO UPDATE SET nome=excluded.nome, ativo=true,higiene=excluded.higiene,cor_higiene=excluded.cor_higiene;
  INSERT INTO cadastro.origens(id,cliente,dados)
    SELECT u->>'id',c->>'chave',u FROM jsonb_array_elements(lote) c,
      jsonb_array_elements(c->'unidades') u
    ON CONFLICT(id) DO UPDATE SET dados=excluded.dados, ativo=true;
  -- A base importada é um retrato, não uma sincronização bidirecional. Uma
  -- mudança de posição/conteúdo na fonte exige conciliação explícita.
  IF EXISTS (
    SELECT 1 FROM cadastro.regulatorio_documentos d LEFT JOIN cadastro.origens o ON o.id=d.origem AND o.ativo
    WHERE o.id IS NULL OR o.dados->>'sistema'<>'Regulatório' OR
      (d.original IS NOT NULL AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(o.dados->'registros') r WHERE r=d.original))
  ) THEN RAISE EXCEPTION 'A origem regulatória mudou. Preserve a cópia homologada e confira as divergências antes de importar.' USING ERRCODE='22023'; END IF;
  INSERT INTO cadastro.regulatorio_documentos(origem,aba,linha,original,registro)
    SELECT o.id,r->>'aba',(r->>'linha')::integer,r,r
    FROM cadastro.origens o CROSS JOIN LATERAL jsonb_array_elements(o.dados->'registros') r
    WHERE o.ativo AND o.dados->>'sistema'='Regulatório' AND r->>'tipo'='Documento'
    ON CONFLICT(aba,linha) DO NOTHING;
END $$;

-- Um vínculo só vale enquanto as duas fontes estiverem presentes e forem compatíveis.
CREATE OR REPLACE VIEW cadastro.unidades AS
SELECT o.cliente,o.id,o.dados,coalesce(d.versao,0) AS versao,
       CASE WHEN d.acao='vincular' AND o.dados->'opcoes' ? d.destino THEN d.destino ELSE o.id END AS unidade_id,
       CASE WHEN jsonb_array_length(o.dados->'opcoes')=0 THEN 'referencia'
            WHEN d.acao='vincular' AND o.dados->'opcoes' ? d.destino THEN 'vincular'
            WHEN d.acao='separar' AND d.opcoes=o.dados->'opcoes' THEN 'separar'
            ELSE 'pendente' END AS estado,
       d.autor,d.registrado_em
FROM cadastro.origens o LEFT JOIN LATERAL (
  SELECT * FROM cadastro.decisoes WHERE origem=o.id ORDER BY versao DESC LIMIT 1
) d ON true WHERE o.ativo;

CREATE OR REPLACE VIEW cadastro.registros AS
SELECT u.cliente,u.id,u.unidade_id,u.dados,r AS registro
FROM cadastro.unidades u CROSS JOIN LATERAL jsonb_array_elements(coalesce(u.dados->'registros','[]'::jsonb)) r
WHERE u.dados->>'sistema'<>'Regulatório'
UNION ALL
SELECT u.cliente,u.id,u.unidade_id,u.dados,
  d.registro || jsonb_build_object('documentoId',d.id,'versao',d.versao)
FROM cadastro.unidades u JOIN cadastro.regulatorio_documentos d ON d.origem=u.id;

CREATE OR REPLACE FUNCTION cadastro.listar(permitidas text[]) RETURNS jsonb
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('chave',c.chave,'nome',c.nome,'interno',c.interno,
    'unidades',coalesce((SELECT jsonb_agg((u.dados - 'registros') || jsonb_build_object(
      'estado',u.estado,'versao',u.versao,'unidadeId',u.unidade_id,'autor',u.autor,'data',u.registrado_em)
      ORDER BY u.dados->>'nome',u.id) FROM cadastro.unidades u WHERE u.cliente=c.chave),'[]'::jsonb))
    ORDER BY c.nome),'[]'::jsonb)
  FROM cadastro.clientes c WHERE c.ativo AND (permitidas IS NULL OR c.chave=ANY(permitidas))
$$;

-- Os registros são carregados somente ao abrir a ficha e conservam a origem individual.
CREATE OR REPLACE FUNCTION cadastro.detalhar(p_cliente text,permitidas text[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cadastro.clientes c WHERE c.ativo AND c.chave=p_cliente
    AND (permitidas IS NULL OR c.chave=ANY(permitidas))) THEN
    RAISE EXCEPTION 'Cliente indisponível na sua carteira.' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object('cliente',cadastro.listar(ARRAY[p_cliente])->0,
    'registros',coalesce((SELECT jsonb_agg((r - 'painel') || jsonb_build_object('origem',u.id,
      'unidadeId',u.unidade_id,'sistema',u.dados->>'sistema') ORDER BY u.id,r->>'aba',(r->>'linha')::integer)
      FROM cadastro.registros u CROSS JOIN LATERAL (SELECT u.registro AS r) reg
      WHERE u.cliente=p_cliente),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION cadastro.decidir(p_origem text,p_destino text,p_acao text,p_versao integer,
  p_autor text,permitidas text[]) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item cadastro.unidades%ROWTYPE;
BEGIN
  PERFORM 1 FROM cadastro.origens WHERE id=p_origem AND ativo
    AND (permitidas IS NULL OR cliente=ANY(permitidas)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unidade indisponível.' USING ERRCODE='42501'; END IF;
  SELECT * INTO item FROM cadastro.unidades WHERE id=p_origem;
  IF p_versao IS DISTINCT FROM item.versao THEN
    RAISE EXCEPTION 'Outra pessoa já conferiu esta unidade. Atualize o cadastro.' USING ERRCODE='40001';
  END IF;
  IF p_acao IS NULL OR p_acao NOT IN ('vincular','separar','reabrir')
    OR (p_acao='reabrir' AND item.estado NOT IN ('separar','vincular'))
    OR (p_acao<>'reabrir' AND item.estado<>'pendente')
    OR (p_acao='vincular')<>(p_destino IS NOT NULL)
    OR (p_destino IS NOT NULL AND (NOT (item.dados->'opcoes' ? p_destino) OR NOT EXISTS (
      SELECT 1 FROM cadastro.unidades WHERE id=p_destino AND cliente=item.cliente AND estado='referencia'
    ))) THEN RAISE EXCEPTION 'Confira a unidade selecionada.' USING ERRCODE='22023'; END IF;
  INSERT INTO cadastro.decisoes(origem,destino,acao,autor,opcoes)
    VALUES(p_origem,p_destino,p_acao,p_autor,item.dados->'opcoes');
END $$;
-- Projeção restrita aos dados de consulta que cada tela efetivamente usa.
CREATE OR REPLACE FUNCTION cadastro.painel_consulta(p_area text,permitidas text[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE resultado jsonb;
BEGIN
  IF p_area NOT IN ('regulatorio.documentos','higienizacao.ocorrencias','higienizacao.central',
    'higienizacao.faltas','higienizacao.substituicoes','higienizacao.clientes','higienizacao.operadores','higienizacao.relatorios') THEN
    RAISE EXCEPTION 'Painel indisponível.' USING ERRCODE='22023';
  END IF;
  IF p_area='higienizacao.clientes' THEN
    RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('cliente',c.nome,'clienteChave',c.chave,'corCliente',c.cor_higiene) ORDER BY c.nome)
      FROM cadastro.clientes c WHERE c.ativo AND NOT c.interno AND c.higiene
      AND (permitidas IS NULL OR c.chave=ANY(permitidas))),'[]'::jsonb);
  END IF;
  WITH itens AS (
    SELECT c.nome AS cliente,c.chave, u.id,u.dados,u.registro AS r
    FROM cadastro.registros u JOIN cadastro.clientes c ON c.chave=u.cliente
    CROSS JOIN LATERAL (SELECT u.registro AS r) reg
    WHERE c.ativo AND NOT c.interno AND (permitidas IS NULL OR c.chave=ANY(permitidas))
      AND ((p_area='regulatorio.documentos' AND u.dados->>'sistema'='Regulatório')
        OR (p_area LIKE 'higienizacao.%' AND u.dados->>'sistema'='Higienização'
          AND (p_area<>'higienizacao.faltas' OR r->>'tipo'='Falta')
          AND (p_area<>'higienizacao.substituicoes' OR r->>'tipo'='Substituição')))
  ), projecao AS (
    SELECT DISTINCT CASE
      WHEN p_area='higienizacao.operadores' THEN jsonb_build_object('responsavel',r->'painel'->>'responsavel','corResponsavel',r->'painel'->>'corResponsavel')
      ELSE jsonb_build_object('cliente',cliente,'clienteChave',chave,'unidade',dados->>'nome','unidadeId',id,'codigo',dados->>'codigo',
        'tipo',r->>'tipo','titulo',r->>'titulo','status',r->>'status','data',r->>'data','final',r->>'final',
        'aba',r->>'aba','linha',r->'linha','documentoId',r->>'documentoId','versao',r->'versao',
        'responsavel',r->'painel'->>'responsavel','tipoDoc',r->'painel'->>'tipoDoc',
        'demanda',r->'painel'->>'demanda','corCliente',r->'painel'->>'corCliente','corResponsavel',r->'painel'->>'corResponsavel',
        'dataOcorrencia',r->'painel'->>'dataOcorrencia','statusFalta',r->'painel'->>'statusFalta','atendimento',r->'painel'->>'atendimento')
      END AS item FROM itens
  ) SELECT coalesce(jsonb_agg(item ORDER BY item->>'cliente',item->>'unidade',item->>'data',item->>'linha'),'[]'::jsonb)
      INTO resultado FROM projecao;
  RETURN resultado;
END $$;

-- O aplicativo só pode alterar os campos operacionais explicitamente incluídos.
CREATE OR REPLACE FUNCTION cadastro.regulatorio_salvar(p_id uuid,p_origem text,p_versao integer,p_dados jsonb,
  p_autor text,p_autor_id uuid,permitidas text[]) RETURNS uuid
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE atual cadastro.regulatorio_documentos%ROWTYPE; anterior jsonb; novo jsonb; campo text; valor text; inicio text; fim text;
BEGIN
  PERFORM 1 FROM cadastro.origens o JOIN cadastro.clientes c ON c.chave=o.cliente
    WHERE o.id=p_origem AND o.ativo AND c.ativo AND NOT c.interno AND o.dados->>'sistema'='Regulatório'
      AND (permitidas IS NULL OR c.chave=ANY(permitidas)) FOR SHARE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unidade indisponível para esta carteira.' USING ERRCODE='42501';
  END IF;
  -- Serialização com a importação das origens e com a gravação de documentos.
  IF p_id IS NOT NULL THEN
    SELECT * INTO atual FROM cadastro.regulatorio_documentos WHERE id=p_id AND origem=p_origem FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Documento indisponível para esta unidade.' USING ERRCODE='42501'; END IF;
    IF p_versao IS DISTINCT FROM atual.versao THEN RAISE EXCEPTION 'Este documento já foi alterado. Atualize e confira.' USING ERRCODE='40001'; END IF;
    anterior=atual.registro;
  ELSIF p_versao IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Versão inválida.' USING ERRCODE='22023'; END IF;
  IF p_dados IS NULL OR jsonb_typeof(p_dados)<>'object' OR
     EXISTS(SELECT 1 FROM jsonb_object_keys(p_dados) k WHERE k NOT IN ('titulo','status','data','final','responsavel','tipoDoc')) THEN
    RAISE EXCEPTION 'Confira os campos do documento.' USING ERRCODE='22023';
  END IF;
  FOREACH campo IN ARRAY ARRAY['titulo','status','data','final','responsavel','tipoDoc'] LOOP
    IF jsonb_typeof(p_dados->campo) IS DISTINCT FROM 'string' OR length(p_dados->>campo)>250 THEN
      RAISE EXCEPTION 'Confira o campo %.',campo USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF btrim(p_dados->>'titulo')='' OR (p_dados->>'status' NOT IN ('Pendente','Não contratado','Aguard. Documentação','Aguardando Decisão','Em processo','Protocolado','Vigente')
    AND (anterior IS NULL OR p_dados->>'status' IS DISTINCT FROM anterior->>'status')) THEN
    RAISE EXCEPTION 'Informe o documento e um status válido.' USING ERRCODE='22023';
  END IF;
  FOREACH campo IN ARRAY ARRAY['data','final'] LOOP
    valor=p_dados->>campo;
    IF valor<>'' AND (anterior IS NULL OR valor IS DISTINCT FROM anterior->>campo) THEN
      BEGIN
        IF valor !~ '^\d{4}-\d{2}-\d{2}$' OR to_char(valor::date,'YYYY-MM-DD')<>valor THEN RAISE EXCEPTION 'Data inválida'; END IF;
      EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Informe uma data válida no formato AAAA-MM-DD.' USING ERRCODE='22023'; END;
    END IF;
  END LOOP;
  inicio=p_dados->>'data'; fim=p_dados->>'final';
  IF inicio ~ '^\d{4}-\d{2}-\d{2}$' AND fim ~ '^\d{4}-\d{2}-\d{2}$' AND fim<inicio
    AND (anterior IS NULL OR inicio IS DISTINCT FROM anterior->>'data' OR fim IS DISTINCT FROM anterior->>'final') THEN
    RAISE EXCEPTION 'O vencimento não pode ser anterior à emissão.' USING ERRCODE='22023'; END IF;
  novo=coalesce(anterior,jsonb_build_object('aba','Portal','linha',0,'tipo','Documento')) ||
    jsonb_build_object('titulo',btrim(p_dados->>'titulo'),'status',p_dados->>'status','data',inicio,'final',fim,
      'painel',jsonb_build_object('responsavel',btrim(p_dados->>'responsavel'),'tipoDoc',btrim(p_dados->>'tipoDoc')));
  IF p_id IS NULL THEN
    INSERT INTO cadastro.regulatorio_documentos(origem,registro,versao) VALUES(p_origem,novo,1) RETURNING id INTO p_id;
    p_versao=1;
  ELSE
    IF novo=anterior THEN RETURN p_id; END IF;
    UPDATE cadastro.regulatorio_documentos SET registro=novo,versao=versao+1 WHERE id=p_id RETURNING versao INTO p_versao;
  END IF;
  INSERT INTO cadastro.regulatorio_historico(documento,versao,autor,autor_id,anterior,posterior)
    VALUES(p_id,p_versao,p_autor,p_autor_id,anterior,novo);
  RETURN p_id;
END $$;
CREATE OR REPLACE FUNCTION cadastro.regulatorio_historico(p_id uuid,permitidas text[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM cadastro.regulatorio_documentos d JOIN cadastro.origens o ON o.id=d.origem
    JOIN cadastro.clientes c ON c.chave=o.cliente WHERE d.id=p_id AND o.ativo AND c.ativo
      AND (permitidas IS NULL OR c.chave=ANY(permitidas))) THEN
    RAISE EXCEPTION 'Documento indisponível para esta carteira.' USING ERRCODE='42501';
  END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('versao',versao,'autor',autor,'data',registrado_em,
    'anterior',anterior,'posterior',posterior) ORDER BY versao DESC)
    FROM cadastro.regulatorio_historico WHERE documento=p_id),'[]'::jsonb);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA cadastro FROM PUBLIC;
