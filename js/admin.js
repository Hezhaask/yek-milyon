import { DEFAULT_CATEGORIES, LETTERS, LEVELS, digits, points, difficulty, el, cleanBank, cleanQuestion, loadPublished, localBank, saveLocalBank, clearLocalBank, encodeBank, decodeBank, adminCode } from './store.js';

const $ = (id) => document.getElementById(id);
let bank = null, isLocal = false, level = 0, editing = null;

/* چوونەژوورەوە: کۆدەکە لەگەڵ hash ـی ناو data/admin.json بەراورد دەکرێت */
$('gateForm').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('gateForm').querySelector('button'); b.disabled = true; $('gateErr').textContent = '';
  try {
    if (await adminCode.check($('pinInput').value)) { $('gate').remove(); $('app').hidden = false; open(); return; }
    await new Promise((ok) => setTimeout(ok, 1200));
    $('gateErr').textContent = 'کۆدەکە هەڵەیە.'; $('pinInput').select();
  } catch (err) { console.error(err); $('gateErr').textContent = 'پشکنینی کۆدەکە نەکرا. ئینتەرنێتەکەت بپشکنە و دووبارە هەوڵ بدەرەوە.'; }
  b.disabled = false;
};

async function open() {
  try {
    const local = localBank();
    isLocal = !!local; bank = local || await loadPublished(); render();
  } catch (e) { console.error(e); $('state').textContent = 'پرسیارەکان بار نەبوون. ئینتەرنێتەکەت بپشکنە و پەڕەکە نوێ بکەرەوە.'; }
}

let toastTimer;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600); }
function ask(title, text, yes) {
  $('askTitle').textContent = title; $('askText').textContent = text; $('askYes').textContent = yes;
  const d = $('ask'); d.returnValue = 'no'; d.showModal();
  return new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue === 'yes'), { once: true }));
}
function commit(msg) {
  bank.updated = new Date().toISOString().slice(0, 10);
  if (!saveLocalBank(bank)) { toast('پاشەکەوت نەکرا: بیرگەی وێبگەڕەکە پڕە یان داخراوە.'); return; }
  isLocal = true; render(); toast(msg);
}

function render() {
  const all = bank.questions;
  $('state').textContent = isLocal ? 'گۆڕانکاریی ناوخۆیی هەیە و هێشتا بۆ هەمووان بڵاو نەکراوەتەوە.' : 'وەشانی بڵاوکراوە.';
  $('reset').hidden = !isLocal;
  $('levels').replaceChildren(...LEVELS.map((v, i) => {
    const n = all.filter((q) => q.enabled && q.level === i + 1).length;
    return el('button', { type: 'button', class: `${level === i + 1 ? 'on' : ''} ${n < 2 ? 'low' : ''}`, 'aria-pressed': String(level === i + 1), onclick: () => { level = level === i + 1 ? 0 : i + 1; render(); } },
      el('span', { text: `ئاستی ${digits(i + 1)}` }), el('b', { text: `${digits(n)} پرسیار` }), el('small', { text: points(v) }));
  }));
  const s = $('search').value.trim().toLowerCase(), c = $('fCat').value;
  const rows = all.filter((q) => (!level || q.level === level) && (!c || q.category === c)
    && (!s || [q.question, ...q.options, ...q.sources.flatMap((x) => [x.title, x.loc])].join(' ').toLowerCase().includes(s)))
    .sort((a, b) => a.level - b.level);
  $('count').textContent = `${digits(rows.length)} لە ${digits(all.length)} پرسیار`;
  $('list').replaceChildren(...(rows.length ? rows.map(card) : [el('p', { class: 'muted', text: 'هیچ پرسیارێک لەگەڵ ئەم پاڵاوتنەدا ناگونجێت.' })]));
}
const card = (q) => el('article', { class: `item ${q.enabled ? '' : 'off'}` },
  el('div', { class: 'tags' }, el('span', { text: `ئاستی ${digits(q.level)} – ${difficulty(q.level)}` }), el('span', { text: DEFAULT_CATEGORIES[q.category] }), q.pinned ? el('span', { class: 'pin', text: 'دیاریکراو بۆ ئاستەکە' }) : null, q.enabled ? null : el('span', { text: 'ناچالاک' })),
  el('h2', { text: q.question }), el('p', { class: 'ans-ok', text: `${LETTERS[q.answer]} — ${q.options[q.answer]}` }),
  el('p', { class: 'muted', text: q.sources.map((x) => `${x.title}، ${x.loc}`).join(' · ') }),
  el('div', { class: 'btns' }, el('button', { type: 'button', text: 'دەستکاری', onclick: () => edit(q) }),
    el('button', { type: 'button', text: q.pinned ? 'لابردنی دیاریکردن' : 'دیاریکردن بۆ ئاستەکە', onclick: () => { q.pinned = !q.pinned; commit('پاشەکەوت کرا'); } }),
    el('button', { type: 'button', text: q.enabled ? 'ناچالاککردن' : 'چالاککردن', onclick: () => { q.enabled = !q.enabled; commit('پاشەکەوت کرا'); } }),
    el('button', { type: 'button', class: 'del', text: 'سڕینەوە', onclick: async () => { if (await ask('سڕینەوەی پرسیار', q.question, 'بیسڕەوە')) { bank.questions = bank.questions.filter((x) => x !== q); commit('پرسیارەکە سڕایەوە'); } } })));

