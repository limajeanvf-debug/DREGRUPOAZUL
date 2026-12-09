// Importação de relatórios: campos do Comercial e sugestão de linha do DRE.
// Carregado como script comum antes do componente (ver <head> do Sistema Grupo Azul.dc.html).
const COM_CAMPOS = [
  {k:"data", label:"Data da venda", obrig:true, pistas:["data venda","data emissao","data","emissao","dt"]},
  {k:"vendedor", label:"Vendedor", obrig:true, pistas:["vendedor","consultor","agente","emissor","atendente","usuario"]},
  {k:"valor", label:"Valor da venda (faturamento bruto)", obrig:true, pistas:["total cliente","valor total","valor venda","total venda","valor","total","vlr"]},
  {k:"liquido", label:"Faturamento líquido", pistas:["liq agencia","liquido agencia","faturamento liquido","receita liquida","liquido"]},
  {k:"tarifa", label:"Tarifa", pistas:["total tarifa","tarifa"]},
  {k:"produto", label:"Produto", pistas:["produto","servico","tipo de venda"]},
  {k:"fornecedor", label:"Fornecedor", pistas:["fornecedor","operadora","consolidadora","companhia","cia","prestador"]},
  {k:"destino", label:"Destino", pistas:["destino","cidade","roteiro","trecho"]},
  {k:"cliente", label:"Cliente", pistas:["cliente","passageiro","pagante","nome"]},
  {k:"loja", label:"Loja", pistas:["loja","filial","unidade","ponto de venda","agencia"]},
  {k:"documento", label:"Nº da venda / localizador", pistas:["localizador","reserva","pedido","numero","codigo","n venda","venda"]},
];
const IMP_TIPOS = [
  {id:"receitas", label:"Faturamento e receitas", desc:"Relatório de vendas ou faturamento do mês.", cats:["faturamento","receita","deducao"], assinado:true},
  {id:"despesas", label:"Extrato bancário e despesas", desc:"Extrato do banco (entrada +, saída −) ou relatório de contas pagas.", cats:["ocupacao","marketing","outras_despesas","custos_extras","deducao"], extrato:true},
  {id:"folha", label:"Folha de pagamento", desc:"Resumo da folha, encargos, benefícios e pró-labore.", cats:["pessoal","pro_labore"]},
  {id:"passivo", label:"Passivo", desc:"Saldos de empréstimos, financiamentos e cartões.", cats:["passivo"]},
];
const IMP_STOP = new Set(["com","de","da","do","das","dos","para","sobre","the","and"]);
function sugerirLinha(desc, cand){
  const t = normTxt(desc); const tok = t.split(" ").filter(w=>w.length>2 && !IMP_STOP.has(w));
  let melhor = "", nota = 0;
  for(const d of cand){
    const dl = normTxt(d.label); if(dl===t) return d.id;
    const dt = dl.split(" ").filter(w=>w.length>2 && !IMP_STOP.has(w)); if(!dt.length) continue;
    const hit = dt.filter(w=>tok.some(x=>x===w || (x.length>4 && w.length>4 && x.slice(0,5)===w.slice(0,5)))).length;
    const sc = hit/dt.length; if(sc>nota){ nota=sc; melhor=d.id; }
  }
  return nota>=0.6 ? melhor : "";
}

