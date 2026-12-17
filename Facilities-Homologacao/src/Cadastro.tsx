import {useEffect, useRef, useState} from 'react';
import {api, buscar, texto} from './types';
import type {Demanda} from './types';
import {Carregamento,Recolhivel,Spinner,useFechamentoAnimado} from './Motion';
import {Icon} from './Icon';
import './cadastro.css';

type Fonte = {aba:string; rede:string; nome:string; linhas:number[]};
type Acao = 'vincular' | 'separar' | 'reabrir';
type Unidade = {
  id:string; unidadeId:string; nome:string; sistema:string; codigo:string;
  fontes:Fonte[]; opcoes:string[]; versao:number; autor:string|null; data:string|null;
  estado:'pendente' | 'referencia' | 'vincular' | 'separar';
};
type Cliente = {chave:string; nome:string; interno:boolean; unidades:Unidade[]};
type Grupo = {cliente:Cliente; principal:Unidade; outras:Unidade[]};
type Props = {demandas:Demanda[]; abrir:(demanda:Demanda)=>void};
type Registro = {
  origem:string; unidadeId:string; sistema:string; tipo:string; titulo:string; status:string;
  aba:string; linha:number; data:string; final:string; idDemanda?:string; referencia?:string;
  documentoId?:string; versao?:number;
};
type ClienteDetalhe = {cliente:Cliente; registros:Registro[]};

function agrupar(cliente:Cliente) {
  const grupos = new Map<string,Grupo>();
  for (const principal of cliente.unidades) {
    if (principal.id === principal.unidadeId) grupos.set(principal.id, {cliente, principal, outras:[]});
  }
  for (const unidade of cliente.unidades) {
    if (unidade.estado === 'vincular') grupos.get(unidade.unidadeId)?.outras.push(unidade);
  }
  return [...grupos.values()];
}

function pesquisar(valor:string) {
  return buscar(valor).replace(/[.\/\s-]/g,'');
}

function Origens({item}:{item:Unidade}) {
  return <details className="fontes">
    <summary>Ver origem</summary>
    {item.fontes.map((fonte,i) => <p key={i}>
      {fonte.rede} · {fonte.nome}<br/>{fonte.aba}
      {fonte.linhas.length > 0 && ' · ' + (fonte.linhas.length === 1 ? 'Linha ' : 'Linhas ') + fonte.linhas.join(', ')}
    </p>)}
  </details>;
}

function Identificacao({item}:{item:Unidade}) {
  return <>
    <span className="sistema">{item.sistema}</span>
    <strong>{item.nome}</strong>
    {item.codigo && <span>{item.codigo}</span>}
  </>;
}

