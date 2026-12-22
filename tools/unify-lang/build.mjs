/* Merges the separate Korean and English pages into one page per URL.

   Usage (from the repo root):  node tools/unify-lang/build.mjs [git-ref]

   Reads the four source pages from a git ref that still has the separate versions
   (default: main) and writes:
     index.html, projects/index.html        one page each, both languages inside
     en/index.html, en/projects/index.html  small pages that forward old English links

   How a merged page carries two languages:
     <p data-l="ko">…</p><p data-l="en">…</p>   element exists per language; assets/c/lang.js removes the other one
     <section aria-label="경력" data-la data-en-aria-label="Career">   only an attribute differs
     if (PF_LANG === 'ko') { … } else { … }      script lines that differ
   The texts are copied from the two source pages as they are. Nothing is translated or rewritten here.
   After every run the tool checks that each language's page, once the other language is removed,
   has the same elements and text as its source page. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { parse } from 'parse5';

const REF = process.argv[2] || 'main';
const SITE = 'https://dolparo.com/portfolio/';
const show = p => execFileSync('git', ['show', `${REF}:${p}`], { encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r\n/g, '\n');
const sha8 = s => createHash('sha1').update(s).digest('hex').slice(0, 8);

const PAGES = [
  { ko: 'index.html', en: 'en/index.html', path: '', koBase: './', enBase: '../' },
  { ko: 'projects/index.html', en: 'en/projects/index.html', path: 'projects/', koBase: '../', enBase: '../../' },
];

const TOGGLE = '<span class="lang" role="group" aria-label="Language"><a href="?lang=ko" data-lang-set="ko" lang="ko" hreflang="ko" title="한국어">KO</a><a href="?lang=en" data-lang-set="en" lang="en" hreflang="en" title="English">EN</a></span>';
const LANG_LINK = /<a class="lang"[^>]*>[^<]*<\/a>/;

const escAttr = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

/* ---------- small DOM helpers over parse5 ---------- */
const isText = n => n.nodeName === '#text';
const isEl = n => !!n.tagName;
const isWs = n => isText(n) && !/\S/.test(n.value);
const attr = (n, k) => { const a = n.attrs.find(a => a.name === k); return a ? a.value : null; };
const find = (n, tag) => { if (n.tagName === tag) return n; for (const c of n.childNodes || []) { const r = find(c, tag); if (r) return r; } return null; };
const loc = n => n.sourceCodeLocation;
const kids = n => n.childNodes.filter(c => c.nodeName !== '#comment' && !isWs(c));

function lcs(a, b, eq) {
  const n = a.length, m = b.length, t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = eq(a[i], b[j]) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) { if (eq(a[i], b[j])) { out.push([i++, j++]); } else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++; }
  return out;
}
/* → list of [aIndex|null, bIndex|null] in document order; unmatched neighbours with the same tag are paired */
function align(a, b, key, tag) {
  const pairs = lcs(a, b, (x, y) => key(x) === key(y)), out = []; let i = 0, j = 0;
  const gap = (ie, je) => {
    while (i < ie && j < je && tag(a[i]) === tag(b[j])) out.push([i++, j++]);
    while (i < ie) out.push([i++, null]);
    while (j < je) out.push([null, j++]);
  };
  for (const [pi, pj] of pairs) { gap(pi, pj); out.push([i++, j++]); }
  gap(a.length, b.length);
  return out;
}