// Relatório "Faturamento Líquido" do sistema de vendas (PDF): colunas pela posição na página.
// Valores quebrados em duas linhas (ex.: "16.301,8" + "2") são juntados. Retorna null se não for esse relatório.
const FAT_LIQ_CAB = ["Data Venda","Fornecedor","Cod. Cliente","Cia","Venda Nº","Produto","Emissor","Promotor","Total Tarifa","Total Taxas","Total Outras Taxas","Total DU/RAV","Comissão Agência","Total Cliente","Over Agência","% Lucrat.","Liq. Agência","Tx. DU/RAV Cartão","Markup","Filial"];
async function pdfFaturamentoLiquido(file){
  const pdfjs = await carregarPdfjs();
  const doc = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const TXT = [30,63,178,210,243,275,307,339];                         // início (x) das colunas de texto 0..7
  const NUM = [402,436,467,499,531,564,596,628,660,692,724,9999];      // fim (x) das colunas numéricas 8..19
  const ehData = t=>/^\d{2}\/\d{2}\/\d{2,4}$/.test(t);
  const linhas = []; let achou = false, periodo = null, filtro = "";
  for(let p=1; p<=doc.numPages; p++){
    const pg = await doc.getPage(p), esc = pg.view[2]/842.25;
    const it = (await pg.getTextContent()).items.filter(i=>i.str && i.str.trim()).map(i=>({s:i.str.trim(), x:i.transform[4]/esc, y:i.transform[5], r:(i.transform[4]+i.width)/esc}));
    if(p===1){
      achou = it.some(i=>/FATURAMENTO LIQUIDO/i.test(normTxt(i.s).toUpperCase())); if(!achou) return null;
      const cabTxt = it.map(i=>i.s).join(" ");
      const mp = cabTxt.match(/Per[ií]odo:.*?(\d{2}\/\d{2}\/\d{4})\s*at[ée]\s*(\d{2}\/\d{2}\/\d{4})/i);
      if(mp) periodo = {ini: mp[1].split("/").reverse().join("-"), fim: mp[2].split("/").reverse().join("-")};
      const mf = cabTxt.match(/Filtro\(s\)\s*:\s*(.*?)(?:\s+\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}|$)/i); if(mf) filtro = mf[1].replace(/\s*-\s*$/,"").trim();
    }
    const tot = it.find(i=>/^Totais/.test(i.s)), corte = tot ? tot.y+8 : -1;
    const rows = it.filter(i=>i.x<45 && ehData(i.s)).map(i=>({y:i.y, cel:{}})).sort((a,b)=>a.y-b.y);
    it.forEach(i=>{
      if(i.y<=corte) return;
      const row = rows.find(r=>r.y>=i.y-0.5); if(!row || i.y<row.y-9) return;
      let c;
      if(i.x<360){ c = 0; TXT.forEach((x,j)=>{ if(i.x>=x-3) c = j; }); }
      else { if(!/^-?[\d.,]+$/.test(i.s)) return; c = 8 + NUM.findIndex(x=>i.r<=x); }
      (row.cel[c] = row.cel[c] || []).push(i);
    });
    rows.forEach(r=>{
      const out = FAT_LIQ_CAB.map((_,c)=>{
        const a = (r.cel[c]||[]).sort((u,v)=>v.y-u.y || u.x-v.x).map(z=>z.s);
        if(!a.length) return c>=8 ? 0 : "";
        if(c===4) return a[0];
        const t = a.join(c===1 ? " " : "");
        return c>=8 ? numBR(t) : t;
      });
      linhas.push(out);
    });
  }
  return {nome:file.name, cab:FAT_LIQ_CAB.slice(), linhas, periodo, filtro};
}
function lerRelatorioVendas(file){
  if(!/\.pdf$/i.test(file.name)) return lerPlanilha(file);
  return pdfFaturamentoLiquido(file).catch(()=>null).then(r=>r || lerPlanilha(file));
}

