import {useEffect,useRef,useState} from 'react';
import {api,buscar} from './types';
import type {Nivel,Recurso} from './modulos';
import {Carregamento,Spinner} from './Motion';
import {Icon} from './Icon';

type Usuario={id:string;nome:string;email:string;ativo:boolean;admin:boolean;versao:number;permissoes:Record<string,Nivel>;carteira:string[]};
type Cliente={id:string;nome:string};
type Lista={usuarios:Usuario[];clientes:Cliente[];recursos:Recurso[]};
type Convite={id:string;nome:string;email:string;estado:string;expira_em:string;criado_em:string;carteira:number;eventos:{acao:string;autor:string;data:string}[]};
const estados:Record<string,string>={pendente:'Aguardando primeiro acesso',expirado:'Expirado',processando:'Em ativação',interrompido:'Ativação interrompida',aceito:'Aceito',cancelado:'Cancelado'};
const dataHora=(valor:string)=>new Date(valor).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
const rotulos:Record<Nivel,string>={EDIT:'Editar',VIEW:'Visualizar',BLOCKED:'Bloqueado'};
function clonar(u:Usuario){return {...u,permissoes:{...u.permissoes},carteira:[...u.carteira]};}
const igual=(a:Usuario,b:Usuario)=>a.nome.trim()===b.nome.trim()&&a.ativo===b.ativo&&JSON.stringify(a.permissoes)===JSON.stringify(b.permissoes)&&a.carteira.slice().sort().join()===b.carteira.slice().sort().join();

