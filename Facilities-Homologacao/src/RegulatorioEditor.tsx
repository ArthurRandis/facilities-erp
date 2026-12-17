import {useEffect,useRef,useState} from 'react';
import {api} from './types';
import {iso,fmtData} from './painel-dados';
import type {RegistroPainel as R} from './painel-dados';
import {Spinner,useFechamentoAnimado} from './Motion';

const estados=['Pendente','Não contratado','Aguard. Documentação','Aguardando Decisão','Em processo','Protocolado','Vigente'];
const campos={titulo:'Documento',status:'Status',tipoDoc:'Tipo de documento',responsavel:'Responsável',data:'Emissão',final:'Vencimento'};
type Campos=Record<keyof typeof campos,string>;
type Registro={titulo:string;status:string;data:string;final:string;painel?:{tipoDoc?:string;responsavel?:string}};
type Evento={versao:number;autor:string;data:string;anterior:Registro|null;posterior:Registro};
const dadosRegistro=(r:R|null):Campos=>({titulo:r?.titulo||'',status:r?.status||'Pendente',
  tipoDoc:r?.tipoDoc||'',responsavel:r?.responsavel||'',data:r?.data||'',final:r?.final||''});
const dadosEvento=(r:Registro):Campos=>({titulo:r.titulo,status:r.status,data:r.data,final:r.final,
  tipoDoc:r.painel?.tipoDoc||'',responsavel:r.painel?.responsavel||''});
const mostrar=(k:keyof Campos,v:string)=>k==='data'||k==='final'?(fmtData(v)==='—'?v||'—':fmtData(v)):v||'—';
const hora=(s:string)=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(s));

