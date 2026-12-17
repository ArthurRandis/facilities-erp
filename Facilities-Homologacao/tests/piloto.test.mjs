import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {abrirBase, listar, ficha} from '../server/db.mjs';
import {lerJunho, lerHistorico, importar} from '../server/importar.mjs';
import {servidor} from '../server/http.mjs';
import {transporteLocal} from './http-local.mjs';
import {horasDesde,pendencias,critico,unicas} from '../src/painel-dados.ts';

test('Painéis: vencimento, agrupamento, confirmação e contagem sem domingos',()=>{
  const agora=new Date('2026-12-14T08:00:00-03:00');
  assert.equal(horasDesde('2026-12-12',agora,true),24);
  assert.equal(horasDesde('2026-12-12',agora,false),48);
  const falta=(linha,unidade,data,atendimento='',status='Procurando Diarista')=>({
    linha,aba:'Faltas',tipo:'Falta',unidade,clienteChave:'rede',data,dataOcorrencia:data,atendimento,status
  });
  const registros=[falta(1,'101 - Loja A','2026-12-10','2026-12-11','Com Diarista'),falta(2,'Loja A','2026-12-11'),falta(3,'Loja A','2026-12-12'),falta(4,'101 - Loja A','2026-12-13'),falta(5,'101 - Loja A','2026-12-14')];
  const abertas=pendencias(registros,agora);
  assert.equal(abertas.length,1);assert.equal(abertas[0].linha,5);assert.equal(abertas[0].inicio,'2026-12-12');
  assert.equal(abertas[0].diasRegistrados,2);assert.equal(abertas[0].faixa,'Em atenção');
  assert.equal(critico({final:'2027-01-13'},'2026-12-14'),true);
  assert.equal(critico({final:'2027-01-14'},'2026-12-14'),false);
  assert.equal(critico({final:'2026-02-31'},'2026-12-14'),false);
  assert.equal(unicas([{demanda:'a'},{demanda:'a'},{demanda:'b'}]),2);
});

