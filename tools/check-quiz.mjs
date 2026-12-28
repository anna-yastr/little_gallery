/* Проверка опросника: перебирает все варианты ответов и показывает, как часто выпадает каждая ведьма.
   Запуск: node tools/check-quiz.mjs */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quiz = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/quiz.json'), 'utf8'));
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/quiz.js'), 'utf8'), ctx);

const problems = [];
const ids = new Set(quiz.witches.map((w) => w.id));
const traits = Object.keys(quiz.witches[0].profile);
for (const w of quiz.witches) {
  const names = Object.keys(w.profile);
  if (names.length !== traits.length || names.some((t) => !traits.includes(t))) problems.push(`${w.title}: черты в profile не такие, как у остальных`);
  for (const [t, n] of Object.entries(w.profile)) if (!(n >= 0 && n <= 5)) problems.push(`${w.title}: «${t}» должна быть числом от 0 до 5`);
}
if (ids.size !== quiz.witches.length) problems.push('у двух ведьм одинаковый id');
for (const w of quiz.witches) if (!fs.existsSync(path.join(ROOT, w.image))) problems.push(`${w.title}: нет картинки ${w.image}`);
for (const q of quiz.questions) for (const a of q.answers) {
  for (const [t, n] of Object.entries(a.points)) {
    if (!traits.includes(t)) problems.push(`«${a.text}»: черты «${t}» нет у ведьм`);
    if (typeof n !== 'number') problems.push(`«${a.text}»: у «${t}» должно быть число`);
  }
}

if (quiz.brew) for (const t of traits) if (!quiz.brew.traits[t]) problems.push(`brew: нет слова для черты «${t}»`);

const sizes = quiz.questions.map((q) => q.answers.length);
const total = sizes.reduce((x, y) => x * y, 1);
const count = new Map(quiz.witches.map((w) => [w.id, 0]));
for (let n = 0; n < total; n++) {
  let rest = n;
  const picks = sizes.map((s) => { const p = rest % s; rest = Math.floor(rest / s); return p; });
  const id = ctx.quizResult(quiz, picks).id;
  count.set(id, count.get(id) + 1);
}
for (const w of [...quiz.witches].sort((a, b) => count.get(b.id) - count.get(a.id))) {
  const c = count.get(w.id);
  if (!c) problems.push(`${w.title}: никогда не выпадает`);
  console.log(`${(c / total * 100).toFixed(1).padStart(5)}%  ${w.title}`);
}
console.log(problems.length ? `\nНужно поправить:\n${problems.map((p) => `  ! ${p}`).join('\n')}` : `\nВсё хорошо ✦ вариантов ответов: ${total}, ведьм: ${ids.size}`);
process.exitCode = problems.length ? 1 : 0;
