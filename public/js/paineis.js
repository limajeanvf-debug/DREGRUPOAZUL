// Painéis: visões anuais em estilo dashboard (Resultado do DRE e Vendas), com séries mês a mês.
// Carregado como script comum antes do componente (ver <head> do Sistema Grupo Azul.dc.html).
const PN_MESES = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const PN_COR = {serie1:"#338CED", serie2:"#00A888", superficie:"#142857"};

// Caminhos SVG de uma série de 12 meses num quadro 300×80 (área + linha + pontos).
function pnSerie(valores){
  const W = 300, H = 80, topo = 8, base = H - 2;
  const nums = valores.map(v=>Number(v)||0), max = Math.max(...nums, 0), min = Math.min(...nums, 0);
  const faixa = (max - min) || 1, n = nums.length;
  const pts = nums.map((v,i)=>({x: n>1 ? i*(W/(n-1)) : W/2, y: topo + (1 - (v - min)/faixa) * (base - topo)}));
  const linha = pts.map((p,i)=>(i ? "L" : "M")+p.x.toFixed(1)+" "+p.y.toFixed(1)).join(" ");
  const area = linha + " L"+W+" "+H+" L0 "+H+" Z";
  return {linha, area, pts, W, H};
}
// Resultado do DRE de um escopo ("grupo" ou nome da operação) mês a mês no ano.
function pnDreAno(units, escopo, ano){
  const ativas = (units||[]).filter(u=>u.ativo!==false);
  const us = escopo==="grupo" ? ativas : ativas.filter(u=>u.name===escopo);
  return PN_MESES.map((_,m)=>us.length ? sumResults(us.map(u=>computeUnitMonth(u, ano, m))) : null);
}
// Vendas importadas no Comercial: líquido e quantidade por mês no ano.
function pnVendasAno(vendas, ano, loja){
  const liq = v=>Number(v[10]!=null && v[10]!=="" ? v[10] : v[4])||0;
  const doAno = (vendas||[]).filter(v=>+String(v[0]).slice(0,4)===ano && (!loja || v[5]===loja));
  const meses = PN_MESES.map(()=>({liq:0, n:0}));
  doAno.forEach(v=>{ const m = +String(v[0]).slice(5,7)-1; if(m>=0 && m<12){ meses[m].liq += liq(v); meses[m].n++; } });
  return {meses, doAno, liq};
}
