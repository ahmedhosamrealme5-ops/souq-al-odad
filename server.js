const express = require('express');
const db = require('./db');
const U = require('./util');
const PAGES = [
  ['about', 'من نحن', 'سوق العدد متجر مستقل لبيع عدد وأدوات احترافية للميكانيكية والفنيين والكهربائيين والسباكين وورش الصيانة والمصانع في مصر.\n\nالمتجر غير موزع رسمي ولا وكيل معتمد . بنوفر المنتجات من خلال قنوات التوريد المتاحة لنا، وبنأكد معاك السعر والتوفر قبل أي شحن.\n\n(عدّل هذه الصفحة من لوحة التحكم بمعلومات نشاطك الحقيقية.)', 1],
  ['contact', 'اتصل بنا', 'تقدر تتواصل معانا على واتساب أو بالتليفون في خدمة العملاء. هنرد عليك في أقرب وقت.', 2],
  ['shipping', 'سياسة الشحن', 'بنشحن داخل مصر حسب المحافظات المتاحة. مصاريف الشحن ومدة التوصيل بتختلف حسب المحافظة وبتظهر في السلة.\nلو مصاريف الشحن لمحافظتك لسه متحددتش، هنبلغك بيها قبل تأكيد الطلب.\nبنأكد التوفر قبل تجهيز أي طلب.\n\n(قالب قابل للتعديل: راجع التفاصيل وعدّلها حسب شركة الشحن اللي بتتعامل معاها.)', 3],
  ['returns', 'سياسة الاستبدال والاسترجاع', 'اكتب هنا شروط الاستبدال والاسترجاع الفعلية الخاصة بالمتجر (المدة، حالة المنتج، مين يتحمل مصاريف الشحن).\n\n(قالب فاضي عن قصد: مفيش ضمانات أو مدد متحطوطة بدون ما صاحب المتجر يحددها.)', 4],
  ['privacy', 'سياسة الخصوصية', 'بنجمع بياناتك (الاسم، رقم الموبايل، العنوان) بس عشان نجهز طلبك ونتواصل معاك بخصوصه. مش بنبيع بياناتك لأي طرف. بيانات الطلبات بتتحفظ في قاعدة بيانات محمية، ومحدش غير فريق المتجر المصرح له يقدر يشوفها. تقدر تطلب حذف بياناتك بالتواصل معانا.\n\n(قالب قابل للتعديل: راجعه مع مستشار قانوني قبل الإطلاق.)', 5],
  ['terms', 'الشروط والأحكام', 'باستخدامك للموقع وإتمام طلب، أنت موافق على الشروط التالية:\n- الأسعار والتوفر قابلين للتغيير، وبنأكدهم معاك قبل الشحن.\n- طلب الحجز مش بيضمن توفر المنتج.\n- المتجر مستقل ومش موزع رسمي .\n- التحويلات اليدوية بتتراجع قبل تأكيد الطلب.\n\n(قالب قابل للتعديل: راجعه مع مستشار قانوني قبل الإطلاق.)', 6],
  ['faq', 'الأسئلة الشائعة', '', 7]
];
const FAQS = [['هل ينفع أطلب من غير حساب؟', 'أيوه، تقدر تكمل الطلب من غير ما تعمل حساب. بتحتاج بس بيانات التوصيل.'], ['إزاي أعرف حالة طلبي؟', 'من صفحة "تتبع الطلب" بتكتب رقم الطلب ورقم الموبايل اللي سجلت بيه.'], ['هل الحجز بيضمن المنتج؟', 'لا، الحجز طلب مبدئي، وبنتواصل معاك نأكد التوفر.'], ['إزاي أدفع؟', 'الطرق المتاحة بتظهر في صفحة إتمام الطلب. التحويلات اليدوية بتتراجع قبل تأكيد الطلب.']];
async function seed() {
  if (!(await db.one('SELECT 1 FROM governorates LIMIT 1'))) for (const [i, g] of U.GOVS.entries()) await db.q('INSERT INTO governorates(name,position) VALUES($1,$2)', [g, i]);
  if (!(await db.one('SELECT 1 FROM pages LIMIT 1'))) for (const [s, t, b, p] of PAGES) await db.q('INSERT INTO pages(slug,title,body,position) VALUES($1,$2,$3,$4)', [s, t, b, p]);
  if (!(await db.one('SELECT 1 FROM faqs LIMIT 1'))) for (const [i, [q, a]] of FAQS.entries()) await db.q('INSERT INTO faqs(q,a,position) VALUES($1,$2,$3)', [q, a, i]);
  const em = process.env.ADMIN_EMAIL, pw = process.env.ADMIN_PASSWORD;
  if (em && pw && !(await db.one("SELECT 1 FROM users WHERE role='owner'"))) { await db.q("INSERT INTO users(email,name,pass_hash,role) VALUES(lower($1),'المالك',$2,'owner')", [em, U.hashPw(pw)]); console.log('owner created'); }
}
(async () => {
  await db.init(); await seed();
  const app = express(); app.set('trust proxy', 1); app.disable('x-powered-by');
  app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin' }); next(); });
  app.get('/health', (req, res) => res.send('ok'));
  app.use(express.static(require('path').join(__dirname, 'public'), { maxAge: '1h' }));
  app.use('/admin', require('./admin2'));
  app.use(require('./store').router);
  app.use((err, req, res, next) => { console.error(err); res.status(500).send('حصلت مشكلة. حاول تاني.'); });
  const port = process.env.PORT || 3000; app.listen(port, () => console.log('listening ' + port));
})();
