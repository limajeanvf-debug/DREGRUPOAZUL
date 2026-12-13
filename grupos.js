// Financeiro › Calendário de grupos: calendário dos prazos de pagamento das reservas de grupo e avisos por e-mail.
// O print da reserva é lido no navegador; aqui chegam só os campos conferidos (sem nomes de passageiros).
// E-mail: usa o mesmo SMTP do help desk (SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM).
// Opcionais: GRUPOS_EMAIL_COPIA (e-mails que recebem cópia de todos os avisos, separados por vírgula)
//            GRUPOS_CRON_KEY (chave para um agendador externo chamar /api/grupos/avisos/rodar).
const nodemailer = require('nodemailer');
const { logger } = require('./logger');

module.exports = function (app, { pool, permMin, logAudit }) {
  let transporter = null;
  if (process.env.SMTP_HOST) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 465),
      secure: String(process.env.SMTP_SECURE || 'true') === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  // Erro numa rota assíncrona vai para o tratador de erros do Express (sem derrubar o processo).
  const rota = (metodo, caminho, ...hs) => { const fn = hs.pop(); app[metodo](caminho, ...hs, (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)); };
  const COPIA = String(process.env.GRUPOS_EMAIL_COPIA || '').split(/[,;\s]+/).filter(e => /@/.test(e));

  (async () => {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS dre.grupos_emissores (
        id SERIAL PRIMARY KEY,
        nome TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        whatsapp TEXT NOT NULL DEFAULT '',
        ativo BOOLEAN NOT NULL DEFAULT true,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS dre.grupos (
        id SERIAL PRIMARY KEY,
        localizador TEXT NOT NULL DEFAULT '',
        status_reserva TEXT NOT NULL DEFAULT '',
        prazo_data DATE,
        prazo_hora TEXT NOT NULL DEFAULT '',
        origem TEXT NOT NULL DEFAULT '',
        destino TEXT NOT NULL DEFAULT '',
        ida DATE,
        volta DATE,
        cia TEXT NOT NULL DEFAULT '',
        trechos JSONB NOT NULL DEFAULT '[]',
        valor NUMERIC(14,2) NOT NULL DEFAULT 0,
        emissor_id INT REFERENCES dre.grupos_emissores(id) ON DELETE SET NULL,
        obs TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pendente',
        pago_em TIMESTAMPTZ,
        avisos JSONB NOT NULL DEFAULT '{}',
        criado_por INT,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      logger.info('schema grupos ok');
    } catch (e) { logger.error('schema grupos falhou: ' + e.message); }
  })();

  // DATE do Postgres chega como Date à meia-noite local: usa os campos locais para não mudar de dia.
  const d10 = v => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : (v ? String(v).slice(0, 10) : ''));
  const out = r => ({
    id: r.id, localizador: r.localizador, statusReserva: r.status_reserva, prazoData: d10(r.prazo_data), prazoHora: r.prazo_hora,
    origem: r.origem, destino: r.destino, ida: d10(r.ida), volta: d10(r.volta), cia: r.cia, trechos: r.trechos || [],
    valor: Number(r.valor) || 0, emissorId: r.emissor_id || '', obs: r.obs, status: r.status, pagoEm: r.pago_em, avisos: r.avisos || {},
    criadoEm: r.criado_em,
  });
  const emOut = r => ({ id: r.id, nome: r.nome, email: r.email, whatsapp: r.whatsapp, ativo: r.ativo });
  const dataOk = v => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const txt = (v, n) => String(v == null ? '' : v).slice(0, n || 200);
  const campos = b => {
    const tr = (Array.isArray(b.trechos) ? b.trechos : []).slice(0, 12).map(t => ({
      cia: txt(t.cia, 4), voo: txt(t.voo, 8), origem: txt(t.origem, 60), origemCod: txt(t.origemCod, 4), destino: txt(t.destino, 60),
      destinoCod: txt(t.destinoCod, 4), data: dataOk(t.data) || '', partida: txt(t.partida, 5), chegada: txt(t.chegada, 5) }));
    return [txt(b.localizador, 12).toUpperCase(), txt(b.statusReserva, 30), dataOk(b.prazoData), /^\d{2}:\d{2}$/.test(b.prazoHora || '') ? b.prazoHora : '',
      txt(b.origem, 80), txt(b.destino, 80), dataOk(b.ida), dataOk(b.volta), txt(b.cia, 4), JSON.stringify(tr),
      Math.round((Number(b.valor) || 0) * 100) / 100, parseInt(b.emissorId, 10) || null, txt(b.obs, 500),
      ['pendente', 'pago', 'cancelado'].includes(b.status) ? b.status : 'pendente'];
  };

  rota('get', '/api/grupos', permMin('grupos', 'ver'), async (req, res) => {
    const g = await pool.query('SELECT * FROM dre.grupos ORDER BY prazo_data NULLS LAST, id');
    const e = await pool.query('SELECT * FROM dre.grupos_emissores ORDER BY ativo DESC, nome');
    res.json({ grupos: g.rows.map(out), emissores: e.rows.map(emOut), emailAtivo: !!transporter, copia: COPIA.length });
  });
  rota('post', '/api/grupos', permMin('grupos', 'editar'), async (req, res) => {
    const c = campos(req.body || {});
    if (!c[0] && !c[2]) return res.status(400).json({ error: 'informe o localizador ou o prazo' });
    const { rows } = await pool.query(
      `INSERT INTO dre.grupos (localizador, status_reserva, prazo_data, prazo_hora, origem, destino, ida, volta, cia, trechos, valor, emissor_id, obs, status, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`, [...c, req.user.id]);
    await logAudit(req.user.id, 'Cadastrou grupo', `${c[0]} · prazo ${c[2] || '—'}`);
    res.json(out(rows[0]));
  });
  rota('patch', '/api/grupos/:id', permMin('grupos', 'editar'), async (req, res) => {
    const atual = await pool.query('SELECT * FROM dre.grupos WHERE id=$1', [req.params.id]);
    if (!atual.rows[0]) return res.status(404).json({ error: 'grupo não encontrado' });
    const c = campos({ ...out(atual.rows[0]), ...(req.body || {}) });
    // Prazo ou emissor mudou: os avisos recomeçam.
    const reAvisar = d10(atual.rows[0].prazo_data) !== (c[2] || '') || (atual.rows[0].emissor_id || null) !== c[11];
    const { rows } = await pool.query(
      `UPDATE dre.grupos SET localizador=$1, status_reserva=$2, prazo_data=$3, prazo_hora=$4, origem=$5, destino=$6, ida=$7, volta=$8, cia=$9,
         trechos=$10, valor=$11, emissor_id=$12, obs=$13, status=$14,
         pago_em = CASE WHEN $14='pago' THEN COALESCE(pago_em, now()) ELSE NULL END,
         avisos = CASE WHEN $16 THEN '{}'::jsonb ELSE avisos END, atualizado_em=now()
       WHERE id=$15 RETURNING *`, [...c, req.params.id, reAvisar]);
    await logAudit(req.user.id, 'Editou grupo', `${c[0]} · ${c[13]}`);
    res.json(out(rows[0]));
  });
  rota('delete', '/api/grupos/:id', permMin('grupos', 'editar'), async (req, res) => {
    const r = await pool.query('DELETE FROM dre.grupos WHERE id=$1 RETURNING localizador', [req.params.id]);
    await logAudit(req.user.id, 'Excluiu grupo', (r.rows[0] && r.rows[0].localizador) || req.params.id);
    res.json({ ok: true });
  });
  rota('post', '/api/grupos/emissores', permMin('grupos', 'editar'), async (req, res) => {
    const b = req.body || {};
    if (!txt(b.nome).trim()) return res.status(400).json({ error: 'informe o nome do emissor' });
    const { rows } = await pool.query('INSERT INTO dre.grupos_emissores (nome, email, whatsapp) VALUES ($1,$2,$3) RETURNING *',
      [txt(b.nome, 80).trim(), txt(b.email, 120).trim(), txt(b.whatsapp, 20).replace(/[^\d+]/g, '')]);
    res.json(emOut(rows[0]));
  });
  rota('patch', '/api/grupos/emissores/:id', permMin('grupos', 'editar'), async (req, res) => {
    const b = req.body || {};
    const { rows } = await pool.query(
      `UPDATE dre.grupos_emissores SET nome=COALESCE($1,nome), email=COALESCE($2,email), whatsapp=COALESCE($3,whatsapp), ativo=COALESCE($4,ativo) WHERE id=$5 RETURNING *`,
      [b.nome != null ? txt(b.nome, 80).trim() : null, b.email != null ? txt(b.email, 120).trim() : null,
        b.whatsapp != null ? txt(b.whatsapp, 20).replace(/[^\d+]/g, '') : null, typeof b.ativo === 'boolean' ? b.ativo : null, req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'emissor não encontrado' });
    res.json(emOut(rows[0]));
  });

  // ---------- avisos por e-mail ----------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const br = iso => (iso ? iso.split('-').reverse().join('/') : '—');
  const moeda = v => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Data e hora de Recife (UTC−3, sem horário de verão).
  const agoraRecife = () => { const d = new Date(Date.now() - 3 * 3600e3); return { dia: d.toISOString().slice(0, 10), hora: d.getUTCHours() }; };
  const diasAte = (prazo, hoje) => Math.round((Date.parse(prazo + 'T00:00:00Z') - Date.parse(hoje + 'T00:00:00Z')) / 864e5);
  async function enviarAviso(g, em, dias) {
    const para = [em && em.email].concat(COPIA).filter(e => e && /@/.test(e));
    if (!transporter || !para.length) return false;
    const quando = dias <= 0 ? 'HOJE' : dias === 1 ? 'AMANHÃ' : `em ${dias} dias`;
    const linhas = [['Localizador', g.localizador || '—'], ['Trecho', `${g.origem || '—'} → ${g.destino || '—'}`],
      ['Ida', br(g.ida) + (g.volta ? ` · Volta ${br(g.volta)}` : '')], ['Prazo para pagamento', `${br(g.prazoData)}${g.prazoHora ? ' às ' + g.prazoHora : ''}`],
      ['Valor', g.valor ? moeda(g.valor) : '—'], ['Emissor', em ? em.nome : '—'], g.obs ? ['Observação', g.obs] : null].filter(Boolean);
    const assunto = `Pagamento de grupo ${g.localizador || ''} vence ${quando} (${br(g.prazoData)})`;
    const text = [`O pagamento do grupo ${g.localizador || ''} vence ${quando}.`, '', ...linhas.map(([k, v]) => `${k}: ${v}`)].join('\n');
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0B1B2E;max-width:560px">
      <div style="background:#0B1B2E;color:#fff;padding:12px 16px;border-radius:8px 8px 0 0;font-weight:bold">Azul Viagens Shopping Recife · Pagamento de grupo</div>
      <div style="border:1px solid #D3E3F0;border-top:0;padding:16px;border-radius:0 0 8px 8px">
        <p>O pagamento do grupo <b>${esc(g.localizador)}</b> vence <b>${esc(quando)}</b>.</p>
        <table style="border-collapse:collapse;font-size:13px">${linhas.map(([k, v]) => `<tr><td style="color:#5A6F86;padding:3px 12px 3px 0">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table>
        <p style="color:#5A6F86;font-size:12px">Depois de pagar, marque o grupo como pago no Sistema Grupo Azul para parar os avisos.</p>
      </div></div>`;
    await transporter.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to: para.join(', '), subject: assunto, text, html });
    return true;
  }
  let rodando = false;
  async function verificarAvisos() {
    if (!transporter || rodando) return { enviados: 0 };
    rodando = true; let enviados = 0;
    try {
      const { dia, hora } = agoraRecife();
      if (hora < 7 || hora >= 21) return { enviados: 0 };          // só em horário comercial
      const { rows } = await pool.query(`SELECT g.*, e.nome AS e_nome, e.email AS e_email FROM dre.grupos g
        LEFT JOIN dre.grupos_emissores e ON e.id=g.emissor_id WHERE g.status='pendente' AND g.prazo_data IS NOT NULL`);
      for (const r of rows) {
        const g = out(r), d = diasAte(g.prazoData, dia);
        if (d < 0 || d > 3) continue;
        const chave = d === 0 ? 'd0' : d === 1 ? 'd1' : 'd3';
        if (g.avisos[chave]) continue;
        try {
          const ok = await enviarAviso(g, r.e_nome ? { nome: r.e_nome, email: r.e_email } : null, d);
          if (!ok) continue;
          // Marca também os avisos anteriores, para um grupo cadastrado em cima do prazo não receber avisos atrasados.
          const marca = { ...g.avisos, [chave]: new Date().toISOString() };
          if (chave !== 'd3' && !marca.d3) marca.d3 = 'pulado';
          if (chave === 'd0' && !marca.d1) marca.d1 = 'pulado';
          await pool.query('UPDATE dre.grupos SET avisos=$1 WHERE id=$2', [JSON.stringify(marca), r.id]);
          enviados++;
        } catch (e) { logger.error(`aviso de grupo ${r.id} falhou: ${e.message}`); }
      }
    } catch (e) { logger.error('verificarAvisos: ' + e.message); }
    finally { rodando = false; }
    return { enviados };
  }
  // Envio manual (botão "Enviar e-mail agora").
  rota('post', '/api/grupos/:id/aviso', permMin('grupos', 'editar'), async (req, res) => {
    if (!transporter) return res.status(400).json({ error: 'e-mail não configurado no servidor (SMTP)' });
    const { rows } = await pool.query(`SELECT g.*, e.nome AS e_nome, e.email AS e_email FROM dre.grupos g
      LEFT JOIN dre.grupos_emissores e ON e.id=g.emissor_id WHERE g.id=$1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'grupo não encontrado' });
    const g = out(rows[0]);
    try {
      const ok = await enviarAviso(g, rows[0].e_nome ? { nome: rows[0].e_nome, email: rows[0].e_email } : null, diasAte(g.prazoData || agoraRecife().dia, agoraRecife().dia));
      if (!ok) return res.status(400).json({ error: 'o emissor não tem e-mail cadastrado' });
      await logAudit(req.user.id, 'Enviou aviso de grupo', g.localizador);
      res.json({ ok: true });
    } catch (e) { logger.error('aviso manual: ' + e.message); res.status(502).json({ error: 'o servidor de e-mail recusou o envio' }); }
  });
  // Agendador externo (ex.: cron-job.org a cada hora), útil se o serviço dormir sem acessos.
  rota('get', '/api/grupos/avisos/rodar', async (req, res) => {
    const chave = process.env.GRUPOS_CRON_KEY;
    if (!chave || req.query.chave !== chave) return res.status(403).json({ error: 'forbidden' });
    res.json(await verificarAvisos());
  });
  setTimeout(verificarAvisos, 60e3);
  setInterval(verificarAvisos, 30 * 60e3);
  return { verificarAvisos };
};
