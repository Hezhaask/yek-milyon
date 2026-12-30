import { audio } from './audio.js';
import { Stage } from './stage.js';
import { LEVELS, HAVENS, LETTERS, DEFAULT_CATEGORIES, digits, points, difficulty, el, shuffle, settings, history, markSeen, buildGame, loadPublished, localBank } from './store.js';

const $ = (id) => document.getElementById(id);
const stage = new Stage($('stage'));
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
  const still = !prefs.motion;
  document.body.classList.toggle('still', still);
  stage.setReduced(still || matchMedia('(prefers-reduced-motion: reduce)').matches);
  $('muteBtn').innerHTML = prefs.muted ? ICON_OFF : ICON_ON;
  $('muteBtn').setAttribute('aria-label', prefs.muted ? 'چالاککردنی دەنگ' : 'بێدەنگکردن');
  $('vol').value = Math.round(prefs.volume * 100); $('volOut').textContent = `${digits(Math.round(prefs.volume * 100))}٪`;
  $('soundOn').checked = !prefs.muted; $('motion').checked = prefs.motion;
  document.querySelector(`[name=mode][value=${prefs.mode === 'fx' ? 'fx' : 'full'}]`).checked = true;
}
$('muteBtn').onclick = () => applyPrefs({ muted: !prefs.muted });
$('soundOn').onchange = (e) => applyPrefs({ muted: !e.target.checked });
$('vol').oninput = (e) => applyPrefs({ volume: e.target.value / 100, muted: false });
$('vol').onchange = () => audio.play('ui');
$('motion').onchange = (e) => applyPrefs({ motion: e.target.checked });
document.querySelectorAll('[name=mode]').forEach((r) => { r.onchange = () => applyPrefs({ mode: r.value }); });

const root = document.documentElement;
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

document.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => { audio.play('ui'); if (b.dataset.open === 'scores') renderScores(); $(b.dataset.open).showModal(); }; });
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close('no'); }));

function renderScores() {
  const list = history.best().slice(0, 10);
  $('clearScores').hidden = !list.length;
  $('scoreList').replaceChildren(list.length
    ? el('table', {}, el('thead', {}, el('tr', {}, ...['ناو', 'خاڵ', 'دروست', 'بەروار'].map((t) => el('th', { text: t })))),
      el('tbody', {}, ...list.map((r) => el('tr', {}, el('td', { text: r.name || 'یاریزان' }), el('td', { text: points(r.score) }), el('td', { text: digits(r.correct) }), el('td', { text: digits(new Date(r.at).toLocaleDateString('en-GB')) })))))
    : el('p', { text: 'هێشتا هیچ ئەنجامێک تۆمار نەکراوە. یەکەم یاری دەست پێ بکە.' }));
}
$('clearScores').onclick = async () => { if (await confirmBox('سڕینەوەی ئەنجامەکان', 'هەموو ئەنجامەکانی سەر ئەم ئامێرە دەسڕدرێنەوە و ناگەڕێنەوە.', 'بیسڕەوە', 'نەخێر')) { history.clear(); renderScores(); } };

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
  try { questions = buildGame(bank); } catch (e) { await confirmBox('یارییەکە دەست پێ ناکات', e.message, 'باشە', 'داخستن'); return; }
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
  $('tools').hidden = p === 'explain';
}

