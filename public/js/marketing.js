// Marketing: verba de anúncios, calendário de posts, campanhas e leads por origem.
// Carregado como script comum antes do componente (ver <head> do Sistema Grupo Azul.dc.html).
const LS_MKT = "grupoAzul_marketing_v1";
const MKT_CANAIS = ["Instagram","Facebook","Google","TikTok","WhatsApp","Outro"];
const MKT_ORIGENS = ["Instagram","Facebook","Google","TikTok","WhatsApp","Site","Indicação","Loja","Outro"];
const MKT_POST_CANAIS = ["Instagram · Feed","Instagram · Reels","Instagram · Stories","Facebook","TikTok","WhatsApp · Status","Google Meu Negócio"];
const MKT_POST_STATUS = ["Rascunho","Aprovado","Publicado"];
const MKT_CAMP_STATUS = ["Planejada","Ativa","Encerrada"];
const MKT_LEAD_STATUS = ["Novo","Em atendimento","Fechado","Perdido"];
const MKT_SUBS = [["painel","Painel"],["anuncios","Anúncios Meta"],["respostas","Respostas Instagram"],["verba","Verba de anúncios"],["posts","Calendário de posts"],["campanhas","Campanhas e promoções"],["leads","Leads por origem"]];
// Sub-tela → tipo de registro gravado.
const MKT_TIPO = {verba:"verba", posts:"post", campanhas:"campanha", leads:"lead"};

function mktVazio(tipo, mes){
  const hoje = localISO(0), dia = mes && mes!==hoje.slice(0,7) ? mes+"-01" : hoje;
  if(tipo==="verba") return {mes: mes || hoje.slice(0,7), canal:"Instagram", loja:"", campanhaId:"", planejado:"", realizado:"", obs:""};
  if(tipo==="post") return {data:dia, hora:"", canal:MKT_POST_CANAIS[0], tema:"", legenda:"", responsavel:"", status:"Rascunho", campanhaId:""};
  if(tipo==="campanha") return {nome:"", destino:"", inicio:dia, fim:"", loja:"", verba:"", status:"Planejada", obs:""};
  return {data:hoje, nome:"", contato:"", origem:"Instagram", campanhaId:"", destino:"", status:"Novo", valor:"", consultor:"", loja:"", obs:""};
}

const mktNum = v => typeof v==="number" ? v : (numBR(v) || 0);
const mktPct = (a, b) => b ? (a/b*100).toLocaleString("pt-BR", {maximumFractionDigits:1}) + "%" : "—";
const mktDiv = (a, b) => a && b ? formatMoeda(a/b) : "—";

// Gasto dos anúncios da Meta no mês, por plataforma, como verba automática (Instagram e Facebook).
function mktVerbasMeta(meta, mes){
  const por = {};
  ((meta && meta.resultados) || []).filter(r=>r.mes===mes).forEach(r=>{
    const canal = r.plataforma==="Instagram" ? "Instagram" : "Facebook";
    por[canal] = (por[canal]||0) + (Number(r.gasto)||0);
  });
  return Object.keys(por).map(canal=>({tipo:"verba", id:"meta-"+canal, mes, canal, planejado:0, realizado:Math.round(por[canal]*100)/100, auto:true, obs:"Meta Ads (automático)"}));
}
// Totais dos anúncios da Meta no mês (todas as campanhas) e por campanha.
function mktMetaMes(meta, mes){
  const t = {gasto:0, leads:0, conversas:0, cliques:0, impressoes:0, alcance:0}, porCamp = {};
  ((meta && meta.resultados) || []).filter(r=>r.mes===mes).forEach(r=>{
    const c = porCamp[r.campanhaId] = porCamp[r.campanhaId] || {gasto:0, leads:0, conversas:0, cliques:0, impressoes:0, alcance:0};
    Object.keys(t).forEach(k=>{ const v = Number(r[k])||0; t[k] += v; c[k] += v; });
  });
  return {total:t, porCamp};
}

