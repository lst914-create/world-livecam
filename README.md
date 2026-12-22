# 거기어때 — 세계 관광지 라이브 (프로토타입)

나라 → 도시 → 관광지를 고르면 그 장소의 공식 라이브 카메라를 보여주는 정적 웹사이트.

## 실행

```powershell
python -m http.server 5180 --directory C:\Users\PC\Desktop\world-livecam
```

브라우저에서 http://localhost:5180 을 연다. YouTube 임베드는 HTTP Referer가 필요해서
`file://`로 직접 열면 재생되지 않는다.

주소: `#japan`(나라), `#japan/osaka`(도시), `#japan/osaka/0`(카메라 재생).

## 파일

| 파일 | 역할 |
|---|---|
| `feeds.json` | 나라·도시·관광지와 영상 ID, 채널, 채널 유형 목록 |
| `index.html`, `style.css`, `app.js` | 화면: 메인(대표 카메라·대륙별 나라), 나라·도시별 카메라 목록, 재생 화면, 검색, 현지 시각. YouTube IFrame Player API로 재생하고 오류 시 원 채널 링크로 대체 |
| `verify-feeds.mjs` | 피드 점검 스크립트 |
| `channels.json` | 승인된 공식 채널 목록 |
| `tools/refresh-feeds.mjs` | 승인 채널의 라이브 자동 수집·교체 |
| `tools/windy-sync.mjs` | 빈 나라를 Windy 타임랩스로 채우는 목록 생성 |
| `tools/build-map.mjs` → `world.svg` | 메인 화면 세계지도. feeds.json의 나라(`geo`)와 도시 좌표(`lat`, `lon`)로 만든다 |

## 세계지도 다시 만들기

나라나 도시를 추가·삭제하면 지도도 다시 만든다. 지도 데이터는 Natural Earth(world-atlas).

```powershell
npm install
npm run map
```

## 피드 점검

```powershell
node verify-feeds.mjs
```

- 키 없이: YouTube 공식 oEmbed로 **임베드 허용 여부**와 **채널 소유자가 feeds.json의 handle과 같은지** 확인한다.
- `$env:YT_API_KEY="..."`를 설정하면 YouTube Data API(videos.list, 50개당 1 unit)로 **지금 라이브 중인지**도 확인한다.
- 문제가 하나라도 있으면 종료 코드 1. 매일 돌려서 죽은 피드를 교체하는 용도.

## 공식 채널 자동 수집·교체

```powershell
$env:YT_API_KEY="..."
node tools/refresh-feeds.mjs          # 미리보기
node tools/refresh-feeds.mjs --write  # feeds.json에 반영
```

- 대상은 `channels.json`의 **승인 채널**뿐이다. 새 채널은 선정 원칙을 확인한 뒤 사람이 여기에 넣는다.
- 채널이 방송을 다시 시작해 영상 ID가 바뀌면, 같은 채널에서 제목이 가장 비슷한 새 라이브로 교체한다.
- 목록에 없는 새 라이브는 `candidates.json`에만 모은다. 관광지인지, 어느 도시인지 사람이 확인하고 넣는다.
- YouTube Data API만 쓴다(채널당 하루 약 101 unit, 무료 할당량 10,000 unit으로 약 90개 채널).
- 저장소 Secrets에 `YT_API_KEY`가 있으면 매일 점검 전에 자동으로 교체하고 커밋한다.

## 빈 나라 채우기: Windy 타임랩스

```powershell
$env:WINDY_API_KEY="..."
node tools/windy-sync.mjs   # windy.json 생성 (커밋하지 않음)
npm run map                 # 지도에 타임랩스 나라를 파란색으로 추가
```

