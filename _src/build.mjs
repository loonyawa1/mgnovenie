// Собирает index.html из _src/content.mjs.  Запуск из папки сайта: node _src/build.mjs
// node _src/build.mjs --serve  — собрать и открыть локально (http://127.0.0.1:8080)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { site, chapters, research, sources, tools } from './content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const credits = JSON.parse(fs.readFileSync(path.join(root, 'assets/img/credits.json'), 'utf8'));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rich = s => esc(s).replace(/&lt;(\/?)em&gt;/g, '<$1em>');          // в текстах разрешён только <em>
const plain = s => String(s).replace(/<\/?em>/g, '');
const split = w => [...w].map((ch, i) => `<span class="ch" style="--i:${i}">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');
const stamp = f => { try { return '?' + Math.round(fs.statSync(path.join(root, f)).mtimeMs).toString(36); } catch { return ''; } };

function img(id, alt, { cls = '', sizes = '(max-width: 900px) 92vw, 50vw', lb = true } = {}) {
  const c = credits[id]; if (!c) throw new Error('Нет картинки ' + id + ' в assets/img/credits.json');
  const w = c.w2 || 1800, s = c.w1 || 800;
  return `<img${cls ? ` class="${cls}"` : ''} src="assets/img/${id}-s.webp" srcset="assets/img/${id}-s.webp ${s}w, assets/img/${id}.webp ${w}w" sizes="${sizes}" alt="${esc(alt)}" width="${w}" height="${Math.round(w / c.ratio)}" loading="lazy" decoding="async"${lb ? ` data-lb="${id}"` : ''}>`;
}

function postmark(city, date, id) {
  return `<svg class="postmark" viewBox="0 0 120 120" aria-hidden="true"><defs><path id="pm-${id}" d="M60 60 m-44 0 a44 44 0 1 1 88 0 a44 44 0 1 1 -88 0"/></defs><circle cx="60" cy="60" r="56" /><circle cx="60" cy="60" r="34" /><text><textPath href="#pm-${id}">${esc(city.toUpperCase())} · ${esc(date.toUpperCase())} ·</textPath></text><text class="pm-c" x="60" y="66" text-anchor="middle">${esc(date.split(' ')[0])}</text></svg>`;
}

/* ---------------- глава: пролёт + два письма ---------------- */
function chapter(c) {
  const parts = c.letters.map((L, i) => {
    const photo = i === 0 ? c.hero.photo : c.hero.photo2;
    const cap = i === 0 ? `${c.hero.name}, ${c.hero.about}` : L.date;
    const note = c.notes[i];
    const gal = c.gallery.slice(i * 3, i * 3 + 3);
    const cmp = i === 0 && c.compare ? `
        <div class="cmp" aria-label="${esc(c.compare.label)}">
          ${img(c.compare.photo, c.compare.camera, { sizes: '(max-width: 900px) 92vw, 34vw', lb: false })}
          ${img(c.compare.photo, c.compare.eye, { cls: 'cmp-eye', sizes: '(max-width: 900px) 92vw, 34vw', lb: false })}
          <span class="c1 mono">${esc(c.compare.eye)}</span><span class="c2 mono">${esc(c.compare.camera)}</span><i aria-hidden="true">‹›</i>
          <input type="range" min="4" max="96" value="52" aria-label="${esc(c.compare.label)}">
        </div>` : '';
    return `
    <div class="story${i ? ' story--flip' : ''}">
      <figure class="portrait">
        <div class="portrait-frame"><div class="pf-in">${img(photo, cap, { sizes: '(max-width: 900px) 92vw, 40vw' })}</div></div>
        <figcaption class="hand">${esc(cap)}</figcaption>
      </figure>
      <article class="letter">
        <div class="letter-top">
          <span class="letter-date mono">${esc(L.date)}</span>
          <span class="stamp">${img(c.stamp, '', { sizes: '90px', lb: false })}</span>
          ${postmark(c.envelope.city, L.date.split(', ')[1] || '', c.key + i)}
        </div>
        <p class="greet hand">${esc(L.greet)}</p>
        ${L.body.map(p => `<p class="lp">${esc(p)}</p>`).join('\n        ')}
        ${L.sign ? `<p class="sign hand">${esc(L.sign)}</p>` : `<p class="pto mono">продолжение следует →</p>`}
      </article>
    </div>
    <div class="gal${i ? ' gal--flip' : ''}">
      <div class="gal-imgs">
        ${gal.map(([id, alt], k) => `<figure class="gi gi${k}"><div class="gi-in">${img(id, alt, { sizes: '(max-width: 900px) 92vw, 34vw' })}</div><figcaption class="mono">${esc(alt)}</figcaption></figure>`).join('\n        ')}
      </div>
      <aside class="note">
        <p class="note-kind mono">${esc(note.kind)}</p>
        <h4 class="note-h">${esc(note.title)}</h4>
        <p class="note-t">${esc(note.text)}</p>${cmp}
        <div class="note-fact"><b>${esc(note.fact[0])}</b><span>${esc(note.fact[1])}</span></div>
      </aside>
    </div>`;
  }).join('\n');

  return `
<!-- ========== ${c.num} ${c.name.toUpperCase()} ========== -->
<section class="chapter ch--${c.key}" id="ch-${c.key}" data-chapter="${c.num} — ${esc(c.name)}" data-key="${c.key}">
  <div class="op op--${c.key}">
    <div class="op-sticky">
      <div class="op-photo">${img(c.gallery[0][0], '', { sizes: '100vw', lb: false })}</div>
      <div class="op-title">
        <p class="op-num mono"><span>${c.num}</span> / 0${chapters.length} · ${esc(c.phenomenon)}</p>
        <h2 class="op-h" aria-label="${esc(c.name)}">${split(c.name)}</h2>
        <p class="op-place">${esc(c.place)}</p>
        <p class="op-meta mono"><span>${esc(c.coords)}</span><i> &nbsp;·&nbsp; </i><span>сезон: ${esc(c.season)}</span></p>
      </div>
      <p class="op-beat">${esc(c.beat).replace(/[а-яё]+(?:-[а-яё]+)+/giu, m => `<span class="nb">${m}</span>`)}</p>
      ${c.hint ? `<p class="op-hint mono">${esc(c.hint)}</p>` : ''}
    </div>
  </div>
  <div class="ch-body">
    <div class="ch-lead">
      <p class="mono">Письмо ${c.num} · от: ${esc(c.envelope.from)} · кому: ${esc(c.envelope.to)}</p>
    </div>
${parts}
  </div>
</section>`;
}

/* ---------------- остальные блоки ---------------- */
const envelopes = chapters.map((c, i) => `
      <a class="env env--${c.key}" href="#ch-${c.key}"><span class="env-in">
        <span class="env-back"></span>
        <svg class="env-flap" viewBox="0 0 300 90" aria-hidden="true"><path class="ef-out" d="M3 0H297Q301 0 298 2L157 84Q150 88 143 84L2 2Q-1 0 3 0Z"/><path class="ef-in" d="M17 0H283L154 75Q150 77 146 75Z"/></svg>
        <span class="env-paper"><span class="hand">${esc(c.letters[0].greet)}</span></span>
        <span class="env-front"></span>
        <span class="env-stamp">${img(c.stamp, '', { sizes: '90px', lb: false })}</span>
        ${postmark(c.envelope.city, c.letters[0].date.split(', ')[1], 'env' + i)}
        <span class="env-to hand">Кому: ${esc(c.envelope.to)}</span>
        <span class="env-from mono">${c.num} · ${esc(c.name)} · от: ${esc(c.envelope.from)}</span>
      </span></a>`).join('');

// полёт сквозь фотографии: сдвиг от центра (в % экрана) и ширина
const spots = [[-27, -10, 46], [27, 12, 44], [-25, 16, 42], [26, -16, 46], [-30, 2, 42], [30, 5, 42], [-22, -20, 44], [24, 20, 46], [-28, 14, 44], [28, -8, 44], [-24, -14, 46], [26, 15, 42], [-30, -4, 44], [28, -16, 42], [-24, 18, 44]];
const flyList = site.flight.map(([id, alt], i) => { const [x, y, w] = spots[i % spots.length]; const r = credits[id].ratio; return `<figure class="fly-i" data-x="${i === site.flight.length - 1 ? 0 : x}" data-y="${i === site.flight.length - 1 ? 0 : y}" style="--w:${i === site.flight.length - 1 ? `min(88vw,calc(80vh * ${r}))` : `max(${Math.round(w * Math.min(1, r / 1.1))}vw,${Math.round(280 * Math.min(1, r / 1.1))}px)`};--r:${r}">${img(id, alt, { sizes: '(max-width: 900px) 90vw, 70vw' })}<figcaption class="mono">${esc(alt)}</figcaption></figure>`; }).join('\n      ');

const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const pct = v => (v / 12 * 100).toFixed(2) + '%';
const cal = `<div class="cal" role="table" aria-label="Сезоны явлений по месяцам">
      <div class="cal-row cal-head" role="row"><span role="columnheader"></span><div class="cal-track">${months.map(m => `<span class="mono">${m}</span>`).join('')}</div></div>
      ${site.seasons.map(([k, label, segs, peak]) => `<div class="cal-row" role="row"><span class="cal-l" role="rowheader">${esc(label)}</span><div class="cal-track">${segs.map(([a, b]) => `<i class="cal-bar cal--${k}" style="--a:${pct(a - 1)};--b:${pct(b - a)}"></i>`).join('')}${peak ? `<b class="cal-peak" style="--a:${pct(peak - 1)}"></b>` : ''}</div></div>`).join('\n      ')}
    </div>`;

const creditList = Object.keys(credits).map(id => {
  const c = credits[id], name = c.title.replace(/\.(jpe?g|png|webp|tiff?)$/i, '').replace(/_/g, ' ');
  return `<li><a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(name)}</a> — ${esc(c.artist || 'автор не указан')}, ${c.licenseUrl ? `<a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener">${esc(c.license)}</a>` : esc(c.license)}</li>`;
}).join('\n        ');

const nav = [['#why', 'Исследование'], ...chapters.map(c => ['#ch-' + c.key, c.num + ' ' + c.name]), ['#dive', 'Подо льдом'], ['#gallery', 'Галерея'], ['#outro', 'Вывод']];

const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Ради мгновения — туризм ради природных явлений</title>
<meta name="description" content="Лонгрид-полёт: с орбиты, сквозь северное сияние и звездопад, к рассвету на Эльбрусе, гейзерам Камчатки и прозрачному льду Байкала. Пять писем и исследования о том, зачем мы едем за трепетом.">
<meta property="og:type" content="article">
<meta property="og:locale" content="ru_RU">
<meta property="og:title" content="Ради мгновения">
<meta property="og:description" content="С орбиты — к северному сиянию, звездопаду, Эльбрусу, гейзерам и льду Байкала. Пять явлений, пять писем.">
<meta property="og:image" content="https://loonyawa1.github.io/mgnovenie/assets/img/og.jpg${stamp('assets/img/og.jpg')}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#05080f">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cdefs%3E%3CradialGradient id='g' cx='.5' cy='1.1' r='.9'%3E%3Cstop offset='.62' stop-color='%23122a5c'/%3E%3Cstop offset='.7' stop-color='%2366ffc0'/%3E%3Cstop offset='1' stop-color='%2305080f'/%3E%3C/radialGradient%3E%3C/defs%3E%3Crect width='32' height='32' rx='7' fill='url(%23g)'/%3E%3C/svg%3E">
<link rel="preload" href="assets/fonts/manrope-cyrillic-700-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/cormorant-garamond-cyrillic-400-italic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="modulepreload" href="assets/vendor/three.min.js">
<link rel="stylesheet" href="assets/css/style.css${stamp('assets/css/style.css')}">
</head>
<body>
<div id="loader" aria-hidden="true">
  <div class="ld-in">
    <p class="ld-word">${split('мгновение')}</p>
    <div class="ld-bar"><i></i></div>
    <p class="ld-count mono">набираем высоту</p>
  </div>
</div>
<canvas id="world" aria-hidden="true"></canvas>

<header class="topbar clear">
  <a class="logo" href="#top">Ради <i>мгновения</i></a>
  <p class="now mono" aria-live="polite"><span>Начало</span></p>
  <button class="snd mono" type="button" aria-pressed="false" aria-label="Звук"><span>звук</span><i aria-hidden="true"><b></b><b></b><b></b></i></button>
</header>

<nav class="alt" aria-label="Разделы">
  ${nav.map(([h, t]) => `<a href="${h}"><span>${esc(t)}</span></a>`).join('\n  ')}
  <div class="alt-m" aria-hidden="true"><b>400 км</b></div>
</nav>

<main id="top">

<!-- ========== ЗАГОЛОВОК ========== -->
<section id="hero" data-chapter="Орбита">
  <div class="hero-sticky">
    <div class="op-photo">${img(site.flight[0][0], '', { sizes: '100vw', lb: false })}</div>
    <h1 class="hero-title" aria-label="Ради мгновения: туризм ради природных явлений">
      <span class="hw-small">${split(site.titleSmall)}</span>
      <span class="hw-big">${split(site.titleBig)}</span>
    </h1>
    <div class="hero-ui">
      <p class="hu-kicker mono">${esc(site.kicker)}</p>
      <button class="motion mono" type="button" hidden>${esc(site.motionOn)}</button>
      <p class="hu-scroll mono"><span>спускайтесь</span><i></i></p>
    </div>
    <div class="hero-after">
      <p class="ha-big">${rich(site.heroBig)}</p>
      <p class="ha-small">${rich(site.heroSmall)}</p>
    </div>
  </div>
</section>

<!-- ========== ИССЛЕДОВАНИЕ ========== -->
<section id="why" data-chapter="Исследование">
  <div class="why-intro wrap">
    <p class="kicker mono">${esc(site.whyKicker)}</p>
    <p class="scrub-text">${rich(site.whyLead)}</p>
  </div>
  <div class="why-grid wrap">
    <div class="why-list">
      ${research.map(r => `<article class="rcard">
        <p class="rc-n mono">${esc(r.n)}</p>
        <h3>${esc(r.title)}</h3>
        <p>${esc(r.text)}</p>
        <p class="rc-src mono">${esc(r.src)}</p>
      </article>`).join('\n      ')}
    </div>
  </div>
  <div class="here" aria-hidden="true"><span>${esc(site.here)}</span><b class="mono"></b></div>
  <div class="why-stats wrap">
    ${site.stats.map(([n, t]) => `<div class="stat"><b data-count="${n}">${n}</b><span>${esc(t)}</span></div>`).join('\n    ')}
  </div>
  <blockquote class="why-quote wrap">
    <p>${esc(site.quote)}</p>
    <cite class="mono">${esc(site.quoteBy)}</cite>
  </blockquote>
</section>

<!-- ========== ПЕРЕХОД К ИСТОРИЯМ ========== -->
<section id="post" data-chapter="Пять писем">
  <div class="post-sticky">
    <div class="post-head wrap">
      <p class="kicker mono">${esc(site.postKicker)}</p>
      <h2 class="post-h">${rich(site.postTitle)}</h2>
      <p class="post-sub">${esc(site.postText)}</p>
    </div>
    <div class="envs">${envelopes}
    </div>
  </div>
</section>
${chapters.map(chapter).join('\n')}

<!-- ========== ПОД ЛЬДОМ ========== -->
<section id="dive" data-chapter="Подо льдом">
  <div class="dive-sticky">
    <p class="dive-n" aria-label="1642 метра"><span>0</span><small>м</small></p>
    <div class="dive-t"><h2>${rich(site.diveTitle)}</h2><p>${esc(site.diveText)}</p></div>
  </div>
</section>

<!-- ========== ГАЛЕРЕЯ ========== -->
<section id="gallery" data-chapter="Галерея">
  <div class="fly">
    <div class="fly-sticky">
      <div class="fly-head"><p class="kicker mono">${esc(site.galKicker)}</p><h2>${rich(site.galTitle)}</h2></div>
      ${flyList}
    </div>
  </div>
</section>

<!-- ========== КОММЕНТАРИЙ ========== -->
<section id="after" data-chapter="Комментарий">
  <div class="wrap">
    <div class="after-grid">
      <div class="after-l">
        <p class="kicker mono">${esc(site.afterKicker)}</p>
        <h2 class="after-h">${rich(site.afterTitle)}</h2>
      </div>
      <div class="after-r">
        <p class="after-lead">${esc(site.afterLead)}</p>
        ${site.afterText.map(p => `<p>${esc(p)}</p>`).join('\n        ')}
      </div>
    </div>
    <div class="cal-wrap">
      <h3 class="cal-h">${esc(site.calTitle)}</h3>
      ${cal}
      <p class="cal-note mono">${esc(site.calNote)}</p>
    </div>
  </div>
</section>

<!-- ========== ВЫВОД ========== -->
<section id="outro" data-chapter="Вывод">
  <div class="wrap">
    <p class="kicker mono">${esc(site.outroKicker)}</p>
    <h2 class="outro-h">${rich(site.outroTitle)}</h2>
    <div class="outro-cols">
      ${site.outroText.map(p => `<p>${esc(p)}</p>`).join('\n      ')}
    </div>
  </div>
  <div class="outro-end wrap">
    <p class="outro-go" aria-label="${esc(site.outroGo)}">${split(site.outroGo)}</p>
    <a class="btn-top" href="#top"><span>${esc(site.outroTop)}</span><i>↑</i></a>
  </div>
</section>

</main>

<footer class="foot wrap">
  <div class="foot-grid">
    <div>
      <p class="foot-logo">Ради <i>мгновения</i></p>
      <p class="foot-t">${esc(site.about)}</p>
    </div>
    <div>
      <p class="foot-h mono">Исследования</p>
      <ol class="foot-src">
        ${sources.map(([t, u]) => `<li>${u ? `<a href="${u}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t)}</li>`).join('\n        ')}
      </ol>
    </div>
  </div>
  <section class="foot-tools" aria-labelledby="tools-h">
    <h2 class="foot-h mono" id="tools-h">Чем сделан этот сайт</h2>
    <dl>
      ${tools.map(([n, t]) => `<div><dt>${esc(n)}</dt><dd>${esc(t)}</dd></div>`).join('\n      ')}
    </dl>
  </section>
  <details class="foot-credits">
    <summary class="mono">Фотографии, карты и звуки: авторы и лицензии</summary>
    <ol>
        <li>Снимки мест — <a href="https://registry.opendata.aws/sentinel-2-l2a-cogs/" target="_blank" rel="noopener">Copernicus Sentinel-2</a> (изменённые данные Copernicus Sentinel): Териберка, 17 марта 2021; Алтай, 27 августа 2019; Эльбрус, 2 июля 2019; Долина гейзеров, 9 сентября 2023; Байкал, 18 марта 2020</li>
        <li>Карты высот — <a href="https://registry.opendata.aws/copernicus-dem/" target="_blank" rel="noopener">Copernicus DEM GLO-30</a>: © DLR e.V. 2010–2014 и © Airbus Defence and Space GmbH 2014–2018, предоставлены в рамках программы COPERNICUS Европейским союзом и ESA</li>
        <li>Горизонт за Эльбрусом — <a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless</a>, EOX IT Services GmbH (содержит изменённые данные Copernicus Sentinel 2016–2017), CC BY 4.0, и <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a> (Mapzen; данные SRTM, ETOPO1, GMTED2010)</li>
        <li>Фактура скал — <a href="https://polyhaven.com/textures/rock" target="_blank" rel="noopener">Poly Haven</a>, CC0</li>
        <li>Голос льда и бульканье грязевых котлов — записи Йеллоустонского парка, <a href="https://www.nps.gov/yell/learn/photosmultimedia/soundlibrary.htm" target="_blank" rel="noopener">National Park Service</a>, общественное достояние</li>
        <li>Земля днём и ночью — NASA Earth Observatory, Blue Marble и Black Marble</li>
        <li>Панорама Млечного Пути — <a href="https://commons.wikimedia.org/wiki/File:ESO_-_Milky_Way.jpg" target="_blank" rel="noopener">ESO / S. Brunier</a>, CC BY 4.0</li>
        ${creditList}
    </ol>
  </details>
  <button class="motion motion-off mono" type="button" hidden>${esc(site.motionOff)}</button>
  <p class="foot-small mono">Шрифты Cormorant Garamond, Manrope, Caveat, JetBrains Mono — SIL Open Font License. Анимация — GSAP, Lenis, three.js.</p>
