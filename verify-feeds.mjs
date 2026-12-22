// 피드 점검: node verify-feeds.mjs
// 1) YouTube 공식 oEmbed로 임베드 허용 여부와 채널 소유자(handle)가 feeds.json과 같은지 확인 (키 불필요)
// 2) 환경변수 YT_API_KEY가 있으면 YouTube Data API(videos.list)로 지금 라이브 중인지도 확인
//    (50개당 1 unit. 웹페이지 스크래핑은 하지 않음)
import { readFile } from 'node:fs/promises';

const feeds = JSON.parse(await readFile(new URL('./feeds.json', import.meta.url), 'utf8'));
const spots = feeds.countries.flatMap(c => c.cities.flatMap(ci =>
  ci.spots.map(s => ({ ...s, where: `${c.name} > ${ci.name}` }))));
// 국내 스키·바다(korea.json): YouTube 라이브만 점검(공식 웹캠 링크는 리조트 사이트로 연결만 함)
const korea = JSON.parse(await readFile(new URL('./korea.json', import.meta.url), 'utf8'));
for (const sec of korea.sections) for (const p of sec.places) if (p.video) spots.push({ ...p, where: `국내 > ${sec.name}` });

const rows = [];
for (const s of spots) {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + s.video)}`;
  const r = await fetch(url);
  let embed = r.ok ? 'OK' : (r.status === 401 ? '임베드 차단' : r.status === 404 ? '없음/비공개' : `HTTP ${r.status}`);
  if (r.ok) {
    const j = await r.json();
    const owner = decodeURIComponent((j.author_url || '').split('/').pop());
    // 방송 시간 밖인 라이브는 oEmbed가 채널 정보를 비워 보냄: 임베드는 허용이므로 경고만
    if (!owner) embed = 'OK';
    else if (owner.toLowerCase() !== s.handle.toLowerCase()) embed = `채널 불일치(${owner})`;
  }
  rows.push({ ...s, embed, live: '-' });
}

const key = process.env.YT_API_KEY;
if (key) {
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50);
    const u = `https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=${batch.map(b => b.video).join(',')}&key=${key}`;
    const j = await (await fetch(u)).json();
    const byId = Object.fromEntries((j.items || []).map(it => [it.id, it]));
    for (const b of batch) {
      const it = byId[b.video];
      b.live = !it ? '없음' : it.snippet.liveBroadcastContent === 'live' ? 'LIVE' : '방송 아님';
      if (it && !it.status.embeddable) b.embed = '임베드 차단';
    }
  }
}

const bad = rows.filter(r => r.embed !== 'OK' || (key && r.live !== 'LIVE'));
console.table(rows.map(r => ({ 위치: r.where, 관광지: r.name, 영상: r.video, 임베드: r.embed, 라이브: r.live })));
console.log(`\n전체 ${rows.length}개 중 문제 ${bad.length}개${key ? '' : ' (라이브 여부는 YT_API_KEY 설정 시 확인)'}`);
process.exitCode = bad.length ? 1 : 0;
