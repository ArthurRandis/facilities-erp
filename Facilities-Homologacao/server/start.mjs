import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { abrirBase } from './db.mjs';
import { servidor } from './http.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)), local=path.join(root,'.local');
let banco;
const controle=randomBytes(32).toString('hex');
const app=servidor({base:()=>banco,dist:path.join(root,'dist'),controle,autor:userInfo().username});
app.on('error', err=>{console.error(err.message); process.exit(1);});
app.listen(5192,'127.0.0.1',async()=>{
  try {
    await mkdir(local,{recursive:true});
    await writeFile(path.join(local,'controle'),controle,{mode:0o600});
    banco=await abrirBase(path.join(local,'postgres'),path.dirname(path.resolve(root)));
    console.log('Homologação de Facilities disponível em 127.0.0.1:5192.');
  } catch(e) {console.error(e.message);app.close();process.exitCode=1;}
});
async function fechar() { app.close(); if(banco)await banco.close();process.exit(0); }
process.on('SIGINT',fechar);process.on('SIGTERM',fechar);
