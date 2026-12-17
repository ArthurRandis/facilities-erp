import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

export const periodo = '2026-06-01';
const abaMes = 'JUN | 2026';
const competencias = new Map([
  ['JUN | 2026',['2026-06-01',21]],['JUL | 2026',['2026-07-01',37]],['AGO | 2026',['2026-08-01',27]],
  ['SET | 2026',['2026-09-01',27]],['OUT | 2026',['2026-10-01',16]],['NOV | 2026',['2026-11-01',9]],
  ['2026-11',['2026-11-01',17]],['2026-12',['2026-12-01',15]]
]);
const chaves = ['ID', 'Código Pavão', 'Código de folha', 'Ticket', 'Cliente', 'Loja', 'Tipo de serviço', 'Status', 'Venda', 'Custo peça', 'Custo mão de obra', 'Aba de origem', 'Chave da origem', 'Histórico'];
export function normalizar(valor) {
  return String(valor ?? '').trim().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}
export const chaveCliente=nome=>normalizar(nome).replace(/^smart[- ]fit$/, 'smart-fit');

function valorCelula(celula) {
  const raw = celula.value;
  let v = raw;
  if (raw && typeof raw === 'object' && ('formula' in raw || 'sharedFormula' in raw)) v = raw.result ?? null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (v?.richText) return v.richText.map(part => part.text).join('');
  if (v?.error) return { erroExcel: v.error };
  return v ?? null;
}
function centavos(v) {
  if (v == null || v === '') return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw Error('Valor monetário inválido na planilha.');
  return Math.round(v * 100);
}
const legenda = row => Array.from({length:row.cellCount}, (_, i) => String(valorCelula(row.getCell(i + 1)) ?? ''));
const celulas = (row, headers) => headers.map((_, i) => valorCelula(row.getCell(i + 1)));

async function lerPlanilha(pasta) {
  const candidatas = (await readdir(pasta)).filter(n => /^Controle de Demandas.*\.xlsx$/iu.test(n) && !n.startsWith('~'));
  if (candidatas.length !== 1) throw Error('Mantenha uma cópia da planilha Controle de Demandas na pasta Novo Projeto.');
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(path.join(pasta, candidatas[0]));
  return book;
}
export async function lerJunho(pasta) {
  const book=await lerPlanilha(pasta);
  const tabela = book.getWorksheet('Demandas'), mensal = book.getWorksheet(abaMes);
  if (!tabela || !mensal) throw Error('Abas de junho e Demandas são necessárias.');
  const campos = legenda(tabela.getRow(1)), colMes = legenda(mensal.getRow(2));
  if (chaves.some(k => !campos.includes(k))) throw Error('Confira os cabeçalhos da aba Demandas.');
  const meses = new Map();
  mensal.eachRow((row, n) => {
    if (n < 3) return;
    const vals = celulas(row, colMes);
    if (vals.slice(0,3).some(v => v != null && v !== '') || (vals[6] && vals[12])) meses.set(n, vals);
  });
  const vistos = new Set(), ids = new Set(), lote = [];
  tabela.eachRow((row, n) => {
    if (n < 2) return;
    const dados = Object.fromEntries(campos.map((c,i) => [c, valorCelula(row.getCell(i+1))]).filter(([c]) => c));
    if (dados['Aba de origem'] !== abaMes) return;
    const origem = String(dados['Chave da origem'] ?? '');
    const numero = /^\d+:(\d+)$/.exec(origem);
    const linha = numero ? Number(numero[1]) : 0, valores = meses.get(linha);
    if (!valores || vistos.has(linha) || !dados.ID || ids.has(dados.ID)) throw Error('Vínculo mensal ausente ou duplicado na linha '+n+'.');
    if (!dados.Cliente || !dados.Loja || !dados.Status || normalizar(dados.Cliente) !== normalizar(valores[6]) || normalizar(dados.Loja) !== normalizar(valores[7])) throw Error('Cliente ou unidade divergente na linha '+n+'.');
    const custos = ['Venda','Custo peça','Custo mão de obra'].map(k => centavos(dados[k]));
    if ([3,14,17].some((indice,i) => custos[i] !== centavos(valores[indice]))) throw Error('Valor divergente entre as abas na linha '+n+'.');
    const historico = JSON.parse(dados['Histórico'] || '[]');
    if (!Array.isArray(historico)) throw Error('Histórico inválido na linha '+n+'.');
    const fonteMensal = {aba:abaMes, linha, colunas:colMes, valores};
    const hash = createHash('sha256').update(JSON.stringify([dados,fonteMensal])).digest('hex');
    vistos.add(linha); ids.add(dados.ID); lote.push({dados,origem,custos,fonteMensal,hash,competencia:periodo,linhaConsolidado:n,divergencias:[]});
  });
  if (!lote.length || vistos.size !== meses.size) throw Error('Há demandas mensais sem correspondência no consolidado.');
  return lote;
}

