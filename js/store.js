/** بارکردن، پشکنین و پاشەکەوتکردنی داتا. هەموو شتێک لەسەر ئامێرەکە دەمێنێتەوە. */
import { T, CONFIG } from './lang.js';

export const LEVELS = [1000, 2000, 3000, 5000, 10000, 20000, 30000, 50000, 75000, 100000, 150000, 250000, 500000, 750000, 1000000];
export const HAVENS = [5, 10];
export const LETTERS = ['A', 'B', 'C', 'D'];
const KU_CATEGORIES = {
  aqida: 'عەقیدە و تەوحید', fiqh: 'فیقه و عیبادەت', tafsir: 'تەفسیر و قورئان', hadith: 'زانستی حەدیس',
  prophets: 'ژیانی پێغەمبەران', sira: 'سیرەی پێغەمبەر ﷺ', sahaba: 'هاوەڵانی پێغەمبەر ﷺ', history: 'مێژووی ئیسلام',
  scholars: 'زانایانی ئیسلام', akhlaq: 'ئەخلاق و ئاداب', general: 'زانیاریی گشتیی ئیسلامی',
};
const AR_CATEGORIES = {
  sahih: 'الصحيح والحسن', daif: 'الضعيف وأنواعه', isnad: 'أحوال الإسناد', matn: 'أحوال المتن', turuq: 'المتواتر والآحاد',
  rijal: 'الجرح والتعديل', ruwat: 'معرفة الرواة', tahammul: 'التحمّل والأداء', sahaba: 'الصحابة والتابعون', kutub: 'الأئمة والمصنّفات',
};
export const DEFAULT_CATEGORIES = T(KU_CATEGORIES, AR_CATEGORIES);
const K = Object.fromEntries(['bank', 'settings', 'history', 'seen'].map((k) => [k, CONFIG.store + k]));

export const digits = (v) => String(v).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
/** خاڵەکان بە ژمارەی ئینگلیزی و بێ جیاکەرەوە: 5000 */
export const points = (n) => String(n);
export const difficulty = (lv) => (lv <= 5 ? T('ئاسان', 'سهل') : lv <= 10 ? T('مامناوەند', 'متوسّط') : T('قورس', 'صعب'));

