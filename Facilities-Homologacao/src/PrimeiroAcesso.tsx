import {useState} from 'react';
import {Entrada} from './Interface';
import {Icon} from './Icon';
import {Spinner} from './Motion';

export function PrimeiroAcesso({token,voltar,autenticado,tema,escuro}:{token:string;voltar:()=>void;autenticado:boolean;tema:()=>void;escuro:boolean}){
  const [senha,setSenha]=useState(''),[confirmacao,setConfirmacao]=useState(''),[visivel,setVisivel]=useState(false);
  const [carregando,setCarregando]=useState(false),[erro,setErro]=useState(''),[concluido,setConcluido]=useState(false);
  async function enviar(e:React.FormEvent){
    e.preventDefault();if(carregando)return;setErro('');
    if(senha.length<12||new TextEncoder().encode(senha).length>72){setErro('Use pelo menos 12 caracteres, com limite de 72 bytes.');return;}
    if(senha!==confirmacao){setErro('As senhas não coincidem.');return;}
    setCarregando(true);
    try{
      const r=await fetch('/api/gpo/convites/aceitar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,senha})});
      const data=await r.json();if(!r.ok)throw Error(data.erro||'Não foi possível concluir o primeiro acesso.');
      setConcluido(true);setSenha('');setConfirmacao('');
    }catch(e){setErro((e as Error).message);}finally{setCarregando(false);}
  }
  return <Entrada titulo={concluido?'Conta ativada':'Primeiro acesso'} descricao={concluido?'Seu acesso está pronto. Entre usando o e-mail de teste e a senha que você definiu.':'Crie a senha para sua conta de homologação.'} tema={tema} escuro={escuro}>
    {concluido?<div className="mt-8 space-y-4">{autenticado&&<p className="text-sm text-slate-500 dark:text-slate-400">Já existe uma sessão neste navegador. Use outra janela para entrar com a nova conta.</p>}<button className="ui-button ui-button-primary w-full" onClick={voltar}>{autenticado?'Voltar à sessão atual':'Ir para o login'}<Icon name="arrow" width="16" height="16"/></button></div>:!/^[a-f0-9]{64}$/.test(token)?<div className="mt-8 space-y-4"><p role="alert" className="mensagem-admin">Link inválido. Solicite um novo convite.</p><button className="ui-button ui-button-secondary w-full" onClick={voltar}>Voltar</button></div>:
      <form className="mt-9 space-y-5" aria-busy={carregando} onSubmit={enviar}><div><label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300" htmlFor="nova-senha">Nova senha</label><input id="nova-senha" className="ui-input" autoComplete="new-password" type={visivel?'text':'password'} required minLength={12} value={senha} disabled={carregando} onChange={e=>setSenha(e.target.value)}/><p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Pelo menos 12 caracteres. Prefira uma frase longa e exclusiva.</p></div><div><label className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300" htmlFor="confirmacao">Confirme a senha</label><input id="confirmacao" className="ui-input" autoComplete="new-password" type={visivel?'text':'password'} required value={confirmacao} disabled={carregando} onChange={e=>setConfirmacao(e.target.value)}/></div><label className="check-label"><input type="checkbox" checked={visivel} onChange={e=>setVisivel(e.target.checked)}/>Mostrar senhas</label>{erro&&<p role="alert" className="mensagem-admin">{erro}</p>}<button className="ui-button ui-button-primary w-full" disabled={carregando} aria-busy={carregando}>{carregando&&<Spinner/>}{carregando?'Ativando…':'Ativar minha conta'}</button><button type="button" className="ui-button ui-button-secondary w-full" onClick={voltar} disabled={carregando}>Voltar</button></form>}
  </Entrada>;
}
