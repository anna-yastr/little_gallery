'use strict';

/* =========================================================
   Опросник «Какая ты ведьма?»
   Все вопросы, ответы и ведьмы — в content/quiz.json.
   Проверить, что каждая ведьма может выпасть: node tools/check-quiz.mjs
   ========================================================= */

/** Форма профиля: какие черты сильнее остальных. Общая сумма баллов не важна. */
function quizShape(points, traits) {
  const v = traits.map((t) => points[t] || 0);
  const mean = v.reduce((x, y) => x + y, 0) / v.length;
  const len = Math.hypot(...v.map((x) => x - mean)) || 1;
  return v.map((x) => (x - mean) / len);
}

/** Сколько баллов каждой черты набрали ответы. */
function quizSum(quiz, picks) {
  const sum = {};
  quiz.questions.forEach((q, i) => {
    for (const [t, n] of Object.entries(q.answers[picks[i]].points)) sum[t] = (sum[t] || 0) + n;
  });
  return sum;
}

/** «Твоё зелье»: две главные черты в ответах. При равенстве первой идёт та, что сильнее у ведьмы. */
function quizBrew(quiz, picks, witch) {
  if (!quiz.brew) return '';
  const sum = quizSum(quiz, picks);
  const [a, b] = Object.keys(witch.profile)
    .sort((x, y) => (sum[y] || 0) - (sum[x] || 0) || witch.profile[y] - witch.profile[x]);
  const name = (t) => quiz.brew.traits[t] || t.toLowerCase();
  return quiz.brew.text.replace('{1}', name(a)).replace('{2}', name(b));
}

/**
 * Какая ведьма ближе к ответам. picks — номера выбранных ответов по порядку вопросов.
 * Баллы ответов складываются, и выпадает ведьма, у которой профиль больше всего похож по форме.
 */
function quizResult(quiz, picks) {
  const traits = Object.keys(quiz.witches[0].profile);
  const sum = quizSum(quiz, picks);
  const mine = quizShape(sum, traits);
  let best = null, bestScore = -Infinity;
  for (const w of quiz.witches) {
    const score = quizShape(w.profile, traits).reduce((s, x, i) => s + x * mine[i], 0);
    if (score > bestScore + 1e-9) { best = w; bestScore = score; }
  }
  return best;
}

// id ведьмы, которая выпала в этот раз. Хранится, пока открыта вкладка, чтобы обновление страницы не стирало результат
let quizMine = null;
let quizMineBrew = ''; // и «зелье» из её ответов
try { quizMine = sessionStorage.getItem('quizMine'); quizMineBrew = sessionStorage.getItem('quizBrew') || ''; } catch { /* хранилище недоступно */ }

const QUIZ_BACK = { href: '#games', label: 'Игры' };
const thumbPath = (src) => String(src).replace(/([^/]+)$/, 'thumbs/$1');

async function viewQuiz(sub) {
  const [res, gallery] = await Promise.all([load('quiz'), load('gallery')]);
  if (res.error) return [pageHead('Какая ты ведьма?', '', QUIZ_BACK), loadError(res)];
  const quiz = res.data;
  if (sub === 'all') return quizAll(quiz);
  if (sub) {
    const witch = quiz.witches.find((w) => w.id === sub);
    if (witch) return quizWitch(quiz, witch, gallery.data);
  }
  return quizRun(quiz);
}

/* ---------- прохождение ---------- */

function quizRun(quiz) {
  const total = quiz.questions.length;
  const picks = [];
  const box = h('div', { class: 'quiz' });

  function start() {
    box.replaceChildren(h('div', { class: 'detail' },
      h('div', { class: 'detail__media' }, pic(quiz.cover, '', quiz.title, '', true)),
      h('div', { class: 'detail__body' },
        h('p', { class: 'detail__text' }, quiz.intro),
        h('button', { class: 'btn', type: 'button', onclick: () => ask(0) }, quiz.startLabel || 'Начать ✦'),
        h('a', { href: '#quiz/all' }, 'Посмотреть всех ведьм')
      )
    ));
  }

  function ask(n) {
    const q = quiz.questions[n];
    const heading = h('h2', { class: 'quiz__question', tabindex: '-1' }, q.text);
    box.replaceChildren(
      h('p', { class: 'quiz__progress', role: 'img', 'aria-label': `Вопрос ${n + 1} из ${total}` },
        quiz.questions.map((_, i) => h('span', { class: i <= n ? 'is-on' : '' }, '✦'))),
      heading,
      h('div', { class: 'quiz__answers' }, q.answers.map((a, i) => h('button', {
        class: `quiz__answer${picks[n] === i ? ' is-picked' : ''}`, type: 'button',
        onclick: () => {
          picks[n] = i;
          if (n + 1 < total) ask(n + 1);
          else {
            const witch = quizResult(quiz, picks);
            quizMine = witch.id;
            quizMineBrew = quizBrew(quiz, picks, witch);
            try { sessionStorage.setItem('quizMine', quizMine); sessionStorage.setItem('quizBrew', quizMineBrew); } catch { /* хранилище недоступно */ }
            location.hash = `#quiz/${quizMine}`;
          }
        },
      }, a.text))),
      h('button', { class: 'quiz__back', type: 'button', onclick: () => (n ? ask(n - 1) : start()) }, '← Назад')
    );
    heading.focus({ preventScroll: true });
    if (box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: 'center' });
  }

  start();
  return [pageHead(quiz.title, '', QUIZ_BACK), box];
}