const pasta=fileURLToPath(new URL('../../',import.meta.url));
test('Importação, fichas, permissões e revisões do piloto de junho',async t=>{
  const db=await abrirBase(undefined,pasta);
  t.after(()=>db.close());
  const historico=await listar(db),registros=historico.filter(r=>r.competencia==='2026-06-01');
  assert.equal(historico.length,169);assert.equal(new Set(historico.map(r=>r.id)).size,169);
  assert.deepEqual(Object.fromEntries([...new Set(historico.map(r=>r.competencia))].sort().map(c=>[c,historico.filter(r=>r.competencia===c).length])),{'2026-06-01':21,'2026-07-01':37,'2026-08-01':27,'2026-09-01':27,'2026-10-01':16,'2026-11-01':26,'2026-12-01':15});
  const completo=await lerHistorico(pasta);assert.equal(completo.filter(r=>r.fonteMensal===null).length,32);assert.equal(completo.filter(r=>r.divergencias.length>0).length,7);
  for(const [k,v] of Object.entries({venda:42241805,material:1275868,mao_obra:11588166}))assert.equal(historico.reduce((s,r)=>s+(r[k]??0),0),v);
  const nativo=completo.find(r=>r.fonteMensal===null),fn=await ficha(db,nativo.dados.ID);assert.equal(fn.linha_mensal,null);assert.equal(fn.linha_consolidado,nativo.linhaConsolidado);assert.deepEqual(fn.dados,nativo.dados);
  const divergente=completo.find(r=>r.divergencias.includes('Status')),fd=await ficha(db,divergente.dados.ID);assert.equal(fd.original,divergente.dados.Status);assert.deepEqual(fd.linha_mensal,divergente.fonteMensal);assert.deepEqual(fd.divergencias_origem,divergente.divergencias);
  assert.equal(registros.length,21);assert.equal(new Set(registros.map(r=>r.id)).size,21);
  assert.equal(new Set(registros.map(r=>r.cliente)).size,7);assert.equal(new Set(registros.map(r=>r.unidade_id)).size,19);
  assert.equal(registros.filter(r=>r.situacao==='Concluído').length,20);assert.equal(registros.filter(r=>r.situacao==='Cancelado').length,1);
  assert.deepEqual(Object.fromEntries(['bom','alerta','perigoso','extremo','cancelado'].map(f=>[f,registros.filter(r=>r.sla_faixa===f).length])),{bom:8,alerta:3,perigoso:2,extremo:7,cancelado:1});
  assert.equal(registros.reduce((s,r)=>s+(r.sla_dias??0),0),385);
  assert.equal(registros.filter(r=>r.sla_dias===0).length,2);
  for(const [dias,faixa] of [[0,'bom'],[10,'bom'],[11,'alerta'],[15,'alerta'],[16,'perigoso'],[29,'perigoso'],[30,'extremo'],[null,'sem_dados'],[-1,'sem_dados']]){
    const {rows}=await db.query("SELECT facilities_piloto.sla_faixa('Concluído',$1) AS v",[dias]);assert.equal(rows[0].v,faixa);
  }
  for(const [original,situacao,abertura,conclusao,esperado] of [
    ['Concluído','Concluído','2026-06-03','2026-06-03',0],['Concluído','Concluído','2026-06-03','2026-07-03',30],
    ['Concluído','Concluído','2026-06-03','2026-06-02',null],['Concluído','Concluído','2026-02-30','2026-03-03',null],
    ['Concluído','Concluído','2026-06-03',null,null],['Concluído','Em atendimento','2026-06-03','2026-07-03',null],
    ['Pendente','Concluído','2026-06-03','2026-07-03',null],['Cancelado','Cancelado','2026-06-03','2026-07-03',null]
  ]){const {rows}=await db.query('SELECT facilities_piloto.sla_dias($1,$2,$3::jsonb) AS v',[original,situacao,JSON.stringify({Abertura:abertura,Conclusão:conclusao})]);assert.equal(rows[0].v,esperado);}
  for(const [k,v] of Object.entries({venda:5901287,material:52500,mao_obra:1662602}))assert.equal(registros.reduce((s,r)=>s+r[k],0),v);
  const lote=await lerJunho(pasta);assert.ok(lote.every(r=>completo.find(c=>c.dados.ID===r.dados.ID)?.hash===r.hash));await importar(db,completo);assert.equal((await listar(db)).length,169);
  const alterado=structuredClone(lote);alterado[0].hash='outra origem';
  await assert.rejects(importar(db,alterado),/mudou/);
  for(const r of registros){
    const f=await ficha(db,r.id);assert.equal(f.dados.ID,r.id);assert.equal(f.dados.Ticket,f.ticket);
    assert.equal(f.linha_mensal.aba,'JUN | 2026');assert.equal(f.revisoes.length,0);
  }
  const app=servidor({base:()=>db,dist:fileURLToPath(new URL('../dist/',import.meta.url)),controle:'apenas-no-teste',autor:'teste local'});
  const enviar=transporteLocal(app);
  const req=(p,method='GET',body,cookie='',extra={})=>enviar(p,{method,headers:{'Content-Type':'application/json',cookie,...extra},body:body===undefined?undefined:JSON.stringify(body)});
  async function sessao(perfil){
    const {convite}=await (await req('/local/convite','POST',{perfil},'',{Authorization:'Bearer apenas-no-teste'})).json();
    const r=await req('/api/sessao','POST',{convite});assert.equal(r.status,200);
    assert.equal((await req('/api/sessao','POST',{convite})).status,401);
    return r.headers.get('set-cookie').split(';')[0];
  }
  const rota='/api/demandas/'+registros[0].id,pedido={situacao:'Em atendimento',observacao:'Conferência de teste',versao:0};
  assert.equal((await req('/api/demandas')).status,401);assert.equal((await req('/local/convite','POST',{perfil:'gestor'})).status,403);
  const consulta=await sessao('consulta'), gestor=await sessao('gestor');
  const cadastro = '/api/cadastro';
  assert.equal((await req(cadastro,'GET',undefined,consulta)).status,403);
  const carregar = async () => (await req(cadastro,'GET',undefined,gestor)).json();
  const redes = await carregar();
  assert.equal(redes.filter(r=>r.chave==='smart-fit').length,1);
  assert.ok(redes.find(r=>r.interno).unidades.every(u=>u.sistema==='Estoque'));
  const campneus = redes.find(r=>r.chave==='campneus');
  const detalhe = '/api/cadastro/cliente?chave=campneus';
  assert.equal((await req(detalhe)).status,401);
  assert.equal((await req(detalhe,'GET',undefined,consulta)).status,403);
  assert.equal((await req('/api/cadastro/cliente?chave=inexistente','GET',undefined,gestor)).status,403);
  const lerFicha = async chave => (await req('/api/cadastro/cliente?chave='+encodeURIComponent(chave),'GET',undefined,gestor)).json();
  const fichaCliente = await lerFicha('campneus');
  assert.equal(fichaCliente.cliente.chave,'campneus');
  assert.equal(fichaCliente.registros.filter(r=>r.sistema==='Regulatório').length,99);
  assert.ok(fichaCliente.registros.some(r=>r.sistema==='Facilities' && r.idDemanda));
  assert.ok(campneus.unidades.every(u=>!('registros' in u)));
  const painel=async(area)=> (await req('/api/painel/'+area,'GET',undefined,gestor)).json();
  assert.equal((await req('/api/painel/regulatorio.documentos','GET',undefined,consulta)).status,403);
  const documentos=await painel('regulatorio.documentos'), faltas=await painel('higienizacao.faltas'), subs=await painel('higienizacao.substituicoes');
  assert.equal(documentos.length,2489);assert.equal(faltas.length,141);assert.equal(subs.length,18);
  assert.ok(documentos.some(r=>r.responsavel&&r.tipoDoc));
  assert.ok(faltas.every(r=>r.tipo==='Falta'&&r.demanda&&r.corCliente));
  assert.equal(faltas.filter(r=>r.atendimento).length,118);
  assert.ok(subs.every(r=>r.tipo==='Substituição'));
  assert.equal((await painel('higienizacao.clientes')).length,7);
  assert.ok(fichaCliente.registros.every(r=>!('painel' in r)));
  const todasFichas = await Promise.all(redes.map(r=>lerFicha(r.chave)));
  const todosRegistros = todasFichas.flatMap(f=>f.registros);
  assert.equal(todosRegistros.filter(r=>r.sistema==='Facilities').length,169);
  assert.equal(todosRegistros.filter(r=>r.sistema==='Regulatório').length,2489);
  assert.ok(todosRegistros.some(r=>r.tipo==='Falta' && r.status==='Com Diarista'));
  assert.ok(todosRegistros.some(r=>r.tipo==='Substituição' && r.status==='Realizada'));
  assert.ok(todosRegistros.some(r=>r.tipo==='Documento' && r.final==='2030-07-28'));
  assert.ok(todosRegistros.every(r=>!('responsavel' in r) && !('observacoes' in r) && !('venda' in r)));
  for(const d of registros) assert.equal(todosRegistros.filter(r=>r.idDemanda===d.id).length,1);
  const origem = campneus.unidades.find(u=>u.nome==='JOÃO PESSOA' && u.sistema==='Facilities');
  assert.equal(origem.estado,'pendente');
  assert.equal(new Set(campneus.unidades.filter(u=>origem.opcoes.includes(u.id)).map(u=>u.codigo)).size,2);
  const decisao = {origem:origem.id,destino:origem.opcoes[0],acao:'vincular',versao:0};
  assert.equal((await req(cadastro,'POST',decisao,consulta)).status,403);
  assert.equal((await req(cadastro,'POST',{...decisao,destino:redes.find(r=>r.chave==='smart-fit').unidades[0].id},gestor)).status,400);
  const concorrentes = await Promise.all([req(cadastro,'POST',decisao,gestor),req(cadastro,'POST',decisao,gestor)]);
  assert.deepEqual(concorrentes.map(r=>r.status).sort(),[200,409]);
  const conferir = async () => (await carregar()).find(r=>r.chave==='campneus').unidades.find(u=>u.id===origem.id);
  const ligada = await conferir();
  assert.equal(ligada.unidadeId,decisao.destino);
  assert.equal(ligada.autor,'teste local');
  assert.ok((await lerFicha('campneus')).registros.filter(r=>r.origem===origem.id).every(r=>r.unidadeId===decisao.destino));
  assert.equal((await req(cadastro,'POST',{...decisao,acao:'reabrir',destino:null,versao:ligada.versao},gestor)).status,200);
  const reaberta = await conferir();
  assert.equal(reaberta.estado,'pendente');
  assert.ok((await lerFicha('campneus')).registros.filter(r=>r.origem===origem.id).every(r=>r.unidadeId===origem.id));
  assert.equal((await req(cadastro,'POST',{...decisao,acao:'separar',destino:null,versao:reaberta.versao},gestor)).status,200);
  assert.equal((await conferir()).estado,'separar');
  assert.equal((await req(rota,'GET',undefined,consulta)).status,200);
  assert.equal((await req(rota,'POST',pedido,consulta)).status,403);
  assert.equal((await req(rota,'POST',pedido,gestor,{Origin:'http://example.invalid'})).status,403);
  const respostas=await Promise.all([req(rota,'POST',pedido,gestor),req(rota,'POST',pedido,gestor)]);
  assert.deepEqual(respostas.map(r=>r.status).sort(),[200,409]);
  const nova=await (await req(rota,'GET',undefined,gestor)).json();
  assert.equal(nova.situacao,pedido.situacao);assert.equal(nova.revisoes.length,1);assert.equal(nova.original,registros[0].situacao);
  assert.equal(nova.sla_dias,null);assert.equal(nova.sla_faixa,'andamento');assert.equal((await listar(db)).find(r=>r.id===nova.id).sla_faixa,'andamento');
  await importar(db,completo);assert.equal((await ficha(db,registros[0].id)).versao,nova.versao);
  const docTeste=documentos[0],uriSalvar='/api/regulatorio/salvar';
  const editDoc={p_id:docTeste.documentoId,p_origem:docTeste.unidadeId,p_versao:0,p_dados:{titulo:docTeste.titulo,
    status:docTeste.status==='Pendente'?'Vigente':'Pendente',data:docTeste.data,final:docTeste.final,
    responsavel:docTeste.responsavel||'',tipoDoc:docTeste.tipoDoc||''}};
  assert.equal((await req(uriSalvar,'POST',editDoc,consulta)).status,403);
  const revisoesDoc=await Promise.all([req(uriSalvar,'POST',editDoc,gestor),req(uriSalvar,'POST',editDoc,gestor)]);
  assert.deepEqual(revisoesDoc.map(r=>r.status).sort(),[200,409]);
  const uriHist='/api/regulatorio/historico/'+docTeste.documentoId;
  assert.equal((await req(uriHist,'GET',undefined,consulta)).status,403);
  assert.equal((await (await req(uriHist,'GET',undefined,gestor)).json())[0].autor,'teste local');
  assert.equal((await req('/api/sair','POST',{},gestor)).status,200);assert.equal((await req(rota,'GET',undefined,gestor)).status,401);
});
