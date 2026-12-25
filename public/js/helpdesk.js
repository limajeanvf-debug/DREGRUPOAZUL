// Help desk dentro do sistema: as telas usam a API do módulo helpdesk-azul (montada em /helpdesk/api no servidor).
// Carregado como script comum antes do componente (ver <head> do Sistema Grupo Azul.dc.html).
const HD2_STATUS = ["Aberto","Em andamento","Aguardando agente","Resolvido","Fechado"];
const HD2_STATUS_LABEL = s => s==="Aberto" ? "Novo" : s;
const HD2_PRIOS = ["Urgente","Alta","Média","Baixa"];
const HD2_COR_STATUS = {"Aberto":["#EFF4FF","#1D4ED8"], "Em andamento":["#FFFAEB","#B54708"], "Aguardando agente":["#FDF2FA","#C11574"], "Resolvido":["#ECFDF3","#027A48"], "Fechado":["#F2F4F7","#475467"]};
const HD2_COR_PRIO = {"Urgente":["#FEF3F2","#B42318"], "Alta":["#FFF6ED","#C4320A"], "Média":["#EFF4FF","#1D4ED8"], "Baixa":["#F2F4F7","#475467"]};
const HD2_FEITO = s => s==="Resolvido" || s==="Fechado";
const LS_HD2_DEMO = "grupoAzul_hd2_demo_v1";

