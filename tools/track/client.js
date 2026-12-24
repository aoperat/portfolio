/* 방문자 활동 기록 (방문자 브라우저에서 도는 쪽).
   web(nginx)이 모든 페이지 끝에 이 파일을 끼워 넣는다. 저장소의 HTML 에는 들어 있지 않다.
   적는 것: 들어온 주소, 구간별로 화면에 보인 시간, 누른 링크·버튼, 재생한 영상, 연 팝업, 언어 전환, 나갈 때까지의 시간과 내려간 위치.
   적지 않는 것: 입력 내용, 마우스 움직임, 쿠키. 탭이 가려져 있는 동안은 시간을 세지 않는다.
   받는 쪽은 tools/track/server.mjs. 어떤 오류도 페이지로 새지 않게 전체를 try 로 감싼다. */
(function () {
  try {
    var me = document.currentScript;
    if (!me || !me.src) return;
    if (window.top !== window) return;   // 다른 페이지 안에 끼워 넣은 화면(iframe)은 방문으로 치지 않는다
    var url = me.src.replace(/\.js(\?.*)?$/, '');
    var loc = location, nav = navigator, doc = document;
    var params = new URLSearchParams(loc.search);

    /* 내 방문 표시: 공개 주소를 ?own=1 로 한 번 열면 이 브라우저에 남고, ?own=0 으로 지운다. localhost 는 언제나 내 방문. */
    var own = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname);
    try {
      if (params.get('own') === '1') localStorage.setItem('pf-own', '1');
      if (params.get('own') === '0') localStorage.removeItem('pf-own');
      own = own || localStorage.getItem('pf-own') === '1';
    } catch (e) {}
    if (!own && (nav.webdriver || /bot|crawl|spider|headless|lighthouse|preview/i.test(nav.userAgent))) return;

    function rid() {
      var a = new Uint8Array(12), s = '';
      crypto.getRandomValues(a);
      for (var i = 0; i < a.length; i++) s += (a[i] % 36).toString(36);
      return s;
    }
    var v = rid(), g = v;   // v: 이 페이지를 연 한 번. g: 같은 탭에서 이어 본 페이지들의 묶음.
    try { g = sessionStorage.getItem('pf-g') || v; sessionStorage.setItem('pf-g', g); } catch (e) {}

    /* 화면이 보인 시간만 흐르는 시계 */
    var acc = 0, since = doc.visibilityState === 'hidden' ? -1 : performance.now();
    function clock() { return Math.round(acc + (since < 0 ? 0 : performance.now() - since)); }

    var queue = [], seq = 0;
    function push(k, o) { o = o || {}; o.t = clock(); o.k = k; queue.push(o); }
    function cut(s, n) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n); }
    function send() {
      while (queue.length) {
        var body = JSON.stringify({ v: v, g: g, seq: seq++, own: own, p: loc.pathname, events: queue.splice(0, 20) });
        if (!(nav.sendBeacon && nav.sendBeacon(url, body))) {
          fetch(url, { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(function () {});
        }
      }
    }

    /* 구간: id 가 있는 section 과 article. 화면 가운데 줄에 걸친 것 중 가장 안쪽 하나를 "지금 보는 구간"으로 친다. */
    var SEC = 'section[id], article[id]';
    function current() {
      var mid = innerHeight / 2, list = doc.querySelectorAll(SEC), found = '';
      for (var i = 0; i < list.length; i++) {
        var r = list[i].getBoundingClientRect();
        if (r.height > 0 && r.top <= mid && r.bottom > mid) found = list[i].id;   // 문서 순서상 뒤에 오는 것이 더 안쪽
      }
      return found;
    }
    function sectionOf(el) { var s = el.closest && el.closest(SEC); return s ? s.id : cur; }

    var cur = '', curAt = 0, scroll = 0;
    /* 지금 구간에 머문 시간을 한 조각으로 적는다. 1초가 안 되면 적지 않는다.
       moved: 구간이 바뀐 경우. 이때는 짧은 조각을 버린다. 15초마다 보낼 때는 버리지 않고 다음 조각에 이어 붙인다. */
    function closeSegment(moved) {
      var now = clock();
      if (cur && now - curAt >= 1000) { queue.push({ t: now, k: 'sec', s: cut(cur, 40), n: now - curAt }); curAt = now; }
      else if (moved) curAt = now;
    }
    function look() {
      if (since < 0) return;
      var el = doc.documentElement, total = Math.max(el.scrollHeight, 1);
      scroll = Math.max(scroll, Math.min(100, Math.round(100 * (scrollY + innerHeight) / total)));
      var now = current();
      if (now !== cur) { closeSegment(true); cur = now; }
    }
    function leave() { queue.push({ t: clock(), k: 'leave', d: { ms: clock(), scroll: scroll } }); }
    function flush() { look(); closeSegment(false); leave(); send(); }

    var ref = doc.referrer, from = '';
    try { if (ref && new URL(ref).hostname !== loc.hostname) from = new URL(ref).hostname; } catch (e) {}
    push('enter', { d: {
      path: loc.pathname, ref: cut(params.get('ref'), 60), from: from,
      lang: cut(window.PF_LANG || doc.documentElement.lang, 5), w: innerWidth, h: innerHeight,
      dev: matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 820 ? 'mobile' : 'pc',
    } });

    doc.addEventListener('click', function (e) {
      var el = e.target && e.target.closest && e.target.closest('a, button, summary, [role="button"]');
      if (!el) return;
      var set = el.closest('[data-lang-set]');
      if (set) { push('lang', { l: cut(set.getAttribute('data-lang-set'), 5) }); return; }
      var img = el.querySelector && el.querySelector('img[alt]');
      var label = cut(el.getAttribute('aria-label') || el.textContent || el.title || (img && img.alt), 60);
      var href = '';
      if (el.tagName === 'A' && el.href) {
        try { var u = new URL(el.href); href = u.host === loc.host ? u.pathname + u.search + u.hash : u.href; } catch (x) {}
      }
      push('click', { s: cut(sectionOf(el), 40), l: label, h: cut(href, 300) });
    }, true);

    /* 영상: 방문자가 눌러서 재생한 것만 적는다(화면에 들어오면 저절로 도는 영상은 빼려고, 방금 누른 동작이 있었는지 본다). 영상마다 한 번. */
    var played = new WeakSet();
    doc.addEventListener('play', function (e) {
      var el = e.target;
      if (!el || el.tagName !== 'VIDEO' || played.has(el)) return;
      if (nav.userActivation && !nav.userActivation.isActive) return;
      played.add(el);
      var src = el.currentSrc || (el.querySelector('source') || {}).src || el.poster || '';
      push('video', { s: cut(sectionOf(el), 40), l: cut(src.split(/[?#]/)[0].split('/').pop(), 60) });
    }, true);

    if (window.MutationObserver) {
      var seen = new MutationObserver(function (list) {
        for (var i = 0; i < list.length; i++) if (list[i].target.open) push('dialog', { l: cut(list[i].target.id, 60) });
      });
      var dialogs = doc.querySelectorAll('dialog');
      for (var i = 0; i < dialogs.length; i++) seen.observe(dialogs[i], { attributes: true, attributeFilter: ['open'] });
    }

    doc.addEventListener('visibilitychange', function () {
      if (doc.visibilityState === 'hidden') {
        flush();
        if (since >= 0) { acc += performance.now() - since; since = -1; }
      } else if (since < 0) {
        since = performance.now(); curAt = clock();
      }
    });
    addEventListener('pagehide', function () { if (since >= 0) flush(); });
    setInterval(look, 500);
    setInterval(function () { if (since >= 0) flush(); }, 15000);
    look(); curAt = 0; send();
  } catch (e) {}
})();
