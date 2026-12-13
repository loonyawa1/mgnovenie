/* Звук мест. Никаких файлов: ветер, гул, звон льда собираются прямо в браузере (Web Audio). По умолчанию выключен. */
(function () {
  'use strict';
  var ctx, master, L = {}, on = false, cur = '', iceT = 0, timer;
  function noise(sec, brown) {
    var n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate), i;
    for (var c = 0; c < 2; c++) {
      var d = b.getChannelData(c), v = 0;
      for (i = 0; i < n; i++) { var w = Math.random() * 2 - 1; if (brown) { v = (v + .02 * w) / 1.02; d[i] = v * 3.4; } else d[i] = w * .5; }
      for (i = 0; i < 4000; i++) { var k = i / 4000; d[i] = d[i] * k + d[n - 4000 + i] * (1 - k); }
    }
    var s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = (n - 4000) / ctx.sampleRate; s.start(); return s;
  }
  function filt(type, f, q) { var x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q || .7; return x; }
  function gain(v) { var g = ctx.createGain(); g.gain.value = v; return g; }
  function lfo(param, rate, depth) { var o = ctx.createOscillator(), g = gain(depth); o.frequency.value = rate; o.connect(g); g.connect(param); o.start(); }
  function layer(name) { var g = gain(0); g.connect(master); L[name] = g; return g; }
  function chain() { for (var i = 0; i < arguments.length - 1; i++) arguments[i].connect(arguments[i + 1]); }
  function make() {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
    ctx = new C(); master = gain(0); chain(master, ctx.createDynamicsCompressor(), ctx.destination);
    var white = noise(5), brown = noise(6, true);
    var wf = filt('bandpass', 420, .9), wg = gain(.7); lfo(wf.frequency, .07, 190); lfo(wf.frequency, .19, 90); lfo(wg.gain, .11, .3); chain(white, wf, wg, layer('wind'));
    var hf = filt('bandpass', 1500, 2.5), hg = gain(.12); lfo(hf.frequency, .09, 500); lfo(hg.gain, .13, .09); chain(white, hf, hg, L.wind);
    chain(brown, filt('lowpass', 95), gain(2.2), layer('rumble'));
    var bf = filt('bandpass', 850, 1.2), bg = gain(.35); lfo(bg.gain, 3.1, .12); lfo(bg.gain, 7.7, .1); chain(white, bf, bg, layer('steam'));
    chain(brown, filt('lowpass', 260), gain(1.3), layer('water'));
    var pf = filt('lowpass', 520); lfo(pf.frequency, .05, 220); pf.connect(layer('pad'));
    [55, 82.4, 110, 164.8, 220.5, 277.2].forEach(function (f, i) {
      var o = ctx.createOscillator(), g = gain(.16 / (1 + i * .55)); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = (i - 3) * 2.2;
      lfo(g.gain, .04 + i * .017, .05 / (1 + i)); chain(o, g, pf); o.start();
    });
    var sh = layer('shimmer');
    [659.3, 880, 1108.7, 1318.5, 1760].forEach(function (f, i) { var o = ctx.createOscillator(), g = gain(.012); o.frequency.value = f; lfo(g.gain, .06 + i * .031, .012); lfo(o.frequency, .11 + i * .02, 2.5); chain(o, g, sh); o.start(); });
    var d = ctx.createDelay(1), fb = gain(.45), ice = layer('ice'); d.delayTime.value = .21; chain(d, fb, d); d.connect(ice);
    L.iceIn = gain(1); L.iceIn.connect(ice); L.iceIn.connect(d);
    return true;
  }
  // голос байкальского льда: короткий звук, скользящий сверху вниз
  function chirp() {
    var t = ctx.currentTime, o = ctx.createOscillator(), g = gain(0), p = ctx.createStereoPanner ? ctx.createStereoPanner() : gain(1);
    if (p.pan) p.pan.value = Math.random() * 1.6 - .8;
    o.frequency.setValueAtTime(900 + Math.random() * 1700, t); o.frequency.exponentialRampToValueAtTime(90 + Math.random() * 80, t + .28 + Math.random() * .25);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16 + Math.random() * .16, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + .55);
    chain(o, g, p, L.iceIn); o.start(t); o.stop(t + .7);
  }
  var MIX = {
    space: { pad: .55, shimmer: .35 }, aurora: { pad: .34, shimmer: 1, wind: .22 }, stars: { pad: .3, shimmer: .5, wind: .16 },
    mountains: { wind: .85, pad: .12 }, geysers: { steam: .55, rumble: .55, wind: .12 }, baikal: { wind: .34, ice: .7 }, dive: { water: .85, pad: .3, ice: .25 }, quiet: { pad: .3 }
  };
  function mix(name) {
    cur = name; if (!ctx) return; var m = MIX[name] || MIX.quiet;
    ['wind', 'rumble', 'steam', 'water', 'pad', 'shimmer', 'ice'].forEach(function (k) { L[k].gain.cancelScheduledValues(ctx.currentTime); L[k].gain.setTargetAtTime(m[k] || 0, ctx.currentTime, 1.1); });
  }
  window.Sound = {
    toggle: function () {
      if (!ctx && !make()) return false;
      on = !on; if (ctx.state === 'suspended') ctx.resume();
      master.gain.setTargetAtTime(on ? .55 : 0, ctx.currentTime, .5); mix(cur || 'space'); clearInterval(timer);
      if (on) timer = setInterval(function () {
        if ((cur === 'baikal' || cur === 'dive') && performance.now() > iceT) { chirp(); if (Math.random() < .4) setTimeout(chirp, 130 + Math.random() * 300); iceT = performance.now() + 1400 + Math.random() * 4200; }
      }, 200);
      return on;
    },
    scene: function (n) { if (n !== cur) mix(n); },
    boom: function () {
      if (!on || !ctx) return; var t = ctx.currentTime;
      L.rumble.gain.setTargetAtTime(1.6, t, .3); L.rumble.gain.setTargetAtTime(MIX.geysers.rumble, t + 5, 2);
      L.steam.gain.setTargetAtTime(1.3, t, .4); L.steam.gain.setTargetAtTime(MIX.geysers.steam, t + 6, 2);
    }
  };
  document.addEventListener('visibilitychange', function () { if (!ctx || !on) return; if (document.hidden) ctx.suspend(); else ctx.resume(); });
})();