async function askQuestion() {
  const r = run, q = r.questions[r.i], lv = r.i + 1;
  r.picked = null; r.removed = [];
  $('panel').replaceChildren(); $('game').classList.remove('dark');
  $('qBox').classList.remove('show'); $('answers').replaceChildren();
  $('qNo').textContent = `${digits(lv)} / ${digits(15)}`; $('qScore').textContent = points(banked(r));
  paintLadder(lv, r.passed); setPhase('busy');
  stage.level(lv); stage.mood('play'); audio.stopBed(0.5); audio.play('question', lv);
  await curtain(lv === 15 ? 'پرسیاری کۆتایی' : `پرسیاری ${digits(lv)}`, points(LEVELS[r.i]), HAVENS.includes(lv) ? 'خاڵی پاراستن' : difficulty(lv), 2200);

  $('qCat').textContent = DEFAULT_CATEGORIES[q.category] || q.category;
  $('qText').textContent = q.question; $('qText').className = q.question.length > 78 ? 'long' : '';
  $('qBox').classList.add('show');
  $('answers').replaceChildren(...q.options.map((o, i) => el('button', { class: 'ans', type: 'button', onclick: () => choose(i) }, el('i', { text: LETTERS[i] }), el('span', { text: o }))));
  setPhase('busy');
  await wait(1100);
  for (const [i, b] of buttons().entries()) { b.classList.add('show'); audio.play('option', i); await wait(420); }
  markSeen(q.id);
  audio.startBed(bedFor(lv));
  setPhase('choose');
  $('qText').focus({ preventScroll: true });
}

function choose(i) {
  if (!run || !['choose', 'confirm'].includes(run.phase) || run.removed.includes(i)) return;
  if (run.phase === 'confirm' && run.picked === i) return;
  run.picked = i; audio.play('select');
  buttons().forEach((b, k) => { b.classList.toggle('picked', k === i); b.setAttribute('aria-pressed', k === i); });
  setPhase('confirm');
  $('panel').replaceChildren(el('h4', { text: `${LETTERS[i]} — ئەمە وەڵامی کۆتاییتە؟` }),
    el('div', { class: 'row' }, el('button', { class: 'btn gold', type: 'button', id: 'final', text: 'بەڵێ، وەڵامی کۆتاییە', onclick: lockIn }),
      el('button', { class: 'btn ghost', type: 'button', text: 'دەیگۆڕم', onclick: unpick })));
}
function unpick() {
  if (run?.phase !== 'confirm') return;
  run.picked = null; buttons().forEach((b) => { b.classList.remove('picked'); b.removeAttribute('aria-pressed'); });
  $('panel').replaceChildren(); setPhase('choose');
}

const lockIn = guard(async () => {
  const r = run; if (r?.phase !== 'confirm') return;
  const lv = r.i + 1, q = r.questions[r.i], btn = buttons()[r.picked];
  setPhase('locked'); $('panel').replaceChildren();
  $('game').classList.add('dark'); btn.classList.add('locked');
  const secs = 1.7 + lv * 0.17;
  audio.stopBed(0.2); stage.mood('tense'); audio.play('lock', secs);
  await wait(secs * 1000 + 250);
  btn.classList.remove('locked'); $('game').classList.remove('dark');
  const ok = r.picked === q.answer;
  r.log.push({ q, picked: r.picked, ok });
  buttons()[q.answer].classList.add('right');
  if (ok) await onCorrect(r, q, lv); else await onWrong(r, q, btn);
});

async function onCorrect(r, q, lv) {
  r.passed = lv;
  stage.mood('win'); audio.play('correct', lv); stage.burst(lv > 10 ? 110 : 55);
  $('qScore').textContent = points(LEVELS[lv - 1]); paintLadder(null, lv);
  await wait(1900);
  if (lv === 15) {
    stage.mood('gold'); audio.play('million'); stage.rain(9);
    await curtain(r.name ? `پیرۆزە، ${r.name}` : 'پیرۆزە', points(1000000), 'گەیشتیتە لووتکەی یارییەکە', 8200, 'million');
    finish('million'); return;
  }
  if (HAVENS.includes(lv)) {
    stage.mood('gold'); audio.play('haven'); stage.burst(140);
    await curtain('خاڵی پاراستن', points(LEVELS[lv - 1]), 'ئەم خاڵە بۆت دەمێنێتەوە', 3100);
  }
  explain(q, 'وەڵامی دروستە', `پرسیاری ${digits(lv + 1)}`, () => { r.i++; guard(askQuestion)(); });
}

