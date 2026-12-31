// 세계지도 world.svg 생성: npm run map
// feeds.json의 나라(geo 이름)와 도시 좌표(lat, lon)로 클릭 가능한 나라와 도시 점을 만든다.
// 지도 데이터: Natural Earth (world-atlas 110m, 홍콩만 50m에서 가져옴)
import { readFile, writeFile } from 'node:fs/promises';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';

const root = new URL('../', import.meta.url);
const read = async p => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const feeds = await read('feeds.json');
// 배포 때 tools/windy-sync.mjs가 만든 windy.json이 있으면 타임랩스 나라도 (다른 색으로) 넣는다
try {
  const w = await read('windy.json');
  for (const c of w.countries) if (!feeds.countries.some(x => x.id === c.id)) feeds.countries.push({ ...c, snap: true });
} catch {}
const t110 = await read('node_modules/world-atlas/countries-110m.json');
const t50 = await read('node_modules/world-atlas/countries-50m.json');

const world = feature(t110, t110.objects.countries).features.filter(f => f.properties.name !== 'Antarctica');
const have = new Set(world.map(f => f.properties.name));
// 110m에 없는 작은 지역은 50m에서 보충
for (const c of feeds.countries) {
  if (c.geo && !have.has(c.geo)) {
    const f = feature(t50, t50.objects.countries).features.find(x => x.properties.name === c.geo);
    if (f) world.push(f); else console.warn('지도에 없음:', c.geo);
  }
}

const W = 1000, H = 520;
const projection = geoNaturalEarth1().fitExtent([[4, 4], [W - 4, H - 4]], { type: 'FeatureCollection', features: world });
const path = geoPath(projection).digits(1);
const byGeo = new Map(feeds.countries.filter(c => c.geo).map(c => [c.geo, c]));
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

const lands = world.map(f => {
  const c = byGeo.get(f.properties.name);
  const d = path(f);
  if (!d) return '';
  if (!c) return `<path d="${d}"/>`;
  const n = c.cities.reduce((a, ci) => a + ci.spots.filter(s => !s.off).length, 0);
  return `<path class="has${c.snap ? ' snap' : ''}" data-c="${c.id}" data-label="${esc(`${c.name} · ${c.snap ? "타임랩스" : "카메라"} ${n}대`)}" d="${d}"/>`;
}).join('');

const dots = feeds.countries.flatMap(c => c.cities.filter(ci => Number.isFinite(ci.lat) && Number.isFinite(ci.lon)).map(ci => {
  const [x, y] = projection([ci.lon, ci.lat]);
  return `<circle${c.snap ? ' class="snap"' : ''} cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" data-c="${c.id}" data-city="${ci.id}" data-label="${esc(`${ci.name}, ${c.name} · 카메라 ${ci.spots.length}대`)}"/>`;
})).join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="라이브 카메라가 있는 나라 지도"><g class="land">${lands}</g><g class="dots">${dots}</g></svg>\n`;
await writeFile(new URL('world.svg', root), svg);
console.log(`world.svg ${(svg.length / 1024).toFixed(0)} KB, 나라 ${byGeo.size}, 도시 점 ${dots.split('<circle').length - 1}`);