/* فۆرمی دەستکاری */
const f = $('qForm').elements;
$('opts').append(...LETTERS.map((L, i) => el('label', {}, el('input', { type: 'radio', name: 'answer', value: i, 'aria-label': `${L} وەڵامی دروستە` }), el('b', { text: L }), el('input', { class: 'in', name: `o${i}`, maxlength: 200, 'aria-label': `هەڵبژاردەی ${L}` }))));
const catOpts = () => Object.entries(DEFAULT_CATEGORIES).map(([k, v]) => el('option', { value: k, text: v }));
f.category.append(...catOpts()); $('fCat').append(el('option', { value: '', text: 'هەموو بابەتەکان' }), ...catOpts());
f.level.append(...LEVELS.map((v, i) => el('option', { value: i + 1, text: `${digits(i + 1)} – ${difficulty(i + 1)} (${points(v)})` })));

function edit(q) {
  editing = q; $('edTitle').textContent = q ? 'دەستکاریی پرسیار' : 'پرسیاری نوێ'; $('edErr').replaceChildren();
  $('qForm').reset();
  f.question.value = q?.question ?? ''; f.category.value = q?.category ?? 'aqida'; f.level.value = q?.level ?? (level || 1);
  LETTERS.forEach((_, i) => { f[`o${i}`].value = q?.options[i] ?? ''; });
  f.answer.value = String(q?.answer ?? 0);
  [0, 1].forEach((i) => { f[`t${i}`].value = q?.sources[i]?.title ?? ''; f[`l${i}`].value = q?.sources[i]?.loc ?? ''; });
  f.hint.value = q?.hint ?? ''; f.note.value = q?.note ?? ''; f.enabled.checked = q?.enabled ?? true; f.pinned.checked = q?.pinned ?? false;
  $('editor').showModal();
}
$('qForm').onsubmit = (e) => {
  e.preventDefault();
  const { q, errors } = cleanQuestion({
    id: editing?.id, level: f.level.value, category: f.category.value, question: f.question.value, options: LETTERS.map((_, i) => f[`o${i}`].value),
    answer: f.answer.value === '' ? NaN : f.answer.value, hint: f.hint.value, note: f.note.value,
    sources: [0, 1].map((i) => ({ title: f[`t${i}`].value, loc: f[`l${i}`].value })).concat(editing?.sources.slice(2) ?? []), enabled: f.enabled.checked, pinned: f.pinned.checked,
  });
  if (errors.length) { $('edErr').replaceChildren(...errors.map((t) => el('li', { text: t }))); return; }
  if (editing) bank.questions[bank.questions.indexOf(editing)] = q; else bank.questions.push(q);
  $('editor').close(); commit('پرسیارەکە پاشەکەوت کرا');
};
$('cancel').onclick = () => $('editor').close();
$('add').onclick = () => edit(null);
$('search').oninput = render; $('fCat').onchange = render;

function download(name, text) {
  const l = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' })), download: name });
  document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 5000);
}
$('export').onclick = () => download('questions.dat', encodeBank({ version: bank.version, updated: bank.updated, questions: bank.questions }));

$('code').onclick = () => { $('codeForm').reset(); $('codeErr').textContent = ''; $('codeBox').showModal(); };
$('codeCancel').onclick = () => $('codeBox').close();
$('codeForm').onsubmit = async (e) => {
  e.preventDefault();
  const [x, y] = [$('code1').value.trim(), $('code2').value.trim()];
  if (x.length < 10) { $('codeErr').textContent = 'کۆدەکە دەبێت لانیکەم ١٠ پیت بێت.'; return; }
  if (x !== y) { $('codeErr').textContent = 'هەردوو کۆدەکە یەک ناگرنەوە.'; return; }
  download('admin.json', JSON.stringify(await adminCode.make(x), null, 1)); $('codeBox').close();
  toast('admin.json داگیرا. لە فۆڵدەری data لە GitHub دایبنێ.');
};
$('import').onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const b = cleanBank(decodeBank(await file.text()));
    if (!b.questions.length) throw new Error('empty');
    const bad = b.rejected.length ? ` ${digits(b.rejected.length)} پرسیاری ناتەواو یان بێ سەرچاوە وەرناگیرێن (ژمارە: ${digits(b.rejected.slice(0, 8).map((r) => r.index).join('، '))}).` : '';
    if (await ask('هێنانی فایل', `${digits(b.questions.length)} پرسیار جێگەی بانکی ئێستا دەگرنەوە.${bad}`, 'بەڵێ، بیهێنە')) { bank = { version: b.version, updated: b.updated, questions: b.questions }; commit('فایلەکە هێنرا'); }
  } catch { toast('فایلەکە بانکی پرسیاری دروست نییە.'); }
};
$('reset').onclick = async () => { if (await ask('گەڕانەوە بۆ وەشانی بڵاوکراوە', 'گۆڕانکارییەکانی سەر ئەم ئامێرە دەسڕدرێنەوە. ئەگەر پێویستت پێیانە، سەرەتا فایلەکە دابگرە.', 'بەڵێ، بگەڕێوە')) { clearLocalBank(); await open(); } };
