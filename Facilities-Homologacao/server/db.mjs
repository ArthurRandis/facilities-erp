import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { lerHistorico, importar } from './importar.mjs';
import { prepararCadastro } from './cadastro.mjs';

const pastas = new WeakMap();
const cadastros = new WeakMap();

async function garantirCadastro(db) {
  if (!cadastros.has(db)) {
    cadastros.set(db, prepararCadastro(db, pastas.get(db)).catch(erro => {
      cadastros.delete(db);
      console.error('Cadastro indisponível:', erro.message);
      throw Object.assign(Error('Confira as planilhas de cadastro na pasta Novo Projeto.'), {status: 503});
    }));
  }
  await cadastros.get(db);
}

export async function listarCadastro(db) {
  await garantirCadastro(db);
  return (await db.query('SELECT cadastro.listar(NULL) AS redes')).rows[0].redes;
}

export async function consultarPainel(db, area) {
  await garantirCadastro(db);
  return (await db.query('SELECT cadastro.painel_consulta($1,NULL) AS linhas',[area])).rows[0].linhas;
}

function erroRegulatorio(erro) {
  const status={'42501':403,'40001':409,'22023':400,'22P02':400}[erro.code];
  return status?Object.assign(erro,{status}):erro;
}
export async function salvarDocumento(db,pedido,autor) {
  await garantirCadastro(db);
  try{
    return (await db.query('SELECT cadastro.regulatorio_salvar($1,$2,$3,$4::jsonb,$5,NULL,NULL) AS id',
      [pedido.p_id,pedido.p_origem,pedido.p_versao,JSON.stringify(pedido.p_dados),autor])).rows[0].id;
  }catch(erro){throw erroRegulatorio(erro);}
}
export async function historicoDocumento(db,id) {
  await garantirCadastro(db);
  try{return (await db.query('SELECT cadastro.regulatorio_historico($1,NULL) AS eventos',[id])).rows[0].eventos;}
  catch(erro){throw erroRegulatorio(erro);}
}

export async function detalharCadastro(db, cliente) {
  await garantirCadastro(db);
  try {
    return (await db.query('SELECT cadastro.detalhar($1,NULL) AS ficha', [cliente])).rows[0].ficha;
  } catch (erro) {
    if (erro.code === '42501') throw Object.assign(erro,{status:403});
    throw erro;
  }
}

export async function decidirCadastro(db, pedido, autor) {
  const {origem, destino, acao, versao} = pedido;
  if (!cadastros.has(db) || !Number.isInteger(versao)) {
    throw Object.assign(Error('Abra o cadastro e confira a unidade.'), {status: 400});
  }
  await cadastros.get(db);
  try {
    await db.query('SELECT cadastro.decidir($1,$2,$3,$4,$5,NULL)', [origem, destino ?? null, acao, versao, autor]);
  } catch (erro) {
    const status = {'40001':409, '42501':403, '22023':400}[erro.code];
    if (status) throw Object.assign(erro, {status});
    throw erro;
  }
}

export const situacoes = ['Pendente','Em atendimento','Aguardando orçamento','Aguardando aprovação','Execução agendada','Em execução','Concluído','Cancelado','Sem histórico'];

export async function abrirBase(diretorio, planilhas) {
  const lote = await lerHistorico(planilhas);
  const db = new PGlite(diretorio);
  try {
    await db.exec(await readFile(new URL('../database/facilities.sql', import.meta.url),'utf8'));
    await importar(db,lote);
    pastas.set(db, planilhas);
    return db;
  } catch (e) { await db.close(); throw e; }
}
const vinculos = ' FROM demandas d JOIN unidades_origem u ON u.id=d.unidade_id JOIN clientes c ON c.id=u.cliente_id LEFT JOIN LATERAL (SELECT id,situacao FROM revisoes WHERE demanda_id=d.id ORDER BY id DESC LIMIT 1) r ON true ';
const sla = "facilities_piloto.sla_dias(d.situacao,coalesce(r.situacao,d.situacao),d.dados)";
const campos = "d.id,d.codigo,d.folha,d.ticket,d.servico,d.situacao AS original,coalesce(r.situacao,d.situacao) AS situacao,coalesce(r.id,0) AS versao,d.venda_centavos AS venda,d.material_centavos AS material,d.mao_obra_centavos AS mao_obra,c.nome AS cliente,u.nome AS unidade,u.id AS unidade_id,d.dados->>'Conclusão' AS conclusao,"+sla+" AS sla_dias,facilities_piloto.sla_faixa(coalesce(r.situacao,d.situacao),"+sla+") AS sla_faixa,d.competencia::text AS competencia";
export async function listar(db) {
  return (await db.query('SELECT '+campos+vinculos+' ORDER BY c.nome,u.nome,d.codigo,d.id')).rows;
}
export async function ficha(db,id) {
  const row = (await db.query('SELECT '+campos+',d.dados,d.linha_mensal,d.linha_consolidado,d.divergencias_origem'+vinculos+' WHERE d.id=$1',[id])).rows[0];
  if (!row) return null;
  row.revisoes = (await db.query('SELECT id,anterior,situacao,observacao,autor,criado_em FROM revisoes WHERE demanda_id=$1 ORDER BY id DESC',[id])).rows;
  return row;
}
export async function revisar(db,id,pedido,autor) {
  const status = pedido.situacao, nota = String(pedido.observacao ?? '').trim();
  if (!situacoes.includes(status) || !nota || nota.length>2000 || !Number.isInteger(pedido.versao) || pedido.versao<0)
    throw Object.assign(Error('Preencha a situação e uma observação de até 2.000 caracteres.'),{status:400});
  return db.transaction(async tx => {
    const original = (await tx.query('SELECT situacao FROM demandas WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if (!original) throw Object.assign(Error('Demanda não encontrada.'),{status:404});
    const ultima = (await tx.query('SELECT id,situacao FROM revisoes WHERE demanda_id=$1 ORDER BY id DESC LIMIT 1',[id])).rows[0];
    if ((ultima?.id ?? 0) !== pedido.versao) throw Object.assign(Error('Esta ficha recebeu outra revisão. Reabra a ficha e confira os dados.'),{status:409});
    await tx.query('INSERT INTO revisoes(demanda_id,anterior,situacao,observacao,autor) VALUES($1,$2,$3,$4,$5)',[id,ultima?.situacao ?? original.situacao,status,nota,autor]);
    return ficha(tx,id);
  });
}
