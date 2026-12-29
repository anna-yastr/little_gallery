'use strict';

/* =========================================================
   Проклятая кукла: следит глазами за курсором и касаниями.
   Фразы — в content/doll.json. Рисунок по слоям — _originals/common/Cursed_doll_*.png,
   все слои на одинаковом холсте.
   ========================================================= */

const DOLL_LOOK = [2.9, 1.7];  // насколько далеко ходят зрачки, % от ширины холста (вбок, вверх-вниз)
const DOLL_SMILE_AFTER = 15;   // сколько секунд не подходить к кукле, чтобы она заулыбалась
const DOLL_BACK_AFTER = 15;    // через сколько секунд прогнанная кукла возвращается
const DOLL_NEAR = 220;         // ближе этого расстояния (px) улыбка тут же пропадает

const doll = { el: null, page: null, lines: null, last: '' };

async function renderDoll() {
  const { data } = await load('doll');
  if (!data || !dollLines(data.phrases).length) return;
  doll.lines = data;

  const layer = (name, cls) => h('img', { class: `doll__layer ${cls}`, src: `assets/common/cursed-doll-${name}.webp`, alt: '', draggable: 'false' });
  const layers = [layer('eyes', ''), layer('pupils', 'doll__pupils'), layer('body-01', 'doll__calm'), layer('body-02', 'doll__sly')];
  // нет какого-то слоя — лучше без куклы, чем кукла без лица
  try { await Promise.all(layers.map((im) => im.decode())); } catch { return; }

  const pupils = layers[1];
  const bubble = h('p', { class: 'doll__bubble', role: 'status' });
  const body = h('button', { class: 'doll__body', type: 'button', 'aria-label': 'Проклятая кукла' }, layers);
  const close = h('button', { class: 'doll__close', type: 'button', 'aria-label': 'Прогнать куклу' }, '✕');
  const el = h('aside', { class: 'doll', 'aria-label': 'Проклятая кукла' }, body, close, bubble);

  let hush = 0, smile = 0, leaving = false;
  const say = (text, seconds = 4) => {
    clearTimeout(hush);
    bubble.textContent = text;
    el.classList.add('is-talking');
    hush = setTimeout(() => el.classList.remove('is-talking'), seconds * 1000);
  };
  const waitSmile = () => {
    clearTimeout(smile);
    smile = setTimeout(() => el.classList.add('is-sly'), DOLL_SMILE_AFTER * 1000);
  };
  const caught = () => { el.classList.remove('is-sly'); waitSmile(); };

  let target = null, frame = 0;
  const look = () => {
    frame = 0;
    const box = body.getBoundingClientRect();
    const dx = target.x - (box.left + box.width * .5), dy = target.y - (box.top + box.height * .4);
    const far = Math.hypot(dx, dy);
    const k = Math.min(1, far / 160) / (far || 1);
    pupils.style.translate = `${(dx * k * DOLL_LOOK[0]).toFixed(2)}% ${(dy * k * DOLL_LOOK[1]).toFixed(2)}%`;
    if (far < DOLL_NEAR && !el.classList.contains('is-talking')) caught();
  };
  const watch = (e) => {
    target = { x: e.clientX, y: e.clientY };
    if (!frame) frame = requestAnimationFrame(look);
  };
  window.addEventListener('pointermove', watch, { passive: true });
  window.addEventListener('pointerdown', watch, { passive: true });

  body.addEventListener('click', () => {
    if (leaving) return;
    const here = dollLines(doll.lines.pages && doll.lines.pages[doll.page]);
    say(dollPick([...here, ...here, ...dollLines(doll.lines.phrases)])); // фразы раздела звучат чаще
    el.classList.add('is-sly');
    waitSmile();
    setTimeout(() => { if (!leaving) el.classList.remove('is-sly'); }, 4000);
  });
  close.addEventListener('click', () => {
    if (leaving) return;
    leaving = true;
    clearTimeout(smile);
    el.classList.add('is-sly');
    say(dollPick(dollLines(data.bye)) || 'Ладно. Но я запомнила', 10);
    setTimeout(() => el.classList.add('is-leaving'), 2200);
    // ушла, а потом вернулась как ни в чём не бывало, и уже в другом углу
    setTimeout(() => {
      el.classList.remove('is-leaving');
      el.classList.toggle('is-left');
      leaving = false;
      say(dollPick(dollLines(data.back)) || 'Помешала? Я старалась', 5);
      waitSmile();
    }, 2900 + DOLL_BACK_AFTER * 1000);
  });

  el.classList.toggle('is-left', Math.random() < .5);
  document.querySelector('.site-footer').before(el);
  doll.el = el;
  waitSmile();
}

/** Фразы из doll.json: можно и одну строкой, и несколько списком. */
const dollLines = (x) => [x].flat().filter((t) => typeof t === 'string' && t.trim());

/** Случайная фраза, по возможности не та, что звучала последней. */
function dollPick(lines) {
  const fresh = lines.filter((t) => t !== doll.last);
  const from = fresh.length ? fresh : lines;
  doll.last = from[Math.floor(Math.random() * from.length)] || '';
  return doll.last;
}

/** Открылась другая страница: кукла уже в другом углу, будто так и было. */
function dollMove(page) {
  const first = doll.page === null;
  doll.page = page || 'home';
  if (!doll.el || first || doll.el.classList.contains('is-leaving')) return;
  doll.el.classList.remove('is-talking');
  doll.el.classList.toggle('is-left');
}
