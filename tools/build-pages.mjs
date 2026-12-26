// 검색엔진과 애드센스 심사용 정적 페이지를 만든다. 사이트 본체는 #주소로 움직이는 한 페이지 앱이라
// 검색엔진이 나라·도시 화면을 읽기 어렵다. 그래서 같은 내용을 보통 HTML로 한 번 더 만든다.
//
// 만드는 것 (out 폴더 안)
// - 영어(기본): guide/index.html, guide/{나라}/index.html, guide/kr/index.html
// - 한국어:     ko/guide/... (같은 구성). 두 언어 페이지는 hreflang으로 서로 연결한다.
// - content/country/{나라}.{en|ko}.md 가 있으면 나라 페이지에 긴 안내 글로 넣는다
// - content/articles/{slug}.{en|ko}.md 는 guide/articles/{slug}/ 글 페이지가 된다 (머리에 title:, desc:, date: 줄)
// - sitemap.xml, robots.txt(사이트맵 줄 추가)
// - monetize.json의 site.domain이 있으면 CNAME, ads.adsenseClient가 있으면 ads.txt
// - index.html·about.html의 주소(canonical·og)를 실제 주소로 바꾸고, 애드센스 확인 태그를 넣는다
//
// 실행: node tools/build-pages.mjs [out]   (기본 out은 _site. 로컬에서 볼 때는 . 을 주면 된다)
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] || '_site';
const read = f => JSON.parse(readFileSync(f, 'utf8'));
const feeds = read('feeds.json'), guidesKo = read('guides.json'), mon = read('monetize.json'), EN = read('i18n/en.json');
const korea = existsSync('korea.json') ? read('korea.json') : null;
const views = existsSync('views.json') ? read('views.json').targets : [];
const wx = existsSync('weather.json') ? read('weather.json') : null; // 배포 워크플로가 바로 앞에서 만든다
const tripG = existsSync('trip-guide.json') ? read('trip-guide.json') : null;
// 시간대 오프셋(ms): 그 시각에 그 도시 시계가 UTC보다 얼마나 앞서는지
const tzOffMs = (tz, t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(t / 60000) * 60000; };
// MET Norway 날씨 기호 → 아이콘·말 (app.js와 같은 규칙)
const SYM = [['thunder', '⛈️', '뇌우', 'Thunderstorm'], ['heavysnow', '❄️', '많은 눈', 'Heavy snow'], ['lightsnow', '🌨️', '약한 눈', 'Light snow'], ['snow', '🌨️', '눈', 'Snow'],
  ['sleet', '🌨️', '진눈깨비', 'Sleet'], ['heavyrain', '🌧️', '강한 비', 'Heavy rain'], ['lightrain', '🌦️', '약한 비', 'Light rain'], ['rain', '🌧️', '비', 'Rain'],
  ['fog', '🌫️', '안개', 'Fog'], ['cloudy', '☁️', '흐림', 'Cloudy'], ['partlycloudy', '⛅', '구름 조금', 'Partly cloudy'], ['fair', '🌤️', '대체로 맑음', 'Fair'], ['clearsky', '☀️', '맑음', 'Clear']];
const wsym = (code, ko) => {
  if (!code) return ['🌡️', ''];
  const [base, part] = code.split('_'), night = part === 'night' || part === 'polartwilight';
  const w = SYM.find(x => base.startsWith(x[0]) || base.includes(x[0])) || ['', '🌡️', '', ''];
  const shower = base.includes('showers') && !base.includes('snow') && !base.includes('thunder');
  const text = ko ? w[2] + (shower ? ' 소나기' : '') : shower ? w[3].replace(/rain|Rain/, 'showers').replace(/^showers/, 'Showers') : w[3];
  return [night && (base === 'clearsky' || base === 'fair') ? '🌙' : shower ? '🌦️' : w[1], text];
};
const stayHref = (q, ko) => { const p = mon.partners?.stay; if (!p) return ''; const u = new URL((ko ? p.url : p.url_en || p.url).replace('{q}', encodeURIComponent(q))); for (const [k, v] of Object.entries(p.params || {})) if (v) u.searchParams.set(k, v); return u.href; };
const shareImg = (f, fallback = 'og.png') => (existsSync(join(OUT, 'share', f)) ? `share/${f}` : fallback);
const affRel = Object.values(mon.partners || {}).some(p => Object.values(p.params || {}).some(Boolean)) ? 'sponsored nofollow noopener' : 'nofollow noopener';
const SITE = 'ViewMundo';
const DEFAULT = 'https://lst914-create.github.io/world-livecam/';
const domain = (mon.site?.domain || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
const BASE = domain ? `https://${domain}/` : DEFAULT;
const client = (mon.ads?.adsenseClient || '').trim();
const listSlot = (mon.ads?.slots?.list || '').trim();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = new Date().toISOString().slice(0, 10);
const plural = (n, w, ws = w + 's') => `${n} ${n === 1 ? w : ws}`;

// 언어별 이름·문구
function makeLang(lang) {
  const ko = lang === 'ko';
  const t = (k, e) => (ko ? k : e);
  return {
    lang, ko, t,
    prefix: ko ? 'ko/' : '',
    locale: ko ? 'ko_KR' : 'en_US',
    country: c => (ko ? c.name : EN.countries[c.id] || c.name),
    city: (c, ci) => (ko ? ci.name : EN.cities[`${c.id}/${ci.id}`] || ci.name),
    spot: s => (ko ? s.name : EN.spots[s.video] || s.name),
    kind: k => (ko ? k : EN.kinds[k] || k),
    channel: ch => (ko ? ch : EN.channels?.[ch] || ch),
    region: r => (ko ? r : EN.regions[r] || r),
    gCountry: id => (ko ? guidesKo.countries[id] : EN.guides.countries[id]) || '',
    gCity: key => (ko ? guidesKo.cities[key] : EN.guides.cities[key]) || '',
    section: sec => (ko ? sec : { ...sec, ...(EN.korea.sections[sec.id] || {}) }),
    place: p => (ko ? p : { ...p, ...(EN.korea.places[p.id] || {}), kind: EN.kinds[p.kind] || p.kind, channel: EN.channels?.[p.channel] || p.channel })
  };
}

const naver = (mon.site?.naverVerification || '').trim();
// 확인 태그: 애드센스, 네이버 서치어드바이저
const adMeta = [client ? `<meta name="google-adsense-account" content="${esc(client)}">` : '',
  naver ? `<meta name="naver-site-verification" content="${esc(naver)}">` : ''].filter(Boolean).join('\n');
const adBlock = L => client && listSlot ? `<aside class="wrap ad" aria-label="${L.t('광고', 'Advertisement')}"><small>${L.t('광고', 'Ad')}</small>
<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(client)}" data-ad-slot="${esc(listSlot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
<script async crossorigin="anonymous" src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}"></script>
<script>(window.adsbygoogle=window.adsbygoogle||[]).push({});</script></aside>` : '';

// path: 언어 접두어 없는 경로 (예: guide/japan/). 한·영 두 페이지의 주소를 hreflang으로 묶는다.
function page(L, { path, title, desc, body, root, noAds = false, image = 'og.png' }) {
  const url = BASE + L.prefix + path;
  const app = `${root}${L.ko ? '?lang=ko' : '?lang=en'}`;
  return `<!DOCTYPE html>
<html lang="${L.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="en" href="${BASE}${path}">
<link rel="alternate" hreflang="ko" href="${BASE}ko/${path}">
<link rel="alternate" hreflang="x-default" href="${BASE}${path}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${SITE}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${BASE}${image}">
<meta property="og:locale" content="${L.locale}">
<meta name="twitter:card" content="summary_large_image">
${adMeta}
<meta name="theme-color" content="#0c0d10">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="${root}style.css">
</head>
<body class="show-${L.lang}">
<header class="top"><div class="wrap bar">
  <a class="logo" href="${app}">View<b>Mundo</b></a>
  <nav class="topnav" aria-label="${L.t('바로가기', 'Shortcuts')}"><a href="${app}">${L.t('라이브 지도', 'Live map')}</a><a href="${root}${L.prefix}guide/">${L.t('여행지 안내', 'Travel guide')}</a><a href="${app}#kr">${L.t('국내 스키·바다', 'Korea Ski &amp; Sea')}</a><a href="${app}#trip">${L.t('내 여행', 'My trips')}</a></nav>
  <div class="lang" role="group" aria-label="Language"><a class="lb" lang="en" href="${root}${path}">EN</a><a class="lb" lang="ko" href="${root}ko/${path}">한국어</a></div>
</div></header>
<main class="wrap gpage">
${body}
</main>
${noAds ? '' : adBlock(L)}
<footer class="foot"><div class="wrap">
  <p>${L.t(`${SITE}는 세계 관광지의 지금 모습을 방송사·관광청·지자체 등 공식 채널의 라이브 카메라로 보여 주는 서비스입니다. 안내문은 ${SITE}가 직접 썼습니다.`,
    `${SITE} shows famous places around the world as they are right now, through live cams from official channels such as broadcasters, tourism boards and local governments. Guide texts are written by ${SITE}.`)}</p>
  <p class="small"><a href="${root}about.html${L.ko ? '?lang=ko' : '?lang=en'}" style="text-decoration:underline">${L.t('서비스 소개', 'About')}</a> · <a href="${root}privacy.html${L.ko ? '?lang=ko' : '?lang=en'}" style="text-decoration:underline">${L.t('개인정보처리방침', 'Privacy policy')}</a> · <a href="${root}about.html${L.ko ? '?lang=ko#contact-ko' : '?lang=en#contact'}" style="text-decoration:underline">${L.t('문의', 'Contact')}</a></p>
</div></footer>
</body>
</html>
`;
}

// ---- 직접 쓴 긴 글 (content/) ----
// 아주 작은 마크다운: ## / ### 제목, - 목록, 빈 줄로 문단, **굵게**, [글](주소)
// 주소 앞 app:#... 은 라이브 화면, guide:japan 은 나라 안내, article:slug 는 다른 글로 바꾼다
function readMd(f) {
  if (!existsSync(f)) return null;
  const raw = readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  const meta = {}; let body = raw;
  const m = raw.match(/^---\n([\s\S]*?)\n---\n/);
  if (m) { for (const line of m[1].split('\n')) { const i = line.indexOf(':'); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); } body = raw.slice(m[0].length); }
  return { meta, body };
}
function md(src, link) {
  const inline = t => esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, url) => `<a href="${link(url.replace(/&amp;/g, '&'))}">${txt}</a>`);
  const out = []; let list = null, para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } if (list) { out.push(`<ul>${list.map(li => `<li>${inline(li.t)}${li.sub.length ? `<ul>${li.sub.map(x => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`); list = null; } };
  for (const line of src.split('\n')) {
    const t = line.trim();
    if (!t) { flush(); continue; }
    let h;
    if ((h = t.match(/^(#{2,3})\s+(.*)$/))) { flush(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    if (t.startsWith('- ')) {
      if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; }
      if (/^\s{2,}- /.test(line) && list?.length) list[list.length - 1].sub.push(t.slice(2)); // 들여 쓴 줄은 한 단계 아래 목록
      else (list ||= []).push({ t: t.slice(2), sub: [] });
      continue;
    }
    if (list) flush();
    para.push(t);
  }
  flush();
  return out.join('\n');
}
const articleSlugs = existsSync('content/articles')
  ? [...new Set(readdirSync('content/articles').filter(f => f.endsWith('.md')).map(f => f.replace(/\.(en|ko)\.md$/, '')))].sort()
  : [];

const crumb = (L, items) => `<nav class="crumb" aria-label="${L.t('위치', 'Breadcrumb')}">${items.map(([t, h]) => h ? `<a href="${h}">${esc(t)}</a>` : `<span>${esc(t)}</span>`).join('<i>/</i>')}</nav>`;
const pages = [];
const write = (path, html) => { const f = join(OUT, path); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, html); pages.push(path.replace(/index\.html$/, '')); };

