import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ambiente,api} from './types';
import type {Demanda,Ficha,Painel} from './types';
import {Login} from './Login';
import {PrimeiroAcesso} from './PrimeiroAcesso';
import {Cadastro} from './Cadastro';
import {Regulatorio,Higienizacao} from './Paineis';
import type {Secao} from './Cadastro';
import {Demandas} from './Demandas';
import {Resumo} from './Resumo';
import {Administracao,AuditoriaAcessos} from './Admin';
import {Interface,Entrada,gruposSalvos} from './Interface';
import {Carregamento,Spinner} from './Motion';
import {edita,ePagina,navegacao,pode,sessaoLocal} from './modulos';
import type {Pagina,Sessao} from './modulos';
import type {FiltroSla} from './sla';
import {rotuloCompetencia,competenciaLegada} from './Competencia';
import './ui.css';
import './style.css';
import './portal.css';
import './motion.css';
import './sla.css';

function Portal({sessao,local,sair,saindo,tema,escuro,atualizarAcessos,atualizandoAcessos}:{sessao:Sessao;local:Painel|null;sair:()=>void;saindo:boolean;tema:()=>void;escuro:boolean;atualizarAcessos:()=>void;atualizandoAcessos:boolean}){
  const nav=navegacao(sessao);
  const inicial=nav.some(r=>r.chave==='facilities.demandas')?'facilities.demandas':nav[0]?.chave;
  const [pagina,setPagina]=useState<Pagina|null>(inicial&&ePagina(inicial)?inicial:null);
  const [grupos,setGrupos]=useState<string[]>(()=>gruposSalvos(nav.find(r=>r.chave===inicial)?.modulo));
  const [painel,setPainel]=useState<Painel|null>(local);
  const [erro,setErro]=useState(''),[tentativa,setTentativa]=useState(0),[filtro,setFiltro]=useState<Demanda|null>(null);
  const [filtroResumo,setFiltroResumo]=useState<{cliente:string;sla:FiltroSla}>({cliente:'',sla:''});
  const [competencia,setCompetencia]=useState('');
  const precisaDemandas=pode(sessao,'facilities.demandas')&&(pagina==='facilities.demandas'||pagina==='clientes.visao'||pagina==='clientes.unidades');
  useEffect(()=>{
    if(local||!precisaDemandas)return;
    let ativo=true;setErro('');setPainel(null);
    api<Painel>('/api/demandas').then(p=>{if(ativo)setPainel(p);}).catch(e=>{if(ativo)setErro(e.message);});
    return()=>{ativo=false;};
  },[local,precisaDemandas,tentativa]);
  function abrir(p:Pagina,d:Demanda|null=null){
    const recurso=nav.find(r=>r.chave===p);if(!recurso)return;
    setPagina(p);setFiltro(d);if(d)setCompetencia(d.competencia||competenciaLegada);setFiltroResumo({cliente:'',sla:''});setGrupos(g=>g.includes(recurso.modulo)?g:[...g,recurso.modulo]);window.scrollTo({top:0,behavior:'instant'});
  }
  function abrirSla(cliente:string,sla:FiltroSla){abrir('facilities.demandas');setFiltroResumo({cliente,sla});}
  function revisada(f:Ficha){setPainel(p=>p&&({...p,demandas:p.demandas.map(d=>d.id===f.id?{...d,situacao:f.situacao,versao:f.versao,sla_dias:f.sla_dias,sla_faixa:f.sla_faixa}:d)}));}
  const recurso=nav.find(r=>r.chave===pagina);
  const areas:Secao[]=['Unidades'];if(pode(sessao,'facilities.demandas'))areas.push('Facilities');if(pode(sessao,'regulatorio.documentos'))areas.push('Regulatório');if(pode(sessao,'higienizacao.ocorrencias'))areas.push('Higienização');
  const conteudo=()=>{
    if(!recurso||!pagina)return <div className="ui-page content"><div className="top"><h1>Bem-vindo</h1></div><section className="painel vazio">Nenhuma funcionalidade está liberada para sua conta. Consulte o administrador.</section></div>;
    if(pagina==='admin.usuarios')return <Administracao/>;
    if(pagina==='admin.auditoria')return <AuditoriaAcessos/>;
    if(pagina==='facilities.dashboard'||pagina==='facilities.relatorios')return <Resumo key={pagina} area={pagina==='facilities.dashboard'?'dashboard':'relatorios'} local={local?painel?.demandas:undefined} abrir={pode(sessao,'facilities.demandas')?abrirSla:undefined} competencia={competencia} mudarCompetencia={setCompetencia}/>;
    if(pagina==='facilities.demandas'){
      if(!painel)return <div className="ui-page content"><div className="top"><div><h1>Demandas</h1><p className="subcliente">Gestão de Facilities</p></div><span className="periodo">{rotuloCompetencia(competencia)}</span></div>{erro?<section className="painel vazio"><p role="alert">{erro}</p><button className="botao-contorno" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button></section>:<Carregamento texto="Carregando demandas…" indicadores={pode(sessao,'facilities.valores')?4:1}/>}</div>;
      return <Demandas key={JSON.stringify([filtro?.unidade_id,filtroResumo])} painel={painel} inicial={filtro} clienteInicial={filtroResumo.cliente} slaInicial={filtroResumo.sla} atualizar={revisada} competencia={competencia} mudarCompetencia={setCompetencia}/>;
    }
    if(pagina==='regulatorio.documentos')return <Regulatorio editavel={edita(sessao,'regulatorio.documentos')}/>;
    if(pagina.startsWith('higienizacao.'))return <Higienizacao key={pagina} pagina={pagina}/>;
    const modo=pagina==='clientes.unidades'?'unidades':'visao';
    return <Cadastro key={pagina} modo={modo} areas={areas}
      verFicha={pode(sessao,'clientes.visao')} podeConferir={pode(sessao,'clientes.unidades')} editavel={edita(sessao,'clientes.unidades')}
      demandas={pode(sessao,'facilities.demandas')?painel?.demandas||[]:[]} abrir={d=>abrir('facilities.demandas',d)}/>;
  };
  return <Interface sessao={sessao} nav={nav} pagina={pagina} grupos={grupos} alternarGrupo={modulo=>setGrupos(g=>g.includes(modulo)?g.filter(m=>m!==modulo):[...g,modulo])}
    abrir={abrir} local={!!local} tema={tema} escuro={escuro} sair={sair} saindo={saindo} atualizarAcessos={atualizarAcessos} atualizandoAcessos={atualizandoAcessos}><div key={pagina}>{conteudo()}</div></Interface>;
}

