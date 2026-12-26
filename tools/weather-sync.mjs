// 날씨·적설·파도·수온을 미리 받아 weather.json 한 파일로 만든다. 배포 워크플로가 매시간 실행한다.
// 방문자 브라우저는 외부 날씨 API를 부르지 않고 이 파일만 읽는다.
//
// 출처 (모두 상업적 이용 가능, 출처 표시 필요)
// - 날씨·예보: MET Norway Locationforecast 2.0 (CC BY 4.0 / NLOD). 이용 조건: 연락처가 담긴 User-Agent, 과도한 호출 금지.
//   https://api.met.no/doc/TermsOfService
// - 파도 높이: NOAA WAVEWATCH III 전 지구 모델 (PacIOOS ERDDAP 제공, 자유 이용·재배포 가능)
// - 수온: NOAA Coral Reef Watch 위성 수온 5km (제한 없이 이용 가능, 출처 표시 요청)
// - 지자기 Kp 예보(오로라): NOAA SWPC (미국 정부 저작물, 자유 이용)
//
// 실행: node tools/weather-sync.mjs   (키 필요 없음)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const UA = 'viewmundo/1.0 (+https://github.com/lst914-create/world-livecam)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const key = p => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
const r1 = v => (v == null || Number.isNaN(v) ? null : Math.round(v * 10) / 10);

// ---------- 날씨가 필요한 위치 모으기 ----------
const feeds = JSON.parse(readFileSync('feeds.json', 'utf8'));
const points = new Map(); // key -> {lat, lon, tz}
const add = (p, tz) => { if (Number.isFinite(p.lat) && Number.isFinite(p.lon) && !points.has(key(p))) points.set(key(p), { lat: p.lat, lon: p.lon, tz }); };
for (const c of feeds.countries) for (const ci of c.cities) {
  add(ci, ci.tz || c.tz);
  for (const s of ci.spots || []) add(s, ci.tz || c.tz);
}
if (existsSync('windy.json')) {
  try { for (const c of JSON.parse(readFileSync('windy.json', 'utf8')).countries || []) for (const ci of c.cities || []) add(ci, ci.tz || c.tz || 'UTC'); } catch {}
}
const sea = [];
if (existsSync('korea.json')) {
  for (const sec of JSON.parse(readFileSync('korea.json', 'utf8')).sections) for (const p of sec.places) {
    add(p, 'Asia/Seoul');
    if (sec.id === 'sea') sea.push(p);
  }
}

// ---------- 보일까 지수 대상 (views.json) ----------
const views = existsSync('views.json') ? JSON.parse(readFileSync('views.json', 'utf8')).targets : [];
const tzOf = path => { const [c, ci] = path.split('/'); const C = feeds.countries.find(x => x.id === c), CI = C && C.cities.find(x => x.id === ci); return (CI && (CI.tz || C.tz)) || 'UTC'; };
const vByKey = new Map();
for (const v of views) { add(v, tzOf(v.cams[0])); vByKey.set(key(v), [...(vByKey.get(key(v)) || []), v]); }

// 태양 고도(도). 보일까 지수에서 낮·밤을 가른다.
function sunAlt(lat, lon, ms) {
  const rad = Math.PI / 180, d = ms / 864e5 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const ha = ((18.697374558 + 24.06570982441908 * d) % 24) * 15 * rad + lon * rad - ra;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
}

// 지자기 Kp 예보 (3시간 간격). 오로라 대상이 있을 때만 받는다.
let kp = [];
if (views.some(v => v.type === 'aurora')) {
  try {
    const r = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', { headers: { 'User-Agent': UA } });
    const j = await r.json();
    const rows = Array.isArray(j[0]) ? j.slice(1).map(x => ({ t: x[0], kp: x[1] })) : j.map(x => ({ t: x.time_tag, kp: x.kp }));
    kp = rows.map(x => ({ t: Date.parse(/Z$/.test(x.t) ? x.t : x.t.replace(' ', 'T') + 'Z'), kp: +x.kp })).filter(x => Number.isFinite(x.t) && Number.isFinite(x.kp));
  } catch (e) { console.warn('Kp 실패', e.message); }
}
const kpAt = ms => { let v = null; for (const x of kp) if (x.t <= ms && ms < x.t + 3 * 36e5) v = x.kp; return v; };

