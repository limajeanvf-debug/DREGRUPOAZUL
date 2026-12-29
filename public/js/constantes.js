// Constantes do sistema: meses, lojas, categorias do DRE, chaves de armazenamento local e perfis de permissão.
// Carregado como script comum antes do componente (ver <head> do Sistema Grupo Azul.dc.html).
// Versão do sistema, mostrada no menu lateral e na tela de login. Atualize a cada deploy:
// 1º número = mudança grande, 2º = tela ou recurso novo, 3º = correção. A data é a do deploy (aaaa-mm-dd).
const VERSAO_SISTEMA = "2.9.0", VERSAO_DATA = "2026-12-25";
const MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
// De 2025 até o ano que vem: a competência vigente sempre existe na lista de anos.
const YEARS = Array.from({length: Math.max(3, new Date().getFullYear() - 2025 + 2)}, (_,i)=>2025+i);
const UNIT_DEFS = [
{name:"Loja Azul Viagens Shopping Recife",tipo:"turismo",cor:"#1d4ed8"},
{name:"Loja Azul Viagens João Roma",tipo:"turismo",cor:"#2563eb"},
{name:"Sonho Azul",tipo:"turismo",cor:"#0ea5e9"},
{name:"Loja Arranjos Express Shopping Recife",tipo:"arranjos",cor:"#ec4899"},
{name:"Loja Arranjos Express Conselheiro Aguiar",tipo:"arranjos",cor:"#f43f5e"},
];
const CATEGORIES = [
{key:"faturamento",label:"Faturamento"},
{key:"receita",label:"Receita"},
{key:"deducao",label:"Deduções da Receita"},
{key:"ocupacao",label:"Ocupação"},
{key:"pessoal",label:"Pessoal"},
{key:"marketing",label:"Marketing"},
{key:"outras_despesas",label:"Outras Despesas"},
{key:"custos_extras",label:"Custos Extras"},
{key:"passivo",label:"Passivo"},
{key:"pro_labore",label:"Pró-labore"},
];
const DETAIL_ROWS = [
{id:"fat_pacote",label:"Faturamento Venda de Pacote Azul Viagens",cat:"faturamento",tipo:"turismo"},
{id:"fat_aereo",label:"Faturamento Venda de Aéreo Azul Linhas",cat:"faturamento",tipo:"turismo"},
{id:"fat_consolidadoras",label:"Faturamento Consolidação",cat:"faturamento",tipo:"turismo"},
{id:"fat_arranjos",label:"Faturamento Venda de Arranjos",cat:"faturamento",tipo:"arranjos"},
{id:"fat_outros",label:"Faturamento Outros Serviços",cat:"faturamento",tipo:"turismo"},
// Sonho Azul unificada na Loja Recife (a partir de Novembro/2026): faturamento e receita da Sonho em linhas próprias.
{id:"fat_sonho_pacote",label:"Sonho Azul · Faturamento Pacote Azul Viagens",cat:"faturamento",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"fat_sonho_aereo",label:"Sonho Azul · Faturamento Aéreo Azul Linhas",cat:"faturamento",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"fat_sonho_consol",label:"Sonho Azul · Faturamento Consolidação",cat:"faturamento",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"fat_sonho_outros",label:"Sonho Azul · Faturamento Outros Serviços",cat:"faturamento",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},

{id:"rec_pacote",label:"Receita Venda de Pacote",cat:"receita",tipo:"turismo"},
{id:"rec_aereo",label:"Receita Venda de Aéreo Azul Linhas",cat:"receita",tipo:"turismo"},
{id:"rec_inc_av",label:"Incentivo Azul Viagens",cat:"receita",tipo:"turismo"},
{id:"rec_inc_al",label:"Incentivo Azul Linhas",cat:"receita",tipo:"turismo"},
{id:"rec_ancil",label:"Receita de Consolidação",cat:"receita",tipo:"turismo"},
{id:"rec_inc_ac",label:"Incentivo Ação Comercial",cat:"receita",tipo:"turismo"},
{id:"rec_outros",label:"Receita Outros",cat:"receita",tipo:"turismo"},
{id:"rec_markup",label:"Mark-up",cat:"receita",tipo:"turismo"},
{id:"rec_sonho_pacote",label:"Sonho Azul · Receita Venda de Pacote",cat:"receita",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"rec_sonho_aereo",label:"Sonho Azul · Receita Aéreo Azul Linhas",cat:"receita",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"rec_sonho_inc_av",label:"Sonho Azul · Incentivo Azul Viagens",cat:"receita",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"rec_sonho_inc_al",label:"Sonho Azul · Incentivo Azul Linhas",cat:"receita",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"rec_sonho_ancil",label:"Sonho Azul · Receita de Consolidação",cat:"receita",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"rec_sonho_inc_ac",label:"Sonho Azul · Incentivo Ação Comercial",cat:"receita",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"rec_sonho_outros",label:"Sonho Azul · Receita Outros",cat:"receita",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"rec_sonho_markup",label:"Sonho Azul · Mark-up",cat:"receita",tipo:"turismo",loja:"Loja Azul Viagens Shopping Recife",grupo:"sonho"},
{id:"rec_arranjos",label:"Receita Venda de Arranjos",cat:"receita",tipo:"arranjos"},

{id:"ded_imp",label:"Imposto sobre as Vendas",cat:"deducao"},
{id:"ocu_aluguel",label:"Aluguel",cat:"ocupacao"},
{id:"ocu_cond",label:"Condomínio",cat:"ocupacao"},
{id:"ocu_fundo",label:"Fundo de Propaganda",cat:"ocupacao"},
{id:"ocu_iptu",label:"IPTU",cat:"ocupacao"},
{id:"ocu_ar",label:"Ar Condicionado",cat:"ocupacao"},
{id:"ocu_taxa",label:"Taxa de Administração",cat:"ocupacao"},
{id:"ocu_manut",label:"Manutenção / Limpeza",cat:"ocupacao"},
{id:"ocu_energia",label:"Energia Elétrica",cat:"ocupacao"},
{id:"ocu_agua",label:"Água",cat:"ocupacao"},
{id:"ocu_telefone",label:"Telefone",cat:"ocupacao"},
{id:"ocu_seguro",label:"Seguro",cat:"ocupacao"},
{id:"ocu_internet",label:"Internet",cat:"ocupacao"},
{id:"ocu_outras",label:"Outras Despesas de Ocupação",cat:"ocupacao"},
{id:"pes_sal",label:"Salários Funcionários",cat:"pessoal"},
{id:"pes_comis",label:"Comissão Funcionários",cat:"pessoal"},
{id:"pes_dsr",label:"DSR",cat:"pessoal"},
{id:"pes_enc",label:"Encargos",cat:"pessoal"},
{id:"pes_ferias",label:"Provisão Férias",cat:"pessoal"},
{id:"pes_13",label:"Provisão 13º Salário",cat:"pessoal"},
{id:"pes_exames",label:"Exames",cat:"pessoal"},
{id:"pes_bonus",label:"Bônus e Premiação",cat:"pessoal"},
{id:"pes_vr",label:"Benefícios - Vale Refeição",cat:"pessoal"},
{id:"pes_vt",label:"Benefícios - Vale Transporte",cat:"pessoal"},
{id:"pes_saude",label:"Benefícios - Plano de Saúde",cat:"pessoal"},
{id:"pes_outros",label:"Benefícios - Outros",cat:"pessoal"},
{id:"pes_estag",label:"Estagiários",cat:"pessoal"},
{id:"pes_diarias",label:"Diárias",cat:"pessoal",tipo:"arranjos"},
{id:"mkt_anuncios",label:"Custos com Anúncios",cat:"marketing"},
{id:"mkt_influenciadores",label:"Custos com Influenciadores",cat:"marketing"},
{id:"mkt_brindes",label:"Custos com Brindes",cat:"marketing"},
{id:"out_tarifa",label:"Tarifa",cat:"outras_despesas"},
{id:"out_consorcios",label:"Consórcios",cat:"outras_despesas"},
{id:"out_seguros",label:"Seguros",cat:"outras_despesas"},
{id:"out_sistema",label:"Sistema (Google / CRM)",cat:"outras_despesas"},
{id:"out_wintour",label:"Sistema Wintour",cat:"outras_despesas"},
{id:"out_wts",label:"Sistema WTS",cat:"outras_despesas"},
{id:"out_uniforme",label:"Uniforme",cat:"outras_despesas"},
{id:"out_viagens",label:"Viagens (Reuniões / Famtours)",cat:"outras_despesas"},
{id:"out_ti",label:"Terceirizados - TI",cat:"outras_despesas"},
{id:"out_contador",label:"Terceirizados - Contador",cat:"outras_despesas"},
{id:"out_limpeza",label:"Terceirizados - Limpeza",cat:"outras_despesas"},
{id:"out_portador",label:"Terceirizados - Portador",cat:"outras_despesas"},
{id:"out_juridico",label:"Terceirizados - Assessoria Jurídica",cat:"outras_despesas"},
{id:"out_outros",label:"Terceirizados - Outros",cat:"outras_despesas"},
{id:"out_publicidade",label:"Publicidade",cat:"outras_despesas",tipo:"arranjos"},
{id:"out_royalties",label:"Royalties",cat:"outras_despesas",tipo:"arranjos"},
{id:"cex_rescisao",label:"Rescisão de Funcionário",cat:"custos_extras"},
{id:"cex_outros",label:"Outros Extras",cat:"custos_extras"},
{id:"cex_indeniz",label:"Ações Indenizatórias",cat:"custos_extras"},
{id:"pas_emprestimos",label:"Empréstimos",cat:"passivo"},
{id:"pas_financiamentos",label:"Financiamentos",cat:"passivo"},
{id:"pas_cartoes",label:"Cartões",cat:"passivo"},
{id:"prl_joao",label:"João Almeida",cat:"pro_labore"},
{id:"prl_carlos",label:"Carlos Henrique",cat:"pro_labore"},
];
// Ocupação reduzida por operação: só estas linhas aparecem na tela e nas listas de escolha.
// Uma linha fora da lista ainda aparece no mês em que tiver valor lançado, para nenhum valor antigo sumir do DRE.
const OCUPACAO_LINHAS_LOJA = ["ocu_aluguel","ocu_cond","ocu_manut","ocu_telefone","ocu_seguro","ocu_internet","ocu_outras"];
const OCUPACAO_RESTRITA = {
  "Loja Azul Viagens Shopping Recife": OCUPACAO_LINHAS_LOJA,
  "Loja Arranjos Express Shopping Recife": OCUPACAO_LINHAS_LOJA,
};
function linhaDaOperacao(d, unit){
  if(d.tipo && d.tipo!==unit.tipo) return false;
  if(d.loja && d.loja!==unit.name) return false;
  const r = OCUPACAO_RESTRITA[unit.name];
  return !(r && d.cat==="ocupacao" && !r.includes(d.id));
}
// Contas Administrativas → linha do DRE, pelo tipo da conta. Sem correspondência (ou linha fora da
// operação): "Outras Despesas de Ocupação".
const ADM_TIPO_DRE = [[/aluguel/,"ocu_aluguel"],[/condom/,"ocu_cond"],[/energia|\bluz\b/,"ocu_energia"],[/agua/,"ocu_agua"],
  [/internet/,"ocu_internet"],[/telefon|celular/,"ocu_telefone"],[/seguro/,"ocu_seguro"],[/manuten|limpeza/,"ocu_manut"],
  [/iptu/,"ocu_iptu"],[/fundo de prop|propaganda/,"ocu_fundo"],[/ar condic/,"ocu_ar"],[/taxa de adm/,"ocu_taxa"],[/contab|contador/,"out_contador"]];
