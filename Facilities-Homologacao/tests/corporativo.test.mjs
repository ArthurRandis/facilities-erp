import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {fileURLToPath} from 'node:url';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {lerJunho,lerHistorico,loteCorporativo,normalizar} from '../server/importar.mjs';
import {prepararCadastro,lerCadastro} from '../server/cadastro.mjs';
import {servidor} from '../server/http.mjs';
import {servicoConvites} from '../server/convites.mjs';
import {createHash} from 'node:crypto';
import {transporteLocal} from './http-local.mjs';
import {apiLocal} from '../scripts/supabase-local.mjs';
import {abrirSessaoDeTeste,iniciarComLoginPorEmail} from '../scripts/conta-de-teste.mjs';

const arquivo=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const gestor='11111111-1111-4111-8111-111111111111',consulta='22222222-2222-4222-8222-222222222222',semNivel='33333333-3333-4333-8333-333333333333';
const admin='44444444-4444-4444-8444-444444444444';
test('Servidor de convites mantém o segredo privado e nunca envia a senha ao banco de aplicação',async()=>{
  const chamadas=[],id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  let existente=null,problema=false;
  const operar=servicoConvites({url:apiLocal,chave:'publica',admin:'privada',fetcher:async(url,init)=>{
    const rota=url.slice(apiLocal.length),body=JSON.parse(init.body);chamadas.push({rota,body,headers:init.headers});
    if(rota.endsWith('gpo_admin_criar_convite'))return Response.json(id);
    if(rota.endsWith('gpo_convite_reservar'))return Response.json({id,email:'novo@facilities.invalid',existente});
    if(rota.endsWith('/admin/users'))return Response.json({id:consulta});
    if(rota.endsWith('grant_type=password'))return Response.json({user:{id:consulta},access_token:'temporario'});
    if(rota.endsWith('gpo_convite_concluir')&&problema)return Response.json({},{status:503});
    return Response.json(null);
  }});
  await assert.rejects(operar('criar',{},''),{status:401});
  const {link}=await operar('criar',{nome:'Novo',email:'novo@facilities.invalid',carteira:[],permissoes:{}},'Bearer sessao');
  const token=new URLSearchParams(new URL(link).hash.slice(1)).get('convite');
  assert.match(token,/^[a-f0-9]{64}$/);
  assert.equal(chamadas[0].body.p_hash,createHash('sha256').update(token).digest('hex'));
  assert.equal(chamadas[0].headers.Authorization,'Bearer sessao');
  await assert.rejects(operar('aceitar',{token,senha:'curta'}),{status:400});
  problema=true;await assert.rejects(operar('aceitar',{token,senha:'senha-ficticia-longa'}),{status:503});
  assert.ok(chamadas.some(c=>c.rota.endsWith('gpo_convite_liberar')));
  existente=consulta;problema=false;
  assert.deepEqual(await operar('aceitar',{token,senha:'senha-ficticia-longa'}),{ok:true});
  assert.equal(chamadas.filter(c=>c.rota.endsWith('/admin/users')).length,1);
  assert.ok(chamadas.some(c=>c.rota.endsWith('/auth/v1/logout?scope=local')));
  assert.ok(chamadas.filter(c=>c.rota.includes('/rest/')).every(c=>!JSON.stringify(c.body).includes('senha-ficticia-longa')&&!JSON.stringify(c.body).includes(token)));
});
test('Convites: autorização, uso único, recuperação e carteira aplicada atomicamente',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  await db.exec("CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,raw_app_meta_data jsonb DEFAULT '{}'::jsonb);CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;");
  await db.exec(await arquivo('corporativo/cadastros-homologacao.sql'));
  await db.exec(await arquivo('database/facilities.sql'));
  await db.exec(await arquivo('corporativo/permissoes.sql'));
  await db.exec(await arquivo('corporativo/convites.sql'));await db.exec(await arquivo('corporativo/convites.sql'));
  for(const [id,nome] of [[admin,'Admin'],[gestor,'Gestor']]){
    await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[id,id+'@facilities.invalid']);
    await db.query('INSERT INTO public.profiles(id,full_name) VALUES($1,$2)',[id,nome]);
  }
  await db.query('INSERT INTO gpo_acesso.administradores VALUES($1)',[admin]);
  const cliente='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  await db.query("INSERT INTO public.clients(id,name) VALUES($1,'Cliente teste')",[cliente]);
  async function como(role,id,sql,args=[]){return db.transaction(async tx=>{
    await tx.exec('SET LOCAL ROLE '+role);await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[id||'']);
    return (await tx.query(sql,args)).rows[0]?.v;
  });}
  const adm=(sql,args)=>como('authenticated',admin,sql,args),serv=(sql,args)=>como('service_role','',sql,args);
  const criar='SELECT public.gpo_admin_criar_convite($1,$2,$3::jsonb,$4::uuid[],$5) AS v';
  const listar='SELECT public.gpo_admin_convites() AS v',reservar='SELECT public.gpo_convite_reservar($1,$2) AS v';
  const concluir='SELECT public.gpo_convite_concluir($1,$2,$3) AS v';
  const reemitir='SELECT public.gpo_admin_reemitir_convite($1,$2) AS v';
  const cancelar='SELECT public.gpo_admin_cancelar_convite($1) AS v';
  const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64),reserva='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const args=['novo@facilities.invalid','Novo usuário',JSON.stringify({'facilities.demandas':'VIEW'}),[cliente],a];
  await assert.rejects(como('authenticated',gestor,criar,args),{code:'42501'});
  await assert.rejects(como('anon','',listar),{code:'42501'});
  await assert.rejects(adm(criar,['real@example.com',...args.slice(1)]),{code:'22023'});
  await assert.rejects(adm(criar,[...args.slice(0,2),JSON.stringify({'facilities.dashboard':'EDIT'}),...args.slice(3)]),{code:'22023'});
  const id=await adm(criar,args);await assert.rejects(adm(criar,args),{code:'23505'});
  const pendentes=await adm(listar);assert.equal(pendentes[0].estado,'pendente');assert.equal(pendentes[0].id,id);assert.ok(!JSON.stringify(pendentes).includes(a));
  await assert.rejects(adm(reservar,[a,reserva]),{code:'42501'});
  await adm(reemitir,[id,b]);assert.equal(await serv(reservar,[a,reserva]),null);
  assert.equal((await serv(reservar,[b,reserva])).email,args[0]);
  assert.equal(await serv(reservar,[b,reserva]),null);
  await assert.rejects(adm(cancelar,[id]),{code:'22023'});
  await db.query("INSERT INTO auth.users(id,email,raw_app_meta_data) VALUES($1,$2,$3::jsonb)",[consulta,args[0],JSON.stringify({gpo_convite_id:id})]);
  await assert.rejects(como('authenticated',consulta,'SELECT public.gpo_sessao() AS v'),{code:'42501'});
  const lista=await adm('SELECT public.gpo_admin_lista() AS v');assert.ok(!lista.usuarios.some(u=>u.id===consulta));
  await assert.rejects(adm("SELECT public.gpo_admin_salvar($1,0,'Novo',true,'{}'::jsonb,ARRAY[]::uuid[]) AS v",[consulta]),{code:'42501'});
  await assert.rejects(serv(concluir,[b,reserva,gestor]),{code:'22023'});
  await serv('SELECT public.gpo_convite_liberar($1,$2)',[b,reserva]);
  await assert.rejects(adm(cancelar,[id]),{code:'22023'});
  assert.equal((await serv(reservar,[b,reserva])).existente,consulta);
  await serv(concluir,[b,reserva,consulta]);
  const sessao=await como('authenticated',consulta,'SELECT public.gpo_sessao() AS v');
  assert.equal(sessao.admin,false);assert.equal(sessao.permissoes['facilities.demandas'],'VIEW');assert.deepEqual(sessao.carteira,[cliente]);
  assert.equal(await serv(reservar,[b,reserva]),null);await assert.rejects(adm(reemitir,[id,c]),{code:'22023'});
  assert.equal((await adm(listar))[0].estado,'aceito');
  const id2=await adm(criar,['cancelar@facilities.invalid',...args.slice(1,4),c]);
  await db.query("UPDATE gpo_acesso.convites SET expira_em=now()-interval '1 hour' WHERE id=$1",[id2]);
  assert.equal(await serv(reservar,[c,reserva]),null);assert.equal((await adm(listar)).find(x=>x.id===id2).estado,'expirado');
  await adm(cancelar,[id2]);assert.equal((await adm(listar)).find(x=>x.id===id2).estado,'cancelado');
});
test('O Windows recupera uma credencial ilegível e reutiliza a senha na reabertura', {skip:process.platform!=='win32'}, async t=>{
  const pasta=await mkdtemp(path.join(tmpdir(),'facilities-cred-teste-'));
  t.after(()=>rm(pasta,{recursive:true,force:true}));
  const roteiro=fileURLToPath(new URL('./credenciais-corporativas.ps1',import.meta.url));
  execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',roteiro,'-PastaTeste',pasta],{stdio:'pipe'});
});

