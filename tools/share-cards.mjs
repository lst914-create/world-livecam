// SNS 공유용 이미지(1200×630 PNG)와 공유 도우미 페이지를 만든다.
//   node tools/share-cards.mjs <출력 폴더>
// - share/vis-{명소}-{en|ko}.png : 명소별 '오늘 보일까?' 카드 (각 명소 예보 페이지의 공유 이미지로도 쓰인다)
// - share/visibility-{en|ko}.png : 11개 명소 한눈에 보기
// - share/new-year-{en|ko}.png   : 새해 카운트다운 페이지 공유 이미지
// - share/index.html             : 오늘 올릴 이미지와 문구 모음 (검색엔진 제외)
// 필요한 것: @resvg/resvg-js 패키지, FONT_DIR 안의 Pretendard-Bold.otf·Pretendard-Regular.otf (OFL).
// 둘 중 하나라도 없으면 아무것도 만들지 않고 끝낸다(사이트는 기본 공유 이미지를 쓴다).
// 이미지는 우리 데이터로만 그린다. 라이브 영상 화면은 캡처하지 않는다.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] || '_site';
const FONT_DIR = process.env.FONT_DIR || 'fonts';
const fonts = ['Pretendard-Bold.otf', 'Pretendard-Regular.otf'].map(f => join(FONT_DIR, f));
let Resvg;
try { ({ Resvg } = await import('@resvg/resvg-js')); } catch { console.log('공유 이미지: @resvg/resvg-js 없음, 건너뜀'); process.exit(0); }
if (!fonts.every(existsSync)) { console.log('공유 이미지: 글꼴 없음, 건너뜀'); process.exit(0); }

