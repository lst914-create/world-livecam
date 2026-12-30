// ViewMundo 방문 집계 Worker
//  POST /p  사이트가 보내는 조회 1건 (쿠키·IP 저장 없음)
//  GET  /s  관리자 화면용 집계 (ADMIN_KEY 필요)
// 위치는 Cloudflare가 요청마다 붙여 주는 대략적 위치(국가·지역·도시)를 쓴다.

const ORIGINS = [/^https:\/\/(www\.)?viewmundo\.com$/, /^https:\/\/lst914-create\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const OWN = /(^|\.)viewmundo\.com$|^lst914-create\.github\.io$|^localhost$|^127\.0\.0\.1$/;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|embedly|whatsapp|kakaotalk-scrap|yeti|daum|python|curl|wget|node-fetch|axios|go-http/i;
const KST = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const cut = (s, n) => String(s || '').slice(0, n);

function cors(req) {
  const o = req.headers.get('Origin') || '';
  return ORIGINS.some(r => r.test(o)) ? { 'Access-Control-Allow-Origin': o, Vary: 'Origin' } : null;
}
const json = (body, h = {}, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h } });

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].slice(0, 12).map(x => x.toString(16).padStart(2, '0')).join('');
}
function safeEq(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function hit(req, text, env) {
  const ua = req.headers.get('User-Agent') || '';
  if (!ua || BOT.test(ua)) return;
  let b;
  try { b = JSON.parse(text); } catch { return; }
  const path = cut(b.p, 200);
  if (!path || path[0] !== '/') return;
  const cf = req.cf || {};
  const day = KST(Date.now());
  const co = cut(cf.country, 2) || 'XX';
  const re = `${co}|${cut(cf.region, 60)}`;
  const ci = `${re}|${cut(cf.city, 60)}`;
  const dv = /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop';
  const lg = ['en', 'ko', 'ja', 'es'].includes(b.l) ? b.l : 'en';
  const keys = [['v', ''], ['co', co], ['re', re], ['ci', ci], ['pg', path], ['lg', lg], ['dv', dv]];
  if (b.e) {
    let rf = '';
    try { rf = b.r ? new URL(b.r).hostname.replace(/^www\./, '') : ''; } catch {}
    if (!OWN.test(rf)) keys.push(['rf', rf || '(direct)']);
  }
  // 방문자: 그날만 쓰는 무작위 값 + IP + 브라우저의 해시로 중복만 확인한다
  await env.DB.prepare('INSERT OR IGNORE INTO salt (day, s) VALUES (?, ?)').bind(day, crypto.randomUUID()).run();
  const salt = (await env.DB.prepare('SELECT s FROM salt WHERE day = ?').bind(day).first('s')) || '';
  const h = await sha(`${salt}|${req.headers.get('CF-Connecting-IP') || ''}|${ua}`);
  const r = await env.DB.prepare('INSERT OR IGNORE INTO seen (day, h) VALUES (?, ?)').bind(day, h).run();
  if (r.meta && r.meta.changes) keys.push(['u', '']);
  const up = env.DB.prepare('INSERT INTO c (day, k, key, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, k, key) DO UPDATE SET n = n + 1');
  const batch = keys.map(([k, key]) => up.bind(day, k, key));
  if (b.t) batch.push(env.DB.prepare('INSERT INTO t (path, title) VALUES (?, ?) ON CONFLICT (path) DO UPDATE SET title = excluded.title').bind(path, cut(b.t, 140)));
  await env.DB.batch(batch);
}

async function stats(url, env) {
  const today = KST(Date.now());
  const d = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('d') || '') ? url.searchParams.get('d') : today;
  const span = Math.min(Math.max(parseInt(url.searchParams.get('span'), 10) || 1, 1), 366);
  const from = addDays(d, 1 - span), pTo = addDays(from, -1), pFrom = addDays(pTo, 1 - span);
  const q = 'SELECT k, key, SUM(n) AS n FROM c WHERE day BETWEEN ? AND ? GROUP BY k, key';
  const [cur, prev, series, titles] = await env.DB.batch([
    env.DB.prepare(q).bind(from, d),
    env.DB.prepare(q).bind(pFrom, pTo),
    env.DB.prepare("SELECT day, k, n FROM c WHERE k IN ('v', 'u') AND day BETWEEN ? AND ? ORDER BY day").bind(addDays(d, -29), d),
    env.DB.prepare('SELECT path, title FROM t'),
  ]);
  const pm = new Map(prev.results.map(x => [x.k + '\t' + x.key, x.n]));
  const rows = {};
  for (const x of cur.results) (rows[x.k] = rows[x.k] || []).push([x.key, x.n, pm.get(x.k + '\t' + x.key) || 0]);
  for (const k in rows) rows[k].sort((a, b) => b[1] - a[1]);
  const tot = k => [(rows[k] && rows[k][0] && rows[k][0][1]) || 0, pm.get(k + '\t') || 0];
  return { d, from, span, today, views: tot('v'), visitors: tot('u'), rows, series: series.results, titles: Object.fromEntries(titles.results.map(x => [x.path, x.title])) };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const h = cors(req);
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: h ? 204 : 403, headers: { ...(h || {}), 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' } });
    }
    if (url.pathname === '/p' && req.method === 'POST') {
      // 본문은 응답을 보내기 전에 읽어야 한다
      const text = await req.text();
      if (h && text.length < 2000) ctx.waitUntil(hit(req, text, env).catch(e => console.log('hit error', e && e.message)));
      return new Response(null, { status: 204, headers: h || {} });
    }
    if (url.pathname === '/s' && req.method === 'GET') {
      if (!h) return new Response('Forbidden', { status: 403 });
      const key = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      if (!safeEq(key, env.ADMIN_KEY || '')) return json({ error: 'unauthorized' }, h, 401);
      return json(await stats(url, env), h);
    }
    return new Response('ViewMundo', { status: 404 });
  },
  async scheduled(ev, env) {
    const today = KST(Date.now());
    await env.DB.batch([env.DB.prepare('DELETE FROM seen WHERE day < ?').bind(today), env.DB.prepare('DELETE FROM salt WHERE day < ?').bind(today)]);
  },
};