/* ---------- merge one page ---------- */
function merge(page) {
  let ko = show(page.ko), en = show(page.en).split(page.enBase).join(page.koBase);
  must(LANG_LINK.test(ko) && LANG_LINK.test(en), 'language link not found in ' + page.ko);
  ko = ko.replace(LANG_LINK, TOGGLE); en = en.replace(LANG_LINK, TOGGLE);

  const opt = { sourceCodeLocationInfo: true };
  const dk = parse(ko, opt), de = parse(en, opt);
  const S = (doc, n) => doc.slice(loc(n).startOffset, loc(n).endOffset);
  const edits = []; let seq = 0;
  const edit = (pos, del, ins) => edits.push({ pos, del, ins, seq: seq++ });
  const warn = [];

  const tagIns = (doc, n, extra) => { const p = loc(n).startOffset + 1 + n.tagName.length - loc(n).startOffset; const s = S(doc, n); return s.slice(0, p) + extra + s.slice(p); };
  /* newline + indent to put before an inserted English element, only where whitespace already surrounds that spot */
  const sepAt = (parent, i) => {
    const prev = parent.childNodes[i - 1], next = parent.childNodes[i + 1];
    const m = prev && isText(prev) && /\n[ \t]*$/.exec(prev.value);
    return m && next && isWs(next) ? m[0] : '';
  };

  function dup(a, b) {
    must(loc(a) && loc(b), 'element without source position: ' + a.tagName);
    if (S(ko, a).length > 6000) warn.push(`large duplicated element <${a.tagName} class="${attr(a, 'class') || ''}"> (${S(ko, a).length} chars)`);
    edit(loc(a).startOffset + 1 + a.tagName.length, 0, ' data-l="ko"');
    edit(loc(a).endOffset, 0, sepAt(a.parentNode, a.parentNode.childNodes.indexOf(a)) + tagIns(en, b, ' data-l="en"'));
  }
  function attrDiff(a, b) {
    const names = new Set([...a.attrs, ...b.attrs].map(x => x.name)); let ins = '';
    for (const k of names) {
      const va = attr(a, k), vb = attr(b, k);
      if (va === vb) continue;
      must(vb !== null, `attribute ${k} exists only in Korean on <${a.tagName}>`);
      ins += ` data-en-${k}="${escAttr(vb)}"`;
    }
    if (ins) { const end = loc(a).startTag.endOffset; edit(ko[end - 2] === '/' ? end - 2 : end - 1, 0, ' data-la' + ins); }
  }
  function scriptDiff(a, b) {
    const sa = attr(a, 'src'), sb = attr(b, 'src');
    if (sa !== null || sb !== null) {
      must(sa !== null && sb !== null, 'script src on one side only');
      edit(loc(a).startOffset, loc(a).endOffset - loc(a).startOffset,
        `<script>document.write('<script src="' + (PF_LANG === 'en' ? '${sb}' : '${sa}') + '"><\\/script>')</script>`);
      return;
    }
    const ta = a.childNodes[0], tb = b.childNodes[0], base = loc(ta).startOffset;
    const la = ta.value.split('\n'), lb = tb.value.split('\n');
    const offs = []; { let o = base; for (const l of la) { offs.push(o); o += l.length + 1; } offs.push(o); }
    const pairs = lcs(la, lb, (x, y) => x === y); pairs.push([la.length, lb.length]);
    let i = 0, j = 0;
    for (const [pi, pj] of pairs) {
      if (pi > i || pj > j) {
        const K = la.slice(i, pi), E = lb.slice(j, pj);
        if (E.some(l => l.trim())) {                    /* English side empty = comment or Korean-only strings: keep Korean as is */
          must(K.length, 'English-only script lines: ' + E[0]);
          const elem = l => /^\s*[\[{].*[\]}],?\s*$/.test(l);
          const ind = /^\s*/.exec(K[0])[0];
          let out;
          if ([...K, ...E].every(elem)) {
            const strip = L => L.map((l, n) => n === L.length - 1 ? l.replace(/,\s*$/, '') : l).join('\n');
            const comma = /,\s*$/.test(K[K.length - 1]) ? ',' : '';
            out = `${ind}...(PF_LANG === 'ko' ? [\n${strip(K)}\n${ind}] : [\n${strip(E)}\n${ind}])${comma}`;
          } else {
            must(![...K, ...E].some(l => /^\s*(const|let|function|class)\b/.test(l)), 'cannot branch a declaration: ' + K[0]);
            out = `${ind}if (PF_LANG === 'ko') {\n${K.join('\n')}\n${ind}} else {\n${E.join('\n')}\n${ind}}`;
          }
          edit(offs[i], offs[pi] - 1 - offs[i], out);
        }
      }
      i = pi + 1; j = pj + 1;
    }
  }
  function diffEl(a, b) {
    if (loc(a) && loc(b) && S(ko, a) === S(en, b)) return;
    if (a.tagName === 'script') return scriptDiff(a, b);
    /* a <source> changed after its <video> exists is ignored by browsers: give each language its own media element */
    if (/^(video|audio|picture|iframe|object)$/.test(a.tagName)) return dup(a, b);
    const ka = kids(a), kb = kids(b);
    if (!loc(a) || !loc(b)) must(!loc(a) && !loc(b) && !ka.some(isText) && !kb.some(isText), 'implied element mismatch: ' + a.tagName);
    else if (ka.some(isText) || kb.some(isText)) return dup(a, b);
    else attrDiff(a, b);
    const key = n => n.tagName + '.' + (attr(n, 'class') || ''), tag = n => n.tagName;
    let last = null;                                   /* last Korean sibling passed: English-only elements go after it */
    for (const [i, j] of align(ka, kb, key, tag)) {
      if (i !== null && j !== null) { diffEl(ka[i], kb[j]); last = ka[i]; }
      else if (i !== null) { must(loc(ka[i]), 'no position'); edit(loc(ka[i]).startOffset + 1 + ka[i].tagName.length, 0, ' data-l="ko"'); last = ka[i]; }
      else {
        const n = kb[j], pos = last ? loc(last).endOffset : loc(a).startTag.endOffset;
        const at = last ? a.childNodes.indexOf(last) + 1 : 0, next = a.childNodes[at];
        const prevEn = b.childNodes[b.childNodes.indexOf(n) - 1], m = prevEn && isText(prevEn) && /\n[ \t]*$/.exec(prevEn.value);
        edit(pos, 0, (m && next && isWs(next) ? m[0] : '') + tagIns(en, n, ' data-l="en"'));
      }
    }
  }
  diffEl(find(dk, 'body'), find(de, 'body'));

  /* ---------- head ---------- */
  const head = (doc, re) => { const m = re.exec(doc); must(m, 'head pattern not found: ' + re); return m; };
  const meta = doc => ({
    title: head(doc, /<title>([^<]*)<\/title>/)[1],
    desc: head(doc, /<meta name="description" content="([^"]*)">/)[1],
    ogTitle: head(doc, /<meta property="og:title" content="([^"]*)">/)[1],
    ogDesc: head(doc, /<meta property="og:description" content="([^"]*)">/)[1],
    ogImage: head(doc, /<meta property="og:image" content="([^"]*)">/)[1],
    ogLocale: head(doc, /<meta property="og:locale" content="([^"]*)">/)[1],
  });
  const unescape = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const enMeta = meta(en), enJs = JSON.stringify(Object.fromEntries(Object.entries(enMeta).map(([k, v]) => [k, unescape(v)]))).replace(/</g, '\\u003c');

  const alt = head(ko, /<link rel="alternate" hreflang="ko"[^>]*>\n<link rel="alternate" hreflang="en"[^>]*>\n<link rel="alternate" hreflang="x-default"[^>]*>/);
  edit(alt.index, alt[0].length,
    `<link rel="canonical" href="${SITE}${page.path}">\n<link rel="alternate" hreflang="ko" href="${SITE}${page.path}?lang=ko">\n<link rel="alternate" hreflang="en" href="${SITE}${page.path}?lang=en">\n<link rel="alternate" hreflang="x-default" href="${SITE}${page.path}">`);

  const tw = head(ko, /<meta name="twitter:card"[^>]*>\n/);
  edit(tw.index + tw[0].length, 0, `<script>
/* Language, decided before anything is drawn: ?lang=ko|en in the address, else the visitor's saved choice (KO/EN buttons),
   else the browser's language list (first Korean or English entry wins; neither → English).
   The page source is Korean; English text sits next to it in [data-l="en"] elements and assets/c/lang.js removes the unused language. */
(function(){
  var EN = ${enJs};
  var d = document, root = d.documentElement, L = null, src = 'auto', m = /[?&]lang=(ko|en)(?:&|$)/i.exec(location.search);
  if (m){ L = m[1].toLowerCase(); src = 'url'; }
  if (!L) try { var s = localStorage.getItem('pf-lang'); if (s === 'ko' || s === 'en'){ L = s; src = 'saved'; } } catch(e){}
  if (!L){
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < list.length && !L; i++){ var p = String(list[i]).toLowerCase().split('-')[0]; if (p === 'ko' || p === 'en') L = p; }
    if (!L) L = 'en';
  }
  window.PF_LANG = L; root.lang = L; root.setAttribute('data-lang-src', src);
  if (L !== 'en') return;
  var set = function(sel, v){ var e = d.querySelector(sel); if (e) e.setAttribute('content', v); };
  d.title = EN.title; set('meta[name="description"]', EN.desc);
  set('meta[property="og:title"]', EN.ogTitle); set('meta[property="og:description"]', EN.ogDesc);
  set('meta[property="og:image"]', EN.ogImage); set('meta[property="og:locale"]', EN.ogLocale);
})();
</script>
<style>
html[lang="ko"] [data-l="en"],html[lang="en"] [data-l="ko"]{display:none!important}
nav .lang{display:inline-flex;align-items:center;white-space:nowrap}
nav .lang a{color:var(--dim)}
nav .lang a+a::before{content:"/";margin:0 .45em;color:var(--dim);opacity:.55}
nav .lang a[aria-current]{color:var(--ice)}
</style>
`);

  const css = head(ko, /<link rel="stylesheet" href="[^"]*assets\/c\/cases\.css[^"]*">\n/);
  const enCss = head(en, /<link rel="stylesheet" href="[^"]*assets\/c\/en\.css">\n/);
  edit(css.index + css[0].length, 0, enCss[0]);

  const body = find(dk, 'body'), firstScript = body.childNodes.find(n => n.tagName === 'script');
  edit(loc(firstScript).startOffset, 0, `<script src="${page.koBase}assets/c/lang.js?v=${sha8(LANG_JS)}"></script>\n`);

  /* ---------- apply ---------- */
  edits.sort((x, y) => x.pos - y.pos || (x.del ? 1 : 0) - (y.del ? 1 : 0) || x.seq - y.seq);
  let out = '', at = 0;
  for (const e of edits) { must(e.pos >= at, 'overlapping edits at ' + e.pos); out += ko.slice(at, e.pos) + e.ins; at = e.pos + e.del; }
  out += ko.slice(at);

  verify(out, ko, 'ko', page); verify(out, en, 'en', page);
  return { out, enMeta, warn, n: edits.length };
}

