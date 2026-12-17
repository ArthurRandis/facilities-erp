import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';

// Mantém os intervalos em sintonia com motion.css; não retarda requisições.
export const DURACAO_SAIDA=180;
const DURACAO_ACORDEAO=260;
export const movimentoReduzido=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Spinner({className=''}:{className?:string}){
  return <span className={'gpo-spinner '+className} aria-hidden="true"/>;
}

/** Esqueleto de carregamento sem números ou dados fictícios. */
export function Carregamento({texto='Carregando…',indicadores=0,linhas=4,inline=false}:{texto?:string;indicadores?:number;linhas?:number;inline?:boolean}){
  if(inline)return <div className="gpo-carregando-inline" role="status"><Spinner/>{texto}</div>;
  return <div className="gpo-carregamento" role="status" aria-label={texto}>
    <div className="gpo-carregando-inline"><Spinner/><span>{texto}</span></div>
    <div aria-hidden="true">
      {indicadores>0&&<div className="metrics gpo-skeleton-metrics">{Array.from({length:indicadores},(_,i)=><div className="metric gpo-skeleton-card" key={i}><span className="gpo-skeleton w-3/4"/><span className="gpo-skeleton gpo-skeleton-valor w-1/2"/></div>)}</div>}
      <div className="painel gpo-skeleton-painel">{Array.from({length:linhas},(_,i)=><div className="gpo-skeleton-linha" key={i}><span className="gpo-skeleton"/><span className="gpo-skeleton"/><span className="gpo-skeleton"/></div>)}</div>
    </div>
  </div>;
}

/** Altura animada nos dois sentidos. Conteúdo fechado sai imediatamente da ordem de foco. */
export function Recolhivel({aberto,id,className='',children}:{aberto:boolean;id?:string;className?:string;children:ReactNode|(()=>ReactNode)}){
  const [montado,setMontado]=useState(aberto);
  const interior=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(interior.current)interior.current.inert=!aberto;
  },[aberto,montado]);
  useEffect(()=>{
    if(aberto){setMontado(true);return;}
    if(!montado)return;
    if(movimentoReduzido()){setMontado(false);return;}
    const t=window.setTimeout(()=>setMontado(false),DURACAO_ACORDEAO+40);
    return()=>window.clearTimeout(t);
  },[aberto,montado]);
  return <div id={id} className={'gpo-recolhivel '+className} data-aberto={aberto} aria-hidden={!aberto}
    onTransitionEnd={e=>{if(e.target===e.currentTarget&&e.propertyName==='grid-template-rows'&&!aberto)setMontado(false);}}>
    <div className="gpo-recolhivel-interior" ref={interior}>{(aberto||montado)&&(typeof children==='function'?children():children)}</div>
  </div>;
}

/** Encerramento cancelável se a tela desaparecer, preservando o fechamento imediato por preferência de acessibilidade. */
export function useFechamentoAnimado(){
  const [fechando,setFechando]=useState(false);
  const pendente=useRef<(()=>void)|null>(null),timer=useRef<number|undefined>(undefined);
  function finalizar(){
    if(timer.current!==undefined)window.clearTimeout(timer.current);
    timer.current=undefined;
    const acao=pendente.current;pendente.current=null;
    setFechando(false);acao?.();
  }
  function fechar(acao:()=>void){
    if(pendente.current)return;
    if(movimentoReduzido()){acao();return;}
    pendente.current=acao;setFechando(true);
    // Fallback quando o navegador não dispara animationend.
    timer.current=window.setTimeout(finalizar,DURACAO_SAIDA+35);
  }
  useEffect(()=>()=>{if(timer.current!==undefined)window.clearTimeout(timer.current);pendente.current=null;},[]);
  return {fechando,fechar,finalizar};
}