function build(L) {
  const P = L.prefix, up = L.ko ? '../' : ''; // ko/ 아래는 한 단계 더 깊다
  const app = (root, hash = '') => `${root}${L.ko ? '?lang=ko' : '?lang=en'}${hash}`;
  // depth: 글이 놓인 곳에서 guide/ 까지 올라가는 경로
  const linker = (root, toGuide) => url =>
    url.startsWith('app:') ? app(root, url.slice(4))
    : url.startsWith('guide:') ? `${toGuide}${url.slice(6)}/`
    : url.startsWith('article:') ? `${toGuide}articles/${url.slice(8)}/`
    : esc(url);
  const article = (slug) => readMd(`content/articles/${slug}.${L.lang}.md`);

  // 나라별
  for (const c of feeds.countries) {
    const root = up + '../../';
    const n = c.cities.reduce((a, ci) => a + ci.spots.length, 0);
    const cn = L.country(c);
    const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide'), '../'], [cn]])}
<h1>${c.flag} ${esc(L.t(`${cn} 라이브 카메라와 여행 안내`, `${cn} live cams & travel guide`))}</h1>
<p class="guide">${esc(L.gCountry(c.id))}</p>
${(() => { const a = readMd(`content/country/${c.id}.${L.lang}.md`); return a ? `<article class="g-article">
${md(a.body, linker(root, '../'))}
</article>` : ''; })()}
<p class="g-meta">${esc(L.region(c.region))} · ${L.t(`도시 ${c.cities.length}곳 · 공식 라이브 카메라 ${n}대`, `${plural(c.cities.length, 'city', 'cities')} · ${plural(n, 'official live cam')}`)} · <a href="${app(root, '#' + c.id)}">${L.t('라이브 지도에서 보기 →', 'Open on the live map →')}</a></p>
${c.cities.map(ci => { const cin = L.city(c, ci); return `<section class="g-city" id="${ci.id}">
  <h2><a href="${ci.id}/">${esc(cin)}</a></h2>
  <p>${esc(L.gCity(c.id + '/' + ci.id))}</p>
  <ul class="g-spots">${ci.spots.map((s, i) => `<li><a href="${app(root, `#${c.id}/${ci.id}/${i}`)}">${esc(L.spot(s))}</a>
  <span>${esc(L.channel(s.channel || ''))}${s.kind ? ` · ${esc(L.kind(s.kind))}` : ''}</span></li>`).join('')}</ul>
  <p class="g-more"><a href="${ci.id}/">${esc(L.t(`${cin} 라이브캠, 날씨, 추천 코스와 숙소 지역 →`, `${cin} live cams, weather, itinerary and where to stay →`))}</a></p>
</section>`; }).join('\n')}
<p class="credit">${L.t('영상은 각 채널이 YouTube에 공개한 라이브를 공식 플레이어로 재생합니다. 채널 이름은 영상 제공처입니다.', 'Video is each channel\'s public YouTube live stream, played in the official player. The channel name shows who provides it.')}</p>`;
    const cityNames = c.cities.map(ci => L.city(c, ci)).join(', ');
    const short = cityNames.length > 40 ? cityNames.slice(0, 40) + '…' : cityNames;
    write(`${P}guide/${c.id}/index.html`, page(L, { path: `guide/${c.id}/`, root,
      title: L.t(`${cn} 라이브 카메라 — ${short} 지금 모습 | ${SITE}`, `${cn} live cams — ${short} right now | ${SITE}`),
      desc: L.t(`${L.gCountry(c.id)} ${cityNames}의 공식 라이브 카메라 ${n}대.`, `${L.gCountry(c.id)} ${plural(n, 'official live cam')} in ${cityNames}.`).slice(0, 155), body }));
  }


  // ---- 도시별 라이브캠 페이지: guide/{나라}/{도시}/ (검색용. 영상이 있는 페이지라 광고 없음) ----
  for (const c of feeds.countries) for (const ci of c.cities) {
    const root = up + '../../../', key = `${c.id}/${ci.id}`, cn = L.country(c), cin = L.city(c, ci), tz = ci.tz || c.tz;
    const live = ci.spots.map((s, i) => ({ s, i })).filter(x => x.s.video);
    if (!live.length) continue;
    const names = live.map(x => L.spot(x.s));
    const top = names.slice(0, 2).join(', ') + (names.length > 2 ? L.t(' 등', ' & more') : '');
    const off = tzOffMs(tz, Date.now()) / 3600000, offTxt = h => (h >= 0 ? '+' : '−') + (Math.abs(h) % 1 ? Math.abs(h).toFixed(1) : Math.abs(h));
    const kOff = off - 9;
    const gap = L.ko ? (kOff === 0 ? '한국과 같은 시간' : `한국보다 ${Math.abs(kOff) % 1 ? Math.abs(kOff).toFixed(1) : Math.abs(kOff)}시간 ${kOff < 0 ? '늦음' : '빠름'}`) : `UTC${offTxt(off)}`;
    const w = wx && Number.isFinite(ci.lat) ? wx.w[`${ci.lat.toFixed(2)},${ci.lon.toFixed(2)}`] : null;
    const tg = tripG && tripG.cities[key];
    const vs = views.filter(v => v.cams.some(p => p.startsWith(key + '/')));
    const L2 = o => (o ? (L.ko ? o.ko : o.en) || '' : '');
    const SL = { am: ['🌤️', '오전', 'Morning'], pm: ['☀️', '오후', 'Afternoon'], sunset: ['🌇', '해 질 녘', 'Sunset'], night: ['🌃', '밤', 'Evening'] };
    const deg = n => `${Math.round(n)}°`;
    const others = c.cities.filter(x => x !== ci && x.spots.some(s => s.video));
    const first = live[0];
    const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide'), '../../'], [cn, '../'], [cin]])}
<h1>${c.flag} ${esc(L.t(`${cin} 라이브캠: ${top}`, `${cin} live cams: ${top}`))}</h1>
<p class="guide">${esc(L.gCity(key))} ${esc(L.t(`${cin}에는 공식 라이브 카메라가 ${live.length}대 있습니다. 아래 목록에서 카메라를 누르면 바로 재생됩니다.`, `There ${live.length === 1 ? 'is 1 official live cam' : `are ${live.length} official live cams`} in ${cin}. Press any cam below to play it here.`))}</p>
<dl class="t-facts">
  <div><dt>${L.t('현지 시각', 'Local time')}</dt><dd><b id="lc-time" data-tz="${esc(tz)}">—</b></dd></div>
  <div><dt>${L.t('시차', 'Time zone')}</dt><dd>${gap}</dd></div>
  ${w && w.sr ? `<div><dt>${L.t('일출 · 일몰', 'Sunrise · sunset')}</dt><dd>${w.sr} · ${w.ss}</dd></div>` : ''}
  ${w && w.c ? `<div><dt>${L.t('지금 날씨', 'Weather now')}</dt><dd>${wsym(w.c.s, L.ko)[0]} ${deg(w.c.t)} ${esc(wsym(w.c.s, L.ko)[1])}</dd></div>` : ''}
</dl>
<section class="ny-live" id="lc">
  <div class="ny-head"><div><p class="ny-k">LIVE</p><h2 id="lc-name">${esc(L.spot(first.s))}</h2><p class="ny-spot" id="lc-ch">${esc(L.channel(first.s.channel || ''))}</p></div></div>
  <div class="ny-player"><iframe id="lc-frame" title="${esc(L.spot(first.s))}" src="https://www.youtube-nocookie.com/embed/${first.s.video}?autoplay=1&amp;mute=1&amp;playsinline=1&amp;rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
  <p class="ny-ctl"><small>${L.t('영상은 각 채널이 YouTube에 공개한 라이브를 공식 플레이어로 재생합니다. 라이브는 보통 수 초에서 1분 정도 늦게 보입니다.', 'Each channel\'s public YouTube live stream, played in the official player. Live video usually runs a few seconds to a minute behind.')}</small></p>
</section>
<h2 class="ny-h2">${L.t(`${cin}의 라이브 카메라`, `Live cams in ${cin}`)}</h2>
<ul class="g-spots">${live.map(({ s, i }) => `<li id="cam-${i}"><button type="button" class="ny-play" data-v="${s.video}" data-name="${esc(L.spot(s))}" data-ch="${esc(L.channel(s.channel || ''))}" aria-label="${esc(L.t(`${L.spot(s)} 재생`, `Play ${L.spot(s)}`))}">▶</button><a href="${app(root, `#${key}/${i}`)}">${esc(L.spot(s))}</a>
  <span>${esc(L.channel(s.channel || ''))}${s.kind ? ` · ${esc(L.kind(s.kind))}` : ''}</span></li>`).join('')}</ul>
${w && w.d ? `<h2 class="ny-h2">${L.t(`${cin} 날씨`, `${cin} weather`)}</h2>
<ul class="wx-days lc-days">${w.d.map(x => { const [ic, tx] = wsym(x.s, L.ko); return `<li><span>${new Intl.DateTimeFormat(L.ko ? 'ko-KR' : 'en-GB', { weekday: 'short', month: 'numeric', day: 'numeric', timeZone: 'UTC' }).format(new Date(x.date + 'T00:00:00Z'))}</span><em title="${esc(tx)}">${ic}</em><b>${deg(x.max)}</b><small>${deg(x.min)}</small>${x.r >= 1 ? `<small>☔ ${Math.round(x.r)}mm</small>` : ''}</li>`; }).join('')}</ul>
<p class="credit">${L.t('날씨', 'Weather')}: <a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> (CC BY 4.0) · ${L.t('한 시간마다 갱신', 'updated hourly')}</p>` : ''}
${vs.length ? `<h2 class="ny-h2">${L.t('오늘 보일까?', 'Visible today?')}</h2><ul class="g-spots">${vs.map(v => `<li><a href="../../visibility/${v.id}/">${esc(L.ko ? v.name.ko : v.name.en)}</a><span>${L.t('시간대별 보일 가능성 예보 →', 'Hourly visibility forecast →')}</span></li>`).join('')}</ul>` : ''}
${tg ? `<h2 class="ny-h2">${L.t(`${cin} 추천 코스`, `Suggested ${cin} itinerary`)}</h2>
${tg.days.map((day, di) => `<section class="t-day"><h3>${tg.days.length > 1 ? L.t(`${di + 1}일째`, `Day ${di + 1}`) : L.t('하루 코스', 'One day')}</h3><ol class="t-steps">${day.map(st => { const [ic, k, e] = SL[st.t] || SL.am; const cam = st.c != null && ci.spots[st.c]; return `<li><span class="t-slot">${ic}<small>${L.t(k, e)}</small></span><div><p>${esc(L2(st))}</p>${cam ? `<a href="${app(root, `#${key}/${st.c}`)}">${L.t('지금 모습 보기', 'See it now')} ▶</a>` : ''}</div></li>`; }).join('')}</ol></section>`).join('')}
${tg.daytrips ? `<p class="g-more">${L.t('당일치기', 'Day trips')}: ${tg.daytrips.map(L2).map(esc).join(' · ')}</p>` : ''}
<h2 class="ny-h2">${L.t(`${cin}에서 머물기 좋은 지역`, `Where to stay in ${cin}`)}</h2>
<p class="guide sm">${L.t('특정 호텔을 광고하지 않고 지역을 추천합니다. 버튼을 누르면 그 지역의 숙소 검색 결과가 열립니다.', 'We recommend areas, not specific hotels. Each button opens a search for places to stay in that area.')}</p>
<div class="t-areas">${tg.stay.map(a => `<div class="t-area"><b>${esc(L2(a.area))}</b><p>${esc(L2(a.for))}</p>${stayHref(a.q, L.ko) ? `<a class="btn" href="${esc(stayHref(a.q, L.ko))}" target="_blank" rel="${affRel}">${L.t('이 지역 숙소 보기', 'See places to stay')}<small>Booking.com</small></a>` : ''}</div>`).join('')}</div>` : ''}
<p class="g-more" style="margin-top:22px"><a href="${app(root, `#trip/new/${key}`)}">✈️ ${esc(L.t(`${cin} 여행을 '내 여행'에 넣고 날씨·준비물까지 챙기기 →`, `Add ${cin} to My trips for dates, weather and a packing list →`))}</a></p>
<p class="g-more"><a href="../">${esc(L.t(`${cn} 여행 안내 →`, `${cn} travel guide →`))}</a>${others.length ? ` · ${others.map(x => `<a href="../${x.id}/">${esc(L.city(c, x))}</a>`).join(' · ')}` : ''}</p>
<script>
(function () {
  var t = document.getElementById('lc-time'), f = new Intl.DateTimeFormat(${JSON.stringify(L.ko ? 'ko-KR' : 'en-GB')}, { timeZone: t.dataset.tz, weekday: 'short', hour: '2-digit', minute: '2-digit' });
  function clock() { t.textContent = f.format(new Date()); } clock(); setInterval(clock, 20000);
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.ny-play'); if (!b) return;
    document.getElementById('lc-frame').src = 'https://www.youtube-nocookie.com/embed/' + b.dataset.v + '?autoplay=1&mute=1&playsinline=1&rel=0';
    document.getElementById('lc-name').textContent = b.dataset.name; document.getElementById('lc-ch').textContent = b.dataset.ch;
    document.getElementById('lc').scrollIntoView({ behavior: 'smooth' });
  });
})();
</script>`;
    write(`${P}guide/${key}/index.html`, page(L, { path: `guide/${key}/`, root, noAds: true,
      title: L.t(`${cin} 라이브캠 — ${names.slice(0, 2).join(', ')} 실시간 | 날씨·현지 시각 | ${SITE}`, `${cin} live cams — ${names.slice(0, 2).join(', ')} | weather & local time | ${SITE}`),
      desc: L.t(`${cn} ${cin}의 공식 라이브 카메라 ${live.length}대(${names.slice(0, 4).join(', ')})를 현지 시각, 오늘 날씨와 함께 봅니다. 추천 코스와 머물기 좋은 지역도 정리했습니다.`,
        `Watch ${live.length === 1 ? 'an official live cam' : `${live.length} official live cams`} in ${cin}, ${cn} (${names.slice(0, 4).join(', ')}) with local time and today's weather, plus a suggested itinerary and where to stay.`).slice(0, 160),
      body }));
  }

  // ---- 새해 카운트다운: 나라별 자정이 오는 순서대로 라이브캠을 잇는다 (영상이 있는 페이지라 광고 없음) ----
  {
    const root = up + '../../';
    const now = new Date();
    const Y = now.getUTCMonth() === 0 && now.getUTCDate() <= 1 ? now.getUTCFullYear() : now.getUTCFullYear() + 1;
    const offMs = (tz, t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - t; };
    const midnight = tz => { const t0 = Date.UTC(Y, 0, 1); let t = t0 - offMs(tz, t0); return t0 - offMs(tz, t); };
    const HL = {
      'australia/sydney': [0, '하버 브리지와 오페라하우스 위 불꽃놀이. 보통 밤 9시 가족 불꽃과 자정 불꽃 두 번 열립니다.', 'Fireworks over the Harbour Bridge and Opera House, usually with a 9 pm family show and the midnight show.'],
      'japan/tokyo': [2, '자정부터 새해 첫 참배(하쓰모데)를 하려는 줄이 길게 늘어섭니다.', 'Crowds queue from midnight for hatsumode, the first temple visit of the year.'],
      'korea/seoul': [0, '근처 종로 보신각의 제야의 종 타종과 광화문광장 일대 카운트다운 행사.', 'The New Year bell at Bosingak in nearby Jongno, and countdown events around Gwanghwamun Square.'],
      'taiwan/taipei': [0, '타이베이 101 건물에서 쏘아 올리는 새해 불꽃.', 'Fireworks launched from Taipei 101 itself.'],
      'hong-kong/hong-kong-city': [0, '빅토리아 항구의 새해 불꽃(대부분의 해에 열리며, 공식 일정을 확인하세요).', 'Fireworks over Victoria Harbour (held most years; check the official programme).'],
      'france/paris': [0, '에펠탑과 샹젤리제 일대에서 새해를 맞습니다.', 'Paris greets midnight around the Eiffel Tower and the Champs-Élysées.'],
      'uk/london': [2, '런던 공식 불꽃은 런던 아이를 중심으로 열리고, 이 카메라는 템스강과 다리를 비춥니다.', 'London\'s official fireworks centre on the London Eye; this cam watches the Thames and its bridges.'],
      'netherlands/amsterdam': [0, '네덜란드는 새해 전야에 개인 불꽃이 전통이라 하늘이 곳곳에서 밝아집니다(암스테르담 중심부에는 불꽃 금지 구역이 있습니다).', 'Private fireworks are a New Year\'s Eve tradition across the Netherlands (central Amsterdam has firework-free zones).'],
      'iceland/reykjavik': [0, '아이슬란드 사람들은 자정에 엄청난 양의 개인 불꽃을 쏩니다. 이 카메라는 하늘을 봅니다.', 'Icelanders set off huge numbers of private fireworks at midnight; this cam looks at the sky.'],
      'brazil/rio': [0, '코파카바나의 헤베이옹: 흰 옷을 입은 수많은 사람과 바다 위 바지선에서 쏘는 불꽃.', 'Réveillon on Copacabana: huge crowds in white and fireworks from barges offshore.'],
      'usa/new-york': [0, '타임스스퀘어 볼 드롭. 자정에 맞춰 크리스털 볼이 내려옵니다.', 'The Times Square ball drop at midnight.'],
      'usa/las-vegas': [0, '스트립 카지노 옥상에서 쏘는 새해 불꽃.', 'Fireworks from the rooftops of casinos along the Strip.'],
    };
    const groups = new Map();
    for (const c of feeds.countries) for (const ci of c.cities) {
      const live = ci.spots.filter(s => s.video);
      if (!live.length) continue;
      const k = `${c.id}/${ci.id}`, h = HL[k], n = h && ci.spots[h[0]] ? h[0] : ci.spots.indexOf(live[0]);
      const t = midnight(ci.tz || c.tz);
      if (!groups.has(t)) groups.set(t, []);
      groups.get(t).push({ k, flag: c.flag, name: L.city(c, ci), country: L.country(c), v: ci.spots[n].video, spot: L.spot(ci.spots[n]), href: app(root, `#${k}/${n}`), note: h ? L.t(h[1], h[2]) : '' });
    }
    const list = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([t, cities]) => ({ t, cities: cities.sort((a, b) => (b.note ? 1 : 0) - (a.note ? 1 : 0)) }));
    const kst = t => new Intl.DateTimeFormat(L.ko ? 'ko-KR' : 'en-GB', { timeZone: L.ko ? 'Asia/Seoul' : 'UTC', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)) + (L.ko ? ' (한국 시각)' : ' UTC');
    const hl = list.flatMap(g => g.cities.filter(c => c.note).map(c => ({ ...c, t: g.t })));
    const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide'), '../'], [L.t(`${Y} 새해 카운트다운`, `New Year ${Y} countdown`)]])}