const read = (k, fallback) => { try { const v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const drop = (k) => { try { localStorage.removeItem(k); } catch { /* بەردەست نییە */ } };

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.filter((x) => x !== null && x !== undefined));
  return n;
}

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const str = (v, max = 600) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** پرسیارێک پاک دەکاتەوە؛ هەڵەکان وەک لیست دەگەڕێنێتەوە. پرسیاری بێ سەرچاوە قبوڵ ناکرێت. */
export function cleanQuestion(raw, categories = DEFAULT_CATEGORIES) {
  const errors = [];
  const q = {
    id: str(raw?.id, 60) || `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    level: Number(raw?.level), category: str(raw?.category, 40), question: str(raw?.question),
    options: Array.isArray(raw?.options) ? raw.options.map((o) => str(o, 200)) : [],
    answer: Number(raw?.answer), hint: str(raw?.hint), note: str(raw?.note),
    sources: (Array.isArray(raw?.sources) ? raw.sources : []).map((s) => ({ title: str(s?.title, 200), loc: str(s?.loc, 200) })).filter((s) => s.title),
    enabled: raw?.enabled !== false, pinned: raw?.pinned === true,
  };
  if (!q.question) errors.push(T('دەقی پرسیار بەتاڵە.', 'نصّ السؤال فارغ.'));
  if (q.options.length !== 4 || q.options.some((o) => !o)) errors.push(T('هەر چوار هەڵبژاردەکە پێویستن.', 'الخيارات الأربعة كلها مطلوبة.'));
  else if (new Set(q.options).size !== 4) errors.push(T('دوو هەڵبژاردە هاوشێوەن.', 'يوجد خياران متطابقان.'));
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) errors.push(T('وەڵامی دروست دیاری نەکراوە.', 'لم تُحدَّد الإجابة الصحيحة.'));
  if (!Number.isInteger(q.level) || q.level < 1 || q.level > 15) errors.push(T('ئاست دەبێت لە ١ تا ١٥ بێت.', 'المستوى يجب أن يكون من ١ إلى ١٥.'));
  if (!Object.hasOwn(categories, q.category)) errors.push(T('بابەت دیاری نەکراوە.', 'لم يُحدَّد الباب.'));
  if (!q.sources.length) errors.push(T('سەرچاوە پێویستە: پرسیاری بێ سەرچاوە ناچێتە ناو یارییەکە.', 'المصدر مطلوب: لا يدخل اللعبة سؤال بلا مصدر.'));
  else if (q.sources.some((s) => !s.loc)) errors.push(T('ژمارەی حەدیس، ئایەت یان لاپەڕەی سەرچاوە بنووسە.', 'اكتب رقم الصفحة أو النوع في المصدر.'));
  return { q, errors };
}

export function cleanBank(raw) {
  if (!raw || !Array.isArray(raw.questions)) throw new Error(T('پێکهاتەی فایلەکە دروست نییە.', 'بنية الملف غير صحيحة.'));
  const ids = new Set(), questions = [], rejected = [];
  raw.questions.forEach((r, i) => {
    const { q, errors } = cleanQuestion(r);
    if (ids.has(q.id)) q.id += `-${i}`;
    ids.add(q.id);
    if (errors.length) rejected.push({ index: i + 1, errors }); else questions.push(q);
  });
  return { version: Number(raw.version) || 1, updated: str(raw.updated, 30), questions, rejected };
}

/**
 * بانکی بڵاوکراوە بە کۆدکراوی هەڵدەگیرێت تا بە کردنەوەی فایلەکە نەخوێنرێتەوە.
 * ئەمە شاردنەوەیە، نەک encryption: یارییەکە خۆی دەبێت بتوانێت بیکاتەوە.
 */
const MASK = new TextEncoder().encode('yek-milyon/bank/v1');
const mask = (bytes) => bytes.map((b, i) => b ^ MASK[i % MASK.length] ^ ((i * 31) & 255));
export function encodeBank(obj) {
  const b = mask(new TextEncoder().encode(JSON.stringify(obj)));
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}
export function decodeBank(text) {
  const t = text.trim();
  if (t.startsWith('{')) return JSON.parse(t);
  return JSON.parse(new TextDecoder().decode(mask(Uint8Array.from(atob(t), (c) => c.charCodeAt(0)))));
}

export async function loadPublished() {
  const r = await fetch('data/questions.dat', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return cleanBank(decodeBank(await r.text()));
}
export function localBank() {
  const raw = read(K.bank, null);
  if (!raw) return null;
  try { return cleanBank(raw); } catch { return null; }
}
export const saveLocalBank = (b) => write(K.bank, { version: b.version, updated: b.updated, questions: b.questions });
export const clearLocalBank = () => drop(K.bank);

/** یەک پرسیار بۆ هەر ئاستێک: سەرەتا دیاریکراوەکان، پاشان ئەوانەی ماوەیەکە نەبینراون. */
export function buildGame(bank) {
  const seen = read(K.seen, []), used = new Set(), game = [];
  const active = bank.questions.filter((q) => q.enabled);
  for (let lv = 1; lv <= 15; lv++) {
    const near = [...active].filter((q) => !used.has(q.id)).sort((a, b) => Math.abs(a.level - lv) - Math.abs(b.level - lv));
    if (!near.length) throw new Error(T('بۆ یارییەک لانیکەم ١٥ پرسیاری چالاک پێویستە.', 'تحتاج اللعبة إلى ١٥ سؤالًا مفعّلًا على الأقل.'));
    let pool = near.filter((q) => q.level === near[0].level);
    const pinned = pool.filter((q) => q.pinned);
    if (pinned.length) pool = pinned;
    pool = shuffle(pool);
    const lastCat = game.at(-1)?.category;
    pool.sort((a, b) => (seen.lastIndexOf(a.id) - seen.lastIndexOf(b.id)) || ((a.category === lastCat) - (b.category === lastCat)));
    const q = pool[0]; used.add(q.id);
    const order = shuffle([0, 1, 2, 3]);
    game.push({ ...q, level: lv, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) });
  }
  return game;
}
export const markSeen = (id) => write(K.seen, [...read(K.seen, []).filter((x) => x !== id), id].slice(-300));

export const settings = {
  get: () => ({ volume: 0.8, muted: false, mode: 'full', motion: true, theme: T('emerald', 'suna'), name: '', ...read(K.settings, {}) }),
  set: (patch) => { const s = { ...settings.get(), ...patch }; write(K.settings, s); return s; },
};
export const history = {
  all: () => { const h = read(K.history, []); return Array.isArray(h) ? h : []; },
  add: (r) => write(K.history, [r, ...history.all()].slice(0, 60)),
  clear: () => drop(K.history),
  best: () => [...history.all()].sort((a, b) => b.score - a.score || b.correct - a.correct),
};

/* کۆدی بەڕێوەبەر: تەنها hash ـەکەی لە data/admin.json ـدا هەیە، نەک خودی کۆدەکە */
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
async function derive(code, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.trim()), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
export const adminCode = {
  async check(code) {
    const r = await fetch(`${CONFIG.root}data/admin.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const a = await r.json();
    return (await derive(code, unhex(a.salt), a.iterations)) === a.hash;
  },
  async make(code) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iterations = 600000;
    return { salt: hex(salt), iterations, hash: await derive(code, salt, iterations) };
  },
};
