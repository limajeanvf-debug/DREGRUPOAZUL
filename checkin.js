// Comercial › Check-in: lista de voos futuros (lida no navegador a partir do relatório do Wintour),
// telefones dos clientes e marcação de check-in feito. Voos que já passaram são descartados.
const { logger } = require('./logger');

module.exports = function (app, { pool, permMin, logAudit }) {
  const rota = (metodo, caminho, ...hs) => { const fn = hs.pop(); app[metodo](caminho, ...hs, (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)); };
  (async () => {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS dre.checkin (
        chave TEXT PRIMARY KEY,
        dados JSONB NOT NULL DEFAULT '{}',
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
        atualizado_por INT
      )`);
      logger.info('schema checkin ok');
    } catch (e) { logger.error('schema checkin falhou: ' + e.message); }
  })();
  const hojeRecife = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const ler = async chave => { const { rows } = await pool.query('SELECT dados, atualizado_em FROM dre.checkin WHERE chave=$1', [chave]); return rows[0] || null; };
  const gravar = (chave, dados, uid) => pool.query(
    `INSERT INTO dre.checkin (chave, dados, atualizado_em, atualizado_por) VALUES ($1,$2,now(),$3)
     ON CONFLICT (chave) DO UPDATE SET dados=EXCLUDED.dados, atualizado_em=now(), atualizado_por=EXCLUDED.atualizado_por`, [chave, JSON.stringify(dados), uid]);
  const txt = (v, n) => String(v == null ? '' : v).slice(0, n);
  const limpa = t => ({ id: txt(t.id, 80), loc: txt(t.loc, 12), pax: txt(t.pax, 160), filial: txt(t.filial, 4), produto: txt(t.produto, 6), cia: txt(t.cia, 3), voo: txt(t.voo, 6),
    data: /^\d{4}-\d{2}-\d{2}$/.test(t.data) ? t.data : '', partida: txt(t.partida, 5), chegada: txt(t.chegada, 5), origem: txt(t.origem, 3), destino: txt(t.destino, 3), ciaCheckin: txt(t.ciaCheckin, 6) });

  rota('get', '/api/checkin', permMin('checkin', 'ver'), async (req, res) => {
    const hoje = hojeRecife();
    const v = await ler('viagens'), f = await ler('telefones'), k = await ler('feitos');
    const viagens = ((v && v.dados.lista) || []).filter(t => t.data >= hoje);
    res.json({ viagens, arquivo: v ? v.dados.arquivo : '', importadoEm: v ? v.atualizado_em : null, telefones: (f && f.dados) || {}, feitos: (k && k.dados) || {} });
  });
  rota('put', '/api/checkin/viagens', permMin('checkin', 'editar'), async (req, res) => {
    const hoje = hojeRecife();
    const lista = (Array.isArray(req.body && req.body.viagens) ? req.body.viagens : []).slice(0, 5000).map(limpa).filter(t => t.loc && t.data >= hoje);
    await gravar('viagens', { lista, arquivo: txt(req.body.arquivo, 120) }, req.user.id);
    // Marcações de voos que já passaram saem junto.
    const k = await ler('feitos'); if (k) { const ids = new Set(lista.map(t => t.id)); const f = {}; Object.entries(k.dados).forEach(([id, v]) => { if (ids.has(id)) f[id] = v; }); await gravar('feitos', f, req.user.id); }
    await logAudit(req.user.id, 'Importou viagens para check-in', `${lista.length} trecho(s) futuros`);
    res.json({ ok: true, total: lista.length });
  });
  rota('put', '/api/checkin/telefones', permMin('checkin', 'editar'), async (req, res) => {
    const novos = (req.body && req.body.telefones) || {};
    const atual = ((await ler('telefones')) || { dados: {} }).dados;
    Object.entries(novos).slice(0, 10000).forEach(([k, v]) => { const key = txt(k, 160), f = String(v || '').replace(/\D/g, '').slice(0, 15); if (!key) return; if (f.length >= 10) atual[key] = f; else delete atual[key]; });
    await gravar('telefones', atual, req.user.id);
    res.json({ ok: true, total: Object.keys(atual).length });
  });
  rota('post', '/api/checkin/feito', permMin('checkin', 'editar'), async (req, res) => {
    const id = txt(req.body && req.body.id, 80); if (!id) return res.status(400).json({ error: 'trecho inválido' });
    const atual = ((await ler('feitos')) || { dados: {} }).dados;
    if (req.body.feito) atual[id] = { em: new Date().toISOString(), por: req.user.email || '' }; else delete atual[id];
    await gravar('feitos', atual, req.user.id);
    res.json({ ok: true, feito: atual[id] || null });
  });
};