</footer>

<dialog id="lb" aria-label="Просмотр фото">
  <div class="lb-stage"><img alt=""></div>
  <p class="lb-cap mono"></p>
  <button class="lb-p" type="button" aria-label="Предыдущее фото"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
  <button class="lb-n" type="button" aria-label="Следующее фото"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
  <button class="lb-x" type="button" aria-label="Закрыть"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
</dialog>

<script src="assets/vendor/gsap.min.js"></script>
<script src="assets/vendor/ScrollTrigger.min.js"></script>
<script src="assets/vendor/SplitText.min.js"></script>
<script src="assets/vendor/lenis.min.js"></script>
<script src="assets/js/sound.js${stamp('assets/js/sound.js')}"></script>
<script>window.WORLD_SRC='./world.js${stamp('assets/js/world.js')}'</script>
<script src="assets/js/main.js${stamp('assets/js/main.js')}"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('index.html', (html.length / 1024).toFixed(0) + ' KB');

/* ---------------- просмотр у себя на компьютере ---------------- */
if (process.argv.includes('--serve')) {
  const http = await import('node:http');
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };
  http.createServer((q, s) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, path.normalize(p)); if (!f.startsWith(root)) { s.writeHead(403); return s.end(); }
    fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); return s.end('нет такого файла'); } s.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); s.end(b); });
  }).listen(8080, '127.0.0.1', () => console.log('Открывайте http://127.0.0.1:8080  (остановить — Ctrl+C)'));
}
