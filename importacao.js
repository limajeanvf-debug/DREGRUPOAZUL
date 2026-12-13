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
    const hit = dt.filter(w=>tok.some(x=>x===w || (x.length>5 && w.length>5 && x.slice(0,6)===w.slice(0,6)))).length;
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
const FAT_BRUTO_CAB = ["Data Venda","Fornecedor","Cod. Cliente","Venda Nº","Produto","Emissor","Promotor","Total Tarifa","Total Taxas","Total Outras Taxas","Total DU/RAV","Comissão Agência","Total Cliente","Over Agência","% Lucrat.","Markup","Filial"];
const FAT_BRUTO_CONSOLID = ["sky team","flytour","latam","salinas","gol","rextur","esferatur","confianca","bwt"];
async function pdfFaturamentoBruto(file){
  const pdfjs = await carregarPdfjs();
  const doc = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const TXT = [30,63,215,247,279,312,344], NUM = [407,439,471,504,536,568,600,632,664,9999]; // a última é a Filial (relatório novo)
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
  // Relatório com a coluna Filial: separa Loja Recife e Sonho Azul.
  if(vendas.some(v=>v[16])) return fatPorFilialDre(file.name, periodoDe(periodo), vendas.map(v=>({forn:v[1], tarifa:+v[7]||0, du:+v[10]||0, com:+v[11]||0,
    over:+v[13]||0, markup:+v[15]||0, filial:String(v[16]||"").trim(), online: normTxt(v[6])==="online"})));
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
// Extrato bancário em PDF (Banco do Brasil e outros no mesmo formato de linha):
//   "03/11/2026 0000 13105 144 Pix - Enviado 110.301 1.000,00 D [saldo]" + linha de complemento ("31/10 18:28 FAVORECIDO").
// Cada lançamento vira uma linha: Data · Descrição (histórico · favorecido) · Documento · Valor (+ crédito, − débito).
// Tudo é lido no navegador; nada do PDF vai para o servidor.
const EXT_CAB = ["Data","Descrição","Documento","Valor","Histórico","Favorecido / complemento"];
function extratoDeItens(itens){
  // Agrupa os textos em linhas (mesma página e altura) e lê de cima para baixo.
  const linhas = [];
  itens.forEach(i=>{ const l = linhas.find(l=>l.p===i.p && Math.abs(l.y-i.y)<=1.5); if(l) l.t.push(i); else linhas.push({p:i.p, y:i.y, t:[i]}); });
  linhas.sort((a,b)=>a.p-b.p || b.y-a.y).forEach(l=>{ l.t.sort((a,b)=>a.x-b.x); l.txt = l.t.map(i=>i.s).join(" ").replace(/\s+/g," ").trim(); l.x0 = l.t[0].x; });
  const RX = /^(\d{2}\/\d{2}\/\d{4})\s+(.*?)\s*(-?\s?[\d.]+,\d{2})\s*(\(?[CD+-]\)?)?(?:\s+-?[\d.]+,\d{2}\s*[CD+-]?)?$/i;
  const FIM = /^(dt\.?\s|data\b|lan[cç]amentos|saldo\b|s a l d o|transa[cç][aã]o efetuada|servi[cç]o de atendimento|ouvidoria|para deficientes|-{5,}|total\b|cliente\s*-|ag[eê]ncia\b|conta corrente|per[ií]odo)/i;
  const out = []; let atual = null, xData = null, periodoTxt = "";
  linhas.forEach(l=>{
    const mp = l.txt.match(/Per[ií]odo do extrato\s*(\d{1,2})\s*\/\s*(\d{4})/i); if(mp) periodoTxt = mp[2]+"-"+String(mp[1]).padStart(2,"0");
    const m = l.txt.match(RX);
    if(m){
      let meio = m[2].replace(/\b\d{2}\/\d{2}(\/\d{2,4})?\b/g," ").trim();
      const tok = meio.split(/\s+/);
      while(tok.length && /^[\d.\/-]+$/.test(tok[0])) tok.shift();            // agência, lote, código
      let doc = "";
      if(tok.length>1 && /^[\d.\/-]{3,}$/.test(tok[tok.length-1])) doc = tok.pop(); // documento
      const hist = tok.join(" ").trim();
      if(!hist || /^(saldo|s a l d o)\b/i.test(hist) || /^saldo/.test(normTxt(hist)) || normTxt(hist)==="s a l d o"){ atual = null; return; }
      let v = numBR(m[3].replace(/\s/g,""));
      const dc = (m[4]||"").replace(/[()]/g,"").toUpperCase();
      if(dc==="D" || dc==="-") v = -Math.abs(v); else if(dc==="C" || dc==="+") v = Math.abs(v);
      if(!isFinite(v) || !v){ atual = null; return; }
      xData = l.x0;
      atual = {data:m[1], hist, doc, valor:Math.round(v*100)/100, comp:""};
      out.push(atual);
      return;
    }
    // Complemento: a primeira linha sem data logo abaixo do lançamento, recuada em relação à data.
    if(atual && !atual.comp && !FIM.test(l.txt) && (xData==null || l.x0>xData+20)){
      atual.comp = l.txt.replace(/\b\d{2}\/\d{2}(\/\d{2,4})?\b/g," ").replace(/\b\d{2}:\d{2}(:\d{2})?\b/g," ").replace(/\b\d{8,}\b/g," ").replace(/\s+/g," ").replace(/^[\s\-–·]+|[\s\-–·]+$/g,"").trim();
      if(!normTxt(atual.comp) || normTxt(atual.hist).includes(normTxt(atual.comp))) atual.comp = "";
    }
  });
  return {linhas: out.map(t=>[t.data, t.hist + (t.comp ? " · " + t.comp : ""), t.doc, t.valor, t.hist, t.comp]), periodoTxt};
}
async function pdfExtrato(file){
  const pdfjs = await carregarPdfjs();
  const doc = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const itens = [];
  for(let p=1; p<=doc.numPages; p++){
    const tc = await (await doc.getPage(p)).getTextContent();
    tc.items.forEach(i=>{ if(i.str && i.str.trim()) itens.push({s:i.str.trim(), x:i.transform[4], y:i.transform[5], p}); });
  }
  const r = extratoDeItens(itens);
  if(r.linhas.length<2) return null;
  // Competência: o período impresso no extrato ou o mês das datas, se forem todas do mesmo mês.
  const meses = [...new Set(r.linhas.map(l=>l[0].slice(6,10)+"-"+l[0].slice(3,5)))];
  const comp = r.periodoTxt || (meses.length===1 ? meses[0] : "");
  const ent = r.linhas.filter(l=>l[3]>0).reduce((t,l)=>t+l[3],0), sai = r.linhas.filter(l=>l[3]<0).reduce((t,l)=>t-l[3],0);
  return {nome:file.name, cab:EXT_CAB.slice(), linhas:r.linhas, colDesc:1, colValor:3, extratoPdf:true,
    periodo: comp ? {ini:comp+"-01", fim:comp+"-28"} : null,
    info: r.linhas.length+" lançamentos lidos em "+doc.numPages+(doc.numPages>1?" páginas":" página")+" · entradas "+formatMoeda(ent)+" · saídas "+formatMoeda(sai)};
}
// Impressão digital de cada lançamento do extrato (SHA-256 abreviado): só ela vai ao servidor, para impedir
// que o mesmo lançamento entre duas vezes no DRE. Lançamentos idênticos no mesmo arquivo recebem um contador.
async function digitaisExtrato(linhas){
  const vistos = {}, out = [];
  const enc = new TextEncoder();
  for(const r of linhas){
    const base = r.map(c=>typeof c==="number" ? c.toFixed(2) : normTxt(c)).join("|");
    vistos[base] = (vistos[base]||0) + 1;
    let fp;
    try{
      const h = await crypto.subtle.digest("SHA-256", enc.encode(base+"#"+vistos[base]));
      fp = Array.from(new Uint8Array(h)).slice(0,12).map(b=>b.toString(16).padStart(2,"0")).join("");
    }catch(e){ // sem crypto.subtle (página sem https): hash simples
      let a = 5381, b = 52711; const t = base+"#"+vistos[base];
      for(let i=0;i<t.length;i++){ const c = t.charCodeAt(i); a = (a*33) ^ c; b = (b*31) ^ c; }
      fp = "x"+(a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");
    }
    out.push(fp);
  }
  return out;
}
// Extrato: só tarifas e encargos do próprio banco (e a aplicação automática BB Rende Fácil) são somados num item; Pix, TED, boletos etc. ficam um a um.
function extratoTarifa(desc){
  const t = normTxt(desc);
  return /^(tarifa|tar |tarif|cesta|pacote de servicos|taxa |iof|juros|encargos?|anuidade|manutencao de conta|mensalidade de conta|bb rende facil|rende facil)/.test(t);
}
// Folha em PDF: "Demonstrativo de Pagamento de Salário" (holerite, duas vias por página).
// Custo de cada colaborador = vencimentos (salário, comissão, DSR, …) + FGTS do mês. Descontos (INSS, IRRF,
// adiantamento) já estão dentro do salário bruto e não entram. CPF e PIS são ignorados.
async function pdfHolerites(file){
  const pdfjs = await carregarPdfjs();
  const doc = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const linhas = [], vistos = new Set(); let periodo = null, empresa = "", nHol = 0;
  for(let p=1; p<=doc.numPages; p++){
    const it = (await (await doc.getPage(p)).getTextContent()).items.filter(i=>i.str && i.str.trim()).map(i=>({s:i.str.trim(), x:i.transform[4], y:i.transform[5]}));
    if(p===1 && !it.some(i=>/Demonstrativo de Pagamento/i.test(i.s))) return null;
    const mesma = (a,b)=>Math.abs(a.y-b.y)<=2;
    const cabs = it.filter(i=>/^C[óo]d\.?$/.test(i.s)).sort((a,b)=>b.y-a.y);
    cabs.forEach((cab, ci)=>{
      const fim = cabs[ci+1] ? cabs[ci+1].y + 60 : -1;                 // a via de baixo começa ~60 pt acima do seu "Cód."
      const via = it.filter(i=>i.y<cab.y+60 && i.y>fim);
      const vVenc = via.find(i=>/^Vencimentos$/i.test(i.s) && mesma(i,cab)), vDesc = via.find(i=>/^Descontos$/i.test(i.s) && mesma(i,cab));
      const corte = vVenc && vDesc ? (vVenc.x + vDesc.x)/2 + 25 : 455;
      const linhaFunc = via.filter(i=>i.y>cab.y+6 && i.y<cab.y+22).sort((a,b)=>a.x-b.x);
      const cod = (linhaFunc.find(i=>/^\d{4,6}$/.test(i.s))||{}).s || "";
      const nomeIt = linhaFunc.find(i=>/[A-Za-zÀ-ÿ]{2,}/.test(i.s) && !/^(CPF|PIS)/i.test(i.s));
      const nome = nomeIt ? nomeIt.s.replace(/\s+/g," ").trim() : "";
      if(!nome) return;
      const chave = cod+"|"+normTxt(nome); if(vistos.has(chave)) return; vistos.add(chave); nHol++;
      if(!periodo){ const d = via.filter(i=>/^\d{2}\/\d{2}\/\d{4}$/.test(i.s)).map(i=>i.s); if(d.length>=2){ const iso = x=>x.split("/").reverse().join("-"); const o = d.map(iso).sort(); periodo = {ini:o[0], fim:o[o.length-1]}; } }
      if(!empresa){ const e = via.find(i=>/LTDA|EIRELI|\bME\b|S\/?A\b/.test(i.s)); if(e) empresa = e.s; }
      // Eventos: linhas com código de 3 dígitos na primeira coluna, entre o cabeçalho e os totais.
      const rod = via.find(i=>/F\.?G\.?T\.?S do m[eê]s/i.test(i.s));
      const codigos = via.filter(i=>/^\d{3}$/.test(i.s) && Math.abs(i.x-cab.x)<12 && i.y<cab.y-3 && (!rod || i.y>rod.y));
      codigos.forEach(c=>{
        const lin = via.filter(i=>mesma(i,c) && i!==c);
        const desc = lin.filter(i=>i.x < cab.x+220 && !/^[\d.,:]+$/.test(i.s)).map(i=>i.s).join(" ").trim();
        const venc = lin.filter(i=>/^[\d.]+,\d{2}$/.test(i.s) && i.x>=cab.x+300 && i.x<corte);
        if(desc && venc.length) linhas.push([nome, desc, numBR(venc[venc.length-1].s), "Vencimento"]);
      });
      // FGTS do mês: valor logo abaixo do rótulo, na mesma coluna.
      if(rod){
        const cand = via.filter(i=>/^[\d.]+,\d{2}$/.test(i.s) && i.y<rod.y-3 && i.y>rod.y-20).sort((a,b)=>Math.abs(a.x-rod.x-10)-Math.abs(b.x-rod.x-10))[0];
        if(cand && numBR(cand.s)) linhas.push([nome, "FGTS do mês", numBR(cand.s), "Encargo"]);
      }
    });
  }
  if(!linhas.length) return null;
  const total = linhas.reduce((t,l)=>t+l[2],0);
  return {nome:file.name, cab:["Colaborador","Evento","Valor","Tipo"], linhas, holerite:true, periodo,
    info: nHol+" holerites"+(empresa?" · "+empresa:"")+(periodo?" · "+periodo.ini.split("-").reverse().join("/")+" a "+periodo.fim.split("-").reverse().join("/"):"")+" · custo "+formatMoeda(total)+" (vencimentos + FGTS)"};
}
// Relatórios "Faturamento Líquido" ou "Faturamento Bruto" com a coluna Filial (PDF) para o DRE, separando as lojas:
//   Filial 3 → Sonho Azul (linhas "Sonho Azul · …" da Loja Recife), exceto vendas do promotor ONLINE,
//   que ficam na loja Azul Viagens Shopping Recife. As demais filiais ficam na loja Recife.
function fatLiquidoDre(r){
  return fatPorFilialDre(r.nome, r.periodo, r.linhas.map(l=>({forn:l[1], tarifa:+l[8]||0, du:+l[11]||0, com:+l[12]||0, over:+l[14]||0, markup:+l[18]||0,
    filial:String(l[19]==null?"":l[19]).trim(), online: normTxt(l[7])==="online"})));
}
function fatPorFilialDre(nome, periodo, vendas){
  const ehSonho = v=>v.filial==="3" && !v.online;
  const rec = resumoFatBrutoDre(vendas.filter(v=>!ehSonho(v))), son = resumoFatBrutoDre(vendas.filter(ehSonho));
  const linhas = rec.linhas.slice(), sugestao = {...rec.sugestao};
  son.linhas.forEach(([d, v])=>{ const desc = "Sonho Azul · " + d; linhas.push([desc, v]); sugestao[normTxt(desc)] = SONHO_LINHA[son.sugestao[normTxt(d)]] || son.sugestao[normTxt(d)]; });
  const online3 = vendas.filter(v=>v.filial==="3" && v.online).length, outras = vendas.filter(v=>v.filial && v.filial!=="1" && v.filial!=="3").length;
  return {nome, cab:["Descrição","Valor"], linhas, sugestao, colDesc:0, colValor:1, automatico:true, porFilial:true, periodo, vendas:vendas.length,
    info: vendas.length+" vendas lidas · Loja Recife: "+rec.vendas+(online3 ? " (inclui "+online3+" online da filial 3)" : "")+(outras ? " · "+outras+" de outra filial" : "")+" · Sonho Azul: "+son.vendas};
}
function lerRelatorioDre(file){
  if(!/\.pdf$/i.test(file.name)) return lerPlanilha(file).then(p=>planilhaFatBruto(p) || p);
  return pdfFaturamentoLiquido(file).catch(()=>null).then(l=>l && l.linhas.length ? fatLiquidoDre(l)
    : pdfFaturamentoBruto(file).catch(()=>null).then(r=>r || lerPlanilha(file)));
}
// Folha de pagamento: evento ou coluna da folha → linha de Pessoal do DRE.
const FOLHA_EVENTOS = [
  [/estagi|bolsa aux/, "pes_estag"], [/diaria/, "pes_diarias"], [/comiss/, "pes_comis"], [/\bdsr\b|descanso semanal|repouso remunerado/, "pes_dsr"],
  [/13|decimo terceiro/, "pes_13"], [/ferias/, "pes_ferias"], [/inss|fgts|encargo|patronal|\brat\b|terceiros|sat\b|contribuic/, "pes_enc"],
  [/exame|\baso\b|medic/, "pes_exames"], [/bonus|premi|gratifica/, "pes_bonus"], [/refeic|alimenta|\bvr\b|\bva\b|ticket/, "pes_vr"],
  [/transporte|\bvt\b|combustiv/, "pes_vt"], [/saude|odonto|medico/, "pes_saude"], [/salario|ordenado|hora extra|horas extras|adicional|insalubr|periculos|\bsal\b/, "pes_sal"],
  [/beneficio|seguro de vida|auxilio/, "pes_outros"],
];
function sugerirFolha(desc){ const t = normTxt(desc); const m = FOLHA_EVENTOS.find(([rx])=>rx.test(t)); return m ? m[1] : ""; }
