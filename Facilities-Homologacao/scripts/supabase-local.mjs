import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {writeFileSync} from 'node:fs';
import {stripVTControlCharacters} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
export const raiz=fileURLToPath(new URL('../',import.meta.url));
export const dadosLocais=path.join(raiz,'.local','corporativo');
export const projeto='gpo-facilities-carteiras-hml';
export const apiLocal='http://127.0.0.1:16521';
export async function arquivo(nome){return readFile(path.join(raiz,nome),'utf8');}
export function executar(cmd,args,options={}){
  const r=spawnSync(cmd,args,{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024,...options});
  if(r.error || r.status!==0){
    const nome=path.basename(cmd);
    if(options.input)throw Error('Falha em '+nome+'. O banco recusou a operação.');
    if(args[0]==='start' && /^supabase(?:\.exe)?$/i.test(nome)){
      const stdoutErros=String(r.stdout || '').split(/\r?\n/).filter(l=>/error|fail|fatal|denied|cannot|unable|bind|unhealthy|timeout/i.test(l));
      const bruto=[...stdoutErros,r.stderr,r.error?.message].filter(Boolean).join('\n');
      const linhas=stripVTControlCharacters(bruto).split(/\r?\n/)
        .filter(l=>l.trim() && !/(?:api.?key|password|secret|authorization|token)\s*[:=│]/i.test(l))
        .map(l=>l.replace(/\b(?:sb_secret_|sb_publishable_)\S+|\beyJ[\w-]+\.[\w-]+\.[\w-]+/g,'[omitido]')
          .replace(/(\w+:\/\/)[^\s/@]+:[^\s/@]+@/g,'$1[omitido]@'));
      const detalhe=linhas.join('\n') || 'A CLI encerrou com código '+r.status+'.';
      const log=path.join(dadosLocais,'supabase-start.log');
      let aviso='';
      try{writeFileSync(log,new Date().toISOString()+'\n'+detalhe+'\n',{mode:0o600});aviso='\nDiagnóstico: '+log;}catch{/* O erro do Supabase continua disponível no terminal. */}
      throw Error('Falha ao iniciar o Supabase.\n'+linhas.slice(-15).join('\n')+aviso);
    }
    const detalhe=String(r.error?.message || r.stderr || '').trim().split(/\r?\n/).slice(-5).join('\n');
    throw Error('Falha em '+nome+'. '+(detalhe || 'Código '+r.status));
  }
  return (r.stdout || '').trim();
}
const container='supabase_db_'+projeto;
export function conferirDestino(){
  const id=executar('docker',['inspect','--format','{{index .Config.Labels "com.supabase.cli.project"}}',container]);
  if(id!==projeto)throw Error('O banco encontrado não pertence à homologação de Facilities.');
}
export function sql(comando){
  conferirDestino();
  return executar('docker',['exec','-i',container,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],{input:comando});
}
export function tabelaJson(x){return Buffer.from(JSON.stringify(x),'utf8').toString('base64');}
export async function chamar(caminho,chave,corpo,token=chave,metodo='POST'){
  return fetch(apiLocal+caminho,{method:metodo,headers:{'Content-Type':'application/json',apikey:chave,Authorization:'Bearer '+token},
    body:JSON.stringify(corpo),signal:AbortSignal.timeout(10000),redirect:'error'});
}
