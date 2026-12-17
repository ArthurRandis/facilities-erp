export type RegistroPainel = {
  cliente:string; clienteChave:string; unidade:string; unidadeId:string; codigo:string;
  tipo:string; titulo:string; status:string; data:string; final:string; aba:string; linha:number;
  responsavel:string|null; tipoDoc:string|null; demanda:string|null; corCliente:string|null;
  corResponsavel:string|null; dataOcorrencia:string|null; statusFalta:string|null; atendimento:string|null;
  documentoId?:string|null; versao?:number|null;
};
export const normal = (s:unknown)=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const iso = (s:unknown)=>{
  const v=String(s??'').trim(), pt=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  const d=pt?pt[3]+'-'+pt[2]+'-'+pt[1]:v;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return '';
  const dt=new Date(d+'T00:00:00Z');
  return Number.isFinite(+dt)&&dt.toISOString().slice(0,10)===d?d:'';
};
export const hojeSP=(agora=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(agora);
export const fmtData=(s:unknown)=>iso(s).split('-').reverse().join('/')||'—';
const msDia=86400000;
export function diferenca(a:unknown,b:unknown){
  const inicio=iso(a),fim=iso(b);return inicio&&fim?(Date.parse(fim)-Date.parse(inicio))/msDia:null;
}
export const domingo=(s:unknown)=>!!iso(s)&&new Date(iso(s)+'T00:00:00Z').getUTCDay()===0;
export const critico=(r:RegistroPainel,hoje=hojeSP())=>{const n=diferenca(hoje,r.final);return n!==null&&n<=30;};
export const realizada=(r:RegistroPainel)=>normal(r.status)==='realizada';
export function horasDesde(dia:unknown,agora:Date,descontarDomingos:boolean){
  const data=iso(dia);if(!data)return null;
  const inicio=Date.parse(data+'T08:00:00-03:00');let horas=Math.max(0,(+agora-inicio)/3600000);
  if(descontarDomingos&&horas>0){
    // Remove somente os intervalos de domingo que realmente intersectam o prazo.
    for(let d=Date.parse(data+'T00:00:00-03:00');d<+agora;d+=msDia){
      if(new Date(d-3*3600000).getUTCDay()===0)horas-=Math.max(0,Math.min(+agora,d+msDia)-Math.max(inicio,d))/3600000;
    }
  }
  return Math.max(0,horas);
}
export type Pendencia=RegistroPainel&{inicio:string;horas:number|null;faixa:'No prazo'|'Em atenção'|'Urgente'|'Sem data';diasRegistrados:number};
export function pendencias(linhas:RegistroPainel[],agora=new Date()):Pendencia[]{
  const hoje=hojeSP(agora), grupos=new Map<string,RegistroPainel[]>(), codigos=new Map<string,Set<string>>();
  const historico=linhas.filter(r=>r.tipo==='Falta');
  const separar=(r:RegistroPainel)=>/^(\d+)\s*(?:[-–—]\s*|\s+)(.+)$/u.exec(normal(r.unidade));
  for(const r of historico){
    const partes=separar(r);if(!partes)continue;
    const chave=JSON.stringify([r.clienteChave,partes[2]]);
    const lista=codigos.get(chave)||new Set<string>();lista.add(partes[1]);codigos.set(chave,lista);
  }
  function unidade(r:RegistroPainel){
    const partes=separar(r), nome=normal(r.unidade), alternativas=codigos.get(JSON.stringify([r.clienteChave,nome]));
    const codigo=partes?.[1]||(alternativas?.size===1?[...alternativas][0]:'');
    return JSON.stringify([r.clienteChave,codigo,codigo?'':nome]);
  }
  for(const r of historico){
    const dia=iso(r.dataOcorrencia||r.data);
    if(!dia||dia>hoje)continue;
    const chave=unidade(r), grupo=grupos.get(chave)||[];grupo.push(r);grupos.set(chave,grupo);
  }
  const calc=(r:RegistroPainel,inicio:string,diasRegistrados:number):Pendencia=>{
    const horas=horasDesde(inicio,agora,r.tipo==='Falta');
    return {...r,inicio,horas,diasRegistrados,faixa:horas===null?'Sem data':horas>=48?'Urgente':horas>=24?'Em atenção':'No prazo'};
  };
  const abertas:Pendencia[]=[];
  for(const grupo of grupos.values()){
    const ultimaConfirmacao=grupo.map(r=>iso(r.atendimento)).sort().at(-1)||'';
    const faltas=grupo.filter(r=>!r.atendimento&&!domingo(r.dataOcorrencia||r.data)&&normal(r.status)!=='nao precisa repor'&&iso(r.dataOcorrencia||r.data)>ultimaConfirmacao)
      .sort((a,b)=>iso(b.dataOcorrencia||b.data).localeCompare(iso(a.dataOcorrencia||a.data))||b.linha-a.linha);
    if(faltas.length)abertas.push(calc(faltas[0],iso(faltas.at(-1)!.dataOcorrencia||faltas.at(-1)!.data),new Set(faltas.map(r=>iso(r.dataOcorrencia||r.data))).size));
  }
  for(const r of linhas.filter(r=>r.tipo==='Substituição'&&!realizada(r)))abertas.push(calc(r,iso(r.data),1));
  return abertas.sort((a,b)=>iso(b.dataOcorrencia||b.data).localeCompare(iso(a.dataOcorrencia||a.data))||(b.horas??-1)-(a.horas??-1));
}
export function contar<T>(linhas:T[],campo:(r:T)=>string|null|undefined){
  const totais=new Map<string,number>();for(const r of linhas){const nome=campo(r)||'Não informado';totais.set(nome,(totais.get(nome)||0)+1);}
  return [...totais].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'pt-BR'));
}
export const unicas=(linhas:RegistroPainel[])=>new Set(linhas.map(r=>r.demanda||r.aba+':'+r.linha)).size;
