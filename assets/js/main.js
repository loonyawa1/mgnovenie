/* Ради мгновения — всё движение страницы. Сцены на canvas — в scenes.js. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var small = matchMedia('(max-width: 900px)').matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  if (!window.gsap) { document.getElementById('loader').remove(); return; }
  gsap.registerPlugin(ScrollTrigger, SplitText);
  gsap.defaults({ ease: 'expo.out', duration: 1.1 });

  /* ---------- плавная прокрутка ---------- */
  var lenis = null;
  if (!reduce && window.Lenis) {
    lenis = new Lenis({ lerp: .09, wheelMultiplier: 1, touchMultiplier: 1.2 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
  }
  function go(target) {
    if (lenis) lenis.scrollTo(target, { duration: 1.8, easing: function (t) { return 1 - Math.pow(1 - t, 4); } });
    else (typeof target === 'number' ? scrollTo(0, target) : target.scrollIntoView());
  }
  $$('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var id = a.getAttribute('href');
      var el = id === '#top' ? 0 : $(id);
      if (el === null) return;
      e.preventDefault(); go(el);
    });
  });

  /* ---------- загрузка ---------- */
  var loader = $('#loader'), countEl = $('.ld-count span');
  var firstImg = $('.hm-slide img');
  var ready = Promise.all([
    document.fonts ? document.fonts.ready : Promise.resolve(),
    new Promise(function (r) { if (firstImg.complete) r(); else { firstImg.onload = firstImg.onerror = r; } }),
    new Promise(function (r) { setTimeout(r, 1300); })
  ]);
  var shown = { v: 0 };
  var countTween = gsap.to(shown, { v: 88, duration: 1.3, ease: 'power2.out', onUpdate: function () { countEl.textContent = Math.round(shown.v); } });
  var hardStop = new Promise(function (r) { setTimeout(r, 4500); });
  Promise.race([ready, hardStop]).then(function () {
    countTween.kill();
    gsap.to(shown, {
      v: 100, duration: .4, ease: 'power1.out', onUpdate: function () { countEl.textContent = Math.round(shown.v); },
      onComplete: function () {
        loader.classList.add('out');
        setTimeout(function () { loader.remove(); }, 1200);
        intro();
        build();
      }
    });
  });
  if (lenis) lenis.stop();

  function intro() {
    if (lenis) lenis.start();
    if (reduce) return;
    gsap.from('.hw-big .ch', { yPercent: 110, opacity: 0, duration: 1.6, stagger: .05, delay: .25 });
    gsap.from('.hw-small', { y: 40, opacity: 0, duration: 1.4, delay: .55 });
    gsap.from('.hero-ui > *', { opacity: 0, y: 14, duration: 1.2, stagger: .12, delay: .9 });
  }

  /* ---------- всё остальное строим после загрузки шрифтов ---------- */
  function build() {
    chrome();
    hero();
    why();
    post();
    $$('.chapter').forEach(chapterFx);
    gallery();
    after();
    outro();
    cursor();
    lightbox();
    ScrollTrigger.refresh();
  }

  /* ---------- шапка, прогресс, навигация ---------- */
  function chrome() {
    gsap.to('.progress i', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: .3 } });
    var now = $('.now span'), rail = $$('.rail a');
    function setNow(txt) {
      if (now.textContent === txt) return;
      gsap.to(now, { yPercent: -100, opacity: 0, duration: .25, ease: 'power2.in', onComplete: function () {
        now.textContent = txt; gsap.fromTo(now, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: .5 });
      } });
    }
    $$('[data-chapter]').forEach(function (sec) {
      ScrollTrigger.create({
        trigger: sec, start: 'top 50%', end: 'bottom 50%',
        onToggle: function (st) {
          if (!st.isActive) return;
          setNow(sec.dataset.chapter);
          var id = '#' + sec.id;
          rail.forEach(function (a) { a.classList.toggle('on', a.getAttribute('href') === id); });
        }
      });
    });
  }

  /* ---------- заголовок: пролёт сквозь букву ---------- */
  function hero() {
    var slides = $$('.hm-slide'), label = $('.hu-label'), i = 0;
    var labels = ['Сияние · Териберка', 'Лёд · Байкал', 'Звездопад · Алтай', 'Зарево · Кавказ', 'Гейзеры · Камчатка'];
    var timer = null;
    function tick() {
      slides[i].classList.remove('on'); i = (i + 1) % slides.length; slides[i].classList.add('on');
      gsap.fromTo(label, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .6, onStart: function () { label.textContent = labels[i]; } });
    }
    ScrollTrigger.create({
      trigger: '#hero', start: 'top bottom', end: 'bottom top',
      onToggle: function (st) { clearInterval(timer); if (st.isActive && !reduce) timer = setInterval(tick, 3400); }
    });

    var mask = $('.hero-mask'), letterH = $$('.hw-big .ch')[2];
    if (reduce) { mask.style.display = 'none'; gsap.set('.hero-after', { opacity: 1 }); return; }
    function origin() {
      gsap.set(mask, { scale: 1 });
      // offsetLeft/Top не учитывают анимацию появления букв, поэтому меряем от рамки слова
      var m = mask.getBoundingClientRect(), w = letterH.offsetParent.getBoundingClientRect();
      var ox = w.left - m.left + letterH.offsetLeft + stemX(letterH), oy = w.top - m.top + letterH.offsetTop + letterH.offsetHeight * .5;
      gsap.set(mask, { transformOrigin: ox + 'px ' + oy + 'px' });
    }
    // середина левой вертикальной палочки буквы: рисуем букву на холсте и ищем первую закрашенную полосу
    function stemX(el) {
      var cs = getComputedStyle(el), fs = parseFloat(cs.fontSize), c = document.createElement('canvas');
      c.width = Math.ceil(fs * 1.2); c.height = Math.ceil(fs * 1.2);
      var x = c.getContext('2d'); x.font = cs.fontWeight + ' ' + fs + 'px ' + cs.fontFamily; x.textBaseline = 'alphabetic';
      x.fillText(el.textContent, 0, fs);
      var y = Math.round(fs - fs * .12), row = x.getImageData(0, y, c.width, 1).data, a = -1, b = -1;
      for (var i = 0; i < c.width; i++) { var on = row[i * 4 + 3] > 128; if (on && a < 0) a = i; if (!on && a >= 0) { b = i; break; } }
      return a >= 0 ? (a + (b > a ? b : a + fs * .1)) / 2 : el.getBoundingClientRect().width * .2;
    }
    origin();
    ScrollTrigger.addEventListener('refreshInit', origin);
    var tl = gsap.timeline({ scrollTrigger: { trigger: '#hero', start: 'top top', end: 'bottom bottom', scrub: .6 } });
    tl.to(mask, { scale: small ? 70 : 52, ease: 'power3.in', duration: 1 }, 0)
      .to(mask, { opacity: 0, ease: 'none', duration: .12 }, .88)
      .to('.hu-kicker, .hu-scroll', { opacity: 0, duration: .2, ease: 'none' }, 0)
      .to('.hero-media', { scale: 1.06, duration: 1.6, ease: 'none' }, 0)
      .to('.hero-sticky', { '--shade': 1, duration: .3, ease: 'none' }, 1)
      .fromTo('.hero-after', { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: .35, ease: 'power2.out' }, 1.05)
      .to({}, { duration: .25 });
  }

  /* ---------- исследование ---------- */
  function why() {
    var st = $('.scrub-text');
    var walker = document.createTreeWalker(st, NodeFilter.SHOW_TEXT), nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function (tn) {
      var frag = document.createDocumentFragment();
      tn.textContent.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
        var s = document.createElement('span'); s.className = 'w'; s.textContent = part; frag.appendChild(s);
      });
      tn.parentNode.replaceChild(frag, tn);
    });
    if (reduce) gsap.set('.scrub-text .w', { opacity: 1 });
    else gsap.to('.scrub-text .w', { opacity: 1, ease: 'none', stagger: .1, scrollTrigger: { trigger: st, start: 'top 78%', end: 'bottom 45%', scrub: true } });

    // «маленькое я»
    var g = $('.ss-stars'), svgNS = 'http://www.w3.org/2000/svg';
    for (var k = 0; k < 46; k++) {
      var c = document.createElementNS(svgNS, 'circle');
      c.setAttribute('cx', (Math.random() * 400).toFixed(1)); c.setAttribute('cy', (Math.random() * 230).toFixed(1));
      c.setAttribute('r', (Math.random() * 1.2 + .3).toFixed(2)); c.style.opacity = 0; g.appendChild(c);
    }
    var cap = $('.ss-cap b'), sc = { v: 1 };
    var tl = gsap.timeline({ scrollTrigger: { trigger: '.why-list', start: 'top 60%', end: 'bottom 70%', scrub: .5 } });
    tl.to(sc, { v: .16, ease: 'none', duration: 1, onUpdate: function () {
      gsap.set('.ss-me, .ss-label', { scale: sc.v, transformOrigin: '50% 100%' });
      cap.textContent = Math.round(sc.v * 100) + '%';
    } }, 0)
      .fromTo('.ss-mtn, .ss-snow', { scale: .9, transformOrigin: '50% 100%' }, { scale: 1.25, ease: 'none', duration: 1 }, 0)
      .to('.ss-stars circle', { opacity: .85, stagger: .01, duration: .3, ease: 'none' }, .2);

    $$('.rcard').forEach(function (card) {
      gsap.from(card, { y: 70, opacity: 0, scrollTrigger: { trigger: card, start: 'top 88%' } });
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - r.left) + 'px'); card.style.setProperty('--my', (e.clientY - r.top) + 'px');
      });
    });

    $$('[data-count]').forEach(function (el) {
      var to = +el.dataset.count, from = to > 1000 ? to - 80 : 0, o = { v: from };
      el.textContent = reduce ? to : from;
      if (reduce) return;
      ScrollTrigger.create({ trigger: el, start: 'top 85%', once: true, onEnter: function () {
        gsap.to(o, { v: to, duration: 2, ease: 'power3.out', onUpdate: function () { el.textContent = Math.round(o.v); } });
      } });
    });
    lines('.why-quote p');
    gsap.from('.stat', { y: 50, opacity: 0, stagger: .12, scrollTrigger: { trigger: '.why-stats', start: 'top 85%' } });
  }

  function lines(sel, opts) {
    $$(sel).forEach(function (el) {
      if (reduce) return;
      SplitText.create(el, {
        type: 'lines', mask: 'lines', autoSplit: true,
        onSplit: function (self) {
          return gsap.from(self.lines, Object.assign({ yPercent: 110, duration: 1.3, stagger: .09, scrollTrigger: { trigger: el, start: 'top 86%' } }, opts || {}));
        }
      });
    });
  }

  /* ---------- конверты ---------- */
  function post() {
    lines('.post-h');
    gsap.from('.post-sub', { opacity: 0, y: 30, scrollTrigger: { trigger: '.post-sub', start: 'top 90%' } });
    var envs = $$('.env');
    if (reduce) return;
    var tl = gsap.timeline({ scrollTrigger: { trigger: '#post', start: 'top top', end: 'bottom bottom', scrub: .7 } });
    envs.forEach(function (e, i) {
      var d = i - 2;
      gsap.set(e, { yPercent: 160, y: '30vh', rotation: (Math.random() - .5) * 30, opacity: 0 });
      tl.to(e, { yPercent: 0, y: 0, rotation: d * 2, opacity: 1, duration: .5, ease: 'power3.out' }, i * .08);
      tl.to(e, {
        x: small ? d * 4 + 'vw' : d * 17.5 + 'vw', y: small ? d * 5.5 + 'vh' : Math.abs(d) * 2.6 + 'vh',
        rotation: d * (small ? 5 : 6), duration: .6, ease: 'power2.inOut'
      }, .75);
    });
    tl.to({}, { duration: .3 });
    envs.forEach(function (e) {
      e.addEventListener('pointerenter', function () { gsap.to(e, { scale: 1.06, zIndex: 10, duration: .5 }); });
      e.addEventListener('pointerleave', function () { gsap.to(e, { scale: 1, zIndex: 1, duration: .5 }); });
    });
  }

  /* ---------- главы ---------- */
  function chapterFx(ch) {
    var key = ch.dataset.key, op = $('.op', ch), sticky = $('.op-sticky', ch);
    var chars = $$('.op-h .ch', ch);
    var scene = null, cv;
    if (key === 'geysers' && (cv = $('.steam', ch))) scene = Scenes.steam(cv);
    if (key === 'stars' && (cv = $('.sky', ch))) scene = Scenes.sky(cv);
    if (key === 'aurora' && (cv = $('.aurora', ch))) scene = Scenes.aurora(cv);
    if (scene) {
      if (reduce) setTimeout(scene.once, 50);
      else ScrollTrigger.create({ trigger: op, start: 'top bottom', end: 'bottom top', onToggle: function (st) { st.isActive ? scene.start() : scene.stop(); } });
    }
    if (reduce) return;

    var tl = gsap.timeline({ scrollTrigger: { trigger: op, start: 'top top', end: 'bottom bottom', scrub: .6,
      onUpdate: function (st) { if (scene) scene.progress(st.progress); if (meter) meter(st.progress); } } });
    var meter = null;
    // буквы названия — у каждой темы свой вход
    var enter = {
      mountains: { yPercent: 70, opacity: 0, stagger: .05 },
      geysers: { yPercent: 40, opacity: 0, filter: 'blur(18px)', scaleY: 1.4, stagger: .04 },
      stars: { opacity: 0, scale: 1.6, filter: 'blur(10px)', stagger: { each: .05, from: 'random' } },
      aurora: { yPercent: -40, opacity: 0, skewX: 12, stagger: .05 },
      baikal: { yPercent: 50, opacity: 0, rotation: function (i) { return i % 2 ? 8 : -8; }, stagger: .05 }
    }[key];
    tl.from(chars, Object.assign({ duration: .35, ease: 'power3.out' }, enter), 0)
      .from($$('.op-num, .op-place, .op-meta', ch), { opacity: 0, y: 20, duration: .25, stagger: .05, ease: 'power2.out' }, .12);

    if (key === 'mountains') {
      var layers = $$('.mt-layer', ch);
      layers.forEach(function (l, i) { tl.fromTo(l, { yPercent: i * 1.5 }, { yPercent: -i * 5 + i * i * 2.4, ease: 'none', duration: 1 }, 0); });
      tl.fromTo($('.mt-sun', ch), { top: '86%' }, { top: '34%', ease: 'none', duration: 1 }, 0)
        .to($('.mt-sky', ch), { backgroundPosition: '0 100%', ease: 'none', duration: 1 }, 0)
        .to($('.mt-stars', ch), { opacity: 0, ease: 'none', duration: .6 }, .1)
        .fromTo($('.op-title', ch), { y: '16vh' }, { y: '-12vh', ease: 'none', duration: 1 }, 0);
    }
    if (key === 'geysers') {
      tl.fromTo($('.op-photo img', ch), { scale: 1.2 }, { scale: 1, ease: 'none', duration: 1 }, 0)
        .fromTo($('.gy-glow', ch), { opacity: .3 }, { opacity: 1, ease: 'none', duration: .5 }, .3);
    }
    if (key === 'stars') {
      var num = $('.st-num', ch);
      meter = function (p) { num.textContent = Math.round(100 * Math.min(1, p / .6)); };
      tl.fromTo($('.st-photo', ch), { yPercent: 20 }, { yPercent: 0, ease: 'none', duration: 1 }, 0);
      var cvs = $('.sky', ch);
      cvs.addEventListener('click', function (e) {
        var r = cvs.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        scene && scene.shoot(x, y);
        var w = document.createElement('span'); w.className = 'wish';
        w.textContent = ['желание загадано', 'загадывайте!', 'сбудется', 'ещё одно?'][(Math.random() * 4) | 0];
        w.style.left = x + 'px'; w.style.top = y + 'px'; sticky.appendChild(w);
        gsap.fromTo(w, { opacity: 0, y: 10 }, { opacity: 1, y: -30, duration: .8, onComplete: function () { gsap.to(w, { opacity: 0, y: -60, duration: .8, delay: .4, onComplete: function () { w.remove(); } }); } });
      });
    }
    if (key === 'aurora') {
      tl.fromTo($('.au-hills', ch), { yPercent: 12 }, { yPercent: 0, ease: 'none', duration: 1 }, 0);
    }
    if (key === 'baikal') {
      tl.fromTo($('.op-photo img', ch), { scale: 1.25 }, { scale: 1, ease: 'none', duration: 1 }, 0)
        .to($$('.bk-cracks path', ch), { strokeDashoffset: 0, ease: 'power1.inOut', duration: .6, stagger: .01 }, .1);
      $$('.bk-col', ch).forEach(function (c) { tl.fromTo(c, { y: '20vh' }, { y: -(+c.dataset.speed) * 40 + 'vh', ease: 'none', duration: 1 }, 0); });
    }
    // в конце сцены всё название чуть уходит вверх
    tl.to($('.op-title', ch), { opacity: 0, duration: .15, ease: 'none' }, .88);

    // письма
    $$('.story', ch).forEach(function (s) {
      var frame = $('.portrait-frame', s), pimg = $('.portrait img', s), letter = $('.letter', s);
      gsap.fromTo(frame, { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.6, ease: 'expo.inOut', scrollTrigger: { trigger: s, start: 'top 80%' } });
      gsap.fromTo(pimg, { scale: 1.3 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: s, start: 'top bottom', end: 'bottom top', scrub: true } });
      gsap.from(letter, { y: 120, rotation: key === 'mountains' ? 2 : 0, opacity: 0, duration: 1.4, scrollTrigger: { trigger: letter, start: 'top 90%' } });
      gsap.from($('.stamp', s), { scale: 1.8, rotation: -25, opacity: 0, duration: .9, ease: 'back.out(2)', scrollTrigger: { trigger: letter, start: 'top 70%' } });
      gsap.from($('.postmark', s), { scale: 1.6, opacity: 0, duration: .5, ease: 'power4.in', delay: .4, scrollTrigger: { trigger: letter, start: 'top 70%' } });
      gsap.to($('.greet', s), { clipPath: 'inset(0 0% 0 0)', duration: 1.6, ease: 'power2.inOut', scrollTrigger: { trigger: letter, start: 'top 72%' } });
      gsap.from($$('.lp', s), { y: 30, opacity: 0, duration: 1.2, stagger: .14, scrollTrigger: { trigger: letter, start: 'top 72%' } });
      var sign = $('.sign', s);
      if (sign) gsap.to(sign, { clipPath: 'inset(0 0% 0 0)', duration: 1.6, ease: 'power2.inOut', scrollTrigger: { trigger: sign, start: 'top 92%' } });
    });

    // галереи: у каждой темы своя
    $$('.gal', ch).forEach(function (g) {
      var items = $$('.gi', g), note = $('.note', g);
      gsap.from(note, { x: g.classList.contains('gal--flip') ? -50 : 50, opacity: 0, duration: 1.3, scrollTrigger: { trigger: note, start: 'top 85%' } });
      if (key === 'mountains') {
        var sp = [-12, 16, -4];
        items.forEach(function (it, i) {
          gsap.fromTo(it, { yPercent: -sp[i] }, { yPercent: sp[i], ease: 'none', scrollTrigger: { trigger: g, start: 'top bottom', end: 'bottom top', scrub: true } });
          gsap.from($('.gi-in', it), { clipPath: 'inset(0% 0% 100% 0%)', duration: 1.6, ease: 'expo.inOut', delay: i * .12, scrollTrigger: { trigger: g, start: 'top 75%' } });
        });
      }
      if (key === 'geysers') {
        items.forEach(function (it, i) {
          gsap.fromTo($('.gi-in', it), { clipPath: 'inset(100% 0% 0% 0% round 999px 999px 4px 4px)' }, { clipPath: 'inset(0% 0% 0% 0% round 999px 999px 4px 4px)', duration: 1.8, ease: 'expo.out', delay: i * .18, scrollTrigger: { trigger: g, start: 'top 75%' } });
          gsap.fromTo($('img', it), { scale: 1.4, yPercent: 10 }, { scale: 1, yPercent: 0, duration: 2.2, ease: 'expo.out', delay: i * .18, scrollTrigger: { trigger: g, start: 'top 75%' } });
        });
      }
      if (key === 'stars') constellation(g, items);
      if (key === 'aurora') {
        gsap.from(items, { y: 120, rotationX: 35, opacity: 0, duration: 1.6, stagger: .14, transformPerspective: 900, scrollTrigger: { trigger: g, start: 'top 78%' } });
        items.forEach(function (it) {
          var inner = $('.gi-in', it);
          it.addEventListener('pointermove', function (e) {
            var r = it.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
            gsap.to(inner, { rotationY: x * 14, rotationX: -y * 14, transformPerspective: 800, duration: .5, ease: 'power2.out' });
          });
          it.addEventListener('pointerleave', function () { gsap.to(inner, { rotationY: 0, rotationX: 0, duration: .8 }); });
        });
      }
      if (key === 'baikal') {
        var from = [{ x: -90, y: -60, rotation: -9 }, { x: 90, y: -50, rotation: 10 }, { x: 0, y: 110, rotation: 5 }];
        items.forEach(function (it, i) {
          gsap.from(it, Object.assign({ opacity: 0, ease: 'power3.out', scrollTrigger: { trigger: g, start: 'top 90%', end: 'top 30%', scrub: .8 } }, from[i]));
        });
      }
    });
  }

  function constellation(g, items) {
    var box = $('.gal-imgs', g), svgNS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('class', 'constel'); box.insertBefore(svg, box.firstChild);
    function draw() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var b = box.getBoundingClientRect();
      svg.setAttribute('viewBox', '0 0 ' + b.width + ' ' + b.height);
      var pts = items.map(function (it) { var r = $('.gi-in', it).getBoundingClientRect(); return [r.left - b.left + r.width / 2, r.top - b.top + r.height / 2, r.width / 2]; });
      var extra = [[b.width * .93, b.height * .62], [b.width * .12, b.height * .88], [b.width * .3, b.height * .5]];
      var all = pts.concat(extra.map(function (e) { return [e[0], e[1], 0]; }));
      var pairs = [[0, 1], [1, 2], [2, 0], [1, 3], [2, 4], [0, 5], [5, 2]];
      pairs.forEach(function (pr) {
        var a = all[pr[0]], c = all[pr[1]], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1;
        var ln = document.createElementNS(svgNS, 'line');
        ln.setAttribute('x1', a[0] + dx / l * (a[2] + 8)); ln.setAttribute('y1', a[1] + dy / l * (a[2] + 8));
        ln.setAttribute('x2', c[0] - dx / l * (c[2] + 8)); ln.setAttribute('y2', c[1] - dy / l * (c[2] + 8));
        svg.appendChild(ln);
      });
      extra.forEach(function (e) { var c = document.createElementNS(svgNS, 'circle'); c.setAttribute('cx', e[0]); c.setAttribute('cy', e[1]); c.setAttribute('r', 2.4); svg.appendChild(c); });
    }
    draw();
    ScrollTrigger.addEventListener('refresh', draw);
    gsap.from(items, { scale: .5, opacity: 0, duration: 1.6, stagger: .2, ease: 'expo.out', scrollTrigger: { trigger: g, start: 'top 75%' } });
    gsap.fromTo(svg, { opacity: 0 }, { opacity: 1, duration: 2, delay: .6, ease: 'power1.out', scrollTrigger: { trigger: g, start: 'top 75%' } });
    items.forEach(function (it, i) {
      gsap.to(it, { y: i % 2 ? -10 : 10, duration: 3 + i, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    });
  }

  /* ---------- галерея ---------- */
  function gallery() {
    if (!reduce) {
      var scales = [4, 5, 6, 5, 6, 8, 9];
      var tl = gsap.timeline({ scrollTrigger: { trigger: '.zp', start: 'top top', end: 'bottom bottom', scrub: .6 } });
      $$('.zp-i').forEach(function (el, i) { tl.to(el, { scale: scales[i], ease: 'none', duration: 1 }, 0); });
    }
    var tA = $('.mq-a .mq-track'), tB = $('.mq-b .mq-track');
    var a = gsap.to(tA, { xPercent: -50, duration: 70, ease: 'none', repeat: -1 });
    var b = gsap.fromTo(tB, { xPercent: -50 }, { xPercent: 0, duration: 80, ease: 'none', repeat: -1 });
    if (reduce) { a.pause(); b.pause(); return; }
    var speed = { v: 1 };
    ScrollTrigger.create({
      trigger: '.mq', start: 'top bottom', end: 'bottom top',
      onUpdate: function (st) {
        var v = Math.min(6, 1 + Math.abs(st.getVelocity()) / 250);
        gsap.to(speed, { v: v, duration: .2, overwrite: true, onUpdate: function () { a.timeScale(speed.v); b.timeScale(speed.v); },
          onComplete: function () { gsap.to(speed, { v: 1, duration: 1.2, onUpdate: function () { a.timeScale(speed.v); b.timeScale(speed.v); } }); } });
      }
    });
    $$('.mq-row').forEach(function (row, i) {
      var t = i ? b : a;
      row.addEventListener('pointerenter', function () { gsap.to(t, { timeScale: .15, duration: .6 }); });
      row.addEventListener('pointerleave', function () { gsap.to(t, { timeScale: 1, duration: .6 }); });
    });
  }

  /* ---------- комментарий ---------- */
  function after() {
    lines('.after-h');
    lines('.after-lead');
    $$('.after-r > p:not(.after-lead)').forEach(function (p) { gsap.from(p, { y: 30, opacity: 0, scrollTrigger: { trigger: p, start: 'top 90%' } }); });
    lines('.cal-h');
    gsap.from('.cal-bar', { scaleX: 0, duration: 1.6, stagger: .1, ease: 'expo.inOut', scrollTrigger: { trigger: '.cal', start: 'top 80%' } });
    gsap.from('.cal-peak', { scale: 0, duration: .8, delay: 1.2, ease: 'back.out(3)', scrollTrigger: { trigger: '.cal', start: 'top 80%' } });
  }

  /* ---------- вывод ---------- */
  function outro() {
    if (!reduce) gsap.to('.outro-sky', { opacity: .55, ease: 'none', scrollTrigger: { trigger: '#outro', start: 'top bottom', end: 'bottom bottom', scrub: true } });
    lines('.outro-h');
    lines('.zp-head h2');
    gsap.from('.outro-cols p', { y: 40, opacity: 0, stagger: .12, scrollTrigger: { trigger: '.outro-cols', start: 'top 85%' } });
    if (!reduce) gsap.from('.outro-go span', { yPercent: 105, skewY: 6, duration: 1.8, scrollTrigger: { trigger: '.outro-go', start: 'top 88%' } });
    var btn = $('[data-magnetic]');
    btn.addEventListener('pointermove', function (e) {
      var r = btn.getBoundingClientRect();
      gsap.to(btn, { x: (e.clientX - r.left - r.width / 2) * .3, y: (e.clientY - r.top - r.height / 2) * .4, duration: .4, ease: 'power3.out' });
    });
    btn.addEventListener('pointerleave', function () { gsap.to(btn, { x: 0, y: 0, duration: .8, ease: 'elastic.out(1,.4)' }); });
  }

  /* ---------- курсор ---------- */
  function cursor() {
    if (!matchMedia('(hover:hover) and (pointer:fine)').matches) return;
    var c = $('.cursor'), label = $('.cursor em');
    var xTo = gsap.quickTo(c, 'x', { duration: .45, ease: 'power3.out' }), yTo = gsap.quickTo(c, 'y', { duration: .45, ease: 'power3.out' });
    addEventListener('pointermove', function (e) { xTo(e.clientX); yTo(e.clientY); c.style.opacity = 1; });
    document.addEventListener('pointerover', function (e) {
      var t = e.target.closest('[data-cursor]');
      if (t) { label.textContent = t.dataset.cursor; c.classList.add('big'); } else c.classList.remove('big');
    });
    document.addEventListener('pointerleave', function () { gsap.to(c, { opacity: 0, duration: .2 }); });
    document.addEventListener('pointerenter', function () { gsap.to(c, { opacity: 1, duration: .2 }); });
  }

  /* ---------- просмотр фото ---------- */
  function lightbox() {
    var dlg = $('#lb'), im = $('img', dlg), cap = $('figcaption', dlg);
    var list = [], seen = {};
    $$('img[data-lb]').forEach(function (el) {
      var id = el.dataset.lb;
      if (!seen[id]) { seen[id] = true; list.push({ id: id, alt: el.alt }); }
    });
    var cur = 0;
    function show(i) {
      cur = (i + list.length) % list.length;
      var it = list[cur];
      gsap.fromTo(im, { opacity: 0, scale: .97 }, { opacity: 1, scale: 1, duration: .5 });
      im.src = 'assets/img/' + it.id + '.webp'; im.alt = it.alt;
      cap.textContent = it.alt + '  ·  ' + (cur + 1) + ' / ' + list.length;
    }
    document.addEventListener('click', function (e) {
      var t = e.target.closest('img[data-lb]');
      if (!t) return;
      var i = list.findIndex(function (x) { return x.id === t.dataset.lb; });
      show(i); dlg.showModal(); if (lenis) lenis.stop();
    });
    dlg.addEventListener('close', function () { if (lenis) lenis.start(); });
    $('.lb-x', dlg).onclick = function () { dlg.close(); };
    $('.lb-p', dlg).onclick = function () { show(cur - 1); };
    $('.lb-n', dlg).onclick = function () { show(cur + 1); };
    dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target.tagName === 'FIGURE') dlg.close(); });
    dlg.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') show(cur - 1); if (e.key === 'ArrowRight') show(cur + 1); });
    var sx = null;
    dlg.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    dlg.addEventListener('touchend', function (e) { if (sx == null) return; var dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) show(cur + (dx < 0 ? 1 : -1)); sx = null; });
  }
})();