<h1>🎆 ${L.t(`${Y} 새해 카운트다운 라이브: 세계의 자정을 따라가기`, `New Year ${Y} countdown live: follow midnight around the world`)}</h1>
<p class="guide">${L.t(`새해는 하루 동안 지구를 한 바퀴 돌며 찾아옵니다. 시드니에서 시작해 도쿄와 서울, 홍콩, 유럽을 거쳐 리우와 뉴욕, 마지막으로 호놀룰루까지. 이 페이지는 다음 자정을 맞을 도시의 공식 라이브 카메라를 자동으로 보여 주고, 남은 시간을 셉니다. 아래 표에서 원하는 도시를 눌러 바로 볼 수도 있습니다.`, `The new year takes a whole day to travel around the planet: it starts in Sydney, moves through Tokyo, Seoul and Hong Kong, sweeps across Europe, then reaches Rio, New York and finally Honolulu. This page automatically shows the official live cam of the next city to reach midnight and counts down to it. You can also pick any city from the timeline below.`)}</p>
<section class="ny-live" id="ny">
  <div class="ny-head"><div><p class="ny-k" id="ny-k">${L.t('다음 자정', 'Next midnight')}</p><h2 id="ny-city">${esc(list[0].cities[0].flag + ' ' + list[0].cities[0].name)}</h2><p class="ny-spot" id="ny-spot">${esc(list[0].cities[0].spot)}</p></div><p class="ny-cd" id="ny-cd" aria-live="off">--:--:--</p></div>
  <div class="ny-player"><iframe id="ny-frame" title="${L.t('라이브 카메라', 'Live cam')}" src="https://www.youtube-nocookie.com/embed/${list[0].cities[0].v}?autoplay=1&amp;mute=1&amp;playsinline=1&amp;rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
  <p class="ny-note" id="ny-note">${esc(list[0].cities[0].note)}</p>
  <p class="ny-ctl"><button type="button" class="btn" id="ny-follow" hidden>${L.t('↻ 다시 자정 따라가기', '↻ Follow midnight again')}</button> <small>${L.t('영상은 각 채널의 YouTube 플레이어로 재생됩니다. 행사 중에는 방송사가 특별 방송으로 바꾸거나 영상이 멈출 수 있습니다.', 'Video plays in each channel\'s own YouTube player. During big events a broadcaster may switch to a special stream, or a stream may stop.')}</small></p>
