import {useRef,useState} from 'react';
import {Detalhe,Situacao} from './Ficha';
import {api,buscar,dinheiro} from './types';
import type {Demanda,Ficha,Painel} from './types';
import {Spinner} from './Motion';
import {corresponde,faixas} from './sla';
import type {FiltroSla} from './sla';
import {SlaBadge} from './SlaBadge';
import {SeletorCompetencia,competenciaLegada,rotuloCompetencia} from './Competencia';

export function Demandas({painel,atualizar,inicial,clienteInicial='',slaInicial='',competencia,mudarCompetencia}:{painel:Painel;atualizar:(f:Ficha)=>void;inicial:Demanda|null;clienteInicial?:string;slaInicial?:FiltroSla;competencia:string;mudarCompetencia:(v:string)=>void}) {
  const [cliente,setCliente]=useState(inicial?.cliente||clienteInicial),[unidade,setUnidade]=useState(inicial?String(inicial.unidade_id):''),[status,setStatus]=useState(''),[busca,setBusca]=useState(''),[sla,setSla]=useState<FiltroSla>(slaInicial);
  const [ficha,setFicha]=useState<Ficha|null>(null),[abrindo,setAbrindo]=useState<string|null>(null),[erro,setErro]=useState('');
  const origem=useRef<HTMLButtonElement|null>(null), tabela=useRef<HTMLElement>(null);
  const todas=painel.demandas.filter(d=>!competencia||(d.competencia||competenciaLegada)===competencia), clientes=[...new Set(todas.map(r=>r.cliente))].sort();
  const temCompetencia=painel.demandas.some(d=>d.competencia!==undefined);
  const valores=painel.mostrarValores!==false;
  const temSla=todas.some(d=>d.sla_faixa!==undefined);
  const unidades=[...new Map(todas.filter(r=>!cliente||r.cliente===cliente).map(r=>[r.unidade_id,r])).values()];
  const termos=buscar(busca).split(/\s+/).filter(Boolean);
  const visiveis=todas.filter(d=>{
    if(cliente&&d.cliente!==cliente || unidade&&String(d.unidade_id)!==unidade || status&&d.situacao!==status || !corresponde(d.sla_faixa,sla))return false;
    const campos=buscar([d.codigo,d.folha,d.ticket,d.servico,d.cliente,d.unidade,d.situacao].join(' '));
    return termos.every(t=>campos.includes(t)||campos.replaceAll('-','').includes(t));
  });
  const total=(k:'venda'|'material'|'mao_obra')=>dinheiro(visiveis.reduce((s,r)=>s+(r[k]??0),0));
  const filtrado=!!(cliente||unidade||status||busca||sla);
  function limpar(){setCliente('');setUnidade('');setStatus('');setBusca('');setSla('');}
  function mudarPeriodo(v:string){limpar();mudarCompetencia(v);}
  async function abrir(id:string,botao:HTMLButtonElement){
    if(abrindo)return;origem.current=botao;setErro('');setAbrindo(id);
    try{setFicha(await api<Ficha>('/api/demandas/'+id));}catch(e){setErro((e as Error).message);}finally{setAbrindo(null);}
  }
  function fechar(){setFicha(null);requestAnimationFrame(()=>{const el=origem.current?.isConnected?origem.current:tabela.current;el?.focus({preventScroll:true});el?.scrollIntoView({block:'nearest'});});}
  function verUnidade(f:Demanda){limpar();setCliente(f.cliente);setUnidade(String(f.unidade_id));setFicha(null);tabela.current?.scrollIntoView();}
  return <div className="ui-page content"><div className="top"><div><h1>Demandas</h1><p className="subcliente">Gestão de Facilities</p></div><div className="periodo">{rotuloCompetencia(competencia||(temCompetencia?'':competenciaLegada))}</div></div>
    <SeletorCompetencia registros={painel.demandas} valor={competencia} mudar={mudarPeriodo}/>
    <div className="metrics">{[['Demandas',String(visiveis.length)],...(valores?[['Venda registrada',total('venda')],['Custo de material',total('material')],['Custo de mão de obra',total('mao_obra')]]:[])].map(([a,b],i)=><div className={'metric m'+i} key={a}><span>{a}</span><strong>{b}</strong></div>)}</div>
    <section className="painel" ref={tabela} tabIndex={-1} aria-label="Demandas do período"><div className="section-head"><h2>Demandas do período</h2><span>{painel.perfil==='gestor'?'Edição de revisões':'Somente leitura'}</span></div>
      <div className={'filters'+(temSla?' filters-sla':'')}><label className="busca">Buscar demandas<input type="search" value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Código, ticket, cliente, unidade ou serviço"/></label>
        <label>Cliente<select value={cliente} onChange={e=>{setCliente(e.target.value);setUnidade('');}}><option value="">Todos</option>{clientes.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Unidade<select value={unidade} onChange={e=>setUnidade(e.target.value)}><option value="">Todas</option>{unidades.sort((a,b)=>a.unidade.localeCompare(b.unidade,'pt-BR')).map(u=><option value={u.unidade_id} key={u.unidade_id}>{u.unidade}{cliente||clientes.length===1?'':' · '+u.cliente}</option>)}</select></label>
        <label>Situação<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Todas as situações</option>{[...new Set([...todas.map(d=>d.situacao),...(status?[status]:[])])].sort().map(s=><option key={s}>{s}</option>)}</select></label>
        {temSla&&<label>SLA<select value={sla} onChange={e=>setSla(e.target.value as FiltroSla)}><option value="">Todas as faixas</option><option value="atrasados">Atrasadas (16+ dias)</option>{faixas.map(f=><option key={f.chave} value={f.chave}>{f.nome}</option>)}</select></label>}</div>
      {filtrado&&<div className="resultado"><span role="status">{visiveis.length} de {todas.length} demandas</span><button className="link-btn" onClick={limpar}>Limpar filtros</button></div>}
      {erro&&<p role="alert">{erro}</p>}
      <div className={'table-wrap '+(!valores?'sem-valores':'')}><table><thead><tr><th>Demanda / serviço</th><th>Cliente / unidade</th><th>{temSla?'Situação / SLA':'Situação'}</th>{valores&&<th className="num">Venda</th>}<th><span className="sr-only">Ficha</span></th></tr></thead>
        <tbody>{visiveis.map(r=><tr key={r.id}><td><strong>{r.codigo||'Sem código'}</strong><small>{r.servico}</small>{!competencia&&r.competencia&&<small>{rotuloCompetencia(r.competencia)}</small>}</td><td><strong>{r.cliente}</strong><small>{r.unidade}</small></td><td><div className="sla-situacao"><Situacao valor={r.situacao}/><SlaBadge demanda={r}/></div></td>{valores&&<td className="num">{dinheiro(r.venda)}</td>}<td><button aria-disabled={!!abrindo} aria-busy={abrindo===r.id} onClick={e=>abrir(r.id,e.currentTarget)} aria-label={(abrindo===r.id?'Abrindo ficha ':'Abrir ficha ')+(r.codigo||r.servico||r.unidade)}>{abrindo===r.id&&<Spinner/>}{abrindo===r.id?'Abrindo…':'Abrir ficha'}</button></td></tr>)}</tbody></table></div>
      {!visiveis.length&&<p className="vazio">{!todas.length?'Não há demandas autorizadas nesta competência.':'Nenhuma demanda corresponde a esses filtros.'}</p>}{!filtrado&&<footer>{todas.length} demandas</footer>}
    </section>
    {ficha&&<Detalhe key={ficha.id} ficha={ficha} painel={painel} fechar={fechar} atualizar={f=>{setFicha(f);atualizar(f);}} verUnidade={()=>verUnidade(ficha)}/>}
  </div>;
}
