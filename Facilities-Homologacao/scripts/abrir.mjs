import {spawn} from 'node:child_process';
import {readFile,open,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url)), base='http://127.0.0.1:5192';
const local=path.join(root,'.local');
const perfil=process.argv.includes('--consulta')?'consulta':'gestor';
async function pronto() {
  try {const r=await fetch(base+'/api/pronto',{signal:AbortSignal.timeout(1500)});const s=await r.json();
    if(s.app!=='facilities-junho')throw Error('A porta 5192 está sendo usada por outro aplicativo.');
    if(s.historico!==true)throw Error('O servidor local anterior ainda está em execução. Encerre-o e reabra o iniciador para aplicar o histórico.');
    return s.pronto?'pronto':'preparando';
  } catch(e) {if(e instanceof TypeError || e.name==='TimeoutError')return 'parado';throw e;}
}
try {
  if(await pronto()==='parado') {
    await mkdir(local,{recursive:true});
    const log=await open(path.join(local,'servidor.log'),'a');
    const child=spawn(process.execPath,['server/start.mjs'],{cwd:root,detached:true,windowsHide:true,stdio:['ignore',log.fd,log.fd]});
    child.unref();await log.close();
  }
  let ativo=false;
  for(let i=0;i<90;i++){if(await pronto()==='pronto'){ativo=true;break;}await new Promise(r=>setTimeout(r,500));}
  if(!ativo)throw Error('O servidor não iniciou. Consulte .local/servidor.log.');
  const controle=await readFile(path.join(local,'controle'),'utf8');
  const r=await fetch(base+'/local/convite',{method:'POST',headers:{Authorization:'Bearer '+controle,'Content-Type':'application/json'},body:JSON.stringify({perfil})});
  if(!r.ok)throw Error('Falha ao abrir a sessão de homologação.');
  const {convite}=await r.json(),url=base+'/#acesso='+convite;
  const navegador=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{detached:true,stdio:'ignore',windowsHide:true});navegador.unref();
} catch(e) {console.error(e.message);process.exitCode=1;}
