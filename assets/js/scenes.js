/* Сцены на canvas: пар гейзеров, звёздное небо с Персеидами, северное сияние.
   Каждая сцена: start() / stop() / progress(p) / once() — один кадр без анимации. */
window.Scenes = (function () {
  'use strict';
  var DPR = Math.min(window.devicePixelRatio || 1, 1.5);

  function fit(cv) {
    var w = Math.max(1, cv.clientWidth | 0), h = Math.max(1, cv.clientHeight | 0);
    if (cv.width !== Math.round(w * DPR) || cv.height !== Math.round(h * DPR)) {
      cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR);
    }
    return { w: w, h: h };
  }
  function loop(draw) {
    var on = false, raf = 0, last = 0;
    function f(t) {
      if (!on) return;
      var dt = Math.min(50, last ? t - last : 16); last = t;
      draw(dt, t);
      raf = requestAnimationFrame(f);
    }
    return {
      start: function () { if (on) return; on = true; last = 0; raf = requestAnimationFrame(f); },
      stop: function () { on = false; cancelAnimationFrame(raf); }
    };
  }
  function sprite(size, stops) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    var x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
    x.fillStyle = g; x.fillRect(0, 0, size, size);
    return c;
  }

  /* ---------- пар гейзеров ---------- */
  function steam(cv) {
    var ctx = cv.getContext('2d'), p = 0, parts = [], acc = 0;
    var puff = sprite(128, [[0, 'rgba(255,255,255,.34)'], [.45, 'rgba(240,240,232,.14)'], [1, 'rgba(240,240,232,0)']]);
    var vents = [.16, .34, .5, .68, .86];
    function spawn(W, H, jet) {
      var vx = vents[(Math.random() * vents.length) | 0];
      var x = jet ? W * .5 + (Math.random() - .5) * W * .03 : W * vx + (Math.random() - .5) * W * .05;
      var r0 = jet ? 20 + Math.random() * 30 : 40 + Math.random() * 60;
      parts.push({
        x: x, y: H + r0 * .9, vx: (Math.random() - .5) * .02, vy: jet ? -(.5 + Math.random() * .45) : -(.04 + Math.random() * .06),
        r: r0, g: jet ? .05 : .03, life: 0,
        max: jet ? 1800 + Math.random() * 1400 : 5000 + Math.random() * 4000, a: jet ? .9 : .5 + Math.random() * .3
      });
    }
    function draw(dt) {
      var s = fit(cv), W = s.w, H = s.h;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      var jet = p > .3 && p < .8, rate = 9 + p * 12 + (jet ? 40 : 0);
      acc += dt / 1000 * rate;
      while (acc > 1 && parts.length < 320) { acc--; spawn(W, H, jet && Math.random() < .7); }
      for (var i = parts.length - 1; i >= 0; i--) {
        var q = parts[i];
        q.life += dt; q.x += q.vx * dt + Math.sin((q.life + i * 50) / 900) * .15; q.y += q.vy * dt; q.r += q.g * dt;
        q.vy *= .9995;
        var k = q.life / q.max;
        if (k >= 1 || q.y < -q.r) { parts.splice(i, 1); continue; }
        ctx.globalAlpha = q.a * Math.sin(Math.PI * Math.min(1, k * 1.15)) * .8;
        ctx.drawImage(puff, q.x - q.r, q.y - q.r, q.r * 2, q.r * 2);
      }
      ctx.globalAlpha = 1;
    }
    var L = loop(draw);
    return { start: L.start, stop: L.stop, progress: function (v) { p = v; }, once: function () { for (var i = 0; i < 120; i++) draw(50); } };
  }

  /* ---------- звёздное небо и метеоры ---------- */
  function sky(cv) {
    var ctx = cv.getContext('2d'), p = 0, stars = [], mets = [], acc = 0, W = 0, H = 0, milky = null, t0 = 0;
    function build() {
      var s = fit(cv); W = s.w; H = s.h; stars = [];
      var n = Math.min(900, (W * H / 2200) | 0);
      for (var i = 0; i < n; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() < .93 ? Math.random() * .9 + .2 : Math.random() * 1.4 + .9, ph: Math.random() * 6.28, sp: .5 + Math.random() * 2, d: Math.random() });
      milky = document.createElement('canvas'); milky.width = W; milky.height = H;
      var m = milky.getContext('2d');
      m.translate(W * .5, H * .45); m.rotate(-.5);
      for (var k = 0; k < 1400; k++) {
        var gx = (Math.random() - .5) * W * 1.6, gy = (Math.random() + Math.random() + Math.random() - 1.5) * H * .12;
        m.fillStyle = 'rgba(' + (200 + Math.random() * 55 | 0) + ',' + (205 + Math.random() * 40 | 0) + ',255,' + (Math.random() * .5) + ')';
        m.fillRect(gx, gy, Math.random() * 1.3, Math.random() * 1.3);
      }
      var bg = m.createLinearGradient(0, -H * .2, 0, H * .2);
      bg.addColorStop(0, 'rgba(120,140,200,0)'); bg.addColorStop(.5, 'rgba(150,160,210,.10)'); bg.addColorStop(1, 'rgba(120,140,200,0)');
      m.fillStyle = bg; m.fillRect(-W, -H * .2, W * 2, H * .4);
    }
    function meteor(x, y) {
      var rx = W * .12, ry = -H * .15;           // радиант — точка в созвездии Персея, вверху слева
      if (x == null) { x = W * (.2 + Math.random() * .8); y = H * (Math.random() * .55); }
      var dx = x - rx, dy = y - ry, l = Math.sqrt(dx * dx + dy * dy), sp = .7 + Math.random() * .9;
      var bright = Math.random() < .08;
      mets.push({ x: x, y: y, vx: dx / l * sp, vy: dy / l * sp, len: 90 + Math.random() * 160 + (bright ? 120 : 0), life: 0, max: 500 + Math.random() * 700, w: bright ? 2.6 : 1 + Math.random() * .8, green: bright || Math.random() < .2 });
    }
    function draw(dt, t) {
      var s = fit(cv);
      if (s.w !== W || s.h !== H || !milky) build();
      t0 += dt;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      var shift = p * H * .06;
      ctx.globalAlpha = .9; ctx.drawImage(milky, 0, -shift * .5); ctx.globalAlpha = 1;
      for (var i = 0; i < stars.length; i++) {
        var st = stars[i], a = .45 + .55 * Math.sin(t0 / 1000 * st.sp + st.ph);
        ctx.globalAlpha = Math.max(.08, a) * (.5 + st.d * .5);
        ctx.fillStyle = '#fff';
        ctx.fillRect(st.x, st.y - shift * st.d, st.r, st.r);
      }
      ctx.globalAlpha = 1;
      var rate = .12 + Math.min(1, p / .6) * 1.7;
      acc += dt / 1000 * rate;
      while (acc > 1) { acc--; meteor(); }
      ctx.lineCap = 'round';
      for (var j = mets.length - 1; j >= 0; j--) {
        var m = mets[j]; m.life += dt; m.x += m.vx * dt; m.y += m.vy * dt;
        var k = m.life / m.max; if (k >= 1) { mets.splice(j, 1); continue; }
        var fade = Math.sin(Math.PI * k), tx = m.x - m.vx / Math.hypot(m.vx, m.vy) * m.len, ty = m.y - m.vy / Math.hypot(m.vx, m.vy) * m.len;
        var g = ctx.createLinearGradient(m.x, m.y, tx, ty);
        g.addColorStop(0, 'rgba(255,255,255,' + fade + ')');
        g.addColorStop(.25, m.green ? 'rgba(170,255,210,' + fade * .6 + ')' : 'rgba(190,210,255,' + fade * .5 + ')');
        g.addColorStop(1, 'rgba(160,190,255,0)');
        ctx.strokeStyle = g; ctx.lineWidth = m.w; ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tx, ty); ctx.stroke();
      }
    }
    var L = loop(draw);
    return {
      start: L.start, stop: L.stop, progress: function (v) { p = v; },
      shoot: function (x, y) { meteor(x, y); }, once: function () { draw(16, 0); }
    };
  }

  /* ---------- северное сияние ---------- */
  function aurora(cv) {
    var ctx = cv.getContext('2d'), p = 0, T = 0, W = 0, H = 0, stars = [], snow = [];
    function strip(stops) {
      var c = document.createElement('canvas'); c.width = 4; c.height = 256;
      var x = c.getContext('2d'), g = x.createLinearGradient(0, 256, 0, 0);
      stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
      x.fillStyle = g; x.fillRect(0, 0, 4, 256); return c;
    }
    var s1 = strip([[0, 'rgba(93,255,176,0)'], [.04, 'rgba(140,255,200,.95)'], [.25, 'rgba(93,255,176,.45)'], [.6, 'rgba(120,160,255,.16)'], [.85, 'rgba(255,120,180,.10)'], [1, 'rgba(255,120,180,0)']]);
    var s2 = strip([[0, 'rgba(93,255,176,0)'], [.05, 'rgba(110,255,190,.8)'], [.3, 'rgba(70,220,160,.3)'], [.7, 'rgba(160,124,255,.18)'], [1, 'rgba(160,124,255,0)']]);
    var ribbons = [
      { y: .42, a1: .07, f1: .0021, s1: .00011, a2: .03, f2: .0063, s2: .00023, h: .42, sp: s1, al: .5 },
      { y: .34, a1: .05, f1: .0016, s1: .00008, a2: .025, f2: .0051, s2: .00019, h: .34, sp: s2, al: .38 },
      { y: .52, a1: .06, f1: .0027, s1: .00014, a2: .02, f2: .0077, s2: .0003, h: .28, sp: s1, al: .3 }
    ];
    var low = document.createElement('canvas'), lx = low.getContext('2d'), LS = 5;
    function build() {
      var s = fit(cv); W = s.w; H = s.h; stars = []; snow = [];
      low.width = Math.ceil(W / LS); low.height = Math.ceil(H / LS);
      for (var i = 0; i < Math.min(400, W * H / 4000); i++) stars.push([Math.random() * W, Math.random() * H * .8, Math.random() * 1.1 + .2, Math.random() * 6]);
      for (var k = 0; k < 90; k++) snow.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.8 + .4, v: .015 + Math.random() * .04, ph: Math.random() * 6 });
    }
    function draw(dt) {
      var s = fit(cv); if (s.w !== W || s.h !== H) build();
      T += dt;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      for (var i = 0; i < stars.length; i++) { ctx.globalAlpha = .3 + .3 * Math.sin(T / 900 + stars[i][3]); ctx.fillRect(stars[i][0], stars[i][1], stars[i][2], stars[i][2]); }
      var inten = .35 + .65 * Math.min(1, p * 1.6), lift = p * H * .08, lw = low.width, lh = low.height;
      lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalCompositeOperation = 'source-over'; lx.clearRect(0, 0, lw, lh);
      lx.globalCompositeOperation = 'lighter';
      for (var r = 0; r < ribbons.length; r++) {
        var R = ribbons[r];
        for (var x = -2; x < lw + 2; x += 1) {
          var X = x * LS;
          var y = H * R.y - lift + Math.sin(X * R.f1 + T * R.s1 * 6) * H * R.a1 + Math.sin(X * R.f2 - T * R.s2 * 6) * H * R.a2;
          var hh = H * R.h * (.55 + .45 * Math.sin(X * .004 + T * .0007 + r));
          var fl = .7 + .3 * Math.sin(X * .011 + T * .003 + r * 2);
          lx.globalAlpha = R.al * inten * fl;
          lx.drawImage(R.sp, x, (y - hh) / LS, 1.6, hh / LS);
        }
      }
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(low, 0, 0, lw * LS, lh * LS);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#eafff6';
      for (var k = 0; k < snow.length; k++) {
        var f = snow[k]; f.y += f.v * dt; f.x += Math.sin(T / 1200 + f.ph) * .2;
        if (f.y > H) { f.y = -4; f.x = Math.random() * W; }
        ctx.globalAlpha = .55; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    var L = loop(draw);
    return { start: L.start, stop: L.stop, progress: function (v) { p = v; }, once: function () { draw(16); } };
  }

  return { steam: steam, sky: sky, aurora: aurora };
})();
