const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const db = require('./db');
const U = require('./util');
const V = require('./views');
const { h, money } = U;
const r = express.Router();
const SECRET = process.env.SESSION_SECRET || 'dev-secret-change-me';
const tok = (n) => crypto.createHmac('sha256', SECRET).update('order:' + n).digest('hex').slice(0, 20);
const up = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } });
const PUB = "p.status='published'";
const SEL = `p.*, (SELECT id FROM product_images i WHERE i.product_id=p.id ORDER BY is_main DESC, position, id LIMIT 1) AS img_id`;
async function common() {
  const [s, cats, pages] = await Promise.all([U.settings(), db.q(`SELECT c.*, (SELECT count(*)::int FROM products p WHERE p.category_id=c.id AND ${PUB}) n FROM categories c WHERE visible ORDER BY position, id`), db.q('SELECT slug,title FROM pages WHERE visible AND in_footer ORDER BY position')]);
  return { s, cats, pages };
}
const origin = (req) => (process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`).replace(/\/$/, '');
async function render(req, res, o) { const c = await common(); res.send(V.layout({ ...c, canonical: origin(req) + req.originalUrl.split('?')[0], ...o })); return c; }
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

r.get('/img/:id', wrap(async (req, res) => {
  const x = await db.one('SELECT mime,data FROM product_images WHERE id=$1', [+req.params.id]); if (!x) return res.status(404).end();
  res.set('Content-Type', x.mime).set('Cache-Control', 'public,max-age=86400').send(db.buf(x.data));
}));
r.get('/media/:id', wrap(async (req, res) => {
  const x = await db.one('SELECT mime,data FROM media WHERE id=$1', [+req.params.id]); if (!x) return res.status(404).end();
  res.set('Content-Type', x.mime).set('Cache-Control', 'public,max-age=3600').send(db.buf(x.data));
}));

const SECT = {
  categories: (c) => c.cats.filter((x) => x.n > 0).length ? `<section class="sec"><div class="w"><h2>تسوق حسب القسم</h2><div class="cats">${c.cats.filter((x) => x.n > 0).map((x) => `<a class="cat" href="/products?cat=${h(x.slug)}">${h(x.name_ar)}<small>${x.n} منتج</small></a>`).join('')}</div></div></section>` : '',
  why: () => `<section class="sec gr"><div class="w"><h2>ليه تشتري من عندنا؟</h2><div class="feat"><div><b>بحث بكود المنتج</b>اكتب الكود زي ما هو مكتوب على العبوة وهتلاقي الصنف على طول.</div><div><b>أسعار واضحة</b>السعر بيظهر لما يكون مؤكد، ولو مش مؤكد بنكتب "استفسر عن السعر" بدل ما نخمن.</div><div><b>تأكيد قبل الشحن</b>بنأكد معاك التوفر والسعر وتفاصيل الشحن قبل ما نجهز الطلب.</div></div></div></section>`,
  how: () => `<section class="sec"><div class="w"><h2>إزاي تطلب؟</h2><div class="steps"><div>اختار المنتج وضيفه للسلة</div><div>املأ بيانات التوصيل بدون ما تعمل حساب</div><div>هنكلمك نأكد الطلب والتوفر</div><div>تستلم طلبك وتتابعه برقم الطلب</div></div></div></section>`,
  shipping: (c) => `<section class="sec gr"><div class="w"><h2>الشحن</h2><p>بنشحن لمحافظات مصر حسب التغطية المتاحة. مصاريف الشحن ومدة التوصيل بتظهر في السلة حسب المحافظة اللي تختارها. لو المحافظة لسه مفيهاش سعر مؤكد بنبلغك بيه قبل تأكيد الطلب.</p><a class="btn d" href="/p/shipping">سياسة الشحن</a></div></section>`,
  bulk: (c) => `<section class="sec"><div class="w box" style="text-align:center"><h2 style="border:0">ورشة أو شركة؟ محتاج كمية؟</h2><p>ابعتلنا قائمة الأصناف والكميات وهنرجعلك بعرض سعر.</p><a class="btn" href="/bulk">اطلب عرض سعر</a></div></section>`
};
const LISTS = {
  featured: ['منتجات مميزة', 'p.featured'], new: ['وصل حديثاً', 'p.is_new'], offers: ['عروض خاصة', 'p.sale_price IS NOT NULL AND p.price IS NOT NULL AND p.sale_price<p.price'],
  best: ['الأكثر مبيعاً', 'p.orders_count>0'], recommended: ['مقترحات لك', 'p.recommended']
};
r.get('/', wrap(async (req, res) => {
  const c = await common(); const s = c.s;
  const ban = await db.one('SELECT * FROM banners WHERE visible ORDER BY position,id LIMIT 1');
  const heroBg = ban && ban.media_id ? ` img" style="background-image:url(/media/${ban.media_id})` : '';
  let body = `<section class="hero${heroBg}"><div class="w"><h1>${h(ban && ban.title || s.hero_title)}</h1><p>${h(ban && ban.subtitle || s.hero_sub)}</p><div class="row"><a class="btn" href="${h(ban && ban.link || '/products')}">${h(ban && ban.btn || s.hero_cta)}</a><a class="btn o" href="${U.waLink(s, 'السلام عليكم، عايز أستفسر عن منتجات .')}" target="_blank" rel="noopener">${h(s.hero_cta2)}</a></div></div></section>`;
  const empty = (await db.one(`SELECT count(*)::int n FROM products p WHERE ${PUB}`)).n === 0;
  for (const sec of s.home_sections) {
    if (!sec.visible) continue;
    if (SECT[sec.key]) body += SECT[sec.key](c);
    else if (LISTS[sec.key]) {
      const [t, cond] = LISTS[sec.key]; const ps = await db.q(`SELECT ${SEL} FROM products p WHERE ${PUB} AND ${cond} ORDER BY p.updated_at DESC LIMIT 8`);
      if (ps.length) body += `<section class="sec${['new', 'best'].includes(sec.key) ? ' gr' : ''}"><div class="w"><div class="sh"><h2>${t}</h2><a href="/products">عرض الكل</a></div><div class="grid">${ps.map((p) => V.card(p, s)).join('')}</div></div></section>`;
    }
  }
  if (!empty && !s.home_sections.some((x) => x.visible && LISTS[x.key] && false)) {
    const anyList = body.includes('class="grid"');
    if (!anyList) { const ps = await db.q(`SELECT ${SEL} FROM products p WHERE ${PUB} ORDER BY p.updated_at DESC LIMIT 8`); body += `<section class="sec gr"><div class="w"><div class="sh"><h2>أحدث المنتجات</h2><a href="/products">عرض الكل</a></div><div class="grid">${ps.map((x) => V.card(x, s)).join('')}</div></div></section>`; }
  }
  if (empty) body += `<section class="sec"><div class="w box"><b>الكتالوج قيد التجهيز.</b> المنتجات هتظهر هنا أول ما يتم مراجعتها ونشرها من لوحة التحكم.</div></section>`;
  const ld = { '@context': 'https://schema.org', '@type': 'Store', name: s.store_name, telephone: '+2' + s.phone, url: origin(req), areaServed: 'EG' };
  res.send(V.layout({ ...c, s, body, ld, canonical: origin(req) + '/', desc: s.hero_sub }));
}));

r.get('/api/suggest', U.limiter('suggest', 120, 60e3), wrap(async (req, res) => {
  const q = U.digitsAr(String(req.query.q || '')).trim().slice(0, 40).replace(/[%_]/g, ''); res.set('Cache-Control', 'no-store');
  if (q.length < 2) return res.json([]);
  const s = await U.settings();
  const ps = await db.q(`SELECT p.sku,p.slug,p.name_ar,p.size_text,p.price,p.sale_price,p.show_price,p.availability FROM products p WHERE ${PUB} AND (p.sku ILIKE $1 OR p.name_ar ILIKE $2 OR p.name_en ILIKE $2) ORDER BY (lower(p.sku)=lower($3)) DESC, (p.sku ILIKE $1) DESC, p.sku LIMIT 8`, [q + '%', '%' + q + '%', q]);
  res.json(ps.map((p) => ({ sku: p.sku, name: p.name_ar || p.sku, size: p.size_text || '', price: V.eff(p) == null ? null : money(V.eff(p)), av: V.availability(p, s).text, url: '/product/' + p.slug })));
}));
r.get('/products', wrap(async (req, res) => {
  const c = await common(); const s = c.s; const Q = req.query; const w = [PUB]; const p = [];
  const add = (cond, v) => { p.push(v); return cond.replace('?', '$' + p.length); };
  if (Q.q) { const t = '%' + U.digitsAr(String(Q.q)).trim().slice(0, 60).replace(/[%_]/g, '') + '%'; w.push(add('(p.sku ILIKE ? OR p.name_ar ILIKE ? OR p.name_en ILIKE ? OR p.size_text ILIKE ?)'.replace(/\?/g, () => { p.push(t); return '$' + p.length; }), null) ); p.pop(); }
  if (Q.cat) { const ct = c.cats.find((x) => x.slug === Q.cat); if (ct) { const ids = c.cats.filter((x) => x.id === ct.id || x.parent_id === ct.id).map((x) => x.id); w.push(`p.category_id = ANY(ARRAY[${ids.map(Number).join(',')}])`); } }
  if (Q.min) w.push(add('p.price >= ?', +Q.min || 0)); if (Q.max) w.push(add('p.price <= ?', +Q.max || 1e9));
  if (Q.size) w.push(add('p.size_text ILIKE ?', '%' + String(Q.size).slice(0, 30) + '%'));
  if (Q.type) w.push(add('p.tool_type = ?', String(Q.type)));
  if (Q.brand) w.push(add('p.brand = ?', String(Q.brand)));
  if (Q.avail === 'in') w.push("p.availability='in_stock'"); if (Q.offers) w.push('p.sale_price IS NOT NULL AND p.sale_price<p.price');
  const sort = { price_asc: 'p.price ASC NULLS LAST', price_desc: 'p.price DESC NULLS LAST', new: 'p.created_at DESC', pop: 'p.orders_count DESC, p.sku' }[Q.sort] || 'p.sku';
  const page = Math.max(1, +Q.page || 1), per = 24;
  const tot = (await db.one(`SELECT count(*)::int n FROM products p WHERE ${w.join(' AND ')}`, p)).n;
  const ps = await db.q(`SELECT ${SEL} FROM products p WHERE ${w.join(' AND ')} ORDER BY ${sort} LIMIT ${per} OFFSET ${(page - 1) * per}`, p);
  const types = await db.q(`SELECT DISTINCT tool_type FROM products p WHERE ${PUB} AND tool_type IS NOT NULL ORDER BY 1`);
  const qs = (o) => '?' + new URLSearchParams({ ...Q, ...o }).toString();
  const pages = Math.ceil(tot / per);
  const cur = c.cats.find((x) => x.slug === Q.cat);
  const body = `<div class="bar"><div class="w"><a href="/">الرئيسية</a> / المنتجات${cur ? ' / ' + h(cur.name_ar) : ''}</div></div><div class="w page"><h1>${cur ? h(cur.name_ar) : Q.q ? 'نتائج البحث: ' + h(Q.q) : 'كل المنتجات'} <small style="font-size:14px;color:#777">(${tot})</small></h1>
<div class="lay"><form class="box flt" method="get"><input name="q" value="${h(Q.q || '')}" placeholder="اسم أو كود"><select name="cat"><option value="">كل الأقسام</option>${c.cats.map((x) => `<option value="${h(x.slug)}"${x.slug === Q.cat ? ' selected' : ''}>${h(x.name_ar)}</option>`).join('')}</select>
${types.length ? `<select name="type"><option value="">نوع الأداة</option>${types.map((t) => `<option${t.tool_type === Q.type ? ' selected' : ''}>${h(t.tool_type)}</option>`).join('')}</select>` : ''}
<input name="size" value="${h(Q.size || '')}" placeholder="المقاس"><div class="row"><input style="width:48%" name="min" value="${h(Q.min || '')}" placeholder="أقل سعر" inputmode="numeric"><input style="width:48%" name="max" value="${h(Q.max || '')}" placeholder="أعلى سعر" inputmode="numeric"></div>
<select name="avail"><option value="">كل الحالات</option><option value="in"${Q.avail === 'in' ? ' selected' : ''}>متوفر فقط</option></select>
<select name="sort"><option value="">ترتيب: الكود</option><option value="price_asc"${Q.sort === 'price_asc' ? ' selected' : ''}>السعر: الأقل</option><option value="price_desc"${Q.sort === 'price_desc' ? ' selected' : ''}>السعر: الأعلى</option><option value="new"${Q.sort === 'new' ? ' selected' : ''}>الأحدث</option><option value="pop"${Q.sort === 'pop' ? ' selected' : ''}>الأكثر طلباً</option></select><button class="btn">تطبيق</button></form>
<div>${ps.length ? `<div class="grid">${ps.map((x) => V.card(x, s)).join('')}</div>` : '<div class="box">مفيش منتجات مطابقة. جرب كلمة تانية أو ابعتلنا على واتساب وهنساعدك.</div>'}
${pages > 1 ? `<div class="pg">${Array.from({ length: pages }, (_, i) => i + 1).slice(Math.max(0, page - 4), page + 3).map((n) => n === page ? `<b>${n}</b>` : `<a href="${qs({ page: n })}">${n}</a>`).join('')}</div>` : ''}</div></div></div>`;
  res.send(V.layout({ ...c, s, title: cur ? cur.name_ar : 'المنتجات', body, desc: 'تصفح عدد وأدوات احترافية وابحث بكود المنتج.', canonical: origin(req) + '/products' + (cur ? '?cat=' + cur.slug : '') }));
}));

r.get('/product/:slug', wrap(async (req, res) => {
  const c = await common(); const s = c.s;
  let p = await db.one(`SELECT ${SEL} FROM products p WHERE (p.slug=$1 OR lower(p.sku)=lower($1)) AND ${PUB}`, [req.params.slug]);
  if (!p) return res.status(404).send(V.layout({ ...c, s, title: 'غير موجود', body: '<div class="w page"><h1>المنتج غير موجود</h1><a class="btn" href="/products">تصفح المنتجات</a></div>' }));
  if (p.slug !== req.params.slug) return res.redirect(301, '/product/' + p.slug);
  const imgs = await db.q('SELECT id FROM product_images WHERE product_id=$1 ORDER BY is_main DESC, position, id', [p.id]);
  const a = V.availability(p, s); const e = V.eff(p);
  const rel = await db.q(`SELECT ${SEL} FROM products p WHERE ${PUB} AND p.id<>$1 AND (p.id = ANY($2::int[]) OR p.category_id=$3) ORDER BY (p.id = ANY($2::int[])) DESC, p.sku LIMIT 4`, [p.id, (p.related || []).map(Number), p.category_id || 0]);
  const gov = await db.one('SELECT min(days_min) a, max(days_max) b FROM governorates WHERE available AND days_min IS NOT NULL');
  const cat = c.cats.find((x) => x.id === p.category_id);
  const wa = (t) => U.waLink(s, t);
  const specs = (p.specs || []).filter((x) => x && x.k);
  const name = p.name_ar || p.name_en || p.sku; const url = origin(req) + '/product/' + p.slug;
  const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name_en || name, sku: p.sku, brand: { '@type': 'Brand', name: p.brand || '' }, description: p.desc_ar || name, url, image: imgs.map((i) => origin(req) + '/img/' + i.id) };
  if (e != null) ld.offers = { '@type': 'Offer', priceCurrency: 'EGP', price: e, availability: p.availability === 'in_stock' ? 'https://schema.org/InStock' : p.availability === 'out' ? 'https://schema.org/OutOfStock' : 'https://schema.org/PreOrder', url };
  const body = `<div class="bar"><div class="w"><a href="/">الرئيسية</a> / <a href="/products">المنتجات</a>${cat ? ` / <a href="/products?cat=${h(cat.slug)}">${h(cat.name_ar)}</a>` : ''} / ${h(p.sku)}</div></div>
<div class="w page"><div class="pd"><div class="gal"><div class="main"><img id="mi" src="${imgs.length ? '/img/' + imgs[0].id : '/placeholder.svg'}" alt="${h(name)}"></div>${imgs.length > 1 ? `<div class="thumbs">${imgs.map((i) => `<img src="/img/${i.id}" data-full="/img/${i.id}" alt="">`).join('')}</div>` : ''}${imgs.length ? '<small style="color:#777">دوس على الصورة للتكبير</small>' : ''}</div>
<div><h1>${h(name)}</h1>${p.name_en ? `<p class="en">${h(p.name_en)}</p>` : ''}
<div class="codeb"><span>كود المنتج: <b><bdi>${h(p.sku)}</bdi></b></span><button class="btn sm l" data-copy="${h(p.sku)}">نسخ الكود</button><button class="btn sm l" data-share>مشاركة</button></div>
<div style="margin:8px 0">${V.priceHtml(p)}</div><div class="av ${a.cls}" style="font-size:15px;margin-bottom:8px">${h(a.text)}</div>
${p.size_text ? `<p><b>المقاس / التفاصيل:</b> ${h(p.size_text)}</p>` : ''}${p.pack ? `<p><b>العبوة:</b> ${h(p.pack)}</p>` : ''}
${(p.variants || []).length ? `<p><b>مقاسات / موديلات متاحة:</b> ${(p.variants || []).map((v) => `<a class="btn sm l" href="/product/${h(v.slug || '')}">${h(v.label || v)}</a>`).join(' ')}</p>` : ''}
${e != null && a.can ? `<div class="row" style="align-items:center;margin:12px 0"><span class="qty"><button type="button" data-qd="-1">−</button><input id="q" value="1" inputmode="numeric"><button type="button" data-qd="1">+</button></span></div>
<div class="row"><button class="btn" data-add="${h(p.sku)}">أضف للسلة 🛒</button><button class="btn d" data-add="${h(p.sku)}" data-go="1">اشتري الآن</button></div>` : e == null ? '<div class="note">السعر غير مؤكد لسه. ابعتلنا على واتساب أو احجز المنتج وهنرد عليك بالسعر والتوفر.</div>' : ''}
<div class="row" style="margin-top:10px"><a class="btn g" target="_blank" rel="noopener" href="${wa(`السلام عليكم، عايز أستفسر عن منتج ، كود المنتج: ${p.sku}، والكمية المطلوبة: 1.`)}">اسأل على واتساب</a><a class="btn l" href="/reserve?sku=${encodeURIComponent(p.sku)}">احجز المنتج</a></div>
<p class="note" style="margin-top:12px">الحجز طلب مبدئي بس ومش بيضمن توفر الكمية، وبنأكد معاك قبل أي حاجة.</p>
<p style="font-size:14px;color:#555">🚚 ${gov && gov.a ? `مدة التوصيل المتوقعة حسب المحافظة من ${gov.a} إلى ${gov.b} أيام عمل (بتتأكد وقت الطلب).` : 'مدة وتكلفة التوصيل بتتحدد حسب المحافظة وبنأكدها معاك قبل الشحن.'}</p></div></div>
${p.desc_ar ? `<div class="box" style="margin-top:20px"><h2 style="font-size:19px">الوصف</h2><div class="prose">${h(p.desc_ar).replace(/\n/g, '<br>')}</div></div>` : ''}
${specs.length || p.weight || p.dimensions ? `<div class="box"><h2 style="font-size:19px">المواصفات</h2><table class="t">${specs.map((x) => `<tr><th>${h(x.k)}</th><td>${h(x.v)}</td></tr>`).join('')}${p.weight ? `<tr><th>الوزن</th><td>${h(p.weight)}</td></tr>` : ''}${p.dimensions ? `<tr><th>الأبعاد</th><td>${h(p.dimensions)}</td></tr>` : ''}${p.catalog_page ? `<tr><th>صفحة الكتالوج</th><td>${p.catalog_page}</td></tr>` : ''}</table></div>` : ''}
${rel.length ? `<h2 style="font-size:21px">منتجات مرتبطة</h2><div class="grid">${rel.map((x) => V.card(x, s)).join('')}</div>` : ''}</div>
<div class="w"><div class="note">${h(s.disclaimer)}</div></div>`;
  res.send(V.layout({ ...c, s, title: p.seo_title || `${name} - ${p.sku}`, desc: p.seo_desc || `${name} كود ${p.sku} من . ${p.desc_ar || ''}`.slice(0, 160), body, ld, canonical: url, og: { type: 'product', image: imgs.length ? origin(req) + '/img/' + imgs[0].id : null } }));
}));

// ---- cart / checkout
async function priceItems(items, s) {
  const skus = Object.keys(items || {}).slice(0, 60); if (!skus.length) return [];
  const ps = await db.q(`SELECT ${SEL} FROM products p WHERE ${PUB} AND p.sku = ANY($1::text[])`, [skus]);
  return ps.map((p) => ({ p, qty: Math.max(1, Math.min(999, parseInt(items[p.sku]) || 1)), price: V.eff(p), av: V.availability(p, s) })).filter((x) => x.price != null && x.av.can);
}
r.post('/api/cart', express.json({ limit: '20kb' }), wrap(async (req, res) => {
  const s = await U.settings(); const items = await priceItems(req.body.items, s); const govs = await db.q('SELECT * FROM governorates ORDER BY position,name');
  res.json({ items: items.map((x) => ({ sku: x.p.sku, slug: x.p.slug, name: x.p.name_ar || x.p.name_en || x.p.sku, img: V.imgUrl(x.p), price: x.price, qty: x.qty, avail: x.av.text })), govs: govs.map((g) => ({ name: g.name, fee: g.fee == null ? null : Number(g.fee), days: g.days_min ? `${g.days_min}-${g.days_max || g.days_min}` : null, available: g.available })), free_min: s.free_shipping_min ? Number(s.free_shipping_min) : null });
}));
r.post('/api/coupon', express.json({ limit: '5kb' }), U.limiter('coupon', 20, 600e3), wrap(async (req, res) => {
  const sub = Number(req.body.subtotal) || 0; const cp = await findCoupon(req.body.code, sub);
  res.json(cp.ok ? { ok: true, discount: cp.discount } : { ok: false, msg: cp.msg });
}));
async function findCoupon(code, subtotal) {
  const c = await db.one('SELECT * FROM coupons WHERE upper(code)=upper($1) AND active', [String(code || '').trim()]);
  if (!c) return { ok: false, msg: 'كود الخصم غير صحيح' };
  if (c.expires_at && new Date(c.expires_at) < new Date(new Date().toDateString())) return { ok: false, msg: 'كود الخصم منتهي' };
  if (c.max_uses != null && c.uses >= c.max_uses) return { ok: false, msg: 'كود الخصم استُنفد' };
  if (subtotal < Number(c.min_total || 0)) return { ok: false, msg: `الحد الأدنى للطلب ${money(c.min_total)}` };
  const d = c.kind === 'percent' ? Math.round(subtotal * Number(c.amount)) / 100 : Math.min(Number(c.amount), subtotal);
  return { ok: true, discount: Math.min(d, subtotal), code: c.code };
}
r.get('/cart', wrap(async (req, res) => {
  const c = await common();
  const body = `<div class="w page"><h1>سلة المشتريات</h1><div id="cart"><div class="box">جاري التحميل...</div></div></div><script src="/cart.js"></script>`;
  res.send(V.layout({ ...c, title: 'السلة', body }));
}));
r.get('/checkout', wrap(async (req, res) => {
  const c = await common(); const s = c.s; const pay = Object.entries(s.payments).filter(([, v]) => v.on);
  const govs = await db.q('SELECT * FROM governorates WHERE available ORDER BY position,name');
  const body = `<div class="w page"><h1>إتمام الطلب</h1><div id="cart" class="box">جاري التحميل...</div>
<form id="co" method="post" action="/checkout" class="box" style="display:none"><input type="hidden" name="items" id="items"><input type="hidden" name="hp" value="">
<h2 style="font-size:19px;margin:0">بيانات التوصيل</h2><div class="fg2"><div><label>الاسم بالكامل *</label><input name="name" required maxlength="80"></div><div><label>رقم الموبايل *</label><input name="phone" required inputmode="tel" placeholder="01xxxxxxxxx"></div>
<div><label>المحافظة *</label><select name="governorate" id="gov" required><option value="">اختار المحافظة</option>${govs.map((g) => `<option>${h(g.name)}</option>`).join('')}</select></div><div><label>المدينة / المنطقة *</label><input name="city" required maxlength="60"></div>
<div><label>اسم الشارع *</label><input name="street" required maxlength="100"></div><div><label>رقم العقار *</label><input name="building" required maxlength="30"></div><div><label>الدور / الشقة</label><input name="apt" maxlength="30"></div><div><label>علامة مميزة</label><input name="landmark" maxlength="100"></div></div>
<label>العنوان بالتفصيل *</label><textarea name="address" required maxlength="300"></textarea>
<div class="fg2"><div><label>رقم موبايل تاني (اختياري)</label><input name="phone2" inputmode="tel"></div><div><label>الإيميل (اختياري)</label><input name="email" type="email"></div></div>
<label>ملاحظات / تعليمات التوصيل</label><textarea name="notes" maxlength="400"></textarea>
<h2 style="font-size:19px;margin:14px 0 0">طريقة الدفع</h2>${pay.map(([k, v], i) => `<label style="font-weight:400"><input type="radio" name="payment_method" value="${k}" style="width:auto" ${i ? '' : 'checked'}> ${h(v.label)}</label>${v.details && k !== 'cod' ? `<div class="note">${h(v.details)}</div>` : ''}`).join('')}
<p class="note">التحويلات اليدوية بتتراجع قبل ما الطلب يتأكد، وبنأكد معاك التوفر والسعر قبل الشحن.</p>
<label style="font-weight:400"><input type="checkbox" name="consent" value="1" required style="width:auto"> موافق على <a href="/p/privacy" target="_blank" style="color:var(--red)">سياسة الخصوصية</a> و<a href="/p/terms" target="_blank" style="color:var(--red)">الشروط والأحكام</a></label>
<div class="err" id="er" style="display:none"></div><button class="btn block" style="margin-top:12px">تأكيد الطلب</button></form></div><script src="/cart.js"></script><script>window.CHECKOUT=1</script>`;
  res.send(V.layout({ ...c, title: 'إتمام الطلب', body }));
}));
const need = (o, k, max = 200) => String(U.digitsAr(o[k] ?? '')).trim().slice(0, max);
async function failPage(req, res, msg, back) { const c = await common(); res.status(400).send(V.layout({ ...c, title: 'خطأ', body: `<div class="w page"><div class="err">${h(msg)}</div><a class="btn" href="${back || '/cart'}">رجوع</a></div>` })); }
function genNumber() { return 'KT' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + crypto.randomInt(1000, 9999); }
r.post('/checkout', express.urlencoded({ extended: false, limit: '50kb' }), U.limiter('order', 8, 3600e3), wrap(async (req, res) => {
  const b = req.body; if (b.hp) return res.redirect('/');
  const s = await U.settings(); let items; try { items = JSON.parse(b.items || '{}'); } catch { items = {}; }
  const priced = await priceItems(items, s); if (!priced.length) return failPage(req, res, 'السلة فاضية أو المنتجات مش متاحة للطلب.');
  const phone = U.normPhone(b.phone); if (!phone) return failPage(req, res, 'رقم الموبايل غير صحيح. لازم رقم مصري زي 01012345678.', '/checkout');
  let phone2 = null; if (need(b, 'phone2')) { phone2 = U.normPhone(b.phone2); if (!phone2) return failPage(req, res, 'رقم الموبايل التاني غير صحيح.', '/checkout'); }
  const f = { name: need(b, 'name', 80), city: need(b, 'city', 60), street: need(b, 'street', 100), building: need(b, 'building', 30), address: need(b, 'address', 300) };
  if (Object.values(f).some((v) => !v) || f.name.length < 3) return failPage(req, res, 'من فضلك املأ كل البيانات المطلوبة.', '/checkout');
  if (b.consent !== '1') return failPage(req, res, 'لازم توافق على سياسة الخصوصية.', '/checkout');
  const gov = await db.one('SELECT * FROM governorates WHERE name=$1 AND available', [need(b, 'governorate')]); if (!gov) return failPage(req, res, 'المحافظة غير متاحة للشحن حالياً.', '/checkout');
  const pm = s.payments[b.payment_method]; if (!pm || !pm.on) return failPage(req, res, 'طريقة الدفع غير متاحة.', '/checkout');
  const subtotal = priced.reduce((a, x) => a + x.price * x.qty, 0); let discount = 0, coupon = null;
  if (need(b, 'coupon')) { const cp = await findCoupon(b.coupon, subtotal); if (cp.ok) { discount = cp.discount; coupon = cp.code; } }
  const known = gov.fee != null; let ship = known ? Number(gov.fee) : 0; const fm = Number(s.free_shipping_min); if (known && fm > 0 && subtotal - discount >= fm) ship = 0;
  const total = subtotal - discount + ship; let number, row;
  for (let i = 0; i < 5 && !row; i++) { number = genNumber(); try {
    row = await db.one(`INSERT INTO orders(number,kind,status,name,phone,phone2,email,governorate,city,street,building,apt,address,landmark,notes,payment_method,subtotal,shipping,shipping_known,discount,coupon,total,consent) VALUES($1,'order','new',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,true) RETURNING id`,
      [number, f.name, phone, phone2, need(b, 'email', 100) || null, gov.name, f.city, f.street, f.building, need(b, 'apt', 30) || null, f.address, need(b, 'landmark', 100) || null, need(b, 'notes', 400) || null, b.payment_method, subtotal, ship, known, discount, coupon, total]);
  } catch (e) { if (!/duplicate/i.test(e.message)) throw e; } }
  if (!row) throw new Error('order number');
  for (const x of priced) await db.q('INSERT INTO order_items(order_id,product_id,sku,name,price,qty) VALUES($1,$2,$3,$4,$5,$6)', [row.id, x.p.id, x.p.sku, x.p.name_ar || x.p.name_en || x.p.sku, x.price, x.qty]);
  if (coupon) await db.q('UPDATE coupons SET uses=uses+1 WHERE code=$1', [coupon]);
  res.redirect(`/order/${number}?t=${tok(number)}`);
}));
r.get('/reserve', wrap(async (req, res) => {
  const c = await common(); const p = req.query.sku ? await db.one(`SELECT * FROM products p WHERE p.sku=$1 AND ${PUB}`, [req.query.sku]) : null;
  const body = `<div class="w page"><h1>احجز المنتج</h1><div class="note">الحجز طلب مبدئي لمتابعة التوفر مع صاحب المتجر، ومش بيضمن الكمية. هنتواصل معاك للتأكيد.</div><form method="post" action="/reserve" class="box"><input type="hidden" name="hp" value="">
<label>كود المنتج *</label><input name="sku" required value="${h(p ? p.sku : '')}" ${p ? 'readonly' : ''}>${p ? `<p>${h(p.name_ar || p.name_en || '')}</p>` : ''}<label>الكمية *</label><input name="qty" value="1" inputmode="numeric" required>
<label>الاسم *</label><input name="name" required maxlength="80"><label>رقم الموبايل *</label><input name="phone" required inputmode="tel"><label>المحافظة</label><input name="governorate" maxlength="40"><label>ملاحظات</label><textarea name="notes" maxlength="400"></textarea>
<label style="font-weight:400"><input type="checkbox" name="consent" value="1" required style="width:auto"> موافق على <a href="/p/privacy" style="color:var(--red)">سياسة الخصوصية</a></label><button class="btn block" style="margin-top:12px">إرسال طلب الحجز</button></form></div>`;
  res.send(V.layout({ ...c, title: 'احجز المنتج', body }));
}));
r.post('/reserve', express.urlencoded({ extended: false, limit: '20kb' }), U.limiter('resv', 8, 3600e3), wrap(async (req, res) => {
  const b = req.body; if (b.hp) return res.redirect('/');
  const p = await db.one(`SELECT * FROM products p WHERE p.sku=$1 AND ${PUB}`, [need(b, 'sku', 60)]); if (!p) return failPage(req, res, 'كود المنتج غير موجود.', '/reserve');
  const phone = U.normPhone(b.phone); if (!phone || need(b, 'name', 80).length < 3) return failPage(req, res, 'تأكد من الاسم ورقم الموبايل.', '/reserve?sku=' + encodeURIComponent(p.sku));
  if (b.consent !== '1') return failPage(req, res, 'لازم توافق على سياسة الخصوصية.', '/reserve');
  const qty = Math.max(1, Math.min(999, parseInt(U.digitsAr(b.qty)) || 1)); const e = V.eff(p); let number, row;
  for (let i = 0; i < 5 && !row; i++) { number = genNumber(); try { row = await db.one(`INSERT INTO orders(number,kind,status,name,phone,governorate,notes,subtotal,shipping,shipping_known,total,consent) VALUES($1,'reservation','awaiting',$2,$3,$4,$5,$6,0,false,$6,true) RETURNING id`, [number, need(b, 'name', 80), phone, need(b, 'governorate', 40) || null, need(b, 'notes', 400) || null, e == null ? null : e * qty]); } catch (x) { if (!/duplicate/i.test(x.message)) throw x; } }
  await db.q('INSERT INTO order_items(order_id,product_id,sku,name,price,qty) VALUES($1,$2,$3,$4,$5,$6)', [row.id, p.id, p.sku, p.name_ar || p.name_en || p.sku, e, qty]);
  res.redirect(`/order/${number}?t=${tok(number)}`);
}));
async function orderView(o, s, canUpload) {
  const items = await db.q('SELECT * FROM order_items WHERE order_id=$1 ORDER BY id', [o.id]);
  const isRes = o.kind === 'reservation';
  const lines = items.map((i) => `${i.sku} × ${i.qty}`).join('، ');
  const msg = isRes ? `السلام عليكم، أنا ${o.name}. عملت طلب حجز رقم ${o.number} للأصناف: ${lines}. عايز أتأكد من التوفر.` : `السلام عليكم، أنا ${o.name}. عملت الطلب رقم ${o.number} (${lines}) بإجمالي ${money(o.total)}${o.shipping_known ? '' : ' (الشحن لسه هيتأكد)'}، وعايز أأكد الطلب.`;
  const hasProof = await db.one('SELECT count(*)::int n FROM payment_proofs WHERE order_id=$1', [o.id]);
  return `<div class="box"><b>رقم الطلب: <bdi>${h(o.number)}</bdi></b> ${isRes ? '(حجز)' : ''}<br>الحالة: <b>${h(U.STATUSES[o.status] || o.status)}</b>${o.ship_company ? `<br>شركة الشحن: ${h(o.ship_company)}` : ''}${o.tracking_no ? `<br>رقم التتبع: <bdi>${h(o.tracking_no)}</bdi>` : ''}
<table class="t" style="margin-top:10px">${items.map((i) => `<tr><td><bdi>${h(i.sku)}</bdi><br>${h(i.name)}</td><td>× ${i.qty}</td><td>${i.price == null ? 'استفسر عن السعر' : money(i.price * i.qty)}</td></tr>`).join('')}</table>
${isRes ? '<p class="note">ده طلب حجز، ومش بيضمن التوفر. هنتواصل معاك للتأكيد.</p>' : `<div class="sumr"><span>المنتجات</span><span>${money(o.subtotal)}</span></div>${Number(o.discount) ? `<div class="sumr"><span>خصم</span><span>- ${money(o.discount)}</span></div>` : ''}<div class="sumr"><span>الشحن</span><span>${o.shipping_known ? money(o.shipping) : 'هيتأكد معاك'}</span></div><div class="sumr tot"><span>الإجمالي</span><span>${money(o.total)}</span></div>
<p>طريقة الدفع: ${h((s.payments[o.payment_method] || {}).label || o.payment_method)} — ${o.payment_verified ? '<b style="color:#168a3a">تم التحقق من الدفع</b>' : 'لم يتم التحقق من الدفع بعد'}</p>`}
<a class="btn g" target="_blank" rel="noopener" href="${U.waLink(s, msg)}">أكد الطلب على واتساب</a></div>
${canUpload && !isRes && ['instapay', 'vodafone', 'bank'].includes(o.payment_method) ? `<form class="box" method="post" enctype="multipart/form-data" action="/order/${h(o.number)}/proof"><input type="hidden" name="t" value="${tok(o.number)}"><b>بعد التحويل:</b> ابعت رقم العملية أو صورة التحويل (صورة أو PDF حتى 3 ميجا)${hasProof.n ? '<div class="okb">تم استلام إثبات تحويل، وهيتراجع قبل التأكيد.</div>' : ''}<label>رقم العملية</label><input name="ref" maxlength="60" value="${h(o.payment_ref || '')}"><label>صورة التحويل</label><input type="file" name="file" accept="image/*,application/pdf"><button class="btn" style="margin-top:10px">إرسال</button></form>` : ''}`;
}
r.get('/order/:n', wrap(async (req, res) => {
  const o = await db.one('SELECT * FROM orders WHERE number=$1', [req.params.n]); const c = await common();
  if (!o || req.query.t !== tok(o.number)) return res.status(404).send(V.layout({ ...c, title: 'طلب', body: '<div class="w page"><h1>الطلب غير موجود</h1><p>استخدم صفحة <a href="/track" style="color:var(--red)">تتبع الطلب</a>.</p></div>' }));
  res.send(V.layout({ ...c, title: 'تأكيد الطلب', body: `<div class="w page"><h1>✅ تم استلام ${o.kind === 'reservation' ? 'طلب الحجز' : 'طلبك'}</h1><p>احتفظ برقم الطلب، تقدر تتابعه من صفحة <a href="/track" style="color:var(--red)">تتبع الطلب</a> برقم الطلب ورقم موبايلك. هنتواصل معاك لتأكيد التوفر والشحن.</p>${await orderView(o, c.s, true)}</div><script>try{localStorage.removeItem('kt_cart')}catch(e){}</script>` }));
}));
r.post('/order/:n/proof', U.limiter('proof', 10, 3600e3), up.single('file'), wrap(async (req, res) => {
  const o = await db.one('SELECT * FROM orders WHERE number=$1', [req.params.n]); if (!o || req.body.t !== tok(o.number)) return res.status(404).end();
  const ref = String(req.body.ref || '').slice(0, 60); if (ref) await db.q('UPDATE orders SET payment_ref=$1, updated_at=now() WHERE id=$2', [ref, o.id]);
  if (req.file) { const m = U.sniffProof(req.file.buffer); if (!m) return failPage(req, res, 'نوع الملف غير مدعوم. ارفع صورة أو PDF.', `/order/${o.number}?t=${tok(o.number)}`); await db.q('INSERT INTO payment_proofs(order_id,mime,data) VALUES($1,$2,$3)', [o.id, m, req.file.buffer]); }
  res.redirect(`/order/${o.number}?t=${tok(o.number)}`);
}));
r.get('/track', wrap(async (req, res) => {
  const c = await common(); res.send(V.layout({ ...c, title: 'تتبع الطلب', body: `<div class="w page"><h1>تتبع الطلب</h1>${req.query.e ? '<div class="err">البيانات مش مطابقة. اتأكد من رقم الطلب ورقم الموبايل.</div>' : ''}<form method="post" class="box" style="max-width:480px"><label>رقم الطلب</label><input name="number" required placeholder="KT261127-1234"><label>رقم الموبايل المسجل بالطلب</label><input name="phone" required inputmode="tel"><button class="btn block" style="margin-top:12px">عرض الحالة</button></form></div>` }));
}));
r.post('/track', express.urlencoded({ extended: false }), U.limiter('track', 10, 900e3), wrap(async (req, res) => {
  const o = await db.one('SELECT * FROM orders WHERE number=$1', [String(req.body.number || '').trim().toUpperCase()]); const ph = U.normPhone(req.body.phone);
  if (!o || !ph || o.phone !== ph) return res.redirect('/track?e=1');
  const c = await common(); res.send(V.layout({ ...c, title: 'حالة الطلب', body: `<div class="w page"><h1>حالة طلبك</h1>${await orderView(o, c.s, true)}</div>` }));
}));
r.get('/bulk', wrap(async (req, res) => {
  const c = await common();
  res.send(V.layout({ ...c, title: 'طلب كمية / عرض سعر', body: `<div class="w page"><h1>طلب كمية أو عرض سعر</h1><p>للورش والشركات والمصانع. اكتب الأصناف (بالكود لو متاح) والكميات وهنرجعلك بعرض سعر.</p>${req.query.ok ? '<div class="okb">تم استلام طلبك وهنتواصل معاك قريباً.</div>' : ''}<form class="box" method="post" action="/bulk" style="max-width:600px"><input type="hidden" name="hp" value=""><label>الاسم *</label><input name="name" required maxlength="80"><label>الموبايل *</label><input name="phone" required inputmode="tel"><label>اسم الورشة / الشركة</label><input name="company" maxlength="80"><label>الأصناف والكميات *</label><textarea name="details" required maxlength="1500"></textarea><button class="btn block" style="margin-top:12px">إرسال الطلب</button></form></div>` }));
}));
r.post('/bulk', express.urlencoded({ extended: false, limit: '20kb' }), U.limiter('bulk', 5, 3600e3), wrap(async (req, res) => {
  const b = req.body; if (b.hp) return res.redirect('/bulk?ok=1'); const ph = U.normPhone(b.phone);
  if (!ph || need(b, 'name', 80).length < 3 || !need(b, 'details', 1500)) return failPage(req, res, 'تأكد من الاسم ورقم الموبايل وتفاصيل الطلب.', '/bulk');
  await db.q('INSERT INTO quotes(name,phone,company,details) VALUES($1,$2,$3,$4)', [need(b, 'name', 80), ph, need(b, 'company', 80) || null, need(b, 'details', 1500)]); res.redirect('/bulk?ok=1');
}));
r.get('/p/:slug', wrap(async (req, res) => {
  const c = await common(); const pg = await db.one('SELECT * FROM pages WHERE slug=$1 AND visible', [req.params.slug]);
  if (!pg) return res.status(404).send(V.layout({ ...c, title: 'غير موجود', body: '<div class="w page"><h1>الصفحة غير موجودة</h1></div>' }));
  let extra = '';
  if (pg.slug === 'faq') { const f = await db.q('SELECT * FROM faqs WHERE visible ORDER BY position,id'); extra = `<div class="faq">${f.map((x) => `<details><summary>${h(x.q)}</summary><p>${h(x.a).replace(/\n/g, '<br>')}</p></details>`).join('')}</div>`; }
  if (pg.slug === 'contact') extra = `<div class="row"><a class="btn" href="tel:${h(c.s.phone)}">اتصل: ${h(c.s.phone)}</a><a class="btn g" target="_blank" href="${U.waLink(c.s)}">واتساب</a></div>`;
  res.send(V.layout({ ...c, title: pg.title, body: `<div class="w page"><h1>${h(pg.title)}</h1><div class="prose">${h(pg.body).replace(/\n/g, '<br>')}</div>${extra}</div>` }));
}));
r.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /checkout\nDisallow: /cart\nDisallow: /order/\nSitemap: ${origin(req)}/sitemap.xml\n`));
r.get('/sitemap.xml', wrap(async (req, res) => {
  const o = origin(req); const ps = await db.q(`SELECT slug,updated_at FROM products p WHERE ${PUB}`); const cats = await db.q('SELECT slug FROM categories WHERE visible'); const pg = await db.q('SELECT slug FROM pages WHERE visible');
  const u = [['/', ''], ['/products', ''], ['/bulk', ''], ['/track', '']].concat(cats.map((c) => ['/products?cat=' + c.slug, ''])).concat(pg.map((p) => ['/p/' + p.slug, ''])).concat(ps.map((p) => ['/product/' + p.slug, new Date(p.updated_at).toISOString().slice(0, 10)]));
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u.map(([l, m]) => `<url><loc>${h(o + l)}</loc>${m ? `<lastmod>${m}</lastmod>` : ''}</url>`).join('')}</urlset>`);
}));
module.exports = { router: r, common, origin, wrap };
