// Meta: respostas automáticas aos comentários do Instagram e anúncios (Facebook/Instagram Ads).
// Rotas em /api/meta. Os segredos ficam nas variáveis de ambiente do Render; os textos e regras, no banco.
//
// Respostas aos comentários (Instagram API with Instagram Login, graph.instagram.com):
//   IG_ACCESS_TOKEN      token de longa duração da conta do Instagram da agência
//   IG_USER_ID           id da conta (user_id de /me)
//   IG_USERNAME          @ da conta, sem @
//   IG_APP_SECRET        "Instagram app secret" do app (valida a assinatura do webhook)
//   META_WEBHOOK_VERIFY_TOKEN  texto combinado com o painel da Meta
// Anúncios (Marketing API, graph.facebook.com):
//   META_ADS_TOKEN       token do usuário do sistema do Business Manager
//   META_AD_ACCOUNT_ID   conta de anúncios (só os números, sem "act_")
//   META_PAGE_ID         página do Facebook da agência
// Opcional: META_GRAPH_VERSION (padrão v23.0), IG_GRAPH_VERSION (padrão v23.0).
const crypto = require('crypto');
const { logger } = require('./logger');

const PADRAO_RESPOSTAS = {
  ativo: false,
  dryRun: true,
  respostas: [
    '{nome}, obrigado pelo comentário! Te mandamos os detalhes no direct ✈️',
    'Oi {nome}! Acabamos de te chamar no direct com mais informações 😉',
    '{nome}, que bom ter você por aqui! Confere o direct que já te respondemos 💙',
    'Olá {nome}! Enviamos as informações no seu direct. Qualquer dúvida, é só chamar!',
  ],
  directs: [
    'Oi, {nome}! Aqui é da Azul Viagens Shopping Recife 💙 Vimos seu comentário e queremos te ajudar a planejar essa viagem. Pra qual destino e em que mês você pensa em ir?',
    'Olá, {nome}! Obrigado pelo interesse ✈️ Me conta: quantas pessoas vão viajar e qual a data que você imagina? Assim já te passo as melhores opções.',
    'Oi, {nome}, tudo bem? Somos da Azul Viagens Shopping Recife. Posso te enviar os valores e condições dessa oferta? Me diz a cidade de saída e as datas 😊',
  ],
  gatilhos: [],
  ignorados: [],
  maxPorHora: 30,
  atrasoRespostaMin: 20, atrasoRespostaMax: 90,
  atrasoDirectMin: 10, atrasoDirectMax: 45,
  criarLead: true,
};