</section>
<h2 class="ny-h2">${L.t('놓치면 아쉬운 새해 장면', 'New Year moments not to miss')}</h2>
<ul class="g-spots">${hl.map(c => `<li><a href="${c.href}">${c.flag} ${esc(c.name)} — ${esc(c.spot)}</a><span><time data-t="${c.t}">${kst(c.t)}</time></span><span style="flex-basis:100%">${esc(c.note)}</span></li>`).join('')}</ul>
<h2 class="ny-h2">${L.t('자정이 오는 순서', 'When midnight arrives')}</h2>
<p class="guide sm">${L.t('시각은 이 기기의 시간대로 바꿔 보여 줍니다. ▶를 누르면 위 플레이어에서 바로 재생됩니다.', 'Times are shown in your device\'s time zone. Press ▶ to play a cam in the player above.')}</p>
<ol class="ny-tl">${list.map(g => `<li data-t="${g.t}"><time data-t="${g.t}">${kst(g.t)}</time><div>${g.cities.map(c => `<span class="ny-c"><button type="button" class="ny-play" data-v="${c.v}" data-city="${esc(c.flag + ' ' + c.name)}" data-spot="${esc(c.spot)}" data-note="${esc(c.note)}" aria-label="${esc(L.t(`${c.name} 재생`, `Play ${c.name}`))}">▶</button><a href="${c.href}">${c.flag} ${esc(c.name)}</a></span>`).join('')}</div></li>`).join('')}</ol>
<article class="g-article">
<h2>${L.t('새해 라이브캠을 더 잘 보는 법', 'Tips for watching New Year on live cams')}</h2>
<ul>
<li>${L.t('한국에서 보면 시드니 자정은 31일 밤 10시, 도쿄와 서울은 자정, 홍콩·타이베이는 새벽 1시, 파리·로마 같은 중부 유럽은 1월 1일 아침 8시, 런던은 아침 9시, 뉴욕은 오후 2시 무렵입니다.', 'Seen from Korea, Sydney reaches midnight at 10 pm on the 31st, Tokyo and Seoul at midnight, Hong Kong and Taipei at 1 am, central Europe (Paris, Rome) at 8 am on 1 January, London at 9 am and New York around 2 pm.')}</li>
<li>${L.t('큰 불꽃놀이는 자정보다 조금 일찍 사람이 모이기 시작합니다. 10~15분 전부터 화면을 켜 두면 카운트다운 분위기를 함께 볼 수 있습니다.', 'Crowds build well before midnight. Open a cam 10–15 minutes early to catch the countdown atmosphere.')}</li>
<li>${L.t('행사가 있는 밤에는 접속이 몰려 화질이 떨어지거나 방송사가 특별 방송으로 바꾸기도 합니다. 영상이 멈추면 같은 도시의 다른 카메라나 다음 도시로 넘어가 보세요.', 'On big nights, streams can drop in quality or broadcasters may switch to a special programme. If a stream stops, try another cam in the same city or move on to the next city.')}</li>
<li>${L.t('불꽃이 안 보여도 실망하지 마세요. 많은 카메라가 불꽃 장소에서 떨어져 있지만, 모여드는 사람과 도시의 불빛만으로도 새해 분위기를 느낄 수 있습니다.', 'Many cams are some distance from the fireworks, but the crowds and the city lights still show the mood of the night.')}</li>
</ul>
</article>
<script>
(function () {
  var L = ${JSON.stringify({ next: L.t('다음 자정', 'Next midnight'), now: L.t('지금 새해!', 'Happy New Year!'), done: L.t(`${Y}년 새해가 지구를 한 바퀴 돌았습니다`, `${Y} has reached every time zone`), hny: L.t('새해 복 많이 받으세요!', 'Happy New Year!'), d: L.t('일', 'd') })};
  var G = ${JSON.stringify(list.map(g => ({ t: g.t, c: g.cities.map(c => [c.v, c.flag + ' ' + c.name, c.spot, c.note]) })))};
  var $ = function (id) { return document.getElementById(id); }, cur = '', manual = false;
  var f = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  document.querySelectorAll('time[data-t]').forEach(function (e) { e.textContent = f.format(new Date(+e.dataset.t)); });
  function show(v, city, spot, note) {
    if (v !== cur) { $('ny-frame').src = 'https://www.youtube-nocookie.com/embed/' + v + '?autoplay=1&mute=1&playsinline=1&rel=0'; cur = v; }
    $('ny-city').textContent = city; $('ny-spot').textContent = spot; $('ny-note').textContent = note || '';
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function tick() {
    var now = Date.now(), i = 0;
    while (i < G.length && G[i].t <= now) i++;
    var just = i > 0 && now - G[i - 1].t < 15 * 60000 ? G[i - 1] : null, nx = G[i];
    document.querySelectorAll('.ny-tl li').forEach(function (li) { var t = +li.dataset.t; li.className = t <= now ? (just && t === just.t ? 'now' : 'past') : (nx && t === nx.t ? 'next' : ''); });
    if (!nx && !just) { $('ny-k').textContent = L.done; $('ny-cd').textContent = L.hny; return; }
    if (just) { $('ny-k').textContent = L.now; $('ny-cd').textContent = '🎉'; }
    else { var s = Math.floor((nx.t - now) / 1000); $('ny-k').textContent = L.next; $('ny-cd').textContent = (s >= 86400 ? Math.floor(s / 86400) + L.d + ' ' : '') + pad(Math.floor(s / 3600) % 24) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); }
    if (!manual) { var c = (just || nx).c[0]; show(c[0], c[1], c[2], c[3]); }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.ny-play');
    if (b) { manual = true; $('ny-follow').hidden = false; show(b.dataset.v, b.dataset.city, b.dataset.spot, b.dataset.note); $('ny').scrollIntoView({ behavior: 'smooth' }); }
    if (e.target.id === 'ny-follow') { manual = false; e.target.hidden = true; tick(); }
  });
  tick(); setInterval(tick, 1000);
})();
</script>`;
    write(`${P}guide/new-year/index.html`, page(L, { path: 'guide/new-year/', root, noAds: true, image: shareImg(`new-year-${L.lang}.png`),
      title: L.t(`${Y} 새해 카운트다운 라이브캠 — 시드니·서울·뉴욕 자정을 실시간으로 | ${SITE}`, `New Year ${Y} countdown live cams — watch midnight in Sydney, Tokyo, London & New York | ${SITE}`),
      desc: L.t(`${Y} 새해를 세계의 공식 라이브 카메라로 맞으세요. 시드니 불꽃, 서울 보신각, 타이베이 101, 런던, 리우 코파카바나, 타임스스퀘어 볼 드롭까지 자정이 오는 순서대로 자동으로 보여 줍니다.`, `Watch New Year ${Y} arrive on official live cams: Sydney Harbour, Seoul, Taipei 101, London, Copacabana and the Times Square ball drop, shown automatically in the order midnight arrives.`),
      body }));
  }

  // 국내 스키·바다
  if (korea) {
    const root = up + '../../';
    const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide'), '../'], [L.t('국내 스키·바다', 'Korea Ski & Sea')]])}
<h1>🇰🇷 ${L.t('국내 스키장·해수욕장 실시간 카메라', 'South Korea ski resort &amp; beach live cams')}</h1>
<p class="guide">${L.t('출발 전에 슬로프의 눈 상태와 바다의 파도를 확인할 수 있도록, 리조트·지자체·연구기관이 공개한 카메라를 모았습니다. 일부 스키장은 리조트 홈페이지의 공식 웹캠으로 연결됩니다. 스키장 화면에는 예상 적설과 최저 기온을, 바다 화면에는 앞바다 파도 높이와 수온을 함께 보여 줍니다.',
  'Check the snow on the slopes and the waves at the beach before you set off. These are cameras published by resorts, local governments and research institutes; some ski resorts link to the webcam page on their own (Korean-language) website. Ski pages add expected snowfall and the overnight low; beach pages add offshore wave height and water temperature.')}</p>
${(() => { const a = readMd(`content/country/kr.${L.lang}.md`); return a ? `<article class="g-article">
${md(a.body, linker(root, '../'))}
</article>` : ''; })()}
${korea.sections.map(s0 => { const sec = L.section(s0); return `<section class="g-city" id="${sec.id}">
  <h2>${sec.icon || ''} ${esc(sec.name)}</h2>
  <p>${esc(sec.desc || '')}</p>
  <ul class="g-spots">${s0.places.map(p0 => { const p = L.place(p0); return `<li>${p.video ? `<a href="${app(root, `#kr/${sec.id}/${s0.places.filter(x => x.video).indexOf(p0)}`)}">${esc(p.name)}</a>` : `<a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.name)} ↗</a>`}
    <span>${esc(p.area || '')} · ${esc(p.channel || '')}${p.video ? '' : L.t(' (리조트 공식 웹캠으로 이동)', ' (opens the resort\'s official webcam)')}</span></li>`; }).join('')}</ul>
  <p class="g-more"><a href="${app(root, `#kr/${sec.id}`)}">${esc(L.t(`${sec.name} 화면에서 날씨와 함께 보기 →`, `See ${sec.name.toLowerCase()} with the weather →`))}</a></p>
