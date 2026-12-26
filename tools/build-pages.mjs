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
function page(L, { path, title, desc, body, root }) {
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
<meta property="og:image" content="${BASE}og.png">
<meta property="og:locale" content="${L.locale}">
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
${adBlock(L)}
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
  <h2>${esc(cin)}</h2>
  <p>${esc(L.gCity(c.id + '/' + ci.id))}</p>
  <ul class="g-spots">${ci.spots.map((s, i) => `<li><a href="${app(root, `#${c.id}/${ci.id}/${i}`)}">${esc(L.spot(s))}</a>
  <span>${esc(L.channel(s.channel || ''))}${s.kind ? ` · ${esc(L.kind(s.kind))}` : ''}</span></li>`).join('')}</ul>
  <p class="g-more"><a href="${app(root, `#${c.id}/${ci.id}`)}">${esc(L.t(`${cin} 라이브 카메라와 오늘 날씨 보기 →`, `Watch ${cin} live with today's weather →`))}</a></p>
</section>`; }).join('\n')}
<p class="credit">${L.t('영상은 각 채널이 YouTube에 공개한 라이브를 공식 플레이어로 재생합니다. 채널 이름은 영상 제공처입니다.', 'Video is each channel\'s public YouTube live stream, played in the official player. The channel name shows who provides it.')}</p>`;
    const cityNames = c.cities.map(ci => L.city(c, ci)).join(', ');
    const short = cityNames.length > 40 ? cityNames.slice(0, 40) + '…' : cityNames;
    write(`${P}guide/${c.id}/index.html`, page(L, { path: `guide/${c.id}/`, root,
      title: L.t(`${cn} 라이브 카메라 — ${short} 지금 모습 | ${SITE}`, `${cn} live cams — ${short} right now | ${SITE}`),
      desc: L.t(`${L.gCountry(c.id)} ${cityNames}의 공식 라이브 카메라 ${n}대.`, `${L.gCountry(c.id)} ${plural(n, 'official live cam')} in ${cityNames}.`).slice(0, 155), body }));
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
      write(`${P}guide/visibility/${v.id}/index.html`, page(L, { path: `guide/visibility/${v.id}/`, root,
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
      write(`${P}guide/visibility/index.html`, page(L, { path: 'guide/visibility/', root,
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