// ---------- regras dos comentários (funções puras, testadas em test/meta.test.js) ----------
const normalizar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const sortear = (lista, random = Math.random) => lista[Math.floor(random() * lista.length) % lista.length];
function montarResposta(modelo, username) {
  const arroba = username ? `@${username}` : '';
  if (!arroba) return modelo.replace(/\{nome\}\s*,?\s*/g, '').trim();
  return modelo.includes('{nome}') ? modelo.split('{nome}').join(arroba) : `${arroba} ${modelo}`;
}
function montarDirect(modelo, username) {
  return username ? modelo.split('{nome}').join(username) : modelo.replace(/,?\s*\{nome\}/g, '').trim();
}
function extrairComentarios(corpo) {
  const out = [];
  if (!corpo || !Array.isArray(corpo.entry)) return out;
  for (const entry of corpo.entry) {
    for (const ch of entry.changes || []) {
      if (ch.field !== 'comments' || !ch.value || !ch.value.id) continue;
      const v = ch.value;
      out.push({
        contaId: String(entry.id || ''), commentId: String(v.id), parentId: v.parent_id ? String(v.parent_id) : null, texto: v.text || '',
        userId: v.from && v.from.id ? String(v.from.id) : '', username: v.from && v.from.username ? String(v.from.username) : '',
        mediaId: v.media && v.media.id ? String(v.media.id) : '',
      });
    }
  }
  return out;
}
function motivoIgnorar(c, cfg, conta) {
  if (c.parentId) return 'resposta a outro comentário';
  if (conta.igUserId && (c.userId === conta.igUserId)) return 'comentário da própria conta';
  const u = c.username.toLowerCase();
  if (conta.igUsername && u === conta.igUsername) return 'comentário da própria conta';
  if (u && (cfg.ignorados || []).map(x => String(x).replace(/^@/, '').toLowerCase()).includes(u)) return 'usuário na lista de ignorados';
  const g = (cfg.gatilhos || []).map(normalizar).filter(Boolean);
  if (g.length && !g.some(x => normalizar(c.texto).includes(x))) return 'sem palavra-gatilho';
  return null;
}
function assinaturaValida(corpoBruto, cabecalho, segredo) {
  if (!segredo || !corpoBruto || !cabecalho || !String(cabecalho).startsWith('sha256=')) return false;
  const esperado = Buffer.from('sha256=' + crypto.createHmac('sha256', segredo).update(corpoBruto).digest('hex'));
  const recebido = Buffer.from(String(cabecalho));
  return esperado.length === recebido.length && crypto.timingSafeEqual(esperado, recebido);
}
function iguaisSeguro(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}
// Leads e conversas das "actions" dos insights da Meta.
function contarAcao(actions, tipos) {
  const lista = Array.isArray(actions) ? actions : [];
  for (const t of tipos) { const a = lista.find(x => x.action_type === t); if (a) return Number(a.value) || 0; }
  return 0;
}
const TIPOS_LEAD = ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead'];
const TIPOS_CONVERSA = ['onsite_conversion.messaging_conversation_started_7d'];
function linhaInsight(r) {
  const plat = String(r.publisher_platform || '').toLowerCase();
  return {
    campanhaId: String(r.campaign_id), mes: String(r.date_start || '').slice(0, 7),
    plataforma: plat === 'instagram' ? 'Instagram' : plat === 'facebook' ? 'Facebook' : plat ? 'Outras' : 'Todas',
    gasto: Number(r.spend) || 0, impressoes: Number(r.impressions) || 0, alcance: Number(r.reach) || 0, cliques: Number(r.clicks) || 0,
    leads: contarAcao(r.actions, TIPOS_LEAD), conversas: contarAcao(r.actions, TIPOS_CONVERSA),
  };
}
// Público e anúncio da campanha criada pelo sistema.
const RECIFE = { latitude: -8.0476, longitude: -34.877 };
function montarCampanha(d) {
  const objetivo = d.objetivo === 'alcance' ? 'OUTCOME_AWARENESS' : 'OUTCOME_ENGAGEMENT';
  const centavos = Math.round((Number(d.orcamentoDiario) || 0) * 100);
  const geo = d.publico === 'brasil' ? { countries: ['BR'] }
    : { custom_locations: [{ ...RECIFE, radius: Math.min(80, Math.max(1, Number(d.raioKm) || 25)), distance_unit: 'kilometer' }] };
  const idadeMin = Math.min(65, Math.max(18, parseInt(d.idadeMin, 10) || 18)), idadeMax = Math.min(65, Math.max(idadeMin, parseInt(d.idadeMax, 10) || 65));
  const hora = (data, fim) => data ? `${data}T${fim ? '23:59:00' : '00:00:00'}-0300` : undefined;
  return {
    campanha: { name: d.nome, objective: objetivo, status: 'PAUSED', special_ad_categories: [], daily_budget: centavos, bid_strategy: 'LOWEST_COST_WITHOUT_CAP' },
    conjunto: {
      name: `${d.nome} · público`, status: 'PAUSED', billing_event: 'IMPRESSIONS',
      optimization_goal: d.objetivo === 'alcance' ? 'REACH' : 'POST_ENGAGEMENT',
      ...(d.objetivo === 'alcance' ? {} : { destination_type: 'ON_POST' }),
      targeting: { geo_locations: geo, age_min: idadeMin, age_max: idadeMax, publisher_platforms: ['facebook', 'instagram'], targeting_automation: { advantage_audience: 0 } },
      start_time: hora(d.inicio, false), ...(d.fim ? { end_time: hora(d.fim, true) } : {}),
    },
  };
}
function validarCampanha(d) {
  if (!String(d.nome || '').trim()) return 'Informe o nome da campanha.';
  if (!['engajamento', 'alcance'].includes(d.objetivo)) return 'Escolha o objetivo.';
  if (!(Number(d.orcamentoDiario) >= 6)) return 'O orçamento diário mínimo é de R$ 6,00.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.inicio || '')) return 'Informe a data de início.';
  if (d.fim && d.fim < d.inicio) return 'A data de fim é antes do início.';
  if (!d.post || !d.post.id || !['facebook', 'instagram'].includes(d.post.tipo)) return 'Escolha o post que será anunciado.';
  return '';
}