// A aba Demandas é a visão atualizada; as abas mensais são evidência histórica.
// Diferenças de negócio só são aceitas quando registradas no histórico de atualização.
const paresMensais=[['Código Pavão',0],['Código de folha',1],['Ticket',2],['Venda',3],['Abertura',4],['Recebimento',5],
  ['Cliente',6],['Loja',7],['Vendedor',8],['Operador',9],['Técnico',10],['Família',11],['Tipo de serviço',12],
  ['Data peça',13],['Custo peça',14],['Data mão de obra',16],['Custo mão de obra',17],['Target',20],['Conclusão',25],['Status',27]];
const identidade=new Set(['Código Pavão','Código de folha','Ticket','Cliente','Loja']);
const datas=new Set(['Abertura','Recebimento','Data peça','Data mão de obra','Conclusão']);
const monetarios=new Set(['Venda','Custo peça','Custo mão de obra','Target']);
const cabecalhoMensal=['COD. PAVÃO','CÓDIGO DE FOLHA','TICKET','VENDA','ABERTURA','RECEBIMENTO','CLIENTE','LOJA','VENDEDOR','OPERADOR','TÉCNICO','FAMÍLIA','TIPO DE SERVIÇO','DATA PEÇA','CUSTO PEÇA','SLA PEÇA','DATA MO','CUSTO MO','SLA MO','CUSTO FINAL','TARGET','DIF R$','LUCRO BRUTO','SOBRA %','DATA ABERTURA','DATA CONCLUSÃO','SLA FINAL','STATUS'];
function comparar(campo,valor){
  if(datas.has(campo)&&valor==='1899-12-30')return '';
  if(monetarios.has(campo)){
    if(valor==='-'||valor===''||valor==null)return '';
    return String(centavos(valor));
  }
  return normalizar(valor);
}
export async function lerHistorico(pasta){
  const livro=await lerPlanilha(pasta),tabela=livro.getWorksheet('Demandas');
  if(!tabela)throw Error('A aba Demandas é necessária.');
  const campos=legenda(tabela.getRow(1));
  if([...new Set([...chaves,...paresMensais.map(([k])=>k)])].some(k=>!campos.includes(k)))throw Error('Confira os cabeçalhos da aba Demandas.');
  const fontes=new Map(),contagens=new Map(),ids=new Set(),chavesOrigem=new Set(),lote=[];
  for(const [aba] of competencias){
    if(/^\d{4}-\d{2}$/.test(aba))continue;
    const mensal=livro.getWorksheet(aba);if(!mensal)throw Error('Aba mensal ausente: '+aba);
    const colunas=legenda(mensal.getRow(2)),linhas=new Map();
    if(cabecalhoMensal.some((c,i)=>colunas[i]!==c))throw Error('Cabeçalho mensal divergente: '+aba);
    mensal.eachRow((row,n)=>{if(n<3)return;const valores=celulas(row,colunas);if(valores.slice(0,3).some(v=>v!=null&&v!=='')||(valores[6]&&valores[12]))linhas.set(n,valores);});
    fontes.set(aba,{colunas,linhas,vistos:new Set(),prefixo:null});
  }
  tabela.eachRow((row,n)=>{
    if(n<2)return;
    const dados=Object.fromEntries(campos.map((c,i)=>[c,valorCelula(row.getCell(i+1))]).filter(([c])=>c));
    if(Object.values(dados).every(v=>v==null||v===''))return;
    const aba=dados['Aba de origem'],competencia=competencias.get(aba)?.[0],fonte=fontes.get(aba);
    if(!competencia||!/^fac-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(dados.ID||'')||ids.has(dados.ID)||!dados.Cliente||!dados.Loja||!dados.Status)throw Error('Identidade ou competência inválida na linha '+n+'.');
    const custos=['Venda','Custo peça','Custo mão de obra'].map(k=>centavos(dados[k]));
    const historico=JSON.parse(dados.Histórico||'[]');if(!Array.isArray(historico))throw Error('Histórico inválido na linha '+n+'.');
    let origem=String(dados['Chave da origem']??''),fonteMensal=null,divergencias=[];
    if(fonte){
      const m=/^(\d+):(\d+)$/.exec(origem),linha=m?Number(m[2]):0,valores=fonte.linhas.get(linha);
      if(!m||!valores||fonte.vistos.has(linha)||(fonte.prefixo&&m[1]!==fonte.prefixo))throw Error('Vínculo mensal inválido na linha '+n+'.');
      const alterados=new Set(historico.filter(h=>h.acao==='Atualização'&&Array.isArray(h.campos)).flatMap(h=>h.campos));
      if(alterados.has('Conclusão do serviço'))alterados.add('Conclusão');
      for(const [campo,i] of paresMensais){
        if(comparar(campo,dados[campo])===comparar(campo,valores[i]))continue;
        if(identidade.has(campo)||!alterados.has(campo))throw Error('Divergência sem confirmação de histórico na linha '+n+' ('+campo+').');
        divergencias.push(campo);
      }
      fonte.prefixo=m[1];fonte.vistos.add(linha);fonteMensal={aba,linha,colunas:fonte.colunas,valores};
    }else{
      // Cadastros nativos possuem ID próprio, sem chave de linha mensal. Não inventar uma aba.
      if(origem||!historico.some(h=>h.acao==='Cadastro'))throw Error('Cadastro sem procedência na linha '+n+'.');
      origem='consolidado:'+dados.ID;
    }
    if(chavesOrigem.has(origem))throw Error('Chave de origem repetida na linha '+n+'.');
    ids.add(dados.ID);chavesOrigem.add(origem);contagens.set(aba,(contagens.get(aba)||0)+1);
    const hash=createHash('sha256').update(JSON.stringify([dados,fonteMensal])).digest('hex');
    lote.push({dados,origem,custos,fonteMensal,hash,competencia,linhaConsolidado:n,divergencias});
  });
  for(const [aba,[,esperado]] of competencias){const f=fontes.get(aba);if(contagens.get(aba)!==esperado||(f&&f.vistos.size!==f.linhas.size))throw Error('Quantidade ou vínculo de origem divergente: '+aba+'. Confira a cópia de homologação.');}
  return lote;
}