function App(){
  const [convite,setConvite]=useState(()=>new URLSearchParams(location.hash.slice(1)).get('convite'));
  const [sessao,setSessao]=useState<Sessao|null>(null),[local,setLocal]=useState<Painel|null>(null),[acesso,setAcesso]=useState('Carregando sistema…'),[erro,setErro]=useState('');
  const [corporativo,setCorporativo]=useState<typeof import('./corporativo')>(),[autenticado,setAutenticado]=useState(false);
  const [inicializando,setInicializando]=useState(true),[atualizacaoPendente,setAtualizacaoPendente]=useState(false),[saindo,setSaindo]=useState(false);
  const [escuro,setEscuro]=useState(()=>localStorage.getItem('gpo-tema')==='escuro');
  const geracao=useRef(0),atualizando=useRef(false);
  useEffect(()=>{document.documentElement.classList.toggle('dark',escuro);localStorage.setItem('gpo-tema',escuro?'escuro':'claro');},[escuro]);
  useEffect(()=>{if(convite!==null)history.replaceState(null,'',location.pathname+location.search);},[convite]);
  async function atualizarSessao(){
    if(atualizando.current)return;atualizando.current=true;setAtualizacaoPendente(true);const token=geracao.current;
    try{const s=await api<Sessao>('/api/gpo/sessao');if(token===geracao.current){setSessao(anterior=>JSON.stringify(anterior)===JSON.stringify(s)?anterior:s);setErro('');}}
    catch(e){if(token===geracao.current){setSessao(null);setAcesso((e as Error).message);}}
    finally{atualizando.current=false;setAtualizacaoPendente(false);}
  }
  useEffect(()=>{
    const limpar=()=>{geracao.current++;setAutenticado(false);setSessao(null);setLocal(null);setErro('');setAcesso('Entre com sua conta de homologação.');};
    window.addEventListener('facilities-saiu',limpar);
    (async()=>{
      const modo=await ambiente();
      if(modo){setCorporativo(modo);setAcesso('Entre com sua conta de homologação.');if(!await modo.temSessao())return;setAutenticado(true);await atualizarSessao();return;}
      const convite=new URLSearchParams(location.hash.slice(1)).get('acesso');
      if(convite){history.replaceState(null,'',location.pathname);await api('/api/sessao',{convite});}
      const p=await api<Painel>('/api/demandas');setLocal(p);setSessao(sessaoLocal(p.perfil));
    })().catch(e=>setAcesso(e.message)).finally(()=>setInicializando(false));
    return()=>window.removeEventListener('facilities-saiu',limpar);
  },[]);
  useEffect(()=>{
    if(!corporativo||!autenticado)return;
    const refresh=()=>{if(document.visibilityState==='visible')void atualizarSessao();};
    const timer=window.setInterval(refresh,30000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[corporativo,autenticado]);
  async function entrar(email:string,senha:string){await corporativo!.entrar(email,senha);setAutenticado(true);await atualizarSessao();}
  async function sair(){if(saindo)return;setSaindo(true);geracao.current++;try{await api('/api/sair',{});setSessao(null);setLocal(null);setAutenticado(false);setErro('');setAcesso(corporativo?'Entre com sua conta de homologação.':'Sessão encerrada. Abra o iniciador novamente.');}catch(e){setErro((e as Error).message);}finally{setSaindo(false);}}
  if(convite!==null)return <PrimeiroAcesso token={convite} voltar={()=>setConvite(null)} autenticado={autenticado} tema={()=>setEscuro(v=>!v)} escuro={escuro}/>;
  if(!sessao)return <Entrada titulo={corporativo&&autenticado?'Seu acesso':'Acesse sua conta'} descricao={inicializando?undefined:acesso} tema={()=>setEscuro(v=>!v)} escuro={escuro}>{inicializando?<div className="mt-9"><Carregamento texto="Preparando o acesso ao portal…" inline/></div>:corporativo?(autenticado?<div className="login-acoes mt-9"><button className="primary" disabled={atualizacaoPendente||saindo} aria-busy={atualizacaoPendente} onClick={atualizarSessao}>{atualizacaoPendente&&<Spinner/>}{atualizacaoPendente?'Atualizando…':'Atualizar acesso'}</button><button className="botao-contorno" disabled={saindo} aria-busy={saindo} onClick={sair}>{saindo&&<Spinner/>}{saindo?'Saindo…':'Sair da conta'}</button></div>:<Login enviar={entrar}/>):<p className="mt-6 text-sm text-slate-500 dark:text-slate-400">Abra o iniciador do projeto para acessar o ambiente local.</p>}{erro&&<p role="alert" className="mensagem-admin mt-4">{erro}</p>}</Entrada>;
  return <>{erro&&<p role="alert">{erro}</p>}<Portal key={JSON.stringify(sessao)} sessao={sessao} local={local} sair={sair} saindo={saindo} tema={()=>setEscuro(!escuro)} escuro={escuro} atualizarAcessos={atualizarSessao} atualizandoAcessos={atualizacaoPendente}/></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