- 공식 YouTube 라이브가 없는 나라(`tools/windy-sync.mjs`의 `TARGETS`: 그리스, 중국, 동남아, 중동, 아프리카, 남미 등)만 채운다.
- 최근 3시간 안에 갱신된 카메라만, 나라당 8대·도시당 3대까지. 교통·공항·실내 분류는 뺀다.
- 약관(https://api.windy.com/webcams/terms) 때문에 지키는 것:
  - **이미지는 쓰지 않는다.** 카드는 그래픽 자리표시, 재생 화면은 API가 준 공식 타임랩스 플레이어(`webcam.player`)만 임베드.
  - 플레이어 안의 Windy 광고를 가리거나 막지 않는다.
  - 출처 문구 "Webcams provided by windy.com — add a webcam"을 카메라 목록·재생 화면·하단에 표시.
  - API 키는 GitHub Secrets(`WINDY_API_KEY`)에만 두고, 결과 파일에는 넣지 않는다.
- 배포 워크플로가 매일 목록을 새로 만들어 다시 배포한다. 키가 없으면 건너뛰고 YouTube 라이브만 배포한다.
- 공개 전에 Windy에 서면으로 확인할 것: ① 이미지 게시 제한 조항의 범위 ② 우리 광고가 붙은 사이트에서 무료 플랜 사용 가능 여부 ③ 플레이어 주소의 유효 기간.

## 편의 기능

- 즐겨찾기: 재생 화면의 ☆ 버튼. 이 브라우저의 localStorage에만 저장하고 어디에도 보내지 않는다. 메인 화면에 "내 즐겨찾기"로 모아 보여 준다.
- 공유: 휴대폰은 시스템 공유 창, 컴퓨터는 링크 복사.
- 검색: 한국어 이름에 더해 영문(나라·도시 이름)으로도 찾고, 여러 단어는 모두 들어 있는 결과만 보여 준다.
- 생방송 아님 안내: 공식 플레이어가 알려 주는 영상 정보로 녹화본이 재생 중이면 안내 문구를 띄운다.
- 홈 화면에 추가: `manifest.webmanifest`와 아이콘(`icon-*.png`, `apple-touch-icon.png`)으로 휴대폰에서 앱처럼 설치할 수 있다.

## 날씨 (Open-Meteo)

- 나라 카드, 나라·도시 화면, 재생 화면에 현재 날씨와 4일 예보를 보여 준다. 키 없이 브라우저가 직접 부른다.
- 한 화면에 필요한 도시를 한 번에 묻고 30분 동안 sessionStorage에 보관한다.
- 데이터는 CC BY 4.0: 날씨가 나오는 화면마다 "날씨: Open-Meteo.com (CC BY 4.0)"를 표시한다.
- **무료 API는 비상업 용도만 허용**(하루 1만 회 미만). 광고 등으로 수익을 내기 시작하면
  Open-Meteo 유료 구독으로 바꾸거나, 상업 이용이 허용되는 MET Norway(api.met.no)로 서버에서 받아 오는 방식으로 바꿔야 한다.

## 피드 선정 원칙 (저작권·약관상 문제없는 범위)

1. 채널이 카메라의 권리자여야 한다: 방송사, 관광청·지자체, 시설 공식 채널, 카메라를 직접 운영하는 업체.
   다른 채널 영상을 모아 재송출하거나 음악을 덧입힌 편집 채널은 쓰지 않는다
   (대법원 2021. 9. 9. 2017도19025 — 침해 게시물 링크의 방조 책임).
2. 임베드가 허용된 영상만 넣는다. 오류 코드 101/150(임베드 차단)이 나면 뺀다.
3. YouTube 공식 플레이어 그대로 재생한다. 오버레이, 플레이어 수정, 광고 차단, 재생 전 추가 단계는 넣지 않는다.
4. 영상을 저장, 캡처, 재송출, 분석하지 않는다.
5. 광고를 붙일 경우 영상만 있는 페이지가 아니라 지도·날씨·여행 정보 같은 자체 콘텐츠가 있는 페이지여야 한다.
   붙이기 전에 YouTube API 개발자 정책을 다시 확인한다.

## 썸네일

카드의 미리보기는 YouTube가 라이브 영상마다 제공하는 `hqdefault_live.jpg`(몇 분 간격으로 갱신)를
그대로 불러와 보여준다. 내려받거나 저장하지 않고, 누르면 그 영상의 공식 플레이어로 이어진다.

## 현재 범위 (2026-12-22 기준)

30개 나라·지역, 77개 도시, 175개 카메라, 승인 채널 59개. 모두 oEmbed 점검(임베드 허용·채널 소유자 일치)을 통과했다.
임베드가 막혀 제외한 후보: 센소지 가미나리몬 방향, 베를린 알렉산더 광장, 케이프타운 클리프턴 해변,
오클랜드 워터프런트, 에베레스트(2개), 포트 마이애미, 시드니 하버 파노라마.
관광지가 아니라 넣지 않은 라이브: 공항·철도, 동물원, 술집 실내, 뉴스 생중계, 음악 방송.
피드를 모으지 못한 곳: 중국 본토(YouTube 차단), 중동·이집트, 스페인·그리스(이번 검색에서는
SkylineWebcams의 음악 모음 방송만 나오고 개별 공식 캠을 찾지 못함), 동남아 일부.

## 인터넷 배포 (GitHub Pages)

`main` 브랜치에 올리면 `.github/workflows/pages.yml`이 피드를 점검한 뒤 웹 파일만 모아 배포한다.
주소는 `https://lst914-create.github.io/world-livecam/` (저장소 이름을 바꾸면 `index.html`의
canonical·og 주소와 `404.html`의 경로도 함께 바꾼다).

처음 한 번만:

1. GitHub에 공개 저장소 `world-livecam`을 만들고 push한다.
2. 저장소 Settings → Pages → Source를 **GitHub Actions**로 바꾼다.
3. (선택) Settings → Secrets and variables → Actions에 `YT_API_KEY`를 넣으면 매일 점검에서 라이브 여부까지 확인한다.
4. (선택) 같은 곳에 `WINDY_API_KEY`를 넣으면 빈 나라를 Windy 타임랩스로 채운다.

`.github/workflows/check-feeds.yml`이 매일 한국 시간 오전 6시에 피드를 점검하고, 문제가 있으면
GitHub가 저장소 소유자에게 실패 알림을 보낸다.

## 공개 전 체크리스트

- [x] 영상은 YouTube 공식 플레이어(개인정보 보호 강화 모드)로만 재생
- [x] 재생 화면마다 제공 채널과 채널 링크 표시
- [x] 저작권·권리자 요청·개인정보 안내 페이지(`about.html`)
- [x] 공유 이미지(`og.png`)는 영상 캡처 없이 그래픽으로만 제작
- [x] 자체 쿠키·분석 도구 없음
- [ ] 광고를 붙이려면 YouTube API 개발자 정책을 다시 확인
- [ ] 권리자 연락 창구를 이메일로도 받고 싶다면 `about.html`에 추가
