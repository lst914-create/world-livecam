/* ViewMundo 방문 집계: 페이지를 볼 때마다 경로·제목·언어·(첫 페이지만) 이전 사이트 주소를 보낸다.
   쿠키를 쓰지 않고, 이 브라우저에 아무것도 저장하지 않는다. 관리자 화면(/stats/)에 로그인한 브라우저는 세지 않는다. */
(function () {
  var U = 'https://viewmundo-api.viewmundo-api.workers.dev/p', first = 1;
  function send() {
    if (!/(^|\.)viewmundo\.com$/.test(location.hostname)) return; // 로컬 미리보기·다른 주소는 세지 않는다
    try { if (localStorage.getItem('vm_stats_key')) return; } catch (e) {}
    var b = JSON.stringify({ p: location.pathname + location.hash, t: document.title, l: (document.documentElement.lang || 'en').slice(0, 2), r: first ? document.referrer : '', e: first });
    first = 0;
    try { if (!navigator.sendBeacon(U, b)) throw 0; } catch (e) { try { fetch(U, { method: 'POST', body: b, keepalive: true, mode: 'no-cors' }); } catch (x) {} }
  }
  window.vmHit = send;
  // 라이브 지도 앱은 화면을 바꿀 때마다 스스로 부른다
  if (!window.vmApp) { if (document.readyState === 'complete') send(); else addEventListener('load', send); }
})();
