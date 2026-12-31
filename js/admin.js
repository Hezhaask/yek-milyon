import { DEFAULT_CATEGORIES, LETTERS, LEVELS, digits, points, difficulty, el, cleanBank, cleanQuestion, loadPublished, localBank, saveLocalBank, clearLocalBank, encodeBank, decodeBank, adminCode } from './store.js';

import { T } from './lang.js';

const $ = (id) => document.getElementById(id);
let bank = null, isLocal = false, level = 0, editing = null;

/* چوونەژوورەوە: کۆدەکە لەگەڵ hash ـی ناو data/admin.json بەراورد دەکرێت */
$('gateForm').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('gateForm').querySelector('button'); b.disabled = true; $('gateErr').textContent = '';
  try {
    if (await adminCode.check($('pinInput').value)) { $('gate').remove(); $('app').hidden = false; open(); return; }
    await new Promise((ok) => setTimeout(ok, 1200));
    $('gateErr').textContent = T('کۆدەکە هەڵەیە.', 'الرمز غير صحيح.'); $('pinInput').select();
  } catch (err) { console.error(err); $('gateErr').textContent = T('پشکنینی کۆدەکە نەکرا. ئینتەرنێتەکەت بپشکنە و دووبارە هەوڵ بدەرەوە.', 'تعذّر التحقق من الرمز. تحقّق من الاتصال وحاول مجددًا.'); }
  b.disabled = false;
};

async function open() {
  try {
    const local = localBank();
    isLocal = !!local; bank = local || await loadPublished(); render();
  } catch (e) { console.error(e); $('state').textContent = T('پرسیارەکان بار نەبوون. ئینتەرنێتەکەت بپشکنە و پەڕەکە نوێ بکەرەوە.', 'لم تُحمَّل الأسئلة. تحقّق من الاتصال وأعد تحميل الصفحة.'); }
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
  if (!saveLocalBank(bank)) { toast(T('پاشەکەوت نەکرا: بیرگەی وێبگەڕەکە پڕە یان داخراوە.', 'لم يُحفظ: ذاكرة المتصفح ممتلئة أو معطّلة.')); return; }
  isLocal = true; render(); toast(msg);
}

function render() {
  const all = bank.questions;
  $('state').textContent = isLocal ? T('گۆڕانکاریی ناوخۆیی هەیە و هێشتا بۆ هەمووان بڵاو نەکراوەتەوە.', 'توجد تعديلات محلية لم تُنشر للجميع بعد.') : T('وەشانی بڵاوکراوە.', 'النسخة المنشورة.');
  $('reset').hidden = !isLocal;
  $('levels').replaceChildren(...LEVELS.map((v, i) => {
    const n = all.filter((q) => q.enabled && q.level === i + 1).length;
    return el('button', { type: 'button', class: `${level === i + 1 ? 'on' : ''} ${n < 2 ? 'low' : ''}`, 'aria-pressed': String(level === i + 1), onclick: () => { level = level === i + 1 ? 0 : i + 1; render(); } },
      el('span', { text: T(`ئاستی ${digits(i + 1)}`, `المستوى ${digits(i + 1)}`) }), el('b', { text: T(`${digits(n)} پرسیار`, `${digits(n)} أسئلة`) }), el('small', { text: points(v) }));
  }));
  const s = $('search').value.trim().toLowerCase(), c = $('fCat').value;
  const rows = all.filter((q) => (!level || q.level === level) && (!c || q.category === c)
    && (!s || [q.question, ...q.options, ...q.sources.flatMap((x) => [x.title, x.loc])].join(' ').toLowerCase().includes(s)))
    .sort((a, b) => a.level - b.level);
  $('count').textContent = T(`${digits(rows.length)} لە ${digits(all.length)} پرسیار`, `${digits(rows.length)} من ${digits(all.length)} سؤالًا`);
  $('list').replaceChildren(...(rows.length ? rows.map(card) : [el('p', { class: 'muted', text: T('هیچ پرسیارێک لەگەڵ ئەم پاڵاوتنەدا ناگونجێت.', 'لا يوجد سؤال مطابق.') })]));
}
const card = (q) => el('article', { class: `item ${q.enabled ? '' : 'off'}` },
  el('div', { class: 'tags' }, el('span', { text: T(`ئاستی ${digits(q.level)} – ${difficulty(q.level)}`, `المستوى ${digits(q.level)} – ${difficulty(q.level)}`) }), el('span', { text: DEFAULT_CATEGORIES[q.category] }), q.pinned ? el('span', { class: 'pin', text: T('دیاریکراو بۆ ئاستەکە', 'مثبّت لهذا المستوى') }) : null, q.enabled ? null : el('span', { text: T('ناچالاک', 'معطّل') })),
  el('h2', { text: q.question }), el('p', { class: 'ans-ok', text: `${LETTERS[q.answer]} — ${q.options[q.answer]}` }),
  el('p', { class: 'muted', text: q.sources.map((x) => `${x.title}، ${x.loc}`).join(' · ') }),
  el('div', { class: 'btns' }, el('button', { type: 'button', text: T('دەستکاری', 'تعديل'), onclick: () => edit(q) }),
    el('button', { type: 'button', text: q.pinned ? T('لابردنی دیاریکردن', 'إلغاء التثبيت') : T('دیاریکردن بۆ ئاستەکە', 'تثبيت للمستوى'), onclick: () => { q.pinned = !q.pinned; commit(T('پاشەکەوت کرا', 'تم الحفظ')); } }),
    el('button', { type: 'button', text: q.enabled ? T('ناچالاککردن', 'تعطيل') : T('چالاککردن', 'تفعيل'), onclick: () => { q.enabled = !q.enabled; commit(T('پاشەکەوت کرا', 'تم الحفظ')); } }),
    el('button', { type: 'button', class: 'del', text: T('سڕینەوە', 'حذف'), onclick: async () => { if (await ask(T('سڕینەوەی پرسیار', 'حذف السؤال'), q.question, T('بیسڕەوە', 'احذف'))) { bank.questions = bank.questions.filter((x) => x !== q); commit(T('پرسیارەکە سڕایەوە', 'حُذف السؤال')); } } })));