// 앞으로 48시간, 매시 0~100점. -1은 의미 없는 시간(산: 밤 / 오로라: 밝음), null은 예보 없음.
// 산(mountain): 낮은·중간 구름과 안개가 정상을 가린다. 스카이라인(skyline): 낮은 구름·안개·비가 문제.
// 오로라(aurora): 전체 구름 × 지자기 활동, 태양이 지평선 아래 12° 이하일 때만.
function visOf(j, v) {
  const byT = new Map(j.properties.timeseries.map(t => [Date.parse(t.time), t]));
  const t0 = new Date(); t0.setUTCMinutes(0, 0, 0);
  const s = [], k = [];
  for (let h = 0; h < 48; h++) {
    const ms = t0.getTime() + h * 36e5, t = byT.get(ms);
    if (!t) { s.push(null); continue; }
    const i = t.data.instant.details, f = x => Math.min(Math.max((x ?? 0) / 100, 0), 1);
    const L = f(i.cloud_area_fraction_low), M = f(i.cloud_area_fraction_medium), H = f(i.cloud_area_fraction_high), F = f(i.fog_area_fraction);
    const alt = sunAlt(v.lat, v.lon, ms + 18e5);
    let c;
    if (v.type === 'aurora') {
      const kv = kpAt(ms); k.push(kv);
      if (alt > -12) { s.push(-1); continue; }
      const kf = kv == null ? 0.5 : kv >= 4 ? 1 : kv >= 3 ? 0.85 : kv >= 2 ? 0.6 : kv >= 1 ? 0.35 : 0.15;
      c = (1 - f(i.cloud_area_fraction)) * kf;
    } else if (v.type === 'mountain') {
      if (alt < -3) { s.push(-1); continue; }
      c = (1 - L) * (1 - 0.85 * M) * (1 - 0.15 * H) * (1 - F) * (i.relative_humidity >= 95 ? 0.85 : 1);
    } else {
      const rain = t.data.next_1_hours?.details?.precipitation_amount ?? 0;
      c = (1 - 0.9 * L) * (1 - 0.25 * M) * (1 - F) * (rain >= 1 ? 0.7 : 1);
    }
    s.push(Math.round(c * 100));
  }
  return { t0: t0.toISOString(), s, ...(v.type === 'aurora' ? { k } : {}) };
}

// ---------- 일출·일몰 (NOAA 태양 계산식) ----------
function sunTimes(lat, lon, date) { // date: 'YYYY-MM-DD' (현지), 결과는 UTC Date
  const rad = Math.PI / 180;
  const d = new Date(date + 'T12:00:00Z');
  const n = Math.round((d - Date.UTC(2000, 0, 1, 12)) / 864e5);
  const J = n - lon / 360;
  const M = (357.5291 + 0.98560028 * J) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const T = 2451545 + J + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const dec = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
  const cosW = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
  if (cosW < -1 || cosW > 1) return null; // 백야·극야
  const w = Math.acos(cosW) / rad / 360;
  const toDate = jd => new Date((jd - 2440587.5) * 864e5);
  return [toDate(T - w), toDate(T + w)];
}
const localParts = (date, tz) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, h: +p.hour };
};

// ---------- MET Norway ----------
const sym = o => o?.summary?.symbol_code || null;
function summarize(j, tz, lat, lon) {
  const ts = j.properties.timeseries;
  const now = ts[0], i0 = now.data.instant.details, n1 = now.data.next_1_hours || now.data.next_6_hours;
  const days = new Map();
  ts.forEach((t, n) => {
    const at = new Date(t.time), { day, h } = localParts(at, tz);
    const i = t.data.instant.details;
    const d = days.get(day) || { date: day, max: -99, min: 99, rain: 0, snow: 0, sym: null, symH: 99 };
    const n6 = t.data.next_6_hours?.details;
    d.max = Math.max(d.max, i.air_temperature, n6?.air_temperature_max ?? -99);
    d.min = Math.min(d.min, i.air_temperature, n6?.air_temperature_min ?? 99);
    // 강수: 다음 시각까지의 간격(앞쪽은 1시간, 뒤쪽은 6시간)에 맞는 값만 더해 겹치지 않게 한다.
    // 0.5°C 이하에서 내린 강수는 눈으로 보고 1mm ≈ 1cm로 어림한다.
    const next = ts[n + 1], gap = next ? (new Date(next.time) - at) / 36e5 : 0;
    const amt = gap === 1 ? t.data.next_1_hours?.details?.precipitation_amount : gap === 6 ? n6?.precipitation_amount : null;
    if (amt) { d.rain += amt; if (i.air_temperature <= 0.5) d.snow += amt; }
    // 하루 대표 날씨: 현지 정오에 가장 가까운 시각의 6시간 요약
    const s = sym(t.data.next_6_hours) || sym(t.data.next_1_hours);
    if (s && Math.abs(h - 12) < d.symH) { d.sym = s; d.symH = Math.abs(h - 12); }
    days.set(day, d);
  });
  const d = [...days.values()].slice(0, 4).map(x => ({ date: x.date, s: x.sym, max: r1(x.max), min: r1(x.min), r: r1(x.rain), sn: r1(x.snow) }));
  const st = sunTimes(lat, lon, d[0].date);
  return {
    c: { t: r1(i0.air_temperature), a: r1(i0.apparent_air_temperature ?? i0.air_temperature), w: r1(i0.wind_speed), h: Math.round(i0.relative_humidity),
      p: r1(n1?.details?.precipitation_amount ?? 0), s: sym(n1) },
    d,
    sr: st ? localParts(st[0], tz).hm : null,
    ss: st ? localParts(st[1], tz).hm : null,
  };
}