test('O piloto habilita login por e-mail, fecha o cadastro e reaplica uma configuração antiga uma vez',async()=>{
  const config=await arquivo('corporativo/config.toml');
  for(const [secao,valor] of [['auth','false'],['auth.email','true']]){
    const bloco=config.split('['+secao+']')[1].split(/^\s*\[/m)[0];
    assert.equal(/^enable_signup\s*=\s*(true|false)\s*$/m.exec(bloco)?.[1],valor);
  }
  const inicial={chave:'publica1'}, nova={chave:'publica2'};
  const certo={external:{email:true},disable_signup:true};
  const antigo={external:{email:false},disable_signup:true};
  const inesperado=()=>assert.fail('Reinicialização inesperada');
  const lerConfiguracao=(...passos)=>async(rota,chave,corpo,token,metodo)=>{
    assert.equal(rota,'/auth/v1/settings');
    const [esperada,resultado]=passos.shift();
    assert.equal(chave,esperada); assert.equal(token,chave);
    assert.equal(corpo,undefined); assert.equal(metodo,'GET');
    return Response.json(resultado);
  };
  assert.equal(await iniciarComLoginPorEmail(()=>inicial,inesperado,lerConfiguracao(['publica1',certo])),inicial);
  for(const anterior of [antigo,{external:{email:true},disable_signup:false}]){
    assert.equal(await iniciarComLoginPorEmail(()=>inicial,()=>nova,lerConfiguracao(['publica1',anterior],['publica2',certo])),nova);
  }
  await assert.rejects(iniciarComLoginPorEmail(()=>inicial,()=>nova,lerConfiguracao(['publica1',antigo],['publica2',antigo])),/cadastro público fechado/);
  await assert.rejects(iniciarComLoginPorEmail(()=>inicial,inesperado,lerConfiguracao(['publica1',{}])),/não informou/);
  await assert.rejects(iniciarComLoginPorEmail(()=>inicial,inesperado,()=>Response.json({},{status:503})),/HTTP 503/);
});

test('Recuperação de senha respeita a confirmação e o ID da conta de teste',async()=>{
  const p={perfil:'gestor',password:'senha-ficticia-de-teste',chave:'publica-teste',admin:'admin-teste'};
  const sucesso=()=>Response.json({user:{id:gestor}});
  const negado=()=>Response.json({error_code:'invalid_credentials'},{status:400});
  const indisponivel=()=>Response.json({},{status:503});
  const inesperado=()=>assert.fail('Operação administrativa inesperada');
  assert.deepEqual(await abrirSessaoDeTeste(p,sucesso,inesperado),{user:{id:gestor}});
  await assert.rejects(abrirSessaoDeTeste({...p,recuperar:true},indisponivel,inesperado),/HTTP 503/);
  const emailDesativado=()=>Response.json({error_code:'email_provider_disabled'},{status:422});
  await assert.rejects(abrirSessaoDeTeste(p,emailDesativado,inesperado),/HTTP 422, email_provider_disabled/);
  for(const [perfil,exitCode] of [['gestor',21],['consulta',22],['admin',23]]){
    await assert.rejects(abrirSessaoDeTeste({...p,perfil},rota=>{
      assert.equal(rota,'/auth/v1/token?grant_type=password');
      return negado();
    },()=>perfil==='gestor'?gestor:consulta),{exitCode});
  }
  for(const id of ['',gestor]){
    const chamadas=[];
    const requisitar=(...args)=>{
      chamadas.push(args);
      return chamadas.length===1?negado():sucesso();
    };
    const sessao=await abrirSessaoDeTeste({...p,recuperar:Boolean(id)},requisitar,()=>id);
    assert.equal(sessao.user.id,gestor);
    assert.equal(chamadas.length,3);
    assert.equal(chamadas[1][0],'/auth/v1/admin/users'+(id?'/'+id:''));
    assert.equal(chamadas[1][4]??'POST',id?'PUT':'POST');
    if(id)assert.deepEqual(chamadas[1][2],{password:p.password});
  }
});
test('Carteiras, vigência, níveis, autoria e carga idempotente no PostgreSQL',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  // O serviço Auth é substituído somente na identidade da sessão deste banco de testes.
  await db.exec("CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,raw_app_meta_data jsonb DEFAULT '{}'::jsonb);CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;");
  await db.exec(await arquivo('corporativo/cadastros-homologacao.sql'));
  await db.exec(await arquivo('database/facilities.sql'));await db.exec(await arquivo('corporativo/permissoes.sql'));await db.exec(await arquivo('corporativo/convites.sql'));await db.exec(await arquivo('corporativo/acesso.sql'));
  const linhas=await lerJunho(fileURLToPath(new URL('../../',import.meta.url)));
  const lote=linhas.map(r=>({dados:r.dados,origem:r.origem,custos:r.custos,mensal:r.fonteMensal,hash:r.hash,cliente:normalizar(r.dados.Cliente),unidade:normalizar(r.dados.Loja)}));
  const carga=(await arquivo('corporativo/carga.sql')).replace('__LOTE__',Buffer.from(JSON.stringify(lote)).toString('base64'));
  await db.exec(carga);await db.exec(carga);
  assert.equal((await db.query('select count(*)::int as n from facilities_piloto.demandas')).rows[0].n,21);
  for(const [id,nome] of [[gestor,'Gestor'],[consulta,'Consulta'],[semNivel,'Sem módulo'],[admin,'Admin']]){
    await db.query('INSERT INTO auth.users(id,email) VALUES ($1,$2)',[id,id+'@teste.invalid']);await db.query('INSERT INTO public.profiles(id,full_name) VALUES($1,$2)',[id,nome]);
  }
  await db.query("INSERT INTO facilities_piloto.acessos VALUES($1,'gestor'),($2,'consulta')",[gestor,consulta]);
  await db.query('INSERT INTO gpo_acesso.administradores VALUES($1)',[admin]);
  await db.exec('SELECT gpo_acesso.migrar_legado()');
  await db.query("INSERT INTO public.client_portfolio_owners(client_id,profile_id) SELECT v.cliente_id,CASE WHEN c.chave='smart-fit' THEN $1::uuid ELSE $2::uuid END FROM facilities_piloto.clientes_vinculados v JOIN facilities_piloto.clientes c ON c.id=v.origem_id WHERE c.chave IN ('smart-fit','campneus','w1 consultoria')",[consulta,gestor]);
  async function como(id,consultaSQL,params=[]){return db.transaction(async tx=>{
    await tx.exec('SET LOCAL ROLE authenticated');await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[id]);
    return (await tx.query(consultaSQL,params)).rows[0]?.v;
  });}
  const ver='SELECT public.facilities_painel() AS v',ficha='SELECT public.facilities_ficha($1) AS v',revisar="SELECT public.facilities_revisar($1,'Em atendimento','Conferido',0) AS v";
  const g=await como(gestor,ver), c=await como(consulta,ver);
  assert.equal(g.demandas.length,8);assert.equal(c.demandas.length,6);
  assert.equal(g.perfil,'gestor');assert.equal(c.perfil,'consulta');assert.equal(c.usuario,'Consulta');
  const sessao='SELECT public.gpo_sessao() AS v', listaAdmin='SELECT public.gpo_admin_lista() AS v', auditoria='SELECT public.gpo_admin_auditoria() AS v';
  const salvar='SELECT public.gpo_admin_salvar($1,$2,$3,$4,$5::jsonb,$6::uuid[]) AS v';
  assert.equal((await como(gestor,sessao)).permissoes['facilities.demandas'],'EDIT');
  assert.equal((await como(consulta,sessao)).permissoes['clientes.visao'],'BLOCKED');
  const sessaoAdmin=await como(admin,sessao);
  assert.equal(sessaoAdmin.admin,true);
  assert.ok(sessaoAdmin.recursos.every(r=>sessaoAdmin.permissoes[r.chave]===(r.editavel?'EDIT':'VIEW')));
  const global=await como(admin,ver);
  assert.equal(global.demandas.length,21);assert.equal(global.mostrarValores,true);assert.equal(global.perfil,'gestor');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.client_portfolio_owners WHERE profile_id=$1',[admin])).rows[0].n,0);
  // Novos recursos e clientes aparecem automaticamente, sem atribuições individuais.
  await db.exec("INSERT INTO gpo_acesso.recursos VALUES('teste.futuro','Teste','Recurso futuro',9999,true)");
  const futuro=(await db.query("INSERT INTO public.clients(name) VALUES('Cliente futuro de teste') RETURNING id")).rows[0].id;
  const novoAdmin=await como(admin,sessao),normalAtual=await como(gestor,sessao);
  assert.equal(novoAdmin.permissoes['teste.futuro'],'EDIT');assert.ok(novoAdmin.carteira.includes(futuro));
  assert.equal(normalAtual.permissoes['teste.futuro'],'BLOCKED');assert.ok(!normalAtual.carteira.includes(futuro));
  await db.query('UPDATE public.clients SET is_active=false WHERE id=$1',[futuro]);
  assert.ok(!(await como(admin,sessao)).carteira.includes(futuro));
  await db.query('DELETE FROM public.clients WHERE id=$1',[futuro]);
  await db.exec("DELETE FROM gpo_acesso.recursos WHERE chave='teste.futuro'");
  // Acesso global não ignora a desativação da identidade.
  await db.query('UPDATE public.profiles SET is_active=false WHERE id=$1',[admin]);
  await assert.rejects(como(admin,sessao),{code:'42501'});
  await assert.rejects(como(admin,ver),{code:'42501'});
  await db.query('UPDATE public.profiles SET is_active=true WHERE id=$1',[admin]);
  await assert.rejects(como(gestor,listaAdmin),{code:'42501'});
  await assert.rejects(como(consulta,auditoria),{code:'42501'});
  await assert.rejects(como(gestor,'SELECT * FROM gpo_acesso.permissoes'),{code:'42501'});
  const adm=await como(admin,listaAdmin), alvo=adm.usuarios.find(u=>u.id===gestor);
  await assert.rejects(como(gestor,salvar,[consulta,0,'Consulta',true,{'facilities.demandas':'EDIT'},[]]),{code:'42501'});
  await assert.rejects(como(admin,salvar,[admin,0,'Admin',false,{},[]]),{code:'42501'});
  await assert.rejects(como(admin,salvar,[gestor,0,'Gestor',true,{'facilities.dashboard':'EDIT'},alvo.carteira]),{code:'22023'});
  await assert.rejects(como(admin,salvar,[gestor,0,'Gestor',true,{'modulo.inexistente':'VIEW'},alvo.carteira]),{code:'22023'});
  assert.ok(c.demandas.every(d=>normalizar(d.cliente)==='smart-fit'));
  const pastaCadastro = fileURLToPath(new URL('../../',import.meta.url));
  await prepararCadastro(db,pastaCadastro);
  await db.exec(await arquivo('corporativo/cadastro.sql'));
  await db.exec('SELECT gpo_acesso.sincronizar_clientes();');
  const numeroClientes=(await db.query('SELECT count(*)::int AS n FROM public.clients')).rows[0].n;
  assert.ok(numeroClientes>7);
  await db.exec('SELECT gpo_acesso.sincronizar_clientes();');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.clients')).rows[0].n,numeroClientes);
  const catalogo = 'SELECT public.cadastro_carteira() AS v';
  const catalogoAdmin=await como(admin,catalogo);
  assert.equal(catalogoAdmin.length,(await db.query('SELECT count(*)::int AS n FROM cadastro.clientes WHERE ativo')).rows[0].n);
  assert.ok(catalogoAdmin.some(r=>r.interno));
  const redes = await como(gestor,catalogo);
  assert.deepEqual(redes.map(r=>r.chave).sort(),['campneus','w1 consultoria']);
  assert.deepEqual(await como(consulta,catalogo),[]);
  const detalhe = 'SELECT public.cadastro_cliente($1) AS v';
  const  fichaCampneus = await como(gestor,detalhe,['campneus']);
  assert.equal(fichaCampneus.cliente.chave,'campneus');
  assert.equal(fichaCampneus.registros.filter(r=>r.sistema==='Regulatório').length,99);
  const painelConsulta='SELECT public.gpo_painel_consulta($1) AS v';
  assert.equal((await como(admin,painelConsulta,['regulatorio.documentos'])).length,2489);
  assert.equal((await como(admin,painelConsulta,['higienizacao.faltas'])).length,141);
  assert.equal((await como(admin,painelConsulta,['higienizacao.substituicoes'])).length,18);
  assert.equal((await como(admin,painelConsulta,['higienizacao.clientes'])).length,7);
  const docsAutorizados=await como(gestor,painelConsulta,['regulatorio.documentos']);
  assert.equal(docsAutorizados.filter(r=>r.clienteChave==='campneus').length,99);
  assert.ok(docsAutorizados.every(r=>['campneus','w1 consultoria'].includes(r.clienteChave)));
  assert.ok(docsAutorizados.every(r=>!('painel' in r)&&!('valor' in r)&&!('observacoes' in r)));
  await assert.rejects(como(consulta,painelConsulta,['regulatorio.documentos']),{code:'42501'});
  await assert.rejects(como(semNivel,painelConsulta,['higienizacao.central']),{code:'42501'});
  assert.ok(fichaCampneus.registros.every(r=>!('painel' in r)));
  const sessaoHigiene=await como(gestor,'SELECT public.gpo_sessao() AS v');
  assert.equal(sessaoHigiene.permissoes['higienizacao.central'],'VIEW');
  // Confere a separação Dashboard, Faltas e Substituições com uma carteira
  // que realmente possui ocorrências. A mudança existe somente na transação.
  const clienteHigiene=(await db.query("SELECT chave FROM jsonb_to_recordset(cadastro.painel_consulta('higienizacao.faltas',NULL)) AS r(\"clienteChave\" text) JOIN cadastro.clientes c ON c.chave=r.\"clienteChave\" LIMIT 1")).rows[0].chave;
  const clienteHigieneId=(await db.query('SELECT cliente_id FROM gpo_acesso.clientes_catalogo WHERE chave=$1',[clienteHigiene])).rows[0].cliente_id;
  await db.transaction(async tx=>{
    await tx.query('INSERT INTO public.client_portfolio_owners(client_id,profile_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[clienteHigieneId,semNivel]);
    await tx.query("INSERT INTO gpo_acesso.perfis(perfil_id) VALUES($1) ON CONFLICT DO NOTHING",[semNivel]);
    await tx.query("INSERT INTO gpo_acesso.permissoes VALUES($1,'higienizacao.faltas','VIEW') ON CONFLICT(perfil_id,recurso) DO UPDATE SET nivel='VIEW'",[semNivel]);
    await tx.exec('SET LOCAL ROLE authenticated');await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[semNivel]);
    const resultados=(await tx.query(painelConsulta,['higienizacao.faltas'])).rows[0].v;
    assert.ok(resultados.length&&resultados.every(r=>r.clienteChave===clienteHigiene&&r.tipo==='Falta'));
    await tx.exec('RESET ROLE');
    await tx.query("DELETE FROM gpo_acesso.permissoes WHERE perfil_id=$1 AND recurso='higienizacao.faltas'",[semNivel]);
    await tx.query('DELETE FROM public.client_portfolio_owners WHERE client_id=$1 AND profile_id=$2',[clienteHigieneId,semNivel]);
  });
  await assert.rejects(como(semNivel,painelConsulta,['higienizacao.faltas']),{code:'42501'});
  await assert.rejects(como(gestor,detalhe,['smart-fit']),{code:'42501'});
  await assert.rejects(como(consulta,detalhe,['smart-fit']),{code:'42501'});
  await assert.rejects(como(semNivel,detalhe,['campneus']),{code:'42501'});
  await assert.rejects(como(gestor,'SELECT cadastro.detalhar($1,NULL) AS v',['smart-fit']),{code:'42501'});
  await assert.rejects(db.transaction(async tx=>{await tx.exec('SET LOCAL ROLE anon');return tx.query(detalhe,['campneus']);}),{code:'42501'});
  const unidade = redes.find(r=>r.chave==='campneus').unidades.find(u=>u.estado==='pendente');
  const conferir = "SELECT public.cadastro_conferir($1,$2,'vincular',0) AS v";
  await assert.rejects(como(consulta,conferir,[unidade.id,unidade.opcoes[0]]),{code:'42501'});
  await como(gestor,conferir,[unidade.id,unidade.opcoes[0]]);
  await prepararCadastro(db,pastaCadastro);
  const vinculada = (await como(gestor,catalogo)).flatMap(r=>r.unidades).find(u=>u.id===unidade.id);
  assert.equal(vinculada.unidadeId,unidade.opcoes[0]);
  assert.equal(vinculada.autor,'Gestor');
  const atualizada = await como(gestor,detalhe,['campneus']);
  assert.equal(atualizada.registros.length,fichaCampneus.registros.length);
  const vinculados = atualizada.registros.filter(r=>r.origem===unidade.id);
  assert.ok(vinculados.length && vinculados.every(r=>r.unidadeId===unidade.opcoes[0]));
  await assert.rejects(como(gestor,'SELECT count(*) AS v FROM cadastro.origens'),{code:'42501'});
  const a=g.demandas[0].id,b=c.demandas[0].id;
  assert.equal((await como(consulta,ficha,[b])).id,b);
  await assert.rejects(como(consulta,ficha,[a]),{code:'42501'});
  await assert.rejects(como(gestor,ficha,[b]),{code:'42501'});
  await assert.rejects(como(consulta,revisar,[b]),{code:'42501'});
  await assert.rejects(como(gestor,revisar,[b]),{code:'42501'});
  const revisada=await como(gestor,revisar,[a]);assert.equal(revisada.revisoes.length,1);assert.equal(revisada.revisoes[0].autor,'Gestor');
  assert.equal((await db.query('SELECT autor_perfil_id FROM facilities_piloto.revisoes')).rows[0].autor_perfil_id,gestor);
  await assert.rejects(como(gestor,revisar,[a]),{code:'40001'});
  await assert.rejects(como(semNivel,ver),{code:'42501'});
  await assert.rejects(como(consulta,'SELECT count(*) AS v FROM facilities_piloto.demandas'),{code:'42501'});
  await assert.rejects(db.transaction(async tx=>{await tx.exec('SET LOCAL ROLE anon');return tx.query(ver);}),{code:'42501'});
  await db.query('UPDATE public.client_portfolio_owners SET started_at=current_date+1 WHERE profile_id=$1',[consulta]);assert.equal((await como(consulta,ver)).demandas.length,0);
  await db.query('UPDATE public.client_portfolio_owners SET started_at=current_date,ended_at=current_date,is_active=false WHERE profile_id=$1',[consulta]);
  await assert.rejects(como(consulta,ficha,[b]),{code:'42501'});
  await db.query('UPDATE public.profiles SET is_active=false WHERE id=$1',[gestor]);
  await assert.rejects(como(gestor,detalhe,['campneus']),{code:'42501'});
  await assert.rejects(como(gestor,ver),{code:'42501'});
  await db.exec(carga);assert.equal((await db.query('SELECT count(*)::int AS n FROM facilities_piloto.revisoes')).rows[0].n,1);

  // O administrador pode liberar somente uma parte da aplicação e retirar acesso a valores e a registros de outros módulos.
  const editar=async (id,versao,p,carteira,ativo=true)=>como(admin,salvar,[id,versao,'Gestor',ativo,p,carteira]);
  const soDashboard={'facilities.dashboard':'VIEW'};
  await editar(gestor,0,soDashboard,alvo.carteira);
  assert.equal((await como(gestor,sessao)).permissoes['facilities.demandas'],'BLOCKED');
  const resumo=await como(gestor,"SELECT public.facilities_resumo('dashboard') AS v");
  assert.equal(resumo.slaDisponivel,true);
  assert.equal(resumo.linhas.reduce((s,r)=>s+r.quantidade,0),8);
  assert.ok(resumo.linhas.every(r=>!('id' in r)&&!('venda' in r)));
  assert.deepEqual(new Set(resumo.linhas.map(r=>r.cliente)),new Set(g.demandas.map(r=>r.cliente)));
  assert.equal(resumo.linhas.reduce((s,r)=>s+r.dias_total,0),g.demandas.filter(d=>d.id!==a).reduce((s,r)=>s+(r.sla_dias??0),0));
  assert.equal(resumo.linhas.filter(r=>r.sla_faixa==='andamento').reduce((s,r)=>s+r.quantidade,0),1);
  assert.ok(resumo.linhas.every(r=>Object.keys(r).every(k=>['cliente','situacao','sla_faixa','quantidade','dias_total','competencia'].includes(k))));
  await assert.rejects(como(gestor,ver),{code:'42501'});
  await assert.rejects(como(gestor,ficha,[a]),{code:'42501'});
  await assert.rejects(como(gestor,"SELECT public.facilities_resumo('relatorios') AS v"),{code:'42501'});
  await assert.rejects(editar(gestor,0,{},alvo.carteira),{code:'40001'});
  await db.exec('SELECT gpo_acesso.migrar_legado()');
  await assert.rejects(como(gestor,ver),{code:'42501'});

  const soLeitura={'facilities.demandas':'VIEW','clientes.unidades':'VIEW','clientes.visao':'VIEW','regulatorio.documentos':'VIEW'};
  await editar(gestor,1,soLeitura,alvo.carteira);
  const semValor=await como(gestor,ver);
  assert.equal(semValor.mostrarValores,false);assert.ok(semValor.demandas.every(d=>d.venda===null&&d.material===null&&d.mao_obra===null));
  const fs=await como(gestor,ficha,[a]);assert.equal(fs.linha_mensal,null);assert.equal(fs.dados.Venda,undefined);assert.equal(fs.dados.Observações,undefined);assert.equal(fs.revisoes[0].observacao,null);
  const parcial=await como(gestor,detalhe,['campneus']);assert.ok(parcial.registros.some(r=>r.sistema==='Regulatório'));assert.ok(parcial.registros.every(r=>r.sistema!=='Higienização'));
  await assert.rejects(como(gestor,revisar,[a]),{code:'42501'});
  await assert.rejects(como(gestor,conferir,[unidade.id,unidade.opcoes[0]]),{code:'42501'});
  await editar(gestor,2,{'regulatorio.documentos':'VIEW'},alvo.carteira);
  await db.exec(await arquivo('corporativo/permissoes.sql'));
  assert.equal((await como(gestor,'SELECT public.gpo_sessao() AS v')).permissoes['higienizacao.central'],'BLOCKED');
  await assert.rejects(como(gestor,painelConsulta,['higienizacao.central']),{code:'42501'});
  const documentos=await como(gestor,detalhe,['campneus']);assert.equal(documentos.registros.length,99);assert.ok(documentos.registros.every(r=>r.sistema==='Regulatório'));
  await assert.rejects(como(gestor,ver),{code:'42501'});
  await editar(gestor,3,{'facilities.demandas':'VIEW'},[]);
  assert.equal((await como(gestor,ver)).demandas.length,0);await assert.rejects(como(gestor,ficha,[a]),{code:'42501'});
  await editar(gestor,4,{'facilities.demandas':'VIEW'},alvo.carteira,false);
  await assert.rejects(como(gestor,sessao),{code:'42501'});
  await assert.rejects(como(gestor,ver),{code:'42501'});
  const eventos=await como(admin,auditoria);assert.equal(eventos.length,5);assert.ok(eventos.every(e=>e.autor==='Admin'));
  // Cliente do Regulatório sem demandas em junho também pode receber carteira.
  const sonova=(await como(admin,listaAdmin)).clientes.find(c=>c.nome==='SONOVA');assert.ok(sonova);
  await como(admin,salvar,[semNivel,0,'Regulatório',true,{'regulatorio.documentos':'VIEW'},[sonova.id]]);
  const fichaSonova=await como(semNivel,detalhe,['sonova']);assert.equal(fichaSonova.registros.length,680);assert.ok(fichaSonova.registros.every(r=>r.sistema==='Regulatório'));assert.equal(fichaSonova.registros.filter(r=>r.aba==='SONOVA').length,675);
  await assert.rejects(como(semNivel,ver),{code:'42501'});
  await assert.rejects(como(semNivel,detalhe,['campneus']),{code:'42501'});
  await db.exec(await arquivo('corporativo/permissoes.sql'));await db.exec(await arquivo('corporativo/acesso.sql'));await db.exec(await arquivo('corporativo/cadastro.sql'));
  await db.exec('SELECT gpo_acesso.migrar_legado(); SELECT gpo_acesso.sincronizar_clientes();');
  assert.equal((await como(semNivel,detalhe,['sonova'])).registros.length,680);
  assert.equal((await como(admin,auditoria)).length,6);
  // Ampliação sobre o piloto existente: usa os IDs já atribuídos no catálogo e conserva revisões e autorizações.
  const idsAntes=(await db.query('SELECT * FROM gpo_acesso.clientes_catalogo ORDER BY chave')).rows;
  const acessosAntes=await como(semNivel,sessao),historico=await lerHistorico(pastaCadastro);
  const cargaCompleta=(await arquivo('corporativo/carga-historico.sql')).replace('__LOTE__',Buffer.from(JSON.stringify(loteCorporativo(historico))).toString('base64'));
  await db.transaction(tx=>tx.exec(cargaCompleta));await db.transaction(tx=>tx.exec(cargaCompleta));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM facilities_piloto.demandas')).rows[0].n,169);
  assert.equal((await como(admin,ver)).demandas.length,169);
  assert.equal((await como(admin,"SELECT public.facilities_resumo('dashboard') AS v")).linhas.reduce((s,r)=>s+r.quantidade,0),169);
  assert.deepEqual((await db.query('SELECT * FROM gpo_acesso.clientes_catalogo ORDER BY chave')).rows,idsAntes);
  assert.deepEqual(await como(semNivel,sessao),acessosAntes);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM facilities_piloto.revisoes')).rows[0].n,1);
  await assert.rejects(como(semNivel,ver),{code:'42501'});
  const perfilAtual=(await como(admin,listaAdmin)).usuarios.find(u=>u.id===gestor);
  await editar(gestor,perfilAtual.versao,{'facilities.demandas':'VIEW','facilities.dashboard':'VIEW','facilities.relatorios':'VIEW'},alvo.carteira);
  const ampliado=await como(gestor,ver);assert.equal(ampliado.demandas.length,91);assert.ok(ampliado.demandas.every(d=>['w1 consultoria','campneus'].includes(normalizar(d.cliente))&&d.venda===null&&d.competencia));
  assert.equal(ampliado.demandas.filter(d=>d.competencia==='2026-06-01').length,8);
  assert.equal((await como(gestor,ficha,[a])).versao,revisada.versao);
  assert.equal((await como(gestor,ficha,[a])).linha_consolidado,null);
  const todosResumo=await como(gestor,"SELECT public.facilities_resumo('dashboard') AS v");
  assert.equal(todosResumo.linhas.reduce((s,r)=>s+r.quantidade,0),91);
  assert.equal(todosResumo.linhas.filter(r=>r.competencia==='2026-06-01').reduce((s,r)=>s+r.quantidade,0),8);
  for(const d of ampliado.demandas){const f=await como(gestor,ficha,[d.id]);assert.equal(f.linha_mensal,null);assert.equal(f.linha_consolidado,null);assert.deepEqual(f.divergencias_origem,[]);}
  const loteModificado=loteCorporativo(historico);loteModificado[0].hash='mudou';const divergente=(await arquivo('corporativo/carga-historico.sql')).replace('__LOTE__',Buffer.from(JSON.stringify(loteModificado)).toString('base64'));
  await assert.rejects(db.transaction(tx=>tx.exec(divergente)),/origem mudou/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM facilities_piloto.demandas')).rows[0].n,169);
  const revisaoAdmin=await como(admin,revisar,[b]);
  assert.equal(revisaoAdmin.revisoes[0].autor,'Admin');
  assert.equal((await db.query('SELECT autor_perfil_id FROM facilities_piloto.revisoes WHERE demanda_id=$1',[b])).rows[0].autor_perfil_id,admin);

  // Regulatório: criação, atualização, carteira, histórico e persistência da reabertura.
  const salvarDoc='SELECT public.gpo_regulatorio_salvar($1,$2,$3,$4::jsonb) AS v';
  const histDoc='SELECT public.gpo_regulatorio_historico($1) AS v';
  const baseDoc=(await como(admin,painelConsulta,['regulatorio.documentos'])).find(r=>r.clienteChave==='campneus');
  const docSonova=(await como(semNivel,painelConsulta,['regulatorio.documentos']))[0];
  assert.match(baseDoc.documentoId,/^[a-f0-9-]{36}$/);
  const campos=r=>({titulo:r.titulo,status:r.status,data:r.data,final:r.final,responsavel:r.responsavel||'',tipoDoc:r.tipoDoc||''});
  const alteracao={...campos(baseDoc),status:baseDoc.status==='Vigente'?'Em processo':'Vigente'};
  await assert.rejects(como(semNivel,salvarDoc,[docSonova.documentoId,docSonova.unidadeId,0,campos(docSonova)]),{code:'42501'});
  await assert.rejects(como(semNivel,histDoc,[baseDoc.documentoId]),{code:'42501'});
  const gestorAtual=(await como(admin,listaAdmin)).usuarios.find(u=>u.id===gestor);
  await editar(gestor,gestorAtual.versao,{'regulatorio.documentos':'EDIT'},alvo.carteira);
  await assert.rejects(como(gestor,salvarDoc,[docSonova.documentoId,docSonova.unidadeId,0,campos(docSonova)]),{code:'42501'});
  await assert.rejects(como(gestor,salvarDoc,[docSonova.documentoId,baseDoc.unidadeId,0,campos(docSonova)]),{code:'42501'});
  await assert.rejects(como(gestor,salvarDoc,[baseDoc.documentoId,baseDoc.unidadeId,0,{...alteracao,valor:100}]),{code:'22023'});
  assert.equal(await como(gestor,salvarDoc,[baseDoc.documentoId,baseDoc.unidadeId,0,alteracao]),baseDoc.documentoId);
  await assert.rejects(como(gestor,salvarDoc,[baseDoc.documentoId,baseDoc.unidadeId,0,alteracao]),{code:'40001'});
  const hist=await como(admin,histDoc,[baseDoc.documentoId]);assert.equal(hist.length,1);
  assert.equal(hist[0].autor,'Gestor');assert.equal(hist[0].anterior.status,baseDoc.status);assert.equal(hist[0].posterior.status,alteracao.status);
  const nova={titulo:'Licença exclusiva de teste',status:'Pendente',data:'2026-12-17',final:'2027-12-17',responsavel:'Gestor',tipoDoc:'Alvará de Funcionamento'};
  await assert.rejects(como(gestor,salvarDoc,[null,baseDoc.unidadeId,0,{...nova,final:'2026-02-31'}]),{code:'22023'});
  await assert.rejects(como(gestor,salvarDoc,[null,baseDoc.unidadeId,0,{...nova,final:'2025-01-01'}]),{code:'22023'});
  const novoId=await como(gestor,salvarDoc,[null,baseDoc.unidadeId,0,nova]);
  const novoHist=await como(admin,histDoc,[novoId]);assert.equal(novoHist[0].anterior,null);
  assert.equal(novoHist[0].posterior.titulo,nova.titulo);
  await prepararCadastro(db,pastaCadastro);
  const persistidas=await como(admin,painelConsulta,['regulatorio.documentos']);
  assert.equal(persistidas.length,2490);
  assert.equal(persistidas.find(r=>r.documentoId===baseDoc.documentoId).status,alteracao.status);
  assert.equal(persistidas.find(r=>r.documentoId===novoId).titulo,nova.titulo);
  const atual360=await como(admin,detalhe,['campneus']);
  assert.equal(atual360.registros.find(r=>r.documentoId===baseDoc.documentoId).status,alteracao.status);
  assert.ok(atual360.registros.some(r=>r.documentoId===novoId&&r.titulo===nova.titulo));
  const original=(await db.query('SELECT original FROM cadastro.regulatorio_documentos WHERE id=$1',[baseDoc.documentoId])).rows[0].original;
  assert.equal(original.status,baseDoc.status);
  // Não reassocia uma alteração operacional a uma linha deslocada na planilha.
  const fonteAlterada=await lerCadastro(pastaCadastro);
  fonteAlterada.flatMap(c=>c.unidades).find(u=>u.id===baseDoc.unidadeId).registros.find(r=>r.aba===baseDoc.aba&&r.linha===baseDoc.linha).titulo='Origem divergente';
  await assert.rejects(db.transaction(tx=>tx.query('SELECT cadastro.importar($1::jsonb)',[JSON.stringify(fonteAlterada)])),/origem regulatória mudou/);
  assert.equal((await como(admin,painelConsulta,['regulatorio.documentos'])).length,2490);
});
test('Instalação nova integra as sete competências sem criar carteiras ou duplicar clientes',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  await db.exec("CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,deleted_at timestamptz,raw_app_meta_data jsonb DEFAULT '{}'::jsonb);CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;");
  await db.exec(await arquivo('corporativo/cadastros-homologacao.sql'));
  await db.exec(await arquivo('database/facilities.sql'));await db.exec(await arquivo('corporativo/permissoes.sql'));await db.exec(await arquivo('corporativo/acesso.sql'));
  const pasta=fileURLToPath(new URL('../../',import.meta.url));await prepararCadastro(db,pasta);await db.exec(await arquivo('corporativo/cadastro.sql'));
  const lote=loteCorporativo(await lerHistorico(pasta));
  const carga=(await arquivo('corporativo/carga-historico.sql')).replace('__LOTE__',Buffer.from(JSON.stringify(lote)).toString('base64'));
  await db.transaction(async tx=>{await tx.exec('SELECT gpo_acesso.sincronizar_clientes();');await tx.exec(carga);});
  const cont=async sql=>(await db.query(sql)).rows[0].n;
  assert.equal(await cont('SELECT count(*)::int AS n FROM facilities_piloto.demandas'),169);
  assert.equal(await cont('SELECT count(*)::int AS n FROM facilities_piloto.clientes_vinculados'),12);
  assert.equal(await cont('SELECT count(*)::int AS n FROM facilities_piloto.demandas WHERE linha_mensal=\'null\'::jsonb'),32);
  assert.equal(await cont('SELECT count(*)::int AS n FROM facilities_piloto.demandas WHERE cardinality(divergencias_origem)>0'),7);
  assert.equal(await cont('SELECT count(*)::int AS n FROM public.client_portfolio_owners'),0);
  const clientes=await cont('SELECT count(*)::int AS n FROM public.clients');
  await db.transaction(async tx=>{await tx.exec('SELECT gpo_acesso.sincronizar_clientes();');await tx.exec(carga);});
  assert.equal(await cont('SELECT count(*)::int AS n FROM public.clients'),clientes);
});
test('Entrada corporativa isola os iniciadores locais',async()=>{
  const config=await arquivo('corporativo/config.toml');
  const porta=/\[api\][^[]*?^port\s*=\s*(\d+)/m.exec(config)?.[1];
  assert.equal(new URL(apiLocal).port,porta);
  const enviar=transporteLocal(servidor({dist:'.',corporativo:{url:apiLocal,chave:'sb_publishable_de_teste'}}));
  assert.equal((await (await enviar('/api/ambiente')).json()).modo,'corporativo');
  for(const rota of ['/api/demandas','/api/sessao','/local/convite'])assert.equal((await enviar(rota)).status,404);
  const chamadas=[];
  const seguro=transporteLocal(servidor({dist:'.',corporativo:{url:apiLocal,chave:'publica'},servicoConvites:async(...args)=>{chamadas.push(args);return {ok:true};}}));
  const pronta=await (await seguro('/api/pronto')).json();assert.equal(pronta.convites,true);
  assert.deepEqual(await (await seguro('/api/ambiente')).json(),{modo:'corporativo',url:apiLocal,chave:'publica'});
  const rota='/api/gpo/convites/aceitar',body=JSON.stringify({token:'ficticio',senha:'senha-ficticia'});
  for(const origin of [undefined,'https://outra-origem.invalid']){
    const headers={'Content-Type':'application/json',...(origin?{Origin:origin}:{})};
    assert.equal((await seguro(rota,{method:'POST',headers,body})).status,403);
  }
  assert.equal(chamadas.length,0);
  const resposta=await seguro(rota,{method:'POST',headers:{Origin:'http://127.0.0.1:5192','Content-Type':'application/json'},body});
  assert.equal(resposta.status,200);assert.equal(resposta.headers.get('cache-control'),'no-store');assert.equal(chamadas[0][0],'aceitar');
});
