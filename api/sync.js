// Sync endpoint for Road to Toronto.
// Stores one training log per sync passphrase in Upstash Redis (added through Vercel's Storage tab).
// The browser sends a SHA-256 hash of the passphrase, never the passphrase itself.
// Each call merges what the browser has with what is stored and returns the result,
// so every device ends up with the same log.

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const LOG_FIELDS = ['id', 'planId', 'date', 'km', 'sec', 'hr', 'rpe', 'shins', 'fastPace', 'testTime', 'testDist', 'testHR', 'ttTime', 'notes', 'savedAt', 'updatedAt'];
const MAX_LOGS = 3000;

async function redis(command) {
  const r = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || 'Redis HTTP ' + r.status);
  return j.result;
}

const stamp = (l) => Number(l && (l.updatedAt || l.savedAt)) || 0;

function cleanLog(l) {
  if (!l || typeof l !== 'object' || typeof l.id !== 'string' || l.id.length > 60) return null;
  if (typeof l.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(l.date)) return null;
  const out = {};
  for (const k of LOG_FIELDS) {
    const v = l[k];
    if (v === undefined || v === null) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, 400);
  }
  return out;
}

function clean(d) {
  d = d && typeof d === 'object' ? d : {};
  const logs = (Array.isArray(d.logs) ? d.logs : []).map(cleanLog).filter(Boolean).slice(0, MAX_LOGS);
  const deleted = {};
  if (d.deleted && typeof d.deleted === 'object') {
    for (const [k, v] of Object.entries(d.deleted).slice(0, MAX_LOGS)) {
      if (typeof k === 'string' && k.length <= 60 && Number.isFinite(Number(v))) deleted[k] = Number(v);
    }
  }
  const p = d.profile && typeof d.profile === 'object' ? d.profile : {};
  const profile = {};
  if (Number.isFinite(Number(p.lthr))) profile.lthr = Number(p.lthr);
  if (Number.isFinite(Number(p.updatedAt))) profile.updatedAt = Number(p.updatedAt);
  return { logs, deleted, profile };
}

function merge(a, b) {
  const deleted = { ...a.deleted };
  for (const [k, v] of Object.entries(b.deleted)) deleted[k] = Math.max(deleted[k] || 0, v);
  const byId = {};
  for (const l of [...a.logs, ...b.logs]) {
    const cur = byId[l.id];
    if (!cur || stamp(l) > stamp(cur)) byId[l.id] = l;
  }
  const logs = Object.values(byId).filter((l) => !(deleted[l.id] >= stamp(l)));
  const pa = a.profile, pb = b.profile;
  const profile = (pb.updatedAt || 0) > (pa.updatedAt || 0) ? pb : pa;
  return { logs, deleted, profile, updatedAt: Date.now() };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!REDIS_URL || !REDIS_TOKEN) return res.status(503).json({ error: 'not_configured' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { return res.status(400).json({ error: 'bad_json' }); }
  }
  const id = body && body.id;
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return res.status(400).json({ error: 'bad_id' });

  const incoming = clean(body.data);
  const key = 'rtt:log:' + id;
  try {
    const raw = await redis(['GET', key]);
    let stored = clean({});
    if (raw) stored = clean(JSON.parse(raw));
    const merged = merge(stored, incoming);
    const text = JSON.stringify(merged);
    if (text.length > 900000) return res.status(413).json({ error: 'too_large' });
    await redis(['SET', key, text]);
    return res.status(200).json({ data: merged, existed: !!raw });
  } catch (e) {
    console.error('sync failed:', e && e.message);
    return res.status(502).json({ error: 'storage_failed' });
  }
};