export function Administracao(){
  const [lista,setLista]=useState<Lista|null>(null),[draft,setDraft]=useState<Usuario|null>(null),[busca,setBusca]=useState(''),[buscaCliente,setBuscaCliente]=useState('');
  const [erro,setErro]=useState(''),[aviso,setAviso]=useState(''),[carregando,setCarregando]=useState(true),[salvando,setSalvando]=useState(false);
  const [convites,setConvites]=useState<Convite[]>([]),[erroConvites,setErroConvites]=useState(''),[link,setLink]=useState(''),[aba,setAba]=useState<'usuarios'|'convites'>('usuarios');
  const [carregandoConvites,setCarregandoConvites]=useState(true),[operacaoConvite,setOperacaoConvite]=useState<{id:string;acao:'reemitir'|'cancelar'}|null>(null);
  const geracaoConvites=useRef(0);
  const edicao=useRef<HTMLFormElement>(null);
  function mostrarEdicao(){
    if(!window.matchMedia('(max-width:1199px)').matches)return;
    requestAnimationFrame(()=>edicao.current?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));
  }
  const novo=draft?.id==='';
  const original=lista?.usuarios.find(u=>u.id===draft?.id);
  const alterado=!!novo||!!(original&&draft&&!igual(original,draft));
  const bloqueado=!!draft?.admin||salvando||carregando;
  async function carregar(id?:string){setCarregando(true);setErro('');try{
    const dados=await api<Lista>('/api/gpo/admin');setLista(dados);
    const item=dados.usuarios.find(u=>u.id===id)||dados.usuarios.find(u=>!u.admin)||dados.usuarios[0];setDraft(item?clonar(item):null);
  }catch(e){setLista(null);setDraft(null);setErro((e as Error).message);}finally{setCarregando(false);}}
  async function carregarConvites(){const geracao=++geracaoConvites.current;setCarregandoConvites(true);setErroConvites('');
    try{const dados=await api<Convite[]>('/api/gpo/convites');if(geracao===geracaoConvites.current)setConvites(dados);}
    catch(e){if(geracao===geracaoConvites.current)setErroConvites((e as Error).message);}
    finally{if(geracao===geracaoConvites.current)setCarregandoConvites(false);}}
  useEffect(()=>{void carregar();void carregarConvites();},[]);
  function iniciarConvite(){if(alterado&&!window.confirm('Descartar as alterações ainda não salvas?'))return;setAba('usuarios');setLink('');setErro('');setAviso('');setBuscaCliente('');setDraft({id:'',nome:'',email:'',ativo:true,admin:false,versao:0,permissoes:Object.fromEntries(lista!.recursos.map(r=>[r.chave,'BLOCKED'])),carteira:[]});mostrarEdicao();}
  async function acaoConvite(acao:'reemitir'|'cancelar',c:Convite){
    if(!window.confirm(acao==='reemitir'?'Gerar um novo link? O anterior deixará de funcionar.':'Cancelar este convite? O link deixará de funcionar.'))return;
    setSalvando(true);setOperacaoConvite({id:c.id,acao});setErro('');setAviso('');setLink('');
    try{const res=await api<{link?:string}>('/api/gpo/convites/'+acao,{id:c.id});setLink(res.link||'');setAviso(acao==='reemitir'?'Novo link gerado.':'Convite cancelado.');await carregarConvites();}catch(e){setErro((e as Error).message);}finally{setSalvando(false);setOperacaoConvite(null);}
  }
  async function copiar(){try{await navigator.clipboard.writeText(link);setAviso('Link copiado.');}catch{setAviso('Selecione o link e copie manualmente.');}}
  function selecionar(u:Usuario){if(alterado&&!window.confirm('Descartar as alterações ainda não salvas?'))return;setDraft(clonar(u));setErro('');setAviso('');setBuscaCliente('');mostrarEdicao();}
  function aplicar(recursos:Recurso[],nivel:Nivel){if(!draft)return;setDraft(d=>d&&({...d,permissoes:{...d.permissoes,...Object.fromEntries(recursos.map(r=>[r.chave,nivel==='EDIT'&&!r.editavel?'VIEW':nivel]))}}));}
  function modelo(tipo:string){if(!lista||!tipo)return;setDraft(d=>d&&({...d,permissoes:Object.fromEntries(lista.recursos.map(r=>[r.chave,
    tipo==='bloqueado'?'BLOCKED':tipo==='leitura'?'VIEW':r.chave.startsWith('facilities.')?(tipo==='gestor'&&r.editavel?'EDIT':'VIEW'):'BLOCKED']))}));}
  async function salvar(e:React.FormEvent){e.preventDefault();if(!draft||!alterado||bloqueado)return;setSalvando(true);setErro('');setAviso('');try{
    if(novo){
      const email=draft.email.trim().toLowerCase()+'@facilities.invalid';
      const res=await api<{id:string;link:string}>('/api/gpo/convites/criar',{email,nome:draft.nome.trim(),permissoes:draft.permissoes,carteira:draft.carteira});
      setLink(res.link);setAviso('Convite criado. Compartilhe o link apenas com a pessoa indicada.');setDraft(null);setAba('convites');await carregarConvites();return;
    }
    await api('/api/gpo/admin',{p_id:draft.id,p_versao:draft.versao,p_nome:draft.nome.trim(),p_ativo:draft.ativo,p_permissoes:draft.permissoes,p_carteira:draft.carteira});
    setAviso('Acessos atualizados. As alterações foram registradas na auditoria.');await carregar(draft.id);
  }catch(e){setErro((e as Error).message);}finally{setSalvando(false);}}
  const modulos=[...new Set(lista?.recursos.map(r=>r.modulo)||[])];
  const usuarios=lista?.usuarios.filter(u=>buscar(u.nome+' '+u.email).includes(buscar(busca)))||[];
  return <div className="ui-page content admin-content"><div className="top"><div><h1>Usuários e acessos</h1><p className="subcliente">Administração do sistema</p></div><div className="convite-acoes"><button className="botao-contorno" disabled={carregando||carregandoConvites||salvando} aria-busy={carregando||carregandoConvites} onClick={()=>{if(!alterado||window.confirm('Descartar as alterações ainda não salvas?')){void carregar(draft?.id);void carregarConvites();}}}>{carregando||carregandoConvites?<><Spinner/> Atualizando…</>:<><Icon name="refresh" width="16" height="16"/> Atualizar</>}</button><button className="primary" disabled={!lista||salvando||carregando} onClick={iniciarConvite}>+ Novo usuário</button></div></div>
    {erro&&<p className="mensagem-admin" role="alert">{erro}</p>}{aviso&&<p className="mensagem-admin" role="status">{aviso}</p>}
    {link&&<section className="painel admin-box convite-link"><div className="admin-head"><div><h2>Link de primeiro acesso</h2><p>Válido por 24 horas, uma única utilização, somente neste computador. Nenhum e-mail foi enviado.</p></div><button className="botao-contorno" onClick={()=>setLink('')}>Ocultar</button></div><div className="convite-acoes"><input aria-label="Link de primeiro acesso" readOnly value={link} onFocus={e=>e.target.select()}/><button className="primary" onClick={copiar}>Copiar link</button></div><p>Para testar outra conta sem sair da administração, abra o link em uma janela anônima.</p></section>}
    <div className="convite-abas" aria-label="Gestão de acessos"><button disabled={salvando} aria-pressed={aba==='usuarios'} onClick={()=>{setAba('usuarios');if(!draft&&lista){const item=lista.usuarios.find(u=>!u.admin)||lista.usuarios[0];if(item)setDraft(clonar(item));}}}>Usuários</button><button disabled={salvando} aria-pressed={aba==='convites'} onClick={()=>{if(alterado&&!window.confirm('Descartar as alterações ainda não salvas?'))return;if(novo)setDraft(null);else if(original)setDraft(clonar(original));setAba('convites');void carregarConvites();}}>Convites <span>{convites.filter(c=>['pendente','expirado','interrompido','processando'].includes(c.estado)).length}</span></button></div>
    {aba==='convites'?<section className="painel admin-box"><div className="admin-head"><div><h2>Convites de acesso</h2><p>Homologação · contas fictícias @facilities.invalid, sem envio de e-mail.</p></div></div>
      {erroConvites?<p role="alert">{erroConvites}</p>:carregandoConvites&&!convites.length?<Carregamento texto="Carregando convites…" linhas={3}/>:!convites.length?<p className="vazio">Nenhum convite criado.</p>:convites.map(c=><article className="convite-linha" key={c.id}><div><strong>{c.nome}</strong><small>{c.email} · {c.carteira} clientes</small><small>Validade: {dataHora(c.expira_em)}</small><details><summary>Histórico</summary>{c.eventos?.map((ev,i)=><p key={i}>{ev.acao} · {ev.autor} · {dataHora(ev.data)}</p>)}</details></div><div className="convite-acoes"><span className={'tag '+(c.estado==='aceito'?'ok':c.estado==='cancelado'||c.estado==='expirado'?'cancel':'neutro')}>{estados[c.estado]||c.estado}</span>{['pendente','expirado','interrompido'].includes(c.estado)&&<><button className="botao-contorno" disabled={salvando||carregandoConvites} aria-busy={operacaoConvite?.id===c.id&&operacaoConvite.acao==='reemitir'} onClick={()=>acaoConvite('reemitir',c)}>{operacaoConvite?.id===c.id&&operacaoConvite.acao==='reemitir'?<><Spinner/> Reemitindo…</>:'Reemitir'}</button><button className="botao-contorno" disabled={salvando||carregandoConvites} aria-busy={operacaoConvite?.id===c.id&&operacaoConvite.acao==='cancelar'} onClick={()=>acaoConvite('cancelar',c)}>{operacaoConvite?.id===c.id&&operacaoConvite.acao==='cancelar'?<><Spinner/> Cancelando…</>:'Cancelar'}</button></>}</div></article>)}
    </section>:
    carregando&&!lista?<Carregamento texto="Carregando acessos…"/>:!lista?<button className="primary" onClick={()=>carregar()}>Tentar novamente</button>:<div className="admin-grid gpo-dados-aparecer">
      <section className="painel usuarios-lista"><div className="admin-box"><h2>Usuários <span>{lista.usuarios.length}</span></h2><label>Buscar usuário<input type="search" placeholder="Nome ou e-mail" value={busca} onChange={e=>setBusca(e.target.value)}/></label></div>
        {usuarios.map(u=><button key={u.id} className="usuario-linha" aria-current={u.id===draft?.id?'true':undefined} disabled={salvando||carregando} onClick={()=>selecionar(u)}><span className="avatar-letra" aria-hidden="true">{u.nome.charAt(0).toUpperCase()}</span><span><strong>{u.nome}</strong><small>{u.email}</small><span className={'tag '+(u.admin?'neutro':u.ativo?'ok':'cancel')}>{u.admin?'Administrador':u.ativo?'Ativo':'Desativado'}</span></span></button>)}
        {!usuarios.length&&<p className="vazio">Nenhum usuário encontrado.</p>}
      </section>
      {draft?<form ref={edicao} className="admin-edicao" aria-busy={salvando||carregando} onSubmit={salvar}>
        <section className="painel admin-box"><div className="admin-identidade"><div><h2>{novo?'Cadastrar usuário':draft.nome}</h2><p>{novo?'O usuário definirá a própria senha pelo link de convite.':draft.email}</p></div>{!novo&&<span className={'tag '+(draft.ativo?'ok':'cancel')}>{draft.ativo?'Ativo':'Desativado'}</span>}</div>
          {draft.admin?<p className="nota-cliente">{draft.ativo?'Acesso global automático a todos os módulos e clientes, inclusive novos cadastros.':'Conta administrativa desativada.'} A função de administrador e as credenciais são protegidas e não podem ser alteradas neste painel.</p>:<div className="admin-identidade-campos"><label>Nome de exibição<input required maxLength={120} value={draft.nome} disabled={bloqueado} onChange={e=>setDraft({...draft,nome:e.target.value})}/></label>{novo?<label>Identificador de e-mail de teste<input required autoComplete="off" pattern="[a-zA-Z0-9][a-zA-Z0-9._+\-]{0,63}" maxLength={64} value={draft.email} placeholder="nome.sobrenome" disabled={bloqueado} onChange={e=>setDraft({...draft,email:e.target.value})}/><small>@facilities.invalid</small></label>:<label className="check-label"><input type="checkbox" checked={draft.ativo} disabled={bloqueado} onChange={e=>setDraft({...draft,ativo:e.target.checked})}/>Acesso ativo</label>}</div>}
        </section>
        {!draft.admin&&<><section className="painel admin-box"><div className="admin-head"><div><h2>Permissões por módulo</h2><p>Escolha o nível de cada funcionalidade. A opção do módulo aplica o nível às suas funcionalidades.</p></div>
          <label>Aplicar configuração<select value="" disabled={bloqueado} onChange={e=>modelo(e.target.value)}><option value="">Selecionar modelo</option><option value="gestor">Gestor de Facilities</option><option value="consulta">Consulta de Facilities</option><option value="leitura">Leitura de todos os módulos</option><option value="bloqueado">Sem acessos</option></select></label></div>
          {modulos.map(modulo=>{const recursos=lista.recursos.filter(r=>r.modulo===modulo);const niveis=recursos.map(r=>draft.permissoes[r.chave]||'BLOCKED');const nivel=niveis.every(n=>n===niveis[0])?niveis[0]:'';
            return <fieldset className="admin-modulo" key={modulo} disabled={bloqueado}><div className="admin-modulo-titulo"><strong>{modulo}</strong><select aria-label={'Permissão de '+modulo} value={nivel} onChange={e=>{if(e.target.value)aplicar(recursos,e.target.value as Nivel);}}><option value="" disabled>Personalizado</option><option value="BLOCKED">Bloqueado</option><option value="VIEW">Visualizar</option>{recursos.some(r=>r.editavel)&&<option value="EDIT">Editar onde permitido</option>}</select></div>
              {recursos.map(r=><label className="permissao-linha" key={r.chave}><span>{r.nome}</span><select aria-label={'Permissão de '+r.nome} className={'nivel '+(draft.permissoes[r.chave]||'BLOCKED').toLowerCase()} value={draft.permissoes[r.chave]||'BLOCKED'} onChange={e=>aplicar([r],e.target.value as Nivel)}><option value="BLOCKED">Bloqueado</option><option value="VIEW">Visualizar</option>{r.editavel&&<option value="EDIT">Editar</option>}</select></label>)}
            </fieldset>;})}
        </section><section className="painel admin-box"><div className="admin-head"><div><h2>Carteira de clientes</h2><p>{draft.carteira.length} clientes selecionados. Nenhum selecionado significa nenhuma carteira.</p></div><label>Buscar cliente<input type="search" value={buscaCliente} placeholder="Nome do cliente" onChange={e=>setBuscaCliente(e.target.value)}/></label></div>
          <div className="carteira-checks">{lista.clientes.filter(c=>buscar(c.nome).includes(buscar(buscaCliente))).map(c=><label className="check-label" key={c.id}><input type="checkbox" disabled={bloqueado} checked={draft.carteira.includes(c.id)} onChange={e=>setDraft({...draft,carteira:e.target.checked?[...draft.carteira,c.id]:draft.carteira.filter(id=>id!==c.id)})}/>{c.nome}</label>)}</div>
        </section><div className="admin-salvar"><span role="status">{salvando?'Salvando alterações…':novo?'Nenhuma permissão é liberada antes do primeiro acesso':alterado?'Alterações não salvas':'Nenhuma alteração pendente'}</span><button className="botao-contorno" type="button" disabled={!alterado||bloqueado} onClick={()=>novo?void carregar():original&&setDraft(clonar(original))}>Descartar</button><button className="primary" aria-busy={salvando} disabled={!alterado||bloqueado||carregando}>{salvando&&<Spinner/>}{salvando?'Salvando…':novo?'Gerar convite':'Salvar acessos'}</button></div></>}
      </form>:<section className="painel vazio">Nenhuma conta cadastrada.</section>}
    </div>}
  </div>;
}

