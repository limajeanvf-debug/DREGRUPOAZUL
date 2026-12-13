// Comercial › Check-in: lê o relatório "SISTEMA DRE - CHECK IN" (PDF do Wintour), separa os trechos de voo,
// mantém só os que ainda vão acontecer e prepara o check-in nos sites da Azul, LATAM e GOL.
// O PDF é lido no navegador; ao servidor vão só os trechos futuros (localizador, passageiro, voo, data).
const CK_CIAS = {
  azul:  {nome:"Azul",  cor:"#1D4ED8", url:"https://www.voeazul.com.br/br/pt/home/azulwebcheckin", abre:72, codigos:["AD"]},
  latam: {nome:"LATAM", cor:"#B4235A", url:"https://www.latamairlines.com/br/pt/check-in", abre:48, codigos:["LA","JJ"]},
  gol:   {nome:"GOL",   cor:"#E8600C", url:"https://b2c.voegol.com.br/check-in/", abre:48, codigos:["G3"]},
};
function ckCiaDe(cod){ const c = String(cod||"").toUpperCase(); return Object.keys(CK_CIAS).find(k=>CK_CIAS[k].codigos.includes(c)) || ""; }
const ckISO = (d)=>{ const m = String(d||"").match(/(\d{2})\/(\d{2})\/(\d{2,4})/); if(!m) return ""; const a = m[3].length===2 ? "20"+m[3] : m[3]; return a+"-"+m[2]+"-"+m[1]; };
const ckHora = (h)=>{ const m = String(h||"").match(/(\d{1,2}):(\d{2})/); return m ? m[1].padStart(2,"0")+":"+m[2] : ""; };
// "KIESFCKIESFC" (repetido) → "KIESFC"; "OMFCFC-2" → "OMFCFC".
function ckLocalizador(s){
  let t = String(s||"").toUpperCase().replace(/[^A-Z0-9-]/g,"").replace(/-\d+$/,"");
  if(t.length===12 && t.slice(0,6)===t.slice(6)) t = t.slice(0,6);
  return t;
}
// Trechos de voo dentro da "Rota Resumida". Formatos vistos:
//   "AD 4460 22/02/2026 13:10 BEL> 14:15 22/02/2026 MAB"   "LA 3391 05/05/2026 04:15 PNZ > 07:00 GRU"
//   "REC/FOR AD 4655 12/02/26 08:05 09:25"                 "RECIFE (REC) 12:55<> SÃO LUÍS(SLZ) 14:55"  "REC/CNF/REC"
function ckTrechos(rota, ini, ciaCol){
  const t = String(rota||"").replace(/\s+/g," ").trim(), out = [];
  const RX = /(?:\b([A-Z]{3})\/([A-Z]{3})(?:\/[A-Z]{3})*\s+)?\b([A-Z][A-Z0-9])\s?(\d{2,4})\s+(\d{2}\/\d{2}\/\d{2,4})\s+(\d{1,2}:\d{2})\s*([A-Z]{3})?\s*>?\s*(\d{1,2}:\d{2})?(?:\s+\d{2}\/\d{2}\/\d{2,4})?\s*([A-Z]{3})?/g;
  let m;
  while((m = RX.exec(t))){
    const org = m[1] || m[7] || "", dst = m[2] || m[9] || "";
    out.push({cia:m[3], voo:m[4], data:ckISO(m[5]), partida:ckHora(m[6]), chegada:ckHora(m[8]), origem:org, destino:dst});
  }
  if(out.length) return out;
  // Sem número de voo: usa os aeroportos e a data de início da viagem.
  // "REC/MCO/REC": ida na data de início e volta na data de fim.
  const cods = (t.match(/\(([A-Z]{3})\)/g)||[]).map(x=>x.slice(1,4));
  const barra = t.match(/^([A-Z]{3}(?:\/[A-Z]{3})+)/);
  const aero = barra ? barra[1].split("/") : cods;
  const cia = String(ciaCol||"").toUpperCase(), data = ckISO(ini) || ckISO(t);
  if(!ckCiaDe(cia) || aero.length<1 || !data) return out;
  out.push({cia, voo:"", data, partida:ckHora((t.match(/(\d{1,2}:\d{2})/)||[])[1]), chegada:"", origem:aero[0], destino:aero[1]||""});
  const fim = ckISO(arguments[3]);
  if(aero.length>=3 && fim && fim!==data) out.push({cia, voo:"", data:fim, partida:"", chegada:"", origem:aero[aero.length-2], destino:aero[aero.length-1]});
  return out;
}
async function pdfCheckin(file){
  const pdfjs = await carregarPdfjs();
  const doc = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const regs = [];
  for(let p=1; p<=doc.numPages; p++){
    const pg = await doc.getPage(p), esc = pg.view[2]/842.25;
    const it = (await pg.getTextContent()).items.filter(i=>i.str && i.str.trim()).map(i=>({s:i.str.trim(), x:i.transform[4]/esc, y:i.transform[5]}));
    const hLoc = it.find(i=>/^Localizador/i.test(i.s));
    if(!hLoc){ if(p===1) return null; continue; }
    const hy = hLoc.y, col = n=>{ const h = it.find(i=>Math.abs(i.y-hy)<1 && i.s.toLowerCase().startsWith(n)); return h ? h.x : null; };
    const X = {filial:col("filial"), loc:hLoc.x, venda:col("data"), produto:col("produto"), cia:col("cia"), ini:col("dt. in"), fim:col("dt. fim"), rota:col("rota"), pax:col("pax")};
    const cols = Object.entries(X).filter(([k,v])=>v!=null).sort((a,b)=>a[1]-b[1]);
    const colDe = x=>{ let c = cols[0][0]; cols.forEach(([k,v])=>{ if(x>=v-3) c = k; }); return c; };
    const corpo = it.filter(i=>i.y<hy-12);
    const ancoras = corpo.filter(i=>/^\d{1,3}$/.test(i.s) && Math.abs(i.x-X.filial)<6).map(i=>({y:i.y, cel:{}})).sort((a,b)=>b.y-a.y);
    corpo.forEach(i=>{
      let r = ancoras.find(a=>Math.abs(a.y-i.y)<=0.3);
      if(!r){ const acima = ancoras.filter(a=>a.y>i.y); r = acima[acima.length-1]; }
      if(!r) return;
      const c = colDe(i.x); (r.cel[c] = r.cel[c] || []).push(i);
    });
    ancoras.forEach(a=>{
      const v = k=>(a.cel[k]||[]).sort((u,w)=>w.y-u.y || u.x-w.x).map(z=>z.s).join(" ").replace(/\s+/g," ").trim();
      regs.push({filial:v("filial"), loc:ckLocalizador((a.cel.loc||[]).sort((u,w)=>w.y-u.y)[0] ? a.cel.loc[0].s : ""), venda:v("venda"), produto:v("produto"),
        cia:v("cia"), ini:v("ini"), fim:v("fim"), rota:v("rota"), pax:v("pax")});
    });
  }
  return regs;
}
// Trechos futuros (a partir de hoje, no fuso de Recife), um por voo, com a cia de check-in.
function ckFuturos(regs, hoje){
  const h = hoje || new Date(Date.now()-3*3600e3).toISOString().slice(0,10);
  const vistos = new Set(), out = [];
  regs.forEach(r=>{
    if(!r.loc || r.loc.length<5) return;
    ckTrechos(r.rota, r.ini, r.cia, r.fim).forEach(t=>{
      if(!t.data || t.data<h) return;
      const k = r.loc+"|"+t.cia+t.voo+"|"+t.data+"|"+t.origem;
      if(vistos.has(k)) return; vistos.add(k);
      out.push({id:k, loc:r.loc, pax:r.pax, filial:r.filial, produto:r.produto, ...t, ciaCheckin: ckCiaDe(t.cia)});
    });
  });
  return out.sort((a,b)=>(a.data+a.partida).localeCompare(b.data+b.partida));
}
// Sobrenome e nome do 1º passageiro ("SILVA/MARIA JOSE", "FILHO/ FRANCISCO TUDE MELO", "LUIZ SILVA").
function ckPassageiro(pax){
  const p = String(pax||"").split(/[,+*]| E /)[0].trim();
  if(p.includes("/")){ const [s, n] = p.split("/"); return {sobrenome:s.trim(), nome:(n||"").trim()}; }
  const w = p.split(/\s+/); return {sobrenome:w.length>1 ? w[w.length-1] : p, nome:w.length>1 ? w.slice(0,-1).join(" ") : ""};
}
const ckTitulo = s=>String(s||"").toLowerCase().replace(/\s*\/\s*/g," / ").replace(/(^|[\s(])\S/g, c=>c.toUpperCase());
// Link que a extensão "Check-in Grupo Azul" lê para preencher o site da cia (dados no #hash, nunca vão a servidor).
function ckLinkCheckin(t){
  const c = CK_CIAS[t.ciaCheckin]; if(!c) return "";
  const p = ckPassageiro(t.pax);
  const dados = {loc:t.loc, origem:t.origem, destino:t.destino, sobrenome:p.sobrenome, nome:p.nome, cia:t.ciaCheckin};
  return c.url + "#gacheckin=" + encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(dados)))));
}
function ckWhatsUrl(fone, texto){
  let d = String(fone||"").replace(/\D/g,""); if(d.length===10 || d.length===11) d = "55"+d;
  return "https://web.whatsapp.com/send?phone="+d+"&text="+encodeURIComponent(texto);
}
function ckMensagem(t){
  const p = ckPassageiro(t.pax), nome = ckTitulo(p.nome.split(" ")[0] || p.sobrenome);
  const quando = t.data.split("-").reverse().join("/") + (t.partida ? " às "+t.partida : "");
  return "Olá, "+nome+"! Aqui é da Azul Viagens Shopping Recife. ✈️\nSeu check-in do voo "+t.cia+(t.voo ? " "+t.voo : "")+" ("+(t.origem||"")+" → "+(t.destino||"")+"), em "+quando+
    ", localizador "+t.loc+", foi realizado. Segue o seu cartão de embarque.\nBoa viagem!";
}
// Lista de telefones (planilha ou CSV): acha a coluna do localizador (ou do nome) e a do telefone.
function ckTelefonesDe(p){
  const n = p.cab.map(normTxt);
  const cLoc = n.findIndex(h=>/localiz|reserva|pnr|confirma/.test(h)), cNome = n.findIndex(h=>/pax|passageir|cliente|nome/.test(h));
  const cFone = n.findIndex(h=>/fone|telefone|celular|whats|contato/.test(h));
  if(cFone<0 || (cLoc<0 && cNome<0)) return null;
  const porLoc = {}, porNome = {};
  p.linhas.forEach(r=>{ const f = String(r[cFone]==null?"":r[cFone]).replace(/\D/g,""); if(f.length<10) return;
    if(cLoc>=0){ const l = ckLocalizador(r[cLoc]); if(l) porLoc[l] = f; }
    if(cNome>=0){ const k = normTxt(r[cNome]); if(k) porNome[k] = f; } });
  return {porLoc, porNome};
}
