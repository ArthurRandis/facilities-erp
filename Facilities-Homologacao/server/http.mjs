import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { listar, ficha, revisar, situacoes, listarCadastro, decidirCadastro, detalharCadastro, consultarPainel, salvarDocumento, historicoDocumento } from './db.mjs';

const chave = () => randomBytes(32).toString('hex');
const erro = (status,mensagem) => Object.assign(new Error(mensagem),{status});
const tipos = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'};
async function corpo(req) {
  let texto='';
  for await (const parte of req) { texto+=parte; if(Buffer.byteLength(texto)>16000) throw erro(413,'Envio muito grande.'); }
  try { return JSON.parse(texto || '{}'); } catch { throw erro(400,'JSON inválido.'); }
}
export function servidor({base,dist,controle,autor,corporativo,servicoConvites}) {
  const convites=new Map(), sessoes=new Map();
  function emitir(mapa,perfil,duracao) {
    const agora=Date.now();
    for (const [k,v] of mapa) if(v.ate<=agora) mapa.delete(k);
    const token=chave(); mapa.set(token,{perfil,ate:agora+duracao}); return token;
  }
  return http.createServer(async(req,res) => {
    const json=(status,obj,extra={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra});res.end(JSON.stringify(obj));};
    try {
      if (typeof req.headers.host!=='string' || !/^127\.0\.0\.1:\d+$/.test(req.headers.host)) throw erro(403,'Acesso somente por endereço local.');
      const origem='http://'+req.headers.host;
      if (req.headers.origin && req.headers.origin!==origem) throw erro(403,'Origem não autorizada.');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Referrer-Policy','no-referrer');
      const conexoes=corporativo?' '+new URL(corporativo.url).origin:'';
      res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'"+conexoes+"; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
      const url=new URL(req.url,origem), rota=url.pathname;
      if(rota==='/api/ambiente' && req.method==='GET')return json(200,corporativo?{modo:'corporativo',...corporativo}:{modo:'local'});
      if(corporativo && rota==='/api/pronto')return json(200,{app:'facilities-carteiras',pronto:true,convites:!!servicoConvites});
      const acaoConvite=/^\/api\/gpo\/convites\/(criar|reemitir|cancelar|aceitar)$/.exec(rota)?.[1];
      if(corporativo && acaoConvite && req.method==='POST'){
        if(!servicoConvites)throw erro(503,'Abra novamente Abrir-Corporativo.cmd para habilitar os convites.');
        if(req.headers.origin!==origem || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw erro(403,'Origem não autorizada.');
        try{return json(200,await servicoConvites(acaoConvite,await corpo(req),req.headers.authorization));}
        catch(e){if(e.status)throw e;throw erro(503,'Convites temporariamente indisponíveis. Tente novamente.');}
      }
      if(corporativo && (rota.startsWith('/api/') || rota.startsWith('/local/')))throw erro(404,'Recurso indisponível.');
      if (rota==='/api/pronto') return json(base()?200:503,{app:'facilities-junho',pronto:!!base(),historico:true});
      if (!corporativo && !base()) throw erro(503,'Preparando os dados históricos de Facilities.');
      if (req.method==='POST' && rota==='/local/convite') {
        const auth=Buffer.from(req.headers.authorization || ''), esperado=Buffer.from('Bearer '+controle);
        if(auth.length!==esperado.length || !timingSafeEqual(auth,esperado)) throw erro(403,'Abertura local necessária.');
        const {perfil}=await corpo(req);
        if(!['gestor','consulta'].includes(perfil)) throw erro(400,'Perfil inválido.');
        return json(200,{convite:emitir(convites,perfil,90000)});
      }
      if (req.method==='POST' && rota==='/api/sessao') {
        const {convite}=await corpo(req), item=convites.get(convite);
        convites.delete(convite);
        if(!item || item.ate<=Date.now()) throw erro(401,'Acesso expirado. Abra o piloto pelo iniciador.');
        const token=emitir(sessoes,item.perfil,4*3600000);
        return json(200,{perfil:item.perfil},{'Set-Cookie':'gpo_piloto='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=14400'});
      }
      if(rota.startsWith('/api/')) {
        const cookie=/(?:^|;\s*)gpo_piloto=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
        const sess=sessoes.get(cookie);
        if(!sess || sess.ate<=Date.now()) throw erro(401,'Abra o piloto pelo iniciador do projeto.');
        if (req.method==='GET' && /^\/api\/painel\/(regulatorio\.documentos|higienizacao\.(ocorrencias|central|faltas|substituicoes|clientes|operadores|relatorios))$/.test(rota)) {
          if (sess.perfil !== 'gestor') throw erro(403,'Painel disponível para o gestor.');
          return json(200,await consultarPainel(base(),rota.split('/').pop()));
        }
        if (rota==='/api/regulatorio/salvar' && req.method==='POST') {
          if(sess.perfil!=='gestor')throw erro(403,'Regulatório disponível para o gestor.');
          return json(200,await salvarDocumento(base(),await corpo(req),autor));
        }
        const regHist=/^\/api\/regulatorio\/historico\/([a-f0-9-]{36})$/.exec(rota);
        if(regHist && req.method==='GET') {
          if(sess.perfil!=='gestor')throw erro(403,'Regulatório disponível para o gestor.');
          return json(200,await historicoDocumento(base(),regHist[1]));
        }
        if (rota === '/api/cadastro') {
          if (sess.perfil !== 'gestor') throw erro(403,'Cadastro disponível para o gestor.');
          if (req.method === 'GET') return json(200, await listarCadastro(base()));
          if (req.method === 'POST') {
            await decidirCadastro(base(), await corpo(req), autor);
            return json(200, {ok:true});
          }
        }
        if (rota === '/api/cadastro/cliente' && req.method === 'GET') {
          if (sess.perfil !== 'gestor') throw erro(403,'Ficha disponível para o gestor.');
          return json(200,await detalharCadastro(base(),url.searchParams.get('chave')));
        }
        if(req.method==='POST' && rota==='/api/sair') {sessoes.delete(cookie);return json(200,{ok:true},{'Set-Cookie':'gpo_piloto=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});}
        if(req.method==='GET' && rota==='/api/demandas') return json(200,{perfil:sess.perfil,situacoes,demandas:await listar(base())});
        const m=/^\/api\/demandas\/(fac-[a-f0-9-]{36})$/.exec(rota);
        if(m && req.method==='GET') {const f=await ficha(base(),m[1]);if(!f)throw erro(404,'Demanda não encontrada.');return json(200,f);}
        if(m && req.method==='POST'){
          if(sess.perfil!=='gestor')throw erro(403,'Revisão disponível para o gestor de homologação.');
          return json(200,await revisar(base(),m[1],await corpo(req),autor));
        }
        throw erro(404,'Recurso não encontrado.');
      }
      if(req.method!=='GET')throw erro(405,'Método indisponível.');
      if(!(rota==='/' || rota==='/favicon.svg' || /^\/(assets|brand)\/[\w.-]+$/.test(rota)))throw erro(404,'Arquivo não encontrado.');
      const arquivo=resolve(dist,'.'+(rota==='/'?'/index.html':rota));
      if(!arquivo.startsWith(resolve(dist)+sep) || !tipos[extname(arquivo)])throw erro(404,'Arquivo não encontrado.');
      const dados=await readFile(arquivo);
      res.writeHead(200,{'Content-Type':tipos[extname(arquivo)],'Cache-Control':rota.startsWith('/assets/')?'private, max-age=3600':'no-store'});res.end(dados);
    } catch(e) {
      const status=e.status || (e.code==='ENOENT'?404:500);
      if(status===500)console.error('Falha no piloto:',e.message);
      json(status,{erro:status===500?'Falha interna ao consultar a homologação.':e.message});
    }
  });
}
