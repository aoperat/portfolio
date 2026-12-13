/* contact: the photo assembles from particles; particles leave the card in the hand and draw one business card
       (the left edge grows from its middle, then outline and text run left to right, written in particles); when the card is complete the stream stops
       and the photo slowly sharpens into the real picture */
    (function(){
      var sec = document.querySelector('.contact'), top = document.querySelector('.contact-top'); if (!sec || !top) return;
      var fig = top.querySelector('.contact-photo'), img = fig.querySelector('img'), h2 = top.querySelector('h2');
      var card = top.querySelector('.bcard'), mailB = card.querySelector('.bc-mail b');
      var CARD = {x:.385, y:.868, w:.11, h:.05};       /* where the card sits in the photo (fractions of the image) */
      var S = {t:0, stream:0, draw:0, text:1, border:1, photoA:1, start:1e9, stop:1e9, rev:0, fin:false, idle:0, glow:0, pulseT:-99}, started = 0, cardSeen = false, drawing = false, fx = null;

      function build(){
        var GW = 176, GH = Math.round(GW*img.naturalHeight/img.naturalWidth);
        var sc = document.createElement('canvas'); sc.width = GW; sc.height = GH;
        var g2 = sc.getContext('2d', {willReadFrequently:true}); g2.imageSmoothingQuality = 'high'; g2.drawImage(window.PHOTO_SAMPLE_IMG || img, 0, 0, GW, GH);
        var px = g2.getImageData(0, 0, GW, GH).data;      /* throws when the page is not served over http */
        var cv = document.createElement('canvas'); cv.className = 'contact-fx'; cv.setAttribute('aria-hidden','true');
        var gl = cv.getContext('webgl2', {alpha:true, antialias:false, premultipliedAlpha:true}); if (!gl) return null;
        var lo = [.05,.2,.24], mid = [.45,.86,.84], hi = [1,.94,.86], A = [];      /* same duotone as the hero portrait */
        function rnd4(a){ a.push(Math.random(), Math.random(), Math.random(), Math.random()); }
        for (var y = 0; y < GH; y++) for (var x = 0; x < GW; x++){
          var i = (y*GW + x)*4, v = px[i]*.21 + px[i+1]*.71 + px[i+2]*.07; if (v <= 9) continue;
          var g = Math.pow(v/255, 1.7), tt = Math.min(1, g*1.15), u = (x+.5)/GW, w = (y+.5)/GH;
          var isCard = v > 150 && Math.abs(u - CARD.x) < CARD.w*.62 && Math.abs(w - CARD.y) < CARD.h*.62;
          A.push(u, w);
          for (var c = 0; c < 3; c++){
            var duo = tt < .6 ? lo[c] + (mid[c]-lo[c])*tt/.6 : mid[c] + (hi[c]-mid[c])*(tt-.6)/.4;
            A.push(isCard ? [1,.8,.56][c] : duo*(.3+.6*g));
          }
          rnd4(A); A.push(isCard ? .25 : 0);
        }
        for (var k = 0; k < 700; k++){ A.push(0,0, 1,.62,.36); rnd4(A); A.push(1); }       /* stream: hand -> drawing head */
        for (var k2 = 0; k2 < 1500; k2++){ A.push(0,0, 1,.62,.36); rnd4(A); A.push(2); }    /* the outline */
        for (var k3 = 0; k3 < 170; k3++){ A.push(Math.random(), Math.random(), 1,.8,.6); rnd4(A); A.push(5); }    /* dust */
        var count = A.length/10;
        var VS = '#version 300 es\n' +
          'in vec2 aUV; in vec3 aCol; in vec4 aRnd; in float aKind;' +
          'uniform vec2 uRes,uMouse,uCard; uniform vec4 uRect,uBox; uniform float uT,uTime,uDpr,uStream,uPx,uDraw,uText,uBorder,uPhotoA,uStart,uStop,uRamp,uRev,uIdle,uPulseT,uGlow; uniform vec4 uMail;' +
          'const float EA=.14;' +
          'out vec3 vCol; out float vA;' +
          'const float PI=3.14159265;' +
          'vec2 perim(vec4 b,float s){ s=fract(s)*4.; if(s<1.) return b.xy+vec2(b.z*s,0.); if(s<2.) return b.xy+vec2(b.z,b.w*(s-1.)); if(s<3.) return b.xy+vec2(b.z*(3.-s),b.w); return b.xy+vec2(0.,b.w*(4.-s)); }' +
          'void main(){ vec2 p; float size; float sc=uRect.z/340.;' +
          ' if(aKind<.5){' +
          '  vec2 tgt=uRect.xy+aUV*uRect.zw; float w=.5, c=.5+(aRnd.w-.5)*(1.-w), lt=clamp((uT-(c-w*.5))/w,0.,1.), e=.5-.5*cos(lt*PI), arc=sin(lt*PI);' +
          '  float ang=aRnd.x*6.2831853; vec2 dir=vec2(cos(ang),sin(ang));' +
          '  p=mix(tgt+dir*(140.+aRnd.y*uRes.x*.55),tgt,e)+vec2(-dir.y,dir.x)*arc*(50.+130.*aRnd.z);' +
          '  p+=vec2(sin(uTime*1.3+aRnd.z*40.),cos(uTime*1.1+aRnd.x*40.))*.55*e;' +
          '  vec2 d=p-uMouse; float f=exp(-dot(d,d)/(3000.*sc*sc)); p+=normalize(d+vec2(1e-3))*f*30.*sc*(.35+aRnd.z);' +
          '  float band=fract(uTime*.1)*1.7-.35, glint=exp(-pow((aUV.y-band)*13.,2.));' +
          '  float isCard=step(.1,aKind);' +
          '  vCol=mix(aRnd.y<.12?vec3(1.,.62,.36):vec3(.5,.84,.8),aCol,e)*(1.+glint*.35*e+isCard*e*(.5+.3*sin(uTime*3.))*max(uStream,uGlow));' +
          '  vA=mix(.45,1.,e)*smoothstep(0.,.06,uT)*smoothstep(0.,.2,lt+.12)*mix(uPhotoA,1.,max(f,glint*.5*uIdle)); size=uPx*(1.+(1.-e)*.9+f*.5);' +
          ' } else if(aKind<1.5){' +
          '  float sp=.36+.2*aRnd.x, t=fract(uTime*sp+aRnd.y*7.), k=t*t*(3.-2.*t), born=uTime-t/sp; float gate=step(uStart+sqrt(fract(aRnd.z*31.7+aRnd.w*17.3))*uRamp,born)*step(born,uStop); float dd=max(uDraw-aRnd.w*.03,0.), reach=clamp(dd/EA,0.,1.); vec2 C=uCard+(aRnd.xw-.5)*vec2(34.,16.)*sc, E=uBox.xy+vec2(uBox.z*clamp((dd-EA)/(1.-2.*EA),0.,1.),uBox.w*(.5+(aRnd.z-.5)*reach))+(aRnd.wy-.5)*4.;' +
          '  vec2 d=E-C, perp=normalize(vec2(-d.y,d.x)+vec2(1e-3)); p=mix(C,E,k)+perp*sin(k*PI)*length(d)*.1*(aRnd.w*2.-1.);' +
          '  vA=.9*smoothstep(0.,.15,t)*(1.-smoothstep(.9,1.,t))*gate; vCol=mix(vec3(1.,.62,.36),vec3(1.,.92,.78),step(.78,aRnd.x)); size=uPx*mix(1.7,1.,k);' +
          '  float tp=(uTime-uPulseT)*(.75+.5*aRnd.z)-aRnd.w*.3;' +
          '  if(uIdle>.5 && fract(aRnd.x*91.7+aRnd.y*3.1)<.16 && tp>0. && tp<1.){ float kp=tp*tp*(3.-2.*tp); vec2 Em=uMail.xy+vec2(fract(aRnd.z*7.3),fract(aRnd.w*5.1))*uMail.zw, dm=Em-C, pm=normalize(vec2(-dm.y,dm.x)+vec2(1e-3));' +
          '   p=mix(C,Em,kp)+pm*sin(kp*PI)*length(dm)*.16*(aRnd.w*2.-1.); vA=.95*smoothstep(0.,.12,tp)*(1.-smoothstep(.82,1.,tp)); size=uPx*mix(1.6,.9,kp); }' +
          ' } else if(aKind<2.5){' +
          '  vec2 q=perim(uBox,aRnd.x); vec2 qf=(q-uBox.xy)/max(uBox.zw,vec2(1.)); float s4=fract(aRnd.x)*4., cy=abs(qf.y-.5)*2.; float rel=(s4<1.||(s4>=2.&&s4<3.))?EA+qf.x*(1.-2.*EA):(s4<2.?(1.-EA)+EA*(1.-cy):EA*cy); float on=step(rel,uDraw)*step(.0005,uDraw), near=exp(-max(uDraw-rel,0.)*30.);' +
          '  p=q+(aRnd.zw-.5)*(1.6+near*5.);' +
          '  vA=on*(.3+.2*(.5+.5*sin(uTime*3.+aRnd.w*50.))+1.1*near)*uBorder*smoothstep(uRev-.08,uRev,qf.x); vCol=mix(vec3(1.,.62,.36),vec3(1.,.95,.85),near); size=uPx*(.75+near*.9);' +
          '  float cm=exp(-fract(fract(uTime*.045)-aRnd.x)*22.); vA+=uIdle*(cm*.9+.04*(.5+.5*sin(uTime*2.+aRnd.w*50.)));' +
          '  vCol=mix(vCol,mix(vec3(1.,.62,.36),vec3(1.,.95,.85),cm),uIdle); size=mix(size,uPx*(.65+cm*.75),uIdle); p=mix(p,q+(aRnd.zw-.5)*1.4,uIdle);' +
          ' } else if(aKind<4.){' +
          '  float sm=step(3.1,aKind); vec2 tgt=uBox.xy+aUV*uBox.zw; float key=aUV.x, lt=clamp((clamp((uDraw-EA)/(1.-2.*EA),0.,1.)*1.22-key)/.22,0.,1.), e=.5-.5*cos(lt*PI);' +
          '  vec2 C=uCard+(aRnd.xw-.5)*vec2(30.,14.)*sc, d=tgt-C, perp=normalize(vec2(-d.y,d.x)+vec2(1e-3));' +
          '  p=mix(C,tgt,e)+perp*sin(lt*PI)*length(d)*.12*(aRnd.z*2.-1.)+vec2(sin(uTime*2.+aRnd.z*40.),cos(uTime*1.7+aRnd.x*40.))*.3*e*(1.-.65*sm);' +
          '  vec2 dm=p-uMouse; float f=exp(-dot(dm,dm)/1600.); p+=normalize(dm+vec2(1e-3))*f*14.*(.35+aRnd.z);' +
          '  vCol=mix(vec3(1.,.62,.36),aCol,e); vA=smoothstep(0.,.1,lt)*mix(.75,.95,e)*uText*smoothstep(uRev-.08,uRev,aUV.x); size=mix(2.9,mix(1.75,1.2,sm),e);' +
          ' } else {' +
          '  vec2 m=clamp(uMouse,vec2(0.),uRes)-uRes*.5;' +
          '  p=uRes*fract(aUV+vec2(.006,-.011)*uTime*(.35+aRnd.x))+vec2(sin(uTime*.4+aRnd.z*30.),cos(uTime*.33+aRnd.y*30.))*14.-m*.025*(.3+aRnd.w);' +
          '  float tw=pow(.5+.5*sin(uTime*(.5+aRnd.y)+aRnd.z*40.),3.); vA=(.1+.38*tw)*uIdle; vCol=mix(vec3(1.,.78,.55),vec3(.6,.9,.86),step(.7,aRnd.x)); size=1.3+2.4*aRnd.w;' +
          ' }' +
          ' gl_Position=vec4(p.x/uRes.x*2.-1.,1.-p.y/uRes.y*2.,0.,1.); gl_PointSize=max(size*uDpr,1.5); }';
        var FS = '#version 300 es\nprecision highp float; in vec3 vCol; in float vA; out vec4 o;' +
          'void main(){ float d=.5-distance(gl_PointCoord,vec2(.5)); float a=smoothstep(0.,.3,d)*vA; if(a<.004) discard; o=vec4(vCol*a,a); }';
        function sh(type, src){ var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
        var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
        gl.useProgram(pr);
        function vao(arr){
          var v = gl.createVertexArray(); gl.bindVertexArray(v);
          gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
          [['aUV',2,0],['aCol',3,2],['aRnd',4,5],['aKind',1,9]].forEach(function(a){ var l = gl.getAttribLocation(pr, a[0]); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, a[1], gl.FLOAT, false, 40, a[2]*4); });
          return v;
        }
        var mainVao = vao(A), textVao = null, textCount = 0;
        var UL = {}; ['uRes','uMouse','uCard','uRect','uBox','uT','uTime','uDpr','uStream','uPx','uDraw','uText','uBorder','uPhotoA','uStart','uStop','uRamp','uRev','uIdle','uPulseT','uGlow','uMail'].forEach(function(n){ UL[n] = gl.getUniformLocation(pr, n); });
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0,0,0,0);
        sec.insertBefore(cv, sec.firstChild); fig.classList.add('fx'); card.classList.add('fxp');
        var mx = -9999, my = -9999, raf = 0, on = false, t0 = performance.now(), lastRev = null;
        window.addEventListener('pointermove', function(e){ mx = e.clientX; my = e.clientY; }, {passive:true});
        function frame(now){
          raf = on ? requestAnimationFrame(frame) : 0;
          var dpr = Math.min(window.devicePixelRatio || 1, 2), W = sec.clientWidth, H = sec.clientHeight;
          if (cv.width !== Math.round(W*dpr) || cv.height !== Math.round(H*dpr)){ cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr); }
          var o = cv.getBoundingClientRect(), f = fig.getBoundingClientRect(), b = card.getBoundingClientRect();
          gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT);
          gl.uniform2f(UL.uRes, W, H); gl.uniform2f(UL.uMouse, mx - o.left, my - o.top);
          gl.uniform4f(UL.uRect, f.left - o.left, f.top - o.top, f.width, f.height);
          gl.uniform2f(UL.uCard, f.left - o.left + f.width*CARD.x, f.top - o.top + f.height*CARD.y);
          gl.uniform4f(UL.uBox, b.left - o.left, b.top - o.top, b.width, b.height);
          gl.uniform1f(UL.uT, S.t); gl.uniform1f(UL.uStream, S.stream); gl.uniform1f(UL.uTime, (now - t0)/1000);
          gl.uniform1f(UL.uDraw, S.draw); gl.uniform1f(UL.uText, S.text); gl.uniform1f(UL.uBorder, S.border); gl.uniform1f(UL.uPhotoA, S.photoA); gl.uniform1f(UL.uStart, S.start); gl.uniform1f(UL.uStop, S.stop); gl.uniform1f(UL.uRamp, 3.4);
          /* the real card (text, border, background) follows a little behind the particle front, left to right */
          var rev = S.fin ? S.rev : Math.min(1, Math.max(0, (S.draw - .14)/.72))*1.22 - .37;
          gl.uniform1f(UL.uRev, rev);
          var mb = mailB.getBoundingClientRect();
          gl.uniform4f(UL.uMail, mb.left - o.left, mb.top - o.top, mb.width, mb.height);
          gl.uniform1f(UL.uIdle, S.idle); gl.uniform1f(UL.uPulseT, S.pulseT); gl.uniform1f(UL.uGlow, S.glow);
          if (rev !== lastRev && !card.classList.contains('drawn')){ lastRev = rev; card.style.setProperty('--rv', (rev*100).toFixed(1)); }
          gl.uniform1f(UL.uDpr, dpr); gl.uniform1f(UL.uPx, f.width/GW*1.6);
          gl.bindVertexArray(mainVao); gl.drawArrays(gl.POINTS, 0, count);
          if (textVao && S.text > .003){ gl.bindVertexArray(textVao); gl.drawArrays(gl.POINTS, 0, textCount); }
        }
        new IntersectionObserver(function(en){ on = en[0].isIntersecting; if (on && !raf) raf = requestAnimationFrame(frame); }, {rootMargin:'120px'}).observe(sec);
        return {
          now:function(){ return (performance.now() - t0)/1000; },
          visible:function(){ return on; },
          /* the card's text, sampled into particles at the size it has right now */
          text:function(){
            var b = card.getBoundingClientRect(), Q = 3, tc = document.createElement('canvas');
            tc.width = Math.ceil(b.width*Q); tc.height = Math.ceil(b.height*Q);
            var c = tc.getContext('2d', {willReadFrequently:true}), T = [], cols = [], small = [];
            card.querySelectorAll('[data-ink]').forEach(function(el, n){
              var cs = getComputedStyle(el), rg = document.createRange(); rg.selectNodeContents(el);
              var r = rg.getBoundingClientRect(); if (!r.width) return;
              c.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + (parseFloat(cs.fontSize)*Q) + 'px ' + cs.fontFamily;
              try { c.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : (parseFloat(cs.letterSpacing)*Q) + 'px'; } catch(e){}
              var m = c.measureText('Hg'), asc = m.fontBoundingBoxAscent || m.actualBoundingBoxAscent, des = m.fontBoundingBoxDescent || m.actualBoundingBoxDescent;
              c.textBaseline = 'alphabetic'; c.fillStyle = 'rgb(' + (n + 1) + ',255,255)';      /* red channel = which element */
              c.fillText(el.textContent, (r.left - b.left)*Q, (r.top - b.top)*Q + (r.height*Q - (asc + des))/2 + asc);
              small[n + 1] = parseFloat(cs.fontSize) < 17;
              cols[n + 1] = {mail:[1,.95,.88], label:[.5,.84,.8], hot:[1,.62,.36]}[el.dataset.ink] || [.9,.94,.93];
            });
            var d = c.getImageData(0, 0, tc.width, tc.height).data;
            [[3, true], [4, false]].forEach(function(pass){      /* [grid step in 1/3 px, small type?] */
              for (var y = 1; y < tc.height; y += pass[0]) for (var x = 1; x < tc.width; x += pass[0]){
                var i = (y*tc.width + x)*4; if (d[i+3] < 110 || !!small[d[i]] !== pass[1]) continue;
                var col = cols[d[i]] || [.9,.94,.93];
                T.push(x/tc.width, y/tc.height, col[0], col[1], col[2]); rnd4(T); T.push(pass[1] ? 3.25 : 3);
              }
            });
            textCount = T.length/10; textVao = vao(T);
          }
        };
      }

      function live(){      /* the finished card leans toward the pointer */
        if (card.classList.contains('live')) return; card.classList.add('live');
        gsap.set(card, {transformPerspective:900});
        gsap.to(card, {y:-7, duration:3.4, ease:'sine.inOut', yoyo:true, repeat:-1});      /* the card floats */
        var rx = gsap.quickTo(card, 'rotationX', {duration:.5, ease:'power3.out'}), ry = gsap.quickTo(card, 'rotationY', {duration:.5, ease:'power3.out'});
        card.addEventListener('pointermove', function(e){
          if (e.pointerType !== 'mouse') return;
          var r = card.getBoundingClientRect(), u = (e.clientX - r.left)/r.width, v = (e.clientY - r.top)/r.height;
          card.style.setProperty('--gx', (u*100).toFixed(1) + '%'); card.style.setProperty('--gy', (v*100).toFixed(1) + '%');
          ry((u - .5)*7); rx((.5 - v)*6);
        });
        card.addEventListener('pointerleave', function(){ rx(0); ry(0); });
      }
      /* after everything has settled the section keeps breathing: dust and a light on the card's edge
         (no more particles leave the hand once the card is complete) */
      function idle(){ gsap.to(S, {idle:1, duration:2.5, ease:'power1.inOut'}); }
      function finish(){
        S.stop = fx.now();       /* no new particles; the ones in flight finish */
        gsap.to(S, {stream:0, duration:2.4, ease:'power1.out'});
        S.rev = .85; S.fin = true;
        gsap.to(S, {rev:1.12, duration:.9, ease:'none', onComplete:function(){ card.classList.add('drawn'); S.text = 0; S.border = 0; live(); }});
        gsap.to(S, {photoA:.16, duration:3, delay:1.8, ease:'power1.inOut'});
        gsap.to(img, {opacity:1, duration:3, delay:1.8, ease:'power1.inOut'});
        gsap.delayedCall(3.6, idle);
      }
      function drawCard(){
        if (drawing || !started || !cardSeen) return;
        drawing = true;
        if (!fx){ gsap.fromTo(card, {opacity:0, y:24}, {opacity:1, y:0, duration:.8, ease:'power3.out', clearProps:'all', onComplete:live}); return; }
        var wait = Math.max(.1, 2.3 - (Date.now() - started)/1000);      /* the photo assembles first */
        var go = function(){ try { fx.text(); } catch(e){ console.warn('contact text fx off:', e && e.message || e); }
          S.start = fx.now();      /* particles leave the hand a few at a time, then more */
          gsap.to(S, {stream:1, duration:2.6, ease:'power1.in'});
          gsap.to(S, {draw:1, duration:4.6, delay:2.1, ease:'power1.inOut', onComplete:finish}); };
        gsap.delayedCall(wait, function(){ if (document.fonts && document.fonts.ready) document.fonts.ready.then(go); else go(); });
      }
      function play(){
        if (!started) return;
        if (fx) gsap.to(S, {t:1, duration:3, ease:'power1.inOut'});
        else gsap.fromTo(img, {opacity:0, scale:1.08}, {opacity:1, scale:1, duration:1.4, ease:'power2.out', clearProps:'all'});
        drawCard();
      }
      var ready = function(){ try { fx = build(); } catch(e){ fx = null; console.warn('contact fx off:', e && e.message || e); }
        if (!fx) gsap.set(card, {opacity:0}); if (started) play(); };
      /* the photo is sampled from an inline copy (data URL), so the effect also runs when the page is opened from a file */
      if (window.PHOTO_SAMPLE && !window.PHOTO_SAMPLE_IMG){ var si = new Image(); si.onload = function(){ window.PHOTO_SAMPLE_IMG = si; boot(); }; si.onerror = boot; si.src = window.PHOTO_SAMPLE; } else boot();
      function boot(){ if (img.complete && img.naturalWidth) ready(); else { img.addEventListener('load', ready); img.addEventListener('error', function(){ gsap.set(card, {opacity:0}); if (started) play(); }); } }

      gsap.set(h2, {opacity:0});
      var phone = matchMedia('(max-width:760px)').matches;      /* phone: wait until the card is on screen too, then start with the photo */
      ScrollTrigger.create({trigger:phone ? card : fig, start:phone ? 'bottom 98%' : 'top 78%', once:true, onEnter:function(){ started = Date.now(); play(); }});
      ScrollTrigger.create({trigger:phone ? card : h2, start:phone ? 'bottom 98%' : 'top 90%', once:true, onEnter:function(){
        gsap.fromTo(h2, {y:40, opacity:0}, {y:0, opacity:1, duration:.9, ease:'power3.out', clearProps:'all'});
      }});
      ScrollTrigger.create({trigger:card, start:phone ? 'bottom 98%' : 'top 82%', once:true, onEnter:function(){ cardSeen = true; drawCard(); }});
    })();