export function loteCorporativo(registros){return registros.map(r=>({dados:r.dados,origem:r.origem,custos:r.custos,mensal:r.fonteMensal,hash:r.hash,cliente:chaveCliente(r.dados.Cliente),unidade:normalizar(r.dados.Loja),competencia:r.competencia,linha_consolidado:r.linhaConsolidado,divergencias:r.divergencias}));}

export async function importar(db, lote) {
  await db.transaction(async tx => {
    const idsRecebidos=new Set(lote.map(item=>item.dados.ID));
    const periodos=[...new Set(lote.map(x=>x.competencia??periodo))];
    const anteriores=await tx.query('SELECT id FROM demandas WHERE competencia=ANY($1::date[])',[periodos]);
    if(anteriores.rows.some(r=>!idsRecebidos.has(r.id))) throw Error('Uma demanda já importada deixou de constar na origem. Confira a planilha antes de continuar.');
    for (const {dados:d,origem,custos,fonteMensal,hash,competencia=periodo,linhaConsolidado,divergencias=[]} of lote) {
      const antigo = (await tx.query('SELECT origem_hash FROM demandas WHERE id=$1',[d.ID])).rows[0];
      if (antigo) {
        if (antigo.origem_hash !== hash) throw Error('Uma demanda da cópia de origem mudou. Compare-a antes de atualizar a homologação.');
        await tx.query('UPDATE demandas SET linha_consolidado=$2,divergencias_origem=$3 WHERE id=$1',[d.ID,linhaConsolidado,divergencias]);continue;
      }
      const cliente = await tx.query('INSERT INTO clientes(nome,chave) VALUES($1,$2) ON CONFLICT(chave) DO UPDATE SET chave=excluded.chave RETURNING id',[d.Cliente,chaveCliente(d.Cliente)]);
      const unidade = await tx.query('INSERT INTO unidades_origem(cliente_id,nome,chave) VALUES($1,$2,$3) ON CONFLICT(cliente_id,chave) DO UPDATE SET chave=excluded.chave RETURNING id',[cliente.rows[0].id,d.Loja,normalizar(d.Loja)]);
      await tx.query('INSERT INTO demandas(id,unidade_id,competencia,chave_origem,codigo,folha,ticket,servico,situacao,venda_centavos,material_centavos,mao_obra_centavos,dados,linha_mensal,origem_hash,linha_consolidado,divergencias_origem) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15,$16,$17)',[d.ID,unidade.rows[0].id,competencia,origem,d['Código Pavão'],d['Código de folha'],d.Ticket,d['Tipo de serviço'],d.Status,...custos,JSON.stringify(d),JSON.stringify(fonteMensal),hash,linhaConsolidado,divergencias]);
    }
  });
}