async function onWrong(r, q, btn) {
  btn.classList.add('miss'); stage.mood('lose'); audio.play('wrong');
  await wait(2300);
  explain(q, `وەڵامی دروست: ${LETTERS[q.answer]} — ${q.options[q.answer]}`, 'بینینی ئەنجام', () => finish('wrong'));
}

function explain(q, title, next, go) {
  setPhase('explain');
  const b = el('button', { class: 'btn gold', type: 'button', id: 'next', text: next, onclick: () => { b.disabled = true; audio.play('ui'); go(); } });
  $('panel').replaceChildren(el('h4', { text: title }), ...(q.note ? [el('p', { text: q.note })] : []), el('p', { class: 'src', text: `سەرچاوە: ${srcText(q)}` }), el('div', { class: 'row' }, b));
}

$('leave').onclick = guard(async () => {
  const r = run; if (!r || !['choose', 'confirm'].includes(r.phase)) return;
  const got = banked(r);
  if (await confirmBox('دڵنیایت لە پاشگەزبوونەوە؟', got ? `یارییەکە کۆتایی دێت و ${points(got)} خاڵت بۆ دەمێنێتەوە.` : 'هێشتا هیچ خاڵێکت بەدەست نەهێناوە. یارییەکە بە سفر خاڵ کۆتایی دێت.', 'بەڵێ، پاشگەز دەبمەوە', 'درێژە دەدەم') && r === run) {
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
    $('panel').replaceChildren(el('h4', { text: 'پەیوەندی دەکرێت…' }), el('p', { text: 'هاوڕێکەت لەسەر هێڵە.' }));
    audio.play('ring'); await wait(2300);
    const right = Math.random() < knows(0.95, 0.55), wrongs = alive().filter((i) => i !== q.answer);
    const pick = right || !wrongs.length ? q.answer : shuffle(wrongs)[0];
    const sure = Math.round(right ? knows(92, 58) + Math.random() * 7 : knows(60, 38) + Math.random() * 12);
    const line = sure >= 80 ? 'تا ڕادەیەکی زۆر دڵنیام؛ وەڵامەکە' : sure >= 58 ? 'پێم وایە وەڵامەکە' : 'دڵنیا نیم، بەڵام ئەگەر من بم دەڵێم';
    $('panel').replaceChildren(el('h4', { text: 'هاوڕێکەت دەڵێت:' }), el('p', { text: `«${line} ${LETTERS[pick]}ـیە: ${q.options[pick]}.»` }),
      el('p', { class: 'src', text: `ڕێژەی دڵنیایی: ${digits(sure)}٪` }), el('div', { class: 'meter', style: `--v:${sure}%` }, el('span')));
    await wait(500);
  },
  async audience(q) {
    $('panel').replaceChildren(el('h4', { text: 'جەماوەر دەنگ دەدەن…' }));
    for (let i = 0; i < 6; i++) { audio.play('tick'); await wait(280); }
    const on = alive(), share = [0, 0, 0, 0];
    const top = Math.random() < knows(0.98, 0.7) ? q.answer : shuffle(on.filter((i) => i !== q.answer))[0] ?? q.answer;
    const w = on.map((i) => (i === top ? knows(3.4, 1.15) : i === q.answer ? 0.9 : 0.25 + Math.random() * 0.6));
    const sum = w.reduce((a, b) => a + b, 0);
    on.forEach((i, n) => { share[i] = Math.round((w[n] / sum) * 100); });
    share[top] += 100 - share.reduce((a, b) => a + b, 0);
    $('panel').replaceChildren(el('h4', { text: 'ڕای جەماوەر' }), el('div', { class: 'chart', role: 'img', 'aria-label': share.map((s, i) => `${LETTERS[i]} ${s}%`).join('، ') },
      ...share.map((s, i) => el('div', {}, el('span', { text: `${digits(s)}٪` }), el('div', { class: 'track' }, el('span', { style: `--v:${s / 100}` })), el('span', { text: LETTERS[i] })))));
    await wait(900);
  },
  async scholar(q) {
    $('panel').replaceChildren(el('h4', { text: 'ڕێنمایی زانستی' }), el('p', { text: q.hint || 'بیر لەو سەرچاوەیە بکەوە کە پرسیارەکەی لێ وەرگیراوە.' }), el('p', { class: 'src', text: `بابەت: ${DEFAULT_CATEGORIES[q.category] || q.category}` }));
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

  $('rKicker').textContent = how === 'million' ? 'سەرکەوتنی گەورە' : how === 'leave' ? 'بە ئیرادەی خۆت وەستایت' : 'کۆتایی یاری';
  $('rMsg').textContent = how === 'million' ? 'وەڵامی هەر پازدە پرسیارەکەت بە دروستی دایەوە. خوای گەورە زانستی بەسوودت زیاد بکات.'
    : how === 'leave' ? 'خاڵەکانت پارێزران. وەڵام و سەرچاوەی پرسیارەکان لە خوارەوەن.'
      : score ? 'خاڵی پاراستن بۆت مایەوە. وەڵامی دروست و سەرچاوەکەی لە خوارەوەیە.' : 'هێشتا نەگەیشتبوویتە خاڵی پاراستن. سەیری وەڵامی دروست بکە و دووبارە هەوڵ بدەرەوە.';
  $('rStats').replaceChildren(...[['وەڵامدراوە', digits(answered)], ['ئاستی گەیشتوو', `${digits(r.i + 1)} / ${digits(15)}`], ['وەڵامی دروست', digits(correct)], ['وەڵامی هەڵە', digits(answered - correct)]]
    .map(([t, d]) => el('div', {}, el('dt', { text: t }), el('dd', { text: d }))));

  const card = (x) => el('article', { class: x.ok ? '' : x.picked === null ? 'open' : 'bad' }, el('h4', { text: x.q.question }),
    x.picked !== null && !x.ok ? el('p', { text: `وەڵامی تۆ: ${x.q.options[x.picked]}` }) : null,
    el('p', { text: `وەڵامی دروست: ${x.q.options[x.q.answer]}` }), x.q.note ? el('p', { text: x.q.note }) : null, el('p', { class: 'src', text: `سەرچاوە: ${srcText(x.q)}` }));
  const miss = r.log.filter((x) => !x.ok), good = r.log.filter((x) => x.ok);
  $('rReview').replaceChildren(...(miss.length ? [el('h3', { text: miss[0].picked === null ? 'پرسیاری وەڵامنەدراو' : 'هەڵەکان' }), ...miss.map(card)] : []), ...(good.length ? [el('h3', { text: 'وەڵامە دروستەکان' }), ...good.map(card)] : []));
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
  const text = `لە یاریی «یەک ملیۆن – زانیاریی ئایینی» ${points(score)} خاڵم هێنا و ${digits(correct)} پرسیارم بە دروستی وەڵام دایەوە. تۆش تاقی بکەرەوە:`;
  try {
    if (navigator.share) await navigator.share({ text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); $('share').textContent = 'کۆپی کرا'; await pause(1600); $('share').textContent = 'هاوبەشکردن'; }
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
    $('bankInfo').textContent = `${digits(bank.questions.filter((q) => q.enabled).length)} پرسیار${local ? ' (بانکی دەستکاریکراوی ئەم ئامێرە)' : ''}.`;
    $('loadText').textContent = 'بۆ باشترین ئەزموون، دەنگەکە بەرز بکەرەوە.';
    $('enter').hidden = false; $('loader').hidden = true; $('enter').focus();
  } catch (e) {
    console.error(e); set(0);
    $('loadText').textContent = 'پرسیارەکان بار نەبوون. ئینتەرنێتەکەت بپشکنە و پەڕەکە نوێ بکەرەوە.';
  }
}
$('enter').onclick = async () => {
  audio.unlock(); audio.play('intro'); stage.mood('gold');
  show('home'); await pause(2100); stage.burst(90); await pause(4200);
  if (document.body.dataset.screen === 'home') { stage.mood('idle'); audio.startBed(0); }
};
boot();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('sw', e)));
