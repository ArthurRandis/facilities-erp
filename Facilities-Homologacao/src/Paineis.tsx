import {useEffect,useMemo,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {api} from './types';
import {Carregamento} from './Motion';
import {Icon} from './Icon';
import {contar,critico,diferenca,fmtData,hojeSP,iso,normal,pendencias,realizada,unicas} from './painel-dados';
import type {RegistroPainel as R,Pendencia} from './painel-dados';
import type {Pagina} from './modulos';
import {RegulatorioEditor} from './RegulatorioEditor';
import './paineis.css';

const ordem=(a:string,b:string)=>a.localeCompare(b,'pt-BR');
const opcoes=(lista:R[],campo:(r:R)=>string|null)=>[...new Set(lista.map(campo).filter((x):x is string=>!!x))].sort(ordem);
const id=(r:R)=>r.documentoId||r.aba+':'+r.linha;
const statusCores:Record<string,string>={vermelho:'#ef4444',amarelo:'#f59e0b',azul:'#3b82f6',roxo:'#8b5cf6',verde:'#22c55e',neutro:'#64748b'};
const statusCor=(s:string)=>{
  const n=normal(s);
  if(['vigente','com diarista','realizada','nao precisa repor','no prazo'].includes(n))return 'verde';
  if(n.includes('procurando')||n==='nao contratado'||n==='urgente')return 'vermelho';
  if(n.includes('aguard')||n.includes('sla')||n==='pendente'||n==='em atencao')return 'amarelo';
  if(n.includes('agendado')||n.includes('processo'))return 'azul';
  if(n==='protocolado')return 'roxo';
  return 'neutro';
};
function Status({s}:{s:string}){return <span className={'tag op-status '+statusCor(s)}>{s||'Não informado'}</span>;}
function Etiqueta({valor,cor}:{valor:string;cor:string|null}){return <span className="op-etiqueta"><i style={{background:cor||'#94a3b8'}}/>{valor||'Não informado'}</span>;}
function usePainel(area:string){
  const [linhas,setLinhas]=useState<R[]|null>(null),[erro,setErro]=useState(''),[versao,setVersao]=useState(0),[atualizando,setAtualizando]=useState(false);
  useEffect(()=>{let ativo=true;setAtualizando(true);setErro('');api<R[]>('/api/painel/'+area).then(d=>{if(ativo)setLinhas(d);}).catch(e=>{if(ativo){setLinhas(null);setErro(e.message);}}).finally(()=>{if(ativo)setAtualizando(false);});return()=>{ativo=false;};},[area,versao]);
  return {linhas,erro,atualizando,atualizar:()=>setVersao(v=>v+1)};
}
function Cabecalho({titulo,acoes,descricao='Consulta · cópia de homologação'}:{titulo:string;acoes?:ReactNode;descricao?:string}){return <div className="top"><div><h1>{titulo}</h1><p className="op-sub">{descricao}</p></div><div className="op-acoes">{acoes}</div></div>;}
function Metrica({label,valor,cor,acao}:{label:string;valor:ReactNode;cor?:string;acao?:()=>void}){
  const c='metric op-metrica '+(cor||'');return acao?<button className={c} onClick={acao}><span>{label}</span><strong>{valor}</strong></button>:<div className={c}><span>{label}</span><strong>{valor}</strong></div>;
}
function Filtro({label,valor,mudar,opcoes:lista,todos='Todos'}:{label:string;valor:string;mudar:(s:string)=>void;opcoes:string[];todos?:string}){
  return <label>{label}<select value={valor} onChange={e=>mudar(e.target.value)}><option value="">{todos}</option>{lista.map(o=><option key={o}>{o}</option>)}</select></label>;
}
function Vazio({text='Nenhum registro na seleção.'}:{text?:string}){return <div className="op-vazio">{text}</div>;}
function Barras({titulo,linhas}:{titulo:string;linhas:[string,number][]}){
  const max=Math.max(1,...linhas.map(l=>l[1]));
  return <section className="painel op-bloco"><h2>{titulo}</h2>{linhas.length?<div className="op-barras">{linhas.map(([nome,n])=><div key={nome}><div className="op-bar-label"><span>{nome}</span><strong>{n}</strong></div><div className="op-trilho"><i style={{width:n/max*100+'%'}}/></div></div>)}</div>:<Vazio/>}</section>;
}
function Rosca({linhas}:{linhas:[string,number][]}){
  const total=linhas.reduce((s,[,n])=>s+n,0);let inicio=0;
  const setores=linhas.map(([nome,n])=>{const cor=statusCores[statusCor(nome)],fim=inicio+n/Math.max(1,total)*100,css=cor+' '+inicio+'% '+fim+'%';inicio=fim;return {nome,n,cor,css};});
  return <section className="painel op-bloco"><h2>Status dos documentos</h2><div className="op-rosca-lay"><div className="op-rosca" style={{background:total?'conic-gradient('+setores.map(x=>x.css).join(',')+')':'var(--line)'}}><div><strong>{total}</strong><span>Licenças</span></div></div><div className="op-legenda">{setores.map(s=><div key={s.nome}><i style={{background:s.cor}}/><span>{s.nome}</span><strong>{s.n}</strong></div>)}</div></div></section>;
}
function Tabela({linhas,headers,render}:{linhas:R[];headers:string[];render:(r:R)=>ReactNode}){
  const [pagina,setPagina]=useState(0),[limite,setLimite]=useState('25');
  const tamanho=Number(limite),paginas=Math.max(1,Math.ceil(linhas.length/tamanho)),p=Math.min(pagina,paginas-1);
  useEffect(()=>{setPagina(0);},[linhas]);
  return <section className="painel op-tabela"><div className="op-table-scroll"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{linhas.slice(p*tamanho,(p+1)*tamanho).map(r=><tr key={id(r)}>{render(r)}</tr>)}</tbody></table>{!linhas.length&&<Vazio/>}</div><div className="op-paginacao"><span>{linhas.length?1+p*tamanho:0}–{Math.min((p+1)*tamanho,linhas.length)} de {linhas.length} registros</span><label>Por página <select value={limite} onChange={e=>{setLimite(e.target.value);setPagina(0);}}><option>25</option><option>50</option><option>100</option></select></label><button className="botao-contorno" disabled={!p} onClick={()=>setPagina(p-1)}>Anterior</button><span>{p+1} / {paginas}</span><button className="botao-contorno" disabled={p+1>=paginas} onClick={()=>setPagina(p+1)}>Próxima</button></div></section>;
}
export function Regulatorio({editavel}:{editavel:boolean}){
  const {linhas,erro,atualizando,atualizar}=usePainel('regulatorio.documentos');
  const [cliente,setCliente]=useState(''),[busca,setBusca]=useState(''),[status,setStatus]=useState(''),[doc,setDoc]=useState(''),[resp,setResp]=useState(''),[soCriticos,setSoCriticos]=useState(false);
  const [editor,setEditor]=useState<{documento:R|null}|null>(null),[aviso,setAviso]=useState('');
  const hoje=hojeSP(), dados=linhas||[], clientes=opcoes(dados,r=>r.cliente), carteira=dados.filter(r=>r.cliente===cliente);
  const criticos=carteira.filter(r=>critico(r,hoje));
  const filtradas=useMemo(()=> (linhas||[]).filter(r=>r.cliente===cliente&&(!status||r.status===status)&&(!doc||r.titulo===doc)&&(!resp||r.responsavel===resp)&&(!soCriticos||critico(r,hoje))&&normal([r.unidade,r.codigo,r.titulo,r.responsavel,r.status].join(' ')).includes(normal(busca)))
    .sort((a,b)=>ordem(a.unidade,b.unidade)||ordem(a.titulo,b.titulo)),[linhas,cliente,status,doc,resp,soCriticos,hoje,busca]);
  function selecionar(c:string){setCliente(c);setBusca('');setStatus('');setDoc('');setResp('');setSoCriticos(false);setAviso('');}
  return <div className="ui-page content op-page"><Cabecalho titulo={cliente?'Painel de demandas':'Carteiras de clientes'} descricao={editavel?'Gestão de licenças · homologação':'Consulta de licenças · homologação'} acoes={<>{cliente&&<button className="botao-contorno" onClick={()=>selecionar('')}>Voltar às carteiras</button>}<button className="botao-contorno" disabled={atualizando} onClick={atualizar}><Icon name="refresh" width="16" height="16"/>Atualizar</button>{editavel&&cliente&&carteira.length>0&&<button className="primary" disabled={atualizando} onClick={()=>{setAviso('');setEditor({documento:null});}}>+ Nova licença</button>}</>}/>
    {aviso&&<p role="status" className="reg-aviso">{aviso}</p>}
    {erro&&<div role="alert">{erro}</div>}{!linhas?(erro?null:<Carregamento texto="Carregando carteiras..." indicadores={3}/>):!cliente?<>
      <div className="op-metric-grid"><Metrica label="Clientes ativos" valor={clientes.length}/><Metrica label="Licenças monitoradas" valor={dados.length}/><Metrica label="Vencidas ou vencendo em 30 dias" valor={dados.filter(r=>critico(r,hoje)).length} cor="amarelo"/></div>
      <section className="painel op-bloco"><div className="op-section-head"><h2>Clientes</h2><label>Buscar carteira<input value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Nome do cliente"/></label></div><div className="op-carteiras">{clientes.filter(c=>normal(c).includes(normal(busca))).map(c=>{const l=dados.filter(r=>r.cliente===c),n=l.filter(r=>critico(r,hoje)).length;return <button key={c} className="op-carteira" onClick={()=>selecionar(c)}><div className="op-carteira-top"><span className="op-folder"><Icon name="folder" width="23" height="23"/></span><span className="op-seta">→</span></div><strong>{c}</strong><span>{l.length} licenças</span><span className={'tag op-status '+(n?'amarelo':'verde')}>{n} casos críticos</span></button>;})}</div>{!clientes.length&&<Vazio text="Nenhuma carteira regulatória liberada para sua conta."/>}</section>
    </>:<>
      <div className="painel op-bloco op-section-head"><h2>{cliente}</h2><Filtro label="Carteira" valor={cliente} mudar={selecionar} opcoes={clientes} todos="Todas as carteiras"/></div>
      {!!criticos.length&&<section className="op-alerta"><div><strong>{criticos.length} licenças vencidas ou com vencimento próximo</strong><p>Vencimento em até 30 dias, incluindo documentos vencidos.</p></div><button className="botao-contorno" onClick={()=>{setSoCriticos(!soCriticos);setStatus('');setDoc('');setResp('');setBusca('');document.getElementById('reg-lista')?.scrollIntoView({behavior:'smooth'});}}>{soCriticos?'Ver todos':'Ver casos críticos'}</button></section>}
      <div className="op-metric-grid dois"><Metrica label="Total de licenças" valor={carteira.length} acao={()=>setSoCriticos(false)}/><Metrica label="Casos críticos (≤30d)" valor={criticos.length} cor="amarelo" acao={()=>setSoCriticos(true)}/></div>
      <div className="op-charts"><Rosca linhas={contar(carteira,r=>r.status)}/><Barras titulo="Tipos de documento" linhas={contar(carteira,r=>r.tipoDoc||r.titulo).slice(0,10)}/><Barras titulo="Demandas por responsável" linhas={contar(carteira,r=>r.responsavel).slice(0,10)}/></div>
      <section className="painel op-bloco" id="reg-lista"><div className="op-section-head"><h2>Licenças {soCriticos?'· casos críticos':''}</h2><button className="botao-contorno" onClick={()=>{setBusca('');setStatus('');setDoc('');setResp('');setSoCriticos(false);}}>Limpar filtros</button></div><div className="op-filtros"><label>Pesquisar<input value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Loja, documento..."/></label><Filtro label="Status" valor={status} mudar={setStatus} opcoes={opcoes(carteira,r=>r.status)}/><Filtro label="Documento" valor={doc} mudar={setDoc} opcoes={opcoes(carteira,r=>r.titulo)}/><Filtro label="Responsável" valor={resp} mudar={setResp} opcoes={opcoes(carteira,r=>r.responsavel)}/></div></section>
      <Tabela linhas={filtradas} headers={['Cliente','Loja / código','Documento','Status','Vencimento','Responsável','Ações']} render={r=><><td>{r.cliente}</td><td><strong>{r.unidade}</strong><small>{r.codigo}</small></td><td>{r.titulo}</td><td><Status s={r.status}/></td><td className={critico(r,hoje)?'op-vencido':''}>{fmtData(r.final)}</td><td>{r.responsavel||'—'}</td><td><button className="botao-contorno" disabled={atualizando} onClick={()=>{setAviso('');setEditor({documento:r});}}>{editavel?'Editar':'Ver ficha'}</button></td></>}/>
    </>}{editor&&<RegulatorioEditor documento={editor.documento} carteira={carteira} editavel={editavel} fechar={()=>setEditor(null)} salvo={()=>{setAviso(editor.documento?'Licença atualizada.':'Licença cadastrada.');setBusca('');setStatus('');setDoc('');setResp('');setSoCriticos(false);atualizar();}}/>}</div>;
}
const titulos:Record<string,string>={'higienizacao.ocorrencias':'Dashboard','higienizacao.central':'Central de pendências','higienizacao.faltas':'Faltas','higienizacao.substituicoes':'Substituições','higienizacao.clientes':'Clientes','higienizacao.operadores':'Operadores','higienizacao.relatorios':'Relatórios avançados'};
function CardFalta({r}:{r:Pendencia}){
  const h=r.horas,tempo=h===null?'Sem data':(h>=24?Math.floor(h/24)+'d ':'')+Math.floor(h%24)+'h';
  return <article className={'op-ocorrencia '+statusCor(r.faixa)}><div className="op-ocorrencia-top"><Etiqueta valor={r.cliente} cor={r.corCliente}/><span className={'op-sinal '+statusCor(r.faixa)} aria-label={r.faixa}/></div><strong>{r.unidade}</strong><div className="op-ocorrencia-row"><Status s={r.status}/><strong className="op-tempo">{tempo}</strong></div><div className="op-ocorrencia-row"><Etiqueta valor={r.responsavel||'Sem responsável'} cor={r.corResponsavel}/><span>{r.tipo==='Falta'?'Desde':'Vaga desde'} {fmtData(r.inicio)}</span></div>{r.diasRegistrados>1&&<small>{r.diasRegistrados} dias registrados</small>}</article>;
}
function Coluna({titulo,linhas,sub}:{titulo:string;linhas:Pendencia[];sub?:string}){
  return <section className="painel op-coluna"><div className="op-col-head"><div><h2>{titulo}</h2>{sub&&<small>{sub}</small>}</div><span className="op-quant">{linhas.length}</span></div><div className="op-cards">{linhas.map(r=><CardFalta key={id(r)} r={r}/>)}{!linhas.length&&<Vazio text="Nenhuma pendência na seleção."/>}</div></section>;
}
function HigieneDashboard({linhas,todas}:{linhas:R[];todas:R[]}){
  const [modo,setModo]=useState('prioridades'),[dia,setDia]=useState(hojeSP()),[faixa,setFaixa]=useState(''),[tv,setTv]=useState(false),[relogio,setRelogio]=useState(()=>new Date());
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{const i=setInterval(()=>setRelogio(new Date()),30000);return()=>clearInterval(i);},[]);
  useEffect(()=>{
    if(!tv)return;
    const fn=(e:KeyboardEvent)=>{if(e.key==='Escape')setTv(false);};
    window.addEventListener('keydown',fn);
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const direcoes=new WeakMap<Element,number>();
    const timer=reduced?undefined:window.setInterval(()=>{
      ref.current?.querySelectorAll<HTMLElement>('.op-cards').forEach(el=>{
        const max=el.scrollHeight-el.clientHeight;if(max<2)return;
        const direcao=el.scrollTop>=max-2?-1:el.scrollTop<=1?1:direcoes.get(el)||1;
        direcoes.set(el,direcao);el.scrollBy({top:direcao*65,behavior:'smooth'});
      });
    },1800);
    return()=>{window.removeEventListener('keydown',fn);if(timer!==undefined)window.clearInterval(timer);};
  },[tv]);
  const abertas=useMemo(()=>{const ids=new Set(linhas.map(id));return pendencias(todas,relogio).filter(r=>ids.has(id(r)));},[linhas,todas,relogio]);
  const faltas=abertas.filter(r=>r.tipo==='Falta'),subs=abertas.filter(r=>r.tipo==='Substituição');
  const filtro=(r:Pendencia)=>!faixa||r.faixa===faixa;
  const diaReg=useMemo(()=>linhas.filter(r=>iso(r.dataOcorrencia||r.data)===dia),[linhas,dia]);
  return <div ref={ref} className={'op-hig-dashboard '+(tv?'op-tv':'')}><div className="op-dashboard-controls"><div className="op-segmentos" aria-label="Visualização"><button className={modo==='prioridades'?'ativo':''} onClick={()=>setModo('prioridades')}>Prioridades agora</button><button className={modo==='data'?'ativo':''} onClick={()=>setModo('data')}>Resumo por data</button></div>{modo==='data'&&<label>Data<input type="date" value={dia} onChange={e=>setDia(e.target.value)}/></label>}<button className="botao-contorno" onClick={()=>setTv(v=>!v)}>{tv?'Sair do modo TV':'Modo TV'}</button></div>
  {modo==='prioridades'?<><div className="op-metric-grid quatro"><Metrica label="Faltas pendentes" valor={faltas.length}/><Metrica label="Substituições pendentes" valor={subs.length}/><Metrica label="Em atenção" valor={abertas.filter(r=>r.faixa==='Em atenção').length} cor="amarelo" acao={()=>setFaixa(faixa==='Em atenção'?'':'Em atenção')}/><Metrica label="Urgentes" valor={abertas.filter(r=>r.faixa==='Urgente').length} cor="vermelho" acao={()=>setFaixa(faixa==='Urgente'?'':'Urgente')}/></div>
    <div className="op-segmentos op-sla">{['','No prazo','Em atenção','Urgente','Sem data'].map(f=><button key={f} className={faixa===f?'ativo':''} onClick={()=>setFaixa(f)}>{f||'Todos'}</button>)}</div><div className="op-duas-colunas"><Coluna titulo="Faltas" linhas={faltas.filter(filtro)} sub="Faltas mais recentes primeiro · domingos desconsiderados"/><Coluna titulo="Substituições" linhas={subs.filter(filtro)} sub={subs.length?'Vaga mais antiga: '+fmtData([...subs].sort((a,b)=>a.inicio.localeCompare(b.inicio))[0].inicio):'Vagas em aberto'}/></div></>:<>
    <div className="op-metric-grid dois"><Metrica label="Faltas registradas" valor={diaReg.filter(r=>r.tipo==='Falta').length}/><Metrica label="Substituições registradas" valor={diaReg.filter(r=>r.tipo==='Substituição').length}/></div><div className="op-duas-colunas"><Barras titulo="Faltas · status" linhas={contar(diaReg.filter(r=>r.tipo==='Falta'),r=>r.status)}/><Barras titulo="Substituições · status" linhas={contar(diaReg.filter(r=>r.tipo==='Substituição'),r=>r.status)}/></div><Tabela linhas={diaReg} headers={['Cliente','Loja','Tipo','Status','Responsável']} render={r=><><td>{r.cliente}</td><td>{r.unidade}</td><td>{r.tipo}</td><td><Status s={r.status}/></td><td>{r.responsavel||'—'}</td></>}/></>}
  </div>;
}
function RelatorioHigiene({linhas}:{linhas:R[]}){
  const meses=[...new Set(linhas.map(r=>iso(r.dataOcorrencia||r.data).slice(0,7)).filter(Boolean))].sort().reverse();
  const [mes,setMes]=useState(meses[0]||hojeSP().slice(0,7)),[meta,setMeta]=useState('');
  const l=useMemo(()=>linhas.filter(r=>iso(r.dataOcorrencia||r.data).startsWith(mes)),[linhas,mes]);
  const faltas=l.filter(r=>r.tipo==='Falta'),subs=l.filter(r=>r.tipo==='Substituição'),concluidas=subs.filter(realizada);
  const prazos=concluidas.map(r=>diferenca(r.data,r.final)).filter((n):n is number=>n!==null&&n>=0);
  const media=prazos.length?new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(prazos.reduce((s,n)=>s+n,0)/prazos.length):'—';
  const dentro=prazos.filter(n=>n<=Number(meta)).length, metaValida=meta!==''&&Number.isInteger(Number(meta))&&Number(meta)>=0;
  return <><section className="painel op-bloco op-filtros"><label>Competência<select value={mes} onChange={e=>setMes(e.target.value)}>{[...new Set([mes,...meses])].sort().reverse().map(m=><option key={m} value={m}>{m.split('-').reverse().join('/')}</option>)}</select></label><label>Meta de substituição em dias (opcional)<input type="number" min="0" step="1" placeholder="Dias corridos" value={meta} onChange={e=>setMeta(e.target.value)}/></label></section>
    <div className="op-metric-grid quatro"><Metrica label="Demandas únicas" valor={unicas(l)}/><Metrica label="Faltas" valor={unicas(faltas)}/><Metrica label="Substituições realizadas" valor={unicas(concluidas)}/><Metrica label="Prazo médio de substituição (dias)" valor={media}/></div>
    <div className="op-metric-grid dois"><Metrica label="Substituições pendentes" valor={unicas(subs.filter(r=>!realizada(r)))}/><Metrica label="Dentro da meta (com datas válidas)" valor={prazos.length&&metaValida?Math.round(dentro/prazos.length*100)+'%':'—'}/></div>
    <div className="op-charts"><Barras titulo="Demandas por cliente" linhas={contar([...new Map(l.map(r=>[r.demanda||id(r),r])).values()],r=>r.cliente)}/><Barras titulo="Unidades com mais demandas" linhas={contar([...new Map(l.map(r=>[r.demanda||id(r),r])).values()],r=>r.unidade).slice(0,10)}/><Barras titulo="Demandas por operador" linhas={contar([...new Map(l.map(r=>[r.demanda||id(r),r])).values()],r=>r.responsavel)}/></div>
    <Barras titulo="Evolução mensal · demandas únicas" linhas={meses.slice(0,6).reverse().map(m=>[m.split('-').reverse().join('/'),unicas(linhas.filter(r=>iso(r.dataOcorrencia||r.data).startsWith(m)))])}/>
    <h2 className="op-historico">Histórico da competência · uma linha por demanda</h2><Tabela linhas={[...new Map([...faltas,...subs].map(r=>[r.demanda||id(r),r])).values()]} headers={['Cliente','Loja','Tipo','Status','Ocorrência','Responsável']} render={r=><><td>{r.cliente}</td><td>{r.unidade}</td><td>{r.tipo==='Substituição'&&faltas.some(f=>f.demanda===r.demanda&&r.demanda)?'Falta / Substituição':r.tipo}</td><td><Status s={r.status}/></td><td>{fmtData(r.dataOcorrencia||r.data)}</td><td>{r.responsavel||'—'}</td></>}/>
  </>;
}
export function Higienizacao({pagina}:{pagina:Pagina}){
  const {linhas,erro,atualizando,atualizar}=usePainel(pagina);
  const [busca,setBusca]=useState(''),[cliente,setCliente]=useState(''),[resp,setResp]=useState(''),[status,setStatus]=useState(''),[dia,setDia]=useState('');
  const catalogo=pagina==='higienizacao.clientes'||pagina==='higienizacao.operadores',operadores=pagina==='higienizacao.operadores';
  const filtradas=useMemo(()=>(linhas||[]).filter(r=>(!cliente||r.cliente===cliente)&&(!resp||r.responsavel===resp)&&(!status||r.status===status)&&(!dia||iso(r.dataOcorrencia||r.data)===dia)&&normal([r.cliente,r.unidade,r.responsavel,r.status].join(' ')).includes(normal(busca))).sort((a,b)=>iso(b.dataOcorrencia||b.data).localeCompare(iso(a.dataOcorrencia||a.data))),[linhas,cliente,resp,status,dia,busca]);
  const central=pagina==='higienizacao.central',dashboard=pagina==='higienizacao.ocorrencias',relatorio=pagina==='higienizacao.relatorios';
  const pendentes=useMemo(()=>central?pendencias((linhas||[])).filter(r=>(!cliente||r.cliente===cliente)&&(!resp||r.responsavel===resp)&&normal([r.cliente,r.unidade,r.responsavel].join(' ')).includes(normal(busca))):[],[linhas,central,cliente,resp,busca]);
  const grupos=contar(pendentes,r=>r.responsavel||'Sem responsável');
  return <div className="ui-page content op-page"><Cabecalho titulo={titulos[pagina]} acoes={<button className="botao-contorno" disabled={atualizando} onClick={atualizar}>Atualizar</button>}/>
    {erro&&<div role="alert">{erro}</div>}{!linhas?(erro?null:<Carregamento texto="Carregando Higienização..." indicadores={3}/>):<>
      <section className="painel op-bloco"><div className="op-filtros"><label>Pesquisar<input placeholder={catalogo?'Nome':'Loja ou responsável'} value={busca} onChange={e=>setBusca(e.target.value)}/></label>{!catalogo&&<><Filtro label="Cliente" valor={cliente} mudar={setCliente} opcoes={opcoes(linhas,r=>r.cliente)}/><Filtro label="Responsável" valor={resp} mudar={setResp} opcoes={opcoes(linhas,r=>r.responsavel)}/>{!central&&!dashboard&&!relatorio&&<><Filtro label="Status" valor={status} mudar={setStatus} opcoes={opcoes(linhas,r=>r.status)}/><label>Data da ocorrência<input type="date" value={dia} onChange={e=>setDia(e.target.value)}/></label></>}</>}</div></section>
      {dashboard?<HigieneDashboard linhas={filtradas} todas={linhas}/>:relatorio?<RelatorioHigiene linhas={filtradas}/>:catalogo?<section className="painel op-bloco"><h2>{operadores?'Operadores registrados':'Clientes registrados'}</h2><div className="op-carteiras">{filtradas.filter(r=>operadores?r.responsavel:r.cliente).map((r,i)=><div className="op-carteira" key={i}><Etiqueta valor={operadores?r.responsavel||'':r.cliente} cor={operadores?r.corResponsavel:r.corCliente}/></div>)}</div>{!filtradas.length&&<Vazio/>}</section>:central?<><div className="op-metric-grid dois"><Metrica label="Pendências" valor={pendentes.length}/><Metrica label="Responsáveis com pendências" valor={grupos.length}/></div><div className="op-central">{grupos.map(([nome,n])=><Coluna key={nome} titulo={nome} sub={n+' pendências'} linhas={pendentes.filter(r=>(r.responsavel||'Sem responsável')===nome)}/>)}</div>{!pendentes.length&&<Vazio text="Nenhuma pendência na seleção."/>}</>:<>
        <div className="op-metric-grid dois"><Metrica label="Registros encontrados" valor={filtradas.length}/><Metrica label={pagina==='higienizacao.faltas'?'Atendimentos confirmados':'Substituições realizadas'} valor={filtradas.filter(r=>pagina==='higienizacao.faltas'?!!r.atendimento:realizada(r)).length}/></div>
        <Tabela linhas={filtradas} headers={['Cliente','Loja','Status','Data da ocorrência',pagina==='higienizacao.faltas'?'Atendimento confirmado':'Abertura da vaga','Responsável',...(pagina==='higienizacao.substituicoes'?['Realização']:[])]} render={r=><><td><Etiqueta valor={r.cliente} cor={r.corCliente}/></td><td><strong>{r.unidade}</strong></td><td><Status s={r.status}/></td><td>{fmtData(r.dataOcorrencia||r.data)}</td><td>{fmtData(pagina==='higienizacao.faltas'?r.atendimento:r.data)}</td><td><Etiqueta valor={r.responsavel||'—'} cor={r.corResponsavel}/></td>{pagina==='higienizacao.substituicoes'&&<td>{fmtData(r.final)}</td>}</>}/>
      </>}
    </>}</div>;
}