// Números do mês (AAAA-MM): verba, leads, vendas e resultado por origem e por campanha.
function mktResumo(regs, mes, meta){
  const doTipo = t => regs.filter(r=>r.tipo===t);
  const verbas = doTipo("verba").filter(v=>v.mes===mes).concat(mktVerbasMeta(meta, mes));
  const leadsMes = doTipo("lead").filter(l=>String(l.data||"").slice(0,7)===mes);
  const fechado = l => l.status==="Fechado";
  const planejado = verbas.reduce((a,v)=>a+mktNum(v.planejado),0), realizado = verbas.reduce((a,v)=>a+mktNum(v.realizado),0);
  const vendas = leadsMes.filter(fechado), faturamento = vendas.reduce((a,l)=>a+mktNum(l.valor),0);
  const origens = MKT_ORIGENS.concat([...new Set(leadsMes.map(l=>l.origem).concat(verbas.map(v=>v.canal)).filter(o=>o && !MKT_ORIGENS.includes(o)))]);
  const porOrigem = origens.map(o=>{
    const ls = leadsMes.filter(l=>l.origem===o), vs = ls.filter(fechado), inv = verbas.filter(v=>v.canal===o).reduce((a,v)=>a+mktNum(v.realizado),0);
    return {origem:o, leads:ls.length, vendas:vs.length, faturamento:vs.reduce((a,l)=>a+mktNum(l.valor),0), verba:inv};
  }).filter(x=>x.leads || x.verba);
  const leadsTodos = doTipo("lead"), verbasTodas = doTipo("verba");
  const campanhas = doTipo("campanha").map(c=>{
    const ls = leadsTodos.filter(l=>String(l.campanhaId)===String(c.id)), vs = ls.filter(fechado);
    const gasto = verbasTodas.filter(v=>String(v.campanhaId)===String(c.id)).reduce((a,v)=>a+mktNum(v.realizado),0);
    return {...c, leads:ls.length, vendas:vs.length, faturamento:vs.reduce((a,l)=>a+mktNum(l.valor),0), gasto};
  });
  const posts = doTipo("post").filter(p=>String(p.data||"").slice(0,7)===mes);
  return {planejado, realizado, verbas, leads:leadsMes.length, vendas:vendas.length, faturamento, porOrigem, campanhas, posts,
    publicados: posts.filter(p=>p.status==="Publicado").length, meta: mktMetaMes(meta, mes).total};
}

// Pré-visualização (sem servidor): dados de demonstração para ver as telas da Meta.
function mktDemoAds(){
  const d = new Date(), mes = d.toISOString().slice(0,7), ant = new Date(Date.UTC(d.getFullYear(), d.getMonth()-1, 1)).toISOString().slice(0,7);
  const r = (id, m, p, g, l, c, k)=>({campanhaId:id, mes:m, plataforma:p, gasto:g, leads:l, conversas:c, cliques:k, impressoes:k*30, alcance:k*22});
  return {configurado:true, demo:true, conta:"act_demonstração", faltando:[], ultimaSync:new Date().toISOString(), erroSync:"", podeGerenciar:true,
    campanhas:[
      {id:"D1", nome:"Pacotes Porto de Galinhas · Mensagens", status:"ACTIVE", statusEfetivo:"ACTIVE", objetivo:"OUTCOME_ENGAGEMENT", orcamentoDiario:35, criadaPeloSistema:false},
      {id:"D2", nome:"Réveillon Maragogi · Cadastros", status:"ACTIVE", statusEfetivo:"ACTIVE", objetivo:"OUTCOME_LEADS", orcamentoDiario:25, criadaPeloSistema:false},
      {id:"D3", nome:"Black Friday Nordeste", status:"PAUSED", statusEfetivo:"PAUSED", objetivo:"OUTCOME_AWARENESS", orcamentoDiario:20, criadaPeloSistema:true}],
    resultados:[r("D1",mes,"Instagram",612.4,0,48,402), r("D1",mes,"Facebook",118.9,0,9,77), r("D2",mes,"Instagram",341.2,22,0,265), r("D2",mes,"Facebook",96.5,7,0,61),
      r("D1",ant,"Instagram",880,0,61,590), r("D2",ant,"Instagram",410,26,0,300), r("D3",ant,"Facebook",150,0,0,140)]};
}
function mktDemoResp(){
  const h = (min, u, t, st, ok1, ok2, erro)=>({commentId:"demo"+min, username:u, texto:t, status:st, replyOk:ok1, dmOk:ok2, erro:erro||"", recebidoEm:new Date(Date.now()-min*60000).toISOString()});
  return {demo:true, conectado:false, conta:"", faltando:["IG_ACCESS_TOKEN","IG_USER_ID","IG_USERNAME","IG_APP_SECRET","META_WEBHOOK_VERIFY_TOKEN"],
    config:{ativo:true, dryRun:true, criarLead:true, maxPorHora:30, atrasoRespostaMin:20, atrasoRespostaMax:90, atrasoDirectMin:10, atrasoDirectMax:45, gatilhos:["quero","valor","preço","info"], ignorados:[],
      respostas:["{nome}, obrigado pelo comentário! Te mandamos os detalhes no direct ✈️","Oi {nome}! Acabamos de te chamar no direct com mais informações 😉"],
      directs:["Oi, {nome}! Aqui é da Azul Viagens Shopping Recife 💙 Vimos seu comentário e queremos te ajudar a planejar essa viagem. Pra qual destino e em que mês você pensa em ir?"]},
    historico:[h(12,"cliente_exemplo1","Quero saber o valor!","respondido",true,true), h(48,"cliente_exemplo2","Tem para março?","parcial",false,true,"resposta: comentário removido pelo autor"),
      h(95,"cliente_exemplo3","info por favor","teste",null,null)]};
}
