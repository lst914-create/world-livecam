// Windy 웹캠으로 빈 나라 채우기: WINDY_API_KEY=... node tools/windy-sync.mjs
//
// 약관상 안전한 범위만 씁니다 (https://api.windy.com/webcams/terms).
//  - Windy 공식 API(v3)만 호출. 키는 헤더로만 보내고 결과 파일에는 남기지 않음.
//  - 이미지는 받지도 저장하지도 않음. 화면에는 Windy 공식 타임랩스 플레이어(webcam.player)만 임베드.
//  - 공식 YouTube 라이브가 있는 나라(feeds.json)는 건드리지 않고, 아래 TARGETS 나라만 채움.
//  - 최근 MAX_AGE_H 시간 안에 갱신된 카메라만, 나라당 PER_COUNTRY대, 도시당 PER_CITY대까지.
//  - 결과 windy.json은 배포할 때 만들어 사이트에만 올림 (저장소에는 커밋하지 않음).
import { readFile, writeFile } from 'node:fs/promises';

const KEY = process.env.WINDY_API_KEY;
const root = new URL('../', import.meta.url);
if (!KEY) {
  // 키가 없으면 빈 목록만 만들어 사이트가 404 없이 YouTube 라이브만 보여 주게 함
  await writeFile(new URL('windy.json', root), JSON.stringify({ generated: new Date().toISOString(), countries: [] }) + '\n');
  console.log('WINDY_API_KEY가 없어 Windy 웹캠을 건너뜁니다 (빈 windy.json).');
  process.exit(0);
}
const MAX_AGE_H = 3, PER_COUNTRY = 8, PER_CITY = 3;
// 관광 풍경이 아닌 분류는 뺌
const SKIP = new Set(['traffic', 'airport', 'indoor', 'camping', 'sportarea', 'construction', 'meteo']);

// 국가 코드: [id, 이름, 국기, 대륙, 시간대, 지도(Natural Earth) 이름]
const TARGETS = {
  GR: ['greece', '그리스', '🇬🇷', '유럽', 'Europe/Athens', 'Greece'],
  CN: ['china', '중국', '🇨🇳', '아시아', 'Asia/Shanghai', 'China'],
  VN: ['vietnam', '베트남', '🇻🇳', '아시아', 'Asia/Ho_Chi_Minh', 'Vietnam'],
  PH: ['philippines', '필리핀', '🇵🇭', '아시아', 'Asia/Manila', 'Philippines'],
  MY: ['malaysia', '말레이시아', '🇲🇾', '아시아', 'Asia/Kuala_Lumpur', 'Malaysia'],
  SG: ['singapore', '싱가포르', '🇸🇬', '아시아', 'Asia/Singapore', 'Singapore'],
  KH: ['cambodia', '캄보디아', '🇰🇭', '아시아', 'Asia/Phnom_Penh', 'Cambodia'],
  IN: ['india', '인도', '🇮🇳', '아시아', 'Asia/Kolkata', 'India'],
  NP: ['nepal', '네팔', '🇳🇵', '아시아', 'Asia/Kathmandu', 'Nepal'],
  AE: ['uae', '아랍에미리트', '🇦🇪', '아시아', 'Asia/Dubai', 'United Arab Emirates'],
  JO: ['jordan', '요르단', '🇯🇴', '아시아', 'Asia/Amman', 'Jordan'],
  EG: ['egypt', '이집트', '🇪🇬', '아프리카', 'Africa/Cairo', 'Egypt'],
  MA: ['morocco', '모로코', '🇲🇦', '아프리카', 'Africa/Casablanca', 'Morocco'],
  KE: ['kenya', '케냐', '🇰🇪', '아프리카', 'Africa/Nairobi', 'Kenya'],
  TZ: ['tanzania', '탄자니아', '🇹🇿', '아프리카', 'Africa/Dar_es_Salaam', 'Tanzania'],
  NZ: ['new-zealand', '뉴질랜드', '🇳🇿', '오세아니아', 'Pacific/Auckland', 'New Zealand'],
  PE: ['peru', '페루', '🇵🇪', '중남미', 'America/Lima', 'Peru'],
  AR: ['argentina', '아르헨티나', '🇦🇷', '중남미', 'America/Argentina/Buenos_Aires', 'Argentina'],
  CL: ['chile', '칠레', '🇨🇱', '중남미', 'America/Santiago', 'Chile'],
};

const feeds = JSON.parse(await readFile(new URL('feeds.json', root), 'utf8'));
const taken = new Set(feeds.countries.map(c => c.id));
const slug = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'area';
const pick = o => o && (o.day || o.live || o.month || Object.values(o).find(v => typeof v === 'string'));

async function list(code) {
  const u = new URL('https://api.windy.com/webcams/api/v3/webcams');
  Object.entries({ countries: code, include: 'categories,location,player,urls', limit: 50,
    sortKey: 'popularity', sortDirection: 'desc', lang: 'en' }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { headers: { 'x-windy-api-key': KEY } });
  if (!r.ok) throw new Error(`${code}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).webcams || [];
}

const out = [], report = [];
for (const [code, [id, name, flag, region, tz, geo]] of Object.entries(TARGETS)) {
  if (taken.has(id)) continue;
  const cams = await list(code);
  const fresh = cams.filter(w => {
    const age = (Date.now() - Date.parse(w.lastUpdatedOn)) / 3600e3;
    const cats = (w.categories || []).map(c => c.id);
    return w.status === 'active' && age <= MAX_AGE_H && pick(w.player) && !cats.some(c => SKIP.has(c));
  });
  const cities = new Map();
  let n = 0;
  for (const w of fresh) {
    if (n >= PER_COUNTRY) break;
    const L = w.location || {};
    const cname = L.city || L.region || name;
    const cid = slug(cname);
    const ci = cities.get(cid) || { id: cid, name: cname, lat: L.latitude, lon: L.longitude, spots: [] };
    if (ci.spots.length >= PER_CITY) continue;
    ci.spots.push({ type: 'windy', name: w.title, windy: String(w.webcamId), player: pick(w.player), page: w.urls?.detail || `https://www.windy.com/webcams/${w.webcamId}`, updated: w.lastUpdatedOn });
    cities.set(cid, ci); n++;
  }
  report.push({ 나라: name, 받은수: cams.length, 최근갱신: fresh.length, 넣은수: n });
  if (n) out.push({ id, name, flag, region, tz, geo, cities: [...cities.values()] });
}

await writeFile(new URL('windy.json', root), JSON.stringify({ generated: new Date().toISOString(), countries: out }, null, 2) + '\n');
console.table(report);
console.log(`windy.json: 나라 ${out.length}, 카메라 ${out.reduce((a, c) => a + c.cities.reduce((b, ci) => b + ci.spots.length, 0), 0)}`);
