// Conferência de fatura: leitura de PDF/planilha e os layouts de cada fornecedor (Azul Linhas, Azul Viagens, Skyteam, Salinas).
// Carregado como script comum antes do componente (ver <head> do Sistema Grupo Azul.dc.html).
const CONF_TIPOS = [
  {id:"azul_linhas", label:"Faturas Azul Linhas", pronto:true, desc:"Envie a fatura da Azul Linhas Aéreas (arquivo 1, PDF ou planilha) e o relatório de vendas do sistema (arquivo 2). Cada bilhete da fatura é ligado à venda pelo localizador (RLOC) e recebe o número da venda e a filial. Quando a venda não é encontrada, os campos ficam em branco. Digite a NC e exporte para o Excel."},
  {id:"azul_viagens", label:"Faturas Azul Viagens", pronto:true, desc:"Envie a fatura RAV da Azul Viagens (arquivo 1, PDF ou planilha) e o relatório de vendas do sistema (arquivo 2). Cada booking da fatura é ligado à venda pelo localizador e recebe o número da venda e a filial. Quando a venda não é encontrada, os campos ficam em branco. Digite a NC e exporte para o Excel."},
  {id:"skyteam", label:"Faturas Skyteam", pronto:false},
  {id:"salinas", label:"Faturas Salinas", pronto:true, desc:"Envie a fatura da Salinas Tour (arquivo 1, PDF ou planilha; lê o layout antigo e o novo, com bilhetes agrupados por Cia) e o relatório de vendas do sistema (arquivo 2). Cada item da fatura é ligado à venda pelo localizador (ou pelo bilhete, se for a coluna com valores em comum) e recebe o número da venda e a filial. Quando a venda não é encontrada, os campos ficam em branco. Digite a NC e exporte para o Excel."},
  {id:"flytour", label:"Faturas Flytour", pronto:false},
  {id:"cartao", label:"Faturas Cartão de Crédito", pronto:true, desc:"Envie as faturas do cartão (PDF; pode ser mais de uma, com ou sem senha. Layouts prontos: C6, Nubank, Itaú, Bradesco, Sicoob, Digio, PicPay, Mercado Pago, Riachuelo/Midway e Brasilcard) e o relatório \"Conferência\" do sistema de vendas (arquivo 2). A fatura é lida na íntegra: compras de viagem, outras compras, juros, multas, IOF, tarifas e pagamentos, com um resumo por cartão para comparar os encargos. As compras de viagem são ligadas à venda pelo localizador (RLOC) e recebem o número da venda e a filial; quando a venda não é encontrada, os campos ficam em branco. Digite a NC de cada fatura e exporte para o Excel."},
];
function confNorm(s){ return String(s==null?"":s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[º°.]/g," ").replace(/\s+/g," ").trim(); }
function confChave(v){
  if(v==null) return "";
  if(v instanceof Date) return isNaN(v) ? "" : v.toISOString().slice(0,10);
  let s = String(v).trim().toUpperCase().replace(/\s+/g,"");
  if(/^\d+([.,]0+)?$/.test(s)) s = s.replace(/[.,]0+$/,"").replace(/^0+(?=\d)/,"");
  return s;
}
function confCelula(v){
  if(v==null) return "";
  if(v instanceof Date) return isNaN(v) ? "" : v.toLocaleDateString("pt-BR", {timeZone:"UTC"});
  if(typeof v==="number") return Number.isInteger(v) ? String(v) : v.toLocaleString("pt-BR", {minimumFractionDigits:2, maximumFractionDigits:2});
  return String(v);
}
let _pdfjs = null;
async function carregarPdfjs(){
  if(!_pdfjs){
    _pdfjs = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs");
    _pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
  }
  return _pdfjs;
}
// Lê o texto do PDF e agrupa em linhas pela posição vertical (cada linha = itens ordenados da esquerda p/ direita).
async function pdfLinhas(bytes){
  const pdfjs = await carregarPdfjs();
  const doc = await pdfjs.getDocument({data:bytes}).promise;
  const out = [];
  for(let p=1;p<=doc.numPages;p++){
    const tc = await (await doc.getPage(p)).getTextContent();
    const its = tc.items.filter(i=>i.str && i.str.trim()).map(i=>({s:i.str.trim(), x:i.transform[4], y:i.transform[5], p}));
    const ls = [];
    its.forEach(i=>{ const l = ls.find(l=>Math.abs(l.y-i.y)<=0.3); if(l) l.t.push(i); else ls.push({y:i.y, t:[i]}); });
    ls.sort((a,b)=>b.y-a.y).forEach(l=>{ l.t.sort((a,b)=>a.x-b.x); out.push(l.t); });
  }
  return out;
}
function pdfNum(s){ const t = String(s).replace(/\s/g,""); if(/^-?\d{1,3}(\.\d{3})*,\d+$/.test(t)) return parseFloat(t.replace(/\./g,"").replace(",", ".")); if(/^-?\d+(\.\d+)?$/.test(t)) return parseFloat(t); return null; }
// Fatura da Azul (Factura Nº / RLOC): uma linha por bilhete, com o RLOC do grupo.
function pdfFaturaAzul(L){
  const cab = ["Tipo","RLOC","Passageiro","Nº TKT","Data","Tarifa à vista","Tarifa crédito","Taxas à vista","Taxas crédito","DU à vista","DU crédito","CC DU","Comissão","Incentivo","Valor líquido","Observações"];
  const linhas = []; let tipo = "", rloc = "", ativo = false, ult = null, totCred = null, totVista = null;
  const ehBilhete = t=>{ const k = t.findIndex(i=>/^\d{10,13}$/.test(i.s)); return k>=0 && t[k+1] && /^\d{2}\/\d{2}\/\d{4}$/.test(t[k+1].s) ? k : -1; };
  // Nome longo quebra em duas linhas: a 1ª parte fica logo acima do bilhete e a 2ª logo abaixo (a ~5,6 pt),
  // e a linha do bilhete vem sem nome. Essas partes não podem ser lidas como RLOC.
  const perto = (a, b)=>a && b && a[0].p===b[0].p && Math.abs(a[0].y-b[0].y) < 9;
  const usada = new Set();
  L.forEach((t, n)=>{
    if(usada.has(n)) return;
    const txt = t.map(i=>i.s).join(" ");
    if(/^Vendas:/i.test(txt)){ tipo = "Venda"; ativo = true; return; }
    if(/^Reembolso/i.test(txt)){ tipo = "Reembolso"; ativo = true; return; }
    if(/^(Subtotal|TOTAL GERAL)/i.test(txt)){ ativo = false; ult = null; return; }
    if(/^Total - A Vista/i.test(txt)) totVista = t.filter(i=>pdfNum(i.s)!==null);
    if(/^- A Credito/i.test(txt)) totCred = t.filter(i=>pdfNum(i.s)!==null);
    if(!ativo) return;
    const k = ehBilhete(t);
    if(k>=0){
      let nome = t.slice(0,k).map(i=>i.s).join(" ");
      if(k===0){
        const ant = L[n-1], prox = L[n+1], xT = t[0].x;
        const parte = l=>l && l.length===1 && l[0].x < xT-20 && ehBilhete(l)<0 && !/^(Vendas:|Reembolso|Subtotal)/i.test(l[0].s);
        const partes = [];
        if(parte(ant) && perto(ant, t) && /\//.test(ant[0].s)) partes.push(ant[0].s);
        if(parte(prox) && perto(prox, t)){ partes.push(prox[0].s); usada.add(n+1); }
        nome = partes.join(" ");
      }
      const nums = [], obs = [];
      t.slice(k+2).forEach(i=>{ const v = pdfNum(i.s); if(v!==null && nums.length<10 && !obs.length) nums.push(v); else obs.push(i.s); });
      while(nums.length<10) nums.push("");
      linhas.push([tipo, rloc, nome, t[k].s, t[k+1].s, ...nums, obs.join(" ")]);
      ult = {xs: t.slice(k+2, k+12).map(i=>i.x), p:t[0].p, nome, tkt:t[k].s, data:t[k+1].s};
    } else if(ult && ult.p===t[0].p && t.length>=2 && /^O[A-Z]-[A-Z0-9]+$/.test(t[0].s) && t.slice(1).every(i=>pdfNum(i.s)!==null)){
      // Taxa avulsa logo abaixo do bilhete (ex.: OB-UMN, OC-DP, OD-CHG75): entra como linha própria, ligada ao bilhete de cima.
      const nums = Array(10).fill("");
      t.slice(1).forEach(i=>{ let j = 0; ult.xs.forEach((x,c)=>{ if(Math.abs(x-i.x) < Math.abs(ult.xs[j]-i.x)) j = c; }); nums[j] = (nums[j]||0) + pdfNum(i.s); });
      linhas.push([tipo, rloc, ult.nome, ult.tkt, ult.data, ...nums, "Taxa " + t[0].s]);
    } else if(t.length===1 && /^[A-Z0-9]{5,8}$/.test(t[0].s)) rloc = t[0].s;
  });
  // Confere a soma das linhas com o TOTAL GERAL da fatura (crédito: tarifa, taxas e DU; à vista: valor líquido).
  let aviso = "";
  if(totCred && totCred.length>=3){
    const soma = j=>linhas.reduce((a,r)=>a + (typeof r[j]==="number" ? r[j] : 0), 0);
    const conf = [["Tarifa crédito",6,pdfNum(totCred[0].s)],["Taxas crédito",8,pdfNum(totCred[1].s)],["DU crédito",10,pdfNum(totCred[2].s)]];
    if(totVista && totVista.length) conf.push(["Valor líquido",14,pdfNum(totVista[totVista.length-1].s)]);
    // Taxas e tarifa à vista que aparecem nas linhas (estornos) entram na conta do crédito do total.
    const dif = conf.map(([n,j,v])=>{ const sv = soma(j) + (j===6 ? soma(5) : j===8 ? soma(7) : j===10 ? soma(9) : 0); return Math.abs(sv - v) > 0.05 ? n + ": linhas " + sv.toFixed(2) + " × fatura " + v.toFixed(2) : ""; }).filter(Boolean);
    aviso = dif.length ? "Atenção: a soma não bate com o total da fatura (" + dif.join("; ") + ")." : "Soma das linhas confere com o total da fatura.";
  }
  return {cab, linhas, aviso};
}
// Fatura RAV da Azul Viagens (Booking / RAV): uma linha por booking. O localizador pode quebrar em duas linhas no PDF.
function pdfFaturaAzulViagens(L){
  const its = [].concat(...L);
  const achar = re=>{ const l = L.find(t=>t.some(i=>re.test(i.s))); if(!l) return ""; const k = l.findIndex(i=>re.test(i.s)); return l.slice(k+1).map(i=>i.s).join(" "); };
  const fatura = achar(/^N[º°o] ?Fatura:?$/i), lote = achar(/^Lote:?$/i);
  // Cada página tem suas próprias coordenadas: o cabeçalho e o localizador são procurados só na página da linha.
  const hdr = L.find(t=>t.some(i=>i.s==="Booking"));
  const xBook = hdr ? hdr.find(i=>i.s==="Booking").x : 42, xPax = xBook + 26;
  const yHdrPag = {};
  L.forEach(t=>{ if(t.some(i=>i.s==="Booking")) yHdrPag[t[0].p] = t[0].y; });
  const cab = ["Booking","Passageiro","Dt venda","Dt pagto.","Forma de pagamento","Valor pagto.","RAV","RAV adicional","Valor pagar/receber","Nº fatura","Lote"];
  const linhas = [];
  L.forEach(t=>{
    const pag = t[0].p;
    if(yHdrPag[pag]!=null && t[0].y>=yHdrPag[pag]) return;
    const datas = t.filter(i=>/^\d{2}\/\d{2}\/\d{4}$/.test(i.s));
    if(datas.length<2) return;
    if(/Per[ií]odo/i.test(t.map(i=>i.s).join(" "))) return;
    const y = datas[0].y;
    const book = its.filter(i=>i.p===pag && i.x < xPax && Math.abs(i.y-y)<=9 && /^[A-Z0-9]{1,8}$/.test(i.s)).sort((a,b)=>b.y-a.y).map(i=>i.s).join("");
    const pax = t.filter(i=>i.x>=xPax && i.x<datas[0].x-2).map(i=>i.s).join(" ");
    const dx = datas[1].x;
    const resto = t.filter(i=>i.x>dx+8);
    const nums = resto.filter(i=>pdfNum(i.s)!==null), forma = resto.filter(i=>pdfNum(i.s)===null).map(i=>i.s).join(" ");
    const v = nums.slice(-4).map(i=>pdfNum(i.s));
    while(v.length<4) v.unshift("");
    linhas.push([book, pax, datas[0].s, datas[1].s, forma, ...v, fatura, lote]);
  });
  return {cab, linhas};
}
// Fatura da SkyTeam (Skyplus): números no formato 1,234.56; cada bilhete ocupa 2 linhas (dados + passageiro/trecho).
function pdfNumUS(s){ const t = String(s).replace(/\s/g,""); return /^-?\d{1,3}(,\d{3})*(\.\d+)?$|^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t.replace(/,/g,"")) : null; }
function pdfFaturaSkyteam(L){
  const txt = L.map(t=>t.map(i=>i.s).join(" ")).join("\n");
  const mF = txt.match(/Fatura\s+(\d+)/), fatura = mF ? mF[1] : "";
  const cab = ["Seção","CIA","Venda SkyTeam","Bilhete","Passageiro","Trecho / descrição","Emissão","Tarifa","Taxa","Incentivo","Comissão","Repasse","Tx Adm","Multa","Desc/Ent","F. pagto","Valor F. pagto","TEB SkyTeam","TEB agência","ISS","Valor líquido","Nº fatura"];
  const linhas = []; let secao = "", ult = null;
  L.forEach(t=>{
    const linha = t.map(i=>i.s).join(" ");
    if(t.length===1 && /^(Vendas|Reembolso|Cancelamento|Remarca|Emiss|Ajuste)/i.test(t[0].s)){ secao = t[0].s; ult = null; return; }
    if(/^TOTAL/i.test(linha)){ ult = null; return; }
    const k = t.findIndex(i=>/^\d{2}\/\d{2}\/\d{4}$/.test(i.s));
    if(t.length>=6 && /^[A-Z0-9]{2}$/.test(t[0].s) && /^\d{4,}$/.test(t[1].s) && k>=2){
      const resto = t.slice(k+1), v = [], pos = [];
      let fp = "", fpVal = "";
      resto.forEach(i=>{
        const m = i.s.match(/^([A-Z]{2,3})\s+(-?[\d.,]+)$/);
        if(m && !fp){ fp = m[1]; fpVal = pdfNumUS(m[2]); return; }
        const n = pdfNumUS(i.s);
        if(n===null) return;
        (fp ? pos : v).push(n);
      });
      while(v.length<8) v.push("");
      while(pos.length<4) pos.unshift("");
      ult = [secao, t[0].s, t[1].s, t.slice(2,k).map(i=>i.s).join(" "), "", "", t[k].s, ...v.slice(0,8), fp, fpVal, ...pos.slice(-4), fatura];
      linhas.push(ult);
    } else if(ult && !ult[4] && t.length<=3){
      ult[4] = t[0].s; ult[5] = t.slice(1).map(i=>i.s).join(" ");
    }
  });
  return {cab, linhas};
}
// Fatura da Salinas Tour, layout novo (Benner/Stimulsoft, "BILHETES" por Cia): cada bilhete ocupa 3 linhas —
// rota + nº do bilhete; passageiro + emissão + 13 valores; data do voo + localizador (às vezes com sufixo "-1").
function pdfFaturaSalinas2(L){
  const txt = L.map(t=>t.map(i=>i.s).join(" ")).join("\n");
  const mF = txt.match(/N[º°o]\s*Fatura:?\s*(\d+)/i), fatura = mF ? mF[1] : "";
  const cab = ["Cia","Tipo","Passageiro","Rota","Emissão","Data do voo","Bilhete","Localizador","Localizador na fatura",
    "Tarifa","Taxa","RAV repassado","Comissão","Incentivo","Desconto","Fee","TxAdmCrt","TxDU","Líquido","Tarifa cartão","Taxa cartão","TxDU cartão","Nº fatura"];
  const DATA = /^\d{2}\/\d{2}\/\d{4}$/;
  const linhas = []; let cia = "", tipo = "";
  L.forEach((t, k)=>{
    const linha = t.map(i=>i.s).join(" ");
    const mc = linha.match(/^Cia\s*:\s*(.+?)\s*Tipo\s*:\s*(\S+)/i);
    if(mc){ cia = mc[1].replace(/\s+/g,""); tipo = mc[2]; return; }
    const kd = t.findIndex(i=>DATA.test(i.s));
    if(kd<1) return;
    const nums = t.slice(kd+1).map(i=>pdfNum(i.s));
    if(nums.length<13 || nums.some(n=>n===null)) return;
    const pag = t[0].p;
    const acima = L[k-1] && L[k-1][0].p===pag ? L[k-1] : [], abaixo = L[k+1] && L[k+1][0].p===pag ? L[k+1] : [];
    const tkt = acima.find(i=>/^\d{10,13}$/.test(i.s)), rota = acima.find(i=>/^[A-Z]{3}(\/[A-Z]{3})+$/.test(i.s));
    const voo = abaixo.find(i=>DATA.test(i.s)), loc = abaixo.find(i=>/^[A-Z0-9]{5,8}(-\d+)?$/.test(i.s) && !DATA.test(i.s));
    const locFat = loc ? loc.s : "";
    linhas.push([cia, tipo, t.slice(0,kd).map(i=>i.s).join(" "), rota ? rota.s : "", t[kd].s, voo ? voo.s : "", tkt ? tkt.s : "",
      locFat.replace(/-\d+$/,""), locFat, ...nums.slice(0,13), fatura]);
  });
  return {cab, linhas};
}
// Fatura da Salinas Tour: cada item tem uma linha de valores e um bloco abaixo com Loc, Pax, Fornecedor e Produto.
function pdfFaturaSalinas(L){
  const txt = L.map(t=>t.map(i=>i.s).join(" ")).join("\n");
  const mF = txt.match(/FATURA\s+(\d+\/\d+)/), fatura = mF ? mF[1] : "";
  const cab = ["Seq","Título","Emissão","Localizador","Passageiro","Fornecedor","Bilhete","Trecho","Ida","Volta","Forma recebimento","Tarifa","Taxa BR","Outras taxas","RAV","Repasse","Desc.","Total","Nº fatura"];
  const linhas = []; let it = null;
  const fechar = ()=>{
    if(!it) return;
    const b = it.bloco.join(" ").replace(/\s+/g," ");
    const g = re=>{ const m = b.match(re); return m ? m[1].trim() : ""; };
    const loc = g(/Loc:\s*([A-Z0-9]+)/);
    linhas.push([it.seq, it.titulo, it.emissao, loc || it.titulo, g(/Pax:\s*(.+?)\s+Fornecedor:/), g(/Fornecedor:\s*(.+?)\s+CNPJ:/),
      g(/Bilhete:\s*(\d+)/), g(/Trecho emitido:\s*([A-Z\/]+)/), g(/Ida:\s*(\d{2}\/\d{2}\/\d{4})/), g(/Volta:\s*(\d{2}\/\d{2}\/\d{4})/),
      g(/Forma\s+Recebimento:\s*([^\s]+)/), ...it.v, fatura]);
    it = null;
  };
  let ativo = false;
  L.forEach(t=>{
    const linha = t.map(i=>i.s).join(" ");
    if(/^Seq\b/.test(linha) && /Tarifa/.test(linha)){ ativo = true; return; }
    if(!ativo) return;
    if(/^Total|Centro de Custo/i.test(linha) || (t.length>=5 && t.every(i=>pdfNum(i.s)!==null))){ fechar(); ativo = false; return; }
    if(t.length>=6 && /^\d+$/.test(t[0].s) && /^\d{2}\/\d{2}\/\d{4}$/.test(t[2].s)){
      fechar();
      const nums = t.slice(3).map(i=>pdfNum(i.s)).filter(n=>n!==null);
      while(nums.length<7) nums.unshift("");
      it = {seq:t[0].s, titulo:t[1].s, emissao:t[2].s, v:nums.slice(-7), bloco:[t.slice(3).filter(i=>pdfNum(i.s)===null).map(i=>i.s).join(" ")]};
      return;
    }
    if(it) it.bloco.push(linha);
  });
  fechar();
  return {cab, linhas};
}
// Relatório "CONFERÊNCIA" do sistema interno (Venda Nº / Data / Filial / Cia / Localizador / Total / Fornecedor).
// Cada venda é uma linha; Cia, Localizador, Total e Fornecedor podem quebrar numa linha logo abaixo (≈8 pt).
// Sem este leitor, o Localizador saía colado ao Total ("13FXL6 3.423,95") e nunca casava com a fatura.
function pdfRelConferencia(L){
  const cab = ["Venda Nº","Data venda","Filial","Cia","Localizador","Total","Fornecedor"];
  const pos = {};
  L.forEach(t=>{
    const p = t[0].p; if(pos[p]) return;
    const loc = t.find(i=>/^Localizador/i.test(i.s));
    if(!loc) return;
    const x = s=>{ const it = t.find(i=>i.s.toLowerCase().startsWith(s)); return it ? it.x : null; };
    pos[p] = {y:t[0].y, data:x("data"), filial:x("filial"), cia:x("cia"), loc:loc.x, forn:x("cod")};
  });
  const pad = Object.values(pos)[0];
  if(!pad || pad.data==null || pad.filial==null || pad.cia==null || pad.forn==null) return null;
  const linhas = []; let ult = null;
  L.forEach(t=>{
    const p = t[0].p, P = pos[p] || pad;
    if(pos[p] && t[0].y >= pos[p].y - 1) return;
    const vistos = new Set(), its = t.filter(i=>{ const k = i.s+"|"+Math.round(i.x); if(vistos.has(k)) return false; vistos.add(k); return true; });
    const col = x=> x < P.data-2 ? 0 : x < P.filial-2 ? 1 : x < P.cia-2 ? 2 : x < P.loc-2 ? 3 : x < P.loc+40 ? 4 : x < P.forn-2 ? 5 : 6;
    const cel = [[],[],[],[],[],[],[]];
    its.forEach(i=>cel[col(i.x)].push(i.s));
    const ehVenda = cel[0].length===1 && /^\d+$/.test(cel[0][0]) && cel[1].some(s=>/^\d{2}\/\d{2}\/\d{2,4}$/.test(s));
    if(ehVenda){
      ult = {p, y:t[0].y, c:cel.map(c=>c.slice())};
      linhas.push(ult);
    } else if(ult && ult.p===p && ult.y - t[0].y > 0 && ult.y - t[0].y < 8.95 && !cel[0].length && !cel[1].length){
      cel.forEach((v,j)=>{ if(v.length) ult.c[j].push(...v); });
    } else ult = null;
  });
  const junto = new Set([4,5]);
  const rows = linhas.map(l=>l.c.map((v,j)=>{
    const s = v.join(junto.has(j) ? "" : " ").trim();
    if(j===5){ const n = pdfNum(s); return n===null ? s : n; }
    return s;
  }));
  return {cab, linhas:rows};
}
// Relatório em tabela (ex.: conferência do sistema): colunas pela posição do cabeçalho.
function pdfTabela(L){
  const h = L.findIndex(t=>t.length>=3 && t.filter(i=>/[A-Za-zÀ-ú]{2}/.test(i.s) && pdfNum(i.s)===null).length>=3);
  if(h<0) return null;
  const xs = L[h].map(i=>i.x), cab = L[h].map(i=>i.s);
  const col = x=>{ let c = 0; xs.forEach((v,j)=>{ if(x>=v-4) c = j; }); return c; };
  let i = h+1;
  while(i<L.length && L[i].every(t=>pdfNum(t.s)===null) && L[i].length<cab.length){ L[i].forEach(t=>{ cab[col(t.x)] += " " + t.s; }); i++; }
  const linhas = [];
  for(; i<L.length; i++){
    const cel = cab.map(()=>[]);
    L[i].forEach(t=>{ const c = col(t.x); if(cel[c][cel[c].length-1]!==t.s) cel[c].push(t.s); });
    if(cel[0].length) linhas.push(cel);
    else if(linhas.length){ const ult = linhas[linhas.length-1]; cel.forEach((v,c)=>{ if(v.length) ult[c].push(...v); }); }
  }
  const rows = linhas.filter(r=>r.filter(c=>c.length).length>=2).map(r=>r.map(c=>{ const s = c.join(" "); const n = pdfNum(s); return n!==null && !/^0\d/.test(s) ? n : s; }));
  return {cab, linhas:rows};
}
async function lerPdf(file){
  let L;
  try{ L = await pdfLinhas(new Uint8Array(await file.arrayBuffer())); }
  catch(e){ throw new Error("Não foi possível abrir o PDF. Verifique a conexão com a internet e tente de novo."); }
  if(!L.length) throw new Error("Este PDF não tem texto (parece escaneado). Use a versão em Excel/CSV ou um PDF gerado pelo sistema.");
  const txt = L.map(t=>t.map(i=>i.s).join(" ")).join("\n");
  const r = (/SALINAS TOUR/i.test(txt) && /TKT\/Loc/i.test(txt)) ? pdfFaturaSalinas2(L)
    : (/SALINAS TOUR/i.test(txt) && /\bSeq\b/.test(txt)) ? pdfFaturaSalinas(L)
    : (/Bilhete - Passageiro/.test(txt) && /SKYPLUS|SkyTeam/i.test(txt)) ? pdfFaturaSkyteam(L)
    : (/Booking/.test(txt) && /\bRAV\b/.test(txt)) ? pdfFaturaAzulViagens(L)
    : (/Factura N|Fatura N/i.test(txt) && /RLOC/.test(txt)) ? pdfFaturaAzul(L)
    : (/CONFER[ÊE]NCIA/i.test(txt) && /Localizador\/C[óo]d/i.test(txt)) ? (pdfRelConferencia(L) || pdfTabela(L)) : pdfTabela(L);
  if(!r || !r.linhas.length) throw new Error("Não encontrei uma tabela neste PDF. Use a versão em Excel ou CSV.");
  return {nome:file.name, cab:r.cab, linhas:r.linhas, aviso:r.aviso||""};
}
function lerPlanilha(file){
  if(/\.pdf$/i.test(file.name)) return lerPdf(file);
  return new Promise((ok, falha)=>{
    if(!window.XLSX){ falha(new Error("O leitor de planilhas ainda está carregando. Tente de novo em instantes.")); return; }
    const r = new FileReader();
    r.onerror = ()=>falha(new Error("Não foi possível ler o arquivo."));
    r.onload = ()=>{
      try{
        const bytes = new Uint8Array(r.result);
        let wb;
        if(/\.(csv|txt)$/i.test(file.name)){
          // CSV: decodifica (UTF-8 ou Windows-1252 do Excel) e mantém as células como texto,
          // para numBR/dataISOde lerem 1.250,00 e 01/10/2026 no padrão brasileiro.
          let texto;
          try{ texto = new TextDecoder("utf-8", {fatal:true}).decode(bytes); }
          catch(e){ texto = new TextDecoder("windows-1252").decode(bytes); }
          texto = texto.replace(/^\uFEFF/, "");
          const l1 = texto.split(/\r?\n/)[0] || "";
          const sep = (l1.match(/;/g)||[]).length >= (l1.match(/,/g)||[]).length ? ";" : (l1.indexOf("\t")>=0 ? "\t" : ",");
          wb = XLSX.read(texto, {type:"string", raw:true, FS:sep});
        } else {
          wb = XLSX.read(bytes, {type:"array", cellDates:true});
        }
        const ws = wb.Sheets[wb.SheetNames[0]];
        const aoa = XLSX.utils.sheet_to_json(ws, {header:1, raw:true, defval:""});
        let h = aoa.findIndex(row=>row.filter(c=>typeof c==="string" && c.trim() && !/^[\d.,\s()R$-]+$/.test(c)).length>=2);
        if(h<0) h = 0;
        const largura = Math.max(0, ...aoa.slice(h, h+50).map(x=>x.length));
        const cab = Array.from({length:largura}, (_,i)=>String((aoa[h]||[])[i]==null?"":(aoa[h]||[])[i]).trim() || ("Coluna "+(i+1)));
        const linhas = aoa.slice(h+1).filter(row=>row.some(c=>String(c).trim()!==""));
        if(!linhas.length){ falha(new Error("A planilha não tem linhas de dados.")); return; }
        ok({nome:file.name, cab, linhas, topo: aoa.slice(0, h).map(r=>r.filter(c=>String(c).trim()!=="").join(" ")).filter(Boolean).join(" | ")});
      }catch(e){ falha(new Error("Arquivo não reconhecido. Use .xlsx, .xls ou .csv.")); }
    };
    r.readAsArrayBuffer(file);
  });
}
function acharColuna(cab, pistas, usadas){
  const n = cab.map(normTxt);
  for(const p of pistas){ const i = n.findIndex((h,ix)=>!(usadas&&usadas.has(ix)) && (" "+h+" ").includes(" "+p)); if(i>=0) return i; }
  return -1;
}