type Estado={nome?:string;ativo?:boolean;permissoes?:Record<string,Nivel>;carteira?:string[]};
type Evento={id:number;usuario:string;autor:string;registrado_em:string;anterior:Estado;posterior:Estado};
export function AuditoriaAcessos(){
  const [lista,setLista]=useState<Evento[]|null>(null),[erro,setErro]=useState('');
  async function carregar(){setErro('');setLista(null);try{setLista(await api<Evento[]>('/api/gpo/auditoria'));}catch(e){setErro((e as Error).message);}}
  useEffect(()=>{void carregar();},[]);
  return <div className="ui-page content admin-content"><div className="top"><div><h1>Auditoria de acessos</h1><p className="subcliente">Últimas 100 alterações de usuários e permissões</p></div><button className="botao-contorno" aria-busy={!lista&&!erro} disabled={!lista&&!erro} onClick={carregar}>{!lista&&!erro?<><Spinner/> Atualizando…</>:<><Icon name="refresh" width="16" height="16"/> Atualizar</>}</button></div>
    <section className="painel">{erro?<p role="alert" className="vazio">{erro}</p>:!lista?<div className="gpo-carregamento-painel"><Carregamento texto="Carregando auditoria…"/></div>:!lista.length?<p className="vazio">Nenhuma alteração de acesso registrada.</p>:lista.map(a=>{
      const chaves=[...new Set([...Object.keys(a.anterior.permissoes||{}),...Object.keys(a.posterior.permissoes||{})])];
      return <article className="audit-linha" key={a.id}><div><strong>{a.usuario}</strong><small>Alterado por {a.autor} · {new Date(a.registrado_em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small></div><details><summary>Ver alterações</summary>
        {a.anterior.nome!==a.posterior.nome&&<p>Nome: {a.anterior.nome||'—'} → {a.posterior.nome}</p>}
        {a.anterior.ativo!==a.posterior.ativo&&<p>Acesso: {a.anterior.ativo?'Ativo':'Inativo'} → {a.posterior.ativo?'Ativo':'Inativo'}</p>}
        {chaves.filter(k=>a.anterior.permissoes?.[k]!==a.posterior.permissoes?.[k]).map(k=><p key={k}>{k}: {rotulos[a.anterior.permissoes?.[k]||'BLOCKED']} → {rotulos[a.posterior.permissoes?.[k]||'BLOCKED']}</p>)}
        {JSON.stringify(a.anterior.carteira)!==JSON.stringify(a.posterior.carteira)&&<p>Carteira alterada: {a.anterior.carteira?.length||0} → {a.posterior.carteira?.length||0} clientes</p>}
      </details></article>;
    })}</section></div>;
}
