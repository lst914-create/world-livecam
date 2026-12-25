// 검색엔진과 애드센스 심사용 정적 페이지를 만든다. 사이트 본체는 #주소로 움직이는 한 페이지 앱이라
// 검색엔진이 나라·도시 화면을 읽기 어렵다. 그래서 같은 내용을 보통 HTML로 한 번 더 만든다.
//
// 만드는 것 (out 폴더 안)
// - guide/index.html, guide/{나라}/index.html, guide/kr/index.html: 안내문 + 카메라 목록 + 라이브 화면 링크
// - sitemap.xml, robots.txt(사이트맵 줄 추가)
// - monetize.json의 site.domain이 있으면 CNAME, ads.adsenseClient가 있으면 ads.txt
// - index.html·about.html의 주소(canonical·og)를 실제 주소로 바꾸고, 애드센스 확인 태그를 넣는다
//
// 실행: node tools/build-pages.mjs [out]   (기본 out은 _site. 로컬에서 볼 때는 . 을 주면 된다)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] || '_site';
const read = f => JSON.parse(readFileSync(f, 'utf8'));
const feeds = read('feeds.json'), guides = read('guides.json'), mon = read('monetize.json');
const korea = existsSync('korea.json') ? read('korea.json') : null;
const DEFAULT = 'https://lst914-create.github.io/world-livecam/';
const domain = (mon.site?.domain || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
const BASE = domain ? `https://${domain}/` : DEFAULT;
const client = (mon.ads?.adsenseClient || '').trim();
const listSlot = (mon.ads?.slots?.list || '').trim();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = new Date().toISOString().slice(0, 10);

const adMeta = client ? `<meta name="google-adsense-account" content="${esc(client)}">` : '';
const adBlock = root => client && listSlot ? `<aside class="wrap ad" aria-label="광고"><small>광고</small>
<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(client)}" data-ad-slot="${esc(listSlot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
<script async crossorigin="anonymous" src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}"></script>
<script>(window.adsbygoogle=window.adsbygoogle||[]).push({});</script></aside>` : '';

function page({ path, title, desc, body, root }) {
  const url = BASE + path;
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="거기어때">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${BASE}og.png">
<meta property="og:locale" content="ko_KR">
${adMeta}
<meta name="theme-color" content="#0c0d10">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="${root}style.css">
</head>
<body>
<header class="top"><div class="wrap bar">
  <a class="logo" href="${root}">거기<b>어때</b></a>
  <nav class="topnav" aria-label="바로가기"><a href="${root}">라이브 지도</a><a href="${root}guide/">여행지 안내</a><a href="${root}#kr">국내 스키·바다</a></nav>
</div></header>
<main class="wrap gpage">
${body}
</main>
${adBlock(root)}
<footer class="foot"><div class="wrap">
  <p>거기어때는 세계 관광지의 지금 모습을 방송사·관광청·지자체 등 공식 채널의 라이브 카메라로 보여 주는 서비스입니다. 안내문은 거기어때가 직접 썼습니다.</p>
  <p class="small"><a href="${root}about.html" style="text-decoration:underline">서비스 소개 · 저작권 및 개인정보 안내 · 문의</a></p>
</div></footer>
</body>
</html>
`;
}

const crumb = items => `<nav class="crumb" aria-label="위치">${items.map(([t, h]) => h ? `<a href="${h}">${esc(t)}</a>` : `<span>${esc(t)}</span>`).join('<i>/</i>')}</nav>`;
const spotList = (c, ci, root) => `<ul class="g-spots">${ci.spots.map((s, i) => `<li><a href="${root}#${c.id}/${ci.id}/${i}">${esc(s.name)}</a>
  <span>${esc(s.channel || '')}${s.kind ? ` · ${esc(s.kind)}` : ''}</span></li>`).join('')}</ul>`;

const pages = [];
const write = (path, html) => { const f = join(OUT, path); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, html); pages.push(path.replace(/index\.html$/, '')); };

// 나라별
for (const c of feeds.countries) {
  const root = '../../';
  const n = c.cities.reduce((a, ci) => a + ci.spots.length, 0);
  const body = `${crumb([['홈', root], ['여행지 안내', '../'], [c.name]])}
<h1>${c.flag} ${esc(c.name)} 라이브 카메라와 여행 안내</h1>
<p class="guide">${esc(guides.countries[c.id] || '')}</p>
<p class="g-meta">${esc(c.region)} · 도시 ${c.cities.length}곳 · 공식 라이브 카메라 ${n}대 · <a href="${root}#${c.id}">라이브 지도에서 보기 →</a></p>
${c.cities.map(ci => `<section class="g-city" id="${ci.id}">
  <h2>${esc(ci.name)}</h2>
  <p>${esc(guides.cities[c.id + '/' + ci.id] || '')}</p>
  ${spotList(c, ci, root)}
  <p class="g-more"><a href="${root}#${c.id}/${ci.id}">${esc(ci.name)} 라이브 카메라와 오늘 날씨 보기 →</a></p>
</section>`).join('\n')}
<p class="credit">영상은 각 채널이 YouTube에 공개한 라이브를 공식 플레이어로 재생합니다. 채널 이름은 영상 제공처입니다.</p>`;
  const cityNames = c.cities.map(ci => ci.name).join(', ');
  write(`guide/${c.id}/index.html`, page({ path: `guide/${c.id}/`, root,
    title: `${c.name} 라이브 카메라 — ${cityNames.length > 40 ? cityNames.slice(0, 40) + '…' : cityNames} 지금 모습 | 거기어때`,
    desc: `${guides.countries[c.id] || ''} ${cityNames}의 공식 라이브 카메라 ${n}대.`.slice(0, 155), body }));
}

// 국내 스키·바다
if (korea) {
  const root = '../../';
  const body = `${crumb([['홈', root], ['여행지 안내', '../'], ['국내 스키·바다']])}
<h1>🇰🇷 국내 스키장·해수욕장 실시간 카메라</h1>
<p class="guide">출발 전에 슬로프의 눈 상태와 바다의 파도를 확인할 수 있도록, 리조트·지자체·연구기관이 공개한 카메라를 모았습니다. 일부 스키장은 리조트 홈페이지의 공식 웹캠으로 연결됩니다. 스키장 화면에는 예상 적설과 최저 기온을, 바다 화면에는 앞바다 파도 높이와 수온을 함께 보여 줍니다.</p>
${korea.sections.map(sec => `<section class="g-city" id="${sec.id}">
  <h2>${sec.icon || ''} ${esc(sec.name)}</h2>
  <p>${esc(sec.desc || '')}</p>
  <ul class="g-spots">${sec.places.map(p => `<li>${p.video ? `<a href="${root}#kr/${sec.id}/${sec.places.filter(x => x.video).indexOf(p)}">${esc(p.name)}</a>` : `<a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.name)} ↗</a>`}
    <span>${esc(p.area || '')} · ${esc(p.channel || '')}${p.video ? '' : ' (리조트 공식 웹캠으로 이동)'}</span></li>`).join('')}</ul>
  <p class="g-more"><a href="${root}#kr/${sec.id}">${esc(sec.name)} 화면에서 날씨와 함께 보기 →</a></p>
</section>`).join('\n')}`;
  write('guide/kr/index.html', page({ path: 'guide/kr/', root, title: '국내 스키장·해수욕장 실시간 카메라 — 적설·파도·수온 | 거기어때',
    desc: '알펜시아, 모나용평, 하이원 등 스키장 웹캠과 강릉·부산·울릉도 바다 라이브를 예상 적설, 파도 높이, 수온과 함께 봅니다.', body }));
}

// 안내 첫 화면
{
  const root = '../';
  const regions = [...new Set(feeds.countries.map(c => c.region))];
  const body = `${crumb([['홈', root], ['여행지 안내']])}
<h1>여행지 안내</h1>
<p class="guide">가기 전에 지금 그곳의 날씨와 붐비는 정도를 눈으로 확인해 보세요. 나라마다 시차와 여행하기 좋은 철, 카메라로 보기 좋은 시간을 정리했습니다.</p>
${korea ? `<section class="g-city"><h2>🇰🇷 국내 스키장·해수욕장</h2><p>스키장 슬로프와 동해·남해 바다를 예상 적설, 파도, 수온과 함께 봅니다. <a href="kr/">국내 안내 보기 →</a></p></section>` : ''}
${regions.map(r => `<section class="g-city"><h2>${esc(r)}</h2><ul class="g-list">${feeds.countries.filter(c => c.region === r).map(c =>
  `<li><a href="${c.id}/"><b>${c.flag} ${esc(c.name)}</b></a><span>${esc(c.cities.map(ci => ci.name).join(' · '))}</span><p>${esc(guides.countries[c.id] || '')}</p></li>`).join('')}</ul></section>`).join('\n')}`;
  write('guide/index.html', page({ path: 'guide/', root, title: '여행지 안내 — 나라별 라이브 카메라와 시차·여행 시기 | 거기어때',
    desc: '일본, 미국, 유럽 등 30개 나라와 지역 관광지의 공식 라이브 카메라를 시차, 여행하기 좋은 철과 함께 정리했습니다.', body }));
}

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
for (const f of ['index.html', 'about.html']) {
  const p = join(OUT, f);
  if (!existsSync(p)) continue;
  let h = readFileSync(p, 'utf8').split(DEFAULT).join(BASE);
  if (adMeta && !h.includes('google-adsense-account')) h = h.replace('</head>', `${adMeta}\n</head>`);
  writeFileSync(p, h);
}
console.log(`안내 페이지 ${pages.length}개, 사이트맵 ${urls.length}개 주소, 주소 ${BASE}${domain ? ' (CNAME)' : ''}${client ? ', ads.txt' : ''}`);
