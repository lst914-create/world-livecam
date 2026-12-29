{
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* ---------- 언어: 영어가 기본, 한국어 브라우저이거나 직접 고르면 한국어 ----------
     ?lang=ko|en > 저장된 선택(localStorage) > 브라우저 언어 순서로 정한다. 데이터 원본은 한국어이고
     영어 이름·안내문은 i18n/en.json에 있다. */
  const LANG = (() => {
    const q = new URLSearchParams(location.search).get('lang');
    const ok = l => ['en', 'ko', 'ja', 'es'].includes(l);
    if (ok(q)) { try { localStorage.setItem('lang', q); } catch {} return q; }
    try { const s = localStorage.getItem('lang'); if (ok(s)) return s; } catch {}
    // 브라우저 언어 중 처음으로 맞는 것 (없으면 영어)
    for (const l of navigator.languages || [navigator.language || '']) { const b = String(l).slice(0, 2).toLowerCase(); if (ok(b)) return b; }
    return 'en';
  })();
  const KO = LANG === 'ko';
  // tr(한, 영, 일, 스): 일·스 문구가 없으면 영어
  const tr = (ko, en, ja, es) => (KO ? ko : LANG === 'ja' ? ja ?? en : LANG === 'es' ? es ?? en : en);
  const SITE = 'ViewMundo';
  const LOCALE = { ko: 'ko-KR', en: 'en-GB', ja: 'ja-JP', es: 'es-ES' }[LANG];
  const GP = LANG === 'en' ? '' : LANG + '/'; // 안내 페이지 언어 경로
  document.documentElement.lang = LANG;
  let EN = null, XL = null; // i18n/en.json, i18n/{ja,es}.json
  const REGIONS = ['전체', '아시아', '유럽', '북미', '중남미', '아프리카', '오세아니아'];
  const regionName = r => (KO || !EN ? r : XL?.regions?.[r] || EN.regions[r] || r);
  // 메인 화면에 먼저 보여줄 대표 카메라(영상 ID)
  const FEATURED = ['dfVK7ld38Ys', 'ZxCeWQ3Lcig', 'nviU2HYj-Jc', 'J3xHBUgWRqc', '5uZa3-RMFos', 'IcTMxC_k57A', '6OgYfTMOmhY'];

  let data, all = [], kr = null, kAll = [], mon = null, guide = null, views = [], tripGuide = null, region = '전체', player = null, ytResolve;
  const apiReady = new Promise(r => (ytResolve = r));
  window.onYouTubeIframeAPIReady = () => ytResolve();
  // iframe_api가 이 파일보다 먼저 다 받아졌으면 위 콜백은 불리지 않는다
  if (window.YT && window.YT.loaded && window.YT.Player) ytResolve();

  /* ---------- 데이터 ---------- */
  function index(d) {
    for (const c of d.countries) for (const ci of c.cities) {
      ci.tz = ci.tz || c.tz;
      ci.spots.forEach((s, i) => {
        if (s.type === 'windy') Object.assign(s, { channel: 'Windy.com', kind: tr('타임랩스', 'Timelapse', 'タイムラプス', 'Timelapse') });
        all.push(Object.assign(s, { country: c, city: ci, i }));
      });
    }
  }
  const link = s => `#${s.country.id}/${s.city.id}/${s.i}`;
  // YouTube가 제공하는 라이브 썸네일(현재 화면이 몇 분 간격으로 갱신됨). 저장하지 않고 그대로 표시만 함.
  const bucket = () => Math.floor(Date.now() / 300000);
  const thumb = s => `https://i.ytimg.com/vi/${encodeURIComponent(s.video)}/hqdefault_live.jpg?b=${bucket()}`;
  // Windy 카메라는 이미지를 쓰지 않음(약관상 그래픽 게시 제한): 카드에는 그래픽 자리표시만
  const img = s => s.type === 'windy' ? `<span class="snap-ph" aria-hidden="true"><b>${esc(s.city.name)}</b>${tr('타임랩스', 'Timelapse', 'タイムラプス', 'Timelapse')}</span>` : `<img src="${esc(thumb(s))}" alt="" loading="lazy" onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${esc(s.video)}/hqdefault.jpg'">`;

  /* ---------- 현지 시각 ---------- */
  const fmt = {};
  function local(tz) {
    fmt[tz] = fmt[tz] || new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
    const t = fmt[tz].format(new Date());
    const h = +t.slice(0, 2) % 24;
    return { t, day: h >= 6 && h < 18 };
  }
  const clockText = l => tr(`현지 ${l.t} · ${l.day ? '낮' : '밤'}`, `Local ${l.t} · ${l.day ? 'day' : 'night'}`, `現地 ${l.t} · ${l.day ? '昼' : '夜'}`, `Hora local ${l.t} · ${l.day ? 'día' : 'noche'}`);
  const clock = tz => { const l = local(tz); return `<span class="clock ${l.day ? 'day' : ''}" data-tz="${esc(tz)}">${clockText(l)}</span>`; };
  setInterval(() => document.querySelectorAll('[data-tz]').forEach(e => {
    const l = local(e.dataset.tz);
    e.classList.toggle('day', l.day);
    e.textContent = e.dataset.big ? l.t : clockText(l);
  }), 20000);

  /* ---------- 날씨 (MET Norway, CC BY 4.0) ----------
     배포 서버가 매시간 tools/weather-sync.mjs로 weather.json을 만든다. 브라우저는 이 파일 하나만 읽고
     외부 날씨 API를 부르지 않는다. 날씨: MET Norway, 파도: NOAA WAVEWATCH III, 수온: NOAA Coral Reef Watch. */
  const SYM = [['thunder', '⛈️', '뇌우', 'Thunderstorm', '雷雨', 'Tormenta'], ['heavysnow', '❄️', '많은 눈', 'Heavy snow', '大雪', 'Nevada fuerte'], ['lightsnow', '🌨️', '약한 눈', 'Light snow', '小雪', 'Nieve débil'], ['snow', '🌨️', '눈', 'Snow', '雪', 'Nieve'],
    ['sleet', '🌨️', '진눈깨비', 'Sleet', 'みぞれ', 'Aguanieve'], ['heavyrain', '🌧️', '강한 비', 'Heavy rain', '強い雨', 'Lluvia fuerte'], ['lightrain', '🌦️', '약한 비', 'Light rain', '弱い雨', 'Lluvia débil'], ['rain', '🌧️', '비', 'Rain', '雨', 'Lluvia'],
    ['fog', '🌫️', '안개', 'Fog', '霧', 'Niebla'], ['cloudy', '☁️', '흐림', 'Cloudy', 'くもり', 'Nublado'], ['partlycloudy', '⛅', '구름 조금', 'Partly cloudy', '晴れ時々くもり', 'Parcialmente nublado'], ['fair', '🌤️', '대체로 맑음', 'Fair', 'おおむね晴れ', 'Mayormente despejado'], ['clearsky', '☀️', '맑음', 'Clear', '晴れ', 'Despejado']];
  const wsym = code => {
    if (!code) return ['🌡️', ''];
    const [base, part] = code.split('_'), night = part === 'night' || part === 'polartwilight';
    const w = SYM.find(x => base.startsWith(x[0]) || base.includes(x[0])) || ['', '🌡️', '', '', '', ''];
    const shower = base.includes('showers') && !base.includes('snow') && !base.includes('thunder');
    const text = KO ? w[2] + (shower ? ' 소나기' : '') : LANG === 'ja' ? (shower ? 'にわか雨' : w[4]) : LANG === 'es' ? (shower ? 'Chubascos' : w[5]) : shower ? w[3].replace(/rain|Rain/, 'showers').replace(/^showers/, 'Showers') : w[3];
    return [night && (base === 'clearsky' || base === 'fair') ? '🌙' : shower ? '🌦️' : w[1], text];
  };
  const wxKey = ci => Number.isFinite(ci.lat) && Number.isFinite(ci.lon) ? `${ci.lat.toFixed(2)},${ci.lon.toFixed(2)}` : '';
  let wxData = null, wxLoading = null;
  const loadWx = () => wxLoading || (wxLoading = fetch('weather.json').then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => (wxData = j)));
  const wxGet = k => wxData && wxData.w[k] || null;
  const deg = v => `${Math.round(v)}°`;
  const at = s => (Number.isFinite(s.lat) ? s : s.city); // 날씨 기준 위치: 장소 좌표가 있으면 장소, 없으면 도시
  const where = s => s.area ? `${s.country.flag} ${esc(s.area)}` : `${s.country.flag} ${esc(s.city.name)}, ${esc(s.country.name)}`;
  function wxChip(d) {
    const [ic, tx] = wsym(d.c.s);
    return `<span class="wx" title="${esc(tx)}">${ic} ${deg(d.c.t)}<small>${esc(tx)}</small></span>`;
  }
  const DOW = new Intl.DateTimeFormat(LOCALE, { weekday: KO || LANG === 'ja' ? 'long' : 'short', timeZone: 'UTC' });
  function wxPanel(d) {
    const c = d.c, [ic, tx] = wsym(c.s);
    const days = d.d.map((x, i) => {
      const [dic, dtx] = wsym(x.s);
      return `<li><b>${i ? DOW.format(new Date(x.date + 'T12:00:00Z')) : tr('오늘', 'Today', '今日', 'Hoy')}</b><span title="${esc(dtx)}">${dic}</span>
        <span>${deg(x.max)} <i>${deg(x.min)}</i></span>
        <small>${x.r ? tr(`강수 ${x.r}mm`, `${x.r} mm rain`, `雨 ${x.r}mm`, `${x.r} mm de lluvia`) : tr('비 소식 없음', 'No rain', '雨なし', 'Sin lluvia')}</small></li>`;
    }).join('');
    return `<div class="wx-now"><span class="wx-ic">${ic}</span><div><b>${deg(c.t)}</b><span>${esc(tx)}</span></div>
      <dl><div><dt>${tr('체감', 'Feels like', '体感', 'Sensación')}</dt><dd>${deg(c.a)}</dd></div><div><dt>${tr('바람', 'Wind', '風', 'Viento')}</dt><dd>${Math.round(c.w)}m/s</dd></div>
      <div><dt>${tr('습도', 'Humidity', '湿度', 'Humedad')}</dt><dd>${c.h}%</dd></div><div><dt>${tr('1시간 강수', 'Rain, 1 h', '1時間の雨量', 'Lluvia, 1 h')}</dt><dd>${c.p}mm</dd></div>
      ${d.sr ? `<div><dt>${tr('일출', 'Sunrise', '日の出', 'Amanecer')}</dt><dd>${d.sr}</dd></div><div><dt>${tr('일몰', 'Sunset', '日の入り', 'Atardecer')}</dt><dd>${d.ss}</dd></div>` : ''}</dl></div>
      <ul class="wx-days">${days}</ul>`;
  }
  // 화면의 자리표시(data-wx: 짧은 표시, data-wxp: 자세한 표시)를 채운다
  async function fillWx() {
    await loadWx();
    document.querySelectorAll('[data-wx]').forEach(e => { const d = wxGet(e.dataset.wx); if (d) e.innerHTML = wxChip(d); });
    document.querySelectorAll('[data-wxp]').forEach(e => { const d = wxGet(e.dataset.wxp); e.innerHTML = d ? wxPanel(d) : `<p class="wx-off">${tr('날씨 정보를 불러오지 못했습니다.', 'Weather is not available right now.', '現在、天気を取得できません。', 'El tiempo no está disponible ahora mismo.')}</p>`; });
  }
  const wxSlot = ci => wxKey(ci) ? `<span class="wx-slot" data-wx="${wxKey(ci)}"></span>` : '';
  const WX_CREDIT = `${tr('날씨', 'Weather', '天気', 'Tiempo')}: <a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> (CC BY 4.0)`;
  const wxBox = p => wxKey(p) ? `<section class="wxbox" aria-label="${esc(p.name)} ${tr('날씨', 'weather', '天気', 'tiempo')}"><h2>${tr(`${esc(p.name)} 날씨`, `Weather in ${esc(p.name)}`, `${esc(p.name)}の天気`, `El tiempo en ${esc(p.name)}`)}</h2><div data-wxp="${wxKey(p)}"><p class="wx-off">${tr('날씨를 불러오는 중…', 'Loading weather…', '天気を読み込み中…', 'Cargando el tiempo…')}</p></div><p class="credit">${WX_CREDIT}</p></section>` : '';

  /* ---------- 태양 고도 (도). 지금 볼 만한 곳을 고를 때 브라우저에서 바로 계산한다 ---------- */
  function sunAlt(lat, lon, ms) {
    const rad = Math.PI / 180, d = ms / 864e5 - 10957.5;
    const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
    const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const ha = ((18.697374558 + 24.06570982441908 * d) % 24) * 15 * rad + lon * rad - ra;
    return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
  }

  /* ---------- 지금 볼 만한 곳: 해 뜨는 곳 · 해 지는 곳 · 야경 ---------- */
  // 해 뜨고 지는 무렵: 태양 고도 -5°~7° (노을·블루아워 포함). 야경: -8° 아래이고 현지 18~23시.
  // 같은 도시는 한 곳만, 대표 카메라를 먼저.
  function nowPicks() {
    const now = Date.now(), rise = [], set = [], night = [];
    for (const s of all) {
      if (s.type === 'windy' || !Number.isFinite(s.city.lat)) continue;
      const a = sunAlt(s.city.lat, s.city.lon, now), b = sunAlt(s.city.lat, s.city.lon, now + 9e5);
      const h = +local(s.city.tz).t.slice(0, 2);
      const o = { s, a, h };
      if (a >= -5 && a <= 7) (b > a ? rise : set).push(o);
      else if (a < -8 && h >= 18 && h <= 23) night.push(o);
    }
    const star = o => (FEATURED.includes(o.s.video) ? 1 : 0);
    const pick = (arr, cost) => {
      const out = [], cities = new Set();
      for (const o of arr.sort((x, y) => cost(x) - cost(y))) {
        const k = o.s.country.id + '/' + o.s.city.id;
        if (cities.has(k)) continue;
        cities.add(k); out.push(o);
        if (out.length === 8) break;
      }
      return out;
    };
    return {
      rise: pick(rise, o => Math.abs(o.a - 1) - star(o) * 3),
      set: pick(set, o => Math.abs(o.a - 1) - star(o) * 3),
      night: pick(night, o => Math.abs(o.h - 20.5) - star(o)),
    };
  }
  function nowSection() {
    const p = nowPicks();
    const card = (o, lab) => `<a class="cam" href="${link(o.s)}">${tile(o.s, false)}
      <div class="meta"><b>${esc(o.s.name)}</b><span>${o.s.country.flag} ${esc(o.s.city.name)} · <em class="now-tag">${lab}</em></span></div></a>`;
    const row = (list, title, lab) => list.length ? `<div class="now-row"><h3>${title}</h3><div class="now-cards">${list.map(o => card(o, lab(o))).join('')}</div></div>` : '';
    const rows = row(p.set, tr('🌇 지금 해 지는 곳', '🌇 Sunset right now', '🌇 いま夕暮れ', '🌇 Atardeciendo ahora'), o => (o.a > 0 ? tr('해 지는 중', 'Sun going down', '日が沈むところ', 'El sol se pone') : tr('노을·블루아워', 'Dusk', '薄暮', 'Anochecer')))
      + row(p.rise, tr('🌅 지금 해 뜨는 곳', '🌅 Sunrise right now', '🌅 いま日の出', '🌅 Amaneciendo ahora'), o => (o.a < 0 ? tr('곧 해 뜸', 'Sunrise soon', 'まもなく日の出', 'Pronto amanece') : tr('해 뜨는 중', 'Sun coming up', '日が昇るところ', 'Sale el sol')))
      + row(p.night, tr('🌃 지금 야경이 좋은 곳', '🌃 Night views right now', '🌃 いま夜景', '🌃 Vistas nocturnas ahora'), () => tr('야경', 'Night view', '夜景', 'Vista nocturna'));
    if (!rows) return '';
    return `<section class="wrap sec" id="now"><div class="sec-h"><div><h2>${tr('지금 볼 만한 곳', 'Worth watching right now', 'いま見ごろの場所', 'Vale la pena verlo ahora')}</h2>
      <p>${tr('카메라마다 지금 해의 위치를 계산해, 해가 뜨고 지는 곳과 야경이 좋은 곳을 골랐습니다. 열 때마다 바뀝니다.',
        'We work out where the sun is at every cam and pick the places with a sunrise, a sunset or a night view at this very moment. It changes every time you look.', 'すべてのカメラについて太陽の位置を計算し、ちょうどいま日の出・夕暮れ・夜景が見られる場所を選んでいます。見るたびに変わります。', 'Calculamos dónde está el sol en cada cámara y elegimos los lugares con amanecer, atardecer o vista nocturna en este mismo momento. Cambia cada vez que entras.')}</p></div></div>
      ${rows}</section>`;
  }
  setInterval(() => { const n = $('now'); if (n) n.outerHTML = nowSection() || '<span id="now"></span>'; }, 300000);

  /* ---------- 보일까 지수: 후지산·타이베이 101 같은 명소가 오늘 보일지 ----------
     tools/weather-sync.mjs가 MET Norway 구름 예보(낮은·중간·높은 구름, 안개)로 앞으로 48시간 매시 점수를 만들어
     weather.json의 vis에 넣는다. 오로라는 NOAA SWPC의 Kp 예보를 함께 쓴다. -1은 밤(산) 또는 밝은 시간(오로라). */
  const vName = v => v.name[LANG] || v.name.en;
  const vPath = s => `${s.country.id}/${s.city.id}/${s.i}`;
  const vLev = x => (x == null ? 'na' : x < 0 ? 'dark' : x >= 65 ? 'hi' : x >= 35 ? 'mid' : 'lo');
  const vText = (l, v) => l === 'dark' ? (v.type === 'aurora' ? tr('밝은 시간', 'Too bright', '明るい時間', 'Demasiada luz') : tr('밤', 'Dark', '夜', 'De noche'))
    : { hi: tr('높음', 'Good', '高い', 'Alta'), mid: tr('보통', 'Fair', '普通', 'Media'), lo: tr('낮음', 'Poor', '低い', 'Baja'), na: tr('예보 없음', 'No forecast', '予報なし', 'Sin previsión') }[l];
  const vTz = v => { const [c, ci] = v.cams[0].split('/'); const C = data.countries.find(x => x.id === c); const CI = C && C.cities.find(x => x.id === ci); return (CI && CI.tz) || 'UTC'; };
  const hh = {};
  const hourIn = (ms, tz) => (hh[tz || ''] = hh[tz || ''] || new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false })).format(new Date(ms));
  const visGuide = v => `${GP}guide/visibility/${v.id}/`;
  function visState(v) {
    const d = wxData && wxData.vis && wxData.vis[v.id];
    if (!d) return null;
    const t0 = Date.parse(d.t0), i = Math.floor((Date.now() - t0) / 36e5);
    if (i < 0 || i >= d.s.length) return null;
    // 앞으로 24시간 중 가장 좋은 때: 최고점 기준으로 이어지는 시간대
    let best = -1;
    for (let j = i; j < Math.min(i + 24, d.s.length); j++) if (d.s[j] != null && d.s[j] > best) best = d.s[j];
    let win = null;
    if (best >= 0) {
      const thr = best >= 65 ? 65 : Math.max(best - 5, 0);
      let a = i; while (a < i + 24 && !(d.s[a] != null && d.s[a] >= thr)) a++;
      let b = a; while (b + 1 < Math.min(i + 24, d.s.length) && d.s[b + 1] != null && d.s[b + 1] >= thr) b++;
      win = { from: t0 + a * 36e5, to: t0 + (b + 1) * 36e5, lev: vLev(best) };
    }
    return { d, t0, i, now: d.s[i], win };
  }
  const visBar = (v, st, n = 48) => {
    const tz = vTz(v), cells = [];
    for (let j = st.i; j < Math.min(st.i + n, st.d.s.length); j++) {
      const ms = st.t0 + j * 36e5, l = vLev(st.d.s[j]), lt = hourIn(ms, tz);
      cells.push(`<i class="v-${l}${lt.startsWith('00') ? ' day0' : ''}" title="${tr('현지', 'Local', '現地', 'Hora local')} ${lt} · ${esc(vText(l, v))}${st.d.s[j] >= 0 ? ` (${st.d.s[j]})` : ''}"></i>`);
    }
    return `<div class="vbar" aria-hidden="true">${cells.join('')}</div>`;
  };
  const visWin = (v, st) => {
    if (!st.win) return tr('앞으로 24시간 동안 보기 어렵습니다', 'Unlikely in the next 24 hours', '24時間以内は見えにくい', 'Poco probable en las próximas 24 horas');
    const tz = vTz(v), w = st.win;
    const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const loc = `${hourIn(w.from, tz)}–${hourIn(w.to, tz)}`;
    const yl = mine ? `${hourIn(w.from, mine)}–${hourIn(w.to, mine)}` : loc;
    const you = yl !== loc ? ` · ${tr('내 시각', 'your time', 'あなたの時刻', 'tu hora')} ${yl}` : '';
    return `${tr('가장 좋은 때', 'Best', 'いちばん良い時間', 'Mejor momento')}: <b>${tr('현지', 'local', '現地', 'hora local')} ${loc}</b>${you} <span class="vbadge v-${w.lev}">${esc(vText(w.lev, v))}</span>`;
  };
  const VIS_CREDIT = v => `${tr('구름 예보', 'Cloud forecast', '雲の予報', 'Previsión de nubes')}: <a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> (CC BY 4.0)${v.type === 'aurora' ? ` · Kp: <a href="https://www.swpc.noaa.gov/" target="_blank" rel="noopener">NOAA SWPC</a>` : ''}`;
  function visCard(v) {
    const st = visState(v);
    if (!st) return '';
    const l = vLev(st.now), cam = v.cams.map(p => all.find(s => vPath(s) === p)).find(Boolean);
    return `<div class="vcard"><div class="vc-h"><b>${esc(vName(v))}</b><span class="vbadge v-${l}">${tr('지금', 'Now', 'いま', 'Ahora')} ${esc(vText(l, v))}</span></div>
      ${visBar(v, st, 24)}
      <p>${visWin(v, st)}</p>
      <p class="vc-links">${cam ? `<a href="${link(cam)}">${tr('라이브 보기', 'Watch live', 'ライブを見る', 'Ver en vivo')} →</a>` : ''}<a href="${visGuide(v)}">${tr('48시간 예보', '48-hour forecast', '48時間予報', 'Previsión de 48 horas')}</a></p></div>`;
  }
  function visHome() {
    const cards = views.map(visCard).filter(Boolean).slice(0, 6); // 나머지는 '전체 보기' 페이지에
    if (!cards.length) return '';
    return `<div class="sec-h"><div><h2>${tr('오늘 보일까?', 'Will it be visible today?', '今日は見える？', '¿Se verá hoy?')}</h2>
      <p>${tr('구름 예보로 계산한 명소별 \'보일 가능성\'입니다. 막대 한 칸이 한 시간이고, 초록일수록 잘 보입니다.',
        'How likely each landmark is to be visible, worked out from the cloud forecast. Each block is one hour; the greener, the clearer.', '名所ごとの見えやすさを雲の予報から計算しました。1マスが1時間で、緑が濃いほどよく見えます。', 'La probabilidad de ver cada lugar, calculada con la previsión de nubes. Cada bloque es una hora; cuanto más verde, más despejado.')}</p></div>
      <a class="btn" href="${KO ? 'ko/' : ''}guide/visibility/">${tr('전체 보기', 'See all', 'すべて見る', 'Ver todo')}</a></div>
      <div class="vgrid">${cards.join('')}</div><p class="credit">${VIS_CREDIT({ type: 'aurora' })}</p>`;
  }
  function visBox(v) {
    const st = visState(v);
    if (!st) return '';
    const l = vLev(st.now);
    return `<h2>${tr(`${esc(vName(v))}, 지금 보일까?`, `Can you see ${esc(vName(v))} right now?`, `${esc(vName(v))}はいま見える？`, `¿Se ve ${esc(vName(v))} ahora?`)} <span class="vbadge v-${l}">${esc(vText(l, v))}</span></h2>
      ${visBar(v, st, 48)}
      <p class="vlegend"><span><i class="v-hi"></i>${tr('높음', 'Good', '高い', 'Alta')}</span><span><i class="v-mid"></i>${tr('보통', 'Fair', '普通', 'Media')}</span><span><i class="v-lo"></i>${tr('낮음', 'Poor', '低い', 'Baja')}</span><span><i class="v-dark"></i>${esc(vText('dark', v))}</span><span>${tr('앞으로 48시간, 한 칸 = 1시간', 'Next 48 hours, one block = 1 hour', 'この先48時間、1マス = 1時間', 'Próximas 48 horas, cada bloque = 1 hora')}</span></p>
      <p>${visWin(v, st)}</p>
      <p class="vc-links"><a href="${visGuide(v)}">${tr('시간대별 예보와 보는 요령 →', 'Hourly forecast and tips →', '時間ごとの予報とコツ →', 'Previsión por horas y consejos →')}</a></p>
      <p class="credit">${VIS_CREDIT(v)}</p>`;
  }
  async function fillVis() {
    await loadWx();
    const h = $('vis-home');
    if (h) { const html = visHome(); h.innerHTML = html; h.hidden = !html; }
    document.querySelectorAll('[data-vis]').forEach(e => { const v = views.find(x => x.id === e.dataset.vis); const html = v ? visBox(v) : ''; e.innerHTML = html; e.hidden = !html; });
  }
  const visSlot = s => views.filter(v => v.cams.includes(vPath(s))).map(v => `<section class="wxbox visbox" data-vis="${v.id}" hidden></section>`).join('');

  /* ---------- 내 여행: 여행지와 날짜를 이 브라우저에만 저장(어디에도 전송하지 않음) ---------- */
  const trips = () => { try { return JSON.parse(localStorage.getItem('trips') || '[]').filter(t => t && t.c && t.ci && t.from); } catch { return []; } };
  const saveTrips = list => { try { localStorage.setItem('trips', JSON.stringify(list.slice(0, 8))); } catch {} };
  const tripPlace = t => { const c = data.countries.find(x => x.id === t.c); const ci = c && c.cities.find(x => x.id === t.ci); return ci ? { c, ci } : null; };
  const ymd = (ms, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
  const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
  const DATEF = new Intl.DateTimeFormat(LOCALE, { month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
  const dfmt = d => DATEF.format(new Date(d + 'T12:00:00Z'));
  // 시간대의 지금 UTC 오프셋(분)
  const tzOff = tz => {
    const now = new Date();
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(now).map(x => [x.type, x.value]));
    return Math.round((Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(now / 6e4) * 6e4) / 6e4);
  };
  function gapText(tz) {
    const m = tzOff(tz) + new Date().getTimezoneOffset();
    if (!m) return tr('내 시각과 같음', 'Same time as you', 'あなたと同じ時刻', 'Misma hora que tú');
    const a = Math.abs(m), h = Math.floor(a / 60), mm = a % 60;
    const len = KO ? `${h ? h + '시간' : ''}${mm ? ` ${mm}분` : ''}`.trim() : LANG === 'ja' ? `${h ? h + '時間' : ''}${mm ? `${mm}分` : ''}` : `${h ? h + ' h' : ''}${mm ? ` ${mm} min` : ''}`.trim();
    return m > 0 ? tr(`내 시각보다 ${len} 빠름`, `${len} ahead of you`, `あなたより${len}早い`, `${len} más que tú`) : tr(`내 시각보다 ${len} 늦음`, `${len} behind you`, `あなたより${len}遅い`, `${len} menos que tú`);
  }
  // 남은 날: 여행지 현지 날짜 기준
  function tripStatus(t, tz) {
    const today = ymd(Date.now(), tz), to = t.to || t.from;
    const d = dayDiff(today, t.from);
    if (d > 0) return { cls: 'soon', text: `D-${d}` };
    if (today <= to) return { cls: 'on', text: tr(`여행 중 · ${1 - d}일째`, `On the trip · day ${1 - d}`, `旅行中 · ${1 - d}日目`, `De viaje · día ${1 - d}`) };
    return { cls: 'past', text: tr('지난 여행', 'Past trip', '終了した旅行', 'Viaje pasado') };
  }
  function tripWx(d, t) {
    const to = t.to || t.from, last = d.d[d.d.length - 1].date;
    const days = d.d.map((x, i) => {
      const [ic, tx] = wsym(x.s), inT = x.date >= t.from && x.date <= to;
      return `<li class="${inT ? 'in' : ''}"><b>${i ? DOW.format(new Date(x.date + 'T12:00:00Z')) : tr('오늘', 'Today', '今日', 'Hoy')}</b><span title="${esc(tx)}">${ic}</span>
        <span>${deg(x.max)} <i>${deg(x.min)}</i></span><small>${inT ? tr('여행 날', 'Trip day', '旅行日', 'Día de viaje') : x.r ? tr(`강수 ${x.r}mm`, `${x.r} mm rain`, `雨 ${x.r}mm`, `${x.r} mm de lluvia`) : tr('비 소식 없음', 'No rain', '雨なし', 'Sin lluvia')}</small></li>`;
    }).join('');
    const note = t.from > last ? tr(`여행 날짜의 예보는 출발 약 4일 전부터 나옵니다. 지금은 현재 날씨와 앞으로 4일 예보입니다.`, `Forecasts for your dates appear about four days before you leave. For now this is the current weather and the next four days.`, `旅行日の予報は出発の約4日前から表示されます。いまは現在の天気と、この先4日間の予報です。`, `La previsión para tus fechas aparece unos cuatro días antes de salir. Por ahora es el tiempo actual y los próximos cuatro días.`)
      : tr('테두리 친 날이 여행 날입니다.', 'Outlined days are your trip days.', '枠で囲まれた日が旅行日です。', 'Los días con borde son los de tu viaje.');
    const [ic, tx] = wsym(d.c.s);
    return `<div class="t-now"><span class="wx-ic">${ic}</span><b>${deg(d.c.t)}</b><span>${esc(tx)} · ${tr('체감', 'feels like', '体感', 'sensación')} ${deg(d.c.a)}</span></div>
      <ul class="wx-days">${days}</ul><p class="t-note">${note}</p>`;
  }
  // 탭: 개요 · 코스 · 숙소 · 준비물 (trip-guide.json: 숙소 지역·2일 코스·나라별 플러그/통화)
  const tripTab = {};
  const L2 = o => (o ? o[LANG] || o.en || '' : '');
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  function stayUrl(q, t) {
    const u = new URL(tripUrl('stay', q) || 'https://www.booking.com/searchresults.html');
    const to = t.to && t.to > t.from ? t.to : addDays(t.from, 1);
    u.searchParams.set('checkin', t.from); u.searchParams.set('checkout', to);
    return u.href;
  }
  function tabOverview(t, c, ci) {
    const d = wxGet(wxKey(ci)), vs = views.filter(v => v.cams.some(p => p.startsWith(`${c.id}/${ci.id}/`)));
    return `<dl class="t-facts"><div><dt>${tr('현지 시각', 'Local time', '現地時刻', 'Hora local')}</dt><dd><b data-tz="${esc(ci.tz)}" data-big="1">${local(ci.tz).t}</b></dd></div>
        <div><dt>${tr('시차', 'Time difference', '時差', 'Diferencia horaria')}</dt><dd>${gapText(ci.tz)}</dd></div>
        ${d && d.sr ? `<div><dt>${tr('오늘 일출 · 일몰', 'Sunrise · sunset today', '今日の日の出 · 日の入り', 'Amanecer · atardecer de hoy')}</dt><dd>${d.sr} · ${d.ss}</dd></div>` : ''}</dl>
      <section class="t-sec"><h3>${tr('날씨', 'Weather', '天気', 'Tiempo')}</h3>${d ? tripWx(d, t) : `<p class="wx-off">${wxData ? tr('날씨 정보가 없습니다.', 'No weather for this place.', 'この場所の天気はありません。', 'No hay datos del tiempo para este lugar.') : tr('날씨를 불러오는 중…', 'Loading weather…', '天気を読み込み中…', 'Cargando el tiempo…')}</p>`}</section>
      ${vs.length && wxData ? `<section class="t-sec"><h3>${tr('오늘 보일까?', 'Visible today?', '今日は見える？', '¿Se verá hoy?')}</h3><div class="vgrid">${vs.map(visCard).join('')}</div></section>` : ''}
      <section class="t-sec"><h3>${tr(`지금 ${esc(ci.name)} 모습`, `${esc(ci.name)} right now`, `いまの${esc(ci.name)}`, `${esc(ci.name)} ahora mismo`)}</h3>
        <div class="cams">${ci.spots.slice(0, 4).map(camCard).join('')}</div>
        ${ci.spots.length > 4 ? `<p class="vc-links"><a href="#${c.id}/${ci.id}">${tr(`카메라 ${ci.spots.length}대 모두 보기 →`, `See all ${ci.spots.length} cams →`, `カメラ${ci.spots.length}台をすべて見る →`, `Ver las ${ci.spots.length} cámaras →`)}</a></p>` : ''}</section>`;
  }
  const SLOT = { am: ['🌤️', '오전', 'Morning', '午前', 'Mañana'], pm: ['☀️', '오후', 'Afternoon', '午後', 'Tarde'], sunset: ['🌇', '해 질 녘', 'Sunset', '夕暮れ', 'Atardecer'], night: ['🌃', '밤', 'Evening', '夜', 'Noche'] };
  function tabCourse(t, c, ci) {
    const g = tripGuide && tripGuide.cities[`${c.id}/${ci.id}`], n = dayDiff(t.from, t.to || t.from) + 1;
    const d = wxGet(wxKey(ci));
    const tours = (tripLinks(ci.spots[0]) || []).filter(l => !/booking/i.test(l.site));
    const tourBtns = tours.length ? `<p class="t-actions">${tours.map(l => `<a class="btn" href="${esc(l.href)}" target="_blank" rel="${relAff()}">${esc(l.label)}<small>${esc(l.site)}</small></a>`).join('')}</p>` : '';
    if (!g) return `<p class="t-note">${tr(`${esc(ci.name)}에서는 카메라가 있는 명소부터 둘러보세요.`, `In ${esc(ci.name)}, start with the landmarks that have cams.`, `${esc(ci.name)}では、カメラのある名所から回ってみましょう。`, `En ${esc(ci.name)}, empieza por los lugares que tienen cámara.`)}</p>
      <ol class="t-steps">${ci.spots.filter(x => x.type !== 'windy').map(x => `<li><span class="t-slot">📍</span><div><p>${esc(x.name)}</p><a href="${link(x)}">${tr('지금 모습 보기', 'See it now', 'いまの様子を見る', 'Verlo ahora')} ▶</a></div></li>`).join('')}</ol>
      ${c.snap ? '' : `<p class="vc-links"><a href="${KO ? 'ko/' : ''}guide/${c.id}/">${tr(`${esc(c.name)} 여행 안내 읽기 →`, `Read the ${esc(c.name)} guide →`, `${esc(c.name)}のガイドを読む →`, `Leer la guía de ${esc(c.name)} →`)}</a></p>`}${tourBtns}`;
    const days = g.days.slice(0, Math.max(1, n));
    return `${days.map((day, i) => `<section class="t-day"><h3>${tr(`${i + 1}일째`, `Day ${i + 1}`, `${i + 1}日目`, `Día ${i + 1}`)}${n > 1 ? ` <small>${dfmt(addDays(t.from, i))}</small>` : ''}</h3>
      <ol class="t-steps">${day.map(st => { const [ic, ko, en, ja, es] = SLOT[st.t] || SLOT.am; const cam = st.c != null && ci.spots[st.c];
        return `<li><span class="t-slot">${ic}<small>${tr(ko, en, ja, es)}${st.t === 'sunset' && d && d.ss ? `<br>${tr('일몰', 'sunset', '日没', 'atardecer')} ${d.ss}` : ''}</small></span><div><p>${esc(L2(st))}</p>${cam ? `<a href="${link(cam)}">${tr('지금 모습 보기', 'See it now', 'いまの様子を見る', 'Verlo ahora')} ▶</a>` : ''}</div></li>`; }).join('')}</ol></section>`).join('')}
      ${n > g.days.length && g.daytrips ? `<section class="t-day"><h3>${tr('남은 날에는: 당일치기', 'More days: day trips', '日数に余裕があれば：日帰り', 'Si tienes más días: excursiones')}</h3><ul class="t-trips">${g.daytrips.map(x => `<li>${x.h ? `<a href="${x.h}">${esc(L2(x))} →</a>` : esc(L2(x))}</li>`).join('')}</ul></section>` : ''}
      <p class="t-note">${tr('일몰 시각은 오늘 기준이며 여행 날에는 조금 다를 수 있습니다. 예약이 필요한 곳은 미리 확인하세요.', 'Sunset times are for today and shift slightly by your travel dates. Check ahead for places that need booking.', '日没時刻は今日のもので、旅行日によって少しずれます。予約が必要な場所は事前に確認してください。', 'La hora del atardecer es la de hoy y cambia un poco según tus fechas. Revisa con antelación los lugares que necesitan reserva.')}</p>${tourBtns}`;
  }
  function tabStay(t, c, ci) {
    const g = tripGuide && tripGuide.cities[`${c.id}/${ci.id}`];
    const areas = g ? g.stay : [{ area: { ko: `${ci.name} 시내`, en: `Central ${ci.name}`, ja: `${ci.name}中心部`, es: `Centro de ${ci.name}` }, q: KO ? (ci.alt || ci.name) : LANG === 'en' ? ci.name : (ci.en || ci.name), for: { ko: '도시 중심부에서 찾아보세요.', en: 'Search around the city centre.', ja: '街の中心部で探してみましょう。', es: 'Busca en el centro de la ciudad.' } }];
    return `<p class="t-note" style="margin:0 0 12px">${tr('특정 호텔을 광고하지 않고, 머물기 좋은 지역을 추천합니다. 여행 날짜를 넣은 검색으로 바로 연결되니 가격과 후기를 비교해 고르세요.', 'We recommend areas, not specific hotels. Each button opens a search with your dates already filled in, so you can compare prices and reviews.', '特定のホテルではなく、エリアをおすすめしています。ボタンを押すと旅行日が入った状態で検索が開くので、料金や口コミを比べられます。', 'Recomendamos zonas, no hoteles concretos. Cada botón abre una búsqueda con tus fechas ya puestas, para comparar precios y opiniones.')}</p>
      <div class="t-areas">${areas.map((a, i) => `<div class="t-area"><b>${i === 0 && g ? `<span class="t-pick">${tr('추천', 'Top pick', 'イチオシ', 'La mejor opción')}</span>` : ''}${esc(L2(a.area))}</b><p>${esc(L2(a.for))}</p>
        <a class="btn" href="${esc(stayUrl(a.q, t))}" target="_blank" rel="${relAff()}">${tr('이 지역 숙소 보기', 'See places to stay', 'このエリアの宿を見る', 'Ver alojamientos')}<small>Booking.com · ${dfmt(t.from)}${t.to && t.to !== t.from ? `–${dfmt(t.to)}` : ''}</small></a></div>`).join('')}</div>
      <p class="credit">${affOn() ? disclosure() : tr('예약 사이트로 이동합니다.', 'Opens a booking site.', '予約サイトが開きます。', 'Abre una web de reservas.')}</p>`;
  }
  // 준비물: 나라 정보 + 여행 날 예보(없으면 지금 예보)로 옷차림을 고른다. 체크 상태는 이 브라우저에만.
  const checks = id => { try { return new Set(JSON.parse(localStorage.getItem('tc:' + id) || '[]')); } catch { return new Set(); } };
  function tabPack(t, c, ci) {
    const info = tripGuide && tripGuide.countries[c.id], d = wxGet(wxKey(ci)), done = checks(t.id);
    const home = (KO && c.id === 'korea') || (LANG === 'ja' && c.id === 'japan');
    const to = t.to || t.from;
    let wxLine = '', wear = [];
    if (d) {
      const inTrip = d.d.filter(x => x.date >= t.from && x.date <= to), use = inTrip.length ? inTrip : d.d;
      const hi = Math.max(...use.map(x => x.max)), lo = Math.min(...use.map(x => x.min)), rain = use.reduce((a, x) => a + (x.r || 0), 0), snow = use.reduce((a, x) => a + (x.sn || 0), 0);
      wxLine = `${inTrip.length ? tr('여행 날 예보', 'Forecast for your dates', '旅行日の予報', 'Previsión para tus fechas') : tr('지금 예보(앞으로 4일)', 'Current 4-day forecast', '現在の4日間予報', 'Previsión actual de 4 días')}: ${tr('최저', 'low', '最低', 'mín.')} ${deg(lo)} · ${tr('최고', 'high', '最高', 'máx.')} ${deg(hi)}${rain >= 1 ? ` · ${tr('비', 'rain', '雨', 'lluvia')} ${Math.round(rain)}mm` : ''}`
        + (inTrip.length ? '' : ` — ${tr('출발 약 4일 전부터 여행 날짜 예보로 바뀝니다.', 'switches to your dates about four days before you leave.', '出発の約4日前から旅行日の予報に切り替わります。', 'pasa a tus fechas unos cuatro días antes de salir.')}`);
      if (hi >= 28) wear.push(['hot', tr('반팔·통풍 잘 되는 옷', 'Light, breathable clothes', '通気性のよい薄手の服', 'Ropa ligera y transpirable')], ['sun', tr('선크림·모자·선글라스', 'Sunscreen, hat and sunglasses', '日焼け止め、帽子、サングラス', 'Protector solar, gorra y gafas de sol')], ['water', tr('물병', 'A water bottle', '水筒', 'Una botella de agua')]);
      else if (hi >= 20) wear.push(['mild', tr('얇은 긴팔·반팔', 'T-shirts and light long sleeves', 'Tシャツと薄手の長袖', 'Camisetas y manga larga ligera')]);
      if (lo <= -3) wear.push(['freeze', tr('두꺼운 패딩', 'A heavy down coat', '厚手のダウンコート', 'Un abrigo de plumas grueso')], ['acc', tr('장갑·목도리·털모자', 'Gloves, scarf and a warm hat', '手袋、マフラー、暖かい帽子', 'Guantes, bufanda y gorro de abrigo')], ['pack', tr('핫팩', 'Hand warmers', 'カイロ', 'Calentadores de manos')]);
      else if (lo < 5) wear.push(['cold', tr('코트나 두꺼운 재킷, 니트', 'A coat or warm jacket and a sweater', 'コートか暖かい上着とセーター', 'Un abrigo o chaqueta de abrigo y un jersey')], ['acc', tr('장갑·목도리', 'Gloves and a scarf', '手袋とマフラー', 'Guantes y bufanda')]);
      else if (lo < 10) wear.push(['cold', tr('코트나 두꺼운 재킷, 니트', 'A coat or warm jacket and a sweater', 'コートか暖かい上着とセーター', 'Un abrigo o chaqueta de abrigo y un jersey')]);
      else if (lo < 20) wear.push(['cool', tr('가벼운 겉옷(카디건·바람막이)', 'A light jacket or cardigan', '薄手の上着かカーディガン', 'Una chaqueta ligera o una rebeca')]);
      if (rain >= 1) wear.push(['rain', tr('접이식 우산·방수 신발', 'A folding umbrella and waterproof shoes', '折りたたみ傘と防水の靴', 'Un paraguas plegable y calzado impermeable')]);
      if (snow >= 1) wear.push(['snow', tr('미끄럼 방지 신발', 'Shoes with good grip for snow and ice', '雪道や凍結路で滑りにくい靴', 'Calzado con buen agarre para nieve y hielo')]);
    }
    const groups = [
      [tr('서류와 돈', 'Documents & money', '書類・お金', 'Documentos y dinero'), [
        home ? ['id', tr('신분증', 'ID card', '身分証明書', 'Documento de identidad')] : ['passport', tr('여권(남은 유효기간 확인)', 'Passport (check the expiry date)', 'パスポート（有効期限を確認）', 'Pasaporte (revisa la caducidad)')],
        ['booking', tr('항공권·숙소 예약 확인', 'Flight and hotel confirmations', '航空券とホテルの予約確認書', 'Confirmaciones de vuelo y hotel')],
        home ? null : ['ins', tr('여행자 보험', 'Travel insurance', '海外旅行保険', 'Seguro de viaje')],
        home ? null : ['card', tr(`해외 결제 카드와 약간의 현지 돈${info ? ` (${info.cur.ko})` : ''}`, `A card that works abroad and some local cash${info ? ` (${info.cur.en})` : ''}`, `海外で使えるカードと少しの現地通貨${info ? `（${info.cur.ja || info.cur.en}）` : ''}`, `Una tarjeta que funcione en el extranjero y algo de efectivo local${info ? ` (${info.cur.es || info.cur.en})` : ''}`)],
      ]],
      [tr('전자기기', 'Electronics', '電子機器', 'Electrónica'), [
        ['charger', tr('휴대폰 충전기·보조배터리', 'Phone charger and power bank', 'スマホの充電器とモバイルバッテリー', 'Cargador del móvil y batería externa')],
        home ? null : ['adapter', info ? `${tr('어댑터', 'Adapter', '変換プラグ', 'Adaptador')}: ${tr(`${info.plug}형 · ${info.volt}`, `type ${info.plug} · ${info.volt}`, `${info.plug}タイプ · ${info.volt}`, `tipo ${info.plug} · ${info.volt}`)}` : tr('여행용 어댑터', 'Travel adapter', '変換プラグ', 'Adaptador de viaje'), info ? L2(info.adapter) : ''],
        home ? null : ['data', tr('데이터(eSIM·유심·로밍)', 'Mobile data (eSIM, SIM or roaming)', 'モバイルデータ（eSIM、SIM、ローミング）', 'Datos móviles (eSIM, SIM o roaming)')],
      ]],
      [tr('옷차림', 'Clothing', '服', 'Ropa'), wear.length ? wear : [['layers', tr('겹쳐 입을 옷', 'Layers you can add or remove', '脱ぎ着しやすい重ね着', 'Capas que puedas poner y quitar')]]],
      [tr('그 밖에', 'Also', 'そのほか', 'Además'), [['meds', tr('상비약(소화제·진통제·밴드)', 'Basic medicines and plasters', '常備薬と絆創膏', 'Medicinas básicas y tiritas')], ['shoes', tr('오래 걸어도 편한 신발', 'Comfortable walking shoes', '歩きやすい靴', 'Calzado cómodo para caminar')], ['bag', tr('작은 가방(소지품 보관)', 'A small bag for daily essentials', '身の回り品を入れる小さなバッグ', 'Una bolsa pequeña para lo de cada día')]]],
    ];
    const items = groups.map(([h, list]) => [h, list.filter(Boolean)]);
    const total = items.reduce((a, [, l]) => a + l.length, 0), got = items.reduce((a, [, l]) => a + l.filter(x => done.has(x[0])).length, 0);
    return `${wxLine ? `<p class="t-wxline">${wxLine}</p>` : ''}
      <p class="t-prog"><span style="width:${total ? Math.round(got / total * 100) : 0}%"></span></p><p class="t-note" style="margin-top:6px">${tr(`${total}개 중 ${got}개 챙김`, `${got} of ${total} packed`, `${total}個中${got}個 準備済み`, `${got} de ${total} preparados`)}</p>
      ${items.map(([h, list]) => `<section class="t-sec"><h3>${h}</h3><ul class="t-check">${list.map(([k, label, note]) => `<li><label><input type="checkbox" data-tc="${esc(t.id)}" value="${k}"${done.has(k) ? ' checked' : ''}><span>${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}</span></label></li>`).join('')}</ul></section>`).join('')}
      ${info && L2(info.pay) ? `<p class="t-tip">💡 ${esc(L2(info.pay))}</p>` : ''}
      ${mon && mon.partners && (mon.partners.gear || mon.partners.esim) ? `<div class="t-actions">${mon.partners.gear ? `<a class="btn" href="${esc(mon.partners.gear.url)}" target="_blank" rel="${relAff()}">${tr('어댑터·여행용품 보기', 'Travel adapters & gear', '変換プラグ・旅行用品', 'Adaptadores y accesorios')}<small>AliExpress</small></a>` : ''}${mon.partners.esim ? `<a class="btn" href="${esc(mon.partners.esim.url)}" target="_blank" rel="${relAff()}">${tr('해외 데이터 eSIM 보기', 'Travel data eSIM', '海外データeSIM', 'eSIM de datos')}<small>Yesim</small></a>` : ''}</div><p class="credit">${affOn() ? disclosure() : ''}</p>` : ''}`;
  }
  const TABS = [['over', '개요', 'Overview', '概要', 'Resumen'], ['course', '추천 코스', 'Itinerary', 'おすすめコース', 'Itinerario'], ['stay', '숙소', 'Where to stay', '宿泊エリア', 'Dónde alojarse'], ['pack', '준비물', 'Packing', '持ち物', 'Equipaje']];
  function tripCard(t) {
    const pl = tripPlace(t);
    if (!pl) return '';
    const { c, ci } = pl, st = tripStatus(t, ci.tz), to = t.to || t.from, n = dayDiff(t.from, to) + 1;
    const tab = tripTab[t.id] || 'over';
    const body = tab === 'course' ? tabCourse(t, c, ci) : tab === 'stay' ? tabStay(t, c, ci) : tab === 'pack' ? tabPack(t, c, ci) : tabOverview(t, c, ci);
    return `<article class="tcard" id="trip-${esc(t.id)}">
      <div class="t-head"><div><h2>${c.flag} ${esc(ci.name)}<small>${esc(c.name)}</small></h2>
        <p>${dfmt(t.from)}${to !== t.from ? ` – ${dfmt(to)}` : ''} · ${tr(`${n}일`, `${n} day${n > 1 ? 's' : ''}`, `${n}日間`, `${n} ${n > 1 ? 'días' : 'día'}`)}</p></div>
        <span class="t-badge ${st.cls}">${st.text}</span></div>
      <div class="t-tabs" role="tablist">${TABS.map(([k, ko, en, ja, es]) => `<button type="button" role="tab" aria-selected="${k === tab}" data-ttab="${esc(t.id)}:${k}">${tr(ko, en, ja, es)}</button>`).join('')}</div>
      <div class="t-body">${body}</div>
      <p class="vc-links t-foot">${c.snap ? '' : `<a href="${KO ? 'ko/' : ''}guide/${c.id}/">${tr(`${esc(c.name)} 여행 안내`, `${esc(c.name)} guide`, `${esc(c.name)}ガイド`, `Guía de ${esc(c.name)}`)}</a>`}<button type="button" class="t-del" data-trip-del="${esc(t.id)}">${tr('이 여행 지우기', 'Remove this trip', 'この旅行を削除', 'Eliminar este viaje')}</button></p>
    </article>`;
  }
  function tripForm(pre) {
    const cs = [...data.countries].sort((a, b) => a.name.localeCompare(b.name, LOCALE));
    const c0 = (pre && data.countries.find(x => x.id === pre.c)) || null;
    const today = ymd(Date.now(), Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    return `<form class="tform" id="trip-form"><h2>${tr('여행 추가', 'Add a trip', '旅行を追加', 'Añadir un viaje')}</h2>
      <div class="tf-row"><label>${tr('나라', 'Country', '国', 'País')}<select id="t-c" required><option value="">${tr('나라 고르기', 'Choose a country', '国を選択', 'Elige un país')}</option>
        ${cs.map(c => `<option value="${c.id}"${c === c0 ? ' selected' : ''}>${c.flag} ${esc(c.name)}</option>`).join('')}</select></label>
      <label>${tr('도시', 'City', '都市', 'Ciudad')}<select id="t-ci" required>${cityOpts(c0, pre && pre.ci)}</select></label></div>
      <div class="tf-row"><label>${tr('출발', 'From', '出発日', 'Desde')}<input type="date" id="t-from" required min="${today}"></label>
      <label>${tr('돌아오는 날', 'To', '帰着日', 'Hasta')}<input type="date" id="t-to" min="${today}"></label></div>
      <button type="submit" class="btn">${tr('저장', 'Save', '保存', 'Guardar')}</button>
      <p class="t-note">${tr('여행 정보는 이 브라우저에만 저장되고 어디에도 보내지 않습니다.', 'Your trips are stored only in this browser and never sent anywhere.', '旅行の情報はこのブラウザにだけ保存され、どこにも送信されません。', 'Tus viajes se guardan solo en este navegador y no se envían a ningún sitio.')}</p></form>`;
  }
  const cityOpts = (c, sel) => c ? c.cities.map(ci => `<option value="${ci.id}"${ci.id === sel ? ' selected' : ''}>${esc(ci.name)}</option>`).join('') : `<option value="">${tr('먼저 나라를 고르세요', 'Choose a country first', '先に国を選んでください', 'Elige primero un país')}</option>`;
  function tripView(pre) {
    const list = trips().sort((a, b) => (a.from < b.from ? -1 : 1));
    const live = list.filter(t => tripPlace(t) && tripStatus(t, tripPlace(t).ci.tz).cls !== 'past'), past = list.filter(t => !live.includes(t));
    return `<section class="wrap">
      ${crumb([[tr('내 여행', 'My trips', 'マイ旅行', 'Mis viajes')]])}
      <div class="c-head"><div><h1>${tr('내 여행', 'My trips', 'マイ旅行', 'Mis viajes')}</h1><p>${tr('여행지와 날짜를 넣어 두면 남은 날, 시차, 날씨, 라이브 카메라를 한 화면에서 볼 수 있습니다.', 'Add where and when you are going, and see the countdown, time difference, weather and live cams on one screen.', '行き先と日程を入れると、出発までの日数、時差、天気、ライブカメラをひとつの画面で確認できます。', 'Añade adónde y cuándo vas, y verás la cuenta atrás, la diferencia horaria, el tiempo y las cámaras en vivo en una sola pantalla.')}</p></div></div>
      ${pre || !list.length ? tripForm(pre) : `<p><a class="btn" href="#trip/new">${tr('+ 여행 추가', '+ Add a trip', '+ 旅行を追加', '+ Añadir un viaje')}</a></p>`}
      ${live.map(tripCard).join('')}
      ${past.length ? `<h2 class="t-past">${tr('지난 여행', 'Past trips', '終了した旅行', 'Viajes pasados')}</h2>${past.map(tripCard).join('')}` : ''}
    </section>`;
  }
  function tripStrip() {
    const list = trips().filter(t => tripPlace(t) && tripStatus(t, tripPlace(t).ci.tz).cls !== 'past').sort((a, b) => (a.from < b.from ? -1 : 1)).slice(0, 3);
    if (!list.length) return `<section class="wrap"><a class="tcta" href="#trip/new"><b>${tr('✈️ 여행 계획이 있나요?', '✈️ Planning a trip?', '✈️ 旅行の予定がありますか？', '✈️ ¿Planeas un viaje?')}</b>
      <span>${tr('여행지와 날짜를 넣어 두면 남은 날, 시차, 날씨, 라이브 카메라를 한 화면에서 볼 수 있어요.', 'Add where and when, and get the countdown, time difference, weather and live cams on one screen.', '行き先と日程を入れれば、出発までの日数、時差、天気、ライブカメラをひとつの画面で。', 'Añade adónde y cuándo, y tendrás la cuenta atrás, la diferencia horaria, el tiempo y las cámaras en una sola pantalla.')}</span><em>${tr('내 여행 만들기 →', 'Add a trip →', '旅行を追加 →', 'Añadir un viaje →')}</em></a></section>`;
    return `<section class="wrap sec"><div class="sec-h"><div><h2>${tr('내 여행', 'My trips', 'マイ旅行', 'Mis viajes')}</h2></div><a class="btn" href="#trip">${tr('자세히', 'Open', '開く', 'Abrir')}</a></div>
      <div class="tstrip">${list.map(t => { const { c, ci } = tripPlace(t), st = tripStatus(t, ci.tz);
        return `<a class="tmini" href="#trip"><span class="t-badge ${st.cls}">${st.text}</span><b>${c.flag} ${esc(ci.name)}</b><span>${dfmt(t.from)}</span>${wxSlot(ci)}${clock(ci.tz)}</a>`; }).join('')}</div></section>`;
  }
  function routeTrip() {
    const [, a, c, ci] = decodeURIComponent(location.hash.slice(1)).split('/');
    const pre = a === 'new' ? { c, ci } : null;
    const draw = () => { $('view').innerHTML = tripView(pre); };
    draw();
    document.title = `${tr('내 여행', 'My trips', 'マイ旅行', 'Mis viajes')} — ${SITE}`;
    if (!wxData) loadWx().then(() => { if (location.hash.startsWith('#trip') && !document.activeElement?.closest('#trip-form')) draw(); });
    fillWx([]);
    scrollTo(0, 0);
  }
  const addTripLink = (c, ci) => `<a class="tadd" href="#trip/new/${c.id}/${ci.id}">${tr('＋ 내 여행에 추가', '＋ Add to my trips', '＋ マイ旅行に追加', '＋ Añadir a Mis viajes')}</a>`;

  /* ---------- 즐겨찾기 (이 브라우저에만 저장, 어디에도 전송하지 않음) ---------- */
  const sid = s => s.type === 'windy' ? 'w:' + s.windy : s.video;
  const favs = () => { try { return JSON.parse(localStorage.getItem('fav') || '[]'); } catch { return []; } };
  const isFav = s => favs().includes(sid(s));
  function toggleFav(s) {
    const f = favs(), id = sid(s);
    const next = f.includes(id) ? f.filter(x => x !== id) : [id, ...f].slice(0, 50);
    try { localStorage.setItem('fav', JSON.stringify(next)); } catch {}
    return next.includes(id);
  }
  const favText = on => (on ? tr('★ 즐겨찾기됨', '★ Saved', '★ 保存済み', '★ Guardada') : tr('☆ 즐겨찾기', '☆ Save', '☆ 保存', '☆ Guardar'));
  const favBtn = s => `<button type="button" id="fav" aria-pressed="${isFav(s)}">${favText(isFav(s))}</button>`;
  const shareBtn = `<button type="button" id="share">${tr('공유', 'Share', '共有', 'Compartir')}</button>`;

  /* ---------- 공통 조각 ---------- */
  const badge = s => s.type === 'windy' ? `<span class="live snap">${tr('타임랩스', 'Timelapse', 'タイムラプス', 'Timelapse')}</span>` : '<span class="live">LIVE</span>';
  const CREDIT = 'Webcams provided by <a href="https://www.windy.com/" target="_blank" rel="noopener">windy.com</a> &mdash; <a href="https://www.windy.com/webcams/add" target="_blank" rel="noopener">add a webcam</a>';
  const tile = (s, sub = true) => `<span class="tile">${img(s)}${badge(s)}
    ${clock(s.city.tz)}<span class="ov"><b>${esc(s.name)}${sub ? `<small>${s.country.flag} ${esc(s.city.name)}, ${esc(s.country.name)}</small>` : ''}</b></span></span>`;
  const camCard = s => `<a class="cam" href="${link(s)}">${tile(s, false)}
    <div class="meta"><b>${esc(s.name)}</b><span>${esc(s.channel)}<em class="kind">${esc(s.kind)}</em></span></div></a>`;
  const crumb = parts => `<nav class="crumb" aria-label="${tr('위치', 'Breadcrumb', '現在地', 'Ruta de navegación')}"><a href="#">${tr('홈', 'Home', 'ホーム', 'Inicio')}</a>${parts.map(([t, h]) => `<i>/</i>${h ? `<a href="${h}">${esc(t)}</a>` : `<span>${esc(t)}</span>`}`).join('')}</nav>`;

  /* ---------- 화면: 홈 ---------- */
  function home() {
    const feat = FEATURED.map(v => all.find(s => s.video === v)).filter(Boolean);
    const cities = data.countries.reduce((n, c) => n + c.cities.length, 0);
    const snaps = all.filter(s => s.type === 'windy').length;
    return `<section class="wrap hero"><div class="hero-grid">
      <div class="h-text">
        <h1>${tr('세계의 <em>지금</em>을 봅니다', 'See the world <em>right now</em>', '世界の<em>いま</em>を見よう', 'Mira el mundo <em>ahora mismo</em>')}</h1>
        <p class="lead">${tr('지도에서 나라를 누르면 그곳 관광지의 공식 라이브 카메라를 바로 볼 수 있습니다. 날씨, 붐비는 정도, 낮과 밤까지 지금 모습 그대로입니다.',
          'Pick a country on the map and watch official live cams from its landmarks — the weather, the crowds, day or night, exactly as it is now.', '地図で国を選ぶと、その国の名所の公式ライブカメラがすぐに見られます。天気も人出も、昼か夜かも、いまそのままの姿です。', 'Elige un país en el mapa y mira las cámaras oficiales en vivo de sus lugares famosos: el tiempo, la gente, de día o de noche, tal como está ahora.')}</p>
      </div>
      <div class="mapbox">
        <div class="map" id="map" aria-label="${tr('세계지도', 'World map', '世界地図', 'Mapa del mundo')}"><p class="map-wait">${tr('지도를 불러오는 중…', 'Loading map…', '地図を読み込み中…', 'Cargando el mapa…')}</p></div>
        <div class="maptip" id="maptip" hidden></div>
        <div class="zoom" role="group" aria-label="${tr('지도 확대', 'Map zoom', '地図の拡大縮小', 'Zoom del mapa')}"><button type="button" data-zoom="in" aria-label="${tr('확대', 'Zoom in', '拡大', 'Acercar')}">+</button><button type="button" data-zoom="out" aria-label="${tr('축소', 'Zoom out', '縮小', 'Alejar')}">−</button><button type="button" data-zoom="reset" aria-label="${tr('처음 크기로', 'Reset zoom', '元に戻す', 'Restablecer zoom')}" title="${tr('처음 크기로', 'Reset zoom', '元に戻す', 'Restablecer zoom')}">⟲</button></div>
        <p class="map-cap"><span><i class="dot"></i>${tr('라이브 카메라', 'Live cams', 'ライブカメラ', 'Cámaras en vivo')}${snaps ? ` &nbsp;<i class="dot snap"></i>${tr('타임랩스만 있는 곳', 'Timelapse only', 'タイムラプスのみ', 'Solo timelapse')}` : ''}</span><span>${tr(
          `<b>${data.countries.length}</b>개 나라·지역 · <b>${cities}</b>개 도시 · 라이브 <b>${all.length - snaps}</b>대${snaps ? ` · 타임랩스 <b>${snaps}</b>대` : ''}`,
          `<b>${data.countries.length}</b> countries · <b>${cities}</b> cities · <b>${all.length - snaps}</b> live cams${snaps ? ` · <b>${snaps}</b> timelapses` : ''}`, `<b>${data.countries.length}</b>の国と地域 · <b>${cities}</b>都市 · ライブ<b>${all.length - snaps}</b>台${snaps ? ` · タイムラプス<b>${snaps}</b>台` : ''}`, `<b>${data.countries.length}</b> países · <b>${cities}</b> ciudades · <b>${all.length - snaps}</b> cámaras en vivo${snaps ? ` · <b>${snaps}</b> timelapses` : ''}`)}</span></p>
      </div>
      <div class="mosaic">${feat.slice(0, 6).map(s => `<a href="${link(s)}">${tile(s)}</a>`).join('')}</div>
    </div></section>
    ${nyBanner()}
    ${tripStrip()}
    ${nowSection()}
    <section class="wrap sec" id="vis-home" hidden></section>
    ${KO ? krBanner() : ''}
    ${favSection()}
    <section class="wrap sec" id="explore">
      <div class="sec-h"><div><h2>${tr('나라별로 둘러보기', 'Browse by country', '国から探す', 'Explorar por país')}</h2><p>${tr('대륙을 고르고 나라를 누르면 도시별 카메라가 나옵니다.', 'Choose a region, then a country to see its cams city by city.', '地域を選び、国を選ぶと、都市ごとのカメラが見られます。', 'Elige una región y luego un país para ver sus cámaras ciudad por ciudad.')}</p></div></div>
      <div class="tabs" role="group" aria-label="${tr('대륙', 'Region', '地域', 'Región')}">${REGIONS.map(r => `<button data-region="${r}" aria-pressed="${r === region}">${esc(regionName(r))}</button>`).join('')}</div>
      <div class="countries" id="countries" style="margin-top:18px">${countryCards()}</div>
    </section>
    ${KO ? '' : krBanner()}
    ${adSlot('home')}`;
  }
  function favSection() {
    const list = favs().map(id => all.find(s => sid(s) === id) || kAll.find(s => sid(s) === id)).filter(Boolean);
    if (!list.length) return '';
    return `<section class="wrap sec"><div class="sec-h"><div><h2>${tr('내 즐겨찾기', 'Your saved cams', '保存したカメラ', 'Tus cámaras guardadas')}</h2><p>${tr('이 브라우저에만 저장됩니다.', 'Stored only in this browser.', 'このブラウザにだけ保存されます。', 'Se guardan solo en este navegador.')}</p></div></div>
      <div class="cams">${list.map(camCard).join('')}</div></section>`;
  }
  // world.svg는 tools/build-map.mjs가 feeds.json으로 만든다(npm run map)
  let mapSvg = null;
  function loadMap() {
    const box = $('map');
    if (!box) return;
    (mapSvg ? Promise.resolve(mapSvg) : fetch('world.svg').then(r => r.text()).then(t => (mapSvg = t)))
      .then(t => { if ($('map')) { $('map').innerHTML = t; zoomable($('map')); } })
      .catch(() => { box.innerHTML = `<p class="map-wait">${tr('지도를 불러오지 못했습니다.', 'The map could not be loaded.', '地図を読み込めませんでした。', 'No se pudo cargar el mapa.')}</p>`; });
  }
  // 지도 확대·이동: 휠, 두 손가락, 끌기, +/− 버튼. SVG viewBox만 바꾼다.
  const W = 1000, H = 520, KMAX = 12;
  let zoomTo = null, dragged = false;
  function zoomable(box) {
    const svg = box.querySelector('svg');
    if (!svg) return;
    let v = { x: 0, y: 0, k: 1 };
    const pts = new Map();
    let last = null;
    const apply = () => {
      const w = W / v.k, h = H / v.k;
      v.x = Math.min(Math.max(v.x, 0), W - w);
      v.y = Math.min(Math.max(v.y, 0), H - h);
      svg.setAttribute('viewBox', `${v.x} ${v.y} ${w} ${h}`);
      svg.style.setProperty('--k', v.k);
      box.closest('.mapbox').classList.toggle('zoomed', v.k > 1.01);
    };
    // 화면 좌표(px)를 지도 좌표로
    const toMap = (cx, cy) => {
      const r = svg.getBoundingClientRect();
      return [v.x + (cx - r.left) / r.width * (W / v.k), v.y + (cy - r.top) / r.height * (H / v.k)];
    };
    const zoomAt = (k, cx, cy) => {
      k = Math.min(Math.max(k, 1), KMAX);
      const r = svg.getBoundingClientRect();
      const [mx, my] = toMap(cx, cy);
      v = { k, x: mx - (cx - r.left) / r.width * (W / k), y: my - (cy - r.top) / r.height * (H / k) };
      apply();
    };
    zoomTo = how => {
      const r = svg.getBoundingClientRect();
      if (how === 'reset') { v = { x: 0, y: 0, k: 1 }; apply(); }
      else zoomAt(v.k * (how === 'in' ? 1.6 : 1 / 1.6), r.left + r.width / 2, r.top + r.height / 2);
    };
    svg.addEventListener('wheel', e => {
      if (v.k === 1 && e.deltaY > 0) return; // 축소할 게 없으면 페이지 스크롤
      e.preventDefault();
      zoomAt(v.k * Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    }, { passive: false });
    svg.addEventListener('pointerdown', e => {
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      dragged = false; last = null;
    });
    svg.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { // 두 손가락 확대
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (last) zoomAt(v.k * d / last, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        last = d; dragged = true; return;
      }
      if (v.k === 1) return; // 확대 전에는 끌기 없음 (모바일 스크롤 유지)
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      if (!dragged && Math.hypot(dx, dy) < 3) { pts.set(e.pointerId, prev); return; }
      dragged = true;
      svg.setPointerCapture(e.pointerId);
      const r = svg.getBoundingClientRect();
      v.x -= dx / r.width * (W / v.k); v.y -= dy / r.height * (H / v.k);
      apply();
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) last = null; };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('dblclick', e => { e.preventDefault(); zoomAt(v.k * 2, e.clientX, e.clientY); });
    apply();
  }

  function mapHover(e) {
    const tip = $('maptip'), box = e.currentTarget.closest('.mapbox');
    const el = e.target.closest('[data-label]');
    document.querySelectorAll('#map .on').forEach(p => p.classList.remove('on'));
    if (!el) { tip.hidden = true; return; }
    document.querySelectorAll(`#map path[data-c="${el.dataset.c}"]`).forEach(p => p.classList.add('on'));
    const r = box.getBoundingClientRect();
    // 지도 파일의 이름표는 한국어로 만들어지므로, 지금 언어의 이름으로 다시 만든다
    const c = data.countries.find(x => x.id === el.dataset.c), ci = c && el.dataset.city && c.cities.find(x => x.id === el.dataset.city);
    const n = ci ? ci.spots.length : c ? c.cities.reduce((a, x) => a + x.spots.length, 0) : 0;
    tip.textContent = !c ? el.dataset.label : ci ? tr(`${ci.name}, ${c.name} · 카메라 ${n}대`, `${ci.name}, ${c.name} · ${n} cam${n > 1 ? 's' : ''}`, `${c.name} ${ci.name} · カメラ${n}台`, `${ci.name}, ${c.name} · ${n} ${n > 1 ? 'cámaras' : 'cámara'}`)
      : tr(`${c.name} · ${c.snap ? '타임랩스' : '카메라'} ${n}대`, `${c.name} · ${n} ${c.snap ? 'timelapse' : 'cam'}${n > 1 ? 's' : ''}`, `${c.name} · ${c.snap ? 'タイムラプス' : 'カメラ'}${n}台`, `${c.name} · ${n} ${c.snap ? (n > 1 ? 'timelapses' : 'timelapse') : (n > 1 ? 'cámaras' : 'cámara')}`);
    tip.hidden = false;
    const x = Math.min(Math.max(e.clientX - r.left, 70), r.width - 70);
    tip.style.left = x + 'px';
    tip.style.top = (e.clientY - r.top - 14) + 'px';
  }

  function countryCards() {
    return data.countries.filter(c => region === '전체' || c.region === region).map(c => {
      const n = c.cities.reduce((a, ci) => a + ci.spots.length, 0);
      const first = c.cities[0].spots[0];
      return `<a class="country" href="#${c.id}">${tile(first, false)}
        <div class="body"><h3><span class="flag">${c.flag}</span>${esc(c.name)}</h3>
        <div class="row"><span>${tr(`도시 ${c.cities.length} · 카메라 ${n}`, `${c.cities.length} ${c.cities.length > 1 ? 'cities' : 'city'} · ${n} cam${n > 1 ? 's' : ''}`, `${c.cities.length}都市 · カメラ${n}台`, `${c.cities.length} ${c.cities.length > 1 ? 'ciudades' : 'ciudad'} · ${n} ${n > 1 ? 'cámaras' : 'cámara'}`)}</span><span class="row-r">${wxSlot(c.cities[0])}${clock(c.tz)}</span></div>
        <div class="cities">${c.cities.map(ci => esc(ci.name)).join(' · ')}</div></div></a>`;
    }).join('');
  }

  /* ---------- 화면: 나라 / 도시 ---------- */
  // 직접 쓴 나라·도시 안내문 (guides.json, 영어는 i18n/en.json)
  const guideText = (c, only) => { const t = guide && (only ? guide.cities[c.id + '/' + only.id] : guide.countries[c.id]); return t ? `<p class="guide">${esc(t)}</p>` : ''; };
  const guideCity = (c, ci) => { const t = guide && guide.cities[c.id + '/' + ci.id]; return t ? `<p class="guide sm">${esc(t)}</p>` : ''; };
  function countryView(c, only) {
    const cities = only ? [only] : c.cities;
    const n = c.cities.reduce((a, ci) => a + ci.spots.length, 0);
    return `<section class="wrap">
      ${crumb(only ? [[c.name, '#' + c.id], [only.name]] : [[c.name]])}
      <div class="c-head"><div><h1><span>${c.flag}</span>${esc(only ? only.name : c.name)}</h1>
        <p>${only ? tr(`${esc(c.name)} · 카메라 ${only.spots.length}대`, `${esc(c.name)} · ${only.spots.length} cam${only.spots.length > 1 ? 's' : ''}`, `${esc(c.name)} · カメラ${only.spots.length}台`, `${esc(c.name)} · ${only.spots.length} ${only.spots.length > 1 ? 'cámaras' : 'cámara'}`)
          : tr(`${c.region} · 도시 ${c.cities.length}곳 · 카메라 ${n}대`, `${esc(regionName(c.region))} · ${c.cities.length} ${c.cities.length > 1 ? 'cities' : 'city'} · ${n} cam${n > 1 ? 's' : ''}`, `${esc(regionName(c.region))} · ${c.cities.length}都市 · カメラ${n}台`, `${esc(regionName(c.region))} · ${c.cities.length} ${c.cities.length > 1 ? 'ciudades' : 'ciudad'} · ${n} ${n > 1 ? 'cámaras' : 'cámara'}`)}</p></div>
        <div class="c-wx">${wxSlot(only || c.cities[0])}${clock((only || c).tz)}${only ? addTripLink(c, only) : ''}</div></div>
      ${guideText(c, only)}
      <nav class="chips" aria-label="${tr('도시', 'Cities', '都市', 'Ciudades')}"><a href="#${c.id}" aria-current="${!only}">${tr('전체', 'All', 'すべて', 'Todas')}</a>${c.cities.map(ci =>
        `<a href="#${c.id}/${ci.id}" aria-current="${ci === only}">${esc(ci.name)} <small>${ci.spots.length}</small></a>`).join('')}</nav>
      ${cities.map(ci => `<div class="city">
        ${only ? '' : `<div class="city-h"><h2><a href="#${c.id}/${ci.id}">${esc(ci.name)}</a></h2>${clock(ci.tz)}${wxSlot(ci)}</div>`}
        ${only ? '' : guideCity(c, ci)}
        <div class="cams">${ci.spots.map(camCard).join('')}</div></div>`).join('')}
      ${only && only.spots[0] ? tripBox(only.spots[0], only.name) : ''}
      <p class="credit">${WX_CREDIT}</p>
      ${cities.some(ci => ci.spots.some(x => x.type === 'windy')) ? `<p class="credit">${CREDIT}</p>` : ''}
    </section>
    ${adSlot('list')}`;
  }

  /* ---------- 화면: 재생 ---------- */
  function watchView(s) {
    if (s.type === 'windy') return windyView(s);
    const ch = `https://www.youtube.com/${s.handle.startsWith('@') ? '@' + encodeURIComponent(s.handle.slice(1)) : encodeURIComponent(s.handle)}`;
    const l = local(s.city.tz);
    const others = s.city.spots;
    const near = s.country.cities.filter(ci => ci !== s.city);
    return `<section class="wrap">
      ${crumb([[s.country.name, '#' + s.country.id], [s.city.name, `#${s.country.id}/${s.city.id}`], [s.name]])}
      <div class="watch"><div>
        <div class="stage" id="stage"><div id="player"></div></div>
        <div class="ctrl"><button type="button" id="sound" aria-pressed="false">${tr('소리 켜기', 'Sound on', '音を出す', 'Activar sonido')}</button>
          <button type="button" id="fs">${tr('전체 화면', 'Full screen', '全画面', 'Pantalla completa')}</button>${favBtn(s)}${shareBtn}${s.country === kr ? '' : addTripLink(s.country, s.city)}<span>${tr('YouTube 라이브 영상 · 음소거로 자동 재생됩니다', 'YouTube live stream · plays muted automatically', 'YouTubeライブ配信 · 消音で自動再生', 'Transmisión en vivo de YouTube · se reproduce sin sonido automáticamente')}</span></div>
        <p class="livewarn" id="livewarn" hidden>${tr('지금은 생방송이 아니라 지난 방송을 다시 보여 주고 있을 수 있습니다. 화면 속 시각과 날씨가 현재와 다를 수 있어요.',
          'This may be a replay rather than a live broadcast, so the time and weather on screen may differ from now.', '生放送ではなく録画の可能性があるため、画面の時間帯や天気がいまと違うことがあります。', 'Puede ser una repetición y no una emisión en vivo, así que la hora y el tiempo en pantalla pueden no coincidir con los actuales.')}</p>
        <div class="w-title"><div><h1>${esc(s.name)}</h1><p>${where(s)}</p></div>
          <div class="w-time"><b data-tz="${esc(s.city.tz)}" data-big="1">${l.t}</b><span>${tr('현지 시각', 'Local time', '現地時刻', 'Hora local')}</span></div></div>
        ${s.country === kr ? kxSlot(s, true) : ''}
        ${visSlot(s)}
        ${wxBox(at(s))}
        ${tripBox(s)}
        <div class="source"><div>${tr('영상 제공', 'Stream by', '配信', 'Emisión de')}<strong>${esc(s.channel)}<em class="kind">${esc(s.kind)}</em></strong></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="${esc(ch)}" target="_blank" rel="noopener">${tr('채널 방문', 'Visit channel', 'チャンネルを見る', 'Ver el canal')}</a>
          <a class="btn" href="https://www.youtube.com/watch?v=${esc(s.video)}" target="_blank" rel="noopener">${tr('YouTube에서 보기', 'Watch on YouTube', 'YouTubeで見る', 'Ver en YouTube')}</a></div></div>
        <p class="note">${tr(`라이브 영상은 보통 수 초에서 1분 정도 늦게 보입니다. 영상은 ${esc(s.channel)}의 YouTube 공식 플레이어로 재생되며, 이 사이트는 영상을 저장하거나 다시 송출하지 않습니다.`,
          `Live streams usually run a few seconds to a minute behind. The video plays in ${esc(s.channel)}'s official YouTube player; ${SITE} does not store or rebroadcast it.`, `ライブ映像は通常、数秒から1分ほど遅れて届きます。映像は${esc(s.channel)}の公式YouTubeプレーヤーで再生され、${SITE}が保存・再配信することはありません。`, `El vídeo en vivo suele ir de unos segundos a un minuto de retraso. Se reproduce en el reproductor oficial de YouTube de ${esc(s.channel)}; ${SITE} no lo guarda ni lo retransmite.`)}</p>
      </div>
      <aside class="side">
        <h3>${tr(`${esc(s.city.name)}의 카메라 ${others.length}대`, `${others.length} cam${others.length > 1 ? 's' : ''} in ${esc(s.city.name)}`, `${esc(s.city.name)}のカメラ${others.length}台`, `${others.length} ${others.length > 1 ? 'cámaras' : 'cámara'} en ${esc(s.city.name)}`)}</h3>
        <div class="side-list">${others.map(o => `<a class="mini" href="${link(o)}" aria-current="${o === s}"><span class="tile">${img(o)}</span>
          <span><b>${esc(o.name)}</b><span>${esc(o.channel)}</span></span></a>`).join('')}</div>
        ${near.length ? `<h3 style="margin-top:28px">${tr(`${esc(s.country.name)}의 다른 ${s.country === kr ? '구역' : '도시'}`, `More in ${esc(s.country.name)}`, `${esc(s.country.name)}のほかの場所`, `Más en ${esc(s.country.name)}`)}</h3>
          <nav class="chips">${near.map(ci => `<a href="#${s.country.id}/${ci.id}">${esc(ci.name)} <small>${ci.spots.length}</small></a>`).join('')}</nav>` : ''}
      </aside></div>
    </section>`;
  }

  // Windy: 공식 타임랩스 플레이어(API가 준 주소 그대로)만 임베드. 광고·표시를 가리지 않음.
  function windyView(s) {
    const l = local(s.city.tz);
    const others = s.city.spots;
    return `<section class="wrap">
      ${crumb([[s.country.name, '#' + s.country.id], [s.city.name, `#${s.country.id}/${s.city.id}`], [s.name]])}
      <div class="watch"><div>
        <div class="stage"><iframe src="${esc(s.player)}" title="${esc(s.name)} ${tr('타임랩스', 'timelapse', 'タイムラプス', 'timelapse')} (Windy)" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
        <div class="ctrl">${favBtn(s)}${shareBtn}<span class="snap-note">${tr('실시간 영상이 아닌 타임랩스입니다 · 몇 분~몇 시간 간격으로 찍힌 사진', 'Timelapse, not live video · photos taken minutes to hours apart', 'ライブ映像ではなくタイムラプスです · 数分〜数時間おきに撮影された写真', 'Timelapse, no vídeo en vivo · fotos tomadas con minutos u horas de diferencia')}</span></div>
        <div class="w-title"><div><h1>${esc(s.name)}</h1><p>${s.country.flag} ${esc(s.city.name)}, ${esc(s.country.name)}</p></div>
          <div class="w-time"><b data-tz="${esc(s.city.tz)}" data-big="1">${l.t}</b><span>${tr('현지 시각', 'Local time', '現地時刻', 'Hora local')}</span></div></div>
        ${wxBox(s.city)}
        ${tripBox(s)}
        <div class="source"><div>${tr('영상 제공', 'Images by', '画像提供', 'Imágenes de')}<strong>Windy.com<em class="kind">${tr('웹캠 타임랩스', 'Webcam timelapse', 'ウェブカメラのタイムラプス', 'Timelapse de webcam')}</em></strong></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="${esc(s.page)}" target="_blank" rel="noopener">${tr('Windy에서 보기', 'View on Windy', 'Windyで見る', 'Ver en Windy')}</a></div></div>
        <p class="credit">${CREDIT}</p>
        <p class="note">${tr('이 나라는 공식 라이브 영상을 아직 찾지 못해 Windy 웹캠의 타임랩스로 보여 줍니다. 사진의 권리는 각 카메라 운영자에게 있으며, 이 사이트는 사진을 저장하거나 다시 배포하지 않습니다.',
          `We have not found an official live stream for this country yet, so it is shown with a Windy webcam timelapse. Rights to the images belong to each camera operator; ${SITE} does not store or redistribute them.`, `この国の公式ライブ配信がまだ見つからないため、Windyのウェブカメラのタイムラプスでお見せしています。画像の権利は各カメラの運営者にあり、${SITE}が保存・再配布することはありません。`, `Aún no hemos encontrado una transmisión oficial en vivo para este país, así que lo mostramos con un timelapse de webcam de Windy. Los derechos de las imágenes son de cada operador de cámara; ${SITE} no las guarda ni las redistribuye.`)}</p>
      </div>
      <aside class="side">
        <h3>${tr(`${esc(s.city.name)}의 카메라 ${others.length}대`, `${others.length} cam${others.length > 1 ? 's' : ''} in ${esc(s.city.name)}`, `${esc(s.city.name)}のカメラ${others.length}台`, `${others.length} ${others.length > 1 ? 'cámaras' : 'cámara'} en ${esc(s.city.name)}`)}</h3>
        <div class="side-list">${others.map(o => `<a class="mini" href="${link(o)}" aria-current="${o === s}"><span class="tile">${img(o)}</span>
          <span><b>${esc(o.name)}</b><span>${esc(o.channel)}</span></span></a>`).join('')}</div>
      </aside></div>
    </section>`;
  }

  function mountPlayer(s) {
    apiReady.then(() => {
      if (!$('player')) return;
      try { player && player.destroy(); } catch {}
      player = new YT.Player('player', {
        host: 'https://www.youtube-nocookie.com', // 개인정보 보호 강화 모드: 재생 전에는 YouTube 쿠키를 저장하지 않음
        videoId: s.video,
        // 공식 지원 파라미터만 사용: 음소거 자동재생, 하단 컨트롤 바 숨김(controls=0).
        // 제목·로고 등 YouTube 표시를 덮거나 잘라내는 것은 개발자 정책 위반이라 하지 않는다.
        playerVars: { autoplay: 1, mute: 1, controls: 0, playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: e => { e.target.mute(); e.target.playVideo(); soundLabel(); },
          // 방송이 끝나 녹화본이 재생되는 경우를 알린다 (공식 플레이어가 주는 영상 정보만 읽음)
          onStateChange: e => {
            if (e.data !== 1) return;
            const vd = e.target.getVideoData ? e.target.getVideoData() : null;
            const w = $('livewarn');
            if (w && vd && 'isLive' in vd) w.hidden = vd.isLive !== false;
          },
          onError: () => fail(s)
        }
      });
    });
  }
  function soundLabel() {
    const b = $('sound');
    if (!b || !player || !player.isMuted) return;
    const muted = player.isMuted();
    b.textContent = muted ? tr('소리 켜기', 'Sound on', '音を出す', 'Activar sonido') : tr('소리 끄기', 'Sound off', '消音', 'Silenciar');
    b.setAttribute('aria-pressed', String(!muted));
  }
  // 방송 종료·삭제·임베드 차단(오류 100/101/150) 시 원 채널 링크로 대체
  function fail(s) {
    try { player.destroy(); } catch {}
    player = null;
    const st = $('stage');
    if (st) st.innerHTML = `<div class="fallback"><div><b>${tr('지금은 이 카메라를 재생할 수 없습니다', 'This cam cannot be played right now', 'このカメラはいま再生できません', 'Esta cámara no se puede reproducir ahora')}</b><br>
      <span style="color:var(--mute)">${tr('방송이 잠시 끊겼거나 채널이 설정을 바꿨을 수 있습니다.', 'The stream may be down for a moment, or the channel changed its settings.', '配信が一時的に止まっているか、チャンネルが設定を変更した可能性があります。', 'Puede que la transmisión esté caída un momento o que el canal haya cambiado su configuración.')}</span><br>
      <a href="https://www.youtube.com/watch?v=${esc(s.video)}" target="_blank" rel="noopener">${tr('YouTube에서 확인하기', 'Check on YouTube', 'YouTubeで確認', 'Comprobar en YouTube')}</a></div></div>`;
  }

  /* ---------- 수익화: 여행 예약 제휴 링크 + (설정 시) 광고 ----------
     monetize.json의 제휴 ID가 비어 있으면 그냥 검색 링크로 동작하고 고지 문구도 나오지 않는다.
     광고는 목록 화면에만 넣고, 영상 재생 화면(YouTube·Windy 플레이어 주변)에는 넣지 않는다. */
  const affOn = () => !!mon && (!!(mon.site && mon.site.travelpayoutsDrive) || Object.values(mon.partners).some(p => Object.values(p.params || {}).some(Boolean)));
  function tripUrl(pid, q) {
    const p = mon.partners[pid];
    if (!p) return '';
    const tpl = (LANG === 'ja' && p.url_ja) || (LANG === 'es' && p.url_es) || (!KO && p.url_en) || p.url;
    const u = new URL(tpl.replace('{q}', encodeURIComponent(q)));
    for (const [k, v] of Object.entries(p.params || {})) if (v) u.searchParams.set(k, v);
    return u.href;
  }
  // 언어별 링크 묶음: links.world(한국어), links.world_en(영어)
  function tripLinks(s) {
    if (!mon) return [];
    const group = s.country === kr ? s.city.id : 'world';
    // 일·스 화면도 검색어는 영어 이름(예약 사이트가 가장 잘 찾는다)
    const vars = { city: s.country === kr ? s.name : KO ? s.city.name : (s.city.en || s.city.name), name: KO ? s.name : (s.en || s.name) };
    const LBL = { 'Find a hotel': ['ホテルを探す', 'Buscar hotel'], 'Tickets & tours': ['チケット・ツアー', 'Entradas y tours'], 'Tours & tickets': ['ツアー・チケット', 'Tours y entradas'], 'Travel gear': ['旅行用品', 'Artículos de viaje'], 'Travel eSIM': ['旅行eSIM', 'eSIM de viaje'], 'Hotels nearby': ['周辺のホテル', 'Hoteles cerca'], 'Things to do': ['周辺の楽しみ', 'Qué hacer'] };
    const lbl = x => (LANG === 'ja' || LANG === 'es') && LBL[x] ? LBL[x][LANG === 'ja' ? 0 : 1] : x;
    return ((!KO && mon.links[group + '_en']) || mon.links[group] || []).map(l => {
      const q = l.q.replace(/\{(\w+)\}/g, (_, k) => vars[k] || '');
      return { label: lbl(l.label), site: mon.partners[l.partner]?.site || '', href: tripUrl(l.partner, q) };
    }).filter(l => l.href);
  }
  const relAff = () => `noopener${affOn() ? ' sponsored' : ''}`;
  const disclosure = () => esc(LANG === 'ja' ? '一部のリンクはアフィリエイトリンクです。リンク経由で予約すると、追加料金なしでViewMundoが手数料を受け取ることがあります。' : LANG === 'es' ? 'Algunos enlaces son de afiliado. Si reservas a través de ellos, ViewMundo puede recibir una comisión sin coste extra para ti.' : (!KO && mon.disclosure_en) || mon.disclosure);
  function tripBox(s, title) {
    const ls = tripLinks(s);
    if (!ls.length) return '';
    const t = esc(title || (s.country === kr ? s.name : s.city.name));
    return `<section class="trip" aria-label="${tr('여행 준비', 'Plan your trip', '旅行の準備', 'Planea tu viaje')}"><h2>${tr(`${t} 여행 준비`, `Plan a trip to ${t}`, `${t}への旅行を計画`, `Planea un viaje a ${t}`)}</h2>
      <div class="trip-btns">${ls.map(l => `<a class="btn" href="${esc(l.href)}" target="_blank" rel="${relAff()}">${esc(l.label)}<small>${esc(l.site)}</small></a>`).join('')}</div>
      <p class="credit">${affOn() ? disclosure() : tr('예약 사이트로 이동합니다.', 'Opens a booking site.', '予約サイトが開きます。', 'Abre una web de reservas.')}</p></section>`;
  }
  const tripMini = s => { const ls = tripLinks(s); return ls.length ? `<span class="trip-mini">${ls.map(l => `<a href="${esc(l.href)}" target="_blank" rel="${relAff()}">${esc(l.label)} ↗</a>`).join('')}</span>` : ''; };
  // 광고: adsenseClient와 슬롯 ID가 있을 때만. 없으면 아무것도 그리지 않는다.
  let adsLoaded = false;
  function adSlot(name) {
    const a = mon && mon.ads, slot = a && a.slots && a.slots[name];
    if (!a || !a.adsenseClient || !slot) return '';
    return `<aside class="wrap ad" aria-label="${tr('광고', 'Advertisement', '広告', 'Publicidad')}"><small>${tr('광고', 'Ad', '広告', 'Anuncio')}</small><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(a.adsenseClient)}" data-ad-slot="${esc(slot)}" data-ad-format="auto" data-full-width-responsive="true"></ins></aside>`;
  }
  function fillAds() {
    const slots = document.querySelectorAll('ins.adsbygoogle:not([data-adsbygoogle-status])');
    if (!slots.length) return;
    if (!adsLoaded) {
      adsLoaded = true;
      const sc = document.createElement('script');
      sc.async = true; sc.crossOrigin = 'anonymous';
      sc.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(mon.ads.adsenseClient);
      document.head.appendChild(sc);
    }
    slots.forEach(() => { try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch {} });
  }

  /* ---------- 국내 레저: #kr / #kr/ski / #kr/sea/번호 ----------
     korea.json의 장소 중 video가 있는 곳은 공식 채널 YouTube 라이브를 이 사이트에서 재생하고,
     없는 곳은 리조트 공식 웹캠 페이지로 링크만 건다(남의 플레이어나 영상 주소를 가져오지 않음). */
  function indexKr(k) {
    kr = { id: 'kr', name: tr('국내 스키·바다', 'Korea Ski & Sea', '韓国スキー・海', 'Corea: esquí y playas'), flag: '🇰🇷', tz: 'Asia/Seoul', cities: [] };
    for (const sec of k.sections) {
      const ci = Object.assign(sec, { tz: 'Asia/Seoul', spots: [] });
      for (const p of sec.places) {
        Object.assign(p, { country: kr, city: ci });
        if (p.video) { p.i = ci.spots.length; ci.spots.push(p); kAll.push(p); }
      }
      kr.cities.push(ci);
    }
    // 제철인 구역을 먼저 (11~3월 스키장, 그 밖에는 바다)
    const m = new Date().getMonth() + 1;
    kr.cities.sort((a, b) => (b.season || []).includes(m) - (a.season || []).includes(m));
  }
  // 스키장: 예상 적설·최저 기온(MET Norway) / 바다: 파고(NOAA WW3)·수온(NOAA Coral Reef Watch). 모두 weather.json에서 읽는다.
  const kxGet = k => {
    const [sec, key] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
    return wxData ? (sec === 'ski' ? wxData.w[key] : wxData.sea[key]) || null : null;
  };
  const loadKx = () => loadWx();
  const num = (v, d = 1) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
  function kxHtml(p, d) {
    if (p.city.id === 'ski') {
      const today = num(d.d?.[0]?.sn), next = num((d.d || []).slice(1, 3).reduce((a, b) => a + (b.sn || 0), 0));
      return `<span><i>${tr('오늘 예상 적설', 'Snow today (est.)', '今日の予想降雪', 'Nieve hoy (est.)')}</i><b>${today ? today + 'cm' : tr('없음', 'None', 'なし', 'Nada')}</b></span>
        <span><i>${tr('이틀 뒤까지', 'Next 2 days', 'この先2日', 'Próximos 2 días')}</i><b>${next ? next + 'cm' : tr('눈 소식 없음', 'No snow', '雪なし', 'Sin nieve')}</b></span>
        <span><i>${tr('오늘 최저', 'Low today', '今日の最低気温', 'Mínima hoy')}</i><b>${deg(d.d[0].min)}</b></span>`;
    }
    const wave = num(d.wave), sst = num(d.sst);
    const calm = wave == null ? '' : wave < 0.5 ? tr('잔잔함', 'Calm', '穏やか', 'En calma') : wave < 1.5 ? tr('보통', 'Moderate', 'やや高い', 'Moderado') : wave < 2.5 ? tr('높음', 'High', '高い', 'Alto') : tr('매우 높음', 'Very high', '非常に高い', 'Muy alto');
    return `<span><i>${tr('앞바다 파도', 'Offshore waves', '沖の波', 'Olas mar adentro')}</i><b>${wave == null ? '-' : wave + 'm'}</b>${calm ? `<small>${calm}</small>` : ''}</span>
      <span><i>${tr('수온', 'Water temp', '水温', 'Temp. del agua')}</i><b>${sst == null ? '-' : sst + '°'}</b>${d.sstDate ? `<small>${+d.sstDate.slice(5, 7)}/${+d.sstDate.slice(8)} ${tr('위성', 'satellite', '衛星', 'satélite')}</small>` : ''}</span>`;
  }
  const kxSlot = (p, big) => Number.isFinite(p.lat) ? `<div class="kx${big ? ' big' : ''}" data-kx="${esc(p.city.id + ':' + wxKey(p))}" data-kxid="${esc(p.city.id + '/' + p.id)}"></div>` : '';
  async function fillKx(places) {
    await loadKx(places);
    document.querySelectorAll('[data-kx]').forEach(e => {
      const d = kxGet(e.dataset.kx), p = places.find(x => x.city.id + '/' + x.id === e.dataset.kxid);
      if (d && p) e.innerHTML = kxHtml(p, d);
    });
  }
  const placePh = p => `<span class="snap-ph ext-ph" aria-hidden="true"><em>${p.city.icon || ''}</em><b>${esc(p.name)}</b>${tr('공식 웹캠', 'Official webcam', '公式ウェブカメラ', 'Webcam oficial')}</span>`;
  function placeCard(p) {
    if (p.video) return `<div class="place"><a class="cam" href="${link(p)}">${tile(p, false)}
      <div class="meta"><b>${esc(p.name)}</b><span>${esc(p.area)}<em class="kind">${esc(p.kind)}</em></span></div></a>
      <div class="p-row">${kxSlot(p)}${wxSlot(p)}</div>${tripMini(p)}</div>`;
    return `<div class="place"><a class="cam" href="${esc(p.page)}" target="_blank" rel="noopener">
      <span class="tile">${placePh(p)}<span class="live ext">${tr('공식 웹캠', 'Official webcam', '公式ウェブカメラ', 'Webcam oficial')} ↗</span></span>
      <div class="meta"><b>${esc(p.name)}</b><span>${esc(p.area)}<em class="kind">${esc(p.kind)}</em></span>
      ${p.tip ? `<span class="tip">${esc(p.tip)}</span>` : ''}</div></a>
      <div class="p-row">${kxSlot(p)}${wxSlot(p)}</div>${tripMini(p)}</div>`;
  }
  function krView(sec) {
    const live = sec.places.filter(p => p.video).length, ext = sec.places.length - live;
    return `<section class="wrap">
      ${crumb([[kr.name]])}
      <div class="c-head"><div><h1><span>${sec.icon}</span>${esc(sec.name)}</h1>
        <p>${esc(sec.desc)}</p></div>
        <div class="c-wx">${clock(kr.tz)}</div></div>
      <nav class="chips" aria-label="${tr('구역', 'Sections', 'カテゴリ', 'Secciones')}">${kr.cities.map(c => `<a href="#kr/${c.id}" aria-current="${c === sec}">${c.icon} ${esc(c.name)} <small>${c.places.length}</small></a>`).join('')}</nav>
      <p class="k-sum">${live ? `<span><i class="dot"></i>${tr(`여기서 바로 보는 라이브 ${live}곳`, `${live} live here`, `ここで見られるライブ${live}か所`, `${live} en vivo aquí`)}</span>` : ''}${ext ? `<span><i class="dot ext"></i>${tr(`공식 홈페이지 웹캠 ${ext}곳 (새 창)`, `${ext} on official websites (new tab)`, `公式サイトで見られるもの${ext}か所（新しいタブ）`, `${ext} en webs oficiales (pestaña nueva)`)}</span>` : ''}</p>
      <div class="cams places">${sec.places.map(placeCard).join('')}</div>
      ${ext ? `<p class="note">${tr('‘공식 웹캠’ 표시가 있는 곳은 각 리조트 홈페이지의 웹캠 화면으로 연결됩니다. 이 사이트는 그 영상을 가져오거나 다시 보여 주지 않습니다. 시즌이 끝나면 웹캠을 닫는 곳도 있습니다.',
        `Places marked ‘Official webcam’ link to the webcam page on the resort's own website (mostly in Korean). ${SITE} does not fetch or re-show those streams. Some resorts close their webcams after the season.`, `「公式ウェブカメラ」の場所は、リゾート自身のサイトのウェブカメラページにリンクしています（ほとんど韓国語）。${SITE}がその映像を取得したり再表示したりすることはありません。シーズン後にウェブカメラを止めるリゾートもあります。`, `Los lugares marcados como «Webcam oficial» enlazan a la página de webcams de la propia estación (casi siempre en coreano). ${SITE} no obtiene ni vuelve a mostrar esas transmisiones. Algunas estaciones cierran sus webcams al acabar la temporada.`)}</p>` : ''}
      <p class="credit">${WX_CREDIT}${sec.id === 'sea' ? tr(' · 파도: NOAA WAVEWATCH III · 수온: NOAA Coral Reef Watch', ' · Waves: NOAA WAVEWATCH III · Water temperature: NOAA Coral Reef Watch', ' · 波：NOAA WAVEWATCH III · 水温：NOAA Coral Reef Watch', ' · Olas: NOAA WAVEWATCH III · Temperatura del agua: NOAA Coral Reef Watch') : ''}</p>
      ${affOn() ? `<p class="credit">${disclosure()}</p>` : ''}
    </section>
    ${adSlot('list')}`;
  }
  // 12월 15일~1월 1일: 새해 카운트다운 페이지 안내
  function nyBanner() {
    const d = new Date(), m = d.getMonth(), day = d.getDate();
    if (!((m === 11 && day >= 15) || (m === 0 && day <= 1))) return '';
    const y = m === 11 ? d.getFullYear() + 1 : d.getFullYear();
    return `<section class="wrap sec"><a class="nyb" href="${KO ? 'ko/' : ''}guide/new-year/"><em>🎆</em><span><b>${tr(`${y} 새해 카운트다운 라이브`, `New Year ${y} countdown live`, `${y}年 新年カウントダウン ライブ`, `Cuenta atrás de Año Nuevo ${y} en vivo`)}</b>
      <small>${tr('시드니부터 뉴욕까지, 자정을 맞는 도시의 라이브 카메라를 순서대로 자동으로 보여 줍니다.', 'From Sydney to New York, watch each city reach midnight on its live cam, automatically.', 'シドニーからニューヨークまで、0時を迎える都市のライブカメラを自動で追いかけます。', 'De Sídney a Nueva York, mira cómo cada ciudad llega a la medianoche en su cámara en vivo, automáticamente.')}</small></span><i>→</i></a></section>`;
  }
  function krBanner() {
    if (!kr) return '';
    return `<section class="wrap sec"><div class="sec-h"><div><h2>${tr('국내 스키장·바다', 'Korea: ski slopes & beaches', '韓国のスキー場とビーチ', 'Corea: pistas de esquí y playas')}</h2><p>${tr('슬로프와 해변의 지금 모습에 적설, 파도 높이, 수온까지 함께 봅니다.',
      'Slopes and beaches in South Korea right now, with expected snowfall, wave height and water temperature.', '韓国のゲレンデとビーチのいまを、予想降雪・波の高さ・水温と一緒に。', 'Pistas y playas de Corea del Sur ahora mismo, con la nieve prevista, la altura de las olas y la temperatura del agua.')}</p></div></div>
      <div class="kr-cards">${kr.cities.map(c => `<a class="kr-card ${c.id}" href="#kr/${c.id}"><em>${c.icon}</em><b>${esc(c.name)}</b>
        <span>${tr(`${c.places.length}곳`, `${c.places.length} places`, `${c.places.length}か所`, `${c.places.length} lugares`)} · ${c.places.slice(0, 4).map(p => esc(p.name)).join(' · ')}${c.places.length > 4 ? tr(' 외', ' and more', 'ほか', ' y más') : ''}</span></a>`).join('')}</div></section>`;
  }
  function routeKr(secId, n) {
    const sec = kr.cities.find(c => c.id === secId) || kr.cities[0];
    const s = secId && n !== undefined ? sec.spots[+n] : null;
    $('view').innerHTML = s ? watchView(s) : krView(sec);
    document.title = s ? (LANG === 'es' ? `${s.name} en vivo — ${SITE}` : `${s.name} ${tr('라이브', 'live cam', 'ライブカメラ', 'cámara en vivo')} — ${SITE}`) : `${sec.name} ${tr('라이브 카메라', 'live cams', 'ライブカメラ', 'cámaras en vivo')} — ${SITE}`;
    if (s) { mountPlayer(s); fillWx([s]); fillKx([s]); }
    else { fillWx(sec.places); fillKx(sec.places); fillAds(); }
    scrollTo(0, 0);
  }

  /* ---------- 라우팅: #나라 / #나라/도시 / #나라/도시/번호 ---------- */
  function route() {
    const [cid, ciid, n] = decodeURIComponent(location.hash.slice(1)).split('/');
    try { player && player.destroy(); } catch {}
    player = null;
    if (cid === 'kr' && kr) return routeKr(ciid, n);
    if (cid === 'trip') return routeTrip();
    const c = data.countries.find(x => x.id === cid);
    const ci = c && c.cities.find(x => x.id === ciid);
    const s = ci && ci.spots[+n];
    const LIVE = tr('라이브 카메라', 'live cams', 'ライブカメラ', 'cámaras en vivo');
    let html, title = `${SITE} — ${tr('세계 관광지 라이브 카메라', 'Live cams from landmarks around the world', '世界の観光地のライブカメラ', 'Cámaras en vivo de lugares famosos de todo el mundo')}`;
    const ES = LANG === 'es', cap = w => w[0].toUpperCase() + w.slice(1);
    if (s) { html = watchView(s); title = ES ? `${s.name} en vivo — ${SITE}` : `${s.name} ${s.type === 'windy' ? tr('타임랩스', 'timelapse', 'タイムラプス', 'timelapse') : tr('라이브', 'live cam', 'ライブカメラ', 'cámara en vivo')} — ${SITE}`; }
    else if (ci) { html = countryView(c, ci); title = ES ? `${cap(LIVE)} en ${ci.name} — ${SITE}` : `${ci.name} ${LIVE} — ${SITE}`; }
    else if (c) { html = countryView(c); title = ES ? `${cap(LIVE)} en ${c.name} — ${SITE}` : `${c.name} ${LIVE} — ${SITE}`; }
    else html = home();
    $('view').innerHTML = html;
    if (!c) {
      loadMap();
      const m = $('map');
      m.addEventListener('pointermove', mapHover);
      m.addEventListener('pointerleave', () => { $('maptip').hidden = true; document.querySelectorAll('#map .on').forEach(p => p.classList.remove('on')); });
    }
    document.title = title;
    if (s && s.type !== 'windy') mountPlayer(s);
    fillWx(s ? [s.city] : ci ? [ci] : c ? c.cities : data.countries.map(x => x.cities[0]));
    fillVis();
    fillAds();
    scrollTo(0, 0);
  }

  function currentSpot() {
    const [cid, ciid, n] = decodeURIComponent(location.hash.slice(1)).split('/');
    const c = cid === 'kr' ? kr : data && data.countries.find(x => x.id === cid);
    const ci = c && c.cities.find(x => x.id === ciid);
    return ci && ci.spots[+n];
  }

  /* ---------- 검색 ---------- */
  function search(q) {
    const box = $('results');
    q = q.trim().toLowerCase();
    if (!q) { box.hidden = true; return; }
    // 한국어·영어 이름 + 주소 id + 채널로 찾고, 여러 단어는 모두 들어 있어야 함 (예: "교토 신사", "new york")
    const words = q.split(/\s+/);
    const hay = s => s._hay || (s._hay = [s.name, s.alt || '', s.area || '', s.city.name, s.city.alt || '', s.country.name, s.country.alt || '', s.channel, s.handle || '',
      s.country.geo || '', s.city.id.replace(/-/g, ' '), s.country.id.replace(/-/g, ' ')].join(' ').toLowerCase());
    const hit = [...kAll, ...all].filter(s => words.every(w => hay(s).includes(w))).slice(0, 10);
    box.innerHTML = hit.length ? hit.map(s => `<a href="${link(s)}"><b>${esc(s.name)}</b><span>${s.country.flag} ${esc(s.area || s.city.name)}</span></a>`).join('')
      : `<p>${tr('찾는 곳의 카메라가 아직 없습니다.', 'No cams for that place yet.', 'その場所のカメラはまだありません。', 'Todavía no hay cámaras para ese lugar.')}</p>`;
    box.hidden = false;
  }

  /* ---------- 이벤트 ---------- */
  document.addEventListener('click', e => {
    const cur = currentSpot();
    if (e.target.closest('#fav') && cur) {
      const on = toggleFav(cur), b = $('fav');
      b.setAttribute('aria-pressed', on); b.textContent = favText(on);
    }
    if (e.target.closest('#share') && cur) {
      const b = $('share'), su = new URL(location.href);
      su.searchParams.set('utm_source', 'share'); su.searchParams.set('utm_medium', 'social');
      const url = su.href, title = tr(`${cur.name} 지금 실시간 모습 — ${SITE}`, `${cur.name} right now (live cam) — ${SITE}`, `${cur.name}のいま（ライブカメラ） — ${SITE}`, `${cur.name} ahora mismo (en vivo) — ${SITE}`);
      if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: '/event/share/' + (cur.city?.id || 'cam'), title, event: true });
      if (navigator.share) navigator.share({ title, url }).catch(() => {});
      else navigator.clipboard?.writeText(url).then(() => { b.textContent = tr('링크 복사됨', 'Link copied', 'リンクをコピーしました', 'Enlace copiado'); setTimeout(() => (b.textContent = tr('공유', 'Share', '共有', 'Compartir')), 1800); });
    }
    const aff = e.target.closest('a[rel~="sponsored"], .trip-btns a, .trip-mini a');
    if (aff && window.goatcounter && window.goatcounter.count) {
      try { window.goatcounter.count({ path: '/event/affiliate/' + new URL(aff.href).hostname, title: aff.textContent.trim(), event: true }); } catch {}
    }
    const lb = e.target.closest('[data-lang]');
    if (lb) {
      try { localStorage.setItem('lang', lb.dataset.lang); } catch {}
      const u = new URL(location.href); u.searchParams.delete('lang');
      if (u.href !== location.href) location.replace(u.href); else location.reload();
    }
    const tt = e.target.closest('[data-ttab]');
    if (tt) {
      const [id, k] = tt.dataset.ttab.split(':'); tripTab[id] = k;
      const t = trips().find(x => x.id === id), el = $('trip-' + id);
      if (t && el) { el.outerHTML = tripCard(t); fillWx(); }
      return;
    }
    const del = e.target.closest('[data-trip-del]');
    if (del) { saveTrips(trips().filter(t => t.id !== del.dataset.tripDel)); try { localStorage.removeItem('tc:' + del.dataset.tripDel); } catch {} routeTrip(); return; }
    const z = e.target.closest('[data-zoom]');
    if (z && zoomTo) zoomTo(z.dataset.zoom);
    const mp = e.target.closest('#map [data-c]');
    if (mp && dragged) { dragged = false; return; } // 끌어서 옮긴 뒤에는 나라로 이동하지 않음
    if (mp) location.hash = mp.dataset.city ? `#${mp.dataset.c}/${mp.dataset.city}` : `#${mp.dataset.c}`;
    if (e.target.closest('#sound') && player && player.isMuted) {
      if (player.isMuted()) { player.unMute(); player.setVolume(80); player.playVideo(); } else player.mute();
      setTimeout(soundLabel, 50);
    }
    if (e.target.closest('#fs')) {
      const st = $('stage');
      if (document.fullscreenElement) document.exitFullscreen();
      else if (st && st.requestFullscreen) st.requestFullscreen().catch(() => {});
    }
    const r = e.target.closest('[data-region]');
    if (r) {
      region = r.dataset.region;
      document.querySelectorAll('[data-region]').forEach(b => b.setAttribute('aria-pressed', b === r));
      $('countries').innerHTML = countryCards();
    }
    if (!e.target.closest('.search')) $('results').hidden = true;
    if (e.target.closest('.results a')) { $('results').hidden = true; $('q').value = ''; }
  });
  document.addEventListener('change', e => {
    if (e.target.dataset && e.target.dataset.tc) {
      const id = e.target.dataset.tc, set = checks(id);
      e.target.checked ? set.add(e.target.value) : set.delete(e.target.value);
      try { localStorage.setItem('tc:' + id, JSON.stringify([...set])); } catch {}
      const t = trips().find(x => x.id === id), el = $('trip-' + id);
      if (t && el) el.outerHTML = tripCard(t);
      return;
    }
    if (e.target.id === 't-c') $('t-ci').innerHTML = cityOpts(data.countries.find(x => x.id === e.target.value));
    if (e.target.id === 't-from' && $('t-to')) { $('t-to').min = e.target.value; if ($('t-to').value && $('t-to').value < e.target.value) $('t-to').value = e.target.value; }
  });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'trip-form') return;
    e.preventDefault();
    const c = $('t-c').value, ci = $('t-ci').value, from = $('t-from').value;
    let to = $('t-to').value || from;
    if (!c || !ci || !from) return;
    if (to < from) to = from;
    saveTrips([{ id: Date.now().toString(36), c, ci, from, to }, ...trips()]);
    location.hash = '#trip';
  });
  $('q').addEventListener('input', e => search(e.target.value));
  $('q').addEventListener('keydown', e => {
    if (e.key === 'Escape') { $('results').hidden = true; e.target.blur(); }
    if (e.key === 'Enter') { const a = $('results').querySelector('a'); if (a) { location.hash = a.getAttribute('href'); $('results').hidden = true; e.target.value = ''; } }
  });
  addEventListener('hashchange', route);

  /* ---------- 고정 문구(index.html)와 데이터 이름을 지금 언어로 ---------- */
  // index.html은 영어로 쓰여 있고, 한국어 문구는 data-ko에 있다
  function applyStatic() {
    if (LANG !== 'en') {
      document.querySelectorAll(`[data-${LANG}]`).forEach(e => { e.innerHTML = e.dataset[LANG]; });
      document.querySelectorAll(`[data-${LANG}-placeholder]`).forEach(e => { const p = e.dataset[LANG + 'Placeholder']; e.placeholder = p; e.setAttribute('aria-label', p); });
      document.querySelectorAll('a[href="guide/"]').forEach(a => a.setAttribute('href', GP + 'guide/'));
    }
    document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === LANG));
  }
  // 영어 화면: i18n/en.json의 이름으로 바꾸고, 원래 한국어 이름은 alt에 두어 검색에 쓴다
  function localize(d, k) {
    if (!EN) return;
    // 일·스는 그 언어 이름(없으면 영어)으로 바꾸고, 영어 이름은 en에 둔다(숙소 검색어). 원래 이름은 alt에 두어 검색에 쓴다
    const X = XL || {}, pick = (sec, k) => X[sec]?.[k] || EN[sec]?.[k];
    const swap = (o, en, sec, k) => { if (!en) return; o.en = en; const v = (sec && X[sec]?.[k]) || en; if (KO) o.alt = en; else { o.alt = o.name + (v !== en ? ' ' + en : ''); o.name = v; } };
    for (const c of d.countries) {
      swap(c, EN.countries[c.id] || (c.snap ? c.geo : ''), 'countries', c.id);
      for (const ci of c.cities) {
        swap(ci, EN.cities[c.id + '/' + ci.id], 'cities', c.id + '/' + ci.id);
        for (const s of ci.spots) {
          if (s.video) swap(s, EN.spots[s.video], 'spots', s.video);
          if (!KO && s.kind) s.kind = pick('kinds', s.kind) || s.kind;
          if (!KO && s.channel) s.channel = pick('channels', s.channel) || s.channel;
        }
      }
    }
    if (k && !KO) for (const sec of k.sections) {
      Object.assign(sec, EN.korea.sections[sec.id] || {});
      for (const p of sec.places) {
        const e = EN.korea.places[p.id];
        if (e) { p.alt = p.name; Object.assign(p, e); if (!e.tip) delete p.tip; }
        p.kind = XL?.kinds?.[p.kind] || EN.kinds[p.kind] || p.kind;
        if (p.channel) p.channel = XL?.channels?.[p.channel] || EN.channels[p.channel] || p.channel;
      }
    }
  }

  // windy.json은 배포 때 tools/windy-sync.mjs가 만든다. 없으면 YouTube 라이브만 보여 줌.
  const getJson = f => fetch(f).then(r => (r.ok ? r.json() : null)).catch(() => null);
  applyStatic();
  Promise.all([fetch('feeds.json').then(r => r.json()), getJson('windy.json'), getJson('korea.json'), getJson('monetize.json'), getJson('guides.json'), getJson('i18n/en.json'), getJson('views.json'), getJson('trip-guide.json'), LANG === 'ja' || LANG === 'es' ? getJson(`i18n/${LANG}.json`) : null])
    .then(([d, w, k, m, g, en, vw, tg, xl]) => {
      mon = m; EN = en; XL = xl; views = (vw && vw.targets) || []; tripGuide = tg;
      guide = KO || !en ? g : xl && xl.guides ? { countries: { ...en.guides.countries, ...xl.guides.countries }, cities: { ...en.guides.cities, ...xl.guides.cities } } : en.guides;
      // 일·스: 추천 코스·숙소 번역(원본과 같은 순서)을 trip-guide에 그 언어 키로 넣는다
      if (tg && xl) {
        for (const [key, x] of Object.entries(xl.trip || {})) {
          const o = tg.cities[key]; if (!o) continue;
          o.stay.forEach((a, i) => { if (x.stay[i]) { a.area[LANG] = x.stay[i][0]; a.for[LANG] = x.stay[i][1]; } });
          o.days.forEach((dd, di) => dd.forEach((st, si) => { const v = x.days[di]?.[si]; if (v) st[LANG] = v; }));
          (o.daytrips || []).forEach((dt, i) => { if (x.daytrips?.[i]) dt[LANG] = x.daytrips[i]; });
        }
        for (const [id, x] of Object.entries(xl.tripCountries || {})) { const o = tg.countries[id]; if (o) for (const f of ['cur', 'adapter', 'pay']) if (x[f]) o[f][LANG] = x[f]; }
      }
      if (w) for (const c of w.countries) if (!d.countries.some(x => x.id === c.id)) d.countries.push(Object.assign(c, { snap: true }));
      localize(d, k);
      data = d; index(d);
      if (k) indexKr(k);
      if (w && w.countries.length) $('windy-credit').hidden = false;
      $('updated').textContent = d.updated;
      // 쿠키 없는 방문자 분석(선택): monetize.json의 analytics 값이 있을 때만 불러온다.
      if (m && m.analytics && m.analytics.cloudflareToken && !document.querySelector('script[data-cf-beacon]')) {
        const sc = document.createElement('script'); sc.defer = true; sc.src = 'https://static.cloudflareinsights.com/beacon.min.js';
        sc.dataset.cfBeacon = JSON.stringify({ token: m.analytics.cloudflareToken }); document.head.appendChild(sc);
      }
      if (m && m.analytics && m.analytics.goatcounter && !document.querySelector('script[data-goatcounter]')) {
        const sc = document.createElement('script'); sc.async = true; sc.src = '//gc.zgo.at/count.js';
        sc.dataset.goatcounter = `https://${m.analytics.goatcounter}.goatcounter.com/count`; document.head.appendChild(sc);
      }
      route();
    }).catch(() => { $('view').innerHTML = `<p class="wrap empty">${tr('카메라 목록을 불러오지 못했습니다.', 'The cam list could not be loaded.', 'カメラ一覧を読み込めませんでした。', 'No se pudo cargar la lista de cámaras.')}</p>`; });
}
