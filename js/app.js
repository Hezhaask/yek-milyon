import { audio } from './audio.js';
import { Stage } from './stage.js';
import { AR, T, CONFIG, THEMES, TIMES } from './lang.js';
import { LEVELS, HAVENS, LETTERS, DEFAULT_CATEGORIES, digits, points, difficulty, el, shuffle, settings, history, markSeen, buildGame, loadPublished, localBank } from './store.js';

const $ = (id) => document.getElementById(id);
const stage = new Stage($('stage'));
audio.noBed = !CONFIG.music;
const root = document.documentElement;
let prefs = settings.get();
let bank = null;
let run = null; // یاریی ئێستا
let installEvent = null;
let wake = null;

/* ───────── یارمەتیدەرە گشتییەکان ───────── */
class Cancelled extends Error {}
/** چاوەڕوانییەک کە بە گۆڕانی یاری هەڵدەوەشێتەوە، بۆ ئەوەی ڕووداوی یاریی کۆن ناچێتە ناو یاریی نوێ. */
const wait = (ms, r = run) => new Promise((ok, no) => setTimeout(() => (r === run ? ok() : no(new Cancelled())), ms));
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { if (!(e instanceof Cancelled)) { console.error(e); } } };
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const srcText = (q) => q.sources.map((s) => `${s.title}، ${s.loc}`).join(' · ');

function show(name) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== name;
  document.body.dataset.screen = name;
}

function confirmBox(title, text, yes, no) {
  $('askTitle').textContent = title; $('askText').textContent = text; $('askYes').textContent = yes; $('askNo').textContent = no;
  const d = $('ask'); d.returnValue = 'no'; d.showModal();
  return new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue === 'yes'), { once: true }));
}

async function curtain(kicker, title, sub, ms = 2100, cls = '') {
  const c = $('curtain'), [a, b, e] = c.firstElementChild.children;
  a.textContent = kicker; b.textContent = title; e.textContent = sub;
  c.className = `curtain on ${cls}`;
  try { await wait(ms); } finally { c.className = `curtain ${cls}`; }
}

/* ───────── ڕێکخستنەکان ───────── */
const ICON_ON = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zM17 9.5l5 5M22 9.5l-5 5"/></svg>';
function applyPrefs(patch) {
  if (patch) prefs = settings.set(patch);
  audio.configure(prefs);
  const secs = TIMES[prefs.seconds] ? prefs.seconds : CONFIG.seconds;
  document.querySelectorAll('[name=secs]').forEach((r) => { r.checked = Number(r.value) === secs; });
  document.querySelectorAll('.secs-text').forEach((x) => { x.textContent = TIMES[secs]; });
  const [hue, sat] = THEMES[prefs.theme] || THEMES.emerald;
  root.style.setProperty('--h', hue); root.style.setProperty('--s', sat); stage.theme(hue, sat);
  const tb = document.querySelector(`[name=theme][value=${THEMES[prefs.theme] ? prefs.theme : 'emerald'}]`); if (tb) tb.checked = true;
  const still = !prefs.motion;
  document.body.classList.toggle('still', still);
  stage.setReduced(still || matchMedia('(prefers-reduced-motion: reduce)').matches);
  $('muteBtn').innerHTML = prefs.muted ? ICON_OFF : ICON_ON;
  $('muteBtn').setAttribute('aria-label', prefs.muted ? T('چالاککردنی دەنگ', 'تشغيل الصوت') : T('بێدەنگکردن', 'كتم الصوت'));
  $('vol').value = Math.round(prefs.volume * 100); $('volOut').textContent = `${digits(Math.round(prefs.volume * 100))}٪`;
  $('soundOn').checked = !prefs.muted; $('motion').checked = prefs.motion;
  const md = document.querySelector(`[name=mode][value=${prefs.mode === 'fx' ? 'fx' : 'full'}]`); if (md) md.checked = true;
}
$('muteBtn').onclick = () => applyPrefs({ muted: !prefs.muted });
$('soundOn').onchange = (e) => applyPrefs({ muted: !e.target.checked });
$('vol').oninput = (e) => applyPrefs({ volume: e.target.value / 100, muted: false });
$('vol').onchange = () => audio.play('ui');
$('motion').onchange = (e) => applyPrefs({ motion: e.target.checked });
document.querySelectorAll('[name=secs]').forEach((r) => { r.onchange = () => applyPrefs({ seconds: Number(r.value) }); });
document.querySelectorAll('[name=theme]').forEach((r) => { r.onchange = () => applyPrefs({ theme: r.value }); });
document.querySelectorAll('[name=mode]').forEach((r) => { r.onchange = () => applyPrefs({ mode: r.value }); });

const canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen);
const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
$('fullscreen').hidden = !canFull; $('fsHint').hidden = canFull || !!standalone;
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
  } catch { $('fsHint').hidden = false; }
};
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; $('install').hidden = false; });
$('install').onclick = async () => { if (!installEvent) return; installEvent.prompt(); await installEvent.userChoice; installEvent = null; $('install').hidden = true; };

document.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => { audio.play('ui'); if (b.dataset.open === 'scores') renderScores(); $(b.dataset.open).showModal(); if (b.dataset.open === 'guide') $('guideVideo').play().catch(() => {}); }; });
$('guide')?.addEventListener('close', () => $('guideVideo').pause());
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close('no'); }));

function renderScores() {
  const list = history.best().slice(0, 10);
  $('clearScores').hidden = !list.length;
  $('scoreList').replaceChildren(list.length
    ? el('table', {}, el('thead', {}, el('tr', {}, ...T(['ناو', 'خاڵ', 'دروست', 'بەروار'], ['الاسم', 'النقاط', 'الصحيحة', 'التاريخ']).map((t) => el('th', { text: t })))),
      el('tbody', {}, ...list.map((r) => el('tr', {}, el('td', { text: r.name || T('یاریزان', 'لاعب') }), el('td', { text: points(r.score) }), el('td', { text: digits(r.correct) }), el('td', { text: digits(new Date(r.at).toLocaleDateString('en-GB')) })))))
    : el('p', { text: T('هێشتا هیچ ئەنجامێک تۆمار نەکراوە. یەکەم یاری دەست پێ بکە.', 'لا توجد نتائج بعد. ابدأ أول لعبة.') }));
}
$('clearScores').onclick = async () => { if (await confirmBox(T('سڕینەوەی ئەنجامەکان', 'حذف النتائج'), T('هەموو ئەنجامەکانی سەر ئەم ئامێرە دەسڕدرێنەوە و ناگەڕێنەوە.', 'ستُحذف كل النتائج من هذا الجهاز ولا يمكن استرجاعها.'), T('بیسڕەوە', 'احذف'), T('نەخێر', 'لا'))) { history.clear(); renderScores(); } };

