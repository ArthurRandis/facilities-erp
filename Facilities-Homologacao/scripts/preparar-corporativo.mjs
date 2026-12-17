import {mkdir,writeFile,access} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {lerHistorico,loteCorporativo} from '../server/importar.mjs';
import {lerCadastro} from '../server/cadastro.mjs';
import {abrirSessaoDeTeste,iniciarComLoginPorEmail} from './conta-de-teste.mjs';
import {raiz,dadosLocais,projeto,apiLocal,arquivo,executar,conferirDestino,sql,tabelaJson,chamar} from './supabase-local.mjs';

async function preparar(){
  const cred=JSON.parse(await new Response(process.stdin).text());
  const pasta=path.join(dadosLocais,'stack'),supabase=path.join(pasta,'supabase');
  await mkdir(path.join(supabase,'migrations'),{recursive:true});
  await writeFile(path.join(supabase,'config.toml'),await arquivo('corporativo/config.toml'));
  await writeFile(path.join(supabase,'migrations','20261208000001_cadastro_homologacao.sql'),await arquivo('corporativo/cadastros-homologacao.sql'));
  const cliBase=path.resolve(raiz,'..','..','..','Controle de Higienização','node_modules','@supabase','cli-windows-x64','bin','supabase.exe');
  let cli=cliBase;try{await access(cli);}catch{cli='supabase';}
  executar('docker',['info','--format','{{.ServerVersion}}']);
  console.log('Preparando o Supabase isolado de Facilities…');
  const rede=projeto+'-loopback';
  const opcoes={cwd:pasta,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'1'}};
  function iniciar(){
    const redes=executar('docker',['network','ls','--format','{{.Name}}']).split(/\r?\n/);
    if(!redes.includes(rede))executar('docker',['network','create','--driver','bridge','--opt','com.docker.network.bridge.host_binding_ipv4=127.0.0.1',rede]);
    const binding=executar('docker',['network','inspect','--format','{{index .Options "com.docker.network.bridge.host_binding_ipv4"}}',rede]);
    if(binding!=='127.0.0.1')throw Error('A rede de homologação requer publicação local das portas.');
    executar(cli,['start','--workdir',pasta,'--network-id',rede],opcoes);
    conferirDestino();
    const cfg=JSON.parse(executar(cli,['status','--workdir',pasta,'--output','json'],opcoes));
    const chave=cfg.PUBLISHABLE_KEY || cfg.ANON_KEY, admin=cfg.SERVICE_ROLE_KEY || cfg.SECRET_KEY;
    if(cfg.API_URL!==apiLocal || !chave || !admin)throw Error('Configuração da API local divergente.');
    return {chave,admin};
  }
  const {chave,admin}=await iniciarComLoginPorEmail(iniciar,()=>{
    conferirDestino();
    console.log('Reiniciando o Supabase de Facilities para aplicar a configuração de login…');
    executar(cli,['stop','--project-id',projeto,'--workdir',pasta],opcoes);
    return iniciar();
  });
  if(sql("select to_regclass('public.profiles') is null;")==='t'){
    sql('BEGIN;\n'+await arquivo('corporativo/cadastros-homologacao.sql')+'\nCOMMIT;');
  }
  sql('BEGIN;\n'+await arquivo('database/facilities.sql')+'\n'+await arquivo('corporativo/permissoes.sql')+'\n'+await arquivo('corporativo/convites.sql')+'\n'+await arquivo('corporativo/acesso.sql')+'\nSELECT gpo_acesso.migrar_legado();\nCOMMIT;');
  const registros=await lerHistorico(path.dirname(path.resolve(raiz)));
  const lote=loteCorporativo(registros);
  const cadastro = await lerCadastro(path.dirname(path.resolve(raiz)));
  sql([
    'BEGIN;',
    await arquivo('database/cadastro.sql'),
    await arquivo('corporativo/cadastro.sql'),
    "SELECT cadastro.importar(convert_from(decode('" + tabelaJson(cadastro) + "','base64'),'utf8')::jsonb);",
    'SELECT gpo_acesso.sincronizar_clientes();',
    (await arquivo('corporativo/carga-historico.sql')).replace('__LOTE__',tabelaJson(lote)),
    'COMMIT;'
  ].join('\n'));
  const carteiras={gestor:['w1 consultoria','campneus'],consulta:['smart-fit']};
  const redesAtuais=new Set(lote.map(r=>r.cliente));
  for(const nome of Object.values(carteiras).flat())if(!redesAtuais.has(nome))throw Error('Cliente da carteira de demonstração ausente na planilha.');
  sql("NOTIFY pgrst, 'reload schema';");
  for(const perfil of ['gestor','consulta','admin']){
    const email=perfil+'@facilities.invalid',password=cred[perfil];
    const recuperar=process.argv.slice(2).includes('--recuperar='+perfil);
    const sessao=await abrirSessaoDeTeste({perfil,password,chave,admin,recuperar}), id=sessao.user.id;
    if(!/^[a-f\d-]{36}$/i.test(id))throw Error('Identidade inválida.');
    const nome={gestor:'Gestão Facilities · teste',consulta:'Consulta Facilities · teste',admin:'Administração GPO · teste'}[perfil];
    // A carteira inicial é aplicada uma vez. Ajustes feitos depois são preservados.
    const dados=tabelaJson({id,perfil,nome,redes:carteiras[perfil]||[]});
    sql(`BEGIN;
      DO $$ DECLARE j jsonb:=convert_from(decode('${dados}','base64'),'utf8')::jsonb; pessoa uuid:=(j->>'id')::uuid; BEGIN
        INSERT INTO public.profiles(id,full_name) VALUES(pessoa,j->>'nome') ON CONFLICT(id) DO NOTHING;
        IF j->>'perfil'='admin' THEN
          INSERT INTO gpo_acesso.perfis(perfil_id) VALUES(pessoa) ON CONFLICT DO NOTHING;
          INSERT INTO gpo_acesso.administradores VALUES(pessoa) ON CONFLICT DO NOTHING;
        ELSE
          INSERT INTO facilities_piloto.acessos(perfil_id,nivel) VALUES(pessoa,j->>'perfil') ON CONFLICT(perfil_id) DO NOTHING;
          IF FOUND THEN INSERT INTO public.client_portfolio_owners(profile_id,client_id)
            SELECT pessoa,v.cliente_id FROM facilities_piloto.clientes_vinculados v JOIN facilities_piloto.clientes c ON c.id=v.origem_id
            WHERE (j->'redes') ? c.chave; END IF;
        END IF;
      END $$; SELECT gpo_acesso.migrar_legado(); COMMIT;`);
    // Verifica as permissões reais atuais, inclusive contas desativadas ou sem módulos.
    try {
      async function rpc(nome,body={}){
        let r;for(let i=0;i<8;i++){r=await chamar('/rest/v1/rpc/'+nome,chave,body,sessao.access_token);if(r.status!==404)break;await new Promise(t=>setTimeout(t,500));}return r;
      }
      const ativa=sql(`SELECT is_active FROM public.profiles WHERE id='${id}';`)==='t';
      const s=await rpc('gpo_sessao');
      if(!ativa){if(s.status!==403 || perfil==='admin')throw Error('Conta administrativa indisponível ou desativação não respeitada.');console.log(email+' · desativado');continue;}
      if(!s.ok)throw Error('A API não confirmou a sessão de '+email+'.');
      const sessaoGpo=await s.json();
      const p=sessaoGpo.permissoes;
        if(perfil==='admin'){
          if(!sessaoGpo.admin || sessaoGpo.recursos.some(r=>p[r.chave] !== (r.editavel?'EDIT':'VIEW')))
            throw Error('A conta administrativa não recebeu acesso global a todos os recursos.');
          const total=Number(sql('select count(*) from public.clients where is_active;'));
          if(sessaoGpo.carteira.length!==total)throw Error('A carteira global administrativa divergiu do cadastro de clientes ativos.');
        }
      const adminTeste=await rpc('gpo_admin_lista');
      if((perfil==='admin')!==adminTeste.ok || (perfil!=='admin' && adminTeste.status!==403))throw Error('O acesso administrativo divergiu do esperado.');
      const demandas=await rpc('facilities_painel');
      if(p['facilities.demandas']==='BLOCKED'){if(demandas.status!==403)throw Error('O bloqueio de demandas não foi respeitado.');}
      else {
        if(!demandas.ok)throw Error('A API não confirmou as demandas autorizadas.');
        const painel=await demandas.json();
        const cnt=sql(`select count(*) from facilities_piloto.demandas d join facilities_piloto.unidades_origem u on u.id=d.unidade_id join facilities_piloto.clientes_vinculados v on v.origem_id=u.cliente_id where v.cliente_id=ANY(gpo_acesso.carteira('${id}'));`);
        if(painel.demandas.length!==Number(cnt))throw Error('Quantidade de demandas divergiu da carteira.');
        console.log(email+' · '+painel.demandas.length+' demandas visíveis');
      }
      if(perfil==='admin')console.log(email+' · painel administrativo validado');
      else console.log(email+' · matriz de acessos validada');
    } finally {
      await chamar('/auth/v1/logout?scope=local',chave,{},sessao.access_token);
    }
  }
  await writeFile(path.join(dadosLocais,'publico.json'),JSON.stringify({url:apiLocal,chave}));
  const pronto=async()=>{try{return await (await fetch('http://127.0.0.1:5193/api/pronto',{signal:AbortSignal.timeout(1500)})).json();}catch{return null;}};
  const atual=await pronto();
  if(atual?.app==='facilities-carteiras'&&atual.convites===true)return;
  if(atual)throw Error('Feche o servidor anterior de Facilities e abra o iniciador novamente.');
  // O segredo chega ao processo exclusivamente por stdin. Nunca por argumentos, disco ou navegador.
  const filho=spawn(process.execPath,['server/corporativo.mjs','--convites'],{cwd:raiz,windowsHide:true,detached:true,stdio:['pipe','ignore','ignore']});
  let falhou=false;filho.on('error',()=>{falhou=true;});filho.stdin.on('error',()=>{falhou=true;});
  filho.stdin.end(JSON.stringify({admin}));
  for(let i=0;i<40;i++){
    if(falhou||filho.exitCode!==null)break;
    const p=await pronto();if(p?.app==='facilities-carteiras'&&p.convites===true){filho.unref();return;}
    await new Promise(r=>setTimeout(r,400));
  }
  filho.kill();throw Error('Não foi possível iniciar o servidor seguro de convites.');
}
preparar().catch(e=>{console.error(e.message);process.exitCode=e.exitCode ?? 1;});
