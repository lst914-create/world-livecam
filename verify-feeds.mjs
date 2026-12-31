// 피드 점검: node verify-feeds.mjs
// 1) YouTube 공식 oEmbed로 임베드 허용 여부와 채널 소유자(handle)가 feeds.json과 같은지 확인 (키 불필요)
// 2) 환경변수 YT_API_KEY가 있으면 YouTube Data API(videos.list)로 지금 라이브 중인지도 확인
//    (50개당 1 unit. 웹페이지 스크래핑은 하지 않음)
// 3) --mark-off: 배포용. 문제 있는 카메라에 off:true를 붙여 feeds.json·korea.json을 고쳐 쓰고(배포 작업 공간에서만, 커밋하지 않음)
//    배포는 계속한다. 단 문제가 MAX_OFF개를 넘으면 YouTube 쪽 일시 장애로 보고 배포를 멈춘다(지금 사이트 유지).
import { readFile, writeFile } from 'node:fs/promises';
const MARK_OFF = process.argv.includes('--mark-off');
const MAX_OFF = 10;

const feeds = JSON.parse(await readFile(new URL('./feeds.json', import.meta.url), 'utf8'));
const spots = feeds.countries.flatMap(c => c.cities.flatMap(ci =>
  ci.spots.map(s => ({ ...s, ref: s, where: `${c.name} > ${ci.name}` }))));
// 국내 스키·바다(korea.json): YouTube 라이브만 점검(공식 웹캠 링크는 리조트 사이트로 연결만 함)
const korea = JSON.parse(await readFile(new URL('./korea.json', import.meta.url), 'utf8'));
for (const sec of korea.sections) for (const p of sec.places) if (p.video) spots.push({ ...p, ref: p, where: `국내 > ${sec.name}` });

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
if (MARK_OFF) {
  if (bad.length > MAX_OFF) {
    console.log(`::error::문제 카메라가 ${bad.length}개로 너무 많습니다. 일시 장애일 수 있어 배포를 멈추고 지금 사이트를 유지합니다.`);
    process.exitCode = 1;
  } else {
    for (const b of bad) { b.ref.off = true; console.log(`::warning::숨김 처리: ${b.where} > ${b.name} (${b.video}) — ${b.embed}${key ? ' / ' + b.live : ''}`); }
    if (bad.length) {
      await writeFile(new URL('./feeds.json', import.meta.url), JSON.stringify(feeds, null, 2) + '\n');
      await writeFile(new URL('./korea.json', import.meta.url), JSON.stringify(korea, null, 2) + '\n');
    }
    console.log(`이번 배포에서 ${bad.length}개를 숨기고 계속합니다. 저장소의 feeds.json에서 영구히 빼거나 교체하세요.`);
    process.exitCode = 0;
  }
} else process.exitCode = bad.length ? 1 : 0;