</section>`; }).join('\n')}`;
    write(`${P}guide/kr/index.html`, page(L, { path: 'guide/kr/', root,
      title: L.t(`국내 스키장·해수욕장 실시간 카메라 — 적설·파도·수온 | ${SITE}`, `South Korea ski & beach live cams — snow, waves, water temperature | ${SITE}`),
      desc: L.t('알펜시아, 모나용평, 하이원 등 스키장 웹캠과 강릉·부산·울릉도 바다 라이브를 예상 적설, 파도 높이, 수온과 함께 봅니다.',
        'Ski resort webcams such as Alpensia, Mona Yongpyong and High1, and beach live cams in Gangneung, Busan and Ulleungdo, with snowfall, wave height and water temperature.'), body }));
  }

  // 긴 글
  for (const slug of articleSlugs) {
    const a = article(slug);
    if (!a) continue;
    const root = up + '../../../';
    const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide'), '../../'], [a.meta.title]])}
<article class="g-article g-post">
<h1>${esc(a.meta.title)}</h1>
${a.meta.date ? `<p class="g-meta">${esc(a.meta.date)} · ${SITE}</p>` : ''}
${md(a.body, linker(root, '../../'))}
</article>`;
    write(`${P}guide/articles/${slug}/index.html`, page(L, { path: `guide/articles/${slug}/`, root,
      title: `${a.meta.title} | ${SITE}`, desc: (a.meta.desc || '').slice(0, 155), body }));
  }

  // 보일까 지수 (빌드 때의 예보로 만든다. 배포가 매시간 돌아서 매시간 새로 만들어진다)
  if (views.length) {
    const tzOf = v => { const [c, ci] = v.cams[0].split('/'); const C = feeds.countries.find(x => x.id === c), CI = C.cities.find(x => x.id === ci); return CI.tz || C.tz; };
    const camOf = p => { const [c, ci, n] = p.split('/'); const C = feeds.countries.find(x => x.id === c), CI = C.cities.find(x => x.id === ci); return { C, CI, s: CI.spots[+n] }; };
    const hm = (ms, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
    const dayOf = (ms, tz) => new Intl.DateTimeFormat(L.ko ? 'ko-KR' : 'en-GB', { timeZone: tz, month: 'long', day: 'numeric', weekday: 'short' }).format(new Date(ms));
    const lev = x => (x == null ? 'na' : x < 0 ? 'dark' : x >= 65 ? 'hi' : x >= 35 ? 'mid' : 'lo');
    const txt = (l, v) => l === 'dark' ? (v.type === 'aurora' ? L.t('밝은 시간', 'Too bright') : L.t('밤', 'Dark'))
      : { hi: L.t('높음', 'Good'), mid: L.t('보통', 'Fair'), lo: L.t('낮음', 'Poor'), na: L.t('예보 없음', 'No forecast') }[l];
    const nm = v => (L.ko ? v.name.ko : v.name.en);
    const built = Date.now();
    const krSame = tz => hm(built, tz) === hm(built, 'Asia/Seoul'); // 한국과 같은 시각이면 한국 시각을 따로 적지 않는다
    // 빌드 시각부터 48시간
    const state = v => {
      const d = wx?.vis?.[v.id];
      if (!d) return null;
      const t0 = Date.parse(d.t0), i = Math.max(0, Math.floor((built - t0) / 36e5));
      const hours = d.s.slice(i).map((x, j) => ({ ms: t0 + (i + j) * 36e5, x, k: d.k ? d.k[i + j] : null }));
      return hours.length ? { hours, now: hours[0].x } : null;
    };
    // 현지 날짜별 가장 좋은 때
    const byDay = (v, st) => {
      const tz = tzOf(v), days = [];
      for (const h of st.hours) {
        const key = dayOf(h.ms, tz);
        let d = days.find(x => x.key === key);
        if (!d) days.push(d = { key, hours: [] });
        d.hours.push(h);
      }
      return days.map(d => {
        const best = Math.max(-1, ...d.hours.map(h => h.x ?? -1));
        if (best < 0) return { key: d.key, text: v.type === 'aurora' ? L.t('어두운 시간이 남아 있지 않습니다', 'No dark hours left in this period') : L.t('남은 낮 시간이 없습니다', 'No daylight hours left in this period'), lev: 'dark' };
        const thr = best >= 65 ? 65 : Math.max(best - 5, 0);
        const good = d.hours.filter(h => h.x != null && h.x >= thr);
        const from = good[0].ms, to = good[good.length - 1].ms + 36e5;
        const kst = L.ko && !krSame(tz) ? ` (한국 시각 ${hm(from, 'Asia/Seoul')}–${hm(to, 'Asia/Seoul')})` : '';
        return { key: d.key, lev: lev(best), text: `${L.t('가장 좋은 때', 'Best')}: ${L.t('현지', 'local')} ${hm(from, tz)}–${hm(to, tz)}${kst}` };
      });
    };
    const bar = (v, st) => `<div class="vbar" aria-hidden="true">${st.hours.map(h => `<i class="v-${lev(h.x)}${hm(h.ms, tzOf(v)).startsWith('00') ? ' day0' : ''}"></i>`).join('')}</div>`;
    const legend = v => `<p class="vlegend"><span><i class="v-hi"></i>${L.t('높음', 'Good')}</span><span><i class="v-mid"></i>${L.t('보통', 'Fair')}</span><span><i class="v-lo"></i>${L.t('낮음', 'Poor')}</span><span><i class="v-dark"></i>${txt('dark', v)}</span><span>${L.t('한 칸 = 1시간', 'One block = 1 hour')}</span></p>`;
    const credit = v => `<p class="credit">${L.t('구름 예보', 'Cloud forecast')}: <a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> (CC BY 4.0)${v.type === 'aurora' ? ` · ${L.t('지자기 Kp 예보', 'Kp forecast')}: <a href="https://www.swpc.noaa.gov/" target="_blank" rel="noopener">NOAA SWPC</a>` : ''}</p>`;
    const stamp = wx ? `${L.t('예보 기준', 'Forecast as of')} ${new Date(built).toISOString().slice(0, 16).replace('T', ' ')} UTC · ${L.t('매시간 새로 계산합니다', 'recalculated every hour')}` : L.t('지금은 예보를 불러오지 못했습니다. 잠시 뒤에 다시 확인해 주세요.', 'The forecast is not available right now. Please check back soon.');
    const method = `<section class="g-city"><h2>${L.t('어떻게 계산하나요', 'How it works')}</h2>
<article class="g-article"><p>${L.t('노르웨이 기상청(MET Norway)의 시간별 예보에서 낮은 구름, 중간 구름, 높은 구름, 안개의 양을 가져와 0~100점으로 바꿉니다. 65점 이상은 <b>높음</b>, 35~64점은 <b>보통</b>, 34점 이하는 <b>낮음</b>입니다.',
  'We take the amount of low, medium and high cloud and fog from the hourly forecast of the Norwegian Meteorological Institute (MET Norway) and turn it into a score from 0 to 100. 65 or more is <b>good</b>, 35 to 64 is <b>fair</b> and 34 or less is <b>poor</b>.')}</p>
<ul><li>${L.t('<b>산</b>(후지산, 포포카테페틀, 게이랑에르): 정상을 가리는 낮은·중간 구름과 안개를 가장 크게 봅니다. 해가 진 뒤에는 산이 보이지 않으므로 \'밤\'으로 표시합니다.', '<b>Mountains</b> (Mt. Fuji, Popocatépetl, Geiranger): low and medium cloud and fog, which hide the summit, count the most. After dark the mountain cannot be seen, so those hours are marked "dark".')}</li>
<li>${L.t('<b>도시 전망</b>(타이베이 101, 빅토리아 항구, 금문교 등): 낮은 구름, 안개, 비를 봅니다. 야경도 의미가 있어 밤에도 점수를 냅니다.', '<b>City views</b> (Taipei 101, Victoria Harbour, the Golden Gate and more): low cloud, fog and rain. Night views count too, so these are scored around the clock.')}</li>
<li>${L.t('<b>오로라</b>: 하늘이 충분히 어두울 때(태양이 지평선 아래 12° 이하)만, 전체 구름 양과 NOAA 우주기상예보센터의 지자기 Kp 예보를 곱해 계산합니다.', '<b>Northern lights</b>: only when the sky is dark enough (the sun more than 12° below the horizon), combining total cloud with the geomagnetic Kp forecast from NOAA\'s Space Weather Prediction Center.')}</li></ul>
<p>${L.t('예보는 예보일 뿐입니다. 산 위에 생기는 작은 구름이나 지역 안개는 예보에 잘 잡히지 않으니, 출발 직전에는 라이브 카메라로 직접 확인하세요.', 'A forecast is only a forecast. Small clouds that form on a mountain, or patches of local fog, are hard to predict, so check the live cam just before you set off.')}</p></article></section>`;

    for (const v of views) {
      const root = up + '../../../', st = state(v), tz = tzOf(v), n = nm(v);
      const cams = v.cams.map(camOf);
      const hours = st ? `<ol class="vhours">${st.hours.map(h => { const l = lev(h.x); return `<li><span>${hm(h.ms, tz)}${L.ko && !krSame(tz) ? ` <small>한국 ${hm(h.ms, 'Asia/Seoul')}</small>` : ''}</span><span class="vbadge v-${l}">${txt(l, v)}${h.x >= 0 ? ` ${h.x}` : ''}</span></li>`; }).join('')}</ol>` : '';
      const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide'), '../../'], [L.t('오늘 보일까?', 'Visible today?'), '../'], [n]])}
<h1>${esc(L.t(`${n}, 오늘 보일까? 시간대별 보일 가능성`, `Can you see ${n} today? Hourly visibility forecast`))}</h1>
<p class="guide">${esc(L.t(v.tip.ko, v.tip.en))}</p>
<p class="g-meta">${stamp}</p>
${st ? `<section class="g-city"><h2>${L.t('지금', 'Right now')}: <span class="vbadge v-${lev(st.now)}">${txt(lev(st.now), v)}</span></h2>
${bar(v, st)}${legend(v)}
<ul class="vsum">${byDay(v, st).map(d => `<li><b>${esc(d.key)}</b> — ${esc(d.text)} <span class="vbadge v-${d.lev}">${txt(d.lev, v)}</span></li>`).join('')}</ul></section>
<section class="g-city"><h2>${L.t(`시간대별 예보 (현지 시각${L.ko && !krSame(tz) ? ', 한국 시각 함께 표시' : ''})`, 'Hour by hour (local time)')}</h2>${hours}</section>` : ''}
<section class="g-city"><h2>${L.t('라이브로 직접 확인하기', 'Check it live')}</h2><ul class="g-spots">${cams.map(({ C, CI, s }, i) => `<li><a href="${app(root, '#' + v.cams[i])}">${esc(L.spot(s))}</a><span>${C.flag} ${esc(L.city(C, CI))} · ${esc(L.channel(s.channel || ''))}</span></li>`).join('')}</ul></section>
${method}
${credit(v)}
<p class="g-more"><a href="../">${L.t('다른 명소도 보기 →', 'See other landmarks →')}</a></p>`;
      write(`${P}guide/visibility/${v.id}/index.html`, page(L, { path: `guide/visibility/${v.id}/`, root, image: shareImg(`vis-${v.id}-${L.lang}.png`),
        title: L.t(`${n} 오늘 보일까? 시간대별 예보와 라이브 카메라 | ${SITE}`, `Can you see ${n} today? Hourly forecast & live cam | ${SITE}`),
        desc: L.t(`${n}이(가) 오늘 보일지 구름 예보로 매시간 계산합니다. 가장 잘 보이는 시간, 앞으로 48시간 예보, 라이브 카메라.`, `Will ${n} be visible today? Recalculated every hour from the cloud forecast: the best time to look, the next 48 hours, and the live cam.`).slice(0, 155), body }));
    }

    // 목록
    {
      const root = up + '../../';
      const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide'), '../'], [L.t('오늘 보일까?', 'Visible today?')]])}
<h1>${L.t('오늘 보일까? 명소별 보일 가능성', 'Will it be visible today? Landmark visibility forecast')}</h1>
<p class="guide">${L.t('후지산, 타이베이 101, 금문교, 아이슬란드 오로라처럼 \'보여야 의미 있는\' 명소가 지금과 앞으로 하루 동안 보일 가능성을 구름 예보로 계산했습니다. 가장 잘 보이는 시간을 확인하고 라이브 카메라로 직접 보세요.',
  'For landmarks that only matter if you can see them — Mt. Fuji, Taipei 101, the Golden Gate, the northern lights over Iceland — we work out from the cloud forecast how likely they are to be visible now and over the next day. Find the best time, then watch it live.')}</p>
<p class="g-meta">${stamp}</p>
<div class="vgrid">${views.map(v => { const st = state(v); const days = st ? byDay(v, st) : []; return `<div class="vcard"><div class="vc-h"><b><a href="${v.id}/">${esc(nm(v))}</a></b>${st ? `<span class="vbadge v-${lev(st.now)}">${L.t('지금', 'Now')} ${txt(lev(st.now), v)}</span>` : ''}</div>
${st ? bar(v, { hours: st.hours.slice(0, 24) }) : ''}
${days[0] ? `<p>${esc(days[0].key)} — ${esc(days[0].text)}</p>` : ''}
<p class="vc-links"><a href="${v.id}/">${L.t('48시간 예보', '48-hour forecast')} →</a><a href="${app(root, '#' + v.cams[0])}">${L.t('라이브 보기', 'Watch live')}</a></p></div>`; }).join('\n')}</div>
${method}
${credit({ type: 'aurora' })}`;
      write(`${P}guide/visibility/index.html`, page(L, { path: 'guide/visibility/', root, image: shareImg(`visibility-${L.lang}.png`),
        title: L.t(`오늘 보일까? 후지산·타이베이 101·오로라 보일 가능성 예보 | ${SITE}`, `Visible today? Mt. Fuji, Taipei 101 & northern lights visibility forecast | ${SITE}`),
        desc: L.t('후지산, 타이베이 101, 빅토리아 항구, 금문교, 아이슬란드 오로라 등 명소가 오늘 보일지 구름 예보로 매시간 계산합니다.', 'Hourly visibility forecasts for Mt. Fuji, Taipei 101, Victoria Harbour, the Golden Gate, the northern lights over Iceland and more, from the cloud forecast.'), body }));
    }
  }

  // 안내 첫 화면
  {
    const root = up + '../';
    const regions = [...new Set(feeds.countries.map(c => c.region))];
    const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide')]])}
<h1>${L.t('여행지 안내', 'Travel guide')}</h1>
<p class="guide">${L.t('가기 전에 지금 그곳의 날씨와 붐비는 정도를 눈으로 확인해 보세요. 나라마다 시차와 여행하기 좋은 철, 카메라로 보기 좋은 시간을 정리했습니다.',
  'See the weather and the crowds with your own eyes before you go. For each country we note the time difference, the best season to visit and the best time to watch the cams.')}</p>
<section class="g-city"><h2>🎆 ${L.t('새해 카운트다운 라이브', 'New Year countdown live')}</h2><p>${L.t('시드니에서 호놀룰루까지, 자정을 맞는 도시의 라이브 카메라를 순서대로 따라갑니다.', 'From Sydney to Honolulu, follow midnight around the world on live cams.')} <a href="new-year/">${L.t('카운트다운 보기 →', 'Open the countdown →')}</a></p></section>
${views.length ? `<section class="g-city"><h2>${L.t('오늘 보일까?', 'Visible today?')}</h2><p>${L.t('후지산, 타이베이 101, 금문교, 오로라처럼 보여야 의미 있는 명소가 오늘 보일지 구름 예보로 매시간 계산합니다.', 'Hourly forecasts of whether landmarks such as Mt. Fuji, Taipei 101, the Golden Gate and the northern lights will be visible today.')} <a href="visibility/">${L.t('명소별 예보 보기 →', 'See the forecasts →')}</a></p></section>` : ''}
${articleSlugs.length ? `<section class="g-city"><h2>${L.t('읽을거리', 'Articles')}</h2><ul class="g-list">${articleSlugs.map(slug => { const a = article(slug); return a ? `<li><a href="articles/${slug}/"><b>${esc(a.meta.title)}</b></a><p>${esc(a.meta.desc || '')}</p></li>` : ''; }).join('')}</ul></section>` : ''}
${regions.map(r => `<section class="g-city"><h2>${esc(L.region(r))}</h2><ul class="g-list">${feeds.countries.filter(c => c.region === r).map(c =>
  `<li><a href="${c.id}/"><b>${c.flag} ${esc(L.country(c))}</b></a><span>${esc(c.cities.map(ci => L.city(c, ci)).join(' · '))}</span><p>${esc(L.gCountry(c.id))}</p></li>`).join('')}</ul></section>`).join('\n')}
${korea ? `<section class="g-city"><h2>🇰🇷 ${L.t('국내 스키장·해수욕장', 'South Korea: ski resorts &amp; beaches')}</h2><p>${L.t('스키장 슬로프와 동해·남해 바다를 예상 적설, 파도, 수온과 함께 봅니다.', 'Ski slopes and the east and south coasts, with expected snowfall, waves and water temperature.')} <a href="kr/">${L.t('국내 안내 보기 →', 'Open the Korea guide →')}</a></p></section>` : ''}`;
    write(`${P}guide/index.html`, page(L, { path: 'guide/', root,
      title: L.t(`여행지 안내 — 나라별 라이브 카메라와 시차·여행 시기 | ${SITE}`, `Travel guide — live cams by country, time differences and when to go | ${SITE}`),
      desc: L.t(`일본, 미국, 유럽 등 ${feeds.countries.length}개 나라와 지역 관광지의 공식 라이브 카메라를 시차, 여행하기 좋은 철과 함께 정리했습니다.`,
        `Official live cams from landmarks in ${feeds.countries.length} countries — Japan, the US, Europe and more — with time differences and the best time to visit.`), body }));
  }
}