// Relatório "Faturamento Bruto" do sistema de vendas (PDF) para o DRE.
// Lê venda a venda pela posição das colunas e resume por fornecedor:
//   Faturamento = Total Cliente · Receita = DU/RAV + Comissão + Over · Mark-up separado.
// Retorna null se o PDF não for esse relatório.
const FAT_BRUTO_CAB = ["Data Venda","Fornecedor","Cod. Cliente","Venda Nº","Produto","Emissor","Promotor","Total Tarifa","Total Taxas","Total Outras Taxas","Total DU/RAV","Comissão Agência","Total Cliente","Over Agência","% Lucrat.","Markup"];
const FAT_BRUTO_CONSOLID = ["sky team","flytour","latam","salinas","gol","rextur","esferatur","confianca","bwt"];
async function pdfFaturamentoBruto(file){
  const pdfjs = await carregarPdfjs();
  const doc = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const TXT = [30,63,215,247,279,312,344], NUM = [407,439,471,504,536,568,600,632,9999];
  const vendas = []; let periodo = "";
  for(let p=1; p<=doc.numPages; p++){
    const pg = await doc.getPage(p), esc = pg.view[2]/842.25;
    const it = (await pg.getTextContent()).items.filter(i=>i.str && i.str.trim()).map(i=>({s:i.str.trim(), x:i.transform[4]/esc, y:i.transform[5], r:(i.transform[4]+i.width)/esc}));
    if(p===1){
      if(!it.some(i=>/FATURAMENTO BRUTO/i.test(normTxt(i.s).toUpperCase()))) return null;
      const per = it.find(i=>/^Per[ií]odo/i.test(i.s)); periodo = per ? per.s : "";
    }
    const tot = it.find(i=>/^Totais/.test(i.s)), corte = tot ? tot.y+8 : -1;
    const rows = it.filter(i=>i.x<45 && /^\d{2}\/\d{2}\/\d{2,4}$/.test(i.s) && i.y>corte).map(i=>({y:i.y, cel:{}})).sort((a,b)=>a.y-b.y);
    it.forEach(i=>{
      if(i.y<=corte) return;
      const row = rows.find(r=>r.y>=i.y-0.5); if(!row || i.y<row.y-9) return;
      let c;
      if(i.x<374){ c = 0; TXT.forEach((x,k)=>{ if(i.x>=x-3) c = k; }); }
      else { if(!/^-?[\d.,]+$/.test(i.s)) return; c = 7 + NUM.findIndex(x=>i.r<=x); }
      (row.cel[c] = row.cel[c] || []).push(i);
    });
    rows.forEach(r=>vendas.push(FAT_BRUTO_CAB.map((_,c)=>{
      const a = (r.cel[c]||[]).sort((u,v)=>v.y-u.y || u.x-v.x).map(z=>z.s);
      if(!a.length) return c>=7 ? 0 : "";
      if(c===3) return a[0];
      const t = a.join(c===1 ? " " : "");
      return c>=7 ? numBR(t) : t;
    })));
  }
  if(!vendas.length) return null;
  const r = resumoFatBrutoDre(vendas.map(v=>({forn:v[1], tarifa:v[7], du:v[10], com:v[11], over:v[13], markup:v[15]})));
  return {nome:file.name, ...r, info:vendas.length+" vendas lidas"+(periodo?" · "+periodo:"")+" · "+r.info, periodo:periodoDe(periodo)};
}
// Relatório de faturamento (Faturamento Bruto, PDF ou planilha) → linhas do DRE. Regras:
//   Faturamento = soma do Total Tarifa · Azul Viagens → Pacote Azul Viagens · Azul Linhas → Aéreo Azul Linhas ·
//   demais fornecedores → Consolidação.
//   Receita = DU/RAV + Comissão Agência, no grupo do fornecedor (Receita Venda de Pacote, Receita de Aéreo Azul Linhas,
//   Receita de Consolidação). Mark-up de todas as vendas → Mark-up. Over Agência fica numa linha própria (Receita Outros).
// As descrições não levam contagens, para a escolha de linha feita à mão valer nos meses seguintes.
const FAT_GRUPOS = [
  {id:"av", nome:"Azul Viagens", teste:n=>/^azul viagens/.test(n), fat:"fat_pacote", rec:"rec_pacote"},
  {id:"al", nome:"Azul Linhas", teste:n=>/^azul linhas/.test(n), fat:"fat_aereo", rec:"rec_aereo"},
  {id:"co", nome:"Consolidação (demais fornecedores)", teste:()=>true, fat:"fat_consolidadoras", rec:"rec_ancil"},
];
function resumoFatBrutoDre(vendas){
  const r2 = x=>Math.round(x*100)/100, n0 = x=>Number(x)||0;
  const g = FAT_GRUPOS.map(x=>({...x, tarifa:0, receita:0, du:0, com:0, n:0, forn:new Set()}));
  let markup = 0, over = 0, nv = 0;
  vendas.forEach(v=>{
    const f = String(v.forn||"").trim(); if(!f || /^totai?s?\b/i.test(f)) return;
    const gr = g.find(x=>x.teste(normTxt(f)));
    gr.tarifa += n0(v.tarifa); gr.du += n0(v.du); gr.com += n0(v.com); gr.n++; gr.forn.add(f);
    markup += n0(v.markup); over += n0(v.over); nv++;
  });
  const linhas = [], sugestao = {}, add = (d, val, linha)=>{ if(!r2(val)) return; linhas.push([d, r2(val)]); sugestao[normTxt(d)] = linha; };
  g.forEach(x=>add("Faturamento (Total Tarifa) · "+x.nome, x.tarifa, x.fat));
  g.forEach(x=>add("Receita (DU/RAV + Comissão) · "+x.nome, x.du + x.com, x.rec));
  add("Mark-up · todas as vendas", markup, "rec_markup");
  add("Over Agência · todas as vendas", over, "rec_outros");
  const det = g.filter(x=>x.n).map(x=>x.nome.split(" (")[0]+": "+x.n+(x.n>1?" vendas":" venda")).join(" · ");
  const outros = [...g[2].forn].slice(0,6).join(", ") + (g[2].forn.size>6 ? "…" : "");
  return {cab:["Descrição","Valor"], linhas, sugestao, colDesc:0, colValor:1, automatico:true, vendas:nv,
    info: det + (g[2].n ? " (" + outros + ")" : "")};
}
// "Período : Lançamento 01/10/2026 a 31/10/2026" → {ini, fim} em ISO
function periodoDe(txt){
  const m = String(txt||"").match(/(\d{2})\/(\d{2})\/(\d{4})\s*(?:a|at[ée])\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  return m ? {ini:m[3]+"-"+m[2]+"-"+m[1], fim:m[6]+"-"+m[5]+"-"+m[4]} : null;
}
// Planilha do mesmo relatório (exportada em Excel): reconhece pelas colunas.
function planilhaFatBruto(p){
  const n = p.cab.map(normTxt), col = (...ks)=>n.findIndex(h=>ks.some(k=>h===k || h.startsWith(k)));
  const ix = {forn:col("nome fornec","fornecedor"), tarifa:col("total tarifa"), du:col("total du"), com:col("comissao agencia","comissao"),
    over:col("over agencia","over"), markup:col("markup","mark up")};
  if(ix.forn<0 || ix.tarifa<0 || ix.du<0 || ix.markup<0) return null;
  const vendas = p.linhas.map(r=>({forn:r[ix.forn], tarifa:numBR(r[ix.tarifa]), du:numBR(r[ix.du]), com:ix.com<0?0:numBR(r[ix.com]), over:ix.over<0?0:numBR(r[ix.over]), markup:numBR(r[ix.markup])}))
    .map(v=>({...v, tarifa:isFinite(v.tarifa)?v.tarifa:0, du:isFinite(v.du)?v.du:0, com:isFinite(v.com)?v.com:0, over:isFinite(v.over)?v.over:0, markup:isFinite(v.markup)?v.markup:0}));
  const r = resumoFatBrutoDre(vendas); if(!r.vendas) return null;
  const per = periodoDe(p.topo), fil = (String(p.topo||"").match(/Filtro\(s\)\s*:\s*\[?([^\]|]*)/i)||[])[1];
  return {nome:p.nome, ...r, periodo:per, filtro:(fil||"").trim(),
    info: r.vendas+" vendas lidas"+(per ? " · "+per.ini.split("-").reverse().join("/")+" a "+per.fim.split("-").reverse().join("/") : "")+(fil ? " · "+fil.trim() : "")+" · "+r.info};
}
function lerRelatorioDre(file){
  if(!/\.pdf$/i.test(file.name)) return lerPlanilha(file).then(p=>planilhaFatBruto(p) || p);
  return pdfFaturamentoBruto(file).catch(()=>null).then(r=>r || lerPlanilha(file));
}
// Folha de pagamento: evento ou coluna da folha → linha de Pessoal do DRE.
const FOLHA_EVENTOS = [
  [/estagi|bolsa aux/, "pes_estag"], [/diaria/, "pes_diarias"], [/comiss/, "pes_comis"], [/\bdsr\b|descanso semanal/, "pes_dsr"],
  [/13|decimo terceiro/, "pes_13"], [/ferias/, "pes_ferias"], [/inss|fgts|encargo|patronal|\brat\b|terceiros|sat\b|contribuic/, "pes_enc"],
  [/exame|\baso\b|medic/, "pes_exames"], [/bonus|premi|gratifica/, "pes_bonus"], [/refeic|alimenta|\bvr\b|\bva\b|ticket/, "pes_vr"],
  [/transporte|\bvt\b|combustiv/, "pes_vt"], [/saude|odonto|medico/, "pes_saude"], [/salario|ordenado|hora extra|horas extras|adicional|insalubr|periculos|\bsal\b/, "pes_sal"],
  [/beneficio|seguro de vida|auxilio/, "pes_outros"],
];
function sugerirFolha(desc){ const t = normTxt(desc); const m = FOLHA_EVENTOS.find(([rx])=>rx.test(t)); return m ? m[1] : ""; }