function Conferencia({grupo, demandas, abrir, fechar, recarregar, editavel}:Props & {
  grupo:Grupo; fechar:()=>void; recarregar:(aviso:string)=>Promise<void>; editavel:boolean
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const saida=useFechamentoAnimado();
  const [destino, setDestino] = useState('');
  const [processando,setProcessando]=useState<{acao:Acao;id:string}|null>(null);
  const ocupado=!!processando;
  const [erro, setErro] = useState('');
  const {cliente, principal, outras} = grupo;
  const opcoes = cliente.unidades.filter(u => principal.opcoes.includes(u.id));
  const registros = [principal,...outras];
  const demanda = demandas.find(d => registros.some(u => u.sistema === 'Facilities' &&
    u.fontes.some(f => buscar(f.rede) === buscar(d.cliente) && buscar(f.nome) === buscar(d.unidade))));
  useEffect(() => {
    const el = dialogo.current!;
    const overflow=document.body.style.overflow;el.showModal();document.body.style.overflow='hidden';
    return () => {el.close();document.body.style.overflow=overflow;};
  }, []);

  async function decidir(item:Unidade, acao:Acao) {
    if(!editavel||ocupado||saida.fechando)return;
    setProcessando({acao,id:item.id});
    setErro('');
    try {
      await api('/api/cadastro', {
        origem:item.id, destino:acao === 'vincular' ? destino : null, acao, versao:item.versao
      });
      saida.fechar(()=>{void recarregar(acao === 'reabrir' ? 'Unidade devolvida para conferência.' :
        acao === 'separar' ? 'Registros mantidos separados.' : 'Unidades vinculadas.');});
    } catch (e) {
      setErro((e as Error).message);
      setProcessando(null);
    }
  }

  return <dialog className="ui-modal ficha conferir" ref={dialogo} aria-labelledby="nome-cliente" aria-busy={ocupado} data-fechando={saida.fechando}
    onAnimationEnd={e=>{if(e.target===e.currentTarget&&e.animationName==='gpo-modal-out')saida.finalizar();}}
    onCancel={e => {e.preventDefault(); if (!ocupado) saida.fechar(fechar);}}>
    <div className="ficha-top">
      <strong id="nome-cliente">{cliente.nome}</strong>
      <button disabled={ocupado||saida.fechando} onClick={()=>saida.fechar(fechar)}>Fechar</button>
    </div>
    {principal.estado === 'pendente' && <h2>É a mesma unidade?</h2>}
    <div className={principal.estado === 'pendente' ? 'comparacao' : ''}>
      <div>{registros.map(item => <article key={item.id} className="registro">
        <Identificacao item={item}/>
        <Origens item={item}/>
        {(item.estado === 'vincular' || item.estado === 'separar') && <>
          <small>{item.estado === 'vincular' ? 'Vínculo confirmado' : 'Mantida separada'} por {item.autor}
            {item.data && ' em ' + new Date(item.data).toLocaleDateString('pt-BR')}</small>
          {editavel&&<button className="link-btn" disabled={ocupado||saida.fechando} aria-busy={processando?.id===item.id} onClick={() => decidir(item,'reabrir')}>
            {processando?.id===item.id?<><Spinner/> Processando…</>:item.estado === 'vincular' ? 'Desfazer vínculo' : 'Reabrir conferência'}
          </button>}
        </>}
      </article>)}</div>
      {principal.estado === 'pendente' && <fieldset disabled={ocupado||saida.fechando||!editavel}>
        <legend>Selecione a unidade correspondente</legend>
        {opcoes.map(u => <div className="opcao" key={u.id}>
          <label>
            <input type="radio" name="destino" checked={destino === u.id} onChange={() => setDestino(u.id)}/>
            <span><Identificacao item={u}/></span>
          </label>
          <Origens item={u}/>
        </div>)}
      </fieldset>}
    </div>
    {erro && <p role="alert">{erro}</p>}
    {editavel&&principal.estado === 'pendente' && <div className="acoes-cadastro">
      <button className="primary" disabled={ocupado || saida.fechando || !destino} aria-busy={processando?.acao==='vincular'} onClick={() => decidir(principal,'vincular')}>{processando?.acao==='vincular'?<><Spinner/> Vinculando…</>:'Vincular unidades'}</button>
      <button className="botao-contorno" disabled={ocupado||saida.fechando} aria-busy={processando?.acao==='separar'} onClick={() => decidir(principal,'separar')}>{processando?.acao==='separar'?<><Spinner/> Processando…</>:'Manter separadas'}</button>
    </div>}
    {demanda && <button className="link-btn ir-demanda" disabled={ocupado||saida.fechando} onClick={() => saida.fechar(()=>abrir(demanda))}>Ver demandas da unidade →</button>}
  </dialog>;
}

const secoes = ['Unidades','Facilities','Regulatório','Higienização'] as const;
export type Secao = typeof secoes[number];
type Modo = 'unidades'|'visao'|'regulatorio'|'higienizacao';
const porPagina = 25;

function VisaoCliente({chave, revisao, aviso, voltar, conferir, demandas, abrir, areas, modo, podeConferir}:Props & {
  chave:string; revisao:number; aviso:string; voltar:()=>void; conferir:(grupo:Grupo)=>void; areas:Secao[]; modo:Modo; podeConferir:boolean;
}) {
  const [ficha,setFicha] = useState<ClienteDetalhe|null>(null);
  const [erro,setErro] = useState('');
  const [tentativa,setTentativa] = useState(0);
  const [secao,setSecao] = useState<Secao>(areas[0]||'Unidades');
  const [unidade,setUnidade] = useState('');
  const [busca,setBusca] = useState('');
  const [pagina,setPagina] = useState(1);
  useEffect(() => {
    let ativa = true;
    setErro(''); setFicha(null);
    api<ClienteDetalhe>('/api/cadastro/cliente?chave='+encodeURIComponent(chave))
      .then(d => {if (ativa) {
        setUnidade(anterior=>d.cliente.unidades.find(u=>u.id===anterior)?.unidadeId||'');
        setFicha(d);
      }})
      .catch(e => {if (ativa) setErro(e.message);});
    return () => {ativa = false;};
  }, [chave,tentativa,revisao]);
  const retornar = <button className="link-btn voltar-cliente" onClick={voltar}>‹ Voltar aos clientes</button>;
  if (!ficha) return <div className="ui-page content cadastro">{retornar}
    {erro ? <section className="painel erro-cliente"><p role="alert">{erro}</p><button className="primary" onClick={() => setTentativa(n=>n+1)}>Tentar novamente</button></section>
      : <Carregamento texto="Carregando ficha do cliente…" indicadores={areas.length}/>}
  </div>;

  const {cliente,registros} = ficha;
  const grupos = agrupar(cliente).filter(g=>modo!=='regulatorio'&&modo!=='higienizacao'||[g.principal,...g.outras].some(u=>u.sistema===areas[0])).sort((a,b)=>a.principal.nome.localeCompare(b.principal.nome,'pt-BR'));
  const origens = new Map(cliente.unidades.map(u=>[u.id,u]));
  const mapa = new Map(grupos.map(g=>[g.principal.id,g]));
  const aoVivo = new Map(demandas.map(d=>[d.id,d]));
  const porUnidade = grupos.filter(g=>!unidade || g.principal.id===unidade);
  const registrosUnidade = registros.filter(r=>!unidade || r.unidadeId===unidade);
  const correspondencias = grupos.filter(g=>g.principal.estado==='pendente').length;
  const buscaCombina = (campos:unknown[]) => buscar(busca).split(/\s+/).every(t=>
    pesquisar(campos.join(' ')).includes(pesquisar(t)));
  const unidadesVisiveis = porUnidade.filter(g=>buscaCombina([g.principal,...g.outras].flatMap(u=>[u.nome,u.codigo,u.sistema])));
  const registrosVisiveis = registrosUnidade.filter(r=>r.sistema===secao && buscaCombina([
    r.titulo,r.tipo,r.referencia,aoVivo.get(r.idDemanda||'')?.situacao||r.status, r.data,r.final,
    texto(r.data),texto(r.final),origens.get(r.origem)?.nome,origens.get(r.origem)?.codigo,mapa.get(r.unidadeId)?.principal.nome
  ])).sort((a,b)=>secao==='Regulatório'
    ? (a.final||'9999').localeCompare(b.final||'9999') || a.titulo.localeCompare(b.titulo,'pt-BR')
    : b.data.localeCompare(a.data) || a.linha-b.linha);
  const total = secao==='Unidades' ? unidadesVisiveis.length : registrosVisiveis.length;
  const paginas = Math.max(1,Math.ceil(total/porPagina));
  const atual = Math.min(pagina,paginas);
  const inicio = (atual-1)*porPagina;
  const descricoes = {Unidades:'Cadastros de unidade',Facilities:'Demandas',Regulatório:'Documentos',Higienização:'Faltas e substituições'};
  return <div className="ui-page content cadastro visao-cliente">
    {retornar}
    <div className="top cliente-top"><div><h1>{cliente.nome}</h1><p className="subcliente">{modo==='regulatorio'?'Documentos regulatórios':modo==='higienizacao'?'Ocorrências de higienização':'Visão 360°'} · Homologação</p></div>
      {correspondencias>0 && <span className="tag pend">{correspondencias} vínculos a conferir</span>}
    </div>
    <p className="nota-cliente">Dados das planilhas de origem. Vínculos não confirmados permanecem separados.</p>
    {aviso && <p className="aviso-ficha" role="status">{aviso}</p>}
    <div className="cliente-filtro-unidade"><label>Unidade
      <select value={unidade} onChange={e=>{setUnidade(e.target.value);setPagina(1);setBusca('');}}>
        <option value="">Todas as unidades</option>
        {grupos.map(({principal})=><option key={principal.id} value={principal.id}>{principal.nome}{principal.codigo?' · '+principal.codigo:''} ({principal.sistema})</option>)}
      </select></label>
    </div>
    <nav className="metricas-cliente" aria-label="Áreas da ficha">
      {areas.map(s=><button key={s} className="metric" aria-pressed={s===secao} onClick={()=>{setSecao(s);setBusca('');setPagina(1);}}>
        <span>{s}</span><strong>{s==='Unidades'?porUnidade.length:registrosUnidade.filter(r=>r.sistema===s).length}</strong><small>{descricoes[s]}</small>
      </button>)}
    </nav>
    <section className="painel area-cliente">
        <div className="area-top"><div><h2>{secao}</h2><p>{secao==='Unidades'?'Cadastro e origens':secao==='Facilities'?'Histórico de demandas por competência':secao==='Regulatório'?'Situações e vencimentos informados na origem':'Registros não excluídos das abas Faltas e Substituições'}</p></div>
        <label>Buscar {secao==='Unidades'?'unidade':'registro'}<input type="search" placeholder={secao==='Unidades'?'Nome ou código':'Unidade, status ou descrição'} value={busca} onChange={e=>{setBusca(e.target.value);setPagina(1);}}/></label>
      </div>
      <p className="contagem-cliente" role="status">{total===0?'Nenhum registro encontrado.':`${inicio+1}–${Math.min(inicio+porPagina,total)} de ${total} ${secao==='Unidades'?'unidades':'registros'}`}</p>
      {secao==='Unidades' ? unidadesVisiveis.slice(inicio,inicio+porPagina).map(g=>{
        const {principal,outras}=g;
        return <div className="unidade-cliente" key={principal.id}>
          <div><strong>{principal.nome}</strong>{principal.codigo && <small>{principal.codigo}</small>}
            <div className="origens-cliente">{[...new Set([principal,...outras].map(u=>u.sistema))].map(s=><span key={s}>{s}</span>)}</div></div>
          <div className="unidade-acoes"><button className="link-btn" onClick={()=>{setUnidade(principal.id);setBusca('');setPagina(1);}}>Filtrar unidade</button>
            {podeConferir&&<button onClick={()=>conferir(g)} className="botao-contorno">{principal.estado==='pendente'?'Conferir vínculo':'Ver origem'}</button>}</div>
        </div>;
      }) : registrosVisiveis.slice(inicio,inicio+porPagina).map(r=>{
        const origem = origens.get(r.origem), grupo = mapa.get(r.unidadeId);
        const demanda = aoVivo.get(r.idDemanda||'');
        const status = demanda?.situacao || r.status || 'Não informado';
        const tom = ['Concluído','Vigente','Realizada'].includes(status)?'ok':status==='Cancelado'?'cancel':'neutro';
        return <article key={r.documentoId||`${r.origem}:${r.aba}:${r.linha}`} className="registro-cliente">
          <div className="registro-identidade"><strong>{r.titulo||r.tipo}</strong><small>{grupo?.principal.nome||origem?.nome}{grupo?.principal.codigo?' · '+grupo.principal.codigo:''}</small>
            {origem?.estado==='pendente' && <small>Vínculo a conferir</small>}
            {r.referencia && <small>{r.referencia}</small>}
            <small>{r.aba==='Portal'?'Cadastrado no portal':r.aba+' · Linha '+r.linha}{origem?.id!==r.unidadeId?' · '+origem?.nome:''}</small>
          </div>
          <div className="registro-datas"><small>{secao==='Regulatório'?'Emissão':r.tipo==='Substituição'?'Abertura / ocorrência':r.tipo==='Falta'?'Ocorrência':'Abertura'}</small><span>{texto(r.data)}</span>
            {r.tipo!=='Falta' && <><small>{secao==='Regulatório'?'Vencimento':r.tipo==='Substituição'?'Realização':'Conclusão'}</small><span>{texto(r.final)}</span></>}</div>
          <div className="registro-status"><span className={'tag '+tom}>{status}</span>
            {demanda ? <button className="link-btn" onClick={()=>abrir(demanda)}>Ver unidade em Facilities →</button> : secao==='Facilities' && <small>Histórico de origem</small>}
          </div>
        </article>;
      })}
      {!total && <p className="vazio">{busca?'Tente outra busca.':secao==='Unidades'?'Não há unidades nesta seleção.':'Não há registros desse módulo para a seleção nas fontes importadas.'}</p>}
      {paginas>1 && <div className="paginacao-cliente"><button className="botao-contorno" disabled={atual===1} onClick={()=>setPagina(atual-1)}>Anterior</button><span>{atual} de {paginas}</span><button className="botao-contorno" disabled={atual===paginas} onClick={()=>setPagina(atual+1)}>Próxima</button></div>}
    </section>
  </div>;
}

export function Cadastro({demandas, abrir, modo, areas, verFicha, podeConferir, editavel}:Props & {modo:Modo;areas:Secao[];verFicha:boolean;podeConferir:boolean;editavel:boolean}) {
  const [clientes,setClientes] = useState<Cliente[]>([]);
  const [carregando,setCarregando] = useState(true);
  const [erro,setErro] = useState('');
  const [aviso,setAviso] = useState('');
  const [busca,setBusca] = useState('');
  const [filtro,setFiltro] = useState('todos');
  const [grupo,setGrupo] = useState<Grupo|null>(null);
  const [expandido,setExpandido] = useState('');
  const [clienteAberto,setClienteAberto] = useState('');
  const [versaoFicha,setVersaoFicha] = useState(0);

  async function carregar(mensagem = '') {
    setGrupo(null);
    setErro('');
    setAviso(mensagem);
    setCarregando(true);
    try {
      const redes = await api<Cliente[]>('/api/cadastro');
      setClientes(redes.sort((a,b) => a.nome.localeCompare(b.nome,'pt-BR')));
    } catch (e) {
      setClientes([]);
      setErro((e as Error).message);
    } finally {
      setVersaoFicha(n=>n+1);
      setCarregando(false);
    }
  }
  useEffect(() => {void carregar();}, []);

  const termos = buscar(busca).split(/\s+/).map(pesquisar).filter(Boolean);
  const redes = clientes.map(cliente => ({cliente, grupos:agrupar(cliente)}));
  const pendentes = redes.flatMap(r => r.grupos).filter(g => g.principal.estado === 'pendente').length;
  const resultados = redes.map(({cliente,grupos}) => {
    const itens = grupos.filter(({principal,outras}) => {
      if (filtro === 'pendentes' && principal.estado !== 'pendente') return false;
      if (filtro === 'conferidos' && !outras.length && principal.estado !== 'separar') return false;
      if (!termos.length) return true;
      const texto = pesquisar([cliente.nome,...[principal,...outras].flatMap(u =>
        [u.nome,u.codigo,u.sistema,...u.fontes.map(f => f.rede)])].join(' '));
      return termos.every(t => texto.includes(t));
    });
    return {cliente,itens};
  }).filter(r => r.itens.length || (filtro === 'todos' && !r.cliente.unidades.length &&
    termos.every(t => pesquisar(r.cliente.nome).includes(t))));
  if (clienteAberto) return <>
    <VisaoCliente key={clienteAberto} chave={clienteAberto} revisao={versaoFicha} aviso={aviso} demandas={demandas} abrir={abrir}
      voltar={()=>{setClienteAberto('');window.scrollTo(0,0);}} conferir={setGrupo} areas={areas} modo={modo} podeConferir={podeConferir}/>
    {grupo && <Conferencia grupo={grupo} demandas={demandas} abrir={abrir} fechar={()=>setGrupo(null)} recarregar={carregar} editavel={editavel}/>}
  </>;
  return <div className="ui-page content cadastro">
    <div className="top"><div><h1>{modo==='unidades'?'Clientes e unidades':modo==='visao'?'Visão 360°':modo==='regulatorio'?'Documentos':'Ocorrências'}</h1>{modo!=='unidades'&&<p className="subcliente">Selecione um cliente da sua carteira</p>}</div>
      <button className="botao-contorno" disabled={carregando} aria-busy={carregando} onClick={() => carregar()}>{carregando?<><Spinner/> Atualizando…</>:<><Icon name="refresh" width="16" height="16"/> Atualizar</>}</button>
    </div>
    <section className="painel">
      <div className="busca-cadastro">
        <label>Buscar no cadastro
          <input type="search" value={busca} placeholder="Cliente, unidade, CNPJ ou código" onChange={e => setBusca(e.target.value)}/>
        </label>
        {modo==='unidades'&&<div className="segmentos">
          {Object.entries({todos:'Todos',pendentes:'A conferir (' + pendentes + ')',conferidos:'Conferidos'}).map(([id,nome]) =>
            <button key={id} aria-pressed={filtro === id} onClick={() => {setFiltro(id);setExpandido('');setAviso('');}}>{nome}</button>)}
        </div>}
      </div>
      {aviso && <p role="status" className="aviso">{aviso}</p>}
      {erro ? <p role="alert">{erro}</p> : carregando && !clientes.length ? <div className="gpo-carregamento-painel"><Carregamento texto="Carregando cadastro…"/></div> :
        !resultados.length && <p className="vazio">{busca ? 'Nenhum resultado para esta busca.' : filtro === 'pendentes' ?
          'Todas as sugestões foram conferidas.' : 'Nenhum cadastro nesta seleção.'}</p>}
      {resultados.map(({cliente,itens}) => {
        const quantidade = itens.filter(i => i.principal.estado === 'pendente').length;
        const aberto = modo==='unidades'&&(expandido === cliente.chave || (resultados.length === 1 && expandido !== 'fechado'));
        return <div className="rede" key={cliente.chave}>
          {modo!=='unidades'?<button className="rede-top" onClick={()=>{setClienteAberto(cliente.chave);setAviso('');window.scrollTo(0,0);}}><span><strong>{cliente.nome}</strong></span><span className="link-btn">Abrir ›</span></button>:<>
          <div className="rede-cabecalho"><button className="rede-top" aria-expanded={aberto} aria-controls={'rede-'+encodeURIComponent(cliente.chave)} onClick={() => setExpandido(aberto ? 'fechado' : cliente.chave)}>
            <span><strong>{cliente.nome}</strong>
              <small>{itens.length} {cliente.interno ? 'locais de patrimônio' : itens.length === 1 ? 'unidade' : 'unidades'}</small>
            </span>
            {!!quantidade && <span className="tag pend">{quantidade} a conferir</span>}
            <Icon name="chevron" className="gpo-chevron shrink-0 text-slate-400" data-aberto={aberto}/>
          </button>{verFicha&&<button className="link-btn abrir-cliente" aria-label={'Abrir ficha de '+cliente.nome} disabled={carregando}
            onClick={()=>{setClienteAberto(cliente.chave);setAviso('');window.scrollTo(0,0);}}>Ver ficha ›</button>}</div>
          <Recolhivel id={'rede-'+encodeURIComponent(cliente.chave)} aberto={aberto}>{()=> <>
            {!itens.length && <p className="vazio">Cliente cadastrado na Higienização, sem unidade nas ocorrências.</p>}
            {itens.map(item => <button className="linha-unidade" key={item.principal.id} disabled={carregando}
              onClick={() => {setGrupo(item);setAviso('');}}>
              <span><strong>{item.principal.nome}</strong> <small>{item.principal.codigo}</small></span>
              <small>{[...new Set([item.principal,...item.outras].map(u => u.sistema))].join(' · ')}</small>
              <span className="link-btn">{item.principal.estado === 'pendente' ? 'Conferir' : 'Ver detalhes'} ›</span>
            </button>)}
          </>}</Recolhivel></>}
        </div>;
      })}
    </section>
    {grupo && <Conferencia grupo={grupo} demandas={demandas} abrir={abrir} fechar={() => setGrupo(null)} recarregar={carregar} editavel={editavel}/>}
  </div>;
}
