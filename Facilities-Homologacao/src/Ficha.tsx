import {useEffect,useRef,useState} from 'react';
import type {Ficha,Painel} from './types';
import {api,dinheiro,texto} from './types';
import {Spinner,useFechamentoAnimado} from './Motion';
import {SlaBadge} from './SlaBadge';
import {rotuloCompetencia,competenciaLegada} from './Competencia';

export function Situacao({valor}: {valor: string}) {
  const cor = valor === 'Concluído' ? 'ok' : valor === 'Cancelado' ? 'cancel' : 'pend';
  return <span className={'tag ' + cor}>{valor}</span>;
}

function Campos({dados,nomes}:{dados:Record<string,unknown>;nomes:string[]}) {
  return <dl className="campos">{nomes.map(n=><div key={n}><dt>{n}</dt><dd>{texto(dados[n])}</dd></div>)}</dl>;
}
export function Detalhe({ficha:f,painel,fechar,atualizar,verUnidade}:{ficha:Ficha;painel:Painel;fechar:()=>void;atualizar:(f:Ficha)=>void;verUnidade:()=>void}){
  const [confirmacao, setConfirmacao] = useState('');
  const ref=useRef<HTMLDialogElement>(null);
  const saida=useFechamentoAnimado();
  const [status,setStatus]=useState(f.situacao),[nota,setNota]=useState(''),[erro,setErro]=useState(''),[salvando,setSalvando]=useState(false);
  useEffect(()=>{const el=ref.current,overflow=document.body.style.overflow;el?.showModal();document.body.style.overflow='hidden';return ()=>{el?.close();document.body.style.overflow=overflow;};},[]);
  const hist:Record<string,unknown>[]=JSON.parse(String(f.dados['Histórico']||'[]'));
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando || saida.fechando || !nota.trim()) return;
    setSalvando(true);
    setErro('');
    setConfirmacao('');
    try {
      const nova = await api<Ficha>('/api/demandas/' + f.id, {
        situacao: status, observacao: nota, versao: f.versao
      });
      atualizar(nova);
      setNota('');
      setConfirmacao('Revisão salva no histórico.');
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }
  return <dialog ref={ref} onCancel={e => {
    e.preventDefault();
    if (!salvando) saida.fechar(fechar);
  }} aria-labelledby="ficha-titulo" data-fechando={saida.fechando} aria-busy={salvando} className="ui-modal ficha"
    onAnimationEnd={e=>{if(e.target===e.currentTarget&&e.animationName==='gpo-modal-out')saida.finalizar();}}>
    <div className="ficha-top">
      <strong>{f.codigo || 'Ficha da demanda'}</strong>
      <Situacao valor={f.situacao}/>
      <button disabled={salvando||saida.fechando} onClick={()=>saida.fechar(fechar)}>Voltar à lista</button>
    </div>
    {painel.perfil === 'consulta' && <p className="leitura">Somente leitura</p>}
    <h2 id="ficha-titulo">{f.servico||'Serviço'}</h2><p>{f.cliente} · {f.unidade}</p>
    <p className="nota-cliente">Competência: {rotuloCompetencia(f.competencia||competenciaLegada)}</p>
    <button className="link-btn" disabled={salvando||saida.fechando} onClick={()=>saida.fechar(verUnidade)}>Ver demandas desta unidade →</button>
    <section><h3>Identificação</h3><Campos dados={f.dados} nomes={['Código Pavão','Código de folha','Ticket','Família','Vendedor','Operador','Técnico']}/></section>
    {painel.mostrarValores!==false&&<section><h3>Valores registrados</h3><dl className="campos">{[['Venda',dinheiro(f.venda)],['Material',dinheiro(f.material)],['Mão de obra',dinheiro(f.mao_obra)],['Target',typeof f.dados.Target==='number'?dinheiro(Math.round(f.dados.Target*100)):'—']].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>}
    <section>
      <h3>Andamento</h3>
      {f.sla_faixa&&<div className="sla-ficha"><SlaBadge demanda={f}/><small>SLA histórico · Abertura até conclusão registrada, em dias corridos.</small></div>}
      <Campos dados={{...f.dados, 'Situação na planilha': f.dados.Status}}
        nomes={['Abertura','Recebimento','Prazo','Conclusão',...(painel.mostrarValores!==false?['Próxima ação','Observações']:[]),'Situação na planilha']}/>
    </section>
    <details><summary>Etapas e prazos de atendimento</summary><Campos dados={f.dados} nomes={['Data peça','Data mão de obra','Envio p/ pagto. de material','Receb. operação pós-pagto. material','Envio p/ pagto. de mão de obra',...Object.keys(f.dados).filter(k=>k.startsWith('SLA '))]}/></details>
    {painel.mostrarValores!==false&&<details><summary>Histórico de origem · {hist.length}</summary><ul>{hist.map((h,i)=><li key={i}>{texto(h.acao)} · {texto(h.statusDepois)} {h.em?' · '+new Date(String(h.em)).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):''}</li>)}</ul></details>}
    {painel.mostrarValores!==false&&f.linha_consolidado&&<p className="nota-cliente">Origem: aba Demandas · linha {f.linha_consolidado}{f.linha_mensal?' · vinculada à aba mensal':' · cadastro direto, sem aba mensal.'}</p>}
    {painel.mostrarValores!==false&&f.linha_mensal&&<details><summary>Conferir linha da planilha mensal</summary><p>{f.linha_mensal.aba} · linha {f.linha_mensal.linha}</p>{!!f.divergencias_origem?.length&&<p>Campos atualizados no histórico do consolidado: {f.divergencias_origem.join(', ')}. A linha mensal abaixo conserva os valores anteriores.</p>}<dl className="campos">{f.linha_mensal.colunas.slice(0,28).map((c,i)=><div key={i}><dt>{c}</dt><dd>{texto(f.linha_mensal?.valores[i])}</dd></div>)}</dl></details>}
    <section><h3>Revisões da homologação</h3>{f.revisoes.length===0?<p>Ainda não há revisões desta demanda.</p>:f.revisoes.map(r=><article key={r.id} className="revisao"><strong>{r.anterior} → {r.situacao}</strong><p>{r.observacao}</p><small>{r.autor} · {new Date(r.criado_em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small></article>)}
    {painel.perfil === 'gestor' && <form onSubmit={salvar} onChange={() => setConfirmacao('')}>
      <label>Situação da revisão
        <select disabled={salvando} value={status} onChange={e => setStatus(e.target.value)}>
          {painel.situacoes.map(s => <option key={s}>{s}</option>)}
        </select>
      </label>
      <label>Observação da revisão
        <textarea disabled={salvando} required maxLength={2000} value={nota}
          onChange={e => setNota(e.target.value)} rows={3}/>
      </label>
      {erro && <p role="alert">{erro}</p>}
      <div className="acoes-revisao">
        <button disabled={salvando || saida.fechando || !nota.trim()} aria-busy={salvando} className="primary">
          {salvando&&<Spinner/>}{salvando ? 'Salvando…' : 'Salvar revisão'}
        </button>
        <span role="status">{confirmacao}</span>
      </div>
    </form>}</section>
  </dialog>;
}