/* ---------- результат ---------- */

/** Подпись к арту из галереи без первой строки с темой («Swarm.»): тема уже есть под названием. */
function quizQuote(witch, gallery) {
  const bare = (s) => s.toLowerCase().replace(/ witch\b/, '').replace(/[.\s]+$/, '').trim();
  for (const c of list(gallery).map(normCategory)) {
    const im = c.images.find((x) => x.src === witch.image);
    if (!im) continue;
    const lines = im.caption.split('\n');
    if (bare(lines[0]) === bare(witch.theme)) lines.shift();
    return lines.join('\n').trim();
  }
  return '';
}

function quizWitch(quiz, witch, gallery) {
  const mine = quizMine === witch.id;
  const brew = mine && quiz.brew ? quizMineBrew : '';
  const quote = quizQuote(witch, gallery);
  const image = { src: witch.image, alt: `${witch.title} (${witch.theme})`, caption: quote };
  const share = h('button', { class: 'btn', type: 'button' }, 'Поделиться ✦');
  share.addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}#quiz/${witch.id}`;
    const text = `Мне выпала «${witch.title}» ✦ А какая ведьма ты?`;
    if (navigator.share) {
      try { await navigator.share({ title: quiz.title, text, url }); return; } catch (e) {
        if (e.name === 'AbortError') return; // человек передумал
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      share.textContent = 'Скопировано ✦';
      setTimeout(() => { share.textContent = 'Поделиться ✦'; }, 2000);
    } catch { window.prompt('Скопируй ссылку:', url); }
  });

  const keep = h('button', { class: 'btn', type: 'button' }, 'Картинка на память ✦');
  keep.addEventListener('click', async () => {
    keep.disabled = true;
    try { await quizShowCard(quiz, witch, brew); keep.textContent = 'Картинка на память ✦'; } catch (e) {
      console.error(e);
      keep.textContent = 'Не вышло, попробуй ещё раз';
    }
    keep.disabled = false;
  });

  const head = pageHead(witch.title, witch.theme, { href: '#quiz', label: quiz.title });
  if (mine) head.querySelector('h1').before(h('p', { class: 'quiz__you' }, 'Твоя ведьма'));
  return [head, h('article', { class: 'detail' },
    h('div', { class: 'detail__media' },
      h('button', { class: 'quiz__art', type: 'button', 'aria-label': 'Открыть картинку крупно', onclick: () => openLightbox([image], 0) },
        pic(witch.image, image.alt, witch.title, '', true))),
    h('div', { class: 'detail__body' },
      h('p', { class: 'detail__text' }, witch.text),
      brew && h('p', { class: 'quiz__sign quiz__brew' }, h('b', null, `${quiz.brew.label}: `), brew),
      witch.sign && h('p', { class: 'quiz__sign' }, h('b', null, 'Особая примета: '), witch.sign),
      quote && h('blockquote', { class: 'quiz__quote' }, quote),
      h('div', { class: 'hero__btns' },
        mine && keep,
        mine && share,
        h('a', { class: 'btn', href: '#quiz' }, mine ? 'Пройти ещё раз' : 'А какая ведьма ты? ✦')),
      h('a', { href: '#quiz/all' }, 'Все ведьмы')
    )
  )];
}

/* ---------- карточка-картинка с результатом ---------- */

const CARD_W = 1080, CARD_H = 1350, CARD_PAD = 64;

function quizImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error(`не загрузилась ${src}`));
    im.src = src;
  });
}

/** Разбивает текст на строки не шире width текущим шрифтом. */
function quizLines(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  return line ? [...lines, line] : lines;
}

