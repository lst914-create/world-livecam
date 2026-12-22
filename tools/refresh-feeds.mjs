// 공식 채널 라이브 자동 수집·교체: YT_API_KEY=... node tools/refresh-feeds.mjs [--write]
//
// channels.json에 있는 승인 채널만 대상으로, YouTube Data API(공식)만 사용합니다.
//  1) 채널마다 지금 라이브 중인 영상을 모읍니다. (search.list eventType=live, 채널당 100 unit)
//  2) feeds.json의 영상 중 방송이 끝난 것은, 같은 채널에서 제목이 가장 비슷한 새 라이브로 교체합니다.
//     --write 를 붙여야 feeds.json에 실제로 반영합니다. 없으면 결과만 보여 줍니다.
//  3) 아직 목록에 없는 라이브는 candidates.json에 모아 둡니다.
//     관광지인지, 어느 도시인지는 사람이 확인한 뒤 feeds.json에 넣습니다. (자동 추가하지 않음)
//
// 하루 무료 할당량 10,000 unit 기준으로 승인 채널 약 90개까지 매일 돌릴 수 있습니다.
import { readFile, writeFile } from 'node:fs/promises';

const KEY = process.env.YT_API_KEY;
if (!KEY) { console.error('YT_API_KEY 환경변수가 필요합니다.'); process.exit(2); }
const WRITE = process.argv.includes('--write');
const root = new URL('../', import.meta.url);
const feeds = JSON.parse(await readFile(new URL('feeds.json', root), 'utf8'));
const { channels } = JSON.parse(await readFile(new URL('channels.json', root), 'utf8'));

const api = async (path, params) => {
  const u = new URL('https://www.googleapis.com/youtube/v3/' + path);
  for (const [k, v] of Object.entries({ ...params, key: KEY })) u.searchParams.set(k, v);
  const r = await fetch(u);
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${j.error?.message || r.status}`);
  return j;
};
const words = t => new Set(t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(w => w.length > 1));
const similar = (a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(1, Math.min(A.size, B.size)); };

// 1) 승인 채널의 지금 라이브
const liveByHandle = {};
for (const ch of channels) {
  const c = await api('channels', { part: 'id', forHandle: ch.handle });
  const id = c.items?.[0]?.id;
  if (!id) { console.warn('채널을 찾지 못함:', ch.handle); continue; }
  const s = await api('search', { part: 'snippet', channelId: id, eventType: 'live', type: 'video', maxResults: 50 });
  liveByHandle[ch.handle] = s.items.map(it => ({ video: it.id.videoId, title: it.snippet.title }));
}

// 2) 현재 목록의 방송 상태와 제목
const spots = feeds.countries.flatMap(c => c.cities.flatMap(ci => ci.spots.map(s => ({ s, where: `${c.name} > ${ci.name}` }))));
const info = {};
for (let i = 0; i < spots.length; i += 50) {
  const ids = spots.slice(i, i + 50).map(x => x.s.video).join(',');
  const j = await api('videos', { part: 'snippet,status', id: ids });
  for (const it of j.items) info[it.id] = it;
}
const used = new Set(spots.map(x => x.s.video));
const replaced = [], dead = [];
for (const { s, where } of spots) {
  const it = info[s.video];
  if (it?.snippet.liveBroadcastContent === 'live' && it.status.embeddable) continue;
  const oldTitle = it?.snippet.title || s.name;
  const best = (liveByHandle[s.handle] || []).filter(v => !used.has(v.video))
    .map(v => ({ ...v, score: similar(oldTitle, v.title) })).sort((a, b) => b.score - a.score)[0];
  if (best && best.score >= 0.5) {
    replaced.push({ 위치: where, 관광지: s.name, 이전: s.video, 새영상: best.video, 제목: best.title.slice(0, 50) });
    used.add(best.video); s.video = best.video;
  } else dead.push({ 위치: where, 관광지: s.name, 영상: s.video, 상태: it ? '방송 아님' : '삭제/비공개' });
}

// 3) 새 후보
const candidates = Object.entries(liveByHandle).flatMap(([handle, vs]) =>
  vs.filter(v => !used.has(v.video)).map(v => ({ handle, ...v })));
await writeFile(new URL('candidates.json', root), JSON.stringify({ collected: new Date().toISOString(), candidates }, null, 2) + '\n');

if (replaced.length) { console.log('\n교체' + (WRITE ? '' : ' (미리보기, --write로 반영)')); console.table(replaced); }
if (dead.length) { console.log('\n교체할 방송을 못 찾음 (사람 확인 필요)'); console.table(dead); }
console.log(`\n새 후보 ${candidates.length}개를 candidates.json에 저장했습니다.`);
if (WRITE && replaced.length) {
  feeds.updated = new Date().toISOString().slice(0, 10);
  await writeFile(new URL('feeds.json', root), JSON.stringify(feeds, null, 2) + '\n');
  console.log('feeds.json 갱신 완료');
}
