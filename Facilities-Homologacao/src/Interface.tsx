import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {Icon} from './Icon';
import type {IconName} from './Icon';
import type {Recurso,Sessao,Pagina} from './modulos';
import {ePagina} from './modulos';
import {Recolhivel,useFechamentoAnimado} from './Motion';

const iconesModulo:Record<string,IconName>={Clientes:'building',Facilities:'clipboard',Regulatório:'folder',Higienização:'users',Administração:'shield'};
const iconesPagina:Record<Pagina,IconName>={
  'clientes.unidades':'building','clientes.visao':'grid','facilities.dashboard':'chart','facilities.demandas':'clipboard',
  'facilities.relatorios':'chart','regulatorio.documentos':'folder','higienizacao.ocorrencias':'chart',
  'higienizacao.central':'clipboard','higienizacao.faltas':'clipboard','higienizacao.substituicoes':'users',
  'higienizacao.clientes':'building','higienizacao.operadores':'users','higienizacao.relatorios':'chart',
  'admin.usuarios':'users','admin.auditoria':'shield'
};
export function BrandMark({className='h-12 w-12'}:{className?:string}){
  return <img src="/brand/grupo-pavao-oliveira.png" alt="Grupo Pavão & Oliveira" width="64" height="64"
    className={'shrink-0 rounded-xl border border-black/5 bg-white object-contain '+className}/>;
}
const iniciais=(nome:string)=>{const partes=nome.trim().split(/\s+/);return ((partes[0]?.[0]||'')+(partes.length>1?partes[partes.length-1]?.[0]||'':'')).toLocaleUpperCase('pt-BR');};
function lerRecolhido(){try{return localStorage.getItem('gpo-navegacao-recolhida')==='true';}catch{return false;}}
export function gruposSalvos(modulo?:string):string[]{
  try{const v:unknown=JSON.parse(localStorage.getItem('gpo-navegacao-modulos')||'[]');return [...new Set([...(Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'):[]),...(modulo?[modulo]:[])])];}catch{return modulo?[modulo]:[];}
}
type ShellProps={sessao:Sessao;nav:Recurso[];pagina:Pagina|null;grupos:string[];alternarGrupo:(m:string)=>void;abrir:(p:Pagina)=>void;local:boolean;tema:()=>void;escuro:boolean;sair:()=>void;saindo:boolean;atualizarAcessos:()=>void;atualizandoAcessos:boolean;children:ReactNode};
export function Interface({sessao,nav,pagina,grupos,alternarGrupo,abrir,local,tema,escuro,sair,saindo,atualizarAcessos,atualizandoAcessos,children}:ShellProps){
  const [recolhido,setRecolhido]=useState(lerRecolhido),[mobile,setMobile]=useState(false);
  const saida=useFechamentoAnimado();
  const dialog=useRef<HTMLDialogElement>(null),recurso=nav.find(r=>r.chave===pagina);
  const modulos=[...new Set(nav.map(r=>r.modulo))];
  useEffect(()=>{try{localStorage.setItem('gpo-navegacao-recolhida',String(recolhido));}catch{}},[recolhido]);
  useEffect(()=>{try{localStorage.setItem('gpo-navegacao-modulos',JSON.stringify(grupos));}catch{}},[grupos]);
  useEffect(()=>{
    if(!mobile||!dialog.current)return;
    const el=dialog.current,anterior=document.body.style.overflow;
    if(!el.open)el.showModal();document.body.style.overflow='hidden';
    const resize=()=>{if(window.innerWidth>=1024)setMobile(false);};
    window.addEventListener('resize',resize);
    return()=>{if(el.open)el.close();document.body.style.overflow=anterior;window.removeEventListener('resize',resize);};
  },[mobile]);
  function fecharMenu(){saida.fechar(()=>setMobile(false));}
  function navegar(p:Pagina){if(mobile)saida.fechar(()=>{setMobile(false);abrir(p);});else abrir(p);}
  function barra(compacta:boolean,movel=false){
    return <aside className={'ui-sidebar gpo-sidebar '+(compacta?'w-20':'w-72')} aria-label="Barra lateral">
      <div className={'flex h-24 shrink-0 items-center gap-3 border-b border-slate-100 dark:border-slate-800 '+(compacta?'justify-center px-3':'px-5')}>
        <BrandMark/><div className={compacta?'sr-only':'gpo-sidebar-label min-w-0'}><p className="text-sm font-bold leading-5 tracking-tight text-slate-900 dark:text-white">Portal<br/>Corporativo<span className="ml-1 text-brand-600">.</span></p><p className="mt-1 truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">Grupo Pavão &amp; Oliveira</p></div>
      </div>
      <nav className={'min-h-0 flex-1 overflow-y-auto overscroll-contain '+(compacta?'px-2 py-5':'px-4 py-6')} aria-label="Navegação por módulos">
        <div className="space-y-2">{modulos.map((modulo,i)=>{
          const aberto=grupos.includes(modulo),ativo=recurso?.modulo===modulo,id='gpo-modulo-'+i+(movel?'-mobile':'-desktop');
          return <div key={modulo} className={'gpo-modulo rounded-2xl '+(!compacta&&aberto?'bg-slate-50/70 pb-2 dark:bg-slate-950/30':'')}>
            <button type="button" className={'ui-module-trigger '+(compacta?'justify-center px-0':'')} data-active={ativo} aria-expanded={!compacta&&aberto} aria-controls={id} title={compacta?modulo:undefined}
              onClick={()=>{if(compacta){setRecolhido(false);if(!aberto)alternarGrupo(modulo);}else alternarGrupo(modulo);}}>
              <Icon name={iconesModulo[modulo]||'folder'} className="shrink-0"/><span className={compacta?'sr-only':'gpo-sidebar-label min-w-0 flex-1 leading-5'}>{modulo}</span>
              {!compacta&&<Icon name="chevron" width="14" height="14" className="gpo-chevron shrink-0 text-slate-400" data-aberto={aberto}/>}
            </button>
            <Recolhivel id={id} aberto={!compacta&&aberto}>
              <div className="gpo-menu-links">{nav.filter(r=>r.modulo===modulo&&ePagina(r.chave)).map(r=><button type="button" key={r.chave} onClick={()=>{if(ePagina(r.chave))navegar(r.chave);}} className="ui-nav-link w-full text-left" data-active={pagina===r.chave} aria-current={pagina===r.chave?'page':undefined}>
                <Icon name={iconesPagina[r.chave as Pagina]||'folder'} width="16" height="16" className="shrink-0 opacity-75"/><span className="min-w-0">{r.nome}</span>
              </button>)}</div>
            </Recolhivel>
          </div>;
        })}</div>
      </nav>
      <div className={'shrink-0 border-t border-slate-100 py-5 dark:border-slate-800 '+(compacta?'flex justify-center px-2':'px-5')}>
        <div className="flex items-center gap-3" title={sessao.usuario}><span className="ui-avatar">{iniciais(sessao.usuario)}</span><div className={compacta?'sr-only':'gpo-sidebar-label min-w-0'}><p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">{sessao.usuario}</p><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{local?'Homologação local':sessao.admin?'Administração de acessos':'Permissões personalizadas'}</p></div></div>
      </div>
    </aside>;
  }
  return <div className="flex min-h-dvh">
    <a href="#main-content" className="sr-only z-50 rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Pular para o conteúdo</a>
    <div id="desktop-navigation" className="sticky top-0 hidden h-dvh shrink-0 lg:block">{barra(recolhido)}</div>
    <div className="min-w-0 flex-1">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex min-h-20 items-center justify-between gap-2 px-3 sm:px-7 xl:px-10">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button type="button" className="ui-icon-button lg:hidden" aria-label="Abrir navegação" aria-controls="mobile-navigation" aria-expanded={mobile} onClick={()=>setMobile(true)}><Icon name="menu"/></button>
            <button type="button" className="ui-icon-button hidden lg:inline-flex" aria-label={recolhido?'Expandir navegação':'Recolher navegação'} title={recolhido?'Expandir navegação':'Recolher navegação'} aria-controls="desktop-navigation" aria-expanded={!recolhido} onClick={()=>setRecolhido(v=>!v)}><Icon name="panel"/></button>
            <div className="min-w-0"><div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400"><span className="hidden sm:inline">Área de trabalho</span><span className="hidden sm:inline" aria-hidden="true">/</span><span className="truncate">{recurso?.modulo||'Início'}</span></div><p className="mt-1 truncate text-sm font-semibold text-slate-800 dark:text-white">{recurso?.nome||'Portal Corporativo'}</p></div>
          </div>
          <div className="flex shrink-0 items-center gap-0 sm:gap-2">
            <span className="ui-chip hidden md:inline-flex">{local?'Homologação local':sessao.admin?'Administração de acessos':'Ambiente corporativo'}</span>
            {!local&&<button className="ui-icon-button" title={atualizandoAcessos?'Atualizando permissões':'Atualizar permissões'} aria-label="Atualizar permissões" aria-busy={atualizandoAcessos} disabled={atualizandoAcessos||saindo} onClick={atualizarAcessos}><Icon name="refresh" className={atualizandoAcessos?'gpo-spin-icon':undefined}/></button>}
            <button className="ui-icon-button" title={escuro?'Modo claro':'Modo escuro'} aria-label={escuro?'Ativar tema claro':'Ativar tema escuro'} onClick={tema}><Icon name={escuro?'sun':'moon'}/></button>
            <button className="ui-icon-button" title={saindo?'Saindo…':'Sair'} aria-label="Sair" aria-busy={saindo} disabled={saindo} onClick={sair}>{saindo?<span className="gpo-spinner" aria-hidden="true"/>:<Icon name="logout"/>}</button>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="min-w-0 outline-none">{children}</main>
    </div>
    <dialog ref={dialog} id="mobile-navigation" aria-label="Navegação de módulos" onClose={()=>setMobile(false)} onCancel={e=>{e.preventDefault();fecharMenu();}} data-fechando={saida.fechando} className="ui-modal gpo-mobile-dialog fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-dvh max-w-[90vw] border-0 bg-white p-0 text-slate-800 shadow-2xl dark:bg-slate-900 dark:text-slate-200"
      onAnimationEnd={e=>{if(e.target===e.currentTarget&&e.animationName==='gpo-drawer-out')saida.finalizar();}}
      onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)fecharMenu();}}}>
      {mobile&&<><button type="button" className="ui-icon-button absolute right-1 top-1 z-10" aria-label="Fechar navegação" disabled={saida.fechando} onClick={fecharMenu}><Icon name="close" width="16" height="16"/></button>{barra(false,true)}</>}
    </dialog>
  </div>;
}

export function Entrada({titulo,descricao,tema,escuro,children}:{titulo:string;descricao?:string;tema:()=>void;escuro:boolean;children:ReactNode}){
  return <main className="grid min-h-dvh bg-white dark:bg-slate-950 lg:grid-cols-2">
    <section className="relative isolate hidden flex-col justify-between overflow-hidden bg-slate-900 p-12 text-white lg:flex xl:p-16" aria-label="Portal Corporativo">
      <div className="ui-login-pattern pointer-events-none absolute inset-0 -z-10 opacity-70" aria-hidden="true"/><div className="pointer-events-none absolute -left-32 top-1/4 -z-10 h-96 w-96 rounded-full bg-brand-600/25 blur-3xl" aria-hidden="true"/>
      <div className="flex items-center gap-4"><BrandMark className="h-16 w-16"/><div><p className="text-base font-semibold leading-5">Grupo Pavão &amp; Oliveira</p><p className="mt-1 text-xs text-slate-300">Portal Corporativo</p></div></div>
      <div className="max-w-lg py-12 autentica-aparecer"><h2 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">Uma gestão integrada.<br/><span className="text-brand-200">Uma operação mais simples.</span></h2>
        <div className="mt-10 grid gap-3">{([{icon:'building',label:'Clientes e unidades',text:'Cadastro e visão integrada das operações'},{icon:'clipboard',label:'Facilities',text:'Demandas, indicadores e relatórios'},{icon:'folder',label:'Regulatório e Higienização',text:'Consulta centralizada de documentos e ocorrências'}] as {icon:IconName;label:string;text:string}[]).map(item=><div key={item.label} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.025] p-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-400/10 text-brand-300"><Icon name={item.icon}/></span><div><p className="text-sm font-medium">{item.label}</p><p className="mt-1 text-xs text-slate-400">{item.text}</p></div></div>)}</div>
      </div><p className="flex items-center gap-2 text-xs text-slate-400"><Icon name="shield" width="15" height="15"/>Acesso exclusivo para colaboradores autorizados</p>
    </section>
    <section className="relative flex items-center justify-center px-6 py-14 sm:px-12">
      <button className="ui-icon-button absolute right-5 top-5" aria-label={escuro?'Ativar tema claro':'Ativar tema escuro'} title={escuro?'Modo claro':'Modo escuro'} onClick={tema}><Icon name={escuro?'sun':'moon'}/></button>
      <div className="w-full max-w-[380px] autentica-aparecer">
        <div className="mb-10 flex items-center gap-3 lg:hidden"><BrandMark/><div><p className="text-sm font-semibold text-slate-900 dark:text-white">Grupo Pavão &amp; Oliveira</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Portal Corporativo</p></div></div>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{titulo}</h1>
        {descricao&&<p role="status" className="mt-3 text-sm leading-6 text-slate-500 dark:text-slate-400">{descricao}</p>}
        {children}
        <p className="mt-8 border-t border-slate-100 pt-6 text-xs leading-6 text-slate-500 dark:border-slate-800 dark:text-slate-400">Precisa de acesso ou ajuda com sua conta?<br/>Entre em contato com o administrador.</p>
      </div>
    </section>
  </main>;
}
