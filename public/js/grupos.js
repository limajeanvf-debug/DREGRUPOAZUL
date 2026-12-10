// Calendário de grupos: lê o print da reserva (OCR no navegador), monta o calendário de prazos e os avisos.
// O print nunca sai do navegador: só os campos conferidos (localizador, trechos, prazo, valor, emissor) são salvos.
const LS_GRUPOS = "grupoAzul_grupos_v1";
const GR_TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/";
const GR_CORE = "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1";
const GR_LANG = "https://cdn.jsdelivr.net/npm/@tesseract.js-data/por/4.0.0_best_int";
// Avisos por e-mail: 3 dias antes, 1 dia antes e no dia do prazo.
const GR_AVISOS = [{k:"d3", dias:3, label:"3 dias antes"}, {k:"d1", dias:1, label:"1 dia antes"}, {k:"d0", dias:0, label:"no dia"}];

let _tess = null;
function carregarTesseract(){
  if(window.Tesseract) return Promise.resolve(window.Tesseract);
  if(!_tess) _tess = new Promise((ok, falha)=>{
    const s = document.createElement("script"); s.src = GR_TESS + "tesseract.min.js";
    s.onload = ()=>ok(window.Tesseract); s.onerror = ()=>{ _tess = null; falha(new Error("Não foi possível carregar o leitor de imagens. Verifique a internet e tente de novo.")); };
    document.head.appendChild(s);
  });
  return _tess;
}
// Amplia 2x e aumenta o contraste: o texto claro sobre fundo azul e os números pequenos ficam legíveis.
function grPreparar(file){
  return new Promise((ok, falha)=>{
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = ()=>{
      const k = img.width > 1800 ? 1 : 2;
      const c = document.createElement("canvas"); c.width = img.width*k; c.height = img.height*k;
      const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
      let mn = 255, mx = 0; const L = new Uint8ClampedArray(px.length/4);
      for(let i=0, j=0; i<px.length; i+=4, j++){ const v = Math.round(px[i]*0.299 + px[i+1]*0.587 + px[i+2]*0.114); L[j] = v; if(v<mn) mn = v; if(v>mx) mx = v; }
      const esc = mx>mn ? 255/(mx-mn) : 1;
      for(let i=0, j=0; i<px.length; i+=4, j++){ const v = (L[j]-mn)*esc; px[i] = px[i+1] = px[i+2] = v; }
      g.putImageData(d, 0, 0); URL.revokeObjectURL(url); ok(c);
    };
    img.onerror = ()=>{ URL.revokeObjectURL(url); falha(new Error("Imagem não reconhecida. Use PNG ou JPG (print da tela).")); };
    img.src = url;
  });
}
// Lê o print: texto em linhas + uma segunda leitura só da área do localizador (letras e números).
async function lerPrintReserva(file, progresso){
  const T = await carregarTesseract();
  const canvas = await grPreparar(file);
  const w = await T.createWorker("por", 1, {workerPath: GR_TESS + "worker.min.js", corePath: GR_CORE, langPath: GR_LANG,
    logger: m=>{ if(progresso && m && m.status==="recognizing text") progresso(Math.round((m.progress||0)*100)); }});
  try{
    await w.setParameters({tessedit_pageseg_mode: "6"});
    const r = await w.recognize(canvas, {}, {text:true, blocks:true});
    const palavras = [];
    (r.data.blocks||[]).forEach(b=>(b.paragraphs||[]).forEach(p=>(p.lines||[]).forEach(l=>(l.words||[]).forEach(x=>palavras.push(x)))));
    let loc = "";
    const rot = palavras.find(x=>/localizador/i.test(x.text));
    if(rot){
      const b = rot.bbox, h = b.y1 - b.y0;
      await w.setParameters({tessedit_pageseg_mode: "7", tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"});
      const r2 = await w.recognize(canvas, {rectangle:{left:Math.max(0, Math.round(b.x0-3*h)), top:Math.round(b.y1+h*0.3), width:Math.round((b.x1-b.x0)+6*h), height:Math.round(h*2.6)}});
      const m = (r2.data.text||"").replace(/\s/g,"").match(/[A-Z0-9]{5,8}/); if(m) loc = m[0];
    }
    return grInterpretar(r.data.text||"", loc);
  } finally { try{ await w.terminate(); }catch(e){} }
}
const grHora = t=>{ if(!t) return ""; const d = String(t).replace(/\D/g,""); if(d.length<3) return ""; const h = d.slice(0, d.length-2).padStart(2,"0"), m = d.slice(-2); return +h<24 && +m<60 ? h+":"+m : ""; };
const grISO = br=>{ const m = String(br||"").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3]+"-"+m[2]+"-"+m[1] : ""; };
// Texto do print → campos. Tudo vem para conferência antes de salvar.
function grInterpretar(texto, locCrop){
  const t = String(texto||"").replace(/[|]/g," ").replace(/[ \t]+/g," ");
  const out = {localizador:"", status:"", prazoData:"", prazoHora:"", trechos:[], valor:0, cia:""};
  // Localizador: leitura da área própria; se não houver, o primeiro código de 6 letras/números depois do rótulo.
  const cand = s=>s && /[A-Z]/.test(s) && /^[A-Z0-9]{5,8}$/.test(s);
  if(cand(locCrop)) out.localizador = locCrop;
  else { const m = t.match(/Localizador[\s\S]{0,120}?\b([A-Z0-9]{6})\b/); if(m && cand(m[1]) && !/^(STATUS|ORIGEM)$/.test(m[1])) out.localizador = m[1]; }
  const st = t.match(/\b(Hold|Confirmad[oa]|Emitid[oa]|Cancelad[oa]|Pendente|Bloqueado)\b/i); if(st) out.status = st[1];
  const pz = t.match(/Prazo[\s\S]{0,40}?(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:?\d{2})/i) || t.match(/(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2}):\d{2}/);
  if(pz){ out.prazoData = grISO(pz[1]); out.prazoHora = grHora(pz[2]); }
  const RX = /\b([A-Z0-9]{2})\s*[—–-]?\s*(\d{3,4})\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]*?)\s*\(([A-Z]{3})[):]?\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]*?)\s*\(([A-Z]{3})\)?\s+(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{1,2}:?\d{2}))?(?:\s+(\d{1,2}:?\d{2}))?/g;
  let m;
  while((m = RX.exec(t))){
    out.trechos.push({cia:m[1], voo:m[2], origem:m[3].trim(), origemCod:m[4], destino:m[5].trim(), destinoCod:m[6], data:grISO(m[7]), partida:grHora(m[8]), chegada:grHora(m[9])});
  }
  if(out.trechos.length) out.cia = out.trechos[0].cia;
  const tv = t.match(/Total\s*Geral\s*R?\$?\s*([\d.]+,\d{2})/i); if(tv) out.valor = numBR(tv[1]);
  return out;
}
// Grupo a partir dos campos lidos: origem/destino do 1º trecho; volta = último trecho que retorna à origem.
function grDoPrint(p){
  const tr = p.trechos||[], ida = tr[0], ult = tr[tr.length-1];
  const volta = tr.length>1 && ult && ida && ult.destinoCod===ida.origemCod ? ult : null;
  return {localizador:p.localizador||"", statusReserva:p.status||"", prazoData:p.prazoData||"", prazoHora:p.prazoHora||"",
    origem: ida ? ida.origem+" ("+ida.origemCod+")" : "", destino: ida ? ida.destino+" ("+ida.destinoCod+")" : "",
    ida: ida ? ida.data : "", volta: volta ? volta.data : "", cia: p.cia||"", trechos: tr, valor: p.valor||0, emissorId:"", obs:""};
}
// Dias corridos até o prazo, no fuso de Recife.
function grDiasAte(prazoData, hoje){
  if(!prazoData) return null;
  const h = hoje || new Date(Date.now() - 3*3600e3).toISOString().slice(0,10);
  return Math.round((Date.parse(prazoData+"T00:00:00Z") - Date.parse(h+"T00:00:00Z"))/864e5);
}
function grSituacao(g, hoje){
  if(g.status==="pago") return {txt:"Pago", cor:"#047857", bg:"#ECFDF3", borda:"#ABEFC6"};
  if(g.status==="cancelado") return {txt:"Cancelado", cor:"#667085", bg:"#F2F4F7", borda:"#D0D5DD"};
  const d = grDiasAte(g.prazoData, hoje);
  if(d==null) return {txt:"Sem prazo", cor:"#667085", bg:"#F2F4F7", borda:"#D0D5DD"};
  if(d<0) return {txt:"Vencido há "+(-d)+(d===-1?" dia":" dias"), cor:"#B42318", bg:"#FEF3F2", borda:"#FECDCA"};
  if(d===0) return {txt:"Paga hoje", cor:"#B42318", bg:"#FEF3F2", borda:"#FECDCA"};
  if(d<=3) return {txt:"Faltam "+d+(d===1?" dia":" dias"), cor:"#B54708", bg:"#FFFAEB", borda:"#FEDF89"};
  return {txt:"Faltam "+d+" dias", cor:"#1D4ED8", bg:"#EFF4FF", borda:"#C7D7FE"};
}
const grDataBR = iso=>iso ? iso.split("-").reverse().join("/") : "";
// Mensagem do aviso (e-mail e WhatsApp usam o mesmo texto).
function grMensagem(g, emissor){
  const sit = grDiasAte(g.prazoData);
  const quando = sit==null ? "" : sit<0 ? "VENCIDO em " : sit===0 ? "HOJE, " : sit===1 ? "amanhã, " : "em "+sit+" dias, ";
  return ["*Pagamento de grupo* · Azul Viagens Shopping Recife",
    "Localizador: "+(g.localizador||"—"),
    "Trecho: "+(g.origem||"—")+" → "+(g.destino||"—"),
    "Ida: "+(grDataBR(g.ida)||"—")+(g.volta ? " · Volta: "+grDataBR(g.volta) : ""),
    "Prazo para pagamento: "+quando+grDataBR(g.prazoData)+(g.prazoHora ? " às "+g.prazoHora : ""),
    g.valor ? "Valor: "+formatMoeda(g.valor) : "",
    emissor ? "Emissor: "+emissor.nome : ""].filter(Boolean).join("\n");
}
function grWhatsUrl(fone, texto){
  let d = String(fone||"").replace(/\D/g,""); if(d.length===10 || d.length===11) d = "55"+d;
  return "https://wa.me/"+d+"?text="+encodeURIComponent(texto);
}
