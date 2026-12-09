// Leitura de boleto (Contas Administrativas › Importar boleto).
// O PDF é lido só no navegador e descartado: nada do arquivo é guardado ou enviado. Fica apenas o código de barras
// (linha digitável) na conta, para copiar e pagar depois sem imprimir.
// Aceita boleto bancário (47 dígitos) e de concessionária/arrecadação (48 dígitos, começa com 8: energia, água, telefone).
// Carregado como script comum antes do componente (ver <head> do Sistema Grupo Azul.dc.html).
function bolDigitos(s){ return String(s==null ? "" : s).replace(/\D/g, ""); }
function bolMod10(num){
  let soma = 0, peso = 2;
  for(let i=num.length-1; i>=0; i--){ let p = (+num[i]) * peso; if(p>9) p = Math.floor(p/10) + p%10; soma += p; peso = peso===2 ? 1 : 2; }
  const r = soma % 10; return r===0 ? 0 : 10 - r;
}
function bolMod11Banco(num){ // dígito geral do código de barras bancário
  let soma = 0, peso = 2;
  for(let i=num.length-1; i>=0; i--){ soma += (+num[i]) * peso; peso = peso===9 ? 2 : peso + 1; }
  const r = 11 - (soma % 11); return (r===0 || r===10 || r===11) ? 1 : r;
}
function bolMod11Arrec(num){
  let soma = 0, peso = 2;
  for(let i=num.length-1; i>=0; i--){ soma += (+num[i]) * peso; peso = peso===9 ? 2 : peso + 1; }
  const r = soma % 11; return (r===0 || r===1) ? 0 : r===10 ? 1 : 11 - r;
}
const BOL_BANCOS = {"001":"Banco do Brasil","033":"Santander","104":"Caixa","237":"Bradesco","341":"Itaú","260":"Nubank","077":"Inter","336":"C6","212":"Banco Original","748":"Sicredi","756":"Sicoob","422":"Safra","041":"Banrisul","070":"BRB","004":"Banco do Nordeste","208":"BTG","290":"PagBank","323":"Mercado Pago","380":"PicPay","403":"Cora"};
const BOL_SEGMENTOS = {"1":"Prefeitura","2":"Saneamento (água)","3":"Energia elétrica e gás","4":"Telecomunicações","5":"Órgão do governo","6":"Carnê / empresa","7":"Multa de trânsito"};
const ISO = d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
// Fator de vencimento: dias desde 07/10/1997; a partir de 22/02/2025 o fator recomeça em 1000. Fica a data mais perto de hoje.
function bolVencFator(fator, hoje){
  if(!(fator>0)) return "";
  hoje = hoje || new Date();
  const dia = 864e5, velho = new Date(Date.UTC(1997,9,7) + fator*dia), novo = new Date(Date.UTC(2025,1,22) + (fator-1000)*dia);
  const d = Math.abs(velho - hoje) <= Math.abs(novo - hoje) ? velho : novo;
  return d.toISOString().slice(0,10);
}
/** Confere a linha digitável (47 ou 48 dígitos) e tira dela o que dá: tipo, banco/segmento, valor e vencimento. */
function bolAnalisar(txt, hoje){
  const d = bolDigitos(txt);
  if(d.length===47){
    const c1 = d.slice(0,10), c2 = d.slice(10,21), c3 = d.slice(21,32);
    if(bolMod10(c1.slice(0,9))!==+c1[9] || bolMod10(c2.slice(0,10))!==+c2[10] || bolMod10(c3.slice(0,10))!==+c3[10]) return null;
    const barras = d.slice(0,4) + d[32] + d.slice(33,47) + d.slice(4,9) + d.slice(10,20) + d.slice(21,31);
    if(bolMod11Banco(barras.slice(0,4) + barras.slice(5))!==+barras[4]) return null;
    const valor = +d.slice(37,47) / 100;
    return {tipo:"bancario", linha:d, barras, banco: BOL_BANCOS[d.slice(0,3)] || ("Banco " + d.slice(0,3)),
      valor: valor || null, vencimento: bolVencFator(+d.slice(33,37), hoje)};
  }
  if(d.length===48 && d[0]==="8"){
    const blocos = [0,1,2,3].map(i=>d.slice(i*12, i*12+12));
    const mod = (d[2]==="6" || d[2]==="8") ? bolMod10 : bolMod11Arrec;
    if(blocos.some(b=>mod(b.slice(0,11))!==+b[11])) return null;
    const barras = blocos.map(b=>b.slice(0,11)).join("");
    const valor = (d[2]==="6" || d[2]==="7") ? +barras.slice(4,15) / 100 : 0;
    return {tipo:"arrecadacao", linha:d, barras, banco: BOL_SEGMENTOS[d[1]] || "Arrecadação", valor: valor || null, vencimento:""};
  }
  return null;
}
/** Linha digitável formatada como impressa no boleto. */
function bolFormatar(linha){
  const d = bolDigitos(linha);
  if(d.length===47) return d.slice(0,5)+"."+d.slice(5,10)+" "+d.slice(10,15)+"."+d.slice(15,21)+" "+d.slice(21,26)+"."+d.slice(26,32)+" "+d[32]+" "+d.slice(33);
  if(d.length===48) return [0,1,2,3].map(i=>d.slice(i*12, i*12+11)+"-"+d[i*12+11]).join(" ");
  return d;
}
/** Procura a linha digitável num texto (com pontos, espaços e traços) e confere os dígitos. */
function bolAcharNoTexto(texto, hoje){
  const t = String(texto||"");
  const trechos = t.match(/\d[\d.\s-]{40,}\d/g) || [];
  for(const tr of trechos){
    const d = bolDigitos(tr);
    for(const n of [48, 47]) for(let i=0; i+n<=d.length; i++){ const r = bolAnalisar(d.slice(i, i+n), hoje); if(r) return r; }
  }
  return null;
}
function bolBRparaISO(s){ const m = String(s||"").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3]+"-"+m[2]+"-"+m[1] : ""; }
/** Lê o PDF do boleto no navegador. Volta {linha, valor, vencimento, beneficiario, banco, tipo} ou lança erro. */
async function lerBoletoPdf(file){
  const pdfjs = await carregarPdfjs();
  const doc = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  let texto = "";
  // O boleto costuma estar na primeira ou na última página (faturas de cartão trazem o boleto no fim).
  const paginas = [...new Set([1, 2, doc.numPages-1, doc.numPages, ...Array.from({length:Math.min(doc.numPages, 20)}, (_,i)=>i+1)])].filter(n=>n>=1 && n<=doc.numPages);
  for(const p of paginas){ const tc = await (await doc.getPage(p)).getTextContent(); texto += " " + tc.items.map(i=>i.str).join(" "); }
  texto = texto.replace(/\s+/g, " ");
  if(!texto.trim()) throw new Error("O PDF não tem texto (parece uma imagem escaneada). Cole o código de barras no campo Código de barras.");
  const r = bolAcharNoTexto(texto);
  if(!r) throw new Error("Não encontrei uma linha digitável válida neste PDF. Cole o código de barras no campo Código de barras.");
  // Vencimento e valor impressos: completam o que o código não traz (concessionárias) e conferem o resto.
  const mv = texto.match(/Vencimento\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i) || texto.match(/Data de Vencimento\s*(\d{2}\/\d{2}\/\d{4})/i);
  if(!r.vencimento && mv) r.vencimento = bolBRparaISO(mv[1]);
  const mval = texto.match(/Valor (?:do Documento|a pagar|cobrado|total)\s*:?\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/i);
  if(!r.valor && mval) r.valor = parseFloat(mval[1].replace(/\./g,"").replace(",","."));
  // Beneficiário: o nome que vem antes de um CNPJ, logo depois do rótulo "Beneficiário"/"Cedente".
  // Só letras (sem números, barras ou vírgulas) antes do CNPJ; fica com as últimas palavras.
  const NOME_CNPJ = /([A-ZÀ-Ú][A-ZÀ-Ú&.'\s]{1,80}?)\s*-?\s*(?:CNPJ\s*:?\s*)?\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/;
  let benef = "";
  for(const m of texto.matchAll(/Benefici\s*[aá]\s*rio|BENEFICI[AÁ]RIO|Cedente|CEDENTE/g)){
    const trecho = texto.slice(m.index + m[0].length, m.index + m[0].length + 260).replace(/^[\s\/:]*(?:CPF|CNPJ|Endere[çc]o|Final|\(Cedente\)|[\/\s])*/i, " ");
    const n = trecho.match(NOME_CNPJ); if(n){ benef = n[1]; break; }
  }
  if(!benef){ const n = texto.match(NOME_CNPJ); if(n) benef = n[1]; }
  benef = benef.trim().split(/\s+/).filter(w=>!/^(CPF|CNPJ|NOME|DO|DA|DE|ENDERE[ÇC]O|BENEFICI[AÁ]RIO|CEDENTE|PAGADOR|SACADO)$/i.test(w)).slice(-6).join(" ");
  if(benef.replace(/[^A-ZÀ-Ú]/g, "").length < 4) benef = "";
  r.beneficiario = benef.replace(/\s+/g, " ").replace(/^(?:CNPJ|CPF|ENDERE[ÇC]O|NOME DO|DO|DE)\b[\s\/]*/i, "").replace(/[\s.,-]+$/, "").trim();
  return r;
}
// Tipo da conta a partir do beneficiário/segmento: devolve um dos tipos cadastrados, ou "" se nenhum combinar.
const BOL_TIPOS = [[/neoenergia|celpe|energia|eletric|cemig|enel|light|coelba|cosern|equatorial|\bluz\b/i, /energia|luz/i],
  [/compesa|sabesp|saneamento|\bagua\b|água|embasa|cagece|caern/i, /agua|água/i],
  [/vivo|claro|\btim\b|\boi\b|telefon|algar|nextel/i, /telefon/i],
  [/internet|fibra|net ?servi|brisanet|evolnet|provedor|telecom/i, /internet/i],
  [/condom|administradora/i, /condom/i], [/aluguel|imobili|locacao|locação/i, /aluguel/i],
  [/contab|contador/i, /contab/i], [/prefeitura|iptu|receita federal|darf|das\b|simples nacional|sefaz/i, /impost|iptu/i]];
function bolTipoSugerido(texto, tipos){
  const t = String(texto||"");
  for(const [rx, alvo] of BOL_TIPOS) if(rx.test(t)){ const achou = (tipos||[]).find(x=>alvo.test(x)); if(achou) return achou; }
  return "";
}
