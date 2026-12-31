/** زمان و ڕێکخستنی هەر وەشانێک. وەشانی عەرەبی لە فۆڵدەری ar ـدایە و هەمان کۆد بەکاردێنێت. */
export const AR = document.documentElement.lang === 'ar';
/** دەقی کوردی، دەقی عەرەبی */
export const T = (ku, ar) => (AR ? ar : ku);
export const CONFIG = {
  store: T('ym.', 'ym-ar.'),
  root: T('', '../'),
  /** چرکەکانی وەڵامدانەوە بۆ هەر پرسیارێک؛ 0 واتە بێ کاتژمێر */
  seconds: T(0, 60),
  /** وەشانی عەرەبی بێ مۆسیقایە: تەنها دەنگی ڕووداوەکان */
  music: !AR,
};
/** گۆڕینی ڕەنگ (پلە) و تێری بۆ هەر ثیمێک */
export const THEMES = { emerald: [0, 1], suna: [-129, 0.62], navy: [55, 1.1], violet: [112, 0.9], wine: [190, 0.95], noir: [-115, 0.12] };
