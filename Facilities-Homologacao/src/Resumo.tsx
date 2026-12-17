import {useEffect,useState} from 'react';
import {api} from './types';
import type {Demanda} from './types';
import {Carregamento} from './Motion';
import {aferidas,atrasada,faixas} from './sla';
import type {FaixaSla,FiltroSla} from './sla';
import {Icon} from './Icon';
import {SeletorCompetencia,competenciaLegada,rotuloCompetencia} from './Competencia';

type Linha={cliente:string;situacao:string;quantidade:number;sla_faixa?:FaixaSla;dias_total?:number;competencia?:string};
type Resultado={linhas:Linha[];slaDisponivel?:boolean};
const soma=(linhas:Linha[])=>linhas.reduce((s,r)=>s+r.quantidade,0);
const contagem=(linhas:Linha[],chave:FaixaSla)=>soma(linhas.filter(r=>r.sla_faixa===chave));
const numero=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
function resumir(demandas:Demanda[]):Resultado{
  const linhas=new Map<string,Linha>();
  for(const d of demandas){
    const chave=JSON.stringify([d.cliente,d.situacao,d.sla_faixa,d.competencia]);
    const l=linhas.get(chave)||{cliente:d.cliente,situacao:d.situacao,sla_faixa:d.sla_faixa,competencia:d.competencia,quantidade:0,dias_total:0};
    l.quantidade++;l.dias_total=(l.dias_total||0)+(d.sla_dias??0);linhas.set(chave,l);
  }
  return {linhas:[...linhas.values()],slaDisponivel:demandas.every(d=>d.sla_faixa!==undefined)};
}
function indicadores(linhas:Linha[]){
  const validas=linhas.filter(r=>r.sla_faixa&&aferidas.has(r.sla_faixa)),medidas=soma(validas),bom=contagem(linhas,'bom');
  return {total:soma(linhas),concluidas:soma(linhas.filter(r=>r.situacao==='Concluído')),
    abertas:soma(linhas.filter(r=>r.situacao!=='Concluído'&&r.situacao!=='Cancelado')),canceladas:soma(linhas.filter(r=>r.situacao==='Cancelado')),
    medidas,bom,alerta:contagem(linhas,'alerta'),atrasos:soma(linhas.filter(r=>atrasada(r.sla_faixa))),semDados:contagem(linhas,'sem_dados'),
    percentual:medidas?bom/medidas*100:null,media:medidas?validas.reduce((s,r)=>s+(r.dias_total??0),0)/medidas:null};
}
const fmt=(n:number|null,sufixo='')=>n==null?'—':numero.format(n)+sufixo;
// CSV de dados agregados; protege células de texto contra execução de fórmulas.
function exportar(linhas:Linha[],clientes:string[],competencia:string){
  const texto=(v:unknown)=>{let s=String(v??'');if(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  const registros=[['Cliente','Competência de origem','Demandas','Concluídas','Em outras situações','Canceladas','Bom (0–10)','Alerta (11–15)','Perigoso (16–29)','Extremo (30+)','Sem aferição','SLA aferidas','Bom (%)','Média de dias'],
    ...clientes.map(c=>{const l=linhas.filter(r=>r.cliente===c),k=indicadores(l);return [c,competencia?competencia.slice(0,7):'Todas as competências da seleção',k.total,k.concluidas,k.abertas,k.canceladas,k.bom,k.alerta,contagem(l,'perigoso'),contagem(l,'extremo'),k.semDados,k.medidas,fmt(k.percentual),fmt(k.media)];})];
  const csv='\uFEFF'+registros.map(r=>r.map(texto).join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
  const link=document.createElement('a');link.href=url;link.download='facilities-sla-'+(competencia?competencia.slice(0,7):'geral')+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Barra({nome,n,total,cor,acao}:{nome:string;n:number;total:number;cor?:string;acao?:()=>void}){
  const conteudo=<><span>{nome}</span><strong>{n}</strong><div className="trilho" aria-hidden="true"><i className={cor} style={{width:(total?n/total*100:0)+'%'}}/></div></>;
  return acao?<button className="resumo-bar resumo-bar-acao" onClick={acao} aria-label={'Ver demandas: '+nome+' ('+n+')'}>{conteudo}</button>:<div className="resumo-bar">{conteudo}</div>;
}
export function Resumo({area,local,abrir,competencia,mudarCompetencia}:{area:'dashboard'|'relatorios';local?:Demanda[];abrir?:(cliente:string,sla:FiltroSla)=>void;competencia:string;mudarCompetencia:(v:string)=>void}){
  const [registros,setRegistros]=useState<Resultado|null>(null),[erro,setErro]=useState(''),[cliente,setCliente]=useState(''),[tentativa,setTentativa]=useState(0);
  useEffect(()=>{let ativa=true;setErro('');setRegistros(null);
    if(local){setRegistros(resumir(local));return;}
    api<Resultado>('/api/facilities/'+area).then(r=>{if(ativa)setRegistros(r);}).catch(e=>{if(ativa)setErro(e.message);});
    return()=>{ativa=false;};
  },[area,local,tentativa]);
  const historico=registros?.linhas||[],todas=historico.filter(r=>!competencia||(r.competencia||competenciaLegada)===competencia),clientes=[...new Set(todas.map(r=>r.cliente))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const selecionados=clientes.filter(c=>!cliente||c===cliente),linhas=todas.filter(r=>!cliente||r.cliente===cliente);
  const situacoes=[...new Set(linhas.map(r=>r.situacao))].sort(),k=indicadores(linhas),temSla=registros?.slaDisponivel===true;
  const porCliente=selecionados.map(c=>({cliente:c,linhas:linhas.filter(r=>r.cliente===c)}));
  const metricas:{nome:string;valor:string|number;nota:string;acao:FiltroSla}[]=temSla?[
    {nome:'Demandas',valor:k.total,nota:k.concluidas+' concluídas',acao:''},
    {nome:'SLA bom',valor:fmt(k.percentual,'%'),nota:k.bom+' de '+k.medidas+' aferidas · até 10 dias',acao:'bom'},
    {nome:'Em alerta',valor:k.alerta,nota:'11 a 15 dias',acao:'alerta'},
    {nome:'Atrasadas',valor:k.atrasos,nota:'16+ dias · Perigoso + Extremo',acao:'atrasados'}
  ]:[{nome:'Demandas',valor:k.total,nota:'',acao:''},{nome:'Concluídas',valor:k.concluidas,nota:'',acao:''},{nome:'Em outras situações',valor:k.abertas,nota:'',acao:''},{nome:'Canceladas',valor:k.canceladas,nota:'',acao:''}];
  return <div className="ui-page content resumo"><div className="top"><div><h1>{area==='dashboard'?'Dashboard':'Relatório avançado'}</h1><p className="subcliente">Facilities · {rotuloCompetencia(competencia||(!historico.some(r=>r.competencia)?competenciaLegada:''))}</p></div><div className="periodo">Homologação</div></div>
    {erro?<section className="painel vazio"><p role="alert">{erro}</p><button className="botao-contorno" onClick={()=>setTentativa(v=>v+1)}>Tentar novamente</button></section>:!registros?<Carregamento texto="Carregando indicadores…" indicadores={4}/>:<div className="gpo-dados-aparecer">
      <div className="resumo-filtros"><SeletorCompetencia registros={historico} valor={competencia} mudar={v=>{setCliente('');mudarCompetencia(v);}}/><label className="resumo-cliente">Cliente<select value={cliente} onChange={e=>setCliente(e.target.value)}><option value="">Todos da carteira</option>{clientes.map(c=><option key={c}>{c}</option>)}</select></label>{area==='relatorios'&&temSla&&<button className="botao-contorno" disabled={!k.total} onClick={()=>exportar(linhas,selecionados,competencia||(!historico.some(r=>r.competencia)?competenciaLegada:''))}>Exportar CSV</button>}</div>
      {!temSla&&<p className="resumo-aviso" role="status">Os indicadores de SLA precisam da atualização do ambiente. Reabra o iniciador do portal.</p>}
      <div className="metrics resumo-kpis">{metricas.map((m,i)=>{const conteudo=<><span>{m.nome}</span><strong>{m.valor}</strong>{m.nota&&<small>{m.nota}</small>}</>;return abrir&&temSla?<button className={'metric metric-acao m'+i} key={m.nome} onClick={()=>abrir(cliente,m.acao)} aria-label={'Ver demandas: '+m.nome}>{conteudo}<Icon name="arrow" className="metric-seta"/></button>:<div className={'metric m'+i} key={m.nome}>{conteudo}</div>;})}</div>
      {temSla&&<div className="sla-contexto"><span>Tempo médio <strong>{fmt(k.media,' dias')}</strong></span><span>Conclusões aferidas <strong>{k.medidas}/{k.concluidas}</strong></span><span>Sem aferição <strong>{k.semDados}</strong></span></div>}
      {area==='dashboard'?<div className="resumo-grid">
        {temSla&&<section className="painel admin-box"><h2>Classificação de SLA</h2><p className="nota-cliente">Conclusões com datas válidas · dias corridos</p>{faixas.slice(0,4).map(f=><Barra key={f.chave} nome={f.nome+' · '+f.intervalo} n={contagem(linhas,f.chave)} total={k.medidas} cor={'sla-bar-'+f.chave} acao={abrir?()=>abrir(cliente,f.chave):undefined}/>)}{!k.medidas&&<p className="nota-cliente mt-4">Nenhuma conclusão aferida nesta seleção.</p>}</section>}
        <section className="painel admin-box"><h2>Distribuição por situação</h2>{situacoes.map(s=><Barra key={s} nome={s} n={soma(linhas.filter(r=>r.situacao===s))} total={k.total} cor={s==='Concluído'?'verde':s==='Cancelado'?'cinza':undefined}/>)}{!k.total&&<p className="nota-cliente mt-4">Sem demandas na carteira.</p>}</section>
        <section className="painel admin-box"><h2>Demandas por cliente</h2>{porCliente.map(g=><Barra key={g.cliente} nome={g.cliente} n={soma(g.linhas)} total={k.total} acao={abrir?()=>abrir(g.cliente,''):undefined}/>)}{!k.total&&<p className="nota-cliente mt-4">Sem demandas na carteira.</p>}</section>
        {temSla&&<section className="painel admin-box"><h2>Atrasos por cliente</h2><p className="nota-cliente">Conclusões classificadas como Perigoso ou Extremo</p>{porCliente.map(g=>({nome:g.cliente,n:indicadores(g.linhas).atrasos})).filter(g=>g.n>0).sort((a,b)=>b.n-a.n||a.nome.localeCompare(b.nome,'pt-BR')).map(g=><Barra key={g.nome} nome={g.nome} n={g.n} total={k.atrasos} cor="sla-bar-perigoso" acao={abrir?()=>abrir(g.nome,'atrasados'):undefined}/>)}{!k.atrasos&&<p className="nota-cliente mt-4">Nenhuma conclusão atrasada nesta seleção.</p>}</section>}
      </div>:<div className="space-y-4">
        {temSla&&<section className="painel admin-box"><h2>Desempenho por cliente</h2><div className="tabela-resumo sla-relatorio"><table><thead><tr><th>Cliente</th><th>Total</th>{faixas.slice(0,4).map(f=><th key={f.chave}>{f.nome}</th>)}<th>Sem aferição</th><th>Bom (%)</th><th>Média de dias</th></tr></thead><tbody>{[...porCliente,{cliente:'Total',linhas}].map((g,i)=>{const m=indicadores(g.linhas),total=i===porCliente.length;return <tr key={total?'total':g.cliente}><th scope="row">{!total&&abrir?<button className="link-btn" onClick={()=>abrir(g.cliente,'')}>{g.cliente}</button>:g.cliente}</th><td>{m.total}</td>{faixas.slice(0,4).map(f=><td key={f.chave}>{contagem(g.linhas,f.chave)}</td>)}<td>{m.semDados}</td><td>{fmt(m.percentual,'%')}</td><td>{fmt(m.media)}</td></tr>;})}</tbody></table></div></section>}
        <section className="painel admin-box"><h2>Consolidado por cliente e situação</h2><div className="tabela-resumo"><table><thead><tr><th>Cliente</th>{situacoes.map(s=><th key={s}>{s}</th>)}<th>Total</th></tr></thead><tbody>{porCliente.map(g=><tr key={g.cliente}><td><strong>{g.cliente}</strong></td>{situacoes.map(s=><td key={s}>{soma(g.linhas.filter(r=>r.situacao===s))}</td>)}<td>{soma(g.linhas)}</td></tr>)}<tr><th>Total</th>{situacoes.map(s=><th key={s}>{soma(linhas.filter(r=>r.situacao===s))}</th>)}<th>{k.total}</th></tr></tbody></table></div></section>
      </div>}
      {temSla&&<details className="painel sla-metodo"><summary>Como o SLA é calculado</summary><p>Dias corridos entre a abertura e a conclusão registrada na origem. Bom: 0–10; Alerta: 11–15; Perigoso: 16–29; Extremo: 30+. O percentual de SLA bom e a média consideram apenas conclusões aferidas. Canceladas, demandas não concluídas ou sem datas válidas não entram no cálculo. Revisões de situação não criam datas de conclusão. Este painel representa o histórico da competência, não um acompanhamento em tempo real.</p></details>}
    </div>}
  </div>;
}