build(makeLang('en'));
build(makeLang('ko'));

// 사이트맵·robots
const urls = ['', 'about.html', 'privacy.html', ...pages];
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${BASE}${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${BASE}sitemap.xml\n`);

// 도메인·애드센스 파일
if (domain) writeFileSync(join(OUT, 'CNAME'), domain + '\n');
if (client) writeFileSync(join(OUT, 'ads.txt'), `google.com, ${client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);

// 첫 화면·소개 화면의 주소와 확인 태그
// 개인 도메인이면 사이트가 루트(/)에 놓이므로 404.html의 /world-livecam/ 경로도 / 로 바꾼다
for (const f of ['index.html', 'about.html', 'privacy.html', '404.html']) {
  const p = join(OUT, f);
  if (!existsSync(p)) continue;
  let h = readFileSync(p, 'utf8').split(DEFAULT).join(BASE);
  if (domain) h = h.split('"/world-livecam/').join('"/');
  if (adMeta && !h.includes('google-adsense-account') && !h.includes('naver-site-verification')) h = h.replace('</head>', `${adMeta}\n</head>`);
  writeFileSync(p, h);
}
console.log(`안내 페이지 ${pages.length}개(영어·한국어), 사이트맵 ${urls.length}개 주소, 주소 ${BASE}${domain ? ' (CNAME)' : ''}${client ? ', ads.txt' : ''}`);