/* ---------- check: remove one language from the merged page, compare with the source page ---------- */
function canon(doc, lang) {
  const body = find(parse(doc), 'body'), out = [];
  const walk = n => {
    if (n.nodeName === '#comment' || n.tagName === 'script') return;
    if (isText(n)) { const v = n.value.replace(/\s+/g, ' '); if (typeof out[out.length - 1] === 'string' && !out[out.length - 1].startsWith('<')) out[out.length - 1] = (out[out.length - 1] + v).replace(/\s+/g, ' '); else out.push(v); return; }
    const l = attr(n, 'data-l');
    if (lang && l && l !== lang) return;
    const a = {};
    for (const x of n.attrs) if (x.name !== 'data-l' && x.name !== 'data-la' && !x.name.startsWith('data-en-')) a[x.name] = x.value;
    if (lang === 'en') for (const x of n.attrs) if (x.name.startsWith('data-en-')) a[x.name.slice(8)] = x.value;
    out.push('<' + n.tagName + Object.keys(a).sort().map(k => ` ${k}="${a[k]}"`).join('') + '>');
    (n.content ? n.content.childNodes : n.childNodes).forEach(walk);
    out.push('</' + n.tagName + '>');
  };
  walk(body);
  return out;
}
function verify(merged, source, lang, page) {
  const a = canon(merged, lang), b = canon(source, null);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) throw new Error(`${page.ko} [${lang}] differs from its source at item ${i}:\n  merged: ${a.slice(i, i + 3).join('')}\n  source: ${b.slice(i, i + 3).join('')}`);
}

