import type {FaixaSla} from './sla';
export interface Demanda {
  id: string; codigo: string | null; folha: string | null; ticket: string | null; servico: string | null;
  original: string; situacao: string; versao: number; venda: number | null; material: number | null;
  mao_obra: number | null; cliente: string; unidade: string; unidade_id: number; conclusao: string | null;
  sla_dias?:number|null; sla_faixa?:FaixaSla;
  competencia?:string;
}
export interface Revisao { id:number; anterior:string; situacao:string; observacao:string|null; autor:string; criado_em:string }
export interface Ficha extends Demanda {
  dados: Record<string,unknown>; linha_mensal:{aba:string;linha:number;colunas:string[];valores:unknown[]}|null; revisoes:Revisao[];
  linha_consolidado?:number|null; divergencias_origem?:string[];
}
export interface Painel {perfil:'gestor'|'consulta';usuario?:string;situacoes:string[];demandas:Demanda[];mostrarValores?:boolean}
const moeda = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
export const dinheiro=(v:number|null)=>v===null?'—':moeda.format(v/100);
export const texto=(v:unknown):string=>{
  if(v===null || v===undefined || v==='') return '—';
  if(typeof v==='object')return JSON.stringify(v);
  const t=String(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(t)?t.split('-').reverse().join('/'):t;
};
export const buscar=(v:string)=>v.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').trim();
let servico:typeof import('./corporativo')|undefined;
export async function ambiente() {
  const r=await fetch('/api/ambiente');
  // Servidores do primeiro piloto podem continuar abertos durante a atualização.
  if(r.status===401 || r.status===404)return;
  if(!r.ok)throw Error('Homologação indisponível.');
  const cfg=await r.json();
  if(cfg.modo==='corporativo'){
    servico=await import('./corporativo');
    servico.prepararLogin(cfg.url,cfg.chave);return servico;
  }
}
export async function api<T>(url:string, body?:unknown):Promise<T>{
  if(servico)return servico.requisicaoCorporativa<T>(url,body);
  const r=await fetch(url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json(); if(!r.ok)throw Error(data.erro || 'Falha ao consultar o piloto.'); return data;
}
