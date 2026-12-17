// A competência vem da origem da demanda, não do mês de conclusão.
export const competenciaLegada='2026-06-01';
const formatador=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
export function rotuloCompetencia(valor:string){
  if(!valor)return 'Todas as competências';
  if(!/^\d{4}-\d{2}-01$/.test(valor))return valor;
  const texto=formatador.format(new Date(valor+'T00:00:00Z'));return texto.charAt(0).toUpperCase()+texto.slice(1);
}
export function competenciasDisponiveis(registros:{competencia?:string}[],selecionada=''){
  return [...new Set([...registros.map(r=>r.competencia||competenciaLegada),...(selecionada?[selecionada]:[])])].sort().reverse();
}
export function SeletorCompetencia({registros,valor,mudar}:{registros:{competencia?:string}[];valor:string;mudar:(v:string)=>void}){
  return <label className="resumo-cliente">Competência<select value={valor} onChange={e=>mudar(e.target.value)}><option value="">Todas as competências</option>{competenciasDisponiveis(registros,valor).map(c=><option key={c} value={c}>{rotuloCompetencia(c)}</option>)}</select></label>;
}
