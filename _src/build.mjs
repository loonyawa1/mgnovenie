// Собирает index.html из _src/content.mjs.  Запуск из корня репозитория: node _src/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chapters, research, sources } from './content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const credits = JSON.parse(fs.readFileSync(path.join(root, 'assets/img/credits.json'), 'utf8'));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// детерминированный «случай», чтобы хребты и трещины не менялись от сборки к сборке
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function img(id, alt, { cls = '', sizes = '(max-width: 800px) 100vw, 50vw', eager = false, lb = true } = {}) {
  const r = credits[id]?.ratio || 1.5;
  return `<img class="${cls}" src="assets/img/${id}-s.webp" srcset="assets/img/${id}-s.webp 800w, assets/img/${id}.webp 1800w" sizes="${sizes}" alt="${esc(alt)}" width="1800" height="${Math.round(1800 / r)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"${lb ? ` data-lb="${id}"` : ''}>`;
}

function ridge(seed, base, amp, rough, w = 1600, h = 900) {
  const R = rng(seed);
  let pts = [[0, base + (R() - .5) * amp], [w, base + (R() - .5) * amp]];
  let a = amp;
  for (let k = 0; k < 7; k++) {
    const next = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      next.push(pts[i], [(x1 + x2) / 2, (y1 + y2) / 2 + (R() - .5) * a]);
    }
    next.push(pts[pts.length - 1]);
    pts = next; a *= rough;
  }
  return `M0 ${h} ` + pts.map(([x, y]) => `L${x.toFixed(0)} ${y.toFixed(0)}`).join(' ') + ` L${w} ${h}Z`;
}

function cracks(seed) {
  const R = rng(seed); const out = [];
  function branch(x, y, ang, len, depth) {
    let d = `M${x.toFixed(0)} ${y.toFixed(0)}`;
    const steps = 6 + Math.floor(R() * 6);
    for (let i = 0; i < steps; i++) {
      ang += (R() - .5) * .9; const l = len / steps;
      x += Math.cos(ang) * l; y += Math.sin(ang) * l;
      d += ` L${x.toFixed(0)} ${y.toFixed(0)}`;
      if (depth < 2 && R() < .22) branch(x, y, ang + (R() < .5 ? -1 : 1) * (.6 + R() * .7), len * .45, depth + 1);
    }
    out.push({ d, w: depth === 0 ? 2.2 : depth === 1 ? 1.3 : .8 });
  }
  for (let i = 0; i < 5; i++) branch(800 + (R() - .5) * 200, 450 + (R() - .5) * 160, R() * Math.PI * 2, 700 + R() * 400, 0);
  return out;
}

function postmark(city, date, id) {
  return `<svg class="postmark" viewBox="0 0 120 120" aria-hidden="true"><defs><path id="pm-${id}" d="M60 60 m-44 0 a44 44 0 1 1 88 0 a44 44 0 1 1 -88 0"/></defs><circle cx="60" cy="60" r="56" /><circle cx="60" cy="60" r="34" /><text><textPath href="#pm-${id}">${esc(city.toUpperCase())} · ${esc(date.toUpperCase())} ·</textPath></text><text class="pm-c" x="60" y="66" text-anchor="middle">${esc(date.split(' ')[0])}</text></svg>`;
}

function splitWord(word) { return [...word].map(ch => `<span class="ch">${ch}</span>`).join(''); }

