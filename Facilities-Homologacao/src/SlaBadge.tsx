import {faixaInfo} from './sla';
import type {Demanda} from './types';

export function SlaBadge({demanda}:{demanda:Demanda}){
  const faixa=faixaInfo(demanda.sla_faixa);
  if(!faixa)return null;
  const dias=demanda.sla_dias;
  return <span className={'sla-badge sla-'+faixa.chave} title={faixa.intervalo}>
    <span className="sla-dot" aria-hidden="true"/>{faixa.chave==='cancelado'?'Fora do SLA':faixa.chave==='andamento'?'SLA não aferido':faixa.nome}{dias!=null?' · '+dias+' '+(dias===1?'dia':'dias'):''}
  </span>;
}
