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
const EVENTS = existsSync('events.json') ? read('events.json').events : [];
// 언어: 영어(기본)·한국어는 원본 데이터, 일본어·스페인어는 i18n/{ja,es}.json 번역 (없는 항목은 영어로)
const LANGS = ['en', 'ko', 'ja', 'es'];
const LNAME = { en: 'EN', ko: '한국어', ja: '日本語', es: 'Español' };
const XL = Object.fromEntries(['ja', 'es'].filter(l => existsSync(`i18n/${l}.json`)).map(l => [l, read(`i18n/${l}.json`)]));
// 시간대 오프셋(ms): 그 시각에 그 도시 시계가 UTC보다 얼마나 앞서는지
const tzOffMs = (tz, t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(t / 60000) * 60000; };
// MET Norway 날씨 기호 → 아이콘·말 (app.js와 같은 규칙)
// [코드, 아이콘, 한, 영, 일, 스]
const SYM = [['thunder', '⛈️', '뇌우', 'Thunderstorm', '雷雨', 'Tormenta'], ['heavysnow', '❄️', '많은 눈', 'Heavy snow', '大雪', 'Nevada fuerte'], ['lightsnow', '🌨️', '약한 눈', 'Light snow', '小雪', 'Nieve débil'], ['snow', '🌨️', '눈', 'Snow', '雪', 'Nieve'],
  ['sleet', '🌨️', '진눈깨비', 'Sleet', 'みぞれ', 'Aguanieve'], ['heavyrain', '🌧️', '강한 비', 'Heavy rain', '強い雨', 'Lluvia fuerte'], ['lightrain', '🌦️', '약한 비', 'Light rain', '弱い雨', 'Lluvia débil'], ['rain', '🌧️', '비', 'Rain', '雨', 'Lluvia'],
  ['fog', '🌫️', '안개', 'Fog', '霧', 'Niebla'], ['cloudy', '☁️', '흐림', 'Cloudy', 'くもり', 'Nublado'], ['partlycloudy', '⛅', '구름 조금', 'Partly cloudy', '晴れ時々くもり', 'Parcialmente nublado'], ['fair', '🌤️', '대체로 맑음', 'Fair', 'おおむね晴れ', 'Mayormente despejado'], ['clearsky', '☀️', '맑음', 'Clear', '晴れ', 'Despejado']];
const wsym = (code, lang) => {
  if (!code) return ['🌡️', ''];
  const [base, part] = code.split('_'), night = part === 'night' || part === 'polartwilight';
  const w = SYM.find(x => base.startsWith(x[0]) || base.includes(x[0])) || ['', '🌡️', '', '', '', ''];
  const shower = base.includes('showers') && !base.includes('snow') && !base.includes('thunder');
  const text = lang === 'ko' ? w[2] + (shower ? ' 소나기' : '') : lang === 'ja' ? (shower ? 'にわか雨' : w[4]) : lang === 'es' ? (shower ? 'Chubascos' : w[5])
    : shower ? w[3].replace(/rain|Rain/, 'showers').replace(/^showers/, 'Showers') : w[3];
  return [night && (base === 'clearsky' || base === 'fair') ? '🌙' : shower ? '🌦️' : w[1], text];
};
const stayHref = (q, lang) => { const p = mon.partners?.stay; if (!p) return ''; const ko = lang === true || lang === 'ko'; const tpl = (lang === 'ja' && p.url_ja) || (lang === 'es' && p.url_es) || (!ko && p.url_en) || p.url; const u = new URL(tpl.replace('{q}', encodeURIComponent(q))); for (const [k, v] of Object.entries(p.params || {})) if (v) u.searchParams.set(k, v); return u.href; };
const tourHref = (q, lang) => { const ko = lang === true || lang === 'ko'; const p = ko ? mon.partners?.tour : mon.partners?.tour_en; if (!p) return ''; const u = new URL(p.url.replace('{q}', encodeURIComponent(q))); for (const [k, v] of Object.entries(p.params || {})) if (v) u.searchParams.set(k, v); return { href: u.href, site: p.site || '' }; };
const shareImg = (f, fallback = 'og.png') => (existsSync(join(OUT, 'share', f)) ? `share/${f}` : fallback);
const affOn = !!(mon.site?.travelpayoutsDrive) || Object.values(mon.partners || {}).some(p => Object.values(p.params || {}).some(Boolean));
const affRel = affOn ? 'sponsored nofollow noopener' : 'nofollow noopener';
const SITE = 'ViewMundo';
const DEFAULT = 'https://lst914-create.github.io/world-livecam/';
const domain = (mon.site?.domain || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
const BASE = domain ? `https://${domain}/` : DEFAULT;
const client = (mon.ads?.adsenseClient || '').trim();
const listSlot = (mon.ads?.slots?.list || '').trim();
const tpDrive = (mon.site?.travelpayoutsDrive || '').trim();
const tpTag = tpDrive ? `<script nowprocket data-noptimize="1" data-cfasync="false" data-wpfc-render="false" seraph-accel-crit="1" data-no-defer="1" data-cmp-ab="2">(function(){var script=document.createElement("script");script.async=1;script.setAttribute("data-cmp-ab","2");script.src=${JSON.stringify(tpDrive)};document.head.appendChild(script);})();</script>` : '';
const cfToken = (mon.analytics?.cloudflareToken || '').trim();
const gcCode = (mon.analytics?.goatcounter || '').trim();
const analyticsTag = [
  tpTag,
  cfToken ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${esc(JSON.stringify({ token: cfToken }))}'></script>` : '',
  gcCode ? `<script data-goatcounter="https://${esc(gcCode)}.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>` : ''
].filter(Boolean).join('\n');
const discText = L => L.t(mon.disclosure || '', mon.disclosure_en || '', '一部のリンクはアフィリエイトリンクです。リンク経由で予約すると、追加料金なしでViewMundoが手数料を受け取ることがあります。', 'Algunos enlaces son de afiliado. Si reservas a través de ellos, ViewMundo puede recibir una comisión sin coste extra para ti.');
const klookHref = (q, lang) => { const p = mon.partners?.klook; if (!p) return ''; const ko = lang === true || lang === 'ko'; const tpl = (lang === 'ja' && p.url_ja) || (lang === 'es' && p.url_es) || (!ko && p.url_en) || p.url; const u = new URL(tpl.replace('{q}', encodeURIComponent(q))); for (const [k, v] of Object.entries(p.params || {})) if (v) u.searchParams.set(k, v); return u.href; };
const gearHref = () => (mon.partners?.gear?.url || '').trim();
const esimHref = () => (mon.partners?.esim?.url || '').trim();
const affCtaBox = (L, title, q) => {
  const s = stayHref(q, L.lang), k = klookHref(q, L.lang), t = tourHref(q, L.lang), g = gearHref(), e = esimHref();
  if (!s && !k && !t && !g && !e) return '';
  return `<section class="g-cta" aria-label="${L.t('여행 준비', 'Plan your trip', '旅行の準備', 'Planea tu viaje')}"><h2>${esc(L.t(`${title} 여행 준비`, `Plan a trip to ${title}`, `${title}への旅行を計画`, `Planea un viaje a ${title}`))}</h2>
<p class="g-cta-sub">${L.t('라이브로 날씨·혼잡도를 확인했다면, 주변 숙소와 인기 투어·입장권을 바로 찾아보세요.', 'Seen the weather and crowds live? Compare stays and top tours or tickets nearby.', 'ライブで天気や混み具合を確かめたら、周辺の宿や人気のツアー・チケットをチェックしましょう。', '¿Ya viste el tiempo y la gente en vivo? Compara alojamientos y tours o entradas cerca.')}</p>
<div class="trip-btns">${s ? `<a class="btn" href="${esc(s)}" target="_blank" rel="${affRel}">${L.t('숙소 찾기', 'Find a hotel', 'ホテルを探す', 'Buscar hotel')}<small>Booking.com</small></a>` : ''}${k ? `<a class="btn" href="${esc(k)}" target="_blank" rel="${affRel}">${L.t('티켓·투어', 'Tickets & tours', 'チケット・ツアー', 'Entradas y tours')}<small>Klook</small></a>` : ''}${t && t.href ? `<a class="btn" href="${esc(t.href)}" target="_blank" rel="${affRel}">${L.t('투어·입장권', 'Tours & tickets', 'ツアー・チケット', 'Tours y entradas')}<small>${esc(t.site)}</small></a>` : ''}${g ? `<a class="btn" href="${esc(g)}" target="_blank" rel="${affRel}">${L.t('여행용품', 'Travel gear', '旅行用品', 'Artículos de viaje')}<small>AliExpress</small></a>` : ''}${e ? `<a class="btn" href="${esc(e)}" target="_blank" rel="${affRel}">${L.t('해외 eSIM', 'Travel eSIM', '旅行eSIM', 'eSIM de viaje')}<small>Yesim</small></a>` : ''}</div>
<p class="credit">${affOn ? esc(discText(L)) : L.t('예약 사이트로 이동합니다.', 'Opens a booking site.', '予約サイトが開きます。', 'Abre una web de reservas.')}</p></section>`;
};
const shareBar = (L, rawUrl, text) => {
  const u = rawUrl + (rawUrl.includes('?') ? '&' : '?') + 'utm_source=share&utm_medium=social';
  const eu = encodeURIComponent(u), et = encodeURIComponent(text);
  return `<div class="share-bar" role="group" aria-label="${L.t('공유', 'Share', '共有', 'Compartir')}"><span>${L.t('공유', 'Share', '共有', 'Compartir')}</span>
<a href="https://twitter.com/intent/tweet?text=${et}&amp;url=${eu}" target="_blank" rel="noopener">X</a>
<a href="https://www.threads.net/intent/post?text=${encodeURIComponent(text + ' ' + u)}" target="_blank" rel="noopener">Threads</a>
<a href="https://www.facebook.com/sharer/sharer.php?u=${eu}" target="_blank" rel="noopener">Facebook</a>
<button type="button" data-copy-url="${esc(u)}">${L.t('링크 복사', 'Copy link', 'リンクをコピー', 'Copiar enlace')}</button></div>`;
};
const copyScript = `<script>document.addEventListener('click',function(e){var b=e.target.closest('[data-copy-url]');if(!b)return;navigator.clipboard&&navigator.clipboard.writeText(b.dataset.copyUrl).then(function(){var t=b.textContent;b.textContent='✓';setTimeout(function(){b.textContent=t},1500)})});</script>`;
const faqJsonLd = items => JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const crumbJsonLd = (L, items, url) => JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(item ? { item: item.startsWith('http') ? item : url } : {}) })) });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = new Date().toISOString().slice(0, 10);
const plural = (n, w, ws = w + 's') => `${n} ${n === 1 ? w : ws}`;

// 언어별 이름·문구
function makeLang(lang) {
  const ko = lang === 'ko', X = XL[lang] || null;
  // t(한, 영, 일, 스): 일·스 문구가 없으면 영어
  const t = (k, e, j, s) => (ko ? k : lang === 'ja' ? j ?? e : lang === 'es' ? s ?? e : e);
  // 이름: 한국어는 원본, 그 밖은 그 언어 사전 → 영어 사전 → 원본
  const nm = (sec, key, raw) => (ko ? raw : X?.[sec]?.[key] || EN[sec]?.[key] || raw);
  return {
    lang, ko, t, X,
    prefix: lang === 'en' ? '' : lang + '/',
    locale: { en: 'en_US', ko: 'ko_KR', ja: 'ja_JP', es: 'es_ES' }[lang],
    intl: { en: 'en-GB', ko: 'ko-KR', ja: 'ja-JP', es: 'es-ES' }[lang],
    country: c => nm('countries', c.id, c.name),
    city: (c, ci) => nm('cities', `${c.id}/${ci.id}`, ci.name),
    spot: s => nm('spots', s.video, s.name),
    kind: k => nm('kinds', k, k),
    channel: ch => nm('channels', ch, ch),
    region: r => nm('regions', r, r),
    gCountry: id => (ko ? guidesKo.countries[id] : X?.guides?.countries?.[id] || EN.guides.countries[id]) || '',
    gCity: key => (ko ? guidesKo.cities[key] : X?.guides?.cities?.[key] || EN.guides.cities[key]) || '',
    // {ko, en, ja, es} 글: 그 언어가 없으면 영어
    tx: o => (o ? o[lang] || o.en || '' : ''),
    section: sec => (ko ? sec : { ...sec, ...(EN.korea.sections[sec.id] || {}) }),
    place: p => (ko ? p : { ...p, ...(EN.korea.places[p.id] || {}), kind: EN.kinds[p.kind] || p.kind, channel: EN.channels?.[p.channel] || p.channel })
  };
}

const naver = (mon.site?.naverVerification || '').trim();
// 확인 태그: 애드센스, 네이버 서치어드바이저
const adMeta = [client ? `<meta name="google-adsense-account" content="${esc(client)}">` : '',
  naver ? `<meta name="naver-site-verification" content="${esc(naver)}">` : ''].filter(Boolean).join('\n');
const adBlock = L => client && listSlot ? `<aside class="wrap ad" aria-label="${L.t('광고', 'Advertisement', '広告', 'Publicidad')}"><small>${L.t('광고', 'Ad', '広告', 'Anuncio')}</small>
<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(client)}" data-ad-slot="${esc(listSlot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
<script async crossorigin="anonymous" src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}"></script>
<script>(window.adsbygoogle=window.adsbygoogle||[]).push({});</script></aside>` : '';

