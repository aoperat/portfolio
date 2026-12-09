(function () {
  var slots = document.getElementById('clipslots');
  if (!slots) return;
  var en = document.documentElement.lang === 'en';
  var T = en ? {
    seed: 'Hi, this is Jonghwan.',
    slot: function (n) { return 'Slot ' + n; },
    empty: 'Empty',
    pasted: function (n) { return 'Pasted slot ' + n + '.'; },
    saved: function (n) { return 'Saved to slot ' + n + '. Try another sentence.'; },
    need: 'Type a sentence to save first.',
    cleared: 'All slots cleared.'
  } : {
    seed: '안녕하세요, 이종환입니다.',
    slot: function (n) { return n + '번'; },
    empty: '비어 있음',
    pasted: function (n) { return n + '번 칸을 붙여넣었습니다.'; },
    saved: function (n) { return n + '번 칸에 저장했습니다. 다른 문장도 넣어 보세요.'; },
    need: '저장할 문장을 먼저 적어 주세요.',
    cleared: '칸을 모두 비웠습니다.'
  };
  var input = document.getElementById('clipin');
  var out = document.getElementById('clipout');
  var status = document.getElementById('clipstatus');
  var data = [T.seed, '', '', '', ''];
  function draw() {
    slots.innerHTML = '';
    data.forEach(function (text, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = text ? 'filled' : '';
      b.setAttribute('aria-label', T.slot(i + 1) + ': ' + (text || T.empty));
      var n = document.createElement('b'); n.textContent = T.slot(i + 1);
      var s = document.createElement('span'); s.textContent = text || T.empty;
      b.appendChild(n); b.appendChild(s);
      b.addEventListener('click', function () {
        if (data[i]) {
          out.textContent = out.textContent + (out.textContent ? ' ' : '') + data[i];
          status.textContent = T.pasted(i + 1);
        } else if (input.value.trim()) {
          data[i] = input.value.trim();
          input.value = '';
          status.textContent = T.saved(i + 1);
          draw();
        } else {
          status.textContent = T.need;
        }
      });
      slots.appendChild(b);
    });
  }
  document.getElementById('clipclear').addEventListener('click', function () {
    data = ['', '', '', '', '']; out.textContent = '';
    status.textContent = T.cleared; draw();
  });
  draw();
})();
(function () {
  var graphs = [].slice.call(document.querySelectorAll('.graph'));
  if (!graphs.length) return;
  graphs.forEach(function (g) {
    var nodes = [].slice.call(g.children);
    nodes.forEach(function (li, i) {
      if (i < nodes.length - 1) {
        var w = document.createElement('i'); w.className = 'wire'; w.setAttribute('aria-hidden', 'true');
        w.appendChild(document.createElement('i'));
        li.appendChild(w);
      }
    });
  });
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window);
  if (still) { graphs.forEach(function (g) { g.classList.add('still'); }); return; }
  var TRAVEL = 700, DWELL = 1000, REST = 2200;
  function play(g) {
    var nodes = [].slice.call(g.children), i = 0;
    function clear() { nodes.forEach(function (n) { n.classList.remove('on', 'done'); }); }
    function step() {
      if (!g._run) { clear(); g._timer = null; return; }
      if (i === 0) clear();
      nodes[i].classList.add('on');
      if (i === nodes.length - 1) { i = 0; g._timer = setTimeout(step, REST); return; }
      g._timer = setTimeout(function () {
        nodes[i].classList.remove('on'); nodes[i].classList.add('done');
        i += 1; g._timer = setTimeout(step, TRAVEL);
      }, DWELL);
    }
    step();
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var g = e.target;
      g._run = e.isIntersecting;
      if (g._run && !g._timer) play(g);
    });
  }, { threshold: 0.35 });
  graphs.forEach(function (g) { io.observe(g); });
})();