/* ---------------- открывающие сцены глав ---------------- */
const openers = {
  mountains(c) {
    const layers = [[11, 330, 460, .56], [23, 420, 400, .55], [37, 520, 330, .54], [41, 610, 260, .52], [53, 700, 190, .5], [67, 800, 120, .48]];
    // верх хребта подсвечен зарёй, низ уходит в тень
    const fills = [['#f0b49a', '#6b4a68'], ['#d68b8c', '#553b5c'], ['#a86a7e', '#3f2d4c'], ['#6e4865', '#2c2139'], ['#3a2a45', '#1e1729'], ['#1c1626', '#17131f']];
    const svg = i => `<svg class="mt-layer mt-l${i}" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="mtg${i}" gradientUnits="userSpaceOnUse" x1="0" y1="${layers[i][1] - layers[i][2] * .55}" x2="0" y2="${layers[i][1] + 160}"><stop offset="0" stop-color="${fills[i][0]}"/><stop offset="1" stop-color="${fills[i][1]}"/></linearGradient></defs><path d="${ridge(...layers[i])}" fill="url(#mtg${i})"/></svg>`;
    return `<div class="mt-sky"></div><div class="mt-stars"></div><div class="mt-sun"></div>
      ${svg(0)}${svg(1)}${svg(2)}
      ${title(c)}
      ${svg(3)}${svg(4)}<div class="mt-mist"></div>${svg(5)}`;
  },
  geysers(c) {
    return `<div class="op-photo">${img('g-open', 'Пар над Долиной гейзеров', { sizes: '100vw', lb: false })}</div>
      <canvas class="steam" aria-hidden="true"></canvas><div class="gy-glow"></div>${title(c)}`;
  },
  stars(c) {
    return `<div class="op-photo st-photo">${img('s-open', 'Ночное небо с метеором', { sizes: '100vw', lb: false })}</div>
      <canvas class="sky" aria-hidden="true"></canvas>${title(c)}
      <div class="st-meter mono"><span>метеоров в час:</span><span class="st-num">0</span></div>
      <p class="st-hint mono">нажмите на небо — загадайте желание</p>`;
  },
  aurora(c) {
    return `<canvas class="aurora" aria-hidden="true"></canvas>
      <svg class="au-hills" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="${ridge(91, 760, 140, .5)}"/><path class="au-h2" d="${ridge(97, 830, 70, .55)}"/></svg>
      ${title(c)}`;
  },
  baikal(c) {
    const cr = cracks(7).map(k => `<path d="${k.d}" stroke-width="${k.w}" pathLength="1"/>`).join('');
    const R = rng(5); let bubbles = '';
    for (let col = 0; col < 9; col++) {
      const x = 4 + R() * 92, top = 10 + R() * 50, n = 5 + Math.floor(R() * 7), sp = (.3 + R() * 1.2).toFixed(2);
      let b = ''; for (let i = 0; i < n; i++) { const s = (6 + R() * 16).toFixed(0); b += `<i style="width:${s}px;height:${s}px"></i>`; }
      bubbles += `<div class="bk-col" data-speed="${sp}" style="left:${x.toFixed(1)}%;top:${top.toFixed(1)}%">${b}</div>`;
    }
    return `<div class="op-photo">${img('b-open', 'Трещины в прозрачном льду Байкала', { sizes: '100vw', lb: false })}</div>
      <div class="bk-tint"></div><div class="bk-bubbles">${bubbles}</div>
      <svg class="bk-cracks" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${cr}</svg>
      ${title(c)}`;
  },
};

function title(c) {
  return `<div class="op-title">
        <p class="op-num mono"><span>${c.num}</span> / 05 · ${esc(c.phenomenon)}</p>
        <h2 class="op-h" aria-label="${esc(c.name)}">${splitWord(c.name)}</h2>
        <p class="op-place">${esc(c.place)}</p>
        <p class="op-meta mono">${esc(c.coords)} &nbsp;·&nbsp; сезон: ${esc(c.season)}</p>
      </div>`;
}