/* ---------- old English addresses: keep the English title and preview card, forward to the merged page ---------- */
function stub(page, m) {
  const to = page.enBase + page.path + '?lang=en';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${m.title}</title>
<meta name="description" content="${m.desc}">
<link rel="canonical" href="${SITE}${page.path}">
<meta property="og:type" content="website">
<meta property="og:title" content="${m.ogTitle}">
<meta property="og:description" content="${m.ogDesc}">
<meta property="og:url" content="${SITE}en/${page.path}">
<meta property="og:image" content="${m.ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${m.ogLocale}">
<meta name="twitter:card" content="summary_large_image">
<script>
/* The English page moved into the single page at ${to.replace('?lang=en', '')} (this address stays valid for links already shared). */
if (location.hostname !== "aoperat.github.io") location.replace(${JSON.stringify(to)} + location.hash);
</script>
<noscript><meta http-equiv="refresh" content="0;url=${to}"></noscript>
<style>body{margin:0;background:#05090d;color:#cfe;font:14px/1.6 system-ui,sans-serif;padding:24px}a{color:#9fe}</style>
</head>
<body>
<p><a href="${to}">${m.title}</a></p>
</body>
</html>
`;
}

/* ---------- run ---------- */
const LANG_JS = fs.readFileSync('assets/c/lang.js', 'utf8').replace(/\r\n/g, '\n');
for (const page of PAGES) {
  const r = merge(page);
  fs.writeFileSync(page.ko, r.out);
  fs.writeFileSync(page.en, stub(page, r.enMeta));
  console.log(`${page.ko}: ${r.n} edits, ${r.out.length} chars, both languages match their sources`);
  r.warn.forEach(w => console.log('  note: ' + w));
}
