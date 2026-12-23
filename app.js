{
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REGIONS = ['전체', '아시아', '유럽', '북미', '중남미', '아프리카', '오세아니아'];
  // 메인 화면에 먼저 보여줄 대표 카메라(영상 ID)
  const FEATURED = ['dfVK7ld38Ys', 'ZxCeWQ3Lcig', 'nviU2HYj-Jc', 'J3xHBUgWRqc', '5uZa3-RMFos', 'IcTMxC_k57A', '6OgYfTMOmhY'];

  let data, all = [], kr = null, kAll = [], mon = null, region = '전체', player = null, ytResolve;
  const apiReady = new Promise(r => (ytResolve = r));
  window.onYouTubeIframeAPIReady = () => ytResolve();

  /* ---------- 데이터 ---------- */
  function index(d) {
    for (const c of d.countries) for (const ci of c.cities) {
      ci.tz = ci.tz || c.tz;
      ci.spots.forEach((s, i) => {
        if (s.type === 'windy') Object.assign(s, { channel: 'Windy.com', kind: '타임랩스' });
        all.push(Object.assign(s, { country: c, city: ci, i }));
      });
    }
  }
  const link = s => `#${s.country.id}/${s.city.id}/${s.i}`;
  // YouTube가 제공하는 라이브 썸네일(현재 화면이 몇 분 간격으로 갱신됨). 저장하지 않고 그대로 표시만 함.
  const bucket = () => Math.floor(Date.now() / 300000);
  const thumb = s => `https://i.ytimg.com/vi/${encodeURIComponent(s.video)}/hqdefault_live.jpg?b=${bucket()}`;
  // Windy 카메라는 이미지를 쓰지 않음(약관상 그래픽 게시 제한): 카드에는 그래픽 자리표시만
  const img = s => s.type === 'windy' ? `<span class="snap-ph" aria-hidden="true"><b>${esc(s.city.name)}</b>타임랩스</span>` : `<img src="${esc(thumb(s))}" alt="" loading="lazy" onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${esc(s.video)}/hqdefault.jpg'">`;

  /* ---------- 현지 시각 ---------- */
  const fmt = {};
  function local(tz) {
    fmt[tz] = fmt[tz] || new Intl.DateTimeFormat('ko-KR', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
    const t = fmt[tz].format(new Date());
    const h = +t.slice(0, 2);
    return { t, day: h >= 6 && h < 18 };
  }
  const clock = tz => { const l = local(tz); return `<span class="clock ${l.day ? 'day' : ''}" data-tz="${esc(tz)}">현지 ${l.t} · ${l.day ? '낮' : '밤'}</span>`; };
  setInterval(() => document.querySelectorAll('[data-tz]').forEach(e => {
    const l = local(e.dataset.tz);
    e.classList.toggle('day', l.day);
    e.textContent = e.dataset.big ? l.t : `현지 ${l.t} · ${l.day ? '낮' : '밤'}`;
  }), 20000);

  /* ---------- 날씨 (Open-Meteo, CC BY 4.0) ----------
     브라우저가 api.open-meteo.com을 직접 부른다(키 없음). 한 화면에 필요한 도시를 한 번에 묻고,
     30분 동안 sessionStorage에 보관해 호출을 줄인다. 무료 API는 비상업 용도 한정. */
  const WMO = [[0, '☀️', '맑음'], [1, '🌤️', '대체로 맑음'], [2, '⛅', '구름 조금'], [3, '☁️', '흐림'], [45, '🌫️', '안개'], [48, '🌫️', '안개'],
    [51, '🌦️', '이슬비'], [53, '🌦️', '이슬비'], [55, '🌦️', '이슬비'], [56, '🌧️', '어는 이슬비'], [57, '🌧️', '어는 이슬비'],
    [61, '🌧️', '약한 비'], [63, '🌧️', '비'], [65, '🌧️', '강한 비'], [66, '🌧️', '어는 비'], [67, '🌧️', '어는 비'],
    [71, '🌨️', '약한 눈'], [73, '🌨️', '눈'], [75, '❄️', '많은 눈'], [77, '🌨️', '싸락눈'], [80, '🌦️', '소나기'], [81, '🌧️', '소나기'],
    [82, '⛈️', '강한 소나기'], [85, '🌨️', '눈 소나기'], [86, '❄️', '강한 눈 소나기'], [95, '⛈️', '뇌우'], [96, '⛈️', '우박 뇌우'], [99, '⛈️', '우박 뇌우']];
  const wmo = (code, day = 1) => { const w = WMO.find(x => x[0] === code) || [code, '🌡️', '']; return [!day && code <= 1 ? '🌙' : w[1], w[2]]; };
  const wxKey = ci => Number.isFinite(ci.lat) && Number.isFinite(ci.lon) ? `${ci.lat.toFixed(2)},${ci.lon.toFixed(2)}` : '';
  const WX_TTL = 30 * 60e3;
  const wxGet = k => { try { const o = JSON.parse(sessionStorage.getItem('wx2:' + k)); return o && Date.now() - o.t < WX_TTL ? o.d : null; } catch { return null; } };
  async function loadWx(cities) {
    const need = [...new Set(cities.map(wxKey).filter(k => k && !wxGet(k)))];
    for (let i = 0; i < need.length; i += 50) {
      const part = need.slice(i, i + 50);
      const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + part.map(k => k.split(',')[0]).join(',') +
        '&longitude=' + part.map(k => k.split(',')[1]).join(',') +
        '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m,precipitation' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&forecast_days=4&timezone=auto&wind_speed_unit=ms';
      try {
        const j = await (await fetch(u)).json();
        [].concat(j).forEach((d, n) => d && d.current && sessionStorage.setItem('wx2:' + part[n], JSON.stringify({ t: Date.now(), d })));
      } catch {}
    }
  }
  const deg = v => `${Math.round(v)}°`;
  const at = s => (Number.isFinite(s.lat) ? s : s.city); // 날씨 기준 위치: 장소 좌표가 있으면 장소, 없으면 도시
  const where = s => s.area ? `${s.country.flag} ${esc(s.area)}` : `${s.country.flag} ${esc(s.city.name)}, ${esc(s.country.name)}`;
  function wxChip(d) {
    const [ic, tx] = wmo(d.current.weather_code, d.current.is_day);
    return `<span class="wx" title="${esc(tx)}">${ic} ${deg(d.current.temperature_2m)}<small>${esc(tx)}</small></span>`;
  }
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function wxPanel(d) {
    const c = d.current, [ic, tx] = wmo(c.weather_code, c.is_day);
    const days = d.daily.time.slice(0, 4).map((t, i) => {
      const [dic, dtx] = wmo(d.daily.weather_code[i]);
      const dt = new Date(t + 'T12:00:00');
      return `<li><b>${i ? DOW[dt.getDay()] + '요일' : '오늘'}</b><span title="${esc(dtx)}">${dic}</span>
        <span>${deg(d.daily.temperature_2m_max[i])} <i>${deg(d.daily.temperature_2m_min[i])}</i></span>
        <small>강수 ${d.daily.precipitation_probability_max[i] ?? '-'}%</small></li>`;
    }).join('');
    return `<div class="wx-now"><span class="wx-ic">${ic}</span><div><b>${deg(c.temperature_2m)}</b><span>${esc(tx)}</span></div>
      <dl><div><dt>체감</dt><dd>${deg(c.apparent_temperature)}</dd></div><div><dt>바람</dt><dd>${Math.round(c.wind_speed_10m)}m/s</dd></div>
      <div><dt>습도</dt><dd>${c.relative_humidity_2m}%</dd></div><div><dt>강수</dt><dd>${c.precipitation}mm</dd></div>
      ${d.daily.sunrise ? `<div><dt>일출</dt><dd>${d.daily.sunrise[0].slice(11, 16)}</dd></div><div><dt>일몰</dt><dd>${d.daily.sunset[0].slice(11, 16)}</dd></div>` : ''}</dl></div>
      <ul class="wx-days">${days}</ul>`;
  }
  // 화면의 자리표시(data-wx: 짧은 표시, data-wxp: 자세한 표시)를 채운다
  async function fillWx(cities) {
    await loadWx(cities);
    document.querySelectorAll('[data-wx]').forEach(e => { const d = wxGet(e.dataset.wx); if (d) e.innerHTML = wxChip(d); });
    document.querySelectorAll('[data-wxp]').forEach(e => { const d = wxGet(e.dataset.wxp); e.innerHTML = d ? wxPanel(d) : '<p class="wx-off">날씨 정보를 불러오지 못했습니다.</p>'; });
  }
  const wxSlot = ci => wxKey(ci) ? `<span class="wx-slot" data-wx="${wxKey(ci)}"></span>` : '';
  const WX_CREDIT = '날씨: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (CC BY 4.0)';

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
  const favBtn = s => `<button type="button" id="fav" aria-pressed="${isFav(s)}">${isFav(s) ? '★ 즐겨찾기됨' : '☆ 즐겨찾기'}</button>`;
  const shareBtn = '<button type="button" id="share">공유</button>';

  /* ---------- 공통 조각 ---------- */
  const badge = s => s.type === 'windy' ? '<span class="live snap">타임랩스</span>' : '<span class="live">LIVE</span>';
  const CREDIT = 'Webcams provided by <a href="https://www.windy.com/" target="_blank" rel="noopener">windy.com</a> &mdash; <a href="https://www.windy.com/webcams/add" target="_blank" rel="noopener">add a webcam</a>';
  const tile = (s, sub = true) => `<span class="tile">${img(s)}${badge(s)}
    ${clock(s.city.tz)}<span class="ov"><b>${esc(s.name)}${sub ? `<small>${s.country.flag} ${esc(s.city.name)}, ${esc(s.country.name)}</small>` : ''}</b></span></span>`;
  const camCard = s => `<a class="cam" href="${link(s)}">${tile(s, false)}
    <div class="meta"><b>${esc(s.name)}</b><span>${esc(s.channel)}<em class="kind">${esc(s.kind)}</em></span></div></a>`;
  const crumb = parts => `<nav class="crumb" aria-label="위치"><a href="#">홈</a>${parts.map(([t, h]) => `<i>/</i>${h ? `<a href="${h}">${esc(t)}</a>` : `<span>${esc(t)}</span>`}`).join('')}</nav>`;

  /* ---------- 화면: 홈 ---------- */
  function home() {
    const feat = FEATURED.map(v => all.find(s => s.video === v)).filter(Boolean);
    const cities = data.countries.reduce((n, c) => n + c.cities.length, 0);
    const snaps = all.filter(s => s.type === 'windy').length;
    return `<section class="wrap hero"><div class="hero-grid">
      <div class="h-text">
        <h1>지금 <em>거기</em>, 어때?</h1>
        <p class="lead">지도에서 나라를 누르면 그곳 관광지의 공식 라이브 카메라를 바로 볼 수 있습니다. 날씨, 붐비는 정도, 낮과 밤까지 지금 모습 그대로입니다.</p>
      </div>
      <div class="mapbox">
        <div class="map" id="map" aria-label="세계지도"><p class="map-wait">지도를 불러오는 중…</p></div>
        <div class="maptip" id="maptip" hidden></div>
        <div class="zoom" role="group" aria-label="지도 확대"><button type="button" data-zoom="in" aria-label="확대">+</button><button type="button" data-zoom="out" aria-label="축소">−</button><button type="button" data-zoom="reset" aria-label="처음 크기로" title="처음 크기로">⟲</button></div>
        <p class="map-cap"><span><i class="dot"></i>라이브 카메라${snaps ? ' &nbsp;<i class="dot snap"></i>타임랩스만 있는 곳' : ''}</span><span><b>${data.countries.length}</b>개 나라·지역 · <b>${cities}</b>개 도시 · 라이브 <b>${all.length - snaps}</b>대${snaps ? ` · 타임랩스 <b>${snaps}</b>대` : ''}</span></p>
      </div>
      <div class="mosaic">${feat.slice(0, 6).map(s => `<a href="${link(s)}">${tile(s)}</a>`).join('')}</div>
    </div></section>
    ${krBanner()}
    ${favSection()}
    <section class="wrap sec" id="explore">
      <div class="sec-h"><div><h2>나라별로 둘러보기</h2><p>대륙을 고르고 나라를 누르면 도시별 카메라가 나옵니다.</p></div></div>
      <div class="tabs" role="group" aria-label="대륙">${REGIONS.map(r => `<button data-region="${r}" aria-pressed="${r === region}">${r}</button>`).join('')}</div>
      <div class="countries" id="countries" style="margin-top:18px">${countryCards()}</div>
    </section>
    ${adSlot('home')}`;
  }
  function favSection() {
    const list = favs().map(id => all.find(s => sid(s) === id) || kAll.find(s => sid(s) === id)).filter(Boolean);
    if (!list.length) return '';
    return `<section class="wrap sec"><div class="sec-h"><div><h2>내 즐겨찾기</h2><p>이 브라우저에만 저장됩니다.</p></div></div>
      <div class="cams">${list.map(camCard).join('')}</div></section>`;
  }
  // world.svg는 tools/build-map.mjs가 feeds.json으로 만든다(npm run map)
  let mapSvg = null;
  function loadMap() {
    const box = $('map');
    if (!box) return;
    (mapSvg ? Promise.resolve(mapSvg) : fetch('world.svg').then(r => r.text()).then(t => (mapSvg = t)))
      .then(t => { if ($('map')) { $('map').innerHTML = t; zoomable($('map')); } })
      .catch(() => { box.innerHTML = '<p class="map-wait">지도를 불러오지 못했습니다.</p>'; });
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
    tip.textContent = el.dataset.label;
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
        <div class="row"><span>도시 ${c.cities.length} · 카메라 ${n}</span><span class="row-r">${wxSlot(c.cities[0])}${clock(c.tz)}</span></div>
        <div class="cities">${c.cities.map(ci => esc(ci.name)).join(' · ')}</div></div></a>`;
    }).join('');
  }

  /* ---------- 화면: 나라 / 도시 ---------- */
  function countryView(c, only) {
    const cities = only ? [only] : c.cities;
    const n = c.cities.reduce((a, ci) => a + ci.spots.length, 0);
    return `<section class="wrap">
      ${crumb(only ? [[c.name, '#' + c.id], [only.name]] : [[c.name]])}
      <div class="c-head"><div><h1><span>${c.flag}</span>${esc(only ? only.name : c.name)}</h1>
        <p>${only ? `${esc(c.name)} · 카메라 ${only.spots.length}대` : `${c.region} · 도시 ${c.cities.length}곳 · 카메라 ${n}대`}</p></div>
        <div class="c-wx">${wxSlot(only || c.cities[0])}${clock((only || c).tz)}</div></div>
      <nav class="chips" aria-label="도시"><a href="#${c.id}" aria-current="${!only}">전체</a>${c.cities.map(ci =>
        `<a href="#${c.id}/${ci.id}" aria-current="${ci === only}">${esc(ci.name)} <small>${ci.spots.length}</small></a>`).join('')}</nav>
      ${cities.map(ci => `<div class="city">
        ${only ? '' : `<div class="city-h"><h2><a href="#${c.id}/${ci.id}">${esc(ci.name)}</a></h2>${clock(ci.tz)}${wxSlot(ci)}</div>`}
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
        <div class="ctrl"><button type="button" id="sound" aria-pressed="false">소리 켜기</button>
          <button type="button" id="fs">전체 화면</button>${favBtn(s)}${shareBtn}<span>YouTube 라이브 영상 · 음소거로 자동 재생됩니다</span></div>
        <p class="livewarn" id="livewarn" hidden>지금은 생방송이 아니라 지난 방송을 다시 보여 주고 있을 수 있습니다. 화면 속 시각과 날씨가 현재와 다를 수 있어요.</p>
        <div class="w-title"><div><h1>${esc(s.name)}</h1><p>${where(s)}</p></div>
          <div class="w-time"><b data-tz="${esc(s.city.tz)}" data-big="1">${l.t}</b><span>현지 시각</span></div></div>
        ${s.country === kr ? kxSlot(s, true) : ''}
        ${wxKey(at(s)) ? `<section class="wxbox" aria-label="${esc(at(s).name)} 날씨"><h2>${esc(at(s).name)} 날씨</h2><div data-wxp="${wxKey(at(s))}"><p class="wx-off">날씨를 불러오는 중…</p></div><p class="credit">${WX_CREDIT}</p></section>` : ''}
        ${tripBox(s)}
        <div class="source"><div>영상 제공<strong>${esc(s.channel)}<em class="kind">${esc(s.kind)}</em></strong></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="${esc(ch)}" target="_blank" rel="noopener">채널 방문</a>
          <a class="btn" href="https://www.youtube.com/watch?v=${esc(s.video)}" target="_blank" rel="noopener">YouTube에서 보기</a></div></div>
        <p class="note">라이브 영상은 보통 수 초에서 1분 정도 늦게 보입니다. 영상은 ${esc(s.channel)}의 YouTube 공식 플레이어로 재생되며, 이 사이트는 영상을 저장하거나 다시 송출하지 않습니다.</p>
      </div>
      <aside class="side">
        <h3>${esc(s.city.name)}의 카메라 ${others.length}대</h3>
        <div class="side-list">${others.map(o => `<a class="mini" href="${link(o)}" aria-current="${o === s}"><span class="tile">${img(o)}</span>
          <span><b>${esc(o.name)}</b><span>${esc(o.channel)}</span></span></a>`).join('')}</div>
        ${near.length ? `<h3 style="margin-top:28px">${esc(s.country.name)}의 다른 ${s.country === kr ? '구역' : '도시'}</h3>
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
        <div class="stage"><iframe src="${esc(s.player)}" title="${esc(s.name)} 타임랩스 (Windy)" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
        <div class="ctrl">${favBtn(s)}${shareBtn}<span class="snap-note">실시간 영상이 아닌 타임랩스입니다 · 몇 분~몇 시간 간격으로 찍힌 사진</span></div>
        <div class="w-title"><div><h1>${esc(s.name)}</h1><p>${s.country.flag} ${esc(s.city.name)}, ${esc(s.country.name)}</p></div>
          <div class="w-time"><b data-tz="${esc(s.city.tz)}" data-big="1">${l.t}</b><span>현지 시각</span></div></div>
        ${wxKey(s.city) ? `<section class="wxbox" aria-label="${esc(s.city.name)} 날씨"><h2>${esc(s.city.name)} 날씨</h2><div data-wxp="${wxKey(s.city)}"><p class="wx-off">날씨를 불러오는 중…</p></div><p class="credit">${WX_CREDIT}</p></section>` : ''}
        ${tripBox(s)}
        <div class="source"><div>영상 제공<strong>Windy.com<em class="kind">웹캠 타임랩스</em></strong></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="${esc(s.page)}" target="_blank" rel="noopener">Windy에서 보기</a></div></div>
        <p class="credit">${CREDIT}</p>
        <p class="note">이 나라는 공식 라이브 영상을 아직 찾지 못해 Windy 웹캠의 타임랩스로 보여 줍니다. 사진의 권리는 각 카메라 운영자에게 있으며, 이 사이트는 사진을 저장하거나 다시 배포하지 않습니다.</p>
      </div>
      <aside class="side">
        <h3>${esc(s.city.name)}의 카메라 ${others.length}대</h3>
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
    b.textContent = muted ? '소리 켜기' : '소리 끄기';
    b.setAttribute('aria-pressed', String(!muted));
  }
  // 방송 종료·삭제·임베드 차단(오류 100/101/150) 시 원 채널 링크로 대체
  function fail(s) {
    try { player.destroy(); } catch {}
    player = null;
    const st = $('stage');
    if (st) st.innerHTML = `<div class="fallback"><div><b>지금은 이 카메라를 재생할 수 없습니다</b><br>
      <span style="color:var(--mute)">방송이 잠시 끊겼거나 채널이 설정을 바꿨을 수 있습니다.</span><br>
      <a href="https://www.youtube.com/watch?v=${esc(s.video)}" target="_blank" rel="noopener">YouTube에서 확인하기</a></div></div>`;
  }

  /* ---------- 수익화: 여행 예약 제휴 링크 + (설정 시) 광고 ----------
     monetize.json의 제휴 ID가 비어 있으면 그냥 검색 링크로 동작하고 고지 문구도 나오지 않는다.
     광고는 목록 화면에만 넣고, 영상 재생 화면(YouTube·Windy 플레이어 주변)에는 넣지 않는다. */
  const affOn = () => !!mon && Object.values(mon.partners).some(p => Object.values(p.params || {}).some(Boolean));
  function tripUrl(pid, q) {
    const p = mon.partners[pid];
    if (!p) return '';
    const u = new URL(p.url.replace('{q}', encodeURIComponent(q)));
    for (const [k, v] of Object.entries(p.params || {})) if (v) u.searchParams.set(k, v);
    return u.href;
  }
  function tripLinks(s) {
    if (!mon) return [];
    const group = s.country === kr ? s.city.id : 'world';
    const vars = { city: s.country === kr ? s.name : s.city.name, name: s.name };
    return (mon.links[group] || []).map(l => {
      const q = l.q.replace(/\{(\w+)\}/g, (_, k) => vars[k] || '');
      return { label: l.label, site: mon.partners[l.partner]?.site || '', href: tripUrl(l.partner, q) };
    }).filter(l => l.href);
  }
  const relAff = () => `noopener${affOn() ? ' sponsored' : ''}`;
  function tripBox(s, title) {
    const ls = tripLinks(s);
    if (!ls.length) return '';
    return `<section class="trip" aria-label="여행 준비"><h2>${esc(title || (s.country === kr ? s.name : s.city.name))} 여행 준비</h2>
      <div class="trip-btns">${ls.map(l => `<a class="btn" href="${esc(l.href)}" target="_blank" rel="${relAff()}">${esc(l.label)}<small>${esc(l.site)}</small></a>`).join('')}</div>
      <p class="credit">${affOn() ? esc(mon.disclosure) : '예약 사이트로 이동합니다.'}</p></section>`;
  }
  const tripMini = s => { const ls = tripLinks(s); return ls.length ? `<span class="trip-mini">${ls.map(l => `<a href="${esc(l.href)}" target="_blank" rel="${relAff()}">${esc(l.label)} ↗</a>`).join('')}</span>` : ''; };
  // 광고: adsenseClient와 슬롯 ID가 있을 때만. 없으면 아무것도 그리지 않는다.
  let adsLoaded = false;
  function adSlot(name) {
    const a = mon && mon.ads, slot = a && a.slots && a.slots[name];
    if (!a || !a.adsenseClient || !slot) return '';
    return `<aside class="wrap ad" aria-label="광고"><small>광고</small><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(a.adsenseClient)}" data-ad-slot="${esc(slot)}" data-ad-format="auto" data-full-width-responsive="true"></ins></aside>`;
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
    kr = { id: 'kr', name: '국내 스키·바다', flag: '🇰🇷', tz: 'Asia/Seoul', cities: [] };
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
  // 스키장: 기온·오늘 적설 / 바다: 파고·수온 (Open-Meteo 예보·해양 API, CC BY 4.0)
  const kxGet = k => { try { const o = JSON.parse(sessionStorage.getItem('kx:' + k)); return o && Date.now() - o.t < WX_TTL ? o.d : null; } catch { return null; } };
  async function loadKx(places) {
    const need = places.filter(p => !kxGet(p.city.id + ':' + wxKey(p)));
    const groups = { ski: need.filter(p => p.city.id === 'ski'), sea: need.filter(p => p.city.id !== 'ski') };
    const qs = ps => 'latitude=' + ps.map(p => p.lat).join(',') + '&longitude=' + ps.map(p => p.lon).join(',');
    const save = (ps, j) => [].concat(j).forEach((d, n) => d && !d.error && sessionStorage.setItem('kx:' + ps[n].city.id + ':' + wxKey(ps[n]), JSON.stringify({ t: Date.now(), d })));
    try {
      if (groups.ski.length) save(groups.ski, await (await fetch('https://api.open-meteo.com/v1/forecast?' + qs(groups.ski) +
        '&current=temperature_2m,snowfall&daily=snowfall_sum,temperature_2m_min&forecast_days=3&timezone=Asia%2FSeoul')).json());
      if (groups.sea.length) save(groups.sea, await (await fetch('https://marine-api.open-meteo.com/v1/marine?' + qs(groups.sea) +
        '&current=wave_height,sea_surface_temperature&timezone=Asia%2FSeoul')).json());
    } catch {}
  }
  const num = (v, d = 1) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
  function kxHtml(p, d) {
    if (p.city.id === 'ski') {
      const today = num(d.daily?.snowfall_sum?.[0]), next = num((d.daily?.snowfall_sum || []).slice(1).reduce((a, b) => a + (b || 0), 0));
      return `<span><i>오늘 적설</i><b>${today ? today + 'cm' : '없음'}</b></span>
        <span><i>이틀 뒤까지</i><b>${next ? next + 'cm' : '눈 소식 없음'}</b></span>
        <span><i>오늘 최저</i><b>${deg(d.daily.temperature_2m_min[0])}</b></span>`;
    }
    const wave = num(d.current?.wave_height), sst = num(d.current?.sea_surface_temperature);
    const calm = wave == null ? '' : wave < 0.5 ? '잔잔함' : wave < 1.5 ? '보통' : wave < 2.5 ? '높음' : '매우 높음';
    return `<span><i>파도 높이</i><b>${wave == null ? '-' : wave + 'm'}</b>${calm ? `<small>${calm}</small>` : ''}</span>
      <span><i>수온</i><b>${sst == null ? '-' : sst + '°'}</b></span>`;
  }
  const kxSlot = (p, big) => Number.isFinite(p.lat) ? `<div class="kx${big ? ' big' : ''}" data-kx="${esc(p.city.id + ':' + wxKey(p))}" data-kxid="${esc(p.city.id + '/' + p.id)}"></div>` : '';
  async function fillKx(places) {
    await loadKx(places);
    document.querySelectorAll('[data-kx]').forEach(e => {
      const d = kxGet(e.dataset.kx), p = places.find(x => x.city.id + '/' + x.id === e.dataset.kxid);
      if (d && p) e.innerHTML = kxHtml(p, d);
    });
  }
  const placePh = p => `<span class="snap-ph ext-ph" aria-hidden="true"><em>${p.city.icon || ''}</em><b>${esc(p.name)}</b>공식 웹캠</span>`;
  function placeCard(p) {
    if (p.video) return `<div class="place"><a class="cam" href="${link(p)}">${tile(p, false)}
      <div class="meta"><b>${esc(p.name)}</b><span>${esc(p.area)}<em class="kind">${esc(p.kind)}</em></span></div></a>
      <div class="p-row">${kxSlot(p)}${wxSlot(p)}</div>${tripMini(p)}</div>`;
    return `<div class="place"><a class="cam" href="${esc(p.page)}" target="_blank" rel="noopener">
      <span class="tile">${placePh(p)}<span class="live ext">공식 웹캠 ↗</span></span>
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
      <nav class="chips" aria-label="구역">${kr.cities.map(c => `<a href="#kr/${c.id}" aria-current="${c === sec}">${c.icon} ${esc(c.name)} <small>${c.places.length}</small></a>`).join('')}</nav>
      <p class="k-sum">${live ? `<span><i class="dot"></i>여기서 바로 보는 라이브 ${live}곳</span>` : ''}${ext ? `<span><i class="dot ext"></i>공식 홈페이지 웹캠 ${ext}곳 (새 창)</span>` : ''}</p>
      <div class="cams places">${sec.places.map(placeCard).join('')}</div>
      ${ext ? '<p class="note">‘공식 웹캠’ 표시가 있는 곳은 각 리조트 홈페이지의 웹캠 화면으로 연결됩니다. 이 사이트는 그 영상을 가져오거나 다시 보여 주지 않습니다. 시즌이 끝나면 웹캠을 닫는 곳도 있습니다.</p>' : ''}
      <p class="credit">${WX_CREDIT}${sec.id === 'sea' ? ' · 파도·수온: Open-Meteo Marine' : ''}</p>
      ${affOn() ? `<p class="credit">${esc(mon.disclosure)}</p>` : ''}
    </section>
    ${adSlot('list')}`;
  }
  function krBanner() {
    if (!kr) return '';
    return `<section class="wrap sec"><div class="sec-h"><div><h2>국내 스키장·바다</h2><p>슬로프와 해변의 지금 모습에 적설, 파도 높이, 수온까지 함께 봅니다.</p></div></div>
      <div class="kr-cards">${kr.cities.map(c => `<a class="kr-card ${c.id}" href="#kr/${c.id}"><em>${c.icon}</em><b>${esc(c.name)}</b>
        <span>${c.places.length}곳 · ${c.places.slice(0, 4).map(p => esc(p.name)).join(' · ')}${c.places.length > 4 ? ' 외' : ''}</span></a>`).join('')}</div></section>`;
  }
  function routeKr(secId, n) {
    const sec = kr.cities.find(c => c.id === secId) || kr.cities[0];
    const s = secId && n !== undefined ? sec.spots[+n] : null;
    $('view').innerHTML = s ? watchView(s) : krView(sec);
    document.title = s ? `${s.name} 라이브 — 거기어때` : `${sec.name} 라이브 카메라 — 거기어때`;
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
    const c = data.countries.find(x => x.id === cid);
    const ci = c && c.cities.find(x => x.id === ciid);
    const s = ci && ci.spots[+n];
    let html, title = '거기어때 — 세계 관광지 라이브 카메라';
    if (s) { html = watchView(s); title = `${s.name} ${s.type === 'windy' ? '타임랩스' : '라이브'} — 거기어때`; }
    else if (ci) { html = countryView(c, ci); title = `${ci.name} 라이브 카메라 — 거기어때`; }
    else if (c) { html = countryView(c); title = `${c.name} 라이브 카메라 — 거기어때`; }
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
    // 한국어 이름 + 영문(지도 이름, 주소 id) + 채널로 찾고, 여러 단어는 모두 들어 있어야 함 (예: "교토 신사", "new york")
    const words = q.split(/\s+/);
    const hay = s => s._hay || (s._hay = [s.name, s.area || '', s.city.name, s.country.name, s.channel, s.handle || '', s.country.geo || '',
      s.city.id.replace(/-/g, ' '), s.country.id.replace(/-/g, ' ')].join(' ').toLowerCase());
    const hit = [...kAll, ...all].filter(s => words.every(w => hay(s).includes(w))).slice(0, 10);
    box.innerHTML = hit.length ? hit.map(s => `<a href="${link(s)}"><b>${esc(s.name)}</b><span>${s.country.flag} ${esc(s.area || s.city.name)}</span></a>`).join('')
      : '<p>찾는 곳의 카메라가 아직 없습니다.</p>';
    box.hidden = false;
  }

  /* ---------- 이벤트 ---------- */
  document.addEventListener('click', e => {
    const cur = currentSpot();
    if (e.target.closest('#fav') && cur) {
      const on = toggleFav(cur), b = $('fav');
      b.setAttribute('aria-pressed', on); b.textContent = on ? '★ 즐겨찾기됨' : '☆ 즐겨찾기';
    }
    if (e.target.closest('#share') && cur) {
      const b = $('share'), url = location.href, title = `${cur.name} — 거기어때`;
      if (navigator.share) navigator.share({ title, url }).catch(() => {});
      else navigator.clipboard?.writeText(url).then(() => { b.textContent = '링크 복사됨'; setTimeout(() => (b.textContent = '공유'), 1800); });
    }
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
  $('q').addEventListener('input', e => search(e.target.value));
  $('q').addEventListener('keydown', e => {
    if (e.key === 'Escape') { $('results').hidden = true; e.target.blur(); }
    if (e.key === 'Enter') { const a = $('results').querySelector('a'); if (a) { location.hash = a.getAttribute('href'); $('results').hidden = true; e.target.value = ''; } }
  });
  addEventListener('hashchange', route);

  // windy.json은 배포 때 tools/windy-sync.mjs가 만든다. 없으면 YouTube 라이브만 보여 줌.
  const windy = fetch('windy.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  const korea = fetch('korea.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  const monetize = fetch('monetize.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  Promise.all([fetch('feeds.json').then(r => r.json()), windy, korea, monetize]).then(([d, w, k, m]) => {
    mon = m;
    if (w) for (const c of w.countries) if (!d.countries.some(x => x.id === c.id)) d.countries.push(Object.assign(c, { snap: true }));
    data = d; index(d);
    if (k) indexKr(k);
    if (w && w.countries.length) $('windy-credit').hidden = false;
    $('updated').textContent = d.updated;
    route();
  }).catch(() => { $('view').innerHTML = '<p class="wrap empty">카메라 목록을 불러오지 못했습니다.</p>'; });
}
