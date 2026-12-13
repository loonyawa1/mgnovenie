/* Ради мгновения — движение страницы. Сам 3D-мир живёт в world.js, звук — в sound.js. */
(function () {
  'use strict';
  var root = document.documentElement; root.classList.add('js');
  var mq = function (q) { return matchMedia(q).matches; };
  // если в системе выключены анимации, сайт спокойный; включить можно кнопкой на первом экране
  var store = { get: function () { try { return localStorage.getItem('motion'); } catch (e) { return null; } }, set: function (v) { try { localStorage.setItem('motion', v); return true; } catch (e) { return false; } } };
  var calm = mq('(prefers-reduced-motion: reduce)'), reduce = calm && store.get() !== 'on';
  var touch = mq('(pointer: coarse)'), small = function () { return mq('(max-width: 900px)'); };
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var map = function (v, a, b, c, d) { return c + (d - c) * clamp((v - a) / (b - a || 1), 0, 1); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var loader = $('#loader');
  if (!window.gsap) { loader.remove(); root.classList.add('no-gl'); return; }

  gsap.registerPlugin(ScrollTrigger, SplitText);
  gsap.defaults({ ease: 'expo.out', duration: 1.1 });
  ScrollTrigger.config({ ignoreMobileResize: true });

  /* ---------- прокрутка ---------- */
  var lenis = null;
  if (!reduce && !touch && window.Lenis) {
    lenis = new Lenis({ lerp: .085, wheelMultiplier: 1 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
    lenis.stop();
  }
  // дальние переходы — через короткое затемнение: иначе весь мир проносится за секунду и рябит в глазах
  var jump = document.createElement('div'); jump.id = 'jump'; document.body.appendChild(jump);
  function go(target) {
    var y = typeof target === 'number' ? target : target.getBoundingClientRect().top + scrollY;
    if (Math.abs(y - scrollY) < innerHeight * 2.5) {
      if (lenis) lenis.scrollTo(y, { duration: 1.4 }); else scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    jump.classList.add('on');
    setTimeout(function () {
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo({ top: y, behavior: 'instant' });
      ScrollTrigger.update(); var t0 = performance.now();
      (function check() {
        var dt = performance.now() - t0;
        if (dt > 3500 || (dt > 300 && stageReady)) jump.classList.remove('on'); else setTimeout(check, 60);
      })();
    }, 420);
  }
  $$('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var id = a.getAttribute('href'), el = id === '#top' ? 0 : $(id);
      if (el === null) return;
      e.preventDefault(); go(el);
    });
  });

  /* ---------- 3D-мир ---------- */
  var World = null, stageReady = true, marks = null, light = [], open = [], fmt = new Intl.NumberFormat('ru-RU');
  var keys = $$('.chapter').map(function (c) { return c.dataset.key; });
  function measure() {
    var sy = scrollY, vh = innerHeight, full = document.documentElement.scrollHeight;
    var box = function (s) { var r = (typeof s === 'string' ? $(s) : s).getBoundingClientRect(); return { t: r.top + sy, b: r.bottom + sy }; };
    var m = { vh: vh, ch: [] }, hero = box('#hero'), grid = box('.why-grid'), post = box('#post'), st = box('.why-stats');
    $$('.chapter').forEach(function (c) { var o = box($('.op', c)), b = box($('.ch-body', c)); m.ch.push({ key: c.dataset.key, o: o.t, b: b.t, e: b.b }); });
    var a0 = m.a0 = m.ch[0].o - vh * .55;
    m.space = [[0, 0], [hero.b - vh, 1], [grid.t - vh * .75, 1.12], [grid.t + vh * .05, 1.75], [(grid.t + grid.b) / 2, 2.35], [grid.b - vh * .9, 2.5], [st.b - vh * .45, 2.9],
      [post.t - vh * .2, 3.02], [post.t + (post.b - vh - post.t) * .3, 3.35], [post.b - vh * 1.35, 4], [a0, 5]];
    var d = box('#dive'), g = box('#gallery'), af = box('#after');
    m.dive = [d.t - vh * .35, d.b - vh]; m.gal = [g.t, g.b, af.t]; m.out = [af.b - vh * .9, full - vh]; m.max = full - vh; m.altH = alt.clientHeight; m.foot = box('.foot').t - vh * .55;
    marks = m;
    light = m.ch.filter(function (c) { return c.key === 'baikal'; }).map(function (c) { return [c.b + vh * .12, c.e - vh * .62]; });
    // над пролётами подложка под шапкой не нужна: там под ней ничего не проезжает
    open = m.ch.map(function (c) { return [c.o - vh * .02, c.b + vh * .4]; }).concat([[-1e4, hero.b - vh * .2], [d.t - vh * .3, g.t]]);
    $$('.alt a').forEach(function (a) { a.style.top = clamp(box($(a.getAttribute('href'))).t / m.max, 0, 1) * 100 + '%'; });
  }
  // что показывать на этой точке прокрутки: сцена, прогресс, затемнение, пауза
  function stage(y) {
    var m = marks, vh = m.vh, i, c;
    if (y < m.a0) {
      for (i = 0; i < m.space.length - 2 && y > m.space[i + 1][0];) i++;
      var a = m.space[i], b = m.space[i + 1];
      return { n: 'space', p: map(y, a[0], b[0], a[1], b[1]), v: map(y, m.a0 - vh * .4, m.a0, 0, 1) };
    }
    for (i = 0; i < m.ch.length; i++) {
      c = m.ch[i]; var nx = m.ch[i + 1], mid = c.b + (c.e - c.b) * .5, st = i ? c.o - vh * .85 : m.a0;
      if (y < mid) return { n: c.key, p: map(y, st, c.b - vh * .4, 0, 1), v: i ? 0 : map(y, m.a0, m.a0 + vh * .5, 1, 0), off: y > c.b + vh * .55 };
      if (y < c.e - vh * 1.02) return { n: nx ? nx.key : c.key, p: nx ? 0 : 1, off: true };
      if (nx && y < nx.o - vh * .85) return { n: nx.key, p: 0 };
      if (!nx && y < m.gal[0] - vh * .45) return { n: 'baikal', p: y < m.dive[0] ? 1 : map(y, m.dive[0], m.dive[1], 1, 2), v: map(y, m.dive[1], m.gal[0] - vh * .45, 0, 1) };
    }
    // галерея летит сквозь Млечный Путь
    if (y < m.gal[2] + vh * .5) return { n: 'space', p: map(y, m.gal[0] - vh, m.gal[1], 8, 9), v: map(y, m.gal[0] - vh * .45, m.gal[0] + vh * .1, 1, 0), q: true };
    return { n: 'space', p: map(y, m.out[0], m.out[1], 6, 7), off: y < m.out[0] - vh * .15, q: y > m.foot };
  }
  var VC = [.008, .035, .045], lastN = '', wantNext = '', altTxt = '', isLight = false;
  var here = $('.here'), hereT = $('.here b'), diveN = $('.dive-n span'), alt = $('.alt'), altM = $('.alt-m'), bar0 = $('.topbar'), quiet = false, clear = true, altY = -1, altB = $('.alt-m b');
  function tick() {
    if (!marks) return;
    var y = scrollY, s = stage(y);
    if (World) {
      World.set(s.n, s.p, s.v || 0, VC); World.pause(!!s.off);
      if (s.n !== lastN) { lastN = s.n; if (weak || touch) World.keep(s.n); }
      // следующую сцену грузим заранее, пока человек читает
      var k = s.n === 'space' ? (y > marks.max * .7 ? '' : 'aurora') : keys[keys.indexOf(s.n) + 1] || 'space';
      if (s.n === 'space' && s.p < .3 && touch) k = '';
      if (k && k !== wantNext && World.ready(s.n)) { wantNext = k; World.load(k); }
      var h = World.height;
      if (h != null) {
        var t = h >= 1e6 ? fmt.format(Math.round(h / 1e6) * 1000) + ' км' : h >= 2e4 ? Math.round(h / 1000) + ' км' : fmt.format(Math.round(h)).replace('-', '−') + ' м';
        if (t !== altTxt) { altB.textContent = altTxt = t; if (s.n === 'space') hereT.textContent = t; }
      }
    }
    if (s.n === 'baikal') { var q = clamp((s.p - 1.1) / .9, 0, 1); diveN.textContent = q ? '−' + fmt.format(Math.round(1642 * Math.pow(q, 1.5))) : '0'; }
    // метка стоит ровно на планете: мир сам говорит, где она сейчас на экране
    var e = World && World.earth, hop = s.n === 'space' && e ? clamp((s.p - 2.885) * 22, 0, 1) * clamp((3.1 - s.p) * 14, 0, 1) : 0;
    here.style.opacity = hop;
    if (hop) { here.style.transform = 'translate3d(' + (e.x * innerWidth).toFixed(1) + 'px,' + (e.y * innerHeight).toFixed(1) + 'px,0)'; here.style.setProperty('--r', Math.max(26, e.r * innerHeight * 1.5).toFixed(1) + 'px'); }
    var my = Math.round(clamp(y / marks.max, 0, 1) * marks.altH * 2) / 2;
    if (my !== altY) { altY = my; altM.style.transform = 'translate3d(0,' + my + 'px,0)'; }
    if (!!(s.off || s.q) !== quiet) { quiet = !!(s.off || s.q); alt.classList.toggle('quiet', quiet); }
    var cl = open.some(function (r) { return y > r[0] && y < r[1]; });
    if (cl !== clear) { clear = cl; bar0.classList.toggle('clear', cl); }
    var li = light.some(function (r) { return y > r[0] && y < r[1]; });
    if (li !== isLight) { isLight = li; root.classList.toggle('on-light', li); }
    Sound.scene(y > marks.gal[0] && y < marks.out[0] ? 'quiet' : s.n === 'baikal' && s.p > 1.1 ? 'dive' : s.n);
  }
  function noWorld() { World = null; root.classList.add('no-gl'); root.classList.remove('gl-wait'); stageReady = true; }

  var bar = $('.ld-bar i');
  // Качество — по мощности, а не по сенсорному экрану: сильный планшет получает те же снимки и модели, что и компьютер.
  // Облегчённые — телефонам, устройствам с малой памятью и тем, у кого 3D однажды уже упало от нехватки памяти.
  var mem = navigator.deviceMemory, cores = navigator.hardwareConcurrency || 4, phone = Math.min(screen.width, screen.height) < 600, fell = false;
  try { fell = localStorage.getItem('3d-light') === '1'; } catch (e) { /* хранилище закрыто */ }
  var weak = fell || (touch ? phone || cores < 8 || !(mem ? mem >= 8 : /Mac|iP/.test(navigator.platform || '')) : innerWidth < 900 || (mem || 8) <= 4 || cores <= 2);
  var worldReady = import(window.WORLD_SRC || './world.js').then(function (mod) {
    World = mod.create($('#world'), {
      low: weak, smooth: touch || !weak, calm: touch, start: touch ? 1.25 : 1.6,
      onlost: function () { if (!document.hidden) try { localStorage.setItem('3d-light', '1'); } catch (e) { /* не беда */ } noWorld(); },
      // совсем слабое устройство: вместо дёрганого 3D показываем фотографии (адрес с ?3d оставляет 3D всегда)
      onslow: /[?&]3d\b/.test(location.search) ? null : noWorld
    });
    if (!World) { noWorld(); return; }
    World.onload = function (n) { bar.style.transform = 'scaleX(' + Math.min(1, .15 + n * .21) + ')'; };
    World.onstate = function (ok) { if (ok !== stageReady) { stageReady = ok; root.classList.toggle('gl-wait', !ok); } };
    World.set('space', 0);
    return World.load('space');
  }).then(function () { if (World && !World.ready('space')) noWorld(); }).catch(function (e) { console.warn(e); noWorld(); });

  Promise.all([document.fonts ? document.fonts.ready : 0, Promise.race([worldReady, wait(14000)]), wait(900)]).then(function () {
    bar.style.transform = 'scaleX(1)';
    build();
    if (World) World.start();
    gsap.ticker.add(tick); tick();
    setTimeout(function () {
      loader.classList.add('out'); setTimeout(function () { loader.remove(); }, 1300);
      if (lenis) lenis.start();
      intro();
      // на компьютере остальные сцены подгружаем по одной, пока смотрят начало
      if (!touch && World) wait(2500).then(function () {
        keys.reduce(function (p, k) { return p.then(function () { return World && World.load(k); }).then(function () { return wait(700); }); }, Promise.resolve());
      });
    }, 250);
  });

  function intro() {
    if (reduce || scrollY > innerHeight) return;
    gsap.from('.hw-big .ch', { z: -900, opacity: 0, duration: 2.4, stagger: { each: .07, from: 'center' }, delay: .15 });
    gsap.from('.hw-small .ch', { opacity: 0, y: 30, duration: 1.8, stagger: .08, delay: .8 });
    gsap.from('.hero-ui > *', { opacity: 0, y: 14, duration: 1.4, stagger: .15, delay: 1.4 });
  }

  function build() {
    chrome(); hero(); why(); post();
    $$('.chapter').forEach(chapterFx);
    dive(); flight(); after(); outro(); compare(); lightbox();
    ScrollTrigger.addEventListener('refresh', measure);
    ScrollTrigger.refresh(); measure();
  }
  function stick(el, vars) { return Object.assign({ trigger: el, start: 'top top', end: 'bottom bottom', scrub: true }, vars || {}); }

  /* ---------- панель, высотомер, звук ---------- */
  function chrome() {
    var now = $('.now span'), nav = $$('.alt a');
    $$('[data-chapter]').forEach(function (sec) {
      ScrollTrigger.create({
        trigger: sec, start: 'top 50%', end: 'bottom 50%',
        onToggle: function (st) {
          if (!st.isActive) return;
          var id = '#' + sec.id, txt = sec.dataset.chapter;
          nav.forEach(function (a) { a.classList.toggle('on', a.getAttribute('href') === id); });
          if (now.textContent === txt) return;
          gsap.killTweensOf(now);
          gsap.timeline().to(now, { yPercent: -100, duration: .22, ease: 'power2.in' }).call(function () { now.textContent = txt; }).fromTo(now, { yPercent: 100 }, { yPercent: 0, duration: .5 });
        }
      });
    });
    var b = $('.snd');
    b.addEventListener('click', function () { b.setAttribute('aria-pressed', String(Sound.toggle())); });
    $$('.motion').forEach(function (m) {
      if (!calm || m.classList.contains('motion-off') === reduce) return;
      m.hidden = false;
      m.addEventListener('click', function () { if (store.set(reduce ? 'on' : 'off')) { scrollTo({ top: 0, behavior: 'instant' }); location.reload(); } });
    });
  }

  function lines(sel, opts) {
    if (reduce) return;
    $$(sel).forEach(function (el) {
      SplitText.create(el, {
        type: 'lines', mask: 'lines', autoSplit: true,
        onSplit: function (self) { return gsap.from(self.lines, Object.assign({ yPercent: 110, duration: 1.3, stagger: .09, scrollTrigger: { trigger: el, start: 'top 88%' } }, opts || {})); }
      });
    });
  }

  /* ---------- заголовок: буквы пролетают мимо камеры ---------- */
  function hero() {
    var tl = gsap.timeline({ scrollTrigger: stick('#hero') }), big = $$('.hw-big .ch'), mid = (big.length - 1) / 2;
    if (reduce) tl.to('.hero-title', { opacity: 0, ease: 'none', duration: .3 }, 0);
    else {
      tl.to('.hero-title', { y: '-6vh', ease: 'none', duration: .5 }, 0);
      big.forEach(function (c, i) {
        var d = Math.abs(i - mid) / mid;
        tl.to(c, { z: 470, x: (i - mid) * innerWidth * .035, ease: 'power2.in', duration: .4 }, .02 + (1 - d) * .06)
          .to(c, { opacity: 0, ease: 'none', duration: .14 }, .26 + (1 - d) * .06);
      });
      tl.to('.hw-small', { opacity: 0, x: -60, ease: 'power1.in', duration: .2 }, .05);
    }
    tl.to('.hero-ui', { opacity: 0, duration: .1, ease: 'none' }, .02)
      .fromTo('.hero-after', { opacity: 0, y: 70 }, { opacity: 1, y: 0, duration: .22, ease: 'power2.out' }, .5)
      .to('.hero-after', { opacity: 0, y: -60, duration: .12, ease: 'power1.in' }, .88);
  }

  /* ---------- исследование ---------- */
  function why() {
    var st = $('.scrub-text'), walker = document.createTreeWalker(st, NodeFilter.SHOW_TEXT), nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function (tn) {
      var f = document.createDocumentFragment();
      tn.textContent.split(/(\s+)/).forEach(function (p) {
        if (!p) return;
        if (/^\s+$/.test(p)) { f.appendChild(document.createTextNode(p)); return; }
        var s = document.createElement('span'); s.className = 'w'; s.textContent = p; f.appendChild(s);
      });
      tn.parentNode.replaceChild(f, tn);
    });
    if (reduce) gsap.set('.scrub-text .w', { opacity: 1 });
    else gsap.to('.scrub-text .w', { opacity: 1, ease: 'none', stagger: .1, scrollTrigger: { trigger: st, start: 'top 80%', end: 'bottom 50%', scrub: true } });
    if (!reduce) $$('.rcard').forEach(function (c) { gsap.from(c, { y: 90, opacity: 0, scrollTrigger: { trigger: c, start: 'top 90%' } }); });
    $$('[data-count]').forEach(function (el) {
      if (reduce) return;
      var to = +el.dataset.count, o = { v: to > 1000 ? to - 80 : 0 }; el.textContent = o.v;
      ScrollTrigger.create({ trigger: el, start: 'top 88%', once: true, onEnter: function () { gsap.to(o, { v: to, duration: 2, ease: 'power3.out', onUpdate: function () { el.textContent = Math.round(o.v); } }); } });
    });
    lines('.why-quote p');
  }

  /* ---------- конверт: клапан откидывается, и только потом выезжает письмо ---------- */
  function envelope(e) {
    var flap = $('.env-flap', e), tl = gsap.timeline({ paused: true });
    tl.to($('.env-in', e), { y: -10, scale: 1.05, duration: .6, ease: 'power2.out' }, 0)
      .to(flap, { scaleY: -1, duration: .44, ease: 'sine.inOut', force3D: false }, 0)   // поворот на 180° в проекции: края остаются ровными
      .set(flap, { zIndex: 1 }, .22).set($('.ef-in', e), { opacity: 1 }, .22)
      .to($('.env-paper', e), { yPercent: -46, duration: .55, ease: 'power2.out' }, .3);
    function open(on) {
      e.classList.toggle('open', on);
      if (reduce) tl.progress(on ? 1 : 0); else if (on) tl.timeScale(1).play(); else tl.timeScale(1.35).reverse();
    }
    e.addEventListener('pointerenter', function (ev) { if (ev.pointerType !== 'touch') open(true); });
    e.addEventListener('pointerleave', function (ev) { if (ev.pointerType !== 'touch') open(false); });
    e.addEventListener('focus', function () { if (e.matches(':focus-visible')) open(true); });
    e.addEventListener('blur', function () { open(false); });
    return open;
  }

  /* ---------- конверты слетаются и раскладываются веером ---------- */
  function post() {
    lines('.post-h');
    var envs = $$('.env'), opens = envs.map(envelope);
    if (reduce) { envs.forEach(function (e, i) { var d = i - 2; gsap.set(e, small() ? { x: d * 5 + 'vw', y: d * 6.4 + 'vh', rotation: d * 4 } : { x: d * 17.7 + 'vw', rotation: d * 4 }); }); return; }
    // без мыши навести нельзя: на планшете конверты раскрываются сами, по очереди, когда разложились веером
    var auto = !mq('(any-hover: hover)'), opened = false, turns = [];
    function fan(st) {
      var on = !small() && st.progress > .6;
      if (on === opened) return;
      opened = on; turns.forEach(function (t) { t.kill(); });
      turns = opens.map(function (o, i) { return gsap.delayedCall(i * (on ? .16 : .05), o, [on]); });
    }
    var tl = gsap.timeline({ scrollTrigger: stick('#post', { start: 'top 30%', invalidateOnRefresh: true, onUpdate: auto ? fan : null }) });
    envs.forEach(function (e, i) {
      var d = i - 2, a = Math.abs(d);
      gsap.set(e, { zIndex: 10 - a });
      tl.fromTo(e, { x: d * 46 + 'vw', y: '70vh', rotation: d * 34, scale: 1.7 }, { x: 0, y: 0, rotation: d * 2, scale: 1, duration: .3, ease: 'power3.out' }, .08 + i * .035)
        .to(e, { x: function () { return d * (small() ? 5 : 17.7) + 'vw'; }, y: function () { return small() ? d * 6.4 + 'vh' : a * 2.4 + 'vh'; }, rotation: d * (small() ? 4 : 5.5), duration: .24, ease: 'power2.inOut' }, .42)
        .to(e, { y: -(100 + a * 12) + 'vh', rotation: d * 15, duration: .18, ease: 'power2.in' }, .8 + a * .01);
    });
    tl.to('.post-head', { opacity: 0, y: -60, duration: .1, ease: 'none' }, .82);
  }

  /* ---------- картинки: показываем только загруженные ---------- */
  function loaded(im) { im.loading = 'eager'; return im.decode ? im.decode().catch(function () {}) : Promise.resolve(); }
  function reveal(trigger, start, imgs, play) {
    ScrollTrigger.create({ trigger: trigger, start: start, once: true, onEnter: function () { Promise.race([Promise.all(imgs.map(loaded)), wait(6000)]).then(play); } });
  }

  /* ---------- главы ---------- */
  function chapterFx(ch) {
    var key = ch.dataset.key, op = $('.op', ch), sticky = $('.op-sticky', ch), chars = $$('.op-h .ch', ch), heavy = !touch;
    ScrollTrigger.create({ trigger: ch, start: 'top 250%', once: true, onEnter: function () { $$('.ch-body img', ch).forEach(function (im) { im.loading = 'eager'; }); } });

    var tl = gsap.timeline({ scrollTrigger: { trigger: op, start: 'top 45%', end: 'bottom bottom', scrub: true } });
    var enter = {
      mountains: { yPercent: 80, opacity: 0, stagger: .012 },
      geysers: Object.assign({ yPercent: 60, opacity: 0, scaleY: 1.6, transformOrigin: '50% 100%', stagger: .01 }, heavy ? { filter: 'blur(14px)' } : {}),
      stars: { opacity: 0, scale: 1.9, stagger: { each: .012, from: 'random' } },
      aurora: { yPercent: -50, opacity: 0, skewX: 14, stagger: .012 },
      baikal: { yPercent: 50, opacity: 0, rotation: function (i) { return i % 2 ? 9 : -9; }, stagger: .012 }
    }[key];
    if (!reduce) tl.from(chars, Object.assign({ duration: .1, ease: 'power3.out' }, enter), 0);
    tl.from($$('.op-num, .op-place, .op-meta', ch), { opacity: 0, y: 24, duration: .07, stagger: .015, ease: 'power2.out' }, .05)
      .to($('.op-title', ch), { scale: reduce ? 1 : 1.35, opacity: 0, duration: .13, ease: 'power1.in' }, .3)
      .fromTo($('.op-beat', ch), { opacity: 0, y: 50 }, { opacity: 1, y: 0, duration: .1, ease: 'power2.out' }, .5)
      .to($('.op-beat', ch), { opacity: 0, y: -40, duration: .07, ease: 'power1.in' }, .8);
    var hint = $('.op-hint', ch);
    if (hint) tl.to(hint, { opacity: 1, duration: .05, ease: 'none' }, .56).to(hint, { opacity: 0, duration: .05, ease: 'none' }, .92);
    tl.to({}, { duration: .01 }, .99);

    // касание: звёздам — метеор, долине — извержение
    sticky.addEventListener('click', function (e) {
      if (!World || !World.tap(e.clientX, e.clientY)) return;
      if (key === 'geysers') { Sound.boom(); return; }
      if (key !== 'stars') return; Sound.star();
      var r = sticky.getBoundingClientRect(), w = document.createElement('span'); w.className = 'wish';
      w.textContent = ['желание загадано', 'загадывайте!', 'сбудется', 'ещё одно?'][(Math.random() * 4) | 0];
      w.style.left = clamp(e.clientX - r.left, 90, innerWidth - 90) + 'px'; w.style.top = e.clientY - r.top + 'px'; sticky.appendChild(w);
      gsap.timeline({ onComplete: function () { w.remove(); } }).fromTo(w, { xPercent: -50, opacity: 0, y: 10 }, { opacity: 1, y: -34, duration: .8 }).to(w, { opacity: 0, y: -60, duration: .8 }, '+=.5');
    });
    if (reduce) return;

    // письма
    $$('.story', ch).forEach(function (s) {
      var im = $('.portrait img', s), letter = $('.letter', s), sign = $('.sign', s);
      var pen = { from: { clipPath: 'inset(-20% 100% -20% 0%)' }, to: { clipPath: 'inset(-20% 0% -20% 0%)', duration: 1.6, ease: 'power2.inOut', clearProps: 'clipPath' } };
      gsap.set(im, { clipPath: 'inset(100% 0% 0% 0%)' });
      reveal($('.portrait', s), 'top 92%', [im], function () {
        gsap.fromTo(im, { clipPath: 'inset(100% 0% 0% 0%)', scale: 1.25 }, { clipPath: 'inset(0% 0% 0% 0%)', scale: 1, duration: 1.7, ease: 'expo.inOut', clearProps: 'clipPath,transform' });
      });
      gsap.from(letter, { y: 110, rotation: key === 'mountains' ? 2 : 0, opacity: 0, duration: 1.4, scrollTrigger: { trigger: letter, start: 'top 92%' } });
      gsap.from($('.stamp', s), { scale: 1.8, rotation: -25, opacity: 0, duration: .9, ease: 'back.out(2)', scrollTrigger: { trigger: letter, start: 'top 72%' } });
      gsap.from($('.postmark', s), { scale: 1.6, opacity: 0, duration: .5, ease: 'power4.in', delay: .4, scrollTrigger: { trigger: letter, start: 'top 72%' } });
      gsap.fromTo($('.greet', s), pen.from, Object.assign({ scrollTrigger: { trigger: letter, start: 'top 74%' } }, pen.to));
      gsap.from($$('.lp', s), { y: 30, opacity: 0, duration: 1.2, stagger: .14, scrollTrigger: { trigger: letter, start: 'top 74%' } });
      if (sign) gsap.fromTo(sign, pen.from, Object.assign({ scrollTrigger: { trigger: sign, start: 'top 94%' } }, pen.to));
    });

    // фотографии: у каждой главы — своё появление
    $$('.gal', ch).forEach(function (g) {
      var items = $$('.gi', g), imgs = items.map(function (i) { return $('img', i); }), note = $('.note', g);
      gsap.from(note, { x: small() ? 0 : g.classList.contains('gal--flip') ? -50 : 50, y: small() ? 50 : 0, opacity: 0, duration: 1.3, scrollTrigger: { trigger: note, start: 'top 88%' } });
      if (key === 'mountains') {
        gsap.set(imgs, { clipPath: 'inset(0% 0% 100% 0%)' });
        reveal(g, 'top 78%', imgs, function () { gsap.to(imgs, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.5, ease: 'expo.inOut', stagger: .13, clearProps: 'clipPath' }); });
        if (heavy) [-9, 12, -4].forEach(function (d, i) { gsap.fromTo(items[i], { yPercent: -d }, { yPercent: d, ease: 'none', scrollTrigger: { trigger: g, start: 'top bottom', end: 'bottom top', scrub: true } }); });
      }
      if (key === 'geysers') {
        gsap.set(imgs, { clipPath: 'inset(100% 0% 0% 0%)' });
        reveal(g, 'top 78%', imgs, function () { gsap.fromTo(imgs, { clipPath: 'inset(100% 0% 0% 0%)', scale: 1.3 }, { clipPath: 'inset(0% 0% 0% 0%)', scale: 1, duration: 1.9, stagger: .18, clearProps: 'clipPath,transform' }); });
      }
      if (key === 'stars') constellation(g, items, imgs);
      if (key === 'aurora') {
        gsap.set(items, { opacity: 0 });
        reveal(g, 'top 80%', imgs, function () { gsap.fromTo(items, { y: 110, rotationX: 30, opacity: 0, transformPerspective: 900 }, { y: 0, rotationX: 0, opacity: 1, duration: 1.5, stagger: .14 }); });
        if (heavy) items.forEach(function (it) {
          var inner = $('.gi-in', it);
          it.addEventListener('pointermove', function (e) {
            var r = it.getBoundingClientRect();
            gsap.to(inner, { rotationY: ((e.clientX - r.left) / r.width - .5) * 14, rotationX: -((e.clientY - r.top) / r.height - .5) * 14, transformPerspective: 800, duration: .5, ease: 'power2.out' });
          });
          it.addEventListener('pointerleave', function () { gsap.to(inner, { rotationY: 0, rotationX: 0, duration: .8 }); });
        });
      }
      if (key === 'baikal') {
        // льдины сходятся и смерзаются
        var from = [{ x: -90, y: -60, rotation: -9 }, { x: 90, y: -50, rotation: 10 }, { x: 0, y: 110, rotation: 5 }];
        items.forEach(function (it, i) { gsap.from(it, Object.assign({ opacity: 0, ease: 'power3.out', scrollTrigger: { trigger: g, start: 'top 90%', end: 'top 30%', scrub: .6 } }, from[i])); });
      }
    });
  }

  function constellation(g, items, imgs) {
    var box = $('.gal-imgs', g), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'constel'); box.insertBefore(svg, box.firstChild);
    function add(tag, at) { var e = document.createElementNS(NS, tag); for (var k in at) e.setAttribute(k, at[k]); svg.appendChild(e); }
    function draw() {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var W = box.clientWidth, H = box.clientHeight; if (!W) return;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      var pts = items.map(function (it) { var w = it.offsetWidth; return [it.offsetLeft + w / 2, it.offsetTop + w / 2, w / 2]; });
      var extra = [[W * .93, H * .62, 0], [W * .12, H * .88, 0], [W * .3, H * .5, 0]], all = pts.concat(extra);
      [[0, 1], [1, 2], [2, 0], [1, 3], [2, 4], [0, 5], [5, 2]].forEach(function (pr) {
        var a = all[pr[0]], c = all[pr[1]], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1;
        if (l < a[2] + c[2] + 20) return;
        add('line', { x1: a[0] + dx / l * (a[2] + 8), y1: a[1] + dy / l * (a[2] + 8), x2: c[0] - dx / l * (c[2] + 8), y2: c[1] - dy / l * (c[2] + 8) });
      });
      extra.forEach(function (e) { add('circle', { cx: e[0], cy: e[1], r: 2.4 }); });
    }
    draw(); ScrollTrigger.addEventListener('refresh', draw);
    gsap.set(items, { opacity: 0 }); gsap.set(svg, { opacity: 0 });
    reveal(g, 'top 78%', imgs, function () {
      gsap.fromTo(items, { scale: .5, opacity: 0 }, { scale: 1, opacity: 1, duration: 1.6, stagger: .2 });
      gsap.to(svg, { opacity: 1, duration: 2, delay: .6, ease: 'power1.out' });
      if (!touch) items.forEach(function (it, i) { gsap.to(it, { y: i % 2 ? -10 : 10, duration: 3 + i, ease: 'sine.inOut', yoyo: true, repeat: -1 }); });
    });
  }

  /* ---------- сравнение «глаз / камера» ---------- */
  function compare() {
    $$('.cmp').forEach(function (c) {
      var r = $('input', c), o = { v: 92 }, set = function (v) { c.style.setProperty('--x', v + '%'); };
      r.addEventListener('input', function () { gsap.killTweensOf(o); set(r.value); });
      if (!reduce) ScrollTrigger.create({ trigger: c, start: 'top 75%', once: true, onEnter: function () { gsap.to(o, { v: 52, duration: 2.2, ease: 'power3.inOut', onUpdate: function () { set(o.v); } }); } });
    });
  }

  /* ---------- под льдом ---------- */
  function dive() {
    gsap.timeline({ scrollTrigger: stick('#dive') })
      .fromTo('.dive-n', { opacity: 0, scale: .7 }, { opacity: 1, scale: 1, duration: .12, ease: 'power2.out' }, .1)
      .to('.dive-n', { y: '-14vh', scale: .82, duration: .2, ease: 'power2.inOut' }, .56)
      .fromTo('.dive-t', { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: .16, ease: 'power2.out' }, .62)
      .to({}, { duration: .01 }, .99);
  }

  /* ---------- галерея: летим сквозь снимки ---------- */
  function flight() {
    var GAP = 950, FIRST = 1400, head = $('.fly-head');
    var items = $$('.fly-i').map(function (el) { return { el: el, im: $('img', el), x: +el.dataset.x, y: +el.dataset.y, vis: false }; });
    var n = items.length, total = FIRST + GAP * (n - 1);
    ScrollTrigger.create({ trigger: '.fly', start: 'top 300%', once: true, onEnter: function () { items.slice(0, 4).forEach(function (i) { i.im.loading = 'eager'; }); } });
    function set(p) {
      var cam = Math.min(1, p / .95) * total, w = innerWidth / 100, h = innerHeight / 100, k = small() ? .62 : 1.25;
      items.forEach(function (it, i) {
        var z = cam - FIRST - GAP * i, v = z > -4300 && z < 640, s = it.el.style;
        if (v !== it.vis) { it.vis = v; s.visibility = v ? 'visible' : 'hidden'; if (v) it.im.loading = 'eager'; }
        if (!v) return;
        s.transform = 'translate(-50%,-50%) translate3d(' + (it.x * w * k).toFixed(1) + 'px,' + (it.y * h * 1.25).toFixed(1) + 'px,' + z.toFixed(1) + 'px)';
        s.opacity = (clamp((z + 4300) / 1500, 0, 1) * (i === n - 1 ? 1 : clamp((600 - z) / 260, 0, 1))).toFixed(3);
        s.zIndex = 100 - i; s.pointerEvents = z > -900 && z < 400 ? 'auto' : 'none';
      });
      head.style.opacity = clamp(1 - (p - .015) * 16, 0, 1); head.style.transform = 'scale(' + (1 + p * 6).toFixed(3) + ')'; head.style.visibility = p > .09 ? 'hidden' : 'visible';
    }
    set(0);
    var up = function (s) { set(s.progress); };
    ScrollTrigger.create({ trigger: '.fly', start: 'top top', end: 'bottom bottom', onUpdate: up, onRefresh: up });
  }

  function after() {
    lines('.after-h'); lines('.after-lead'); lines('.cal-h');
    if (reduce) return;
    $$('.after-r > p:not(.after-lead)').forEach(function (p) { gsap.from(p, { y: 30, opacity: 0, scrollTrigger: { trigger: p, start: 'top 92%' } }); });
    gsap.from('.cal-bar', { scaleX: 0, duration: 1.6, stagger: .1, ease: 'expo.inOut', scrollTrigger: { trigger: '.cal', start: 'top 82%' } });
    gsap.from('.cal-peak', { scale: 0, duration: .8, delay: 1.2, ease: 'back.out(3)', scrollTrigger: { trigger: '.cal', start: 'top 82%' } });
  }

  function outro() {
    lines('.outro-h');
    if (reduce) return;
    gsap.from('.outro-cols p', { y: 40, opacity: 0, stagger: .12, scrollTrigger: { trigger: '.outro-cols', start: 'top 88%' } });
    gsap.from('.outro-go .ch', { yPercent: 60, opacity: 0, duration: 1.8, stagger: .05, scrollTrigger: { trigger: '.outro-go', start: 'top 86%' } });
  }

  /* ---------- просмотр фото ---------- */
  function lightbox() {
    var dlg = $('#lb'), st = $('.lb-stage', dlg), im = $('img', dlg), cap = $('.lb-cap', dlg), list = [], seen = {}, cur = 0, closedAt = -1e4, ownBack = false;
    $$('img[data-lb]').forEach(function (el) {
      var id = el.dataset.lb; if (seen[id]) return; seen[id] = 1;
      list.push({ id: id, alt: el.alt, src: el.getAttribute('srcset').split(', ').pop().split(' ')[0] });
    });
    function at(i) { return (i + list.length) % list.length; }
    function show(i, dir) {
      cur = at(i); var it = list[cur];
      gsap.killTweensOf(im); im.src = it.src; im.alt = it.alt; cap.textContent = it.alt + ' · ' + (cur + 1) + ' / ' + list.length;
      gsap.fromTo(im, { opacity: 0, x: (dir || 0) * 60, y: 0 }, { opacity: 1, x: 0, y: 0, duration: .45 });
      [1, -1].forEach(function (d) { new Image().src = list[at(cur + d)].src; });
    }
    function open(id) {
      show(Math.max(0, list.findIndex(function (x) { return x.id === id; })));
      dlg.showModal(); root.classList.add('lb-open'); if (lenis) lenis.stop();
      try { history.pushState({ lb: 1 }, ''); } catch (e) { /* открыто с диска */ }
    }
    function close() { if (dlg.open) dlg.close(); }
    document.addEventListener('click', function (e) { 
      if (performance.now() - closedAt < 400) return; // это хвост того же касания, которым фото закрыли
      var t = e.target.closest('img[data-lb]'); if (t && !dlg.contains(t)) open(t.dataset.lb);
    });
    dlg.addEventListener('close', function () { root.classList.remove('lb-open'); if (lenis) lenis.start(); closedAt = performance.now(); if (history.state && history.state.lb) { ownBack = true; history.back(); } });
    // кнопка «назад» на телефоне закрывает фото, а не сайт
    addEventListener('popstate', function () { if (ownBack) { ownBack = false; return; } close(); });
    $('.lb-x', dlg).addEventListener('click', close);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    $('.lb-p', dlg).addEventListener('click', function () { show(cur - 1, -1); });
    $('.lb-n', dlg).addEventListener('click', function () { show(cur + 1, 1); });
    dlg.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') show(cur - 1, -1); if (e.key === 'ArrowRight') show(cur + 1, 1); });
    // пальцем: вбок — листать, вниз или вверх — закрыть, тап мимо фото — закрыть
    var p0 = null;
    st.addEventListener('pointerdown', function (e) {
      if (!e.isPrimary || e.button) return;
      p0 = { x: e.clientX, y: e.clientY, img: e.target === im };
      try { st.setPointerCapture(e.pointerId); } catch (x) { /* не страшно */ }
    });
    st.addEventListener('pointermove', function (e) {
      if (!p0) return; var dx = e.clientX - p0.x, dy = e.clientY - p0.y;
      if (Math.abs(dx) > Math.abs(dy)) gsap.set(im, { x: dx, y: 0 }); else gsap.set(im, { x: 0, y: dy, opacity: 1 - Math.min(.7, Math.abs(dy) / 400) });
    });
    function up(e) {
      if (!p0) return; var dx = e.clientX - p0.x, dy = e.clientY - p0.y, ax = Math.abs(dx), ay = Math.abs(dy), onImg = p0.img; p0 = null;
      if (e.type !== 'pointercancel') {
        if (ax < 8 && ay < 8) { if (!onImg) close(); return; }
        if (ax > 55 && ax > ay) { show(cur + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); return; }
        if (ay > 80 && ay > ax) { close(); return; }
      }
      gsap.to(im, { x: 0, y: 0, opacity: 1, duration: .35 });
    }
    st.addEventListener('touchmove', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); // без инерции: иначе следующее касание пропадёт
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  }
})();
