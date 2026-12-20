/* Language switch, second half. The inline script in <head> has already chosen the language (<html lang>, window.PF_LANG).
   This file runs right after the page markup and before every other script:
     1. removes the elements of the unused language ([data-l]) and applies English attributes (data-en-*), so the scripts
        that follow see a single-language page
     2. wires the KO / EN buttons: the choice is saved in localStorage ("pf-lang") and wins over the browser language later
     3. if the language was fixed by ?lang= in the address, keeps it on links to the other pages of this site */
(function(){
  var d = document, root = d.documentElement, L = root.lang === 'en' ? 'en' : 'ko';
  var site = new URL('../../', d.currentScript.src);          /* site root: this file is assets/c/lang.js */

  /* 1 */
  [].forEach.call(d.querySelectorAll('[data-l]'), function(e){
    if (e.getAttribute('data-l') !== L) e.parentNode.removeChild(e); else e.removeAttribute('data-l');
  });
  if (L === 'en') [].forEach.call(d.querySelectorAll('[data-la]'), function(e){
    [].slice.call(e.attributes).forEach(function(a){ if (a.name.indexOf('data-en-') === 0) e.setAttribute(a.name.slice(8), a.value); });
  });
  d.body.normalize();

  /* 2 */
  [].forEach.call(d.querySelectorAll('[data-lang-set]'), function(a){
    var to = a.getAttribute('data-lang-set');
    if (to === L) a.setAttribute('aria-current', 'true');
    a.addEventListener('click', function(ev){
      ev.preventDefault();
      var saved = false;
      try { localStorage.setItem('pf-lang', to); saved = localStorage.getItem('pf-lang') === to; } catch(e){}
      var u = new URL(location.href);
      if (saved) u.searchParams.delete('lang'); else u.searchParams.set('lang', to);   /* no storage: carry the choice in the address */
      if (u.href === location.href){ if (to !== L) location.reload(); }
      else location.href = u.href;
    });
  });

  /* 3 */
  if (root.getAttribute('data-lang-src') !== 'url') return;
  var keep = function(a){
    if (!a || !a.getAttribute || a.hasAttribute('data-lang-set')) return;
    var h = a.getAttribute('href'), u;
    if (!h || h.charAt(0) === '#') return;
    try { u = new URL(a.href); } catch(e){ return; }
    if (u.origin !== site.origin || u.pathname.indexOf(site.pathname) !== 0) return;
    if (u.pathname.indexOf(site.pathname + 'assets/') === 0 || !/(\/|\.html?)$/.test(u.pathname)) return;
    if (u.searchParams.get('lang') === L) return;
    u.searchParams.set('lang', L); a.href = u.href;
  };
  var sweep = function(){ [].forEach.call(d.querySelectorAll('a[href]'), keep); };
  var onEv = function(ev){ var t = ev.target; keep(t && t.closest ? t.closest('a[href]') : null); };
  sweep(); d.addEventListener('DOMContentLoaded', sweep);
  ['pointerdown', 'click', 'focusin'].forEach(function(n){ d.addEventListener(n, onEv, true); });
})();
