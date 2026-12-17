export type Nivel = 'EDIT'|'VIEW'|'BLOCKED';
export type Recurso = {chave:string; modulo:string; nome:string; ordem:number; editavel:boolean};
export type Sessao = {usuario:string; admin:boolean; permissoes:Record<string,Nivel>; recursos:Recurso[]};
export const pode = (s:Sessao,recurso:string)=>['VIEW','EDIT'].includes(s.permissoes[recurso]);
export const edita = (s:Sessao,recurso:string)=>s.permissoes[recurso]==='EDIT';
export const paginas = ['clientes.unidades','clientes.visao','facilities.dashboard','facilities.demandas','facilities.relatorios','regulatorio.documentos','higienizacao.ocorrencias','higienizacao.central','higienizacao.faltas','higienizacao.substituicoes','higienizacao.clientes','higienizacao.operadores','higienizacao.relatorios','admin.usuarios','admin.auditoria'] as const;
export type Pagina = typeof paginas[number];
export const ePagina = (chave:string):chave is Pagina=>(paginas as readonly string[]).includes(chave);

// Só o piloto embarcado utiliza este catálogo. No modo corporativo a origem é o PostgreSQL.
export const recursosLocais:Recurso[] = [
  ['clientes.unidades','Clientes','Clientes e unidades',10,true],['clientes.visao','Clientes','Visão 360°',20,false],
  ['facilities.dashboard','Facilities','Dashboard',30,false],['facilities.demandas','Facilities','Demandas',40,true],
  ['facilities.relatorios','Facilities','Relatório avançado',50,false],['facilities.valores','Facilities','Valores financeiros',60,false],
  ['regulatorio.documentos','Regulatório','Carteiras e demandas',70,true],['higienizacao.ocorrencias','Higienização','Dashboard',80,false],
  ['higienizacao.central','Higienização','Central de pendências',81,false],['higienizacao.faltas','Higienização','Faltas',82,false],
  ['higienizacao.substituicoes','Higienização','Substituições',83,false],['higienizacao.clientes','Higienização','Clientes',84,false],
  ['higienizacao.operadores','Higienização','Operadores',85,false],['higienizacao.relatorios','Higienização','Relatórios avançados',86,false]
].map(([chave,modulo,nome,ordem,editavel])=>({chave:String(chave),modulo:String(modulo),nome:String(nome),ordem:Number(ordem),editavel:Boolean(editavel)}));
export function sessaoLocal(perfil:'gestor'|'consulta'):Sessao {
  return {usuario:perfil==='gestor'?'Gestor de homologação':'Consulta de homologação',admin:false,recursos:recursosLocais,
    permissoes:Object.fromEntries(recursosLocais.map(r=>[r.chave,perfil==='gestor'?(r.editavel?'EDIT':'VIEW'):r.chave.startsWith('facilities.')?'VIEW':'BLOCKED']))};
}
export function navegacao(s:Sessao) {
  const permitidas=s.recursos.filter(r=>ePagina(r.chave)&&pode(s,r.chave)).sort((a,b)=>a.ordem-b.ordem);
  if(s.admin)permitidas.push({chave:'admin.usuarios',modulo:'Administração',nome:'Usuários e acessos',ordem:1000,editavel:true},
    {chave:'admin.auditoria',modulo:'Administração',nome:'Auditoria de acessos',ordem:1001,editavel:false});
  return permitidas;
}
