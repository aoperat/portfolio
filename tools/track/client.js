/* 방문자 활동 기록 (방문자 브라우저에서 도는 쪽).
   web(nginx)이 모든 페이지 끝에 이 파일을 끼워 넣는다. 저장소의 HTML 에는 들어 있지 않다.
   끝에 피드백 질문도 붙인다(아래 "피드백 질문").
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

    /* ---------- 피드백 질문 ----------
       연락처 구간(#contact)이 있는 페이지의 맨 끝에 "어땠나요?" 를 한 번 묻는다.
       평가 하나를 누르면 바로 저장되고, 이유와 한마디는 골라도 되고 안 골라도 된다.
       이름이나 연락처는 묻지 않는다. 받는 쪽은 server.mjs 의 POST /f. */
    try {
      (function () {
        var contact = doc.getElementById('contact');
        if (!contact || doc.querySelector('.pf-fb')) return;
        var lang = cut(window.PF_LANG || doc.documentElement.lang, 5) === 'ko' ? 'ko' : 'en';
        var T = lang === 'ko' ? {
          aria: '포트폴리오 피드백', q: '끝까지 봐 주셔서 고맙습니다.<br>이 포트폴리오, 어땠나요?',
          good: '좋았어요', ok: '보통이에요', bad: '아쉬웠어요',
          sub: '어떤 점이 그랬나요? 해당하는 것을 골라 주세요. 안 골라도 됩니다.',
          clear: '어떤 일을 하는 사람인지 분명했어요', concrete: '사례가 구체적이었어요', easy: '보기 편했어요',
          long: '너무 길었어요', unclear: '무엇을 잘하는지 잘 안 보였어요', hard: '사례 설명이 어려웠어요',
          heavy: '화면이 무겁거나 느렸어요', more: '더 보고 싶은 내용이 있었어요',
          text: '한마디 남겨 주시면 고치는 데 큰 도움이 됩니다. (선택)', send: '보내기',
          note: '이름이나 연락처는 묻지 않습니다. 답은 이 포트폴리오를 고치는 데만 씁니다.',
          thanks: '고맙습니다. 고치는 데 쓰겠습니다.',
        } : {
          aria: 'Portfolio feedback', q: 'Thanks for reading this far.<br>How was this portfolio?',
          good: 'Good', ok: 'It was okay', bad: 'It fell short',
          sub: 'What made you say that? Pick any that apply, or skip.',
          clear: 'It was clear what you do', concrete: 'The case studies were concrete', easy: 'Easy to read',
          long: 'Too long', unclear: "Hard to tell what you're good at", hard: 'The case studies were hard to follow',
          heavy: 'The page felt heavy or slow', more: "I wanted to see something that wasn't here",
          text: 'A sentence or two would help a lot. (optional)', send: 'Send',
          note: 'No name or contact details are asked. Answers are only used to improve this portfolio.',
          thanks: "Thank you. I'll put this to use.",
        };
        var REASONS = { good: ['clear', 'concrete', 'easy', 'more'], ok: ['long', 'unclear', 'hard', 'heavy', 'more'], bad: ['long', 'unclear', 'hard', 'heavy', 'more'] };

        var css = doc.createElement('style');
        css.textContent =
          '.pf-fb{position:relative;z-index:1;max-width:760px;margin-top:clamp(32px,5vw,60px);padding:22px 22px 20px;border:1px solid var(--line,rgba(150,210,204,.16));border-radius:4px;background:rgba(5,9,13,.55);color:var(--ink,#e8efee);font-family:var(--f-body,system-ui,sans-serif);text-align:left}' +
          '.pf-fb p{margin:0}.pf-fb-q:focus{outline:none}' +
          '.pf-fb-k{display:block;margin-bottom:8px;font-family:var(--f-mono,ui-monospace,monospace);font-size:11.5px;letter-spacing:.12em;color:var(--ice,#7fd6cc)}' +
          '.pf-fb-q{font-family:var(--f-display,serif);font-weight:700;font-size:clamp(19px,2.2vw,24px);line-height:1.45;letter-spacing:-.02em}' +
          '.pf-fb-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}' +
          '.pf-fb button{font:inherit;font-size:15px;line-height:1.4;padding:9px 16px;color:var(--ink,#e8efee);background:rgba(5,9,13,.4);border:1px solid var(--line,rgba(150,210,204,.16));border-radius:3px;cursor:pointer;transition:color .2s,border-color .2s,background .2s}' +
          '.pf-fb button:hover,.pf-fb button:focus-visible{border-color:var(--ice,#7fd6cc);background:rgba(127,214,204,.08)}' +
          '.pf-fb button[aria-pressed="true"]{border-color:var(--ice,#7fd6cc);color:var(--ice,#7fd6cc);background:rgba(127,214,204,.14)}' +
          '.pf-fb-more{margin-top:20px;padding-top:18px;border-top:1px solid var(--line,rgba(150,210,204,.16))}' +
          '.pf-fb-more[hidden]{display:none}' +
          '.pf-fb-sub{font-size:15px;line-height:1.6;color:var(--dim,#b5c5c5)}' +
          '.pf-fb-more .pf-fb-row button{font-size:14px;padding:7px 12px}' +
          '.pf-fb textarea{display:block;width:100%;min-height:84px;margin-top:14px;padding:10px 12px;font:inherit;font-size:15px;line-height:1.6;color:var(--ink,#e8efee);background:rgba(5,9,13,.5);border:1px solid var(--line,rgba(150,210,204,.16));border-radius:3px;resize:vertical}' +
          '.pf-fb textarea:focus-visible{outline:none;border-color:var(--ice,#7fd6cc)}' +
          '.pf-fb textarea::placeholder{color:var(--faint,#8ea3a5)}' +
          '.pf-fb .pf-fb-send{margin-top:12px;font-weight:600;color:#05090d;background:var(--ice,#7fd6cc);border-color:var(--ice,#7fd6cc)}' +
          '.pf-fb .pf-fb-send:hover,.pf-fb .pf-fb-send:focus-visible{color:#05090d;background:#a5e6de}' +
          '.pf-fb .pf-fb-note{margin-top:12px;font-size:13px;line-height:1.6;color:var(--faint,#8ea3a5)}';
        doc.head.appendChild(css);

        var box = doc.createElement('aside');
        box.className = 'pf-fb';
        box.setAttribute('aria-label', T.aria);
        var done = false;
        try { done = sessionStorage.getItem('pf-fb') === '1'; } catch (e) {}
        function thanks() { box.innerHTML = '<span class="pf-fb-k">FEEDBACK</span><p class="pf-fb-q" role="status" tabindex="-1">' + T.thanks + '</p>'; }
        function btn(key, cls) { return '<button type="button" aria-pressed="false" data-fb="' + key + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + T[key] + '</button>'; }

        if (done) thanks();
        else {
          box.innerHTML = '<span class="pf-fb-k">FEEDBACK</span><p class="pf-fb-q" id="pf-fb-q">' + T.q + '</p>' +
            '<div class="pf-fb-row" role="group" aria-labelledby="pf-fb-q" data-fb-rate>' + btn('good') + btn('ok') + btn('bad') + '</div>' +
            '<div class="pf-fb-more" hidden><p class="pf-fb-sub" id="pf-fb-sub">' + T.sub + '</p><div class="pf-fb-row" role="group" aria-labelledby="pf-fb-sub" data-fb-why></div>' +
            '<textarea maxlength="1000"></textarea><button type="button" class="pf-fb-send">' + T.send + '</button></div>' +
            '<p class="pf-fb-note">' + T.note + '</p>';
          var area = box.querySelector('textarea');
          area.placeholder = T.text; area.setAttribute('aria-label', T.text);
        }
        var anchor = contact.querySelector('.contact-top');
        if (anchor) anchor.insertAdjacentElement('afterend', box); else contact.appendChild(box);
        if (done) return;

        var rating = '', picked = {}, posts = 0;
        var more = box.querySelector('.pf-fb-more'), why = box.querySelector('[data-fb-why]');
        function post() {
          var tags = REASONS[rating].filter(function (k) { return picked[k]; });
          var body = JSON.stringify({ v: v, g: g, own: own, p: loc.pathname, lang: lang, rating: rating, tags: tags, text: area.value.trim().slice(0, 1000), n: ++posts });
          var to = url.replace(/t$/, 'f');
          if (!(nav.sendBeacon && nav.sendBeacon(to, body))) {
            fetch(to, { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(function () {});
          }
        }
        box.addEventListener('click', function (e) {
          var b = e.target.closest && e.target.closest('button');
          if (!b) return;
          var key = b.getAttribute('data-fb');
          if (b.className === 'pf-fb-send') {
            if (!rating) return;
            post(); thanks();
            box.querySelector('.pf-fb-q').focus({ preventScroll: true });   // 보내기 버튼이 사라지므로 고맙다는 글로 초점을 옮긴다
            try { sessionStorage.setItem('pf-fb', '1'); } catch (x) {}
          } else if (REASONS[key]) {            // 평가를 눌렀다: 바로 저장하고 이유를 묻는다
            rating = key;
            var rates = box.querySelectorAll('[data-fb-rate] button');
            for (var i = 0; i < rates.length; i++) rates[i].setAttribute('aria-pressed', String(rates[i] === b));
            why.innerHTML = REASONS[key].map(function (k) { return btn(k); }).join('');
            var chips = why.querySelectorAll('button');
            for (var j = 0; j < chips.length; j++) if (picked[chips[j].getAttribute('data-fb')]) chips[j].setAttribute('aria-pressed', 'true');
            more.hidden = false;
            post();
          } else if (key) {                     // 이유를 눌렀다: 켜고 끈다
            picked[key] = !picked[key];
            b.setAttribute('aria-pressed', String(picked[key]));
          }
        });
      })();
    } catch (e) {}

    setInterval(look, 500);
    setInterval(function () { if (since >= 0) flush(); }, 15000);
    look(); curAt = 0; send();
  } catch (e) {}
})();