const read = f => JSON.parse(readFileSync(f, 'utf8'));
const feeds = read('feeds.json'), views = read('views.json').targets, wx = read('weather.json');
const mon = read('monetize.json');
const domain = (mon.site?.domain || 'viewmundo.com').trim();
const BASE = `https://${domain}/`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tzOf = v => { const [c, ci] = v.cams[0].split('/'); const C = feeds.countries.find(x => x.id === c), CI = C && C.cities.find(x => x.id === ci); return (CI && (CI.tz || C.tz)) || 'UTC'; };
const hourIn = (ms, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(new Date(ms)).padStart(2, '0');
const lev = x => (x == null ? 'na' : x < 0 ? 'dark' : x >= 65 ? 'hi' : x >= 35 ? 'mid' : 'lo');
const COL = { hi: '#2fb36b', mid: '#d9a72b', lo: '#c2473c', dark: '#2a2e37', na: '#1d2027' };
const TXT = (l, v, ko) => l === 'dark' ? (v.type === 'aurora' ? (ko ? '밝은 시간' : 'Too bright') : (ko ? '밤' : 'Dark'))
  : ({ hi: ko ? '높음' : 'Good', mid: ko ? '보통' : 'Fair', lo: ko ? '낮음' : 'Poor', na: ko ? '예보 없음' : 'No forecast' })[l];
const now = Date.now();

// 앞으로 24시간: 시간별 점수, 가장 좋은 점수, 그 점수 근처(-10점 이내)로 이어지는 가장 좋은 시간대
function state(v) {
  const d = wx.vis && wx.vis[v.id];
  if (!d) return null;
  const t0 = Date.parse(d.t0), i0 = Math.max(0, Math.floor((now - t0) / 3600000));
  const hours = [];
  for (let i = i0; i < Math.min(d.s.length, i0 + 24); i++) hours.push({ t: t0 + i * 3600000, s: d.s[i] });
  if (!hours.length) return null;
  const lit = hours.filter(h => h.s >= 0);
  const best = lit.length ? Math.max(...lit.map(h => h.s)) : -1;
  let win = null;
  if (best >= 35) {
    const bi = hours.findIndex(h => h.s === best);
    let a = bi, b = bi;
    while (a > 0 && hours[a - 1].s >= best - 10) a--;
    while (b < hours.length - 1 && hours[b + 1].s >= best - 10) b++;
    win = [hours[a].t, hours[b].t + 3600000];
  }
  return { hours, now: hours[0].s, best, win, tz: tzOf(v) };
}

const W = 1200, H = 630;
const frame = (inner, ko, foot) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#15171c"/><stop offset="1" stop-color="#0c0d10"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#g)"/>
<text x="64" y="86" font-family="Pretendard" font-weight="700" font-size="34" fill="#f3f1ec">View<tspan fill="#ff4b3e">Mundo</tspan></text>
${inner}
<text x="64" y="${H - 40}" font-family="Pretendard" font-size="22" fill="#9a9ca3">${esc(foot || (ko ? 'viewmundo.com · 공식 라이브캠과 구름 예보(MET Norway, CC BY 4.0)' : 'viewmundo.com · official live cams & cloud forecast (MET Norway, CC BY 4.0)'))}</text>
</svg>`;
const kstStamp = ko => new Intl.DateTimeFormat(ko ? 'ko-KR' : 'en-GB', { timeZone: ko ? 'Asia/Seoul' : 'UTC', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now)) + (ko ? ' 기준' : ' UTC');

function visCard(v, st, ko) {
  const name = ko ? v.name.ko : v.name.en, l = lev(st.best), c = COL[l];
  const title = ko ? `오늘 ${name} 보일까?` : `Can you see ${name} today?`;
  const winTxt = st.win ? (ko ? `가장 좋은 때: 현지 ${hourIn(st.win[0], st.tz)}~${hourIn(st.win[1], st.tz)}시` : `Best: ${hourIn(st.win[0], st.tz)}:00–${hourIn(st.win[1], st.tz)}:00 local time`)
    : (ko ? '앞으로 24시간 동안 볼 수 있는 시간이 없습니다' : 'No viewing window in the next 24 hours');
  const bw = 1072 / 24;
  const bars = st.hours.map((h, i) => `<rect x="${64 + i * bw}" y="430" width="${bw - 4}" height="46" rx="6" fill="${COL[lev(h.s)]}"/>`).join('')
    + st.hours.map((h, i) => (i % 6 === 0 ? `<text x="${64 + i * bw}" y="508" font-family="Pretendard" font-size="20" fill="#9a9ca3">${hourIn(h.t, st.tz)}${ko ? '시' : ':00'}</text>` : '')).join('');
  return frame(`
<text x="64" y="186" font-family="Pretendard" font-weight="700" font-size="${title.length > 26 ? 50 : 60}" fill="#f3f1ec">${esc(title)}</text>
<rect x="64" y="226" width="${l === 'dark' || l === 'na' ? 300 : 260}" height="120" rx="22" fill="${c}"/>
<text x="${64 + (l === 'dark' || l === 'na' ? 150 : 130)}" y="306" text-anchor="middle" font-family="Pretendard" font-weight="700" font-size="56" fill="${l === 'hi' ? '#06150d' : l === 'mid' ? '#1a1303' : '#ffffff'}">${esc(TXT(l, v, ko))}</text>
${st.best >= 0 ? `<text x="${64 + 290}" y="306" font-family="Pretendard" font-weight="700" font-size="72" fill="#f3f1ec">${st.best}<tspan font-size="32" fill="#9a9ca3">${ko ? '점' : ' / 100'}</tspan></text>` : ''}
<text x="64" y="398" font-family="Pretendard" font-size="30" fill="#f3f1ec">${esc(winTxt)}</text>
${bars}
<text x="${W - 64}" y="86" text-anchor="end" font-family="Pretendard" font-size="22" fill="#9a9ca3">${esc(kstStamp(ko))}</text>`, ko);
}

function summaryCard(rows, ko) {
  const rh = 33;
  return frame(`
<text x="64" y="150" font-family="Pretendard" font-weight="700" font-size="46" fill="#f3f1ec">${esc(ko ? '오늘 보일까? 명소별 보일 가능성' : 'Visible today? Landmark forecast')}</text>
<text x="${W - 64}" y="86" text-anchor="end" font-family="Pretendard" font-size="22" fill="#9a9ca3">${esc(kstStamp(ko))}</text>
${rows.map(({ v, st }, i) => { const y = 178 + i * rh, l = lev(st.best); return `<text x="64" y="${y + 26}" font-family="Pretendard" font-size="25" fill="#f3f1ec">${esc(ko ? v.name.ko : v.name.en)}</text>
<rect x="700" y="${y + 3}" width="200" height="30" rx="8" fill="${COL[l]}"/><text x="800" y="${y + 26}" text-anchor="middle" font-family="Pretendard" font-weight="700" font-size="21" fill="${l === 'hi' ? '#06150d' : l === 'mid' ? '#1a1303' : '#fff'}">${esc(TXT(l, v, ko))}${st.best >= 0 ? ` ${st.best}` : ''}</text>
<text x="${W - 64}" y="${y + 26}" text-anchor="end" font-family="Pretendard" font-size="21" fill="#9a9ca3">${st.win ? `${hourIn(st.win[0], st.tz)}–${hourIn(st.win[1], st.tz)}${ko ? '시' : 'h'}` : '—'}</text>`; }).join('')}`, ko);
}

function newYearCard(ko) {
  const now0 = new Date(now), Y = now0.getUTCMonth() === 0 && now0.getUTCDate() <= 1 ? now0.getUTCFullYear() : now0.getUTCFullYear() + 1;
  const stops = ko ? [['시드니', '31일 22:00'], ['서울·도쿄', '1일 00:00'], ['런던', '1일 09:00'], ['뉴욕', '1일 14:00']]
    : [['Sydney', '13:00 UTC'], ['Tokyo · Seoul', '15:00 UTC'], ['London', '00:00 UTC'], ['New York', '05:00 UTC']];
  return frame(`
<text x="64" y="200" font-family="Pretendard" font-weight="700" font-size="66" fill="#f3f1ec">${esc(ko ? `${Y} 새해 카운트다운 라이브` : `New Year ${Y} countdown live`)}</text>
<text x="64" y="262" font-family="Pretendard" font-size="32" fill="#c9c8c4">${esc(ko ? '자정을 맞는 도시의 라이브캠을 순서대로 자동으로' : 'Follow midnight around the world on official live cams')}</text>
${stops.map(([c, t], i) => `<circle cx="${110 + i * 330}" cy="380" r="14" fill="${i === 1 ? '#ff4b3e' : '#ffc46b'}"/>${i < 3 ? `<rect x="${124 + i * 330}" y="378" width="302" height="4" fill="#2a2e37"/>` : ''}
<text x="${110 + i * 330}" y="440" text-anchor="middle" font-family="Pretendard" font-weight="700" font-size="32" fill="#f3f1ec">${esc(c)}</text>
<text x="${110 + i * 330}" y="480" text-anchor="middle" font-family="Pretendard" font-size="24" fill="#9a9ca3">${esc(t)}</text>`).join('')}
${ko ? '<text x="64" y="540" font-family="Pretendard" font-size="22" fill="#9a9ca3">시각은 한국 시각</text>' : ''}`, ko, ko ? 'viewmundo.com · 각 도시의 공식 라이브 카메라' : 'viewmundo.com · official live cams from each city');
}

const png = svg => new Resvg(svg, { fitTo: { mode: 'width', value: W }, font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Pretendard' } }).render().asPng();
mkdirSync(join(OUT, 'share'), { recursive: true });
const made = [];
const rows = views.map(v => ({ v, st: state(v) })).filter(x => x.st);
for (const ko of [false, true]) {
  const lg = ko ? 'ko' : 'en';
  for (const { v, st } of rows) { writeFileSync(join(OUT, `share/vis-${v.id}-${lg}.png`), png(visCard(v, st, ko))); made.push(`vis-${v.id}-${lg}`); }
  if (rows.length) writeFileSync(join(OUT, `share/visibility-${lg}.png`), png(summaryCard(rows, ko)));
  writeFileSync(join(OUT, `share/new-year-${lg}.png`), png(newYearCard(ko)));
}

// 공유 도우미 페이지: 이미지 + 올릴 문구 (검색엔진 제외, 사이트맵에 넣지 않음)
const tag = v => ({ 'mt-fuji': ['#후지산 #일본여행', '#MtFuji #Japan'], 'taipei-101': ['#타이베이 #대만여행', '#Taipei101 #Taiwan'], 'reykjavik-aurora': ['#오로라 #아이슬란드', '#NorthernLights #Iceland'] }[v.id] || ['#여행 #라이브캠', '#travel #livecam']);
const cap = (v, st, ko) => {
  const name = ko ? v.name.ko : v.name.en, l = lev(st.best), url = `${BASE}${ko ? 'ko/' : ''}guide/visibility/${v.id}/`;
  const w = st.win ? (ko ? ` 가장 좋은 때는 현지 ${hourIn(st.win[0], st.tz)}~${hourIn(st.win[1], st.tz)}시.` : ` Best around ${hourIn(st.win[0], st.tz)}:00–${hourIn(st.win[1], st.tz)}:00 local time.`) : '';
  return ko ? `오늘 ${name} 보일까? 보일 가능성 ${TXT(l, v, true)}${st.best >= 0 ? `(${st.best}점)` : ''}.${w} 실시간 라이브캠과 시간대별 예보 👉 ${url} ${tag(v)[0]}`
    : `Can you see ${name} today? ${TXT(l, v, false)}${st.best >= 0 ? ` (${st.best}/100)` : ''}.${w} Live cam & hourly forecast 👉 ${url} ${tag(v)[1]}`;
};
const item = (img, text) => `<figure><img src="${img}" alt="" loading="lazy" width="600" height="315"><figcaption><textarea readonly rows="4">${esc(text)}</textarea><p><a href="${img}" download>PNG</a> <button type="button" data-copy>Copy</button></p></figcaption></figure>`;
const sorted = [...rows].sort((a, b) => b.st.best - a.st.best);
writeFileSync(join(OUT, 'share/index.html'), `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Share kit — ViewMundo</title><link rel="stylesheet" href="../style.css">
<style>.kit{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:18px}.kit figure{margin:0;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden}.kit img{width:100%;height:auto;display:block}.kit figcaption{padding:12px}.kit textarea{width:100%;box-sizing:border-box;background:var(--panel2);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:8px;font:inherit;font-size:13px}.kit p{margin:8px 0 0;display:flex;gap:12px;align-items:center}.kit a{text-decoration:underline}.kit button{background:var(--panel2);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:4px 12px;cursor:pointer}</style></head>
<body><main class="wrap doc" style="max-width:1200px"><h1>공유 도우미 · Share kit</h1>
<p>매시간 새로 만들어지는 SNS용 이미지와 올릴 문구입니다. 이미지는 우리 예보 데이터로 그린 것이며 라이브 영상 화면은 들어 있지 않습니다. 이 페이지는 검색엔진에 노출되지 않습니다. (${esc(kstStamp(true))})</p>
<h2>한국어</h2><div class="kit">${item('new-year-ko.png', `새해를 세계의 라이브캠으로 맞아 보세요. 시드니부터 뉴욕까지, 자정을 맞는 도시를 순서대로 자동으로 보여 줍니다 🎆 ${BASE}ko/guide/new-year/ #새해 #카운트다운`)}${rows.length ? item('visibility-ko.png', `오늘 보일까? 후지산, 타이베이 101, 오로라 등 명소 11곳의 오늘 보일 가능성 👉 ${BASE}ko/guide/visibility/ #여행 #라이브캠`) : ''}${sorted.map(({ v, st }) => item(`vis-${v.id}-ko.png`, cap(v, st, true))).join('')}</div>
<h2>English</h2><div class="kit">${item('new-year-en.png', `Watch the new year arrive around the world on official live cams — from Sydney to New York, automatically in the order midnight arrives 🎆 ${BASE}guide/new-year/ #NewYear #Countdown`)}${rows.length ? item('visibility-en.png', `Visible today? Mt. Fuji, Taipei 101, the northern lights and more — today's visibility forecast 👉 ${BASE}guide/visibility/ #travel #livecam`) : ''}${sorted.map(({ v, st }) => item(`vis-${v.id}-en.png`, cap(v, st, false))).join('')}</div>
</main><script>document.addEventListener('click',function(e){if(!e.target.matches('[data-copy]'))return;var t=e.target.closest('figcaption').querySelector('textarea');navigator.clipboard.writeText(t.value).then(function(){e.target.textContent='✓';setTimeout(function(){e.target.textContent='Copy'},1500)})})</script></body></html>
`);
console.log(`공유 이미지 ${made.length + (rows.length ? 2 : 0) + 2}장, share/index.html`);
