const crypto = require('crypto');
const db = require('./db');
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ج.م';
const digitsAr = (s) => String(s ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function slugify(s) {
  const t = String(s || '').trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-+|-+$/g, '');
  return t || 'item';
}
function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex'); }
function checkPw(pw, stored) {
  const [salt, hash] = String(stored).split(':'); if (!salt || !hash) return false;
  const a = Buffer.from(crypto.scryptSync(pw, salt, 64).toString('hex')); const b = Buffer.from(hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const rid = (n = 24) => crypto.randomBytes(n).toString('hex');
const normPhone = (p) => {
  let d = digitsAr(p).replace(/[\s\-()+]/g, '');
  if (d.startsWith('0020')) d = d.slice(4); else if (d.startsWith('20') && d.length === 12) d = d.slice(2);
  if (/^1[0125]\d{8}$/.test(d)) d = '0' + d;
  return /^01[0125]\d{8}$/.test(d) ? d : null;
};
const DEFAULTS = {
  store_name: 'سوق العدد', phone: '01223193758', whatsapp: '201223193758', email: '', primary: '#d71920', dark: '#1a1a1d',
  hero_title: 'كل العِدد اللي محتاجها لشغلك في مكان واحد',
  hero_sub: 'تصفح مجموعة متنوعة من عدد وأدوات احترافية، وابحث بكود المنتج، واطلب بسهولة مع إمكانية الشحن داخل مصر.',
  hero_cta: 'تسوق الآن', hero_cta2: 'اطلب على واتساب', announcement: '',
  nav: 'الرئيسية|/\nالمنتجات|/products\nعروض|/products?offers=1\nطلب كمية / عرض سعر|/bulk\nتتبع الطلب|/track\nاتصل بنا|/p/contact',
  footer_text: 'سوق العدد متجر مستقل لإعادة بيع العدد والأدوات. المتجر غير موزع رسمي ولا وكيل معتمد  إلا لو تم التحقق وإعلان ذلك رسمياً.',
  disclaimer: 'متجر مستقل لإعادة البيع. الموقع غير تابع لأي شركة مصنّعة ولا يدّعي إنه الموزع الرسمي أو الوكيل المعتمد لأي علامة تجارية.',
  social_facebook: '', social_instagram: '', social_youtube: '', social_tiktok: '',
  free_shipping_min: '', default_unavail_msg: 'تأكيد التوفر قبل الشحن',
  home_sections: [
    { key: 'categories', visible: true }, { key: 'featured', visible: true }, { key: 'new', visible: true }, { key: 'offers', visible: true },
    { key: 'best', visible: true }, { key: 'recommended', visible: true }, { key: 'why', visible: true }, { key: 'how', visible: true }, { key: 'shipping', visible: true }, { key: 'bulk', visible: true }],
  payments: {
    cod: { on: true, label: 'الدفع عند الاستلام', details: '' },
    instapay: { on: true, label: 'تحويل InstaPay (يدوي)', details: '' },
    vodafone: { on: true, label: 'تحويل فودافون كاش (يدوي)', details: '' },
    bank: { on: false, label: 'تحويل بنكي', details: '' }
  },
  markup_pct: 15, retention_days: 365, ga4: '', meta_pixel: ''
};
let cache = null;
async function settings(force) {
  if (cache && !force) return cache;
  const rows = await db.q('SELECT key,value FROM settings'); const s = { ...DEFAULTS };
  const REQ = ['store_name','phone','whatsapp','primary','dark','hero_title','hero_sub','hero_cta','hero_cta2','nav','footer_text','disclaimer','default_unavail_msg'];
  for (const r of rows) if (!(REQ.includes(r.key) && (r.value === '' || r.value == null))) s[r.key] = r.value; cache = s; return s;
}
async function setSetting(key, value) {
  await db.q('INSERT INTO settings(key,value) VALUES($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value', [key, JSON.stringify(value)]); cache = null;
}
const GOVS = ['القاهرة','الجيزة','الإسكندرية','القليوبية','الشرقية','الدقهلية','البحيرة','المنوفية','الغربية','كفر الشيخ','دمياط','بورسعيد','الإسماعيلية','السويس','شمال سيناء','جنوب سيناء','الفيوم','بني سويف','المنيا','أسيوط','سوهاج','قنا','الأقصر','أسوان','البحر الأحمر','الوادي الجديد','مطروح'];
const STATUSES = { new: 'جديد', awaiting: 'في انتظار التأكيد', confirmed: 'تم التأكيد', preparing: 'جاري التجهيز', shipped: 'تم الشحن', delivered: 'تم التسليم', cancelled: 'ملغي', returned: 'مرتجع' };
const waLink = (s, text) => `https://wa.me/${String(s.whatsapp).replace(/\D/g, '')}${text ? '?text=' + encodeURIComponent(text) : ''}`;
const rl = new Map();
function limiter(name, max, windowMs) {
  return (req, res, next) => {
    const k = name + ':' + (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim(); const now = Date.now();
    const a = (rl.get(k) || []).filter((t) => now - t < windowMs);
    if (a.length >= max) return res.status(429).send('عدد محاولات كبير. حاول بعد شوية.');
    a.push(now); rl.set(k, a); next();
  };
}
setInterval(() => { const now = Date.now(); for (const [k, v] of rl) if (!v.some((t) => now - t < 3600e3)) rl.delete(k); }, 600e3).unref();
async function audit(user, action, detail) { await db.q('INSERT INTO audit_log(user_email,action,detail) VALUES($1,$2,$3)', [user ? user.email : null, action, String(detail || '').slice(0, 500)]); }
function sniffImage(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}
const sniffProof = (b) => sniffImage(b) || (b && b.slice(0, 4).toString() === '%PDF' ? 'application/pdf' : null);
module.exports = { h, money, digitsAr, slugify, hashPw, checkPw, rid, normPhone, settings, setSetting, DEFAULTS, GOVS, STATUSES, waLink, limiter, audit, sniffImage, sniffProof };