/* ───────── پەیژەی ئاستەکان ───────── */
$('ladder').append(...LEVELS.map((v, i) => el('li', { class: HAVENS.includes(i + 1) ? 'haven' : '' }, el('span', { class: 'n', text: digits(i + 1) }), el('span', { text: points(v) }))));
function paintLadder(now, done) {
  [...$('ladder').children].forEach((li, i) => {
    li.classList.toggle('now', i + 1 === now); li.classList.toggle('done', i + 1 <= done);
    if (i + 1 === now) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
}

/* ───────── یاری ───────── */
const banked = (r) => (r.passed ? LEVELS[r.passed - 1] : 0);
const safe = (r) => { const h = HAVENS.filter((x) => x <= r.passed).at(-1); return h ? LEVELS[h - 1] : 0; };
const bedFor = (lv) => (lv <= 5 ? 1 : lv <= 10 ? 2 : 3);
const buttons = () => [...$('answers').children];

const startGame = guard(async () => {
  const name = $('playerName').value.trim(); applyPrefs({ name });
  let questions;
  try { questions = buildGame(bank); } catch (e) { await confirmBox(T('یارییەکە دەست پێ ناکات', 'تعذّر بدء اللعبة'), e.message, T('باشە', 'حسنًا'), T('داخستن', 'إغلاق')); return; }
  audio.unlock(); audio.stopBed(0.4);
  run = { questions, i: 0, passed: 0, phase: 'busy', lifelines: { fifty: false, phone: false, audience: false, scholar: false }, picked: null, removed: [], log: [], name };
  document.querySelectorAll('.life').forEach((b) => b.classList.remove('used'));
  try { wake = await navigator.wakeLock?.request('screen'); } catch { /* پشتگیری نەکراوە */ }
  show('game');
  await askQuestion();
});

function setPhase(p) {
  run.phase = p;
  const open = p === 'choose' || p === 'confirm';
  buttons().forEach((b, i) => { b.disabled = !open || run.removed.includes(i); });
  document.querySelectorAll('.life').forEach((b) => { b.disabled = !open || run.lifelines[b.dataset.life]; });
  $('leave').disabled = !open;
  $('desk').classList.toggle('explaining', p === 'explain');
}

/* ───────── شوێنی پانێڵ: هەرگیز پرسیار و وەڵامەکان ناجووڵێنێت ───────── */
function placePanel() {
  const p = $('panel'), last = buttons().at(-1);
  p.className = 'panel'; p.style.maxHeight = '';
  if (!p.childElementCount || !last || p.querySelector('.sure')) return;
  const end = last.getBoundingClientRect().bottom + 8, desk = $('desk').getBoundingClientRect();
  const explaining = run?.phase === 'explain';
  if (explaining || desk.top - 8 - p.offsetHeight < end) {
    p.classList.add('cover');
    p.style.maxHeight = `${Math.max(desk.bottom - end, 130)}px`;
  }
}
/** ئەگەر پرسیارێک درێژ بوو، نووسینەکە کەمێک بچووک دەکرێتەوە تا هەموو شتێک بەبێ scroll جێی ببێتەوە */
function fitText() {
  const p = document.querySelector('.podium');
  for (let f = 1; f >= 0.62; f -= 0.04) { p.style.setProperty('--fit', f); if (p.scrollHeight <= p.clientHeight + 1) break; }
}
new MutationObserver(placePanel).observe($('panel'), { childList: true });
addEventListener('resize', () => { fitText(); placePanel(); });
const closeX = () => el('button', { class: 'x', type: 'button', 'aria-label': T('داخستن', 'إغلاق'), text: '×', onclick: () => $('panel').replaceChildren() });

/* ───────── کاتژمێری پرسیار ───────── */
const clock = { total: 0, hot: 10, left: 0, last: 0, tick: 0, id: 0 };
function paintClock() {
  const s = Math.ceil(clock.left);
  $('timer').style.setProperty('--p', Math.max(0, clock.left / clock.total));
  $('timerText').textContent = digits(s);
  $('timer').classList.toggle('hot', s <= clock.hot);
}
function resetClock() {
  clearInterval(clock.id); $('timer').hidden = !CONFIG.seconds;
  if (!CONFIG.seconds) return;
  // گۆڕینی کات لە ناو یاریدا لە پرسیاری دواترەوە کار دەکات
  clock.total = TIMES[prefs.seconds] ? prefs.seconds : CONFIG.seconds;
  clock.hot = clock.total <= 10 ? 3 : 10;
  clock.left = clock.total; clock.tick = clock.hot + 1; paintClock();
}
function startClock(r) {
  if (!CONFIG.seconds) return;
  clock.last = performance.now();
  clock.id = setInterval(() => {
    if (r !== run) { clearInterval(clock.id); return; }
    const now = performance.now(), dt = (now - clock.last) / 1000; clock.last = now;
    if (!['choose', 'confirm'].includes(r.phase)) return; // لە کاتی یارمەتیدا دەوەستێت
    clock.left -= dt; paintClock();
    const s = Math.ceil(clock.left);
    if (s <= clock.hot && s > 0 && s < clock.tick) { clock.tick = s; audio.play('tick'); }
    if (clock.left <= 0) { clearInterval(clock.id); timeUp(r); }
  }, 100);
}
/** کات تەواو بوو: ئەگەر وەڵامێک هەڵبژێردرابێت، ئەوە دەبێتە وەڵامی کۆتایی */
const timeUp = guard(async (r) => {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close('no'));
  if (r.phase === 'confirm') { lockIn(); return; }
  const q = r.questions[r.i];
  setPhase('locked'); $('panel').replaceChildren(); audio.stopBed(0.2);
  r.log.push({ q, picked: null, ok: false });
  buttons()[q.answer].classList.add('right'); stage.mood('lose'); audio.play('wrong');
  await wait(1900);
  explain(q, T('کاتت تەواو بوو', `انتهى الوقت. الصحيح: ${LETTERS[q.answer]} — ${q.options[q.answer]}`), T('بینینی ئەنجام', 'عرض النتيجة'), () => finish('wrong'));
});

async function askQuestion() {
  const r = run, q = r.questions[r.i], lv = r.i + 1;
  r.picked = null; r.removed = [];
  $('panel').replaceChildren(); $('game').classList.remove('dark');
  $('qBox').classList.remove('show'); $('answers').replaceChildren();
  $('qNo').textContent = `${digits(lv)} / ${digits(15)}`; $('qScore').textContent = points(banked(r));
  paintLadder(lv, r.passed); setPhase('busy'); resetClock();
  stage.level(lv); stage.mood('play'); audio.stopBed(0.5); audio.play('question', lv);
  await curtain(lv === 15 ? T('پرسیاری کۆتایی', 'السؤال الأخير') : T(`پرسیاری ${digits(lv)}`, `السؤال ${digits(lv)}`), points(LEVELS[r.i]), HAVENS.includes(lv) ? T('خاڵی پاراستن', 'نقطة أمان') : difficulty(lv), 950);

  $('qCat').textContent = DEFAULT_CATEGORIES[q.category] || q.category;
  $('qText').textContent = q.question; $('qText').className = q.question.length > 78 ? 'long' : '';
  $('qBox').classList.add('show');
  $('answers').replaceChildren(...q.options.map((o, i) => el('button', { class: 'ans', type: 'button', onclick: () => choose(i) }, el('i', { text: LETTERS[i] }), el('span', { text: o }))));
  setPhase('busy'); fitText();
  await wait(550);
  for (const [i, b] of buttons().entries()) { b.classList.add('show'); audio.play('option', i); await wait(260); }
  markSeen(q.id);
  audio.startBed(bedFor(lv));
  setPhase('choose'); startClock(r);
  $('qText').focus({ preventScroll: true });
}

function choose(i) {
  if (!run || !['choose', 'confirm'].includes(run.phase) || run.removed.includes(i)) return;
  if (run.phase === 'confirm' && run.picked === i) return;
  const byKey = document.activeElement === buttons()[i] && lastInput === 'key';
  run.picked = i; audio.play('select');
  buttons().forEach((b, k) => { b.classList.toggle('picked', k === i); b.setAttribute('aria-pressed', k === i); });
  setPhase('confirm');
  $('panel').replaceChildren(
    el('div', { class: 'row sure', role: 'group', 'aria-label': T(`دڵنیایت لە وەڵامی ${LETTERS[i]}؟`, `هل أنت متأكد من الإجابة ${LETTERS[i]}؟`) }, el('button', { class: 'btn gold', type: 'button', id: 'final', text: T('دڵنیام', 'متأكد'), onclick: lockIn }),
      el('button', { class: 'btn ghost', type: 'button', text: T('دەیگۆڕم', 'أغيّر'), onclick: unpick })));
  if (byKey) $('final').focus();
}
function unpick() {
  if (run?.phase !== 'confirm') return;
  run.picked = null; buttons().forEach((b) => { b.classList.remove('picked'); b.removeAttribute('aria-pressed'); });
  $('panel').replaceChildren(); setPhase('choose');
}

const lockIn = guard(async () => {
  const r = run; if (r?.phase !== 'confirm') return;
  const lv = r.i + 1, q = r.questions[r.i], btn = buttons()[r.picked];
  setPhase('locked'); clearInterval(clock.id); $('panel').replaceChildren();
  $('game').classList.add('dark'); btn.classList.add('locked');
  const secs = 1.7 + lv * 0.17;
  audio.stopBed(0.2); stage.mood('tense'); audio.play('lock', secs);
  await wait(secs * 1000 + 250);
  btn.classList.remove('locked'); $('game').classList.remove('dark');
  const ok = r.picked === q.answer;
  r.log.push({ q, picked: r.picked, ok });
  buttons()[q.answer].classList.add('right');
  if (ok) await onCorrect(r, lv); else await onWrong(r, q, btn);
});

async function onCorrect(r, lv) {
  r.passed = lv;
  stage.mood('win'); audio.play('correct', lv); stage.burst(lv > 10 ? 110 : 55);
  $('qScore').textContent = points(LEVELS[lv - 1]); paintLadder(null, lv);
  await wait(1700);
  if (lv === 15) {
    stage.mood('gold'); audio.play('million'); stage.rain(9);
    await curtain(r.name ? T(`پیرۆزە، ${r.name}`, `مبارك، ${r.name}`) : T('پیرۆزە', 'مبارك'), points(1000000), T('گەیشتیتە لووتکەی یارییەکە', 'بلغتَ قمّة اللعبة'), 8200, 'million');
    finish('million'); return;
  }
  if (HAVENS.includes(lv)) {
    stage.mood('gold'); audio.play('haven'); stage.burst(140);
    await curtain(T('خاڵی پاراستن', 'نقطة أمان'), points(LEVELS[lv - 1]), T('ئەم خاڵە بۆت دەمێنێتەوە', 'هذه النقاط مضمونة لك'), 1900);
  }
  r.i++; await askQuestion();
}

async function onWrong(r, q, btn) {
  btn.classList.add('miss'); stage.mood('lose'); audio.play('wrong');
  await wait(2300);
  explain(q, T(`وەڵامی دروست: ${LETTERS[q.answer]} — ${q.options[q.answer]}`, `الإجابة الصحيحة: ${LETTERS[q.answer]} — ${q.options[q.answer]}`), T('بینینی ئەنجام', 'عرض النتيجة'), () => finish('wrong'));
}

function explain(q, title, next, go) {
  setPhase('explain');
  const b = el('button', { class: 'btn gold', type: 'button', id: 'next', text: next, onclick: () => { b.disabled = true; audio.play('ui'); go(); } });
  $('panel').replaceChildren(el('h4', { text: title }), ...(q.note ? [el('p', { text: q.note })] : []), el('p', { class: 'src', text: T(`سەرچاوە: ${srcText(q)}`, `المصدر: ${srcText(q)}`) }), el('div', { class: 'row' }, b));
}

$('leave').onclick = guard(async () => {
  const r = run; if (!r || !['choose', 'confirm'].includes(r.phase)) return;
  const got = banked(r);
  if (await confirmBox(T('دڵنیایت لە پاشگەزبوونەوە؟', 'هل تريد الانسحاب؟'), got ? T(`یارییەکە کۆتایی دێت و ${points(got)} خاڵت بۆ دەمێنێتەوە.`, `ستنتهي اللعبة وتحتفظ بـ ${points(got)} نقطة.`) : T('هێشتا هیچ خاڵێکت بەدەست نەهێناوە. یارییەکە بە سفر خاڵ کۆتایی دێت.', 'لم تكسب أي نقاط بعد. ستنتهي اللعبة بصفر.'), T('بەڵێ، پاشگەز دەبمەوە', 'نعم، أنسحب'), T('درێژە دەدەم', 'أواصل')) && r === run && ['choose', 'confirm'].includes(r.phase)) {
    clearInterval(clock.id);
    r.log.push({ q: r.questions[r.i], picked: null, ok: false });
    setPhase('busy'); audio.stopBed(0.4); buttons()[r.questions[r.i].answer].classList.add('right');
    await wait(1700); finish('leave');
  }
});

/* ───────── یارمەتییەکان ───────── */
const alive = () => [0, 1, 2, 3].filter((i) => !run.removed.includes(i));
/** بەرزیی ئەگەری زانینی وەڵام: لە ئاستە بەرزەکاندا کەم دەبێتەوە */
const knows = (from, to) => from + ((to - from) * run.i) / 14;

document.querySelectorAll('.life').forEach((b) => { b.onclick = () => useLife(b); });
const useLife = guard(async (b) => {
  const r = run, k = b.dataset.life;
  if (!r || !['choose', 'confirm'].includes(r.phase) || r.lifelines[k]) return;
  unpick(); r.lifelines[k] = true; b.classList.add('used'); setPhase('busy');
  const q = r.questions[r.i];
  audio.play('lifeline'); await wait(650);
  await lifelines[k](q);
  setPhase('choose');
});
const lifelines = {
  async fifty(q) {
    const out = shuffle(alive().filter((i) => i !== q.answer)).slice(0, 2);
    run.removed.push(...out); audio.play('eliminate');
    out.forEach((i) => buttons()[i].classList.add('gone'));
    await wait(700);
  },
  async phone(q) {
    $('panel').replaceChildren(el('h4', { text: T('پەیوەندی دەکرێت…', 'جارٍ الاتصال…') }), el('p', { text: T('هاوڕێکەت لەسەر هێڵە.', 'صديقك على الخط.') }));
    audio.play('ring'); await wait(2300);
    const right = Math.random() < knows(0.95, 0.55), wrongs = alive().filter((i) => i !== q.answer);
    const pick = right || !wrongs.length ? q.answer : shuffle(wrongs)[0];
    const sure = Math.round(right ? knows(92, 58) + Math.random() * 7 : knows(60, 38) + Math.random() * 12);
    const line = sure >= 80 ? T('تا ڕادەیەکی زۆر دڵنیام؛ وەڵامەکە', 'أنا شبه متأكد؛ الإجابة') : sure >= 58 ? T('پێم وایە وەڵامەکە', 'أظنّ أن الإجابة') : T('دڵنیا نیم، بەڵام ئەگەر من بم دەڵێم', 'لست متأكدًا، لكن لو كنت مكانك لاخترت');
    $('panel').replaceChildren(closeX(), el('h4', { text: T('هاوڕێکەت دەڵێت:', 'يقول صديقك:') }), el('p', { text: T(`«${line} ${LETTERS[pick]}ـیە: ${q.options[pick]}.»`, `«${line} ${LETTERS[pick]}: ${q.options[pick]}.»`) }),
      el('p', { class: 'src', text: T(`ڕێژەی دڵنیایی: ${digits(sure)}٪`, `نسبة التأكّد: ${digits(sure)}٪`) }), el('div', { class: 'meter', style: `--v:${sure}%` }, el('span')));
    await wait(500);
  },
  async audience(q) {
    $('panel').replaceChildren(el('h4', { text: T('جەماوەر دەنگ دەدەن…', 'الجمهور يصوّت…') }));
    for (let i = 0; i < 6; i++) { audio.play('tick'); await wait(280); }
    const on = alive(), share = [0, 0, 0, 0];
    const top = Math.random() < knows(0.98, 0.7) ? q.answer : shuffle(on.filter((i) => i !== q.answer))[0] ?? q.answer;
    const w = on.map((i) => (i === top ? knows(3.4, 1.15) : i === q.answer ? 0.9 : 0.25 + Math.random() * 0.6));
    const sum = w.reduce((a, b) => a + b, 0);
    on.forEach((i, n) => { share[i] = Math.round((w[n] / sum) * 100); });
    share[top] += 100 - share.reduce((a, b) => a + b, 0);
    $('panel').replaceChildren(closeX(), el('h4', { text: T('ڕای جەماوەر', 'رأي الجمهور') }), el('div', { class: 'chart', role: 'img', 'aria-label': share.map((s, i) => `${LETTERS[i]} ${s}%`).join('، ') },
      ...share.map((s, i) => el('div', {}, el('span', { text: `${digits(s)}٪` }), el('div', { class: 'track' }, el('span', { style: `--v:${s / 100}` })), el('span', { text: LETTERS[i] })))));
    await wait(900);
  },
  async scholar(q) {
    $('panel').replaceChildren(closeX(), el('h4', { text: T('ڕێنمایی زانستی', 'إرشاد علمي') }), el('p', { text: q.hint || T('بیر لەو سەرچاوەیە بکەوە کە پرسیارەکەی لێ وەرگیراوە.', 'تذكّر المصدر الذي أُخذ منه السؤال.') }), el('p', { class: 'src', text: T(`بابەت: ${DEFAULT_CATEGORIES[q.category] || q.category}`, `الباب: ${DEFAULT_CATEGORIES[q.category] || q.category}`) }));
    await wait(500);
  },
};

/* ───────── ئەنجام ───────── */
function finish(how) {
  const r = run; if (!r) return;
  const score = how === 'wrong' ? safe(r) : banked(r);
  const correct = r.log.filter((x) => x.ok).length, answered = r.log.filter((x) => x.picked !== null).length;
  history.add({ name: r.name, score, correct, reached: r.i + 1, how, at: Date.now() });
  run = null; audio.stopBed(0.4); wake?.release?.().catch(() => {}); wake = null;
  if (how !== 'million') audio.play('gameover');
  stage.mood(how === 'wrong' && !score ? 'idle' : 'gold');

  $('rKicker').textContent = how === 'million' ? T('سەرکەوتنی گەورە', 'فوز عظيم') : how === 'leave' ? T('بە ئیرادەی خۆت وەستایت', 'انسحبتَ بإرادتك') : T('کۆتایی یاری', 'انتهت اللعبة');
  $('rMsg').textContent = how === 'million' ? T('وەڵامی هەر پازدە پرسیارەکەت بە دروستی دایەوە. خوای گەورە زانستی بەسوودت زیاد بکات.', 'أجبتَ عن الأسئلة الخمسة عشر كلها. زادك الله علمًا نافعًا.')
    : how === 'leave' ? T('خاڵەکانت پارێزران. وەڵام و سەرچاوەی پرسیارەکان لە خوارەوەن.', 'احتفظتَ بنقاطك. الإجابات والمصادر في الأسفل.')
      : score ? T('خاڵی پاراستن بۆت مایەوە. وەڵامی دروست و سەرچاوەکەی لە خوارەوەیە.', 'بقيت لك نقطة الأمان. الإجابة الصحيحة ومصدرها في الأسفل.') : T('هێشتا نەگەیشتبوویتە خاڵی پاراستن. سەیری وەڵامی دروست بکە و دووبارە هەوڵ بدەرەوە.', 'لم تبلغ نقطة الأمان بعد. راجع الإجابة الصحيحة وحاول مرة أخرى.');
  $('rStats').replaceChildren(...[[T('وەڵامدراوە', 'أُجيب عنها'), digits(answered)], [T('ئاستی گەیشتوو', 'المستوى'), `${digits(r.i + 1)} / ${digits(15)}`], [T('وەڵامی دروست', 'إجابات صحيحة'), digits(correct)], [T('وەڵامی هەڵە', 'إجابات خاطئة'), digits(answered - correct)]]
    .map(([t, d]) => el('div', {}, el('dt', { text: t }), el('dd', { text: d }))));

  const card = (x) => el('article', { class: x.ok ? '' : x.picked === null ? 'open' : 'bad' }, el('h4', { text: x.q.question }),
    x.picked !== null && !x.ok ? el('p', { text: T(`وەڵامی تۆ: ${x.q.options[x.picked]}`, `إجابتك: ${x.q.options[x.picked]}`) }) : null,
    el('p', { text: T(`وەڵامی دروست: ${x.q.options[x.q.answer]}`, `الإجابة الصحيحة: ${x.q.options[x.q.answer]}`) }), x.q.note ? el('p', { text: x.q.note }) : null, el('p', { class: 'src', text: T(`سەرچاوە: ${srcText(x.q)}`, `المصدر: ${srcText(x.q)}`) }));
  const miss = r.log.filter((x) => !x.ok), good = r.log.filter((x) => x.ok);
  $('rReview').replaceChildren(...(miss.length ? [el('h3', { text: miss[0].picked === null ? T('پرسیاری وەڵامنەدراو', 'سؤال لم يُجب عنه') : T('هەڵەکان', 'الأخطاء') }), ...miss.map(card)] : []), ...(good.length ? [el('details', {}, el('summary', { text: T(`وەڵامە دروستەکان (${digits(good.length)})`, `الإجابات الصحيحة (${digits(good.length)})`) }), ...good.map(card))] : []));
  $('share').onclick = () => shareResult(score, correct);
  show('result'); $('result').scrollTop = 0; countUp($('rScore'), score);
}

function countUp(node, to) {
  const t0 = performance.now(), D = 1500; node.textContent = points(0);
  if (!to || !prefs.motion) { node.textContent = points(to); return; }
  const step = (t) => { const k = Math.min(1, (t - t0) / D); node.textContent = points(Math.max(0, Math.round(to * (1 - (1 - k) ** 3)))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

async function shareResult(score, correct) {
  const url = location.href.split(/[?#]/)[0];
  const text = T(`لە یاریی «یەک ملیۆن – زانیاریی ئایینی» ${points(score)} خاڵم هێنا و ${digits(correct)} پرسیارم بە دروستی وەڵام دایەوە. تۆش تاقی بکەرەوە:`, `كسبتُ ${points(score)} نقطة في لعبة «المليون – مصطلح الحديث» وأجبتُ عن ${digits(correct)} سؤالًا. جرّبها أنت أيضًا:`);
  try {
    if (navigator.share) await navigator.share({ text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); $('share').textContent = T('کۆپی کرا', 'تم النسخ'); await pause(1600); $('share').textContent = T('هاوبەشکردن', 'مشاركة'); }
  } catch { /* بەکارهێنەر هەڵیوەشاندەوە */ }
}

function goHome() {
  run = null; audio.stopBed(0.3); audio.startBed(0); stage.mood('idle'); show('home');
}
$('start').onclick = startGame; $('again').onclick = startGame; $('toHome').onclick = goHome;
$('playerName').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); startGame(); } };

addEventListener('keydown', (e) => {
  if (!run || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
  const i = '1234'.includes(e.key) ? '1234'.indexOf(e.key) : ['KeyA', 'KeyB', 'KeyC', 'KeyD'].indexOf(e.code);
  if (i >= 0 && e.key.length === 1) choose(i);
  else if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) (document.getElementById('final') || document.getElementById('next'))?.click();
  else if (e.key === 'Escape') unpick();
});
/* ڕیمۆتی تیڤی و کیبۆرد: تیرەکان دوگمەی نزیکترین هەڵدەبژێرن */
let lastInput = '';
addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);
addEventListener('keydown', (e) => {
  lastInput = 'key';
  const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  const at = document.activeElement;
  if (!dir || at?.matches('input')) return;
  const scope = document.querySelector('dialog[open]') || document.querySelector('.screen:not([hidden])');
  const all = [...scope.querySelectorAll('button:not(:disabled), a[href], input, summary')].filter((x) => x !== at && x.offsetParent);
  if (!all.length) return;
  e.preventDefault();
  if (!at?.matches('button, a, summary') || !scope.contains(at)) { (all.find((x) => x.matches('.ans, #start, #enter, #next, #again')) || all[0]).focus(); return; }
  const mid = (x) => { const b = x.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
  const [x0, y0] = mid(at);
  const best = all.map((x) => { const [x1, y1] = mid(x), dx = x1 - x0, dy = y1 - y0; const along = dx * dir[0] + dy * dir[1], side = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]); return { x, along, cost: along + side * 2 }; })
    .filter((c) => c.along > 4).sort((a, b) => a.cost - b.cost)[0];
  best?.x.focus();
});
addEventListener('beforeunload', (e) => { if (run && run.passed) e.preventDefault(); });

/* ───────── دەستپێک ───────── */
async function boot() {
  applyPrefs(); $('playerName').value = prefs.name;
  const bar = $('loader').firstElementChild, set = (v) => { bar.style.transform = `scaleX(${v})`; $('loader').setAttribute('aria-valuenow', Math.round(v * 100)); };
  set(0.15);
  try {
    const fonts = Promise.race([Promise.all(['700 20px Kufi', '700 20px Naskh'].map((f) => document.fonts.load(f, 'ملیۆن'))), pause(4000)]).catch(() => {});
    const local = localBank();
    const data = local ? Promise.resolve(local) : loadPublished();
    data.then(() => set(0.6), () => {}); await Promise.all([data, fonts, pause(1300)]);
    bank = await data; set(1);
    $('bankInfo').textContent = T(`${digits(bank.questions.filter((q) => q.enabled).length)} پرسیار${local ? ' (بانکی دەستکاریکراوی ئەم ئامێرە)' : ''}.`, `${digits(bank.questions.filter((q) => q.enabled).length)} سؤالًا${local ? ' (نسخة معدّلة على هذا الجهاز)' : ''}.`);
    $('loadText').textContent = T('بۆ باشترین ئەزموون، دەنگەکە بەرز بکەرەوە.', 'ارفع الصوت لأفضل تجربة.');
    $('enter').hidden = false; $('loader').hidden = true; $('enter').focus();
  } catch (e) {
    console.error(e); set(0);
    $('loadText').textContent = T('پرسیارەکان بار نەبوون. ئینتەرنێتەکەت بپشکنە و پەڕەکە نوێ بکەرەوە.', 'لم تُحمَّل الأسئلة. تحقّق من الاتصال وأعد تحميل الصفحة.');
  }
}
$('enter').onclick = async () => {
  audio.unlock(); audio.play('intro'); stage.mood('gold');
  show('home'); await pause(2100); stage.burst(90); await pause(4200);
  if (document.body.dataset.screen === 'home') { stage.mood('idle'); audio.startBed(0); }
};
boot();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) addEventListener('load', () => navigator.serviceWorker.register(`${CONFIG.root}sw.js`).catch((e) => console.warn('sw', e)));
