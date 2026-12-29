// Marketing: verba de anúncios, calendário de posts, campanhas e leads por origem. Rotas em /api/marketing.
// Também guarda as metas da tela Indicadores (/api/indicadores/metas).
// Permissão própria "marketing" (sem acesso, visualizar ou editar), definida em Usuários e permissões.
const { logger } = require('./logger');

const TIPOS = ['verba', 'post', 'campanha', 'lead'];

module.exports = function (app, { pool, permMin, logAudit }) {
  const rota = (metodo, caminho, ...hs) => { const fn = hs.pop(); app[metodo](caminho, ...hs, (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)); };

  (async () => {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS dre.mkt_registros (
        id SERIAL PRIMARY KEY,
        tipo TEXT NOT NULL,
        dados JSONB NOT NULL DEFAULT '{}',
        criado_por INT,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query('CREATE INDEX IF NOT EXISTS mkt_registros_tipo_idx ON dre.mkt_registros (tipo)');
      await pool.query(`CREATE TABLE IF NOT EXISTS dre.config_geral (chave TEXT PRIMARY KEY, valor JSONB NOT NULL DEFAULT '{}', atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now())`);
      logger.info('schema marketing ok');
    } catch (e) { logger.error('schema marketing falhou: ' + e.message); }
  })();

  const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 120);
  const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v || '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };
  const data = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
  const mes = v => (/^\d{4}-\d{2}$/.test(v || '') ? v : '');
  const um = (v, lista, padrao) => (lista.includes(v) ? v : padrao);
  const idRef = v => (parseInt(v, 10) > 0 ? parseInt(v, 10) : null);

  // Só os campos conhecidos de cada tipo são gravados.
  function limpar(tipo, b) {
    if (tipo === 'verba') return { mes: mes(b.mes), canal: txt(b.canal, 40), loja: txt(b.loja, 80), campanhaId: idRef(b.campanhaId), planejado: num(b.planejado), realizado: num(b.realizado), obs: txt(b.obs, 300) };
    if (tipo === 'post') return { data: data(b.data), hora: /^\d{2}:\d{2}$/.test(b.hora || '') ? b.hora : '', canal: txt(b.canal, 40), tema: txt(b.tema, 160), legenda: txt(b.legenda, 2000),
      responsavel: txt(b.responsavel, 80), status: um(b.status, ['Rascunho', 'Aprovado', 'Publicado'], 'Rascunho'), campanhaId: idRef(b.campanhaId) };
    if (tipo === 'campanha') return { nome: txt(b.nome, 120), destino: txt(b.destino, 120), inicio: data(b.inicio), fim: data(b.fim), loja: txt(b.loja, 80), verba: num(b.verba),
      status: um(b.status, ['Planejada', 'Ativa', 'Encerrada'], 'Planejada'), obs: txt(b.obs, 500) };
    if (tipo === 'lead') return { data: data(b.data), nome: txt(b.nome, 120), contato: txt(b.contato, 120), origem: txt(b.origem, 40), campanhaId: idRef(b.campanhaId), destino: txt(b.destino, 120),
      status: um(b.status, ['Novo', 'Em atendimento', 'Fechado', 'Perdido'], 'Novo'), valor: num(b.valor), consultor: txt(b.consultor, 80), loja: txt(b.loja, 80), obs: txt(b.obs, 500) };
    return null;
  }
  function validar(tipo, d) {
    if (tipo === 'verba' && (!d.mes || !d.canal)) return 'informe o mês e o canal';
    if (tipo === 'post' && (!d.data || !d.tema)) return 'informe a data e o tema do post';
    if (tipo === 'campanha' && !d.nome) return 'informe o nome da campanha';
    if (tipo === 'lead' && (!d.data || !d.origem)) return 'informe a data e a origem do lead';
    return '';
  }
  const resumo = (tipo, d) => tipo === 'verba' ? `${d.mes} · ${d.canal}` : tipo === 'post' ? `${d.data} · ${d.tema}` : tipo === 'campanha' ? d.nome : `${d.data} · ${d.origem}`;
  const out = r => ({ id: r.id, tipo: r.tipo, ...r.dados, criadoEm: r.criado_em });

  rota('get', '/api/marketing', permMin('marketing', 'ver'), async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM dre.mkt_registros ORDER BY id');
    res.json({ registros: rows.map(out) });
  });
  rota('post', '/api/marketing/:tipo', permMin('marketing', 'editar'), async (req, res) => {
    const tipo = req.params.tipo;
    if (!TIPOS.includes(tipo)) return res.status(404).json({ error: 'tipo inválido' });
    const d = limpar(tipo, req.body || {}), erro = validar(tipo, d);
    if (erro) return res.status(400).json({ error: erro });
    const { rows } = await pool.query('INSERT INTO dre.mkt_registros (tipo, dados, criado_por) VALUES ($1, $2, $3) RETURNING *', [tipo, JSON.stringify(d), req.user.id]);
    await logAudit(req.user.id, 'Marketing: cadastrou ' + tipo, resumo(tipo, d));
    res.json(out(rows[0]));
  });
  rota('patch', '/api/marketing/:tipo/:id', permMin('marketing', 'editar'), async (req, res) => {
    const tipo = req.params.tipo;
    if (!TIPOS.includes(tipo)) return res.status(404).json({ error: 'tipo inválido' });
    const atual = await pool.query('SELECT * FROM dre.mkt_registros WHERE id=$1 AND tipo=$2', [req.params.id, tipo]);
    if (!atual.rows[0]) return res.status(404).json({ error: 'registro não encontrado' });
    const d = limpar(tipo, { ...atual.rows[0].dados, ...(req.body || {}) }), erro = validar(tipo, d);
    if (erro) return res.status(400).json({ error: erro });
    const { rows } = await pool.query('UPDATE dre.mkt_registros SET dados=$1, atualizado_em=now() WHERE id=$2 RETURNING *', [JSON.stringify(d), req.params.id]);
    await logAudit(req.user.id, 'Marketing: editou ' + tipo, resumo(tipo, d));
    res.json(out(rows[0]));
  });
  rota('delete', '/api/marketing/:tipo/:id', permMin('marketing', 'editar'), async (req, res) => {
    const { rows } = await pool.query('DELETE FROM dre.mkt_registros WHERE id=$1 AND tipo=$2 RETURNING dados', [req.params.id, req.params.tipo]);
    if (!rows[0]) return res.status(404).json({ error: 'registro não encontrado' });
    // Campanha excluída: posts, verbas e leads ligados a ela ficam sem campanha.
    if (req.params.tipo === 'campanha') {
      await pool.query(`UPDATE dre.mkt_registros SET dados = jsonb_set(dados, '{campanhaId}', 'null'::jsonb), atualizado_em=now() WHERE (dados->>'campanhaId')::int = $1`, [req.params.id]);
    }
    await logAudit(req.user.id, 'Marketing: excluiu ' + req.params.tipo, resumo(req.params.tipo, rows[0].dados));
    res.json({ ok: true });
  });

  // ---------- Indicadores: metas de cada indicador (por loja ou do grupo) ----------
  const limparMetas = m => {
    const out = {};
    for (const [escopo, vals] of Object.entries(m && typeof m === 'object' ? m : {}).slice(0, 30)) {
      if (!vals || typeof vals !== 'object') continue;
      const e = {};
      for (const [k, v] of Object.entries(vals).slice(0, 30)) { const n = Number(v); if (/^[a-z_]{2,30}$/i.test(k) && Number.isFinite(n)) e[k] = Math.round(n * 10000) / 10000; }
      out[String(escopo).slice(0, 80)] = e;
    }
    return out;
  };
  rota('get', '/api/indicadores/metas', permMin('operacao', 'ver'), async (req, res) => {
    const { rows } = await pool.query("SELECT valor FROM dre.config_geral WHERE chave='indicadores_metas'");
    res.json({ metas: (rows[0] && rows[0].valor) || {} });
  });
  rota('put', '/api/indicadores/metas', permMin('operacao', 'editar'), async (req, res) => {
    const metas = limparMetas(req.body && req.body.metas);
    await pool.query(`INSERT INTO dre.config_geral (chave, valor) VALUES ('indicadores_metas', $1) ON CONFLICT (chave) DO UPDATE SET valor=EXCLUDED.valor, atualizado_em=now()`, [JSON.stringify(metas)]);
    await logAudit(req.user.id, 'Indicadores: alterou metas', Object.keys(metas).join(', '));
    res.json({ metas });
  });

  return {};
};