function admLinhaDre(tipo, unit){
  const t = String(tipo||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const m = ADM_TIPO_DRE.find(([rx])=>rx.test(t));
  let id = m ? m[1] : "ocu_outras";
  const d = DETAIL_ROWS.find(x=>x.id===id);
  if(!d || (unit && !linhaDaOperacao(d, unit))) id = "ocu_outras";
  return id;
}
const SUMMARY_ROWS = [
{key:"faturamento",label:"Faturamento",kind:"plain"},
{key:"receitaBruta",label:"Receita bruta",kind:"plain"},
{key:"deducoes",label:"(-) Deduções",kind:"plain"},
{key:"receita",label:"(=) Receita",kind:"sub"},
{key:"ocupacao",label:"(-) Ocupação",kind:"expense"},
{key:"pessoal",label:"(-) Pessoal",kind:"expense"},
{key:"marketing",label:"(-) Marketing",kind:"expense"},
{key:"outras",label:"(-) Outras despesas",kind:"expense"},
{key:"custosExtras",label:"(-) Custos extras",kind:"expense"},
{key:"despesas",label:"(=) Despesas",kind:"subExpense"},
{key:"lucroOperacional",label:"(=) Lucro operacional",kind:"final"},
{key:"passivo",label:"(-) Passivo",kind:"expense"},
{key:"proLabore",label:"(-) Pró-labore",kind:"expense"},
{key:"lucroFinal",label:"(=) Lucro final",kind:"final"},
{key:"margem",label:"Margem (%)",kind:"pct"},
];
const LS_USERS = "dreAzul_users_v1", LS_SESSION = "dreAzul_session_v1", LS_DATA = "dreAzul_data_v1", LS_DEBTS = "dreAzul_debts_v1", LS_AUDIT = "dreAzul_audit_v1", LS_LOCKS = "dreAzul_locks_v1", LS_TOKEN = "dreAzul_token_v1";
const LS_FATURAS = "dreAzul_faturas_v1";
const LS_CARTOES = "dreAzul_cartoes_v1", LS_RESP = "dreAzul_responsaveis_v1";
const LS_ADM = "dreAzul_faturas_adm_v1";
const LS_CPROJ = "grupoAzul_cartao_projecao_v1";
const LS_OPS_INATIVAS = "grupoAzul_operacoes_inativas_v1";
const ABAS_PERM = [{id:"operacao",label:"Por operação"},{id:"consolidacao",label:"Consolidação"},{id:"balanco",label:"Balanço"},{id:"passivo",label:"Passivo"},{id:"faturas",label:"Faturas"},{id:"contasadm",label:"Contas Administrativas"},{id:"importacao",label:"Importar relatórios"},{id:"conferencia",label:"Conferência de fatura"},{id:"fatdiario",label:"Faturamento diário"}];
const MODS_PERM = [{id:"comercial",label:"Comercial"},{id:"grupos",label:"Calendário de grupos"},{id:"checkin",label:"Check-in"},{id:"helpdesk",label:"Help desk"},{id:"marketing",label:"Marketing"}];
const PERM_PADRAO_MOD = {helpdesk:"ver", rh:"nenhum", comercial:"nenhum", marketing:"nenhum"};
function permsPadrao(role){ const n = role==="leitor" ? "ver" : "editar"; const o={}; ABAS_PERM.forEach(a=>o[a.id]=n); o.grupos=n; o.checkin=n; Object.assign(o, PERM_PADRAO_MOD); return o; }
function mkPerfil(dre, hd, rh, com, mkt){ const o={}; ABAS_PERM.forEach(a=>o[a.id]=dre); o.grupos=dre; o.checkin=dre; o.helpdesk=hd; o.rh=rh; o.comercial=com||"nenhum"; o.marketing=mkt||"nenhum"; return o; }
const PERFIS_PRONTOS = {
  "Financeiro": mkPerfil("editar","ver","nenhum"),
  "Financeiro (somente leitura)": mkPerfil("ver","ver","nenhum"),
  "Suporte / Help desk": mkPerfil("nenhum","editar","nenhum"),
  "RH": mkPerfil("nenhum","ver","editar"),
  "Comercial": mkPerfil("nenhum","ver","nenhum","editar"),
  "Marketing": mkPerfil("nenhum","ver","nenhum","nenhum","editar"),
  "Gestor": mkPerfil("ver","ver","ver","ver","ver"),
  "Colaborador": mkPerfil("nenhum","ver","nenhum"),
};
function perfilDe(pp){ const ids=ABAS_PERM.concat(MODS_PERM).map(a=>a.id); const n=Object.keys(PERFIS_PRONTOS).find(k=>ids.every(i=>PERFIS_PRONTOS[k][i]===pp[i])); return n || "Personalizado"; }
const LS_HD = "grupoAzul_helpdesk_v1", LS_RH = "grupoAzul_rh_v1";
const LS_COM = "grupoAzul_comercial_v1", LS_IMP_MAP = "dreAzul_import_map_v1", LS_IMP_COLAB = "dreAzul_import_colab_v1";
// Extratos já lançados no DRE (sem servidor): impressões digitais dos lançamentos e lotes para desfazer.
const LS_EXT_LANC = "dreAzul_extrato_lancados_v1";

// Sonho Azul dentro da Loja Recife: linha de Recife → linha equivalente da Sonho (importação de faturamento).
const SONHO_OPERACAO = "Sonho Azul", SONHO_DESTINO = "Loja Azul Viagens Shopping Recife", SONHO_DESDE = "2026-11";
const SONHO_LINHA = {fat_pacote:"fat_sonho_pacote", fat_aereo:"fat_sonho_aereo", fat_consolidadoras:"fat_sonho_consol", fat_outros:"fat_sonho_outros",
  rec_pacote:"rec_sonho_pacote", rec_aereo:"rec_sonho_aereo", rec_inc_av:"rec_sonho_inc_av", rec_inc_al:"rec_sonho_inc_al", rec_ancil:"rec_sonho_ancil",
  rec_inc_ac:"rec_sonho_inc_ac", rec_outros:"rec_sonho_outros", rec_markup:"rec_sonho_markup"};