module.exports = function (app, { pool, permMin, logAudit, fetchFn = globalThis.fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), random = Math.random, agora = () => new Date(), semAgendador = false }) {
  const env = process.env;
  const conta = { igUserId: String(env.IG_USER_ID || ''), igUsername: String(env.IG_USERNAME || '').replace(/^@/, '').toLowerCase() };
  const GV_FB = env.META_GRAPH_VERSION || 'v23.0', GV_IG = env.IG_GRAPH_VERSION || 'v23.0';
  const AD_ACCOUNT = String(env.META_AD_ACCOUNT_ID || '').replace(/^act_/, '');
  const rota = (metodo, caminho, ...hs) => { const fn = hs.pop(); app[metodo](caminho, ...hs, (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)); };
  const soAdmin = (req, res, next) => (req.user && req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Só administradores podem criar, ativar ou mudar o orçamento de campanhas.' }));
  const estado = { ultimaSync: null, erroSync: '', sincronizando: false };

  const pronto = (async () => {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS dre.meta_config (chave TEXT PRIMARY KEY, valor JSONB NOT NULL, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await pool.query(`CREATE TABLE IF NOT EXISTS dre.ig_comentarios (
        comment_id TEXT PRIMARY KEY, username TEXT, media_id TEXT, texto TEXT, status TEXT NOT NULL DEFAULT 'recebido',
        reply_texto TEXT, dm_texto TEXT, reply_ok BOOLEAN, dm_ok BOOLEAN, erro TEXT, lead_id INT,
        recebido_em TIMESTAMPTZ NOT NULL DEFAULT now(), enviado_em TIMESTAMPTZ, processado_em TIMESTAMPTZ)`);
      await pool.query('CREATE INDEX IF NOT EXISTS ig_comentarios_enviado_idx ON dre.ig_comentarios (enviado_em)');
      await pool.query(`CREATE TABLE IF NOT EXISTS dre.meta_campanhas (
        id TEXT PRIMARY KEY, nome TEXT, status TEXT, status_efetivo TEXT, objetivo TEXT, orcamento_diario NUMERIC(14,2), orcamento_total NUMERIC(14,2),
        inicio TIMESTAMPTZ, fim TIMESTAMPTZ, criada_pelo_sistema BOOLEAN NOT NULL DEFAULT false, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await pool.query(`CREATE TABLE IF NOT EXISTS dre.meta_insights (
        campanha_id TEXT NOT NULL, mes TEXT NOT NULL, plataforma TEXT NOT NULL, gasto NUMERIC(14,2) NOT NULL DEFAULT 0, impressoes BIGINT NOT NULL DEFAULT 0,
        alcance BIGINT NOT NULL DEFAULT 0, cliques BIGINT NOT NULL DEFAULT 0, leads INT NOT NULL DEFAULT 0, conversas INT NOT NULL DEFAULT 0,
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (campanha_id, mes, plataforma))`);
      logger.info('schema meta ok');
    } catch (e) { logger.error('schema meta falhou: ' + e.message); }
  })();

  // ---------- configuração das respostas ----------
  let cacheCfg = null;
  async function cfgRespostas() {
    if (cacheCfg) return cacheCfg;
    const { rows } = await pool.query("SELECT valor FROM dre.meta_config WHERE chave='respostas'");
    cacheCfg = { ...PADRAO_RESPOSTAS, ...((rows[0] && rows[0].valor) || {}) };
    return cacheCfg;
  }
  function limparCfg(b, atual) {
    const lista = (v, n) => (Array.isArray(v) ? v : String(v || '').split(/\r?\n|,/)).map(s => String(s).trim()).filter(Boolean).slice(0, n);
    const n = (v, min, max, p) => { const x = Number(v); return Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : p; };
    const c = { ...atual };
    if ('ativo' in b) c.ativo = !!b.ativo;
    if ('dryRun' in b) c.dryRun = !!b.dryRun;
    if ('criarLead' in b) c.criarLead = !!b.criarLead;
    if ('respostas' in b) c.respostas = lista(b.respostas, 30).map(s => s.slice(0, 2000));
    if ('directs' in b) c.directs = lista(b.directs, 30).map(s => s.slice(0, 1000));
    if ('gatilhos' in b) c.gatilhos = lista(b.gatilhos, 50).map(s => s.slice(0, 40));
    if ('ignorados' in b) c.ignorados = lista(b.ignorados, 200).map(s => s.replace(/^@/, '').slice(0, 40));
    c.maxPorHora = n(b.maxPorHora, 1, 200, c.maxPorHora);
    c.atrasoRespostaMin = n(b.atrasoRespostaMin, 0, 600, c.atrasoRespostaMin); c.atrasoRespostaMax = Math.max(c.atrasoRespostaMin, n(b.atrasoRespostaMax, 0, 900, c.atrasoRespostaMax));
    c.atrasoDirectMin = n(b.atrasoDirectMin, 0, 600, c.atrasoDirectMin); c.atrasoDirectMax = Math.max(c.atrasoDirectMin, n(b.atrasoDirectMax, 0, 900, c.atrasoDirectMax));
    return c;
  }

  // ---------- clientes das APIs ----------
  async function chamar(url, { metodo = 'GET', token, corpo } = {}) {
    const res = await fetchFn(url, { method: metodo, headers: { Authorization: `Bearer ${token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(20000) });
    let d = null; try { d = await res.json(); } catch (e) { d = null; }
    if (!res.ok || (d && d.error)) {
      const e = (d && d.error) || {};
      const err = new Error(e.error_user_msg || e.message || `erro ${res.status}`); err.codigo = e.code; err.status = res.status; throw err;
    }
    return d || {};
  }
  const ig = {
    responder: (commentId, texto) => chamar(`https://graph.instagram.com/${GV_IG}/${encodeURIComponent(commentId)}/replies`, { metodo: 'POST', token: env.IG_ACCESS_TOKEN, corpo: { message: texto } }),
    direct: (commentId, texto) => chamar(`https://graph.instagram.com/${GV_IG}/${encodeURIComponent(conta.igUserId)}/messages`, { metodo: 'POST', token: env.IG_ACCESS_TOKEN, corpo: { recipient: { comment_id: commentId }, message: { text: texto } } }),
  };
  const fb = {
    url: (p, q) => `https://graph.facebook.com/${GV_FB}/${p}${q ? '?' + new URLSearchParams(q).toString() : ''}`,
    get(p, q) { return chamar(this.url(p, q), { token: env.META_ADS_TOKEN }); },
    post(p, corpo) { return chamar(this.url(p), { metodo: 'POST', token: env.META_ADS_TOKEN, corpo }); },
    async todos(p, q) { let d = await this.get(p, q), out = d.data || []; let voltas = 0;
      while (d.paging && d.paging.next && voltas++ < 20) { d = await chamar(d.paging.next, { token: env.META_ADS_TOKEN }); out = out.concat(d.data || []); } return out; },
  };
  const adsConfigurado = () => !!(env.META_ADS_TOKEN && AD_ACCOUNT);

  // ---------- fila dos comentários ----------
  let fila = Promise.resolve();
  const atraso = (min, max) => Math.round((min + random() * Math.max(0, max - min)) * 1000);
  const dataBRT = () => new Date(agora().getTime() - 3 * 3600e3).toISOString().slice(0, 10);

  async function criarLead(c) {
    const dados = { data: dataBRT(), nome: c.username ? '@' + c.username : 'Instagram', contato: c.username ? '@' + c.username : '', origem: 'Instagram', campanhaId: null,
      destino: '', status: 'Novo', valor: 0, consultor: '', loja: '', obs: ('Comentário no Instagram: ' + c.texto).slice(0, 500) };
    const { rows } = await pool.query("INSERT INTO dre.mkt_registros (tipo, dados) VALUES ('lead', $1) RETURNING id", [JSON.stringify(dados)]);
    return rows[0] && rows[0].id;
  }

  async function processar(c) {
    const cfg = await cfgRespostas();
    if (!cfg.ativo) return { commentId: c.commentId, status: 'desligado' };
    const motivo = motivoIgnorar(c, cfg, conta);
    if (motivo) { logger.info(`instagram: ignorado ${c.commentId} (${motivo})`); return { commentId: c.commentId, status: 'ignorado', motivo }; }
    const r = await pool.query(`INSERT INTO dre.ig_comentarios (comment_id, username, media_id, texto) VALUES ($1,$2,$3,$4) ON CONFLICT (comment_id) DO NOTHING RETURNING comment_id`,
      [c.commentId, c.username || null, c.mediaId || null, String(c.texto || '').slice(0, 1000)]);
    if (r.rowCount !== 1) return { commentId: c.commentId, status: 'duplicado' };
    const upd = (campos) => { const ks = Object.keys(campos); return pool.query(`UPDATE dre.ig_comentarios SET ${ks.map((k, i) => `${k}=$${i + 2}`).join(', ')} WHERE comment_id=$1`, [c.commentId, ...ks.map(k => campos[k])]); };

    if (cfg.criarLead) { try { const id = await criarLead(c); await upd({ lead_id: id }); } catch (e) { logger.error('instagram: lead não criado: ' + e.message); } }

    const desde = new Date(agora().getTime() - 3600e3);
    const n = (await pool.query('SELECT count(*)::int AS n FROM dre.ig_comentarios WHERE enviado_em >= $1', [desde])).rows[0].n;
    if (n >= cfg.maxPorHora) { await upd({ status: 'limite', erro: `limite de ${cfg.maxPorHora} por hora`, processado_em: agora() }); return { commentId: c.commentId, status: 'limite' }; }

    const resposta = montarResposta(sortear(cfg.respostas, random), c.username), direct = montarDirect(sortear(cfg.directs, random), c.username);
    await upd({ enviado_em: agora(), reply_texto: resposta, dm_texto: direct, status: 'enviando' });
    if (cfg.dryRun || !env.IG_ACCESS_TOKEN) {
      await upd({ status: 'teste', processado_em: agora(), erro: env.IG_ACCESS_TOKEN ? null : 'IG_ACCESS_TOKEN não configurado' });
      return { commentId: c.commentId, status: 'teste', resposta, direct };
    }
    const erros = []; let ok1 = false, ok2 = false;
    await sleep(atraso(cfg.atrasoRespostaMin, cfg.atrasoRespostaMax));
    try { await ig.responder(c.commentId, resposta); ok1 = true; } catch (e) { erros.push('resposta: ' + e.message); }
    await sleep(atraso(cfg.atrasoDirectMin, cfg.atrasoDirectMax));
    try { await ig.direct(c.commentId, direct); ok2 = true; } catch (e) { erros.push('direct: ' + e.message); }
    const status = ok1 && ok2 ? 'respondido' : ok1 || ok2 ? 'parcial' : 'falhou';
    await upd({ status, reply_ok: ok1, dm_ok: ok2, erro: erros.join(' | ') || null, processado_em: agora() });
    if (erros.length) logger.warn(`instagram: ${c.commentId} ${status}: ${erros.join(' | ')}`);
    return { commentId: c.commentId, status };
  }
  function receber(corpo) {
    const res = [];
    for (const c of extrairComentarios(corpo)) fila = fila.then(() => processar(c)).then(r => { res.push(r); }, e => logger.error('instagram: erro em ' + c.commentId + ': ' + e.message));
    return fila.then(() => res);
  }

  // ---------- webhook ----------
  rota('get', '/api/meta/webhook', (req, res) => {
    const q = req.query;
    if (q['hub.mode'] === 'subscribe' && iguaisSeguro(q['hub.verify_token'], env.META_WEBHOOK_VERIFY_TOKEN)) return res.status(200).type('text/plain').send(String(q['hub.challenge'] || ''));
    res.sendStatus(403);
  });
  rota('post', '/api/meta/webhook', (req, res) => {
    if (!assinaturaValida(req.rawBody, req.get('x-hub-signature-256'), env.IG_APP_SECRET)) { logger.warn('instagram: webhook com assinatura inválida'); return res.sendStatus(401); }
    res.sendStatus(200);
    receber(req.body).catch(e => logger.error('instagram: fila: ' + e.message));
  });

  // ---------- respostas: tela ----------
  rota('get', '/api/meta/respostas', permMin('marketing', 'ver'), async (req, res) => {
    const cfg = await cfgRespostas();
    const { rows } = await pool.query('SELECT * FROM dre.ig_comentarios ORDER BY recebido_em DESC LIMIT 150');
    res.json({ config: cfg, conectado: !!(env.IG_ACCESS_TOKEN && conta.igUserId && env.IG_APP_SECRET && env.META_WEBHOOK_VERIFY_TOKEN),
      faltando: ['IG_ACCESS_TOKEN', 'IG_USER_ID', 'IG_USERNAME', 'IG_APP_SECRET', 'META_WEBHOOK_VERIFY_TOKEN'].filter(k => !env[k]),
      conta: conta.igUsername ? '@' + conta.igUsername : '',
      historico: rows.map(r => ({ commentId: r.comment_id, username: r.username, texto: r.texto, status: r.status, replyOk: r.reply_ok, dmOk: r.dm_ok, erro: r.erro,
        resposta: r.reply_texto, direct: r.dm_texto, leadId: r.lead_id, recebidoEm: r.recebido_em })) });
  });
  rota('put', '/api/meta/respostas', permMin('marketing', 'editar'), async (req, res) => {
    const novo = limparCfg(req.body || {}, await cfgRespostas());
    if (!novo.respostas.length || !novo.directs.length) return res.status(400).json({ error: 'Deixe pelo menos um texto de resposta e um de direct.' });
    await pool.query(`INSERT INTO dre.meta_config (chave, valor) VALUES ('respostas', $1) ON CONFLICT (chave) DO UPDATE SET valor=EXCLUDED.valor, atualizado_em=now()`, [JSON.stringify(novo)]);
    cacheCfg = novo;
    await logAudit(req.user.id, 'Marketing: respostas do Instagram', `${novo.ativo ? 'ligado' : 'desligado'}${novo.dryRun ? ' (teste)' : ''} · ${novo.respostas.length} respostas · ${novo.directs.length} directs`);
    res.json({ config: novo });
  });

  // ---------- anúncios: sincronização ----------
  async function sincronizar() {
    if (!adsConfigurado() || estado.sincronizando) return;
    estado.sincronizando = true;
    try {
      const camps = await fb.todos(`act_${AD_ACCOUNT}/campaigns`, { fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget,start_time,stop_time', limit: '200' });
      for (const c of camps) {
        await pool.query(`INSERT INTO dre.meta_campanhas (id, nome, status, status_efetivo, objetivo, orcamento_diario, orcamento_total, inicio, fim, atualizado_em)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now()) ON CONFLICT (id) DO UPDATE SET nome=EXCLUDED.nome, status=EXCLUDED.status, status_efetivo=EXCLUDED.status_efetivo,
          objetivo=EXCLUDED.objetivo, orcamento_diario=EXCLUDED.orcamento_diario, orcamento_total=EXCLUDED.orcamento_total, inicio=EXCLUDED.inicio, fim=EXCLUDED.fim, atualizado_em=now()`,
          [c.id, c.name, c.status, c.effective_status, c.objective, c.daily_budget ? Number(c.daily_budget) / 100 : null, c.lifetime_budget ? Number(c.lifetime_budget) / 100 : null, c.start_time || null, c.stop_time || null]);
      }
      // Gasto, leads e conversas por mês e por plataforma (Instagram/Facebook), dos últimos 3 meses.
      const hoje = new Date(agora().getTime() - 3 * 3600e3), ini = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - 2, 1));
      const ins = await fb.todos(`act_${AD_ACCOUNT}/insights`, { level: 'campaign', fields: 'campaign_id,spend,impressions,reach,clicks,actions', breakdowns: 'publisher_platform',
        time_increment: 'monthly', time_range: JSON.stringify({ since: ini.toISOString().slice(0, 10), until: hoje.toISOString().slice(0, 10) }), limit: '500' });
      const somado = new Map();
      for (const r of ins.map(linhaInsight)) {
        const k = `${r.campanhaId}|${r.mes}|${r.plataforma}`, a = somado.get(k);
        if (a) ['gasto', 'impressoes', 'alcance', 'cliques', 'leads', 'conversas'].forEach(x => { a[x] += r[x]; }); else somado.set(k, { ...r });
      }
      await pool.query('DELETE FROM dre.meta_insights WHERE mes >= $1', [ini.toISOString().slice(0, 7)]);
      for (const r of somado.values()) {
        await pool.query(`INSERT INTO dre.meta_insights (campanha_id, mes, plataforma, gasto, impressoes, alcance, cliques, leads, conversas) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [r.campanhaId, r.mes, r.plataforma, r.gasto, r.impressoes, r.alcance, r.cliques, r.leads, r.conversas]);
      }
      estado.ultimaSync = agora(); estado.erroSync = '';
      logger.info(`meta: ${camps.length} campanhas e ${somado.size} linhas de resultado sincronizadas`);
    } catch (e) { estado.erroSync = e.message; logger.error('meta: sincronização falhou: ' + e.message); }
    finally { estado.sincronizando = false; }
  }
  if (!semAgendador && adsConfigurado()) {
    setTimeout(() => pronto.then(sincronizar), 15000);
    setInterval(sincronizar, 3 * 3600e3).unref();
  }

  rota('get', '/api/meta/anuncios', permMin('marketing', 'ver'), async (req, res) => {
    const c = await pool.query('SELECT * FROM dre.meta_campanhas ORDER BY (status_efetivo=\'ACTIVE\') DESC, atualizado_em DESC');
    const i = await pool.query('SELECT * FROM dre.meta_insights ORDER BY mes, campanha_id');
    res.json({ configurado: adsConfigurado(), faltando: ['META_ADS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PAGE_ID'].filter(k => !env[k]), conta: AD_ACCOUNT ? 'act_' + AD_ACCOUNT : '',
      ultimaSync: estado.ultimaSync, erroSync: estado.erroSync, sincronizando: estado.sincronizando, podeGerenciar: req.user.role === 'admin',
      campanhas: c.rows.map(r => ({ id: r.id, nome: r.nome, status: r.status, statusEfetivo: r.status_efetivo, objetivo: r.objetivo, orcamentoDiario: r.orcamento_diario == null ? null : Number(r.orcamento_diario),
        orcamentoTotal: r.orcamento_total == null ? null : Number(r.orcamento_total), inicio: r.inicio, fim: r.fim, criadaPeloSistema: r.criada_pelo_sistema })),
      resultados: i.rows.map(r => ({ campanhaId: r.campanha_id, mes: r.mes, plataforma: r.plataforma, gasto: Number(r.gasto), impressoes: Number(r.impressoes), alcance: Number(r.alcance),
        cliques: Number(r.cliques), leads: r.leads, conversas: r.conversas })) });
  });
  rota('post', '/api/meta/sincronizar', permMin('marketing', 'editar'), async (req, res) => {
    if (!adsConfigurado()) return res.status(400).json({ error: 'Configure META_ADS_TOKEN e META_AD_ACCOUNT_ID no Render.' });
    await sincronizar();
    if (estado.erroSync) return res.status(502).json({ error: 'A Meta recusou: ' + estado.erroSync });
    res.json({ ok: true, ultimaSync: estado.ultimaSync });
  });

  // ---------- anúncios: criar e gerenciar (só administradores) ----------
  let igBusinessId = null;
  async function idInstagramAnuncios() {
    if (igBusinessId) return igBusinessId;
    const p = await fb.get(env.META_PAGE_ID, { fields: 'instagram_business_account' });
    igBusinessId = p.instagram_business_account && p.instagram_business_account.id;
    return igBusinessId;
  }
  rota('get', '/api/meta/posts', permMin('marketing', 'editar'), soAdmin, async (req, res) => {
    if (!adsConfigurado() || !env.META_PAGE_ID) return res.status(400).json({ error: 'Configure META_ADS_TOKEN, META_AD_ACCOUNT_ID e META_PAGE_ID no Render.' });
    const out = [], erros = [];
    try {
      const igId = await idInstagramAnuncios();
      if (igId) (await fb.get(`${igId}/media`, { fields: 'id,caption,timestamp,permalink', limit: '15' })).data
        .forEach(m => out.push({ tipo: 'instagram', id: m.id, texto: String(m.caption || '').slice(0, 90), data: m.timestamp, link: m.permalink }));
    } catch (e) { erros.push('Instagram: ' + e.message); }
    try {
      const pg = await fb.get(env.META_PAGE_ID, { fields: 'access_token' });
      const posts = await chamar(fb.url(`${env.META_PAGE_ID}/posts`, { fields: 'id,message,created_time,permalink_url', limit: '15' }), { token: pg.access_token || env.META_ADS_TOKEN });
      (posts.data || []).forEach(p => out.push({ tipo: 'facebook', id: p.id, texto: String(p.message || '').slice(0, 90), data: p.created_time, link: p.permalink_url }));
    } catch (e) { erros.push('Facebook: ' + e.message); }
    res.json({ posts: out, erro: erros.join(' · ') });
  });
  rota('post', '/api/meta/campanhas', permMin('marketing', 'editar'), soAdmin, async (req, res) => {
    if (!adsConfigurado() || !env.META_PAGE_ID) return res.status(400).json({ error: 'Configure META_ADS_TOKEN, META_AD_ACCOUNT_ID e META_PAGE_ID no Render.' });
    const d = req.body || {}, erro = validarCampanha(d);
    if (erro) return res.status(400).json({ error: erro });
    const m = montarCampanha(d);
    let campId = null;
    try {
      campId = (await fb.post(`act_${AD_ACCOUNT}/campaigns`, m.campanha)).id;
      const conjId = (await fb.post(`act_${AD_ACCOUNT}/adsets`, { ...m.conjunto, campaign_id: campId })).id;
      const criativo = d.post.tipo === 'facebook' ? { name: `${d.nome} · criativo`, object_story_id: d.post.id }
        : { name: `${d.nome} · criativo`, object_id: env.META_PAGE_ID, source_instagram_media_id: d.post.id, instagram_user_id: await idInstagramAnuncios() };
      const criId = (await fb.post(`act_${AD_ACCOUNT}/adcreatives`, criativo)).id;
      await fb.post(`act_${AD_ACCOUNT}/ads`, { name: `${d.nome} · anúncio`, adset_id: conjId, creative: { creative_id: criId }, status: 'PAUSED' });
    } catch (e) {
      if (campId) { try { await fb.post(campId, { status: 'DELETED' }); } catch (x) { /* fica pausada */ } }
      return res.status(502).json({ error: 'A Meta recusou a criação: ' + e.message });
    }
    await pool.query(`INSERT INTO dre.meta_campanhas (id, nome, status, status_efetivo, objetivo, orcamento_diario, inicio, fim, criada_pelo_sistema)
      VALUES ($1,$2,'PAUSED','PAUSED',$3,$4,$5,$6,true) ON CONFLICT (id) DO NOTHING`, [campId, d.nome, m.campanha.objective, Number(d.orcamentoDiario), d.inicio, d.fim || null]);
    await logAudit(req.user.id, 'Marketing: criou campanha na Meta (pausada)', `${d.nome} · R$ ${Number(d.orcamentoDiario).toFixed(2)}/dia`);
    res.json({ ok: true, id: campId });
  });
  rota('post', '/api/meta/campanhas/:id/status', permMin('marketing', 'editar'), soAdmin, async (req, res) => {
    const status = req.body && req.body.status;
    if (!['ACTIVE', 'PAUSED'].includes(status)) return res.status(400).json({ error: 'status inválido' });
    const { rows } = await pool.query('SELECT * FROM dre.meta_campanhas WHERE id=$1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'campanha não encontrada' });
    try {
      // Campanha criada pelo sistema nasce com conjunto e anúncio pausados: ativa tudo junto.
      if (status === 'ACTIVE' && rows[0].criada_pelo_sistema) {
        for (const x of (await fb.get(`${req.params.id}/adsets`, { fields: 'id', limit: '50' })).data || []) await fb.post(x.id, { status: 'ACTIVE' });
        for (const x of (await fb.get(`${req.params.id}/ads`, { fields: 'id', limit: '50' })).data || []) await fb.post(x.id, { status: 'ACTIVE' });
      }
      await fb.post(req.params.id, { status });
    } catch (e) { return res.status(502).json({ error: 'A Meta recusou: ' + e.message }); }
    await pool.query('UPDATE dre.meta_campanhas SET status=$1, status_efetivo=$1, atualizado_em=now() WHERE id=$2', [status, req.params.id]);
    await logAudit(req.user.id, `Marketing: ${status === 'ACTIVE' ? 'ativou' : 'pausou'} campanha na Meta`, rows[0].nome);
    res.json({ ok: true });
  });
  rota('post', '/api/meta/campanhas/:id/orcamento', permMin('marketing', 'editar'), soAdmin, async (req, res) => {
    const valor = Number(req.body && req.body.orcamentoDiario);
    if (!(valor >= 6)) return res.status(400).json({ error: 'O orçamento diário mínimo é de R$ 6,00.' });
    const { rows } = await pool.query('SELECT * FROM dre.meta_campanhas WHERE id=$1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'campanha não encontrada' });
    if (rows[0].orcamento_diario == null) return res.status(400).json({ error: 'Esta campanha tem o orçamento nos conjuntos de anúncios: altere no Gerenciador de Anúncios.' });
    try { await fb.post(req.params.id, { daily_budget: Math.round(valor * 100) }); } catch (e) { return res.status(502).json({ error: 'A Meta recusou: ' + e.message }); }
    await pool.query('UPDATE dre.meta_campanhas SET orcamento_diario=$1, atualizado_em=now() WHERE id=$2', [valor, req.params.id]);
    await logAudit(req.user.id, 'Marketing: mudou orçamento na Meta', `${rows[0].nome} · R$ ${valor.toFixed(2)}/dia`);
    res.json({ ok: true });
  });

  return { receber, sincronizar, pronto, ocioso: () => fila };
};
module.exports._regras = { montarResposta, montarDirect, extrairComentarios, motivoIgnorar, assinaturaValida, contarAcao, linhaInsight, montarCampanha, validarCampanha, PADRAO_RESPOSTAS };