export function RegulatorioEditor({documento,carteira,editavel,fechar,salvo}:{documento:R|null;carteira:R[];editavel:boolean;fechar:()=>void;salvo:()=>void}){
  const ref=useRef<HTMLDialogElement>(null),saida=useFechamentoAnimado();
  const novo=!documento;
  const unidades=[...new Map(carteira.map(r=>[r.unidadeId,r])).values()].sort((a,b)=>a.unidade.localeCompare(b.unidade,'pt-BR'));
  const [origem,setOrigem]=useState(documento?.unidadeId||'');
  const [dados,setDados]=useState<Campos>(()=>dadosRegistro(documento));
  const [erro,setErro]=useState(''),[gravando,setGravando]=useState(false);
  const [historico,setHistorico]=useState<Evento[]|null>(null),[erroHistorico,setErroHistorico]=useState('');
  const podeEditar=editavel&&(novo||!!documento?.documentoId);
  const responsaveis=[...new Set(carteira.map(r=>r.responsavel).filter(Boolean))].sort();
  const tipos=[...new Set(carteira.map(r=>r.tipoDoc).filter(Boolean))].sort();
  useEffect(()=>{const el=ref.current,overflow=document.body.style.overflow;el?.showModal();document.body.style.overflow='hidden';return()=>{el?.close();document.body.style.overflow=overflow;};},[]);
  useEffect(()=>{
    if(!documento?.documentoId)return;
    let ativo=true;
    api<Evento[]>('/api/regulatorio/historico/'+documento.documentoId).then(h=>{if(ativo)setHistorico(h);}).catch(e=>{if(ativo)setErroHistorico(e.message);});
    return()=>{ativo=false;};
  },[documento?.documentoId]);
  const mudar=(k:keyof Campos,v:string)=>setDados(d=>({...d,[k]:v}));
  function sair(){
    if(gravando)return;
    const alterado=JSON.stringify(dados)!==JSON.stringify(dadosRegistro(documento))||origem!==(documento?.unidadeId||'');
    if(podeEditar&&alterado&&!window.confirm('Descartar as alterações não salvas?'))return;
    saida.fechar(fechar);
  }
  async function salvar(e:React.FormEvent){
    e.preventDefault();if(!podeEditar||gravando)return;
    setErro('');setGravando(true);
    try{
      await api<string>('/api/regulatorio/salvar',{p_id:documento?.documentoId||null,p_origem:origem,p_versao:documento?.versao??0,p_dados:dados});
      salvo();saida.fechar(fechar);
    }catch(e){setErro((e as Error).message);}finally{setGravando(false);}
  }
  return <dialog ref={ref} className="ui-modal ficha reg-editor" aria-labelledby="reg-editor-titulo" data-fechando={saida.fechando} aria-busy={gravando} onCancel={e=>{e.preventDefault();sair();}}>
    <div className="ficha-top"><div><h2 id="reg-editor-titulo">{novo?'Nova licença':podeEditar?'Editar licença':'Ficha da licença'}</h2><p className="op-sub">{documento?.cliente||carteira[0]?.cliente}</p></div><button type="button" disabled={gravando} onClick={sair}>Fechar</button></div>
    <form onSubmit={salvar} className="reg-form">
      <fieldset disabled={!podeEditar||gravando} className="reg-campos">
        <label className="reg-largo">Loja / unidade<select required value={origem} disabled={!novo||!podeEditar||gravando} onChange={e=>setOrigem(e.target.value)}><option value="">Selecione a unidade</option>{unidades.map(u=><option key={u.unidadeId} value={u.unidadeId}>{u.unidade}{u.codigo?' · '+u.codigo:''}</option>)}</select></label>
        <label className="reg-largo">Documento<input required maxLength={250} value={dados.titulo} onChange={e=>mudar('titulo',e.target.value)} placeholder="Nome da licença ou documento"/></label>
        <label>Status<select required value={dados.status} onChange={e=>mudar('status',e.target.value)}>{[...new Set([...estados,dados.status])].map(s=><option key={s}>{s}</option>)}</select></label>
        <label>Tipo de documento<input list="reg-tipos" maxLength={250} value={dados.tipoDoc} onChange={e=>mudar('tipoDoc',e.target.value)}/><datalist id="reg-tipos">{tipos.map(t=><option key={t} value={t!}/>)}</datalist></label>
        <label className="reg-largo">Responsável<input list="reg-responsaveis" maxLength={250} value={dados.responsavel} onChange={e=>mudar('responsavel',e.target.value)}/><datalist id="reg-responsaveis">{responsaveis.map(t=><option key={t} value={t!}/>)}</datalist></label>
        {(['data','final'] as const).map(k=><label key={k}>{campos[k]}<input type={documento?.[k]&&iso(documento[k])!==documento[k]?'text':'date'} placeholder="AAAA-MM-DD" value={dados[k]} onChange={e=>mudar(k,e.target.value)}/></label>)}
      </fieldset>
      {erro&&<p role="alert">{erro}</p>}
      {podeEditar&&<div className="reg-form-actions"><button type="button" className="botao-contorno" disabled={gravando} onClick={sair}>Cancelar</button><button className="primary" disabled={gravando||!origem||!dados.titulo.trim()}>{gravando&&<Spinner/>}{gravando?'Salvando...':novo?'Cadastrar licença':'Salvar alterações'}</button></div>}
    </form>
    {documento&&<section className="reg-historico"><h3>Histórico de alterações</h3><p className="op-sub">{documento.aba==='Portal'?'Cadastrado pelo portal':'Origem: '+documento.aba+', linha '+documento.linha} · versão {documento.versao??0}</p>
      {erroHistorico?<p role="alert">{erroHistorico}</p>:historico===null?<p className="op-sub">{documento.documentoId?'Carregando histórico...':'Reabra o iniciador para preparar a edição.'}</p>:!historico.length?<p className="op-sub">Nenhuma alteração registrada no portal.</p>:historico.map(h=>{
        const antes=h.anterior?dadosEvento(h.anterior):null,depois=dadosEvento(h.posterior);
        const chaves=(Object.keys(campos) as (keyof Campos)[]).filter(k=>!antes||antes[k]!==depois[k]);
        return <article className="reg-evento" key={h.versao}><strong>{h.autor}</strong><small>{hora(h.data)} · {antes?'Versão '+h.versao:'Novo documento'}</small>
          {chaves.map(k=><p key={k}><strong>{campos[k]}:</strong> {antes?<>{mostrar(k,antes[k])} → </>:null}{mostrar(k,depois[k])}</p>)}</article>;
      })}
    </section>}
  </dialog>;
}
