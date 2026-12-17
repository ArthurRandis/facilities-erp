import {createHash,randomBytes,randomUUID} from 'node:crypto';
const erro=(status,message)=>Object.assign(new Error(message),{status});
const hash=token=>createHash('sha256').update(token).digest('hex');
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export function servicoConvites({url,chave,admin,fetcher=fetch}){
  if(url!=='http://127.0.0.1:16521')throw Error('Convites disponíveis apenas no Supabase isolado.');
  // Nenhum dado recebido ou resposta bruta de Auth entra nos logs.
  async function chamar(rota,body,token,key=chave){
    const r=await fetcher(url+rota,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000)});
    const data=await r.json().catch(()=>null);
    return {status:r.status,ok:r.ok,data};
  }
  async function rpc(nome,dados,token,privado=false){
    const r=await chamar('/rest/v1/rpc/'+nome,dados,token,privado?admin:chave);
    if(!r.ok){
      if(r.status===401||r.status===403)throw erro(403,'Acesso exclusivo do administrador.');
      if(r.status===400||r.status===409)throw erro(400,typeof r.data?.message==='string'&&['22023','23505'].includes(r.data.code)?r.data.message:'Confira os dados ou o status do convite.');
      throw erro(503,'Convites temporariamente indisponíveis.');
    }
    return r.data;
  }
  let tentativas=[];
  return async function operar(acao,body,authorization){
    if(!body||typeof body!=='object'||Array.isArray(body))throw erro(400,'Dados inválidos.');
    if(acao==='aceitar'){
      const agora=Date.now();tentativas=tentativas.filter(t=>agora-t<300000);
      if(tentativas.length>=20)throw erro(429,'Muitas tentativas. Aguarde cinco minutos.');
      tentativas.push(agora);
      const {token,senha}=body;
      if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||typeof senha!=='string'||senha.length<12||Buffer.byteLength(senha,'utf8')>72)
        throw erro(400,'Confira o convite e utilize uma senha de pelo menos 12 caracteres (até 72 bytes).');
      const p_hash=hash(token),p_reserva=randomUUID(),args={p_hash,p_reserva};
      let reservado=false,concluido=false;
      try{
        const c=await rpc('gpo_convite_reservar',args,admin,true);
        if(!c||!uuid(c.id)||!c.email?.endsWith('@facilities.invalid'))throw erro(410,'Convite inválido, expirado ou já utilizado. Solicite um novo link.');
        reservado=true;
        let id=c.existente;
        if(id){
          // Uma tentativa interrompida não autoriza alterar a senha de uma conta existente.
          const login=await chamar('/auth/v1/token?grant_type=password',{email:c.email,password:senha},chave);
          if(!login.ok||login.data?.user?.id!==id)throw erro(400,'Use a senha definida na tentativa anterior ou procure o administrador.');
          try{await chamar('/auth/v1/logout?scope=local',{},login.data.access_token);}catch{ /* sessão temporária não é entregue ao navegador */ }
        }else{
          const novo=await chamar('/auth/v1/admin/users',{email:c.email,password:senha,email_confirm:true,app_metadata:{gpo_convite_id:c.id}},admin,admin);
          if(!novo.ok)throw erro(400,'Não foi possível concluir o cadastro. Confira a senha ou tente novamente.');
          id=novo.data?.id||novo.data?.user?.id;
        }
        if(!uuid(id))throw erro(503,'Não foi possível concluir o cadastro. Tente novamente com a mesma senha.');
        await rpc('gpo_convite_concluir',{...args,p_id:id},admin,true);
        concluido=true;
        return {ok:true};
      }finally{
        if(reservado&&!concluido)try{await rpc('gpo_convite_liberar',args,admin,true);}catch{/* reserva pode ser recuperada após cinco minutos */}
      }
    }
    const token=/^Bearer (\S+)$/.exec(authorization||'')?.[1];
    if(!token)throw erro(401,'Entre com a conta administrativa.');
    if(acao==='cancelar'){
      if(!uuid(body.id))throw erro(400,'Convite inválido.');
      await rpc('gpo_admin_cancelar_convite',{p_id:body.id},token);return {ok:true};
    }
    const convite=randomBytes(32).toString('hex'),p_hash=hash(convite);
    let id;
    if(acao==='criar'){
      id=await rpc('gpo_admin_criar_convite',{p_hash,p_email:body.email,p_nome:body.nome,p_permissoes:body.permissoes,p_carteira:body.carteira},token);
    }else if(acao==='reemitir'){
      if(!uuid(body.id))throw erro(400,'Convite inválido.');
      id=await rpc('gpo_admin_reemitir_convite',{p_id:body.id,p_hash},token);
    }else throw erro(404,'Recurso indisponível.');
    return {id,link:'http://127.0.0.1:5193/#convite='+convite};
  };
}
