/* Звук мест: тихая музыка, которая сама себя сочиняет, у каждого места свой аккорд; мягкий низкий ветер;
   настоящие записи — поющий лёд и грязевые котлы (assets/audio). Без резких высоких частот. По умолчанию выключен.
   Громкости мест — в таблице PLACE, общая громкость — LOUD. */
(function () {
  'use strict';
  var BASE = (document.currentScript && document.currentScript.src || '').replace(/js\/[^/]*$/, 'audio/');
  var LOUD = .62, ctx, out, room, banks = [], cur = 0, L = {}, on = false, place = '', noteT = 0, timer, tapes = {}, live = null;
  // аккорд (номера нот MIDI), ноты мелодии, пауза между нотами в секундах, громкость аккорда и ветра, запись
  var PLACE = {
    space: { ch: [38, 45, 50, 57, 61, 64], mel: [69, 73, 74, 76, 78, 81], gap: 4.2, pad: 1, wind: 0 },
    aurora: { ch: [33, 45, 52, 57, 59, 64], mel: [69, 71, 73, 76, 81, 83], gap: 2.6, pad: .9, wind: .16 },
    stars: { ch: [42, 49, 52, 57, 61, 64], mel: [73, 76, 78, 80, 81, 85], gap: 2.9, pad: .85, wind: .10 },
    mountains: { ch: [38, 45, 50, 54, 57, 64], mel: [66, 69, 71, 74, 76, 78], gap: 4.4, pad: .9, wind: .5 },
    geysers: { ch: [43, 50, 55, 59, 62, 66], mel: [67, 71, 74, 78, 79, 81], gap: 4.8, pad: .75, wind: .08, tape: 'mud', tapeV: .5 },
    baikal: { ch: [40, 47, 52, 55, 59, 66], mel: [71, 74, 76, 78, 79, 83], gap: 4.4, pad: .8, wind: .26, tape: 'ice', tapeV: .5 },
    dive: { ch: [28, 40, 47, 52, 55, 62], mel: [64, 67, 71, 74], gap: 6.5, pad: 1, wind: .22, tape: 'ice', tapeV: .34 },
    quiet: { ch: [38, 45, 52, 57, 61, 66], mel: [69, 73, 76, 78, 81], gap: 5, pad: .8, wind: 0 }
  };
  var R = Math.random, hz = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
  function gain(v) { var g = ctx.createGain(); g.gain.value = v; return g; }
  function filt(type, f, q) { var x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q || .5; return x; }
  function chain() { for (var i = 0; i < arguments.length - 1; i++) arguments[i].connect(arguments[i + 1]); return arguments[arguments.length - 1]; }
  function pan(v) { if (!ctx.createStereoPanner) return gain(1); var p = ctx.createStereoPanner(); p.pan.value = v; return p; }
  function lfo(param, rate, depth) { var o = ctx.createOscillator(); o.frequency.value = rate; chain(o, gain(depth)).connect(param); o.start(); }
  function to(param, v, tau, t) { t = t || ctx.currentTime; if (param.cancelScheduledValues) param.cancelScheduledValues(t); param.setTargetAtTime(v, t, tau); }

  // «зал»: мягкий хвост без шипения, верх гаснет первым
  function hall() {
    var n = ctx.sampleRate * 4 | 0, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) { var d = b.getChannelData(c), y = 0; for (var i = 0; i < n; i++) { var t = i / n, k = .32 * Math.pow(1 - t, 2) + .015; y += ((R() * 2 - 1) - y) * k; d[i] = y * Math.pow(1 - t, 2.6) * Math.min(1, i / 900); } }
    var v = ctx.createConvolver(); v.buffer = b; return v;
  }
  // ветер: только низ, никакого «белого шума»
  function wind() {
    var n = ctx.sampleRate * 9 | 0, e = 8000, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) { var d = b.getChannelData(c), v = 0, i; for (i = 0; i < n; i++) { v = (v + .02 * (R() * 2 - 1)) / 1.02; d[i] = v * 3.2; } for (i = 0; i < e; i++) { var k = i / e; d[i] = d[i] * Math.sqrt(k) + d[n - e + i] * Math.sqrt(1 - k); } }
    var s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = (n - e) / ctx.sampleRate; s.start();
    var f = filt('lowpass', 250, .3), g = gain(.6); lfo(g.gain, .06, .28); lfo(g.gain, .017, .12); lfo(f.frequency, .045, 90); chain(s, f, filt('lowpass', 520, .4), g, L.wind);
    L.burstF = filt('lowpass', 130, .4); L.burst = gain(0); chain(s, L.burstF, L.burst, out);
  }
  function bank() {
    var b = { o: [], g: gain(0), p: '' }, f = filt('lowpass', 640, .3); lfo(f.frequency, .04, 180); chain(f, b.g);
    for (var i = 0; i < 6; i++) {
      var v = gain(.19 / (1 + i * .32)), q = pan((i % 2 ? 1 : -1) * i * .11); lfo(v.gain, .03 + i * .013, .07 / (1 + i * .4)); chain(v, q, f);
      for (var k = 0; k < 2; k++) { var o = ctx.createOscillator(), h = gain(k ? .35 : 1); o.type = k ? 'triangle' : 'sine'; o.detune.value = k ? 5 : -3; chain(o, h, v); o.start(); b.o.push([o, i]); }
    }
    b.g.connect(L.pad); return b;
  }
  function make() {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
    ctx = new C(); out = gain(0); chain(out, filt('lowpass', 4200, .4), ctx.destination);
    room = hall(); chain(room, gain(.55), out);
    ['pad', 'wind', 'bell', 'tape'].forEach(function (k) { L[k] = gain(k === 'bell' || k === 'tape' ? 1 : 0); L[k].connect(out); });
    chain(L.pad, gain(.35), room); chain(L.bell, gain(.9), room); chain(L.tape, gain(.25), room);
    banks = [bank(), bank()]; wind(); return true;
  }
  // одна нота: мягкий удар и долгий хвост
  function note(m, v, t) {
    t = t || ctx.currentTime + .02; var g = gain(0), p = pan(R() * 1.2 - .6), f = hz(m); chain(g, p, L.bell);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .035); g.gain.setTargetAtTime(0, t + .035, .95);
    [[1, 1], [2, .22], [3, .05]].forEach(function (a) { var o = ctx.createOscillator(), h = gain(a[1]); o.frequency.value = f * a[0]; chain(o, h, g); o.start(t); o.stop(t + 6); });
  }
  // запись по кругу: следующий повтор плавно наплывает на предыдущий
  function tape(name) {
    if (tapes[name]) return; var q = tapes[name] = { g: gain(0), next: 0, buf: null }; q.g.connect(L.tape);
    fetch(BASE + name + '.mp3').then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(function (a) { return new Promise(function (y, n) { ctx.decodeAudioData(a, y, n); }); }).then(function (b) { q.buf = b; }).catch(function () { });
  }
  function roll(q) {
    var t = ctx.currentTime; if (!q.buf || t < q.next - 1) return; var s = ctx.createBufferSource(), g = gain(0), d = q.buf.duration - .3, x = Math.max(t + .05, q.next), e = 4;
    s.buffer = q.buf; chain(s, g, q.g); g.gain.setValueAtTime(0, x); g.gain.linearRampToValueAtTime(1, x + e); g.gain.setValueAtTime(1, x + d - e); g.gain.linearRampToValueAtTime(0, x + d); s.start(x); s.stop(x + d + .1); q.next = x + d - e;
  }
  function scene(name) {
    place = PLACE[name] ? name : 'quiet'; if (!ctx || !on) return; var m = PLACE[place], t = ctx.currentTime;
    to(L.pad.gain, .5 * m.pad, 1.5); to(L.wind.gain, m.wind, 1.8);
    if (banks[cur].p !== m.ch.join()) { // новый аккорд вплывает, старый тает
      var a = banks[cur], b = banks[cur = 1 - cur]; to(a.g.gain, 0, 1.5); to(b.g.gain, 0, .05); b.p = m.ch.join();
      b.o.forEach(function (o) { o[0].frequency.cancelScheduledValues(t); o[0].frequency.setValueAtTime(hz(m.ch[o[1]]), t + .3); }); b.g.gain.setTargetAtTime(1, t + .35, 1.5);
    }
    if (m.tape) tape(m.tape); for (var k in tapes) to(tapes[k].g.gain, k === m.tape ? m.tapeV : 0, 1.6);
    noteT = Math.min(noteT, t + 1.6);
  }
  function beat() {
    if (!on || !ctx || !place) return; var m = PLACE[place], t = ctx.currentTime;
    if (m.tape && tapes[m.tape]) roll(tapes[m.tape]);
    if (t > noteT) { var i = R() * m.mel.length | 0; note(m.mel[i], .05 + R() * .05); if (R() < .35) note(m.mel[(i + 2) % m.mel.length], .04, t + .45 + R() * .5); noteT = t + m.gap * (.6 + R() * .9); }
  }
  window.Sound = {
    toggle: function () {
      if (!ctx && !make()) return false;
      on = !on; if (ctx.state === 'suspended' && on) ctx.resume();
      to(out.gain, on ? LOUD : 0, on ? .9 : .25); clearInterval(timer); clearTimeout(live);
      if (on) { noteT = ctx.currentTime + 1.2; scene(place || 'space'); timer = setInterval(beat, 250); }
      else live = setTimeout(function () { if (!on) ctx.suspend(); }, 1600); // выключенный звук не тратит процессор
      return on;
    },
    scene: function (n) { if (n !== place) scene(n); },
    // извержение: глубокий мягкий гул
    boom: function () { if (!on || !ctx) return; var t = ctx.currentTime; to(L.burst.gain, .7, .5); L.burst.gain.setTargetAtTime(0, t + 4, 1.7); to(L.burstF.frequency, 520, .6); L.burstF.frequency.setTargetAtTime(130, t + 3, 1.5); },
    // метеор: три ноты вниз
    star: function () { if (!on || !ctx) return; var t = ctx.currentTime + .02; [88, 85, 81].forEach(function (m, i) { note(m, .06 - i * .012, t + i * .13); }); },
    beat: beat
  };
  document.addEventListener('visibilitychange', function () { if (!ctx || !on) return; if (document.hidden) ctx.suspend(); else ctx.resume(); });
})();
