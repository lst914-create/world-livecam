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
  <nav class="topnav" aria-label="${L.t('바로가기', 'Shortcuts')}"><a href="${app}">${L.t('라이브 지도', 'Live map')}</a><a href="${root}${L.prefix}guide/">${L.t('여행지 안내', 'Travel guide')}</a><a href="${app}#kr">${L.t('국내 스키·바다', 'Korea Ski &amp; Sea')}</a></nav>
  <div class="lang" role="group" aria-label="Language"><a class="lb" lang="en" href="${root}${path}">EN</a><a class="lb" lang="ko" href="${root}ko/${path}">한국어</a></div>
</div></header>
<main class="wrap gpage">
${body}
</main>
${adBlock(L)}
<footer class="foot"><div class="wrap">
  <p>${L.t(`${SITE}는 세계 관광지의 지금 모습을 방송사·관광청·지자체 등 공식 채널의 라이브 카메라로 보여 주는 서비스입니다. 안내문은 ${SITE}가 직접 썼습니다.`,
    `${SITE} shows famous places around the world as they are right now, through live cams from official channels such as broadcasters, tourism boards and local governments. Guide texts are written by ${SITE}.`)}</p>
  <p class="small"><a href="${root}about.html${L.ko ? '?lang=ko' : '?lang=en'}" style="text-decoration:underline">${L.t('서비스 소개 · 저작권 및 개인정보 안내 · 문의', 'About · Copyright &amp; privacy · Contact')}</a></p>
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

  // 안내 첫 화면
  {
    const root = up + '../';
    const regions = [...new Set(feeds.countries.map(c => c.region))];
    const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide')]])}
<h1>${L.t('여행지 안내', 'Travel guide')}</h1>
<p class="guide">${L.t('가기 전에 지금 그곳의 날씨와 붐비는 정도를 눈으로 확인해 보세요. 나라마다 시차와 여행하기 좋은 철, 카메라로 보기 좋은 시간을 정리했습니다.',
  'See the weather and the crowds with your own eyes before you go. For each country we note the time difference, the best season to visit and the best time to watch the cams.')}</p>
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
const urls = ['', 'about.html', ...pages];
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
for (const f of ['index.html', 'about.html', '404.html']) {
  const p = join(OUT, f);
  if (!existsSync(p)) continue;
  let h = readFileSync(p, 'utf8').split(DEFAULT).join(BASE);
  if (domain) h = h.split('"/world-livecam/').join('"/');
  if (adMeta && !h.includes('google-adsense-account') && !h.includes('naver-site-verification')) h = h.replace('</head>', `${adMeta}\n</head>`);
  writeFileSync(p, h);
}
console.log(`안내 페이지 ${pages.length}개(영어·한국어), 사이트맵 ${urls.length}개 주소, 주소 ${BASE}${domain ? ' (CNAME)' : ''}${client ? ', ads.txt' : ''}`);
