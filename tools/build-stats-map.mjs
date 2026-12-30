// 관리자 통계 화면(stats/)용 세계지도: 나라마다 ISO 두 글자 코드(data-c)를 붙인다. node tools/build-stats-map.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';

const root = new URL('../', import.meta.url);
const t = JSON.parse(await readFile(new URL('node_modules/world-atlas/countries-110m.json', root), 'utf8'));
const world = feature(t, t.objects.countries).features.filter(f => f.properties.name !== 'Antarctica');
// 지도 이름 → ISO 코드: 영어 국가명으로 맞추고, 다른 표기는 직접 적는다
const dn = new Intl.DisplayNames('en', { type: 'region' }), byName = new Map();
for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
  const code = String.fromCharCode(a, b);
  try { const n = dn.of(code); if (n && n !== code) byName.set(n, code); } catch {}
}
const FIX = { 'United States of America': 'US', 'Dem. Rep. Congo': 'CD', Congo: 'CG', 'Central African Rep.': 'CF', 'S. Sudan': 'SS', 'Eq. Guinea': 'GQ', 'Bosnia and Herz.': 'BA', 'Dominican Rep.': 'DO', 'Solomon Is.': 'SB', 'Falkland Is.': 'FK', 'Fr. S. Antarctic Lands': 'TF', 'N. Cyprus': 'CY', Somaliland: 'SO', Kosovo: 'XK', 'W. Sahara': 'EH', "Côte d'Ivoire": 'CI', eSwatini: 'SZ', Macedonia: 'MK', 'North Macedonia': 'MK', Czechia: 'CZ', 'Timor-Leste': 'TL', Myanmar: 'MM', 'Puerto Rico': 'PR', Palestine: 'PS', Taiwan: 'TW', Greenland: 'GL', 'New Caledonia': 'NC', 'Turkey': 'TR', 'Russia': 'RU', 'South Korea': 'KR', 'North Korea': 'KP', 'Vietnam': 'VN', 'Laos': 'LA', 'Syria': 'SY', 'Iran': 'IR', 'Moldova': 'MD', 'Tanzania': 'TZ', 'Bolivia': 'BO', 'Venezuela': 'VE', 'Brunei': 'BN', 'Gambia': 'GM', 'Bahamas': 'BS', 'Trinidad and Tobago': 'TT', 'Guinea-Bissau': 'GW' };
const W = 1000, H = 520;
const path = geoPath(geoNaturalEarth1().fitExtent([[4, 4], [W - 4, H - 4]], { type: 'FeatureCollection', features: world })).digits(1);
const miss = [];
const out = world.map(f => {
  const n = f.properties.name, c = FIX[n] || byName.get(n);
  if (!c) miss.push(n);
  const d = path(f);
  return d ? `<path${c ? ` data-c="${c}"` : ''} d="${d}"/>` : '';
}).join('');
await writeFile(new URL('stats/map.svg', root), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${out}</svg>\n`);
console.log('map.svg', world.length, '나라, 코드 없음:', miss.join(', ') || '없음');
