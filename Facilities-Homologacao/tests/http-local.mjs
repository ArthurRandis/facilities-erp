import {Readable} from 'node:stream';

/** Exercita o mesmo manipulador HTTP, inclusive cookies e controles de acesso, sem precisar de uma porta de rede. */
export function transporteLocal(app) {
  const atender=app.listeners('request')[0];
  return async (url,opcoes={})=>{
    const endereco=new URL(url,'http://127.0.0.1:5192');
    const req=Readable.from(opcoes.body?[Buffer.from(opcoes.body)]:[]);
    req.method=opcoes.method || 'GET';req.url=endereco.pathname+endereco.search;
    req.headers=Object.fromEntries(new Headers(opcoes.headers));req.headers.host=endereco.host;
    const headers=new Headers();let status=200,resultado;
    const res={
      setHeader:(k,v)=>headers.set(k,v),
      writeHead:(s,h)=>{status=s;for(const [k,v] of Object.entries(h||{}))headers.set(k,v);},
      end:(buf)=>{resultado=new Response(buf,{status,headers});}
    };
    await atender(req,res);
    return resultado;
  };
}
