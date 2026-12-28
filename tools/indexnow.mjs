// sitemap.xml의 주소를 IndexNow(Bing·Naver·Yandex)에 한 번에 제출해 검색 반영 속도를 높인다.
// 사전 준비: monetize.json의 site.indexnowKey에 임의의 영숫자 키(8~128자)를 넣고 배포한다.
// 실행: node tools/indexnow.mjs [sitemap경로]
import { readFileSync, existsSync } from 'node:fs';

const mon = JSON.parse(readFileSync('monetize.json', 'utf8'));
const domain = (mon.site?.domain || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
const key = (mon.site?.indexnowKey || '').trim();
if (!domain || !key) {
  console.log('monetize.json에 site.domain 또는 site.indexnowKey가 비어 있습니다. 먼저 설정하고 배포하세요.');
  process.exit(0);
}

const smPath = process.argv[2] || (existsSync('_site/sitemap.xml') ? '_site/sitemap.xml' : 'sitemap.xml');
const xml = readFileSync(smPath, 'utf8');
const urlList = [...xml.matchAll(/<loc>(https?:\/\/[^<]+)<\/loc>/g)].map(m => m[1]).slice(0, 10000);
if (!urlList.length) {
  console.log('제출할 URL이 없습니다:', smPath);
  process.exit(1);
}

const body = {
  host: domain,
  key,
  keyLocation: `https://${domain}/${key}.txt`,
  urlList
};

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(body)
});

console.log(`IndexNow 제출: ${urlList.length}개 URL → HTTP ${res.status} ${res.statusText}`);
if (!res.ok) console.log(await res.text());