/** Рисует карточку и возвращает JPEG (Blob). Арт занимает всё место, которое осталось от текста. */
async function quizCard(quiz, witch, brew) {
  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(name).trim();
  const display = color('--font-display'), body = color('--font-body');
  const all = `${quiz.title}${witch.title}${witch.theme}${witch.text}${witch.sign}Особая примета:${brew ? quiz.brew.label + brew : ''}`;
  const optional = (src) => quizImage(src).catch(() => null);
  const [art, texture, star] = await Promise.all([
    quizImage(witch.image), optional('assets/common/background.webp'), optional('assets/common/star.webp'),
    ...[`700 56px ${display}`, `400 32px ${body}`, `700 32px ${body}`].map((f) => document.fonts.load(f, all).catch(() => null)),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W; canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, CARD_H);
  sky.addColorStop(0, color('--sky-top')); sky.addColorStop(1, color('--sky-bottom'));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, CARD_W, CARD_H);
  if (texture) {
    const k = Math.max(CARD_W / texture.width, CARD_H / texture.height);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(texture, (CARD_W - texture.width * k) / 2, (CARD_H - texture.height * k) / 2, texture.width * k, texture.height * k);
    ctx.globalCompositeOperation = 'source-over';
  }
  if (star) for (const [x, y, size] of [[90, 210, 130], [985, 130, 90], [1000, 640, 140], [70, 760, 80]]) {
    ctx.drawImage(star, x - size / 2, y - size / 2, size, size);
  }

  const width = CARD_W - CARD_PAD * 2;
  let titleSize = 60;
  do { titleSize -= 2; ctx.font = `700 ${titleSize}px ${display}`; } while (titleSize > 36 && ctx.measureText(witch.title).width > width);
  const rows = [
    { text: witch.title, font: ctx.font, color: color('--ink'), height: titleSize * 1.25 },
    { text: witch.theme, font: `400 30px ${body}`, color: color('--muted'), height: 54 },
  ];
  const paragraph = (text, font, fill) => {
    ctx.font = font;
    // сужаем, пока число строк не растёт: строки выходят ровными, без одинокого слова в конце
    const count = quizLines(ctx, text, width).length;
    let fit = width;
    while (fit > 300 && quizLines(ctx, text, fit - 10).length === count) fit -= 10;
    for (const line of quizLines(ctx, text, fit)) rows.push({ text: line, font, color: fill, height: 45 });
  };
  paragraph(witch.text, `400 32px ${body}`, color('--ink'));
  if (brew || witch.sign) rows.push({ text: '', height: 14 });
  if (brew) paragraph(`${quiz.brew.label}: ${brew}`, `700 32px ${body}`, color('--accent'));
  if (witch.sign) {
    paragraph(`Особая примета: ${witch.sign}`, `700 32px ${body}`, color('--star'));
  }

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const write = (text, y, font, fill) => { ctx.font = font; ctx.fillStyle = fill; ctx.fillText(text, CARD_W / 2, y); };
  write(`✦ ${quiz.title} ✦`, 62, `700 30px ${body}`, color('--accent'));
  write(`${location.host}${location.pathname.replace(/\/(index\.html)?$/, '')}`, CARD_H - 46, `400 26px ${body}`, color('--muted'));

  const top = 106, bottom = CARD_H - 88 - rows.reduce((s, r) => s + r.height, 0);
  const k = Math.min(width / art.width, (bottom - 26 - top) / art.height);
  const w = art.width * k, height = art.height * k, x = (CARD_W - w) / 2;
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, top, w, height, 28); else ctx.rect(x, top, w, height);
  ctx.clip(); ctx.drawImage(art, x, top, w, height);
  ctx.restore();

  let y = top + height + 26;
  for (const r of rows) { if (r.text) write(r.text, y + r.height / 2, r.font, r.color); y += r.height; }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('картинка не собралась'))), 'image/jpeg', 0.92));
}

/** Окно с готовой карточкой: скачать, отправить или зажать пальцем и сохранить. */
async function quizShowCard(quiz, witch, brew) {
  const blob = await quizCard(quiz, witch, brew);
  const name = `witch-${witch.id}.jpg`;
  const file = new File([blob], name, { type: blob.type });
  // data-адрес, а не blob: так картинку можно сохранить долгим нажатием и во встроенных браузерах
  const src = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result); r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  const canSend = Boolean(navigator.canShare && navigator.canShare({ files: [file] }));
  const send = async () => {
    try { await navigator.share({ files: [file] }); } catch { /* человек передумал */ }
  };
  const close = () => dialog.close();
  const dialog = h('dialog', { class: 'quiz-card', 'aria-label': 'Картинка с результатом' },
    h('img', { class: 'quiz-card__img', src, width: CARD_W, height: CARD_H, alt: `${witch.title}. ${witch.text}` }),
    matchMedia('(pointer: coarse)').matches && h('p', { class: 'quiz-card__hint' }, 'Можно просто зажать картинку и сохранить'),
    h('div', { class: 'quiz-card__btns' },
      h('a', { class: 'btn', href: src, download: name }, 'Скачать'),
      canSend && h('button', { class: 'btn', type: 'button', onclick: send }, 'Отправить'),
      h('button', { class: 'quiz__back quiz-card__close', type: 'button', onclick: close }, 'Закрыть')));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => { window.removeEventListener('hashchange', close); dialog.remove(); });
  window.addEventListener('hashchange', close);
  document.body.append(dialog);
  dialog.showModal();
}

/* ---------- все ведьмы ---------- */

function quizAll(quiz) {
  return [
    pageHead('Все ведьмы', '', { href: '#quiz', label: quiz.title }),
    h('div', { class: 'cards quiz__all' }, quiz.witches.map((w) => card({
      title: w.title, description: w.theme, image: thumbPath(w.image), url: `#quiz/${w.id}`,
    }))),
  ];
}
