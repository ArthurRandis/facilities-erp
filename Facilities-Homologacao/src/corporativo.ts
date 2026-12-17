import {createClient} from '@supabase/supabase-js';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Painel} from './types';

let cliente:SupabaseClient | undefined;
export function prepararLogin(url:string,chave:string) {
  cliente=createClient(url,chave,{auth:{storageKey:'gpo-facilities-hml',detectSessionInUrl:false}});
  let identidade:string|null=null;
  cliente.auth.onAuthStateChange((event,sessao)=>{
    const proxima=sessao?.user.id ?? null;
    if(identidade && identidade!==proxima){
      window.dispatchEvent(new Event('facilities-saiu'));
      // A nova sessão precisa descartar também fichas e consultas ainda em trânsito.
      setTimeout(()=>window.location.reload(),0);
    }
    if(event==='INITIAL_SESSION' || event==='SIGNED_IN' || event==='SIGNED_OUT')identidade=proxima;
  });
}
export async function entrar(email:string,senha:string) {
  const {error}=await cliente!.auth.signInWithPassword({email:email.trim(),password:senha});
  if(error)throw Error(error.code==='invalid_credentials'?'E-mail ou senha inválidos.':'Não foi possível entrar no Supabase. Confira a conexão com a homologação.');
}
export async function temSessao() {return !!(await cliente!.auth.getSession()).data.session;}
export async function requisicaoCorporativa<T>(url:string,body?:unknown):Promise<T> {
  if(!cliente)throw Error('Conexão corporativa indisponível.');
  if(url.startsWith('/api/gpo/convites/') && body!==undefined){
    const {data}=await cliente.auth.getSession();
    const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(data.session?.access_token||'')},body:JSON.stringify(body)});
    const resultado=await r.json();
    if(!r.ok)throw Error(resultado.erro||'Não foi possível concluir a operação.');
    return resultado as T;
  }
  if(url==='/api/gpo/convites'){
    const {data,error}=await cliente.rpc('gpo_admin_convites');
    if(error)throw Error(error.code==='PGRST202'?'Abra novamente Abrir-Corporativo.cmd para preparar os convites.':error.message);
    return data as T;
  }
  const modulares:Record<string,string>={'/api/gpo/sessao':'gpo_sessao','/api/gpo/admin':'gpo_admin_lista','/api/gpo/auditoria':'gpo_admin_auditoria','/api/facilities/dashboard':'facilities_resumo','/api/facilities/relatorios':'facilities_resumo'};
  if (modulares[url]) {
    const funcao=url==='/api/gpo/admin' && body!==undefined?'gpo_admin_salvar':modulares[url];
    const args=funcao==='facilities_resumo'?{p_area:url.split('/').pop()}:funcao==='gpo_admin_salvar'?body as Record<string,unknown>:{};
    const {data,error}=await cliente.rpc(funcao,args);
    if(error)throw Error(error.code==='PGRST202'?'Abra novamente Abrir-Corporativo.cmd para preparar a arquitetura modular.':error.message);
    return data as T;
  }
  if (url==='/api/regulatorio/salvar' && body !== undefined) {
    const {data,error}=await cliente.rpc('gpo_regulatorio_salvar',body as Record<string,unknown>);
    if(error)throw Error(error.code==='PGRST202'?'Reabra Abrir-Corporativo.cmd para preparar o Regulatório.':error.message);
    return data as T;
  }
  if (url.startsWith('/api/regulatorio/historico/') && body === undefined) {
    const {data,error}=await cliente.rpc('gpo_regulatorio_historico',{p_id:url.split('/').pop()});
    if(error)throw Error(error.code==='PGRST202'?'Reabra Abrir-Corporativo.cmd para preparar o Regulatório.':error.message);
    return data as T;
  }
  if (url.startsWith('/api/painel/') && body === undefined) {
    const {data,error}=await cliente.rpc('gpo_painel_consulta',{p_area:url.split('/').pop()});
    if(error) throw Error(error.code==='PGRST202'?'Abra novamente Abrir-Corporativo.cmd para preparar os painéis.':error.message);
    return data as T;
  }
  if (url.startsWith('/api/cadastro/cliente?') && body === undefined) {
    const chave = new URLSearchParams(url.split('?')[1]).get('chave');
    const {data,error} = await cliente.rpc('cadastro_cliente',{p_cliente:chave});
    if (error) throw Error(error.code === 'PGRST202'
      ? 'Abra novamente o iniciador corporativo para preparar a ficha do cliente.' : error.message);
    return data as T;
  }
  if (url === '/api/cadastro') {
    const pedido = body as {origem:string; destino:string|null; acao:string; versao:number} | undefined;
    const {data,error} = pedido
      ? await cliente.rpc('cadastro_conferir', {
          p_origem: pedido.origem, p_destino: pedido.destino,
          p_acao: pedido.acao, p_versao: pedido.versao
        })
      : await cliente.rpc('cadastro_carteira');
    if (error) throw Error(error.code === 'PGRST202'
      ? 'Abra novamente o iniciador corporativo para preparar o cadastro de unidades.'
      : error.message);
    return data as T;
  }
  if(url==='/api/sair'){
    const {error}=await cliente.auth.signOut({scope:'local'});
    if(error)throw Error('Não foi possível encerrar a sessão. Tente novamente.');
    return {ok:true} as T;
  }
  const id=/^\/api\/demandas\/(fac-[a-f\d-]{36})$/.exec(url)?.[1];
  if(!id && url!=='/api/demandas')throw Error('Operação indisponível.');
  let funcao='facilities_painel',args:Record<string,unknown>={};
  if(id){funcao='facilities_ficha';args={p_id:id};}
  if(id && body){
    const p=body as {situacao:string;observacao:string;versao:number};
    funcao='facilities_revisar';args={p_id:id,p_situacao:p.situacao,p_observacao:p.observacao,p_versao:p.versao};
  }
  const {data,error}=await cliente.rpc(funcao,args);
  if(error)throw Error(error.message || 'Erro ao consultar Facilities.');
  if(!id) {
    const painel=data as Painel;
    painel.situacoes=['Pendente','Em atendimento','Aguardando orçamento','Aguardando aprovação','Execução agendada','Em execução','Concluído','Cancelado','Sem histórico'];
  }
  return data as T;
}