/* فۆرمی دەستکاری */
const f = $('qForm').elements;
$('opts').append(...LETTERS.map((L, i) => el('label', {}, el('input', { type: 'radio', name: 'answer', value: i, 'aria-label': T(`${L} وەڵامی دروستە`, `${L} هي الإجابة الصحيحة`) }), el('b', { text: L }), el('input', { class: 'in', name: `o${i}`, maxlength: 200, 'aria-label': T(`هەڵبژاردەی ${L}`, `الخيار ${L}`) }))));
const catOpts = () => Object.entries(DEFAULT_CATEGORIES).map(([k, v]) => el('option', { value: k, text: v }));
f.category.append(...catOpts()); $('fCat').append(el('option', { value: '', text: T('هەموو بابەتەکان', 'كل الأبواب') }), ...catOpts());
f.level.append(...LEVELS.map((v, i) => el('option', { value: i + 1, text: `${digits(i + 1)} – ${difficulty(i + 1)} (${points(v)})` })));

function edit(q) {
  editing = q; $('edTitle').textContent = q ? T('دەستکاریی پرسیار', 'تعديل السؤال') : T('پرسیاری نوێ', 'سؤال جديد'); $('edErr').replaceChildren();
  $('qForm').reset();
  f.question.value = q?.question ?? ''; f.category.value = q?.category ?? Object.keys(DEFAULT_CATEGORIES)[0]; f.level.value = q?.level ?? (level || 1);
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
  $('editor').close(); commit(T('پرسیارەکە پاشەکەوت کرا', 'حُفظ السؤال'));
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
  if (x.length < 10) { $('codeErr').textContent = T('کۆدەکە دەبێت لانیکەم ١٠ پیت بێت.', 'يجب ألا يقل الرمز عن ١٠ أحرف.'); return; }
  if (x !== y) { $('codeErr').textContent = T('هەردوو کۆدەکە یەک ناگرنەوە.', 'الرمزان غير متطابقين.'); return; }
  download('admin.json', JSON.stringify(await adminCode.make(x), null, 1)); $('codeBox').close();
  toast(T('admin.json داگیرا. لە فۆڵدەری data لە GitHub دایبنێ.', 'نُزّل admin.json. ضعه في مجلد data الرئيسي في GitHub.'));
};
$('import').onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const b = cleanBank(decodeBank(await file.text()));
    if (!b.questions.length) throw new Error('empty');
    const bad = b.rejected.length ? T(` ${digits(b.rejected.length)} پرسیاری ناتەواو یان بێ سەرچاوە وەرناگیرێن (ژمارە: ${digits(b.rejected.slice(0, 8).map((r) => r.index).join('، '))}).`, ` لن يُقبل ${digits(b.rejected.length)} سؤال ناقص أو بلا مصدر (الأرقام: ${digits(b.rejected.slice(0, 8).map((r) => r.index).join('، '))}).`) : '';
    if (await ask(T('هێنانی فایل', 'استيراد ملف'), T(`${digits(b.questions.length)} پرسیار جێگەی بانکی ئێستا دەگرنەوە.${bad}`, `سيحلّ ${digits(b.questions.length)} سؤالًا محلّ البنك الحالي.${bad}`), T('بەڵێ، بیهێنە', 'نعم، استورد'))) { bank = { version: b.version, updated: b.updated, questions: b.questions }; commit(T('فایلەکە هێنرا', 'تم الاستيراد')); }
  } catch { toast(T('فایلەکە بانکی پرسیاری دروست نییە.', 'الملف ليس بنك أسئلة صالحًا.')); }
};
$('reset').onclick = async () => { if (await ask(T('گەڕانەوە بۆ وەشانی بڵاوکراوە', 'العودة إلى النسخة المنشورة'), T('گۆڕانکارییەکانی سەر ئەم ئامێرە دەسڕدرێنەوە. ئەگەر پێویستت پێیانە، سەرەتا فایلەکە دابگرە.', 'ستُحذف التعديلات من هذا الجهاز. نزّل الملف أولًا إن كنت تحتاجها.'), T('بەڵێ، بگەڕێوە', 'نعم، أعدها'))) { clearLocalBank(); await open(); } };
