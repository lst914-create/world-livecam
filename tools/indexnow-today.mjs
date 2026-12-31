// 오늘(한국 시간) 공개된 예약 글의 주소만 IndexNow(Bing·Naver·Yandex 등)에 알린다.
// 배포 워크플로가 한국 시간 자정 직후 실행에서 한 번 부른다. 키가 없거나 오늘 글이 없으면 조용히 끝난다.
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const mon = JSON.parse(readFileSync('monetize.json', 'utf8'));
const domain = (mon.site?.domain || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
const key = (mon.site?.indexnowKey || '').trim();
if (!domain || !key || !existsSync('content/articles')) process.exit(0);

const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const urlList = [];
for (const f of readdirSync('content/articles')) {
  const m = f.match(/^(.+)\.(en|ko)\.md$/);
  if (!m) continue;
  const date = (readFileSync(`content/articles/${f}`, 'utf8').match(/^date:\s*(\S+)/m) || [])[1];
  if (date === today) urlList.push(`https://${domain}/${m[2] === 'ko' ? 'ko/' : ''}guide/articles/${m[1]}/`);
}
if (!urlList.length) { console.log('오늘 공개된 글 없음', today); process.exit(0); }
urlList.push(`https://${domain}/guide/`, `https://${domain}/ko/guide/`);

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: domain, key, keyLocation: `https://${domain}/${key}.txt`, urlList })
});
console.log(`IndexNow: ${urlList.length}개 주소 → HTTP ${res.status}`);