const out = { updated: new Date().toISOString(), w: {}, sea: {}, vis: {} };
let ok = 0, fail = 0;
for (const [k, p] of points) {
  const u = `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${p.lat.toFixed(2)}&lon=${p.lon.toFixed(2)}`;
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    out.w[k] = summarize(j, p.tz || 'UTC', p.lat, p.lon);
    for (const v of vByKey.get(k) || []) out.vis[v.id] = visOf(j, v);
    ok++;
  } catch (e) { fail++; console.warn('날씨 실패', k, e.message); }
  await sleep(120); // MET 권장: 초당 20회 이하
}
console.log(`날씨 ${ok}곳 성공, ${fail}곳 실패, 보일까 지수 ${Object.keys(out.vis).length}/${views.length}곳, Kp ${kp.length}칸`);

// ---------- 바다: 파도(WW3, 0.5° 격자) · 수온(CRW, 0.05° 격자) ----------
// 해안 바로 앞은 격자가 육지로 잡혀 값이 없을 수 있어, 주변 칸 중 가장 가까운 바다 값을 쓴다.
const ERD = 'https://pae-paha.pacioos.hawaii.edu/erddap/griddap/';
async function nearest(url, lat, lon, col) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(r.status);
  const rows = (await r.text()).trim().split('\n').slice(2).map(l => l.split(','));
  let best = null;
  for (const row of rows) {
    const v = parseFloat(row[col]); if (Number.isNaN(v)) continue;
    const la = parseFloat(row[col - 2]), lo = parseFloat(row[col - 1]);
    const dd = (la - lat) ** 2 + ((((lo - lon) % 360) + 540) % 360 - 180) ** 2;
    if (!best || dd < best.dd) best = { v, dd, time: row[0] };
  }
  return best;
}
const hourNow = new Date(); hourNow.setUTCMinutes(0, 0, 0);
const T = hourNow.toISOString().replace('.000', '');
for (const p of sea) {
  const k = key(p), o = {};
  const lon360 = (p.lon + 360) % 360;
  try {
    const b = await nearest(`${ERD}ww3_global.csv?Thgt%5B(${T})%5D%5B(0.0)%5D%5B(${(p.lat - 1).toFixed(2)}):(${(p.lat + 1).toFixed(2)})%5D%5B(${(lon360 - 1).toFixed(2)}):(${(lon360 + 1).toFixed(2)})%5D`, p.lat, lon360, 4);
    if (b) o.wave = r1(b.v);
  } catch (e) { console.warn('파도 실패', p.id, e.message); }
  try {
    const b = await nearest(`${ERD}dhw_5km.csv?CRW_SST%5B(last)%5D%5B(${(p.lat + 0.3).toFixed(3)}):(${(p.lat - 0.3).toFixed(3)})%5D%5B(${(p.lon - 0.3).toFixed(3)}):(${(p.lon + 0.3).toFixed(3)})%5D`, p.lat, p.lon, 3);
    if (b) { o.sst = r1(b.v); o.sstDate = b.time.slice(0, 10); }
  } catch (e) { console.warn('수온 실패', p.id, e.message); }
  out.sea[k] = o;
  await sleep(300);
}
console.log(`바다 ${Object.values(out.sea).filter(o => o.wave != null).length}/${sea.length}곳 파도, ${Object.values(out.sea).filter(o => o.sst != null).length}/${sea.length}곳 수온`);

if (!ok) { console.error('날씨를 한 곳도 받지 못해 파일을 만들지 않습니다.'); process.exit(0); } // 배포는 막지 않는다(화면에는 '불러오지 못했습니다'가 나온다)
writeFileSync('weather.json', JSON.stringify(out));
