// A classificação e a duração vêm do banco; a interface apenas apresenta e agrega.
export const faixas = [
  {chave:'bom',nome:'Bom',intervalo:'0–10 dias'},
  {chave:'alerta',nome:'Alerta',intervalo:'11–15 dias'},
  {chave:'perigoso',nome:'Perigoso',intervalo:'16–29 dias'},
  {chave:'extremo',nome:'Extremo',intervalo:'30+ dias'},
  {chave:'sem_dados',nome:'Sem aferição',intervalo:'Conclusão sem datas confirmadas'},
  {chave:'andamento',nome:'Em outras situações',intervalo:'Não concluídas, exceto canceladas'},
  {chave:'cancelado',nome:'Cancelado',intervalo:'Fora do SLA'}
] as const;
export type FaixaSla=typeof faixas[number]['chave'];
export type FiltroSla=FaixaSla|'atrasados'|'';
export const aferidas=new Set<FaixaSla>(['bom','alerta','perigoso','extremo']);
export const atrasada=(f?:FaixaSla)=>f==='perigoso'||f==='extremo';
export const faixaInfo=(f?:FaixaSla)=>faixas.find(x=>x.chave===f);
export const corresponde=(f:FaixaSla|undefined,filtro:FiltroSla)=>!filtro||(filtro==='atrasados'?atrasada(f):f===filtro);
