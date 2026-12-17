import {useState} from 'react';
import {Icon} from './Icon';
import {Spinner} from './Motion';
export function Login({enviar}:{enviar:(email:string,senha:string)=>Promise<void>}){
  const [email,setEmail]=useState(''),[senha,setSenha]=useState(''),[ocupado,setOcupado]=useState(false),[falha,setFalha]=useState(''),[visivel,setVisivel]=useState(false);
  return <form className="mt-9 space-y-5" aria-busy={ocupado} onSubmit={async e=>{e.preventDefault();if(ocupado)return;setOcupado(true);setFalha('');
    try{await enviar(email,senha);}catch(err){setFalha((err as Error).message);}finally{setOcupado(false);setSenha('');}}}>
    <div><label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">E-mail</label><input id="email" type="email" autoComplete="username" placeholder="nome@facilities.invalid" value={email} required disabled={ocupado} onChange={e=>setEmail(e.target.value)} className="ui-input"/></div>
    <div><div className="mb-2 flex items-center justify-between gap-3"><label htmlFor="senha" className="text-sm font-medium text-slate-700 dark:text-slate-300">Senha</label><button type="button" aria-pressed={visivel} aria-label={visivel?'Ocultar senha':'Mostrar senha'} onClick={()=>setVisivel(v=>!v)} className="rounded text-xs font-medium text-brand-600 hover:text-brand-800 dark:text-brand-300">{visivel?'Ocultar':'Mostrar'}</button></div><input id="senha" type={visivel?'text':'password'} autoComplete="current-password" value={senha} required disabled={ocupado} onChange={e=>setSenha(e.target.value)} className="ui-input"/></div>
    {falha&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{falha}</p>}<button className="ui-button ui-button-primary w-full" disabled={ocupado} aria-busy={ocupado}>{ocupado&&<Spinner/>}{ocupado?'Entrando…':'Entrar'}{!ocupado&&<Icon name="arrow" width="16" height="16"/>}</button>
  </form>;
}