// path: 언어 접두어 없는 경로 (예: guide/japan/). 한·영 두 페이지의 주소를 hreflang으로 묶는다.
function page(L, { path, title, desc, body, root, noAds = false, noIndex = false, image = 'og.png', langs = LANGS, ld = [] }) {
  const url = BASE + L.prefix + path;
  const app = `${root}?lang=${L.lang}`;
  const pre = l => (l === 'en' ? '' : l + '/');
  const robotsMeta = noIndex ? '<meta name="robots" content="noindex,follow">\n' : '';
  const ldTags = ld.filter(Boolean).map(j => `<script type="application/ld+json">${typeof j === 'string' ? j : JSON.stringify(j)}</script>`).join('\n');
  return `<!DOCTYPE html>
<html lang="${L.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${robotsMeta}<link rel="canonical" href="${url}">
${langs.map(l => `<link rel="alternate" hreflang="${l}" href="${BASE}${pre(l)}${path}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${BASE}${path}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${SITE}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${BASE}${image}">
<meta property="og:locale" content="${L.locale}">
<meta name="twitter:card" content="summary_large_image">
${ldTags}
${adMeta}
${analyticsTag}
<meta name="theme-color" content="#0c0d10">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="${root}style.css">
</head>
<body class="show-${L.lang}">
<header class="top"><div class="wrap bar">
  <a class="logo" href="${app}">View<b>Mundo</b></a>
  <nav class="topnav" aria-label="${L.t('바로가기', 'Shortcuts', 'メニュー', 'Accesos')}"><a href="${app}">${L.t('라이브 지도', 'Live map', 'ライブマップ', 'Mapa en vivo')}</a><a href="${root}${L.prefix}guide/">${L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje')}</a><a href="${app}#kr">${L.t('국내 스키·바다', 'Korea Ski &amp; Sea', '韓国スキー・海', 'Corea: esquí y playas')}</a><a href="${app}#trip">${L.t('내 여행', 'My trips', 'マイ旅行', 'Mis viajes')}</a></nav>
  <div class="lang" role="group" aria-label="Language">${langs.map(l => `<a class="lb" lang="${l}" href="${root}${pre(l)}${path}">${LNAME[l]}</a>`).join('')}</div>
</div></header>
<main class="wrap gpage">
${body}
</main>
${noAds ? '' : adBlock(L)}
<footer class="foot"><div class="wrap">
  <p>${L.t(`${SITE}는 세계 관광지의 지금 모습을 방송사·관광청·지자체 등 공식 채널의 라이브 카메라로 보여 주는 서비스입니다. 안내문은 ${SITE}가 직접 썼습니다.`,
    `${SITE} shows famous places around the world as they are right now, through live cams from official channels such as broadcasters, tourism boards and local governments. Guide texts are written by ${SITE}.`, `${SITE}は、放送局・観光局・自治体などの公式チャンネルのライブカメラで、世界の観光地の「いま」をお見せするサービスです。ガイドの文章は${SITE}が書いています。`, `${SITE} muestra lugares famosos de todo el mundo tal como están ahora, a través de cámaras en vivo de canales oficiales como televisiones, oficinas de turismo y ayuntamientos. Los textos de la guía los escribe ${SITE}.`)}</p>
  <p class="small"><a href="${root}about.html?lang=${L.lang}" style="text-decoration:underline">${L.t('서비스 소개', 'About', 'サービス紹介', 'Acerca de')}</a> · <a href="${root}privacy.html?lang=${L.lang}" style="text-decoration:underline">${L.t('개인정보처리방침', 'Privacy policy', 'プライバシーポリシー', 'Política de privacidad')}</a> · <a href="${root}about.html${L.ko ? '?lang=ko#contact-ko' : '?lang=en#contact'}" style="text-decoration:underline">${L.t('문의', 'Contact', 'お問い合わせ', 'Contacto')}</a></p>
</div></footer>
<script src="${root}vm.js" defer></script>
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
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, url) => { const h = link(url.replace(/&amp;/g, '&')); return h ? `<a href="${h}">${txt}</a>` : txt; });
  const out = []; let list = null, listTag = 'ul', para = [], table = null;
  const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  const flush = () => {
    if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; }
    if (list) { out.push(`<${listTag}>${list.map(li => `<li>${inline(li.t)}${li.sub.length ? `<ul>${li.sub.map(x => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</${listTag}>`); list = null; }
    if (table) { // | 머리 | ... | 다음 줄 |---|---| 다음부터 본문
      const [head, ...rest] = table.filter(r => !/^\|[\s:|-]+\|$/.test(r));
      out.push(`<div class="g-table"><table><thead><tr>${cells(head).map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rest.map(r => `<tr>${cells(r).map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      table = null;
    }
  };
  for (const line of src.split('\n')) {
    const t = line.trim();
    if (!t) { flush(); continue; }
    let h;
    if ((h = t.match(/^(#{2,3})\s+(.*)$/))) { flush(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    if (t.startsWith('|')) { if (!table) flush(); (table ||= []).push(t); continue; }
    if (table) flush();
    const ol = t.match(/^\d+\.\s+(.*)$/);
    if (t.startsWith('- ') || ol) {
      if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; }
      const tag = ol ? 'ol' : 'ul';
      if (!ol && /^\s{2,}- /.test(line) && list?.length) { list[list.length - 1].sub.push(t.slice(2)); continue; } // 들여 쓴 줄은 한 단계 아래 목록
      if (list && listTag !== tag) flush();
      listTag = tag; (list ||= []).push({ t: ol ? ol[1] : t.slice(2), sub: [] });
      continue;
    }
    if (list) flush();
    para.push(t);
  }
  flush();
  return out.join('\n');
}
// 예약 발행: 머리의 date:가 오늘(한국 시간) 이후인 글은 아직 만들지 않는다. 매시간 배포가 날짜가 되면 자동으로 공개한다.
// 목록은 최신 글이 위로 온다.
const todayKST = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const articleDate = slug => (readMd(`content/articles/${slug}.en.md`)?.meta.date || '0000-00-00');
const articleSlugs = existsSync('content/articles')
  ? [...new Set(readdirSync('content/articles').filter(f => f.endsWith('.md')).map(f => f.replace(/\.(en|ko)\.md$/, '')))]
    .filter(slug => articleDate(slug) <= todayKST)
    .sort((a, b) => articleDate(b).localeCompare(articleDate(a)) || a.localeCompare(b))
  : [];
const articleSet = new Set(articleSlugs);

const crumb = (L, items) => `<nav class="crumb" aria-label="${L.t('위치', 'Breadcrumb', '現在地', 'Ruta de navegación')}">${items.map(([t, h]) => h ? `<a href="${h}">${esc(t)}</a>` : `<span>${esc(t)}</span>`).join('<i>/</i>')}</nav>`;
const pages = [];
const write = (path, html) => {
  const f = join(OUT, path);
  mkdirSync(join(f, '..'), { recursive: true });
  writeFileSync(f, html);
  if (!html.includes('content="noindex')) pages.push(path.replace(/index\.html$/, ''));
};

function build(L) {
  const P = L.prefix, up = P ? '../' : ''; // ko/·ja/·es/ 아래는 한 단계 더 깊다
  const full = L.lang === 'en' || L.ko; // 한·영만 있는 글(긴 안내, 국내 스키·바다, 읽을거리)
  const app = (root, hash = '') => `${root}?lang=${L.lang}${hash}`;
  // depth: 글이 놓인 곳에서 guide/ 까지 올라가는 경로
  const linker = (root, toGuide) => url =>
    url.startsWith('app:') ? app(root, url.slice(4))
    : url.startsWith('guide:') ? (url.slice(6) ? `${toGuide}${url.slice(6)}/` : toGuide)
    // 아직 공개 전(예약)인 글로 가는 링크는 링크 없이 글자만 남긴다.
    : url.startsWith('article:') ? (articleSet.has(url.slice(8)) ? `${toGuide}articles/${url.slice(8)}/` : null)
    : esc(url);
  const article = (slug) => readMd(`content/articles/${slug}.${L.lang}.md`);

  // 나라별
  for (const c of feeds.countries) {
    const root = up + '../../';
    const n = c.cities.reduce((a, ci) => a + ci.spots.filter(s => !s.off).length, 0);
    const cn = L.country(c);
    const body = `${crumb(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), app(root)], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje'), '../'], [cn]])}
<h1>${c.flag} ${esc(L.t(`${cn} 라이브 카메라와 여행 안내`, `${cn} live cams & travel guide`, `${cn}のライブカメラと旅行ガイド`, `${cn}: cámaras en vivo y guía de viaje`))}</h1>
<p class="guide">${esc(L.gCountry(c.id))}</p>
${(() => { const a = readMd(`content/country/${c.id}.${L.lang}.md`); return a ? `<article class="g-article">
${md(a.body, linker(root, '../'))}
</article>` : ''; })()}
<p class="g-meta">${esc(L.region(c.region))} · ${L.t(`도시 ${c.cities.length}곳 · 공식 라이브 카메라 ${n}대`, `${plural(c.cities.length, 'city', 'cities')} · ${plural(n, 'official live cam')}`, `${c.cities.length}都市 · 公式ライブカメラ${n}台`, `${c.cities.length} ${c.cities.length === 1 ? 'ciudad' : 'ciudades'} · ${n} ${n === 1 ? 'cámara oficial en vivo' : 'cámaras oficiales en vivo'}`)} · <a href="${app(root, '#' + c.id)}">${L.t('라이브 지도에서 보기 →', 'Open on the live map →', 'ライブマップで見る →', 'Ver en el mapa en vivo →')}</a></p>
${c.cities.map(ci => { const cin = L.city(c, ci); return `<section class="g-city" id="${ci.id}">
  <h2><a href="${ci.id}/">${esc(cin)}</a></h2>
  <p>${esc(L.gCity(c.id + '/' + ci.id))}</p>
  <ul class="g-spots">${ci.spots.map((s, i) => s.off ? '' : `<li><a href="${app(root, `#${c.id}/${ci.id}/${i}`)}">${esc(L.spot(s))}</a>
  <span>${esc(L.channel(s.channel || ''))}${s.kind ? ` · ${esc(L.kind(s.kind))}` : ''}</span></li>`).join('')}</ul>
  <p class="g-more"><a href="${ci.id}/">${esc(L.t(`${cin} 라이브캠, 날씨, 추천 코스와 숙소 지역 →`, `${cin} live cams, weather, itinerary and where to stay →`, `${cin}のライブカメラ・天気・おすすめコース・宿泊エリア →`, `${cin}: cámaras en vivo, tiempo, itinerario y dónde alojarse →`))}</a></p>
</section>`; }).join('\n')}
<p class="credit">${L.t('영상은 각 채널이 YouTube에 공개한 라이브를 공식 플레이어로 재생합니다. 채널 이름은 영상 제공처입니다.', 'Video is each channel\'s public YouTube live stream, played in the official player. The channel name shows who provides it.', '映像は各チャンネルがYouTubeで公開しているライブ配信を、公式プレーヤーで再生しています。チャンネル名は映像の提供元です。', 'El vídeo es la transmisión pública en YouTube de cada canal, reproducida en el reproductor oficial. El nombre del canal indica quién la ofrece.')}</p>`;
    const cityNames = c.cities.map(ci => L.city(c, ci)).join(', ');
    const short = cityNames.length > 40 ? cityNames.slice(0, 40) + '…' : cityNames;
    write(`${P}guide/${c.id}/index.html`, page(L, { path: `guide/${c.id}/`, root, noAds: !existsSync(`content/country/${c.id}.${L.lang}.md`), noIndex: !full,
      title: L.t(`${cn} 라이브 카메라 — ${short} 지금 모습 | ${SITE}`, `${cn} live cams — ${short} right now | ${SITE}`, `${cn}のライブカメラ — ${short}のいま | ${SITE}`, `Cámaras en vivo de ${cn}: ${short} ahora mismo | ${SITE}`),
      desc: L.t(`${L.gCountry(c.id)} ${cityNames}의 공식 라이브 카메라 ${n}대.`, `${L.gCountry(c.id)} ${plural(n, 'official live cam')} in ${cityNames}.`, `${L.gCountry(c.id)} ${cityNames}の公式ライブカメラ${n}台。`, `${L.gCountry(c.id)} ${n} ${n === 1 ? 'cámara oficial en vivo' : 'cámaras oficiales en vivo'} en ${cityNames}.`).slice(0, 155), body }));
  }


  // ---- 도시별 라이브캠 페이지: guide/{나라}/{도시}/ (검색용. 영상이 있는 페이지라 광고 없음) ----
  for (const c of feeds.countries) for (const ci of c.cities) {
    const root = up + '../../../', key = `${c.id}/${ci.id}`, cn = L.country(c), cin = L.city(c, ci), tz = ci.tz || c.tz;
    const live = ci.spots.map((s, i) => ({ s, i })).filter(x => x.s.video && !x.s.off);
    if (!live.length) continue;
    const names = live.map(x => L.spot(x.s));
    const top = names.slice(0, 2).join(L.lang === 'ja' ? '、' : ', ') + (names.length > 2 ? L.t(' 등', ' & more', 'ほか', ' y más') : '');
    const off = tzOffMs(tz, Date.now()) / 3600000, offTxt = h => (h >= 0 ? '+' : '−') + (Math.abs(h) % 1 ? Math.abs(h).toFixed(1) : Math.abs(h));
    const kOff = off - 9;
    const kAbs = Math.abs(kOff) % 1 ? Math.abs(kOff).toFixed(1) : Math.abs(kOff);
    const gap = L.ko ? (kOff === 0 ? '한국과 같은 시간' : `한국보다 ${kAbs}시간 ${kOff < 0 ? '늦음' : '빠름'}`)
      : L.lang === 'ja' ? (kOff === 0 ? '日本と同じ時間' : `日本より${kAbs}時間${kOff < 0 ? '遅い' : '早い'}`) : `UTC${offTxt(off)}`;
    const w = wx && Number.isFinite(ci.lat) ? wx.w[`${ci.lat.toFixed(2)},${ci.lon.toFixed(2)}`] : null;
    // 추천 코스·숙소: 일·스는 i18n/{ja,es}.json trip 번역을 원본 순서에 맞춰 덧씌운다. 번역이 없으면 그 부분을 뺀다
    const tg = (() => { const o = tripG && tripG.cities[key]; if (!o || full) return o; const x = L.X?.trip?.[key]; if (!x) return null;
      return { stay: o.stay.map((a, i) => ({ ...a, area: { en: x.stay[i][0] }, for: { en: x.stay[i][1] } })), days: o.days.map((d, di) => d.map((st, si) => ({ ...st, en: x.days[di][si] }))), daytrips: o.daytrips && x.daytrips ? x.daytrips.map(e => ({ en: e })) : null }; })();
    const vs = views.filter(v => v.cams.some(p => p.startsWith(key + '/')));
    const L2 = o => (o ? (L.ko ? o.ko : o.en) || '' : ''); // tg는 위에서 언어에 맞춰 en 자리에 넣어 둔다
    const SL = { am: ['🌤️', '오전', 'Morning', '午前', 'Mañana'], pm: ['☀️', '오후', 'Afternoon', '午後', 'Tarde'], sunset: ['🌇', '해 질 녘', 'Sunset', '夕暮れ', 'Atardecer'], night: ['🌃', '밤', 'Evening', '夜', 'Noche'] };
    const deg = n => `${Math.round(n)}°`;
    const others = c.cities.filter(x => x !== ci && x.spots.some(s => s.video && !s.off));
    const first = live[0];
    const body = `${crumb(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), app(root)], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje'), '../../'], [cn, '../'], [cin]])}
<h1>${c.flag} ${esc(L.t(`${cin} 라이브캠: ${top}`, `${cin} live cams: ${top}`, `${cin}のライブカメラ：${top}`, `Cámaras en vivo de ${cin}: ${top}`))}</h1>
<p class="guide">${esc(L.gCity(key))} ${esc(L.t(`${cin}에는 공식 라이브 카메라가 ${live.length}대 있습니다. 아래 목록에서 카메라를 누르면 바로 재생됩니다.`, `There ${live.length === 1 ? 'is 1 official live cam' : `are ${live.length} official live cams`} in ${cin}. Press any cam below to play it here.`, `${cin}には公式ライブカメラが${live.length}台あります。下の一覧からカメラを押すと、ここですぐに再生されます。`, `${live.length === 1 ? `Hay 1 cámara oficial en vivo` : `Hay ${live.length} cámaras oficiales en vivo`} en ${cin}. Pulsa cualquiera de la lista para verla aquí.`))}</p>
<dl class="t-facts">
  <div><dt>${L.t('현지 시각', 'Local time', '現地時刻', 'Hora local')}</dt><dd><b id="lc-time" data-tz="${esc(tz)}">—</b></dd></div>
  <div><dt>${L.t('시차', 'Time zone', '時差', 'Zona horaria')}</dt><dd>${gap}</dd></div>
  ${w && w.sr ? `<div><dt>${L.t('일출 · 일몰', 'Sunrise · sunset', '日の出 · 日の入り', 'Amanecer · atardecer')}</dt><dd>${w.sr} · ${w.ss}</dd></div>` : ''}
  ${w && w.c ? `<div><dt>${L.t('지금 날씨', 'Weather now', '現在の天気', 'Tiempo ahora')}</dt><dd>${wsym(w.c.s, L.lang)[0]} ${deg(w.c.t)} ${esc(wsym(w.c.s, L.lang)[1])}</dd></div>` : ''}
</dl>
<section class="ny-live" id="lc">
  <div class="ny-head"><div><p class="ny-k">LIVE</p><h2 id="lc-name">${esc(L.spot(first.s))}</h2><p class="ny-spot" id="lc-ch">${esc(L.channel(first.s.channel || ''))}</p></div></div>
  <div class="ny-player"><iframe id="lc-frame" title="${esc(L.spot(first.s))}" src="https://www.youtube-nocookie.com/embed/${first.s.video}?autoplay=1&amp;mute=1&amp;playsinline=1&amp;rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
  <p class="ny-ctl"><small>${L.t('영상은 각 채널이 YouTube에 공개한 라이브를 공식 플레이어로 재생합니다. 라이브는 보통 수 초에서 1분 정도 늦게 보입니다.', 'Each channel\'s public YouTube live stream, played in the official player. Live video usually runs a few seconds to a minute behind.', '各チャンネルがYouTubeで公開しているライブ配信を公式プレーヤーで再生しています。ライブ映像は通常、数秒から1分ほど遅れて届きます。', 'Transmisión pública en YouTube de cada canal, en el reproductor oficial. El vídeo en vivo suele ir de unos segundos a un minuto de retraso.')}</small></p>
</section>
<h2 class="ny-h2">${L.t(`${cin}의 라이브 카메라`, `Live cams in ${cin}`, `${cin}のライブカメラ`, `Cámaras en vivo en ${cin}`)}</h2>
<ul class="g-spots">${live.map(({ s, i }) => `<li id="cam-${i}"><button type="button" class="ny-play" data-v="${s.video}" data-name="${esc(L.spot(s))}" data-ch="${esc(L.channel(s.channel || ''))}" aria-label="${esc(L.t(`${L.spot(s)} 재생`, `Play ${L.spot(s)}`, `${L.spot(s)}を再生`, `Reproducir ${L.spot(s)}`))}">▶</button><a href="${app(root, `#${key}/${i}`)}">${esc(L.spot(s))}</a>
  <span>${esc(L.channel(s.channel || ''))}${s.kind ? ` · ${esc(L.kind(s.kind))}` : ''}</span></li>`).join('')}</ul>
${w && w.d ? `<h2 class="ny-h2">${L.t(`${cin} 날씨`, `${cin} weather`, `${cin}の天気`, `El tiempo en ${cin}`)}</h2>
<ul class="wx-days lc-days">${w.d.map(x => { const [ic, tx] = wsym(x.s, L.lang); return `<li><span>${new Intl.DateTimeFormat(L.intl, { weekday: 'short', month: 'numeric', day: 'numeric', timeZone: 'UTC' }).format(new Date(x.date + 'T00:00:00Z'))}</span><em title="${esc(tx)}">${ic}</em><b>${deg(x.max)}</b><small>${deg(x.min)}</small>${x.r >= 1 ? `<small>☔ ${Math.round(x.r)}mm</small>` : ''}</li>`; }).join('')}</ul>
<p class="credit">${L.t('날씨', 'Weather', '天気', 'Tiempo')}: <a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> (CC BY 4.0) · ${L.t('한 시간마다 갱신', 'updated hourly', '1時間ごとに更新', 'se actualiza cada hora')}</p>` : ''}
${vs.length ? `<h2 class="ny-h2">${L.t('오늘 보일까?', 'Visible today?', '今日は見える？', '¿Se verá hoy?')}</h2><ul class="g-spots">${vs.map(v => `<li><a href="../../visibility/${v.id}/">${esc(L.tx(v.name))}</a><span>${L.t('시간대별 보일 가능성 예보 →', 'Hourly visibility forecast →', '時間ごとの見えやすさ予報 →', 'Previsión de visibilidad por horas →')}</span></li>`).join('')}</ul>` : ''}
${tg ? `<h2 class="ny-h2">${L.t(`${cin} 추천 코스`, `Suggested ${cin} itinerary`, `${cin}のおすすめコース`, `Itinerario sugerido por ${cin}`)}</h2>
${tg.days.map((day, di) => `<section class="t-day"><h3>${tg.days.length > 1 ? L.t(`${di + 1}일째`, `Day ${di + 1}`, `${di + 1}日目`, `Día ${di + 1}`) : L.t('하루 코스', 'One day', '1日コース', 'Un día')}</h3><ol class="t-steps">${day.map(st => { const [ic, k, e, j, es] = SL[st.t] || SL.am; const cam = st.c != null && ci.spots[st.c] && !ci.spots[st.c].off && ci.spots[st.c]; return `<li><span class="t-slot">${ic}<small>${L.t(k, e, j, es)}</small></span><div><p>${esc(L2(st))}</p>${cam ? `<a href="${app(root, `#${key}/${st.c}`)}">${L.t('지금 모습 보기', 'See it now', 'いまの様子を見る', 'Verlo ahora')} ▶</a>` : ''}</div></li>`; }).join('')}</ol></section>`).join('')}
${tg.daytrips ? `<p class="g-more">${L.t('당일치기', 'Day trips', '日帰り', 'Excursiones de un día')}: ${tg.daytrips.map(L2).map(esc).join(' · ')}</p>` : ''}
<h2 class="ny-h2">${L.t(`${cin}에서 머물기 좋은 지역`, `Where to stay in ${cin}`, `${cin}の泊まりやすいエリア`, `Dónde alojarse en ${cin}`)}</h2>
<p class="guide sm">${L.t('특정 호텔을 광고하지 않고 지역을 추천합니다. 버튼을 누르면 그 지역의 숙소 검색 결과가 열립니다.', 'We recommend areas, not specific hotels. Each button opens a search for places to stay in that area.', '特定のホテルではなく、エリアをおすすめしています。ボタンを押すと、そのエリアの宿泊施設の検索結果が開きます。', 'Recomendamos zonas, no hoteles concretos. Cada botón abre una búsqueda de alojamiento en esa zona.')}</p>
<div class="t-areas">${tg.stay.map(a => `<div class="t-area"><b>${esc(L2(a.area))}</b><p>${esc(L2(a.for))}</p>${stayHref(a.q, L.ko) ? `<a class="btn" href="${esc(stayHref(a.q, L.ko))}" target="_blank" rel="${affRel}">${L.t('이 지역 숙소 보기', 'See places to stay', 'このエリアの宿を見る', 'Ver alojamientos')}<small>Booking.com</small></a>` : ''}</div>`).join('')}</div>` : ''}
<p class="g-more" style="margin-top:22px"><a href="${app(root, `#trip/new/${key}`)}">✈️ ${esc(L.t(`${cin} 여행을 '내 여행'에 넣고 날씨·준비물까지 챙기기 →`, `Add ${cin} to My trips for dates, weather and a packing list →`, `${cin}の旅行を「マイ旅行」に追加して、天気や持ち物まで確認 →`, `Añade ${cin} a Mis viajes para ver fechas, tiempo y lista de equipaje →`))}</a></p>
${affCtaBox(L, cin, L.lang === 'ko' ? ci.name : (EN.cities[key] || ci.name))}
${shareBar(L, `${BASE}${P}guide/${key}/`, L.t(`${cin} 지금 실시간 라이브캠 + 날씨 보기`, `Watch ${cin} live right now with weather & local time`, `${cin}のいまをライブカメラと天気でチェック`, `Mira ${cin} en vivo ahora mismo con el tiempo`))}
<section class="g-faq"><h2 class="ny-h2">${L.t('자주 묻는 질문', 'Frequently asked questions', 'よくある質問', 'Preguntas frecuentes')}</h2>
<details><summary>${esc(L.t(`${cin} 라이브캠은 실시간인가요?`, `Are these ${cin} cams really live?`, `${cin}のカメラはリアルタイムですか？`, `¿Son en tiempo real las cámaras de ${cin}?`))}</summary><p>${esc(L.t(`네. 각 방송사·관광청·지자체 등 공식 채널이 YouTube에 공개한 라이브 스트림을 공식 플레이어로 재생하며, 보통 수 초에서 1분 정도 지연됩니다.`, `Yes. Each stream is an official public YouTube live broadcast played in the official player, usually running a few seconds to a minute behind.`, `はい。放送局や観光局などの公式チャンネルがYouTubeで公開しているライブ配信を公式プレーヤーで再生しており、通常数秒〜1分程度の遅れがあります。`, `Sí. Cada transmisión es un directo oficial público en YouTube en el reproductor oficial, normalmente con unos segundos o un minuto de retraso.`))}</p></details>
<details><summary>${esc(L.t(`${cin}의 날씨와 시차는 어떻게 되나요?`, `What is the time zone and weather forecast for ${cin}?`, `${cin}の時差と天気予報は？`, `¿Cuál es la zona horaria y el tiempo en ${cin}?`))}</summary><p>${esc(L.t(`${cin}은(는) ${gap} 기준이며, 위 4일 예보는 MET Norway 데이터를 한 시간마다 갱신해 표시합니다.`, `${cin} uses ${gap}. The 4-day forecast above is refreshed every hour from MET Norway data.`, `${cin}は${gap}基準です。上の4日間予報はMET Norwayのデータをもとに1時間ごとに更新しています。`, `${cin} usa ${gap}. La previsión de 4 días se actualiza cada hora con datos de MET Norway.`))}</p></details></section>
<p class="g-more"><a href="../">${esc(L.t(`${cn} 여행 안내 →`, `${cn} travel guide →`, `${cn}の旅行ガイド →`, `Guía de viaje de ${cn} →`))}</a>${others.length ? ` · ${others.map(x => `<a href="../${x.id}/">${esc(L.city(c, x))}</a>`).join(' · ')}` : ''}</p>
${copyScript}
<script>
(function () {
  var t = document.getElementById('lc-time'), f = new Intl.DateTimeFormat(${JSON.stringify(L.intl)}, { timeZone: t.dataset.tz, weekday: 'short', hour: '2-digit', minute: '2-digit' });
  function clock() { t.textContent = f.format(new Date()); } clock(); setInterval(clock, 20000);
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.ny-play'); if (!b) return;
    document.getElementById('lc-frame').src = 'https://www.youtube-nocookie.com/embed/' + b.dataset.v + '?autoplay=1&mute=1&playsinline=1&rel=0';
    document.getElementById('lc-name').textContent = b.dataset.name; document.getElementById('lc-ch').textContent = b.dataset.ch;
    document.getElementById('lc').scrollIntoView({ behavior: 'smooth' });
  });
})();
</script>`;
    const cityFaq = faqJsonLd([
      [L.t(`${cin} 라이브캠은 실시간인가요?`, `Are these ${cin} cams really live?`, `${cin}のカメラはリアルタイムですか？`, `¿Son en tiempo real las cámaras de ${cin}?`), L.t(`각 방송사·관광청·지자체 등 공식 채널의 YouTube 라이브를 공식 플레이어로 재생하며 보통 수 초~1분 지연됩니다.`, `Official public YouTube live broadcasts played in the official player, usually a few seconds to a minute behind.`, `公式チャンネルのYouTubeライブを公式プレーヤーで再生しており、数秒〜1分程度の遅れがあります。`, `Directos oficiales públicos en YouTube con unos segundos a un minuto de retraso.`)],
      [L.t(`${cin}의 날씨와 시차는 어떻게 되나요?`, `What is the time zone and weather forecast for ${cin}?`, `${cin}の時差と天気予報は？`, `¿Cuál es la zona horaria y el tiempo en ${cin}?`), L.t(`${cin}은(는) ${gap} 기준이며, 4일 예보는 MET Norway 데이터를 매시간 갱신합니다.`, `${cin} uses ${gap}, with a 4-day MET Norway forecast refreshed hourly.`, `${cin}は${gap}基準で、4日間予報を1時間ごとに更新します。`, `${cin} usa ${gap}, con previsión de 4 días de MET Norway actualizada cada hora.`)]
    ]);
    write(`${P}guide/${key}/index.html`, page(L, { path: `guide/${key}/`, root, noAds: true, noIndex: !full,
      ld: [crumbJsonLd(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), BASE + P], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje'), `${BASE}${P}guide/`], [cn, `${BASE}${P}guide/${c.id}/`], [cin]], `${BASE}${P}guide/${key}/`), cityFaq],
      title: L.t(`${cin} 라이브캠 — ${names.slice(0, 2).join(', ')} 실시간 | 날씨·현지 시각 | ${SITE}`, `${cin} live cams — ${names.slice(0, 2).join(', ')} | weather & local time | ${SITE}`, `${cin}ライブカメラ — ${names.slice(0, 2).join('、')} リアルタイム | 天気・現地時刻 | ${SITE}`, `${cin} en vivo — ${names.slice(0, 2).join(', ')} | cámaras, tiempo y hora local | ${SITE}`),
      desc: L.t(`${cn} ${cin}의 공식 라이브 카메라 ${live.length}대(${names.slice(0, 4).join(', ')})를 현지 시각, 오늘 날씨와 함께 봅니다. 추천 코스와 머물기 좋은 지역도 정리했습니다.`,
        `Watch ${live.length === 1 ? 'an official live cam' : `${live.length} official live cams`} in ${cin}, ${cn} (${names.slice(0, 4).join(', ')}) with local time and today's weather, plus a suggested itinerary and where to stay.`, `${cn}・${cin}の公式ライブカメラ${live.length}台（${names.slice(0, 4).join('、')}）を、現地時刻や今日の天気と一緒に。おすすめコースと泊まりやすいエリアも紹介します。`, `Mira ${live.length === 1 ? 'una cámara oficial en vivo' : `${live.length} cámaras oficiales en vivo`} en ${cin}, ${cn} (${names.slice(0, 4).join(', ')}) con la hora local y el tiempo de hoy, además de un itinerario y dónde alojarse.`).slice(0, 160),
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
      'australia/sydney': [0, '하버 브리지와 오페라하우스 위 불꽃놀이. 보통 밤 9시 가족 불꽃과 자정 불꽃 두 번 열립니다.', 'Fireworks over the Harbour Bridge and Opera House, usually with a 9 pm family show and the midnight show.', 'ハーバーブリッジとオペラハウスの上に上がる花火。通常は21時のファミリー花火と0時の花火の2回です。', 'Fuegos artificiales sobre el Harbour Bridge y la Ópera, normalmente con un espectáculo familiar a las 21:00 y el de medianoche.'],
      'japan/tokyo': [2, '자정부터 새해 첫 참배(하쓰모데)를 하려는 줄이 길게 늘어섭니다.', 'Crowds queue from midnight for hatsumode, the first temple visit of the year.', '0時を過ぎると、初詣の参拝客の長い列ができます。', 'Desde la medianoche se forman largas colas para el hatsumode, la primera visita del año al templo.'],
      'korea/seoul': [0, '근처 종로 보신각의 제야의 종 타종과 광화문광장 일대 카운트다운 행사.', 'The New Year bell at Bosingak in nearby Jongno, and countdown events around Gwanghwamun Square.', '近くの鍾路・普信閣の除夜の鐘と、光化門広場周辺のカウントダウン。', 'La campana de Año Nuevo de Bosingak, en el cercano Jongno, y la cuenta atrás alrededor de la plaza Gwanghwamun.'],
      'taiwan/taipei': [0, '타이베이 101 건물에서 쏘아 올리는 새해 불꽃.', 'Fireworks launched from Taipei 101 itself.', '台北101のビルから打ち上がる新年の花火。', 'Fuegos artificiales lanzados desde el propio Taipei 101.'],
      'hong-kong/hong-kong-city': [0, '빅토리아 항구의 새해 불꽃(대부분의 해에 열리며, 공식 일정을 확인하세요).', 'Fireworks over Victoria Harbour (held most years; check the official programme).', 'ビクトリア・ハーバーの新年花火（ほとんどの年に開催。公式の予定を確認してください）。', 'Fuegos artificiales sobre el puerto Victoria (se celebran la mayoría de los años; consulta el programa oficial).'],
      'france/paris': [0, '에펠탑과 샹젤리제 일대에서 새해를 맞습니다.', 'Paris greets midnight around the Eiffel Tower and the Champs-Élysées.', 'エッフェル塔とシャンゼリゼ通り周辺で新年を迎えます。', 'París recibe la medianoche alrededor de la Torre Eiffel y los Campos Elíseos.'],
      'uk/london': [2, '런던 공식 불꽃은 런던 아이를 중심으로 열리고, 이 카메라는 템스강과 다리를 비춥니다.', 'London\'s official fireworks centre on the London Eye; this cam watches the Thames and its bridges.', 'ロンドンの公式花火はロンドン・アイが中心。このカメラはテムズ川と橋を映します。', 'Los fuegos oficiales de Londres se centran en el London Eye; esta cámara mira al Támesis y sus puentes.'],
      'netherlands/amsterdam': [0, '네덜란드는 새해 전야에 개인 불꽃이 전통이라 하늘이 곳곳에서 밝아집니다(암스테르담 중심부에는 불꽃 금지 구역이 있습니다).', 'Private fireworks are a New Year\'s Eve tradition across the Netherlands (central Amsterdam has firework-free zones).', 'オランダでは大みそかの個人花火が伝統で、あちこちで空が明るくなります（アムステルダム中心部には花火禁止区域があります）。', 'En los Países Bajos los fuegos artificiales particulares son tradición en Nochevieja (el centro de Ámsterdam tiene zonas sin petardos).'],
      'iceland/reykjavik': [0, '아이슬란드 사람들은 자정에 엄청난 양의 개인 불꽃을 쏩니다. 이 카메라는 하늘을 봅니다.', 'Icelanders set off huge numbers of private fireworks at midnight; this cam looks at the sky.', 'アイスランドの人々は0時に大量の花火を打ち上げます。このカメラは空を映しています。', 'Los islandeses lanzan enormes cantidades de fuegos artificiales a medianoche; esta cámara mira al cielo.'],
      'brazil/rio': [0, '코파카바나의 헤베이옹: 흰 옷을 입은 수많은 사람과 바다 위 바지선에서 쏘는 불꽃.', 'Réveillon on Copacabana: huge crowds in white and fireworks from barges offshore.', 'コパカバーナの「レヴェイヨン」。白い服の大群衆と、沖のはしけから上がる花火。', 'El Réveillon de Copacabana: multitudes vestidas de blanco y fuegos artificiales desde barcazas en el mar.'],
      'usa/new-york': [0, '타임스스퀘어 볼 드롭. 자정에 맞춰 크리스털 볼이 내려옵니다.', 'The Times Square ball drop at midnight.', '0時に合わせてクリスタルボールが降りる、タイムズスクエアのボールドロップ。', 'La bajada de la bola de Times Square a medianoche.'],
      'usa/las-vegas': [0, '스트립 카지노 옥상에서 쏘는 새해 불꽃.', 'Fireworks from the rooftops of casinos along the Strip.', 'ストリップ沿いのカジノの屋上から上がる新年の花火。', 'Fuegos artificiales desde las azoteas de los casinos del Strip.'],
    };
    const groups = new Map();
    for (const c of feeds.countries) for (const ci of c.cities) {
      const live = ci.spots.filter(s => s.video && !s.off);
      if (!live.length) continue;
      const k = `${c.id}/${ci.id}`, h = HL[k], n = h && ci.spots[h[0]] && !ci.spots[h[0]].off ? h[0] : ci.spots.indexOf(live[0]);
      const t = midnight(ci.tz || c.tz);
      if (!groups.has(t)) groups.set(t, []);
      groups.get(t).push({ k, flag: c.flag, name: L.city(c, ci), country: L.country(c), v: ci.spots[n].video, spot: L.spot(ci.spots[n]), href: app(root, `#${k}/${n}`), note: h ? L.t(h[1], h[2], h[3], h[4]) : '' });
    }
    const list = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([t, cities]) => ({ t, cities: cities.sort((a, b) => (b.note ? 1 : 0) - (a.note ? 1 : 0)) }));
    const kst = t => new Intl.DateTimeFormat(L.intl, { timeZone: L.ko ? 'Asia/Seoul' : L.lang === 'ja' ? 'Asia/Tokyo' : 'UTC', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)) + (L.ko ? ' (한국 시각)' : L.lang === 'ja' ? '（日本時間）' : ' UTC');
    const hl = list.flatMap(g => g.cities.filter(c => c.note).map(c => ({ ...c, t: g.t })));
    const body = `${crumb(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), app(root)], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje'), '../'], [L.t(`${Y} 새해 카운트다운`, `New Year ${Y} countdown`, `${Y}年 新年カウントダウン`, `Cuenta atrás de Año Nuevo ${Y}`)]])}
<h1>🎆 ${L.t(`${Y} 새해 카운트다운 라이브: 세계의 자정을 따라가기`, `New Year ${Y} countdown live: follow midnight around the world`, `${Y}年 新年カウントダウン ライブ：世界の0時を追いかけよう`, `Cuenta atrás de Año Nuevo ${Y} en vivo: sigue la medianoche por el mundo`)}</h1>
<p class="guide">${L.t(`새해는 하루 동안 지구를 한 바퀴 돌며 찾아옵니다. 시드니에서 시작해 도쿄와 서울, 홍콩, 유럽을 거쳐 리우와 뉴욕, 마지막으로 호놀룰루까지. 이 페이지는 다음 자정을 맞을 도시의 공식 라이브 카메라를 자동으로 보여 주고, 남은 시간을 셉니다. 아래 표에서 원하는 도시를 눌러 바로 볼 수도 있습니다.`, `The new year takes a whole day to travel around the planet: it starts in Sydney, moves through Tokyo, Seoul and Hong Kong, sweeps across Europe, then reaches Rio, New York and finally Honolulu. This page automatically shows the official live cam of the next city to reach midnight and counts down to it. You can also pick any city from the timeline below.`, `新年は丸一日かけて地球を一周します。シドニーから始まり、東京やソウル、香港を経てヨーロッパを横切り、リオ、ニューヨーク、そして最後はホノルルへ。このページでは、次に0時を迎える都市の公式ライブカメラを自動で表示し、残り時間をカウントダウンします。下の時刻表から好きな都市を選んで見ることもできます。`, `El año nuevo tarda un día entero en dar la vuelta al planeta: empieza en Sídney, pasa por Tokio, Seúl y Hong Kong, cruza Europa y llega a Río, Nueva York y, por último, Honolulu. Esta página muestra automáticamente la cámara oficial en vivo de la próxima ciudad que llega a la medianoche y hace la cuenta atrás. También puedes elegir cualquier ciudad en la lista de abajo.`)}</p>
<section class="ny-live" id="ny">
  <div class="ny-head"><div><p class="ny-k" id="ny-k">${L.t('다음 자정', 'Next midnight', '次の0時', 'Próxima medianoche')}</p><h2 id="ny-city">${esc(list[0].cities[0].flag + ' ' + list[0].cities[0].name)}</h2><p class="ny-spot" id="ny-spot">${esc(list[0].cities[0].spot)}</p></div><p class="ny-cd" id="ny-cd" aria-live="off">--:--:--</p></div>
  <div class="ny-player"><iframe id="ny-frame" title="${L.t('라이브 카메라', 'Live cam', 'ライブカメラ', 'Cámara en vivo')}" src="https://www.youtube-nocookie.com/embed/${list[0].cities[0].v}?autoplay=1&amp;mute=1&amp;playsinline=1&amp;rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
  <p class="ny-note" id="ny-note">${esc(list[0].cities[0].note)}</p>
  <p class="ny-ctl"><button type="button" class="btn" id="ny-follow" hidden>${L.t('↻ 다시 자정 따라가기', '↻ Follow midnight again', '↻ 0時の追跡に戻る', '↻ Volver a seguir la medianoche')}</button> <small>${L.t('영상은 각 채널의 YouTube 플레이어로 재생됩니다. 행사 중에는 방송사가 특별 방송으로 바꾸거나 영상이 멈출 수 있습니다.', 'Video plays in each channel\'s own YouTube player. During big events a broadcaster may switch to a special stream, or a stream may stop.', '映像は各チャンネルのYouTubeプレーヤーで再生されます。大きなイベント中は、放送局が特別配信に切り替えたり、配信が止まったりすることがあります。', 'El vídeo se reproduce en el reproductor de YouTube de cada canal. Durante los grandes eventos, una televisión puede cambiar a una emisión especial o la transmisión puede detenerse.')}</small></p>
</section>
<h2 class="ny-h2">${L.t('놓치면 아쉬운 새해 장면', 'New Year moments not to miss', '見逃せない新年の瞬間', 'Momentos de Año Nuevo que no te puedes perder')}</h2>
<ul class="g-spots">${hl.map(c => `<li><a href="${c.href}">${c.flag} ${esc(c.name)} — ${esc(c.spot)}</a><span><time data-t="${c.t}">${kst(c.t)}</time></span><span style="flex-basis:100%">${esc(c.note)}</span></li>`).join('')}</ul>
<h2 class="ny-h2">${L.t('자정이 오는 순서', 'When midnight arrives', '0時を迎える順番', 'Cuándo llega la medianoche')}</h2>
<p class="guide sm">${L.t('시각은 이 기기의 시간대로 바꿔 보여 줍니다. ▶를 누르면 위 플레이어에서 바로 재생됩니다.', 'Times are shown in your device\'s time zone. Press ▶ to play a cam in the player above.', '時刻はお使いの端末のタイムゾーンで表示します。▶を押すと上のプレーヤーですぐに再生されます。', 'Las horas se muestran en la zona horaria de tu dispositivo. Pulsa ▶ para ver una cámara en el reproductor de arriba.')}</p>
<ol class="ny-tl">${list.map(g => `<li data-t="${g.t}"><time data-t="${g.t}">${kst(g.t)}</time><div>${g.cities.map(c => `<span class="ny-c"><button type="button" class="ny-play" data-v="${c.v}" data-city="${esc(c.flag + ' ' + c.name)}" data-spot="${esc(c.spot)}" data-note="${esc(c.note)}" aria-label="${esc(L.t(`${c.name} 재생`, `Play ${c.name}`, `${c.name}を再生`, `Reproducir ${c.name}`))}">▶</button><a href="${c.href}">${c.flag} ${esc(c.name)}</a></span>`).join('')}</div></li>`).join('')}</ol>
<article class="g-article">
<h2>${L.t('새해 라이브캠을 더 잘 보는 법', 'Tips for watching New Year on live cams', 'ライブカメラで新年をもっと楽しむコツ', 'Consejos para ver el Año Nuevo en cámaras en vivo')}</h2>
<ul>
<li>${L.t('한국에서 보면 시드니 자정은 31일 밤 10시, 도쿄와 서울은 자정, 홍콩·타이베이는 새벽 1시, 파리·로마 같은 중부 유럽은 1월 1일 아침 8시, 런던은 아침 9시, 뉴욕은 오후 2시 무렵입니다.', 'Seen from Korea, Sydney reaches midnight at 10 pm on the 31st, Tokyo and Seoul at midnight, Hong Kong and Taipei at 1 am, central Europe (Paris, Rome) at 8 am on 1 January, London at 9 am and New York around 2 pm.', '日本時間では、シドニーの年明けは31日22時、東京とソウルは0時、香港・台北は1時、パリやローマなど中央ヨーロッパは1月1日8時、ロンドンは9時、ニューヨークは14時ごろです。', 'En hora peninsular española, Sídney llega a la medianoche a las 14:00 del día 31, Tokio y Seúl a las 16:00, Hong Kong y Taipéi a las 17:00, Londres a la 1:00 del 1 de enero y Nueva York a las 6:00. En Ciudad de México: Sídney a las 7:00 del 31, Tokio a las 9:00, Londres a las 18:00 y Nueva York a las 23:00.')}</li>
<li>${L.t('큰 불꽃놀이는 자정보다 조금 일찍 사람이 모이기 시작합니다. 10~15분 전부터 화면을 켜 두면 카운트다운 분위기를 함께 볼 수 있습니다.', 'Crowds build well before midnight. Open a cam 10–15 minutes early to catch the countdown atmosphere.', '大きな花火の会場には、0時よりかなり前から人が集まります。10〜15分前から画面をつけておくと、カウントダウンの雰囲気も楽しめます。', 'La gente se reúne mucho antes de la medianoche. Abre una cámara 10–15 minutos antes para vivir el ambiente de la cuenta atrás.')}</li>
<li>${L.t('행사가 있는 밤에는 접속이 몰려 화질이 떨어지거나 방송사가 특별 방송으로 바꾸기도 합니다. 영상이 멈추면 같은 도시의 다른 카메라나 다음 도시로 넘어가 보세요.', 'On big nights, streams can drop in quality or broadcasters may switch to a special programme. If a stream stops, try another cam in the same city or move on to the next city.', 'イベントの夜はアクセスが集中して画質が落ちたり、放送局が特別番組に切り替えたりすることがあります。映像が止まったら、同じ都市の別のカメラか次の都市に移ってみてください。', 'En las grandes noches, la calidad puede bajar o la televisión puede cambiar a un programa especial. Si una transmisión se detiene, prueba otra cámara de la misma ciudad o pasa a la siguiente.')}</li>
<li>${L.t('불꽃이 안 보여도 실망하지 마세요. 많은 카메라가 불꽃 장소에서 떨어져 있지만, 모여드는 사람과 도시의 불빛만으로도 새해 분위기를 느낄 수 있습니다.', 'Many cams are some distance from the fireworks, but the crowds and the city lights still show the mood of the night.', '花火が見えなくてもがっかりしないでください。多くのカメラは会場から離れていますが、集まる人々や街の灯りだけでも新年の雰囲気は十分に伝わります。', 'Muchas cámaras están algo lejos de los fuegos artificiales, pero la gente y las luces de la ciudad transmiten igual el ambiente de la noche.')}</li>
</ul>
</article>
<script>
(function () {
  var L = ${JSON.stringify({ next: L.t('다음 자정', 'Next midnight', '次の0時', 'Próxima medianoche'), now: L.t('지금 새해!', 'Happy New Year!', 'あけましておめでとう！', '¡Feliz Año Nuevo!'), done: L.t(`${Y}년 새해가 지구를 한 바퀴 돌았습니다`, `${Y} has reached every time zone`, `${Y}年の新年が地球を一周しました`, `${Y} ya ha llegado a todas las zonas horarias`), hny: L.t('새해 복 많이 받으세요!', 'Happy New Year!', 'あけましておめでとう！', '¡Feliz Año Nuevo!'), d: L.t('일', 'd', '日', 'd') })};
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
    write(`${P}guide/new-year/index.html`, page(L, { path: 'guide/new-year/', root, noAds: true, noIndex: !full, image: shareImg(`new-year-${L.lang}.png`),
      ld: [JSON.stringify({ '@context': 'https://schema.org', '@type': 'Event', name: L.t(`${Y} 새해 카운트다운 라이브캠`, `New Year ${Y} countdown live cams`, `${Y}年 新年カウントダウン ライブカメラ`, `Cuenta atrás de Año Nuevo ${Y} en vivo`), startDate: `${Y - 1}-12-31T10:00:00Z`, endDate: `${Y}-01-01T12:00:00Z`, eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode', location: { '@type': 'VirtualLocation', url: `${BASE}${P}guide/new-year/` }, organizer: { '@type': 'Organization', name: SITE, url: BASE } })],
      title: L.t(`${Y} 새해 카운트다운 라이브캠 — 시드니·서울·뉴욕 자정을 실시간으로 | ${SITE}`, `New Year ${Y} countdown live cams — watch midnight in Sydney, Tokyo, London & New York | ${SITE}`, `${Y}年 新年カウントダウン ライブカメラ — シドニー・東京・ロンドン・ニューヨークの0時をリアルタイムで | ${SITE}`, `Cuenta atrás de Año Nuevo ${Y} en vivo — medianoche en Sídney, Tokio, Londres y Nueva York | ${SITE}`),
      desc: L.t(`${Y} 새해를 세계의 공식 라이브 카메라로 맞으세요. 시드니 불꽃, 서울 보신각, 타이베이 101, 런던, 리우 코파카바나, 타임스스퀘어 볼 드롭까지 자정이 오는 순서대로 자동으로 보여 줍니다.`, `Watch New Year ${Y} arrive on official live cams: Sydney Harbour, Seoul, Taipei 101, London, Copacabana and the Times Square ball drop, shown automatically in the order midnight arrives.`, `${Y}年の新年を世界の公式ライブカメラで迎えましょう。シドニーの花火、ソウル、台北101、ロンドン、リオのコパカバーナ、タイムズスクエアのボールドロップまで、0時を迎える順に自動で表示します。`, `Recibe el Año Nuevo ${Y} con cámaras oficiales en vivo: la bahía de Sídney, Seúl, Taipei 101, Londres, Copacabana y la bola de Times Square, en el orden en que llega la medianoche.`),
      body: body + shareBar(L, `${BASE}${P}guide/new-year/`, L.t(`${Y} 새해 카운트다운을 시드니·서울·뉴욕 라이브캠으로 실시간 보기 🎆`, `Watch New Year ${Y} arrive live around the world from Sydney to New York 🎆`, `${Y}年の新年カウントダウンを世界のライブカメラで見よう 🎆`, `Sigue el Año Nuevo ${Y} en vivo desde Sídney hasta Nueva York 🎆`)) + copyScript }));
  }

  // 국내 스키·바다
  if (korea && full) {
    const root = up + '../../';
    const body = `${crumb(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), app(root)], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje'), '../'], [L.t('국내 스키·바다', 'Korea Ski & Sea')]])}
<h1>🇰🇷 ${L.t('국내 스키장·해수욕장 실시간 카메라', 'South Korea ski resort &amp; beach live cams')}</h1>
<p class="guide">${L.t('출발 전에 슬로프의 눈 상태와 바다의 파도를 확인할 수 있도록, 리조트·지자체·연구기관이 공개한 카메라를 모았습니다. 일부 스키장은 리조트 홈페이지의 공식 웹캠으로 연결됩니다. 스키장 화면에는 예상 적설과 최저 기온을, 바다 화면에는 앞바다 파도 높이와 수온을 함께 보여 줍니다.',
  'Check the snow on the slopes and the waves at the beach before you set off. These are cameras published by resorts, local governments and research institutes; some ski resorts link to the webcam page on their own (Korean-language) website. Ski pages add expected snowfall and the overnight low; beach pages add offshore wave height and water temperature.')}</p>
${(() => { const a = readMd(`content/country/kr.${L.lang}.md`); return a ? `<article class="g-article">
${md(a.body, linker(root, '../'))}
</article>` : ''; })()}
${korea.sections.map(s0 => { const sec = L.section(s0); return `<section class="g-city" id="${sec.id}">
  <h2>${sec.icon || ''} ${esc(sec.name)}</h2>
  <p>${esc(sec.desc || '')}</p>
  <ul class="g-spots">${s0.places.map(p0 => { if (p0.off) return ''; const p = L.place(p0); return `<li>${p.video ? `<a href="${app(root, `#kr/${sec.id}/${s0.places.filter(x => x.video).indexOf(p0)}`)}">${esc(p.name)}</a>` : `<a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.name)} ↗</a>`}
    <span>${esc(p.area || '')} · ${esc(p.channel || '')}${p.video ? '' : L.t(' (리조트 공식 웹캠으로 이동)', ' (opens the resort\'s official webcam)')}</span></li>`; }).join('')}</ul>
  <p class="g-more"><a href="${app(root, `#kr/${sec.id}`)}">${esc(L.t(`${sec.name} 화면에서 날씨와 함께 보기 →`, `See ${sec.name.toLowerCase()} with the weather →`))}</a></p>
</section>`; }).join('\n')}`;
    write(`${P}guide/kr/index.html`, page(L, { path: 'guide/kr/', root, langs: ['en', 'ko'],
      title: L.t(`국내 스키장·해수욕장 실시간 카메라 — 적설·파도·수온 | ${SITE}`, `South Korea ski & beach live cams — snow, waves, water temperature | ${SITE}`),
      desc: L.t('알펜시아, 모나용평, 하이원 등 스키장 웹캠과 강릉·부산·울릉도 바다 라이브를 예상 적설, 파도 높이, 수온과 함께 봅니다.',
        'Ski resort webcams such as Alpensia, Mona Yongpyong and High1, and beach live cams in Gangneung, Busan and Ulleungdo, with snowfall, wave height and water temperature.'), body }));
  }

  // 긴 글
  for (const slug of full ? articleSlugs : []) {
    const a = article(slug);
    if (!a) continue;
    const root = up + '../../../';
    const body = `${crumb(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), app(root)], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje'), '../../'], [a.meta.title]])}
<article class="g-article g-post">
<h1>${esc(a.meta.title)}</h1>
${a.meta.date ? `<p class="g-meta">${esc(a.meta.date)} · ${SITE}</p>` : ''}
${md(a.body, linker(root, '../../'))}
</article>`;
    write(`${P}guide/articles/${slug}/index.html`, page(L, { path: `guide/articles/${slug}/`, root, langs: ['en', 'ko'],
      ld: [JSON.stringify({ '@context': 'https://schema.org', '@type': 'Article', headline: a.meta.title, description: (a.meta.desc || '').slice(0, 155), ...(a.meta.date ? { datePublished: a.meta.date, dateModified: today } : {}), author: { '@type': 'Organization', name: SITE, url: BASE }, publisher: { '@type': 'Organization', name: SITE, url: BASE }, mainEntityOfPage: `${BASE}${P}guide/articles/${slug}/` })],
      title: `${a.meta.title} | ${SITE}`, desc: (a.meta.desc || '').slice(0, 155), body: body + shareBar(L, `${BASE}${P}guide/articles/${slug}/`, a.meta.title) + copyScript }));
  }

  // 보일까 지수 (빌드 때의 예보로 만든다. 배포가 매시간 돌아서 매시간 새로 만들어진다)
  if (views.length) {
    const tzOf = v => { const [c, ci] = v.cams[0].split('/'); const C = feeds.countries.find(x => x.id === c), CI = C.cities.find(x => x.id === ci); return CI.tz || C.tz; };
    const camOf = p => { const [c, ci, n] = p.split('/'); const C = feeds.countries.find(x => x.id === c), CI = C.cities.find(x => x.id === ci); return { C, CI, s: CI.spots[+n] }; };
    const hm = (ms, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
    const dayOf = (ms, tz) => new Intl.DateTimeFormat(L.intl, { timeZone: tz, month: 'long', day: 'numeric', weekday: 'short' }).format(new Date(ms));
    const lev = x => (x == null ? 'na' : x < 0 ? 'dark' : x >= 65 ? 'hi' : x >= 35 ? 'mid' : 'lo');
    const txt = (l, v) => l === 'dark' ? (v.type === 'aurora' ? L.t('밝은 시간', 'Too bright', '明るい時間', 'Demasiada luz') : L.t('밤', 'Dark', '夜', 'De noche'))
      : { hi: L.t('높음', 'Good', '高い', 'Alta'), mid: L.t('보통', 'Fair', '普通', 'Media'), lo: L.t('낮음', 'Poor', '低い', 'Baja'), na: L.t('예보 없음', 'No forecast', '予報なし', 'Sin previsión') }[l];
    const nm = v => L.tx(v.name);
    const home = L.ko || L.lang === 'ja'; // 한국·일본 시각(같은 시간대)을 함께 적는다
    const homeL = L.ko ? '한국 시각' : '日本時間', homeS = L.ko ? '한국' : '日本';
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
        if (best < 0) return { key: d.key, text: v.type === 'aurora' ? L.t('어두운 시간이 남아 있지 않습니다', 'No dark hours left in this period', 'この期間に暗い時間は残っていません', 'No quedan horas de oscuridad en este periodo') : L.t('남은 낮 시간이 없습니다', 'No daylight hours left in this period', 'この期間に明るい時間は残っていません', 'No quedan horas de luz en este periodo'), lev: 'dark' };
        const thr = best >= 65 ? 65 : Math.max(best - 5, 0);
        const good = d.hours.filter(h => h.x != null && h.x >= thr);
        const from = good[0].ms, to = good[good.length - 1].ms + 36e5;
        const kst = home && !krSame(tz) ? ` (${homeL} ${hm(from, 'Asia/Seoul')}–${hm(to, 'Asia/Seoul')})` : '';
        return { key: d.key, lev: lev(best), text: `${L.t('가장 좋은 때', 'Best', 'いちばん良い時間', 'Mejor momento')}: ${L.t('현지', 'local', '現地', 'hora local')} ${hm(from, tz)}–${hm(to, tz)}${kst}` };
      });
    };
    const bar = (v, st) => `<div class="vbar" aria-hidden="true">${st.hours.map(h => `<i class="v-${lev(h.x)}${hm(h.ms, tzOf(v)).startsWith('00') ? ' day0' : ''}"></i>`).join('')}</div>`;
    const legend = v => `<p class="vlegend"><span><i class="v-hi"></i>${L.t('높음', 'Good', '高い', 'Alta')}</span><span><i class="v-mid"></i>${L.t('보통', 'Fair', '普通', 'Media')}</span><span><i class="v-lo"></i>${L.t('낮음', 'Poor', '低い', 'Baja')}</span><span><i class="v-dark"></i>${txt('dark', v)}</span><span>${L.t('한 칸 = 1시간', 'One block = 1 hour', '1マス = 1時間', 'Cada bloque = 1 hora')}</span></p>`;
    const credit = v => `<p class="credit">${L.t('구름 예보', 'Cloud forecast', '雲の予報', 'Previsión de nubes')}: <a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> (CC BY 4.0)${v.type === 'aurora' ? ` · ${L.t('지자기 Kp 예보', 'Kp forecast', '地磁気Kp予報', 'Previsión Kp')}: <a href="https://www.swpc.noaa.gov/" target="_blank" rel="noopener">NOAA SWPC</a>` : ''}</p>`;
    const stamp = wx ? `${L.t('예보 기준', 'Forecast as of', '予報の基準時刻', 'Previsión de las')} ${new Date(built).toISOString().slice(0, 16).replace('T', ' ')} UTC · ${L.t('매시간 새로 계산합니다', 'recalculated every hour', '毎時再計算', 'se recalcula cada hora')}` : L.t('지금은 예보를 불러오지 못했습니다. 잠시 뒤에 다시 확인해 주세요.', 'The forecast is not available right now. Please check back soon.', '現在、予報を取得できません。しばらくしてからもう一度ご確認ください。', 'La previsión no está disponible ahora mismo. Vuelve a consultarla dentro de un rato.');
    const method = `<section class="g-city"><h2>${L.t('어떻게 계산하나요', 'How it works', 'どうやって計算している？', 'Cómo se calcula')}</h2>
<article class="g-article"><p>${L.t('노르웨이 기상청(MET Norway)의 시간별 예보에서 낮은 구름, 중간 구름, 높은 구름, 안개의 양을 가져와 0~100점으로 바꿉니다. 65점 이상은 <b>높음</b>, 35~64점은 <b>보통</b>, 34점 이하는 <b>낮음</b>입니다.',
  'We take the amount of low, medium and high cloud and fog from the hourly forecast of the Norwegian Meteorological Institute (MET Norway) and turn it into a score from 0 to 100. 65 or more is <b>good</b>, 35 to 64 is <b>fair</b> and 34 or less is <b>poor</b>.', 'ノルウェー気象研究所（MET Norway）の1時間ごとの予報から、低い雲・中くらいの雲・高い雲・霧の量を取り出し、0〜100点に換算します。65点以上は<b>高い</b>、35〜64点は<b>普通</b>、34点以下は<b>低い</b>です。', 'Tomamos la cantidad de nubes bajas, medias y altas y de niebla de la previsión horaria del Instituto Meteorológico de Noruega (MET Norway) y la convertimos en una puntuación de 0 a 100. 65 o más es <b>alta</b>, de 35 a 64 es <b>media</b> y 34 o menos es <b>baja</b>.')}</p>
<ul><li>${L.t('<b>산</b>(후지산, 포포카테페틀, 게이랑에르): 정상을 가리는 낮은·중간 구름과 안개를 가장 크게 봅니다. 해가 진 뒤에는 산이 보이지 않으므로 \'밤\'으로 표시합니다.', '<b>Mountains</b> (Mt. Fuji, Popocatépetl, Geiranger): low and medium cloud and fog, which hide the summit, count the most. After dark the mountain cannot be seen, so those hours are marked "dark".', '<b>山</b>（富士山、ポポカテペトル、ガイランゲル）：山頂を隠す低い雲・中くらいの雲と霧を最も重く見ます。日没後は山が見えないため「夜」と表示します。', '<b>Montañas</b> (monte Fuji, Popocatépetl, Geiranger): cuentan sobre todo las nubes bajas y medias y la niebla, que tapan la cima. De noche la montaña no se ve, así que esas horas aparecen como "de noche".')}</li>
<li>${L.t('<b>도시 전망</b>(타이베이 101, 빅토리아 항구, 금문교 등): 낮은 구름, 안개, 비를 봅니다. 야경도 의미가 있어 밤에도 점수를 냅니다.', '<b>City views</b> (Taipei 101, Victoria Harbour, the Golden Gate and more): low cloud, fog and rain. Night views count too, so these are scored around the clock.', '<b>街の眺め</b>（台北101、ビクトリア・ハーバー、ゴールデンゲートブリッジなど）：低い雲、霧、雨を見ます。夜景にも価値があるので、夜も点数を出します。', '<b>Vistas urbanas</b> (Taipei 101, el puerto Victoria, el Golden Gate y más): nubes bajas, niebla y lluvia. Las vistas nocturnas también cuentan, así que se puntúan a todas horas.')}</li>
<li>${L.t('<b>오로라</b>: 하늘이 충분히 어두울 때(태양이 지평선 아래 12° 이하)만, 전체 구름 양과 NOAA 우주기상예보센터의 지자기 Kp 예보를 곱해 계산합니다.', '<b>Northern lights</b>: only when the sky is dark enough (the sun more than 12° below the horizon), combining total cloud with the geomagnetic Kp forecast from NOAA\'s Space Weather Prediction Center.', '<b>オーロラ</b>：空が十分に暗いとき（太陽が地平線の下12°以上）だけ、雲の総量とNOAA宇宙天気予報センターの地磁気Kp予報を組み合わせて計算します。', '<b>Auroras boreales</b>: solo cuando el cielo está lo bastante oscuro (el sol a más de 12° bajo el horizonte), combinando la nubosidad total con la previsión geomagnética Kp del Centro de Predicción del Clima Espacial de la NOAA.')}</li></ul>
<p>${L.t('예보는 예보일 뿐입니다. 산 위에 생기는 작은 구름이나 지역 안개는 예보에 잘 잡히지 않으니, 출발 직전에는 라이브 카메라로 직접 확인하세요.', 'A forecast is only a forecast. Small clouds that form on a mountain, or patches of local fog, are hard to predict, so check the live cam just before you set off.', '予報はあくまで予報です。山にかかる小さな雲や局地的な霧は予報に出にくいので、出発直前にライブカメラで直接確かめてください。', 'Una previsión es solo una previsión. Las pequeñas nubes que se forman en una montaña o la niebla local son difíciles de predecir, así que mira la cámara en vivo justo antes de salir.')}</p></article></section>`;

    for (const v of views) {
      const root = up + '../../../', st = state(v), tz = tzOf(v), n = nm(v);
      const cams = v.cams.map(camOf).filter(x => x.s && !x.s.off);
      const hours = st ? `<ol class="vhours">${st.hours.map(h => { const l = lev(h.x); return `<li><span>${hm(h.ms, tz)}${home && !krSame(tz) ? ` <small>${homeS} ${hm(h.ms, 'Asia/Seoul')}</small>` : ''}</span><span class="vbadge v-${l}">${txt(l, v)}${h.x >= 0 ? ` ${h.x}` : ''}</span></li>`; }).join('')}</ol>` : '';
      const body = `${crumb(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), app(root)], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje'), '../../'], [L.t('오늘 보일까?', 'Visible today?', '今日は見える？', '¿Se verá hoy?'), '../'], [n]])}
<h1>${esc(L.t(`${n}, 오늘 보일까? 시간대별 보일 가능성`, `Can you see ${n} today? Hourly visibility forecast`, `${n}は今日見える？ 時間ごとの見えやすさ予報`, `¿Se verá ${n} hoy? Previsión de visibilidad por horas`))}</h1>
<p class="guide">${esc(L.ko ? v.tip.ko : L.tx(v.tip))}</p>
<p class="g-meta">${stamp}</p>
${st ? `<section class="g-city"><h2>${L.t('지금', 'Right now', 'いま', 'Ahora mismo')}: <span class="vbadge v-${lev(st.now)}">${txt(lev(st.now), v)}</span></h2>
${bar(v, st)}${legend(v)}
<ul class="vsum">${byDay(v, st).map(d => `<li><b>${esc(d.key)}</b> — ${esc(d.text)} <span class="vbadge v-${d.lev}">${txt(d.lev, v)}</span></li>`).join('')}</ul></section>
<section class="g-city"><h2>${L.t(`시간대별 예보 (현지 시각${L.ko && !krSame(tz) ? ', 한국 시각 함께 표시' : ''})`, 'Hour by hour (local time)', '時間ごとの予報（現地時刻）', 'Hora a hora (hora local)')}</h2>${hours}</section>` : ''}
<section class="g-city"><h2>${L.t('라이브로 직접 확인하기', 'Check it live', 'ライブで直接確かめる', 'Compruébalo en vivo')}</h2><ul class="g-spots">${cams.map(({ C, CI, s }, i) => `<li><a href="${app(root, '#' + v.cams[i])}">${esc(L.spot(s))}</a><span>${C.flag} ${esc(L.city(C, CI))} · ${esc(L.channel(s.channel || ''))}</span></li>`).join('')}</ul></section>
${affCtaBox(L, n, L.lang === 'ko' ? v.name.ko : v.name.en)}
${shareBar(L, `${BASE}${P}guide/visibility/${v.id}/`, L.t(`오늘 ${n} 보일까?${st ? ` 지금 ${txt(lev(st.now), v)}` : ''} · 실시간 라이브캠과 시간별 예보`, `Can you see ${n} today?${st ? ` Right now: ${txt(lev(st.now), v)}` : ''} · Live cam & hourly forecast`, `${n}は今日見える？ ライブカメラと時間ごとの予報`, `¿Se verá ${n} hoy? Cámara en vivo y previsión por horas`))}
${method}
${credit(v)}
<p class="g-more"><a href="../">${L.t('다른 명소도 보기 →', 'See other landmarks →', 'ほかの名所も見る →', 'Ver otros lugares →')}</a></p>
${copyScript}`;
      const visFaq = faqJsonLd([
        [L.t(`${n}, 오늘 보일 가능성은?`, `Can you see ${n} today?`, `${n}は今日見えますか？`, `¿Se verá ${n} hoy?`), st ? L.t(`현재 보일 가능성은 '${txt(lev(st.now), v)}'입니다. 시간별 점수는 MET Norway 구름 예보로 매시간 다시 계산합니다.`, `Right now the visibility score is ${txt(lev(st.now), v)}. Scores are recalculated hourly from MET Norway cloud forecasts.`, `現在の見えやすさは「${txt(lev(st.now), v)}」です。MET Norwayの雲予報で毎時計算しています。`, `Ahora mismo la visibilidad es ${txt(lev(st.now), v)}, calculada cada hora con previsiones de nubes de MET Norway.`) : L.t(`구름 예보를 바탕으로 매시간 보일 가능성을 계산합니다.`, `Scores are recalculated hourly from cloud forecasts.`, `雲の予報で毎時計算します。`, `Se calcula cada hora con la previsión de nubes.`)],
        [L.t(`${n} 보일까 지수는 어떻게 계산하나요?`, `How is the ${n} visibility score calculated?`, `${n}の見えやすさスコアの計算方法は？`, `¿Cómo se calcula la visibilidad de ${n}?`), L.ko ? v.tip.ko : L.tx(v.tip)]
      ]);
      write(`${P}guide/visibility/${v.id}/index.html`, page(L, { path: `guide/visibility/${v.id}/`, root, noIndex: !full, image: shareImg(`vis-${v.id}-${L.lang}.png`),
        ld: [crumbJsonLd(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), BASE + P], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje'), `${BASE}${P}guide/`], [L.t('오늘 보일까?', 'Visible today?', '今日は見える？', '¿Se verá hoy?'), `${BASE}${P}guide/visibility/`], [n]], `${BASE}${P}guide/visibility/${v.id}/`), visFaq],
        title: L.t(`${n} 오늘 보일까? 시간대별 예보와 라이브 카메라 | ${SITE}`, `Can you see ${n} today? Hourly forecast & live cam | ${SITE}`, `${n}は今日見える？ 時間ごとの予報とライブカメラ | ${SITE}`, `¿Se verá ${n} hoy? Previsión por horas y cámara en vivo | ${SITE}`),
        desc: L.t(`${n}이(가) 오늘 보일지 구름 예보로 매시간 계산합니다. 가장 잘 보이는 시간, 앞으로 48시간 예보, 라이브 카메라.`, `Will ${n} be visible today? Recalculated every hour from the cloud forecast: the best time to look, the next 48 hours, and the live cam.`, `${n}が今日見えるかを、雲の予報から毎時計算します。いちばん見えやすい時間、48時間先までの予報、ライブカメラ。`, `¿Se verá ${n} hoy? Calculado cada hora a partir de la previsión de nubes: el mejor momento, las próximas 48 horas y la cámara en vivo.`).slice(0, 155), body }));
    }

    // 목록
    {
      const root = up + '../../';
      const body = `${crumb(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), app(root)], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje'), '../'], [L.t('오늘 보일까?', 'Visible today?', '今日は見える？', '¿Se verá hoy?')]])}
<h1>${L.t('오늘 보일까? 명소별 보일 가능성', 'Will it be visible today? Landmark visibility forecast', '今日は見える？ 名所ごとの見えやすさ予報', '¿Se verá hoy? Previsión de visibilidad de lugares famosos')}</h1>
<p class="guide">${L.t('후지산, 타이베이 101, 금문교, 아이슬란드 오로라처럼 \'보여야 의미 있는\' 명소가 지금과 앞으로 하루 동안 보일 가능성을 구름 예보로 계산했습니다. 가장 잘 보이는 시간을 확인하고 라이브 카메라로 직접 보세요.',
  'For landmarks that only matter if you can see them — Mt. Fuji, Taipei 101, the Golden Gate, the northern lights over Iceland — we work out from the cloud forecast how likely they are to be visible now and over the next day. Find the best time, then watch it live.', '富士山、台北101、ゴールデンゲートブリッジ、アイスランドのオーロラのように「見えてこそ意味がある」名所について、いまと翌日にかけて見える可能性を雲の予報から計算しました。いちばん見えやすい時間を確かめて、ライブカメラで直接ご覧ください。', 'Para los lugares que solo valen la pena si se ven —el monte Fuji, Taipei 101, el Golden Gate, las auroras de Islandia— calculamos con la previsión de nubes la probabilidad de verlos ahora y durante el próximo día. Busca el mejor momento y míralo en vivo.')}</p>
<p class="g-meta">${stamp}</p>
<div class="vgrid">${views.map(v => { const st = state(v); const days = st ? byDay(v, st) : []; return `<div class="vcard"><div class="vc-h"><b><a href="${v.id}/">${esc(nm(v))}</a></b>${st ? `<span class="vbadge v-${lev(st.now)}">${L.t('지금', 'Now', 'いま', 'Ahora')} ${txt(lev(st.now), v)}</span>` : ''}</div>
${st ? bar(v, { hours: st.hours.slice(0, 24) }) : ''}
${days[0] ? `<p>${esc(days[0].key)} — ${esc(days[0].text)}</p>` : ''}
<p class="vc-links"><a href="${v.id}/">${L.t('48시간 예보', '48-hour forecast', '48時間予報', 'Previsión de 48 horas')} →</a><a href="${app(root, '#' + v.cams[0])}">${L.t('라이브 보기', 'Watch live', 'ライブを見る', 'Ver en vivo')}</a></p></div>`; }).join('\n')}</div>
${method}
${credit({ type: 'aurora' })}`;
      write(`${P}guide/visibility/index.html`, page(L, { path: 'guide/visibility/', root, noIndex: !full, image: shareImg(`visibility-${L.lang}.png`),
        title: L.t(`오늘 보일까? 후지산·타이베이 101·오로라 보일 가능성 예보 | ${SITE}`, `Visible today? Mt. Fuji, Taipei 101 & northern lights visibility forecast | ${SITE}`, `今日は見える？ 富士山・台北101・オーロラの見えやすさ予報 | ${SITE}`, `¿Se verá hoy? Previsión de visibilidad del monte Fuji, Taipei 101 y la aurora boreal | ${SITE}`),
        desc: L.t('후지산, 타이베이 101, 빅토리아 항구, 금문교, 아이슬란드 오로라 등 명소가 오늘 보일지 구름 예보로 매시간 계산합니다.', 'Hourly visibility forecasts for Mt. Fuji, Taipei 101, Victoria Harbour, the Golden Gate, the northern lights over Iceland and more, from the cloud forecast.', '富士山、台北101、ビクトリア・ハーバー、ゴールデンゲートブリッジ、アイスランドのオーロラなどが今日見えるかを、雲の予報から毎時計算します。', 'Previsión de visibilidad por horas del monte Fuji, Taipei 101, el puerto Victoria, el Golden Gate, la aurora boreal en Islandia y más, a partir de la previsión de nubes.'), body }));
    }
  }

  // 행사 라이브캠 (한·영)
  const evPages = [];
  if (full) for (const ev of EVENTS) {
    const root = up + '../../../';
    const t = readMd(`content/events/${ev.id}.${L.lang}.md`);
    if (!t) continue;
    const cams = ev.cams.map(cm => {
      const [cid, ciid] = cm.k.split('/');
      const c = feeds.countries.find(x => x.id === cid), ci = c && c.cities.find(x => x.id === ciid), s = ci && ci.spots[cm.i];
      if (!s || !s.video || s.off) return null;
      return { flag: c.flag, city: L.city(c, ci), spot: L.spot(s), v: s.video, href: app(root, `#${cm.k}/${cm.i}`), note: L.t(cm.note[0], cm.note[1]) };
    }).filter(Boolean);
    if (!cams.length) continue;
    const name = L.t(ev.name[0], ev.name[1]), dates = L.t(ev.dates[0], ev.dates[1]);
    const s0 = Date.parse(ev.start), e0 = Date.parse(ev.end);
    evPages.push({ ev, name, dates, desc: t.meta.desc || '', s0, e0 });
    const rel = ev.article && articleSet.has(ev.article) ? article(ev.article) : null;
    const lk = linker(root, '../../');
    const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide'), '../../'], [L.t('행사 라이브캠', 'Event live cams'), '../'], [name]])}
<h1>${ev.emoji} ${esc(t.meta.title)}</h1>
<p class="g-meta"><b>${esc(dates)}</b> · <span id="ev-st" data-s="${s0}" data-e="${e0}"></span></p>
<section class="ny-live" id="ny">
  <div class="ny-head"><div><p class="ny-k">${L.t('라이브 카메라', 'Live cam')}</p><h2 id="ny-city">${esc(cams[0].flag + ' ' + cams[0].city)}</h2><p class="ny-spot" id="ny-spot">${esc(cams[0].spot)}</p></div></div>
  <div class="ny-player"><iframe id="ny-frame" title="${L.t('라이브 카메라', 'Live cam')}" src="https://www.youtube-nocookie.com/embed/${cams[0].v}?autoplay=1&amp;mute=1&amp;playsinline=1&amp;rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
  <p class="ny-note" id="ny-note">${esc(cams[0].note)}</p>
  <p class="ny-ctl"><small>${L.t('영상은 각 채널의 YouTube 플레이어로 재생됩니다. 행사 중에는 방송사가 영상을 바꾸거나 멈출 수 있습니다.', 'Streams play in each channel\'s own YouTube player. Broadcasters may switch or pause streams during events.')}</small></p>
</section>
<h2 class="ny-h2">${L.t('이 행사를 볼 카메라', 'Cams for this event')}</h2>
<ul class="g-spots">${cams.map(c => `<li><button type="button" class="ny-play" data-v="${c.v}" data-city="${esc(c.flag + ' ' + c.city)}" data-spot="${esc(c.spot)}" data-note="${esc(c.note)}" aria-label="${esc(L.t(`${c.spot} 재생`, `Play ${c.spot}`))}">▶</button><a href="${c.href}">${c.flag} ${esc(c.city)} — ${esc(c.spot)}</a><span style="flex-basis:100%">${esc(c.note)}</span></li>`).join('')}</ul>
<article class="g-article">
${md(t.body, lk)}
${rel ? `<p>${L.t('더 읽기', 'Read more')}: <a href="../../articles/${ev.article}/">${esc(rel.meta.title)}</a></p>` : ''}
<p><a href="../">${L.t('← 다른 행사 라이브캠', '← More event live cams')}</a></p>
</article>
<script>
(function () {
  var st = document.getElementById('ev-st'), s = +st.dataset.s, e = +st.dataset.e, now = Date.now(), d = Math.ceil((s - now) / 864e5);
  st.textContent = now < s ? ${JSON.stringify(L.t('시작까지 ', 'Starts in '))} + d + (d === 1 ? ${JSON.stringify(L.t('일', ' day'))} : ${JSON.stringify(L.t('일', ' days'))}) : now <= e ? ${JSON.stringify(L.t('지금 진행 중', 'Happening now'))} : ${JSON.stringify(L.t('올해 행사는 끝났습니다', 'This year\'s event has ended'))};
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('.ny-play'); if (!b) return;
    document.getElementById('ny-frame').src = 'https://www.youtube-nocookie.com/embed/' + b.dataset.v + '?autoplay=1&mute=1&playsinline=1&rel=0';
    document.getElementById('ny-city').textContent = b.dataset.city; document.getElementById('ny-spot').textContent = b.dataset.spot; document.getElementById('ny-note').textContent = b.dataset.note;
    document.getElementById('ny').scrollIntoView({ behavior: 'smooth' });
  });
})();
</script>`;
    write(`${P}guide/events/${ev.id}/index.html`, page(L, { path: `guide/events/${ev.id}/`, root, noAds: true, langs: ['en', 'ko'],
      title: `${t.meta.title} | ${SITE}`, desc: (t.meta.desc || '').slice(0, 155), body: body + shareBar(L, `${BASE}${P}guide/events/${ev.id}/`, t.meta.title) + copyScript }));
  }
  if (evPages.length) {
    const root = up + '../../';
    const nowMs = Date.now();
    const up2 = evPages.filter(x => x.e0 >= nowMs).sort((a, b) => a.s0 - b.s0), past = evPages.filter(x => x.e0 < nowMs);
    const li = x => `<li><a href="${x.ev.id}/"><b>${x.ev.emoji} ${esc(x.name)}</b></a><span>${esc(x.dates)}</span><p>${esc(x.desc)}</p></li>`;
    const body = `${crumb(L, [[L.t('홈', 'Home'), app(root)], [L.t('여행지 안내', 'Travel guide'), '../'], [L.t('행사 라이브캠', 'Event live cams')]])}
<h1>${L.t('행사 라이브캠: 축제와 명절을 실시간으로', 'Event live cams: festivals and holidays, live')}</h1>
<p class="guide">${L.t('세계의 큰 축제와 명절 기간에, 그 행사가 열리는 곳의 공식 라이브 카메라를 모았습니다. 행사마다 날짜, 카메라로 보이는 것과 보이지 않는 것, 한국에서 보기 좋은 시간을 정리했습니다.', 'Official live cams from the places where the world\'s big festivals and holidays happen. For each event we list the dates, what the cams do and don\'t show, and the best time to watch from elsewhere.')}</p>
<section class="g-city"><h2>${L.t('다가오는 행사', 'Coming up')}</h2><ul class="g-list">${up2.map(li).join('')}</ul></section>
${past.length ? `<section class="g-city"><h2>${L.t('지난 행사', 'Past events')}</h2><ul class="g-list">${past.map(li).join('')}</ul></section>` : ''}
<section class="g-city"><h2>🎆 ${L.t('새해 카운트다운', 'New Year countdown')}</h2><p><a href="../new-year/">${L.t('세계의 자정을 따라가는 새해 라이브캠 →', 'Follow midnight around the world →')}</a></p></section>`;
    write(`${P}guide/events/index.html`, page(L, { path: 'guide/events/', root, langs: ['en', 'ko'],
      title: L.t(`행사 라이브캠 — 삿포로 눈축제, 설날, 카니발, 벚꽃 | ${SITE}`, `Event live cams — Sapporo Snow Festival, Lunar New Year, carnivals, cherry blossoms | ${SITE}`),
      desc: L.t('세계의 큰 축제와 명절을 공식 라이브 카메라로 보세요. 삿포로 눈축제, 설날, 베네치아·리우 카니발, 마디그라, 벚꽃 시즌의 날짜와 볼 카메라를 정리했습니다.', 'Watch the world\'s big festivals on official live cams: Sapporo Snow Festival, Lunar New Year, Venice and Rio carnivals, Mardi Gras and cherry blossom season.'), body }));
  }
  L.evPages = evPages;

  // 안내 첫 화면
  {
    const root = up + '../';
    const regions = [...new Set(feeds.countries.map(c => c.region))];
    const body = `${crumb(L, [[L.t('홈', 'Home', 'ホーム', 'Inicio'), app(root)], [L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje')]])}
<h1>${L.t('여행지 안내', 'Travel guide', '旅行ガイド', 'Guía de viaje')}</h1>
<p class="guide">${L.t('가기 전에 지금 그곳의 날씨와 붐비는 정도를 눈으로 확인해 보세요. 나라마다 시차와 여행하기 좋은 철, 카메라로 보기 좋은 시간을 정리했습니다.',
  'See the weather and the crowds with your own eyes before you go. For each country we note the time difference, the best season to visit and the best time to watch the cams.', '出かける前に、現地の天気や混み具合を自分の目で確かめましょう。国ごとに時差、旅行に良い季節、カメラを見るのにおすすめの時間をまとめました。', 'Mira con tus propios ojos el tiempo y la gente antes de ir. Para cada país indicamos la diferencia horaria, la mejor época para viajar y el mejor momento para ver las cámaras.')}</p>
<section class="g-city"><h2>🎆 ${L.t('새해 카운트다운 라이브', 'New Year countdown live', '新年カウントダウン ライブ', 'Cuenta atrás de Año Nuevo en vivo')}</h2><p>${L.t('시드니에서 호놀룰루까지, 자정을 맞는 도시의 라이브 카메라를 순서대로 따라갑니다.', 'From Sydney to Honolulu, follow midnight around the world on live cams.', 'シドニーからホノルルまで、0時を迎える都市のライブカメラを順番に追いかけます。', 'De Sídney a Honolulu, sigue la medianoche por el mundo en cámaras en vivo.')} <a href="new-year/">${L.t('카운트다운 보기 →', 'Open the countdown →', 'カウントダウンを見る →', 'Abrir la cuenta atrás →')}</a></p></section>
${full && L.evPages && L.evPages.length ? `<section class="g-city"><h2>🎉 ${L.t('행사 라이브캠', 'Event live cams')}</h2><ul class="g-list">${L.evPages.filter(x => x.e0 >= Date.now()).sort((a, b) => a.s0 - b.s0).slice(0, 4).map(x => `<li><a href="events/${x.ev.id}/"><b>${x.ev.emoji} ${esc(x.name)}</b></a><span>${esc(x.dates)}</span></li>`).join('')}</ul><p><a href="events/">${L.t('모든 행사 보기 →', 'All events →')}</a></p></section>` : ''}
${views.length ? `<section class="g-city"><h2>${L.t('오늘 보일까?', 'Visible today?', '今日は見える？', '¿Se verá hoy?')}</h2><p>${L.t('후지산, 타이베이 101, 금문교, 오로라처럼 보여야 의미 있는 명소가 오늘 보일지 구름 예보로 매시간 계산합니다.', 'Hourly forecasts of whether landmarks such as Mt. Fuji, Taipei 101, the Golden Gate and the northern lights will be visible today.', '富士山、台北101、ゴールデンゲートブリッジ、オーロラなど「見えてこそ」の名所が今日見えるかを、雲の予報から毎時計算します。', 'Previsión por horas de si lugares como el monte Fuji, Taipei 101, el Golden Gate o la aurora boreal se verán hoy.')} <a href="visibility/">${L.t('명소별 예보 보기 →', 'See the forecasts →', '名所ごとの予報を見る →', 'Ver las previsiones →')}</a></p></section>` : ''}
${full && articleSlugs.length ? `<section class="g-city" id="articles"><h2>${L.t('읽을거리', 'Articles', '読みもの', 'Artículos')}</h2><ul class="g-list">${articleSlugs.map(slug => { const a = article(slug); return a ? `<li><a href="articles/${slug}/"><b>${esc(a.meta.title)}</b></a><p>${esc(a.meta.desc || '')}</p></li>` : ''; }).join('')}</ul></section>` : ''}
${regions.map(r => `<section class="g-city"><h2>${esc(L.region(r))}</h2><ul class="g-list">${feeds.countries.filter(c => c.region === r).map(c =>
  `<li><a href="${c.id}/"><b>${c.flag} ${esc(L.country(c))}</b></a><span>${esc(c.cities.map(ci => L.city(c, ci)).join(' · '))}</span><p>${esc(L.gCountry(c.id))}</p></li>`).join('')}</ul></section>`).join('\n')}
${korea && full ? `<section class="g-city"><h2>🇰🇷 ${L.t('국내 스키장·해수욕장', 'South Korea: ski resorts &amp; beaches')}</h2><p>${L.t('스키장 슬로프와 동해·남해 바다를 예상 적설, 파도, 수온과 함께 봅니다.', 'Ski slopes and the east and south coasts, with expected snowfall, waves and water temperature.')} <a href="kr/">${L.t('국내 안내 보기 →', 'Open the Korea guide →')}</a></p></section>` : ''}`;
    write(`${P}guide/index.html`, page(L, { path: 'guide/', root, noIndex: !full,
      title: L.t(`여행지 안내 — 나라별 라이브 카메라와 시차·여행 시기 | ${SITE}`, `Travel guide — live cams by country, time differences and when to go | ${SITE}`, `旅行ガイド — 国別ライブカメラと時差・ベストシーズン | ${SITE}`, `Guía de viaje — cámaras en vivo por país, diferencia horaria y cuándo ir | ${SITE}`),
      desc: L.t(`일본, 미국, 유럽 등 ${feeds.countries.length}개 나라와 지역 관광지의 공식 라이브 카메라를 시차, 여행하기 좋은 철과 함께 정리했습니다.`,
        `Official live cams from landmarks in ${feeds.countries.length} countries — Japan, the US, Europe and more — with time differences and the best time to visit.`, `日本、アメリカ、ヨーロッパなど${feeds.countries.length}の国と地域の観光地の公式ライブカメラを、時差やベストシーズンと一緒にまとめました。`, `Cámaras oficiales en vivo de lugares famosos en ${feeds.countries.length} países —Japón, Estados Unidos, Europa y más— con la diferencia horaria y la mejor época para viajar.`), body }));
  }
}

for (const l of LANGS) build(makeLang(l));

// 사이트맵·robots
const urls = ['', 'about.html', 'privacy.html', ...pages];
const prio = u => (u === '' ? '1.0' : /new-year|visibility\/$|events\/[^/]+\/$/.test(u) ? '0.9' : /visibility\/[^/]+\/$/.test(u) ? '0.85' : u === 'guide/' || u === 'ko/guide/' ? '0.8' : /guide\/[^/]+\/[^/]+\/$/.test(u) ? '0.75' : '0.6');
const freq = u => (u === '' || /visibility|new-year|events\//.test(u) ? 'hourly' : /guide\/[^/]+\/[^/]+\/$/.test(u) ? 'daily' : 'weekly');
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${BASE}${u}</loc><lastmod>${today}</lastmod><changefreq>${freq(u)}</changefreq><priority>${prio(u)}</priority></url>`).join('\n')}
</urlset>
`);
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${BASE}sitemap.xml\n`);

// 도메인·애드센스·IndexNow 파일
if (domain) writeFileSync(join(OUT, 'CNAME'), domain + '\n');
if (client) writeFileSync(join(OUT, 'ads.txt'), `google.com, ${client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
const indexnowKey = (mon.site?.indexnowKey || '').trim();
if (indexnowKey) writeFileSync(join(OUT, `${indexnowKey}.txt`), indexnowKey);

// 첫 화면·소개 화면의 주소와 확인 태그
// 개인 도메인이면 사이트가 루트(/)에 놓이므로 404.html의 /world-livecam/ 경로도 / 로 바꾼다
for (const f of ['index.html', 'about.html', 'privacy.html', '404.html']) {
  const p = join(OUT, f);
  if (!existsSync(p)) continue;
  let h = readFileSync(p, 'utf8').split(DEFAULT).join(BASE);
  if (domain) h = h.split('"/world-livecam/').join('"/');
  // 첫 화면: 스크립트 없이 읽는 검색엔진·심사 크롤러도 최신 글을 찾을 수 있게 정적 목록을 넣는다(앱이 그리면 바뀜).
  if (f === 'index.html' && h.includes('<!--LATEST-ARTICLES-->')) {
    const items = articleSlugs.slice(0, 8).map(slug => { const a = readMd(`content/articles/${slug}.en.md`); return a ? `      <li><a href="guide/articles/${slug}/">${esc(a.meta.title)}</a><br><small>${esc(a.meta.date || '')} · ${esc((a.meta.desc || '').slice(0, 140))}</small></li>` : ''; }).join('\n');
    const evs = EVENTS.filter(e => Date.parse(e.end) >= Date.now() && existsSync(`content/events/${e.id}.en.md`)).sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).slice(0, 4);
    const evHtml = evs.length ? `<h2>Upcoming event live cams</h2>\n    <ul>\n${evs.map(e => `      <li><a href="guide/events/${e.id}/">${e.emoji} ${esc(e.name[1])}</a> · ${esc(e.dates[1])}</li>`).join('\n')}\n    </ul>\n    ` : '';
    h = h.replace('<!--LATEST-ARTICLES-->', evHtml + (items ? `<h2>Latest articles</h2>\n    <ul>\n${items}\n    </ul>\n    <p><a href="guide/#articles">All articles</a> · <a href="ko/guide/">한국어 읽을거리</a></p>` : ''));
  }
  if (adMeta && !h.includes('google-adsense-account') && !h.includes('naver-site-verification')) h = h.replace('</head>', `${adMeta}\n</head>`);
  if (analyticsTag && !h.includes('static.cloudflareinsights.com') && !h.includes('gc.zgo.at')) {
    const extra = h.includes('tpembars.com') ? analyticsTag.replace(tpTag, '').trim() : analyticsTag;
    if (extra) h = h.replace('</head>', `${extra}\n</head>`);
  }
  writeFileSync(p, h);
}
console.log(`안내 페이지 ${pages.length}개(${LANGS.join('·')}), 사이트맵 ${urls.length}개 주소, 주소 ${BASE}${domain ? ' (CNAME)' : ''}${client ? ', ads.txt' : ''}`);
