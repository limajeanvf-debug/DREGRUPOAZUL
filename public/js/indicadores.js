// Indicadores: os 8 números principais de cada loja (ou do grupo), com meta, sinal e comparação com o mês anterior.
// Carregado como script comum antes do componente (ver <head> do Sistema Grupo Azul.dc.html).
const LS_IND_METAS = "grupoAzul_indicadores_metas_v1";
const IND_DEFS = [
  {id:"faturamento", nome:"Faturamento × meta", fmt:"moeda", melhor:"maior", fonte:"DRE · faturamento do mês"},
  {id:"margem", nome:"Margem", fmt:"pct", melhor:"maior", metaPadrao:0.10, fonte:"DRE · receita ÷ faturamento"},
  {id:"ticket", nome:"Ticket médio", fmt:"moeda", melhor:"maior", fonte:"Relatório de vendas · líquido ÷ nº de vendas"},
  {id:"conversao", nome:"Conversão dos leads", fmt:"pct", melhor:"maior", metaPadrao:0.20, fonte:"Marketing · leads fechados ÷ leads do mês"},
  {id:"custo_venda", nome:"Custo por venda", fmt:"moeda", melhor:"menor", fonte:"Marketing · verba gasta ÷ vendas dos leads"},
  {id:"lucro", nome:"Lucro final", fmt:"moeda", melhor:"maior", fonte:"DRE · lucro final"},
  {id:"despesa_receita", nome:"Despesa ÷ receita", fmt:"pct", melhor:"menor", metaPadrao:0.70, fonte:"DRE · despesas ÷ receita"},
  {id:"chamados_prazo", nome:"Chamados no prazo", fmt:"pct", melhor:"maior", metaPadrao:0.90, fonte:"Help desk · resolvidos dentro do prazo"},
];
const indFmt = (v, fmt)=> v==null || !isFinite(v) ? "—" : fmt==="pct" ? (v*100).toLocaleString("pt-BR", {maximumFractionDigits:1})+"%" : formatMoeda(v);

// Palavras que identificam a loja nos relatórios de vendas e no help desk (ex.: "recife", "joao roma", "sonho").
function indPalavrasLoja(nome){
  const fora = ["loja","azul","viagens","shopping","express","arranjos","de","da","do"];
  return normTxt(nome).split(" ").filter(w=>w.length>2 && !fora.includes(w));
}
function indCasaLoja(nomeUnidade, texto){
  const t = normTxt(texto); if(!t) return false;
  const p = indPalavrasLoja(nomeUnidade);
  return p.length ? p.every(w=>t.includes(w)) : false;
}

// Calcula os indicadores de um escopo ("grupo" ou nome da operação) num mês (ano, mes 0-11).
function indCalcular(dados, escopo, ano, mes){
  const comp = ano+"-"+String(mes+1).padStart(2,"0");
  const ativas = (dados.units||[]).filter(u=>u.ativo!==false);
  const unidades = escopo==="grupo" ? ativas : ativas.filter(u=>u.name===escopo);
  const unidade = escopo==="grupo" ? null : unidades[0];
  const out = {};
  // DRE
  const r = unidades.length ? sumResults(unidades.map(u=>computeUnitMonth(u, ano, mes))) : null;
  const temDre = r && (r.faturamento || r.receita || r.despesas);
  out.faturamento = {valor: temDre ? r.faturamento : null};
  out.margem = {valor: temDre && r.faturamento ? r.receita/r.faturamento : null};
  out.lucro = {valor: temDre ? r.lucroFinal : null};
  out.despesa_receita = {valor: temDre && r.receita ? r.despesas/r.receita : null};
  // Ticket médio (vendas da Azul Viagens importadas no Comercial)
  const vendas = (dados.comVendas||[]).filter(v=>String(v[0]).slice(0,7)===comp && (!unidade || (unidade.tipo==="turismo" && indCasaLoja(unidade.name, v[5]))));
  const liq = v=>Number(v[10]!=null && v[10]!=="" ? v[10] : v[4])||0;
  out.ticket = {valor: vendas.length ? vendas.reduce((t,v)=>t+liq(v),0)/vendas.length : null, nota: vendas.length ? vendas.length+" venda(s)" : unidade && unidade.tipo!=="turismo" ? "não se aplica" : ""};
  // Conversão dos leads (Marketing)
  const leads = (dados.mktRegs||[]).filter(l=>l.tipo==="lead" && String(l.data||"").slice(0,7)===comp && (!unidade || l.loja===unidade.name));
  const fechados = leads.filter(l=>l.status==="Fechado").length;
  out.conversao = {valor: leads.length ? fechados/leads.length : null, nota: leads.length ? fechados+" de "+leads.length+" leads" : ""};
  // Custo por venda (só no grupo: a verba da Meta não é separada por loja)
  if(!unidade && typeof mktResumo==="function"){
    const R = mktResumo(dados.mktRegs||[], comp, dados.metaAds);
    out.custo_venda = {valor: R.vendas && R.realizado ? R.realizado/R.vendas : null, nota: R.realizado ? formatMoeda(R.realizado)+" ÷ "+R.vendas+" venda(s)" : ""};
  } else out.custo_venda = {valor:null, nota:"calculado só no grupo"};
  // Chamados resolvidos no prazo (Help desk)
  const ch = (dados.hd2Chamados||[]).filter(c=>c.resolvidoEm && String(c.resolvidoEm).slice(0,7)===comp && (!unidade || indCasaLoja(unidade.name, c.autorLoja)));
  const noPrazo = ch.filter(c=>c.prazoEm && c.resolvidoEm<=c.prazoEm).length;
  out.chamados_prazo = {valor: ch.length ? noPrazo/ch.length : null, nota: ch.length ? noPrazo+" de "+ch.length+" resolvidos" : ""};
  return out;
}
// Situação em relação à meta: verde (bateu), amarelo (perto) ou vermelho (longe).
function indSituacao(def, valor, meta){
  if(valor==null || meta==null || !isFinite(meta)) return {txt: meta==null ? "Sem meta" : "Sem dados", cor:"#64748B", fundo:"#F1F5F9", barra:"#CBD5E1", pct:null};
  let pct;
  if(def.melhor==="maior") pct = meta ? valor/meta : (valor>=0 ? 1 : 0);
  else pct = valor<=0 ? 1.2 : meta/valor;
  const ok = def.melhor==="maior" ? valor>=meta : valor<=meta;
  const perto = def.melhor==="maior" ? valor>=meta*0.9 : valor<=meta*1.1;
  return ok ? {txt:"Na meta", cor:"#027A48", fundo:"#ECFDF3", barra:"#12B76A", pct} : perto ? {txt:"Perto", cor:"#B54708", fundo:"#FFFAEB", barra:"#F79009", pct} : {txt:"Fora da meta", cor:"#B42318", fundo:"#FEF3F2", barra:"#F04438", pct};
}