/* ---------------- глава ---------------- */
function chapter(c) {
  const parts = c.letters.map((L, i) => {
    const photo = i === 0 ? c.hero.photo : c.hero.photo2;
    const cap = i === 0 ? `${c.hero.name}, ${c.hero.about}` : `${c.hero.name}: «${c.letters[i].date.split(',')[0]}»`;
    const note = c.notes[i];
    const gal = c.gallery.slice(i * 3, i * 3 + 3);
    return `
    <div class="story${i ? ' story--flip' : ''}">
      <figure class="portrait" data-cursor="смотреть">
        <div class="portrait-frame">${img(photo, cap, { sizes: '(max-width: 800px) 90vw, 40vw' })}</div>
        <figcaption class="hand">${esc(cap)}</figcaption>
      </figure>
      <article class="letter">
        <div class="letter-top">
          <span class="letter-date mono">${esc(L.date)}</span>
          <span class="stamp">${img(c.stamp, '', { sizes: '120px', lb: false })}</span>
          ${postmark(c.envelope.city, L.date.split(', ')[1] || '', c.key + i)}
        </div>
        <p class="greet hand">${esc(L.greet)}</p>
        ${L.body.map(p => `<p class="lp">${esc(p)}</p>`).join('\n        ')}
        ${L.sign ? `<p class="sign hand">${esc(L.sign)}</p>` : `<p class="pto mono">продолжение следует →</p>`}
      </article>
    </div>
    <div class="gal${i ? ' gal--flip' : ''}">
      <div class="gal-imgs">
        ${gal.map(([id, alt], k) => `<figure class="gi gi${k}" data-cursor="смотреть"><div class="gi-in">${img(id, alt, { sizes: '(max-width: 800px) 90vw, 30vw' })}</div><figcaption class="mono">${esc(alt)}</figcaption></figure>`).join('\n        ')}
      </div>
      <aside class="note">
        <p class="note-kind mono">${esc(note.kind)}</p>
        <h4 class="note-h">${esc(note.title)}</h4>
        <p class="note-t">${esc(note.text)}</p>
        <div class="note-fact"><b>${esc(note.fact[0])}</b><span>${esc(note.fact[1])}</span></div>
      </aside>
    </div>`;
  }).join('\n');

  return `
<!-- ========== ${c.num} ${c.name.toUpperCase()} ========== -->
<section class="chapter ch--${c.key}" id="ch-${c.key}" data-chapter="${c.num} — ${esc(c.name)}" data-key="${c.key}">
  <div class="op op--${c.key}">
    <div class="op-sticky">
      ${openers[c.key](c)}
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

/* ---------------- сборка страницы ---------------- */
const heroImgs = [['a-open', 'Северное сияние', 'Сияние · Териберка'], ['b-g7', 'Прозрачный лёд Байкала', 'Лёд · Байкал'],
  ['s-g2', 'Млечный Путь и метеор', 'Звездопад · Алтай'], ['m-g4', 'Горы в альпийском зареве', 'Зарево · Кавказ'], ['g-g1', 'Долина гейзеров', 'Гейзеры · Камчатка']];

const envelopes = chapters.map((c, i) => `
      <a class="env env--${c.key}" href="#ch-${c.key}" style="--i:${i}" data-cursor="читать">
        <span class="env-back"></span>
        <span class="env-paper"></span>
        <span class="env-front"></span>
        <span class="env-flap"></span>
        <span class="env-stamp">${img(c.stamp, '', { sizes: '120px', lb: false })}</span>
        ${postmark(c.envelope.city, c.letters[0].date.split(', ')[1], 'env' + i)}
        <span class="env-to hand">Кому: ${esc(c.envelope.to)}</span>
        <span class="env-from mono">${c.num} · ${esc(c.name)} · от: ${esc(c.envelope.from)}</span>
      </a>`).join('');

const zp = [['b-g7', 'Прозрачный лёд'], ['a-g7', 'Сияние'], ['m-g5', 'Горное зарево'], ['g-g4', 'Фумаролы'], ['s-g6', 'Звёздное небо'], ['b-g3', 'Бирюзовая льдина'], ['a-g4', 'Лучи сияния']];
const allGallery = chapters.flatMap(c => c.gallery.map(g => [...g, c.name]));
const rowA = allGallery.filter((_, i) => i % 2 === 0), rowB = allGallery.filter((_, i) => i % 2 === 1);
const mqRow = (row, cls) => {
  const items = row.map(([id, alt, ch]) => `<figure class="mq-i" data-cursor="смотреть">${img(id, alt, { sizes: '420px' })}<figcaption class="mono">${esc(ch)} · ${esc(alt)}</figcaption></figure>`).join('');
  return `<div class="mq-row ${cls}"><div class="mq-track">${items}${items.replace(/data-lb="[^"]+"/g, m => m + ' aria-hidden="true"')}</div></div>`;
};

const seasons = [
  ['mountains', 'Альпийское зарево, Эльбрус', [[6, 10]]],
  ['geysers', 'Долина гейзеров, Камчатка', [[6, 10]]],
  ['stars', 'Персеиды, пик 12–13 августа', [[7.55, 8.8]], 8.4],
  ['aurora', 'Северное сияние, Кольский полуостров', [[1, 4], [9, 13]]],
  ['baikal', 'Прозрачный лёд, Байкал', [[2.5, 3.5]]],
];
const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const cal = `<div class="cal" role="table" aria-label="Сезоны явлений по месяцам">
      <div class="cal-row cal-head" role="row"><span role="columnheader"></span><div class="cal-track">${months.map(m => `<span class="mono">${m}</span>`).join('')}</div></div>
      ${seasons.map(([k, label, segs, peak]) => `<div class="cal-row" role="row"><span class="cal-l" role="rowheader">${esc(label)}</span><div class="cal-track">${segs.map(([a, b]) => `<i class="cal-bar cal--${k}" style="--a:${((a - 1) / 12 * 100).toFixed(2)}%;--b:${((b - a) / 12 * 100).toFixed(2)}%"></i>`).join('')}${peak ? `<b class="cal-peak" style="--a:${((peak - 1) / 12 * 100).toFixed(2)}%"></b>` : ''}</div></div>`).join('\n      ')}
    </div>`;

const creditOrder = Object.keys(credits);
const creditList = creditOrder.map(id => {
  const c = credits[id];
  const name = c.title.replace(/\.(jpe?g|png|webp)$/i, '').replace(/_/g, ' ');
  return `<li><a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(name)}</a> — ${esc(c.artist || 'автор не указан')}, ${c.licenseUrl ? `<a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener">${esc(c.license)}</a>` : esc(c.license)}</li>`;
}).join('\n        ');

const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Ради мгновения — туризм ради природных явлений</title>
<meta name="description" content="Лонгрид о том, почему люди едут на край страны ради нескольких минут: альпийское зарево, гейзеры Камчатки, Персеиды, северное сияние и прозрачный лёд Байкала. Пять писем и исследования о трепете.">
<meta property="og:type" content="article">
<meta property="og:locale" content="ru_RU">
<meta property="og:title" content="Ради мгновения">
<meta property="og:description" content="Почему люди едут на край страны ради нескольких минут. Пять явлений, пять писем.">
<meta property="og:image" content="https://loonyawa1.github.io/mgnovenie/assets/img/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0c0b0a">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%230c0b0a'/%3E%3Cpath d='M5 24l7-11 4 6 3-4 8 9z' fill='%23efe8dc'/%3E%3Ccircle cx='22' cy='9' r='2.5' fill='%23e8a27c'/%3E%3C/svg%3E">
<link rel="preload" href="assets/fonts/manrope-cyrillic-700-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/cormorant-garamond-cyrillic-400-italic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" as="image" href="assets/img/a-open-s.webp">
<link rel="stylesheet" href="assets/css/style.css">
</head>
<body>
<div id="loader" aria-hidden="true">
  <div class="ld-in">
    <p class="ld-word">${splitWord('мгновение')}</p>
    <p class="ld-count mono"><span>0</span>%</p>
  </div>
</div>
<div class="grain" aria-hidden="true"></div>
<div class="cursor" aria-hidden="true"><span></span><em></em></div>

<header class="topbar">
  <a class="logo" href="#top">Ради <i>мгновения</i></a>
  <p class="now mono" aria-live="polite"><span>Начало</span></p>
  <div class="progress" aria-hidden="true"><i></i></div>
</header>

<nav class="rail" aria-label="Главы">
  <a href="#why"><span>Исследование</span></a>
  ${chapters.map(c => `<a href="#ch-${c.key}"><span>${c.num} ${esc(c.name)}</span></a>`).join('\n  ')}
  <a href="#gallery"><span>Галерея</span></a>
  <a href="#outro"><span>Вывод</span></a>
</nav>

<main id="top">

<!-- ========== ЗАГОЛОВОК ========== -->
<section id="hero" data-chapter="Начало">
  <div class="hero-sticky">
    <div class="hero-media">
      ${heroImgs.map(([id, alt], i) => `<div class="hm-slide${i === 0 ? ' on' : ''}">${img(id, alt, { sizes: '100vw', eager: i === 0, lb: false })}</div>`).join('\n      ')}
    </div>
    <div class="hero-mask" aria-hidden="true">
      <div class="hero-word">
        <span class="hw-small">ради</span>
        <span class="hw-big">${splitWord('МГНОВЕНИЯ')}</span>
      </div>
    </div>
    <h1 class="sr">Ради мгновения: туризм ради природных явлений</h1>
    <div class="hero-ui">
      <p class="hu-kicker mono">Лонгрид · туризм ради природных явлений</p>
      <p class="hu-now mono"><span class="hu-dot"></span><span class="hu-label">${heroImgs[0][2]}</span></p>
      <p class="hu-scroll mono"><span>листайте</span><i></i></p>
    </div>
    <div class="hero-after">
      <p class="ha-big">Есть явления, которые нельзя заказать на дом. Их не включишь по кнопке и не перенесёшь на выходные.</p>
      <p class="ha-small">За ними едут — на край страны, в ночь, в мороз, на вертолёте. Тратят отпуск и накопления ради нескольких минут. Этот лонгрид о том, <em>зачем</em>.</p>
    </div>
  </div>
</section>

<!-- ========== ИССЛЕДОВАНИЕ ========== -->
<section id="why" data-chapter="Исследование">
  <div class="why-intro wrap">
    <p class="kicker mono">Глава 0 · Исследование</p>
    <p class="scrub-text">Мы тратим отпуск, накопления и нервы, чтобы постоять несколько минут у края гейзера или под небом, которое вдруг загорелось. Психологи называют то, за чем мы едем, одним словом — <em>трепет</em>.</p>
  </div>

  <div class="why-grid wrap">
    <div class="why-sticky">
      <div class="small-self" aria-hidden="true">
        <svg viewBox="0 0 400 500">
          <defs><linearGradient id="ssg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2238"/><stop offset=".6" stop-color="#8a5a64"/><stop offset="1" stop-color="#e8a27c"/></linearGradient></defs>
          <rect class="ss-sky" width="400" height="500" fill="url(#ssg)"/>
          <g class="ss-stars"></g>
          <path class="ss-mtn" d="M-40 500 L120 230 L170 290 L250 150 L440 500Z"/>
          <path class="ss-snow" d="M250 150 L282 210 L262 202 L248 222 L232 196 L216 214Z"/>
          <g class="ss-me"><circle cx="200" cy="452" r="7"/><path d="M193 462h14l3 22h-6l-1 14h-6l-1-14h-6z"/></g>
          <text class="ss-label" x="200" y="436" text-anchor="middle">я</text>
        </svg>
        <p class="ss-cap mono">масштаб «я»: <b>100%</b></p>
      </div>
    </div>
    <div class="why-list">
      ${research.map(r => `<article class="rcard" data-spot>
        <p class="rc-n mono">${r.n}</p>
        <h3>${esc(r.title)}</h3>
        <p>${esc(r.text)}</p>
        <p class="rc-src mono">${esc(r.src)}</p>
      </article>`).join('\n      ')}
    </div>
  </div>

  <div class="why-stats wrap">
    <div class="stat"><b data-count="1">0</b><span>минуты среди высоких деревьев хватило, чтобы люди стали охотнее помогать незнакомцу</span></div>
    <div class="stat"><b data-count="15">0</b><span>минут прогулки «за трепетом» раз в неделю — и через 8 недель участники чувствовали больше радости и благодарности</span></div>
    <div class="stat"><b data-count="2003">0</b><span>год, когда трепет впервые подробно описали как отдельную эмоцию</span></div>
  </div>

  <blockquote class="why-quote wrap">
    <p>«Трепет — это чувство, которое возникает рядом с чем-то огромным, что не укладывается в наше понимание мира».</p>
    <cite class="mono">Дачер Келтнер, психолог, Калифорнийский университет в Беркли · книга «Awe», 2023 · пересказ</cite>
  </blockquote>
</section>

<!-- ========== ПЕРЕХОД К ИСТОРИЯМ ========== -->
<section id="post" data-chapter="Пять писем">
  <div class="post-sticky">
    <div class="post-head wrap">
      <p class="kicker mono">Пять историй</p>
      <h2 class="post-h">Пять явлений. Пять поездок. <em>Пять писем</em>, написанных сразу после.</h2>
      <p class="post-sub">Исследования объясняют трепет цифрами. Люди, которые его пережили, объясняют иначе. Откройте любое письмо.</p>
    </div>
    <div class="envs">${envelopes}
    </div>
  </div>
</section>
${chapters.map(chapter).join('\n')}

<!-- ========== ГАЛЕРЕЯ ========== -->
<section id="gallery" data-chapter="Галерея">
  <div class="zp-head wrap">
    <p class="kicker mono">Галерея</p>
    <h2>То, ради чего <em>ехали</em></h2>
  </div>
  <div class="zp">
    <div class="zp-sticky">
      ${zp.map(([id, alt], i) => `<div class="zp-i zp${i}"><div class="zp-box">${img(id, alt, { sizes: i === 0 ? '100vw' : '40vw', lb: false })}</div></div>`).join('\n      ')}
    </div>
  </div>
  <div class="mq">
    ${mqRow(rowA, 'mq-a')}
    ${mqRow(rowB, 'mq-b')}
  </div>
</section>

<!-- ========== КОММЕНТАРИЙ ========== -->
<section id="after" class="wrap" data-chapter="Комментарий">
  <div class="after-grid">
    <div class="after-l">
      <p class="kicker mono">Комментарий автора</p>
      <h2 class="after-h">Что увозят <em>с собой</em></h2>
    </div>
    <div class="after-r">
      <p class="after-lead">В каждом из пяти писем есть одно общее: никто не пишет о красивых кадрах. Все пишут о чувстве — как внутри стало тихо, как исчезли мелкие заботы, как захотелось обнять близких.</p>
      <p>Психологи объясняют и это. В исследовании Лифа Ван Бовена и Томаса Гиловича люди сильнее и дольше радовались деньгам, потраченным на впечатления, чем на вещи. Вещь привыкает к нам и тускнеет. Мгновение со временем становится только ярче: мы пересказываем его, возвращаемся к нему, достраиваем.</p>
      <p>Поэтому поездка к природному явлению — не трата «на посмотреть». Это вложение в воспоминание, которое не обесценится.</p>
    </div>
  </div>
  <div class="cal-wrap">
    <h3 class="cal-h">Когда ловить мгновение</h3>
    ${cal}
    <p class="cal-note mono">Сезоны ориентировочные. Сияние и погода в горах расписанию не подчиняются.</p>
  </div>
</section>

<!-- ========== ВЫВОД ========== -->
<section id="outro" data-chapter="Вывод">
  <div class="outro-sky" aria-hidden="true"></div>
  <div class="wrap outro-in">
    <p class="kicker mono">Вывод</p>
    <h2 class="outro-h">Мгновение длится минуты. <em>Память о нём — годы.</em></h2>
    <div class="outro-cols">
      <p>Люди едут на край страны не ради картинки, которую можно найти в интернете за секунду. Они едут за трепетом — чувством, которое возникает только рядом с чем-то огромным и настоящим.</p>
      <p>Трепет делает нас меньше и одновременно больше. Меньше — потому что рядом с горами, сиянием или полуторакилометровой глубиной тревоги теряют вес. Больше — потому что после него мы спокойнее, щедрее и внимательнее к другим. Так говорят исследования, и так пишут наши герои.</p>
      <p>И ещё одно: эти мгновения нельзя откладывать бесконечно. Гейзеры меняются, ледники отступают, а жизнь, как заметила Вера Николаевна, иногда пролетает в заботах. Поэтому вывод простой: найдите своё явление.</p>
    </div>
    <p class="outro-go"><span>И поезжайте.</span></p>
    <a class="btn-top" href="#top" data-magnetic><span>Вернуться к началу</span><i>↑</i></a>
  </div>
</section>

</main>

<footer class="foot wrap">
  <div class="foot-grid">
    <div>
      <p class="foot-logo">Ради <i>мгновения</i></p>
      <p class="foot-t">Учебный проект по веб-дизайну, 2026. Герои и письма — собирательные образы, придуманные для проекта на основе реальных маршрутов. Факты о явлениях и исследованиях — по источникам ниже.</p>
    </div>
    <div>
      <p class="foot-h mono">Исследования</p>
      <ol class="foot-src">
        ${sources.map(([t, u]) => `<li>${u ? `<a href="${u}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t)}</li>`).join('\n        ')}
      </ol>
    </div>
  </div>
  <details class="foot-credits">
    <summary class="mono">Фотографии: авторы и лицензии (Wikimedia Commons)</summary>
    <ol>
        ${creditList}
    </ol>
  </details>
  <p class="foot-small mono">Шрифты Cormorant Garamond, Manrope, Caveat, JetBrains Mono — SIL Open Font License. Анимации — GSAP и Lenis.</p>
</footer>

<dialog id="lb" aria-label="Просмотр фото">
  <button class="lb-x" aria-label="Закрыть">×</button>
  <button class="lb-p" aria-label="Предыдущее фото">←</button>
  <figure><img alt=""><figcaption class="mono"></figcaption></figure>
  <button class="lb-n" aria-label="Следующее фото">→</button>
</dialog>

<script src="assets/vendor/gsap.min.js"></script>
<script src="assets/vendor/ScrollTrigger.min.js"></script>
<script src="assets/vendor/SplitText.min.js"></script>
<script src="assets/vendor/lenis.min.js"></script>
<script src="assets/js/scenes.js"></script>
<script src="assets/js/main.js"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('index.html', (html.length / 1024).toFixed(0) + ' KB');
