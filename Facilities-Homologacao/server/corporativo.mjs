import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {raiz,dadosLocais,apiLocal} from '../scripts/supabase-local.mjs';
import {servidor} from './http.mjs';
import {servicoConvites} from './convites.mjs';
const {url,chave}=JSON.parse(await readFile(path.join(dadosLocais,'publico.json'),'utf8'));
function chavePublica(v){
  if(typeof v!=='string')return false;
  if(v.startsWith('sb_publishable_'))return true;
  try{return JSON.parse(Buffer.from(v.split('.')[1],'base64url')).role==='anon';}catch{return false;}
}
if(url!==apiLocal || !chavePublica(chave))throw Error('Confira a configuração pública de homologação.');
let convites;
if(process.argv.includes('--convites')){
  const {admin}=JSON.parse(await new Response(process.stdin).text());
  let valido=typeof admin==='string'&&admin.startsWith('sb_secret_');
  if(!valido)try{valido=JSON.parse(Buffer.from(admin.split('.')[1],'base64url')).role==='service_role';}catch{}
  if(!valido)throw Error('Configuração privada de homologação inválida.');
  convites=servicoConvites({url,chave,admin});
}
const app=servidor({dist:path.join(raiz,'dist'),corporativo:{url,chave},servicoConvites:convites});
app.on('error',e=>{console.error(e.message);process.exit(1);});
app.listen(5193,'127.0.0.1');