// Chamada ao servidor que devolve a mensagem de erro do próprio servidor ({erro} ou {error}).
async function apiJson(path, opts={}){
  if(!API_BASE_URL) return hdDemo(path, opts);
  const token = localStorage.getItem(LS_TOKEN);
  const ehForm = typeof FormData!=="undefined" && opts.body instanceof FormData;
  const headers = {...(ehForm ? {} : {"Content-Type":"application/json"}), ...(opts.headers||{})};
  if(token) headers.Authorization = "Bearer "+token;
  const res = await fetch(API_BASE_URL+path, {...opts, headers});
  let dados = null; try{ dados = await res.json(); }catch(e){ dados = null; }
  if(!res.ok){
    if(res.status===401 && /^\/api\//.test(path)){ localStorage.removeItem(LS_TOKEN); localStorage.removeItem(LS_SESSION); window.dispatchEvent(new Event("dre-sessao-expirada")); }
    const msg = (dados && (dados.erro || dados.error)) || ("erro "+res.status);
    const e = new Error(res.status===404 && !dados ? "O servidor ainda não tem esta rota: publique a versão nova." : msg); e.status = res.status; throw e;
  }
  return dados;
}
const hdApi = (p, opts)=>apiJson("/helpdesk/api"+p, opts);
// Endereço de um print/arquivo do chamado (o navegador não manda o cabeçalho de login em <img>, então o token vai na URL).
function hdAnexoUrl(id){
  if(!API_BASE_URL) return "";
  return API_BASE_URL + "/helpdesk/api/anexos/" + encodeURIComponent(id) + "?t=" + encodeURIComponent(localStorage.getItem(LS_TOKEN)||"");
}
// Prazo (SLA) em texto curto.
function hdPrazoTxt(c){
  if(HD2_FEITO(c.status)) return {txt: c.status==="Fechado" ? "Fechado" : "Resolvido", cor:"#027A48"};
  if(!c.prazoEm) return {txt:"", cor:"#64748B"};
  const diff = Date.parse(c.prazoEm) - Date.now(), abs = Math.abs(diff);
  const f = abs<3600e3 ? Math.max(1, Math.round(abs/60000))+" min" : abs<172800e3 ? Math.round(abs/3600e3)+"h" : Math.round(abs/864e5)+" dias";
  if(diff<0) return {txt:"Atrasado "+f, cor:"#B42318", atrasado:true};
  return {txt:"Vence em "+f, cor: diff<7200e3 ? "#B54708" : "#64748B"};
}
function hdWhatsUrl(tel, texto){
  const n = String(tel||"").replace(/\D/g,""); if(!n) return "";
  return "https://wa.me/" + (n.length<=11 ? "55"+n : n) + "?text=" + encodeURIComponent(texto||"");
}

// ---------- Pré-visualização: uma imitação simples do servidor do help desk, guardada neste navegador ----------
function hdDemoDados(){
  try{ const d = JSON.parse(localStorage.getItem(LS_HD2_DEMO)||"null"); if(d && Array.isArray(d.chamados)) return d; }catch(e){}
  const agora = Date.now(), h = n=>new Date(agora - n*3600e3).toISOString();
  const cfg = {sla:{Urgente:2, Alta:4, "Média":8, Baixa:24}, emailHelpdesk:"helpdesk@exemplo.com.br", telHelpdesk:"", lojas:["Azul Viagens Shopping Recife","Arranjos Express Shopping Recife","Arranjos Express Conselheiro Aguiar"],
    categorias:["Remarcação","Cancelamento","Reembolso","Emissão","Sistemas e acessos","Outros"], emissores:[], fornecedores:[], versao:"1"};
  const ch = (id, titulo, cat, prio, status, horas, cliente, loc, msgs, resp)=>({id:String(id), numero:"HD-"+String(id).padStart(6,"0"), titulo, categoria:cat, prioridade:prio, status,
    locAereo:loc, locPacote:"", descricao:titulo+". Cliente pediu retorno ainda hoje.", clienteNome:cliente, emissor:"", fornecedor:"", autorId:"2", autorNome:"Consultora Exemplo", autorEmail:"", autorTel:"81999990000",
    autorLoja:"Azul Viagens Shopping Recife", responsavelId: resp ? "1" : "", responsavelNome: resp ? "Pré-visualização" : "", criadoEm:h(horas), atualizadoEm:h(Math.max(0, horas-1)),
    prazoEm:new Date(Date.parse(h(horas)) + cfg.sla[prio]*3600e3).toISOString(), resolvidoEm: HD2_FEITO(status) ? h(1) : "", ultimaMsgPerfil:"agente", ultimaMsgEm:h(Math.max(0, horas-1)), anexos:[],
    mensagens:[{sistema:true, texto:"Chamado enviado ao help desk", em:h(horas)}].concat(msgs)});
  const d = {seq:4, cfg, chamados:[
    ch(3, "Remarcar voo de volta do cliente", "Remarcação", "Alta", "Aberto", 1, "Cliente Exemplo 1", "ABC1D2", []),
    ch(2, "Reembolso de taxa de embarque", "Reembolso", "Média", "Em andamento", 30, "Cliente Exemplo 2", "XYZ9K8", [{autor:"Pré-visualização", autorId:"1", perfil:"suporte", texto:"Já solicitei à cia, retorno em até 48h.", anexos:0, em:h(20)}], true),
    ch(1, "Sem acesso ao sistema de reservas", "Sistemas e acessos", "Urgente", "Resolvido", 50, "—", "", [{autor:"Pré-visualização", autorId:"1", perfil:"suporte", texto:"Senha redefinida. Teste e confirme, por favor.", anexos:0, em:h(2)}], true)]};
  localStorage.setItem(LS_HD2_DEMO, JSON.stringify(d)); return d;
}
async function hdDemo(path, opts={}){
  const d = hdDemoDados(), salvar = ()=>localStorage.setItem(LS_HD2_DEMO, JSON.stringify(d));
  const metodo = (opts.method||"GET").toUpperCase(), agora = new Date().toISOString();
  const corpo = opts.body instanceof FormData ? Object.fromEntries([...opts.body.entries()].filter(([k,v])=>typeof v==="string")) : (opts.body ? JSON.parse(opts.body) : {});
  const nArq = opts.body instanceof FormData ? opts.body.getAll("prints").length : 0;
  const eu = {id:"1", nome:"Pré-visualização", email:"previa@grupoazul.local", tel:"", loja:"", perfil:"admin"};
  const p = path.replace(/^\/helpdesk\/api/, ""), m = p.match(/^\/chamados\/(\d+)(\/\w+)?$/);
  const c = m && d.chamados.find(x=>x.id===m[1]);
  const falha = t=>{ const e = new Error(t); e.status = 400; throw e; };
  if(p==="/sessao") return {usuario:eu, config:d.cfg, emailAutomatico:false, perfilPeloSistema:true};
  if(p==="/chamados/versao") return {versao:String(d.chamados.length)+"|"+d.chamados.map(x=>x.atualizadoEm).sort().pop()};
  if(p==="/chamados" && metodo==="GET") return {chamados:d.chamados.slice().sort((a,b)=>b.atualizadoEm.localeCompare(a.atualizadoEm)), leituras:d.leituras||{}};
  if(p==="/chamados" && metodo==="POST"){
    if(!corpo.clienteNome) falha("Informe o nome do cliente."); if(!corpo.titulo) falha("Escreva um resumo do problema."); if(!corpo.descricao) falha("Descreva o que aconteceu.");
    if(!corpo.locAereo && !corpo.locPacote) falha("Informe o localizador aéreo ou o número do pacote/reserva.");
    const id = ++d.seq, prio = corpo.prioridade || "Média";
    const novo = {id:String(id), numero:"HD-"+String(id).padStart(6,"0"), titulo:corpo.titulo, categoria:corpo.categoria||"Geral", prioridade:prio, status:"Aberto", locAereo:(corpo.locAereo||"").toUpperCase(), locPacote:(corpo.locPacote||"").toUpperCase(),
      descricao:corpo.descricao, clienteNome:corpo.clienteNome, emissor:corpo.emissor||"", fornecedor:corpo.fornecedor||"", autorId:eu.id, autorNome:eu.nome, autorEmail:eu.email, autorTel:"", autorLoja:"",
      responsavelId:"", responsavelNome:"", criadoEm:agora, atualizadoEm:agora, prazoEm:new Date(Date.now() + (d.cfg.sla[prio]||8)*3600e3).toISOString(), resolvidoEm:"", ultimaMsgPerfil:"agente", ultimaMsgEm:agora,
      anexos:[], mensagens:[{sistema:true, texto:"Chamado enviado ao help desk"+(nArq ? " (os arquivos não são guardados na pré-visualização)" : ""), em:agora}]};
    d.chamados.push(novo); salvar(); return novo;
  }
  if(c && m[2]==="/mensagens"){
    const visao = corpo.visao==="suporte" ? "suporte" : "agente";
    c.mensagens.push({autor:eu.nome, autorId:eu.id, perfil:visao, texto:corpo.texto || "(arquivo anexado)", anexos:nArq, em:agora});
    if(visao==="agente" && c.status==="Aguardando agente") c.status = "Em andamento";
    c.atualizadoEm = agora; c.ultimaMsgPerfil = visao; c.ultimaMsgEm = agora; salvar(); return c;
  }
  if(c && m[2]==="/lido") return {ok:true};
  if(c && !m[2] && metodo==="PATCH"){
    const {acao, valor} = corpo, sys = t=>c.mensagens.push({sistema:true, texto:t, em:agora});
    if(acao==="status"){ c.status = valor; c.resolvidoEm = HD2_FEITO(valor) ? agora : ""; sys(eu.nome+" alterou o status para \""+HD2_STATUS_LABEL(valor)+"\""); }
    else if(acao==="prioridade"){ c.prioridade = valor; c.prazoEm = new Date(Date.parse(c.criadoEm) + (d.cfg.sla[valor]||8)*3600e3).toISOString(); sys("Prioridade alterada para "+valor); }
    else if(acao==="assumir"){ c.responsavelId = eu.id; c.responsavelNome = eu.nome; if(c.status==="Aberto") c.status = "Em andamento"; sys(eu.nome+" assumiu o chamado"); }
    else if(acao==="confirmar"){ c.status = "Fechado"; sys(eu.nome+" confirmou a solução"); }
    else if(acao==="reabrir"){ c.status = "Aberto"; c.resolvidoEm = ""; sys(eu.nome+" reabriu o chamado"); }
    c.atualizadoEm = agora; salvar(); return c;
  }
  if(p==="/config" && metodo==="PUT"){ Object.assign(d.cfg, {sla:corpo.sla, emailHelpdesk:corpo.emailHelpdesk, telHelpdesk:corpo.telHelpdesk, lojas:corpo.lojas}); salvar(); return d.cfg; }
  const l = p.match(/^\/listas\/(\w+)$/);
  if(l && metodo==="PUT"){ d.cfg[l[1]] = corpo.itens||[]; salvar(); return d.cfg; }
  falha("Ação não disponível na pré-visualização.");
}
