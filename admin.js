const express = require('express');
const multer = require('multer');
const { stringify } = require('csv-stringify/sync');
const { parse } = require('csv-parse/sync');
const ExcelJS = require('exceljs');
const db = require('./db');
const U = require('./util');
const { h, money } = U;
const { wrap, origin } = require('./store');
const r = express.Router();
const up = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 12 } });
const form = express.urlencoded({ extended: false, limit: '2mb' });
const PERMS = { products: 'المنتجات والمخزون', orders: 'الطلبات', pii: 'بيانات العملاء (أرقام وعناوين)', content: 'محتوى الموقع', settings: 'الإعدادات والشحن والدفع', users: 'المستخدمين والنسخ الاحتياطي' };
const secure = () => process.env.NODE_ENV === 'production' || !!process.env.RAILWAY_ENVIRONMENT;
function cookie(req, n) { const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(n + '=')); return m ? decodeURIComponent(m.slice(n.length + 1)) : null; }
async function auth(req, res, next) {
  const t = cookie(req, 'kt_admin'); if (!t) return res.redirect('/admin/login');
  const x = await db.one('SELECT u.*, s.csrf FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires_at>now() AND u.active', [t]);
  if (!x) return res.redirect('/admin/login'); req.user = x; req.csrf = x.csrf; res.set('Cache-Control', 'no-store');
  if (req.method === 'POST' && !(req.is('multipart/form-data')) && req.body && req.body._csrf !== x.csrf) return res.status(403).send('رمز الأمان غير صحيح');
  next();
}
const can = (u, p) => u.role === 'owner' || (u.perms || []).includes(p);
const need = (p) => (req, res, next) => (can(req.user, p) ? next() : res.status(403).send(shell(req, 'غير مسموح', '<div class="err">ليس لديك صلاحية لهذه الصفحة.</div>')));
// multipart csrf: checked after multer inside handlers
const mcsrf = (req, res, next) => (req.body && req.body._csrf === req.csrf ? next() : res.status(403).send('رمز الأمان غير صحيح'));
const csrf = (req) => `<input type="hidden" name="_csrf" value="${h(req.csrf)}">`;
function shell(req, title, body, flash) {
  const u = req.user; const L = [['/admin', 'لوحة التحكم'], ['/admin/orders', 'الطلبات', 'orders'], ['/admin/products', 'المنتجات', 'products'], ['/admin/categories', 'الأقسام', 'products'], ['/admin/import', 'استيراد', 'products'], ['/admin/content', 'المحتوى', 'content'], ['/admin/coupons', 'الكوبونات', 'content'], ['/admin/settings', 'الإعدادات', 'settings'], ['/admin/shipping', 'الشحن', 'settings'], ['/admin/users', 'المستخدمين', 'users'], ['/admin/log', 'السجل', 'users']].filter((x) => !x[2] || can(u, x[2]));
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${h(title)} | لوحة التحكم</title><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;800&display=swap" rel="stylesheet"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/admin.css"></head><body class="adm">
<header class="ah"><b>⚙ لوحة تحكم </b><span>${h(u.name || u.email)}</span><a href="/" target="_blank">الموقع ↗</a><form method="post" action="/admin/logout" style="display:inline">${csrf(req)}<button class="btn sm l">خروج</button></form></header>
<nav class="an">${L.map(([u2, t]) => `<a href="${u2}"${req.path === u2.replace('/admin', '') || (u2 !== '/admin' && req.originalUrl.startsWith(u2)) ? ' class="on"' : ''}>${t}</a>`).join('')}</nav><div class="aw"><form onsubmit="return false" class="sf lk" autocomplete="off"><input type="search" data-live="/admin/lookup" placeholder="بحث سريع بكود المنتج..." aria-label="بحث"></form><h1>${h(title)}</h1>${flash ? `<div class="okb">${h(flash)}</div>` : ''}${body}</div><script src="/app.js"></script></body></html>`;
}
const flash = (res, to, msg) => res.redirect(to + (to.includes('?') ? '&' : '?') + 'm=' + encodeURIComponent(msg));
const page = (req, res, title, body) => res.send(shell(req, title, body, req.query.m));
const confirmJs = `onsubmit="return confirm('متأكد؟ العملية دي ممكن مترجعش.')"`;

// ---- login
r.get('/login', (req, res) => res.send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>دخول الإدارة</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/admin.css"></head><body class="adm"><div class="aw" style="max-width:380px;margin-top:40px"><h1>دخول لوحة التحكم</h1>${req.query.e ? '<div class="err">بيانات الدخول غير صحيحة</div>' : ''}<form method="post" class="box"><label>الإيميل</label><input name="email" type="email" required autocomplete="username"><label>كلمة المرور</label><input name="password" type="password" required autocomplete="current-password"><button class="btn block" style="margin-top:12px">دخول</button></form></div></body></html>`));
r.post('/login', form, U.limiter('login', 8, 900e3), wrap(async (req, res) => {
  const u = await db.one('SELECT * FROM users WHERE lower(email)=lower($1) AND active', [String(req.body.email || '').trim()]);
  if (!u || !U.checkPw(String(req.body.password || ''), u.pass_hash)) { await U.audit(null, 'login_failed', req.body.email); return res.redirect('/admin/login?e=1'); }
  const t = U.rid(32); await db.q("INSERT INTO sessions(token,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '12 hours')", [t, u.id, U.rid(16)]);
  await db.q('DELETE FROM sessions WHERE expires_at<now()');
  res.set('Set-Cookie', `kt_admin=${t}; HttpOnly; SameSite=Lax; Path=/admin; Max-Age=43200${secure() ? '; Secure' : ''}`); await U.audit(u, 'login', ''); res.redirect('/admin');
}));
r.post('/logout', form, wrap(async (req, res) => { const t = cookie(req, 'kt_admin'); if (t) await db.q('DELETE FROM sessions WHERE token=$1', [t]); res.set('Set-Cookie', 'kt_admin=; Path=/admin; Max-Age=0'); res.redirect('/admin/login'); }));
r.use(express.urlencoded({ extended: false, limit: '2mb' }));
r.use(auth);

// ---- dashboard
r.get('/', wrap(async (req, res) => {
  const o = can(req.user, 'orders');
  let body = '';
  if (o) {
    const st = await db.one(`SELECT count(*)::int total, coalesce(sum(total) FILTER (WHERE kind='order' AND status NOT IN ('cancelled','returned')),0) rev, count(*) FILTER (WHERE status IN ('new','awaiting'))::int pending, coalesce(avg(total) FILTER (WHERE kind='order' AND status NOT IN ('cancelled','returned')),0) avg FROM orders`);
    const top = await db.q(`SELECT i.sku, max(i.name) name, sum(i.qty)::int q FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.status NOT IN ('cancelled','returned') GROUP BY i.sku ORDER BY q DESC LIMIT 8`);
    const tc = await db.q(`SELECT coalesce(c.name_ar,'بدون قسم') n, sum(i.qty)::int q FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN products p ON p.id=i.product_id LEFT JOIN categories c ON c.id=p.category_id WHERE o.status NOT IN ('cancelled','returned') GROUP BY 1 ORDER BY q DESC LIMIT 6`);
    const nw = await db.q(`SELECT number,name,total,status,created_at,kind FROM orders WHERE status IN ('new','awaiting') ORDER BY created_at DESC LIMIT 8`);
    body += `<div class="stats"><div><b>${st.total}</b>إجمالي الطلبات</div><div><b>${st.pending}</b>طلبات تحتاج تأكيد</div><div><b>${money(st.rev)}</b>إجمالي المبيعات (غير الملغي)</div><div><b>${money(st.avg)}</b>متوسط قيمة الطلب</div></div>
${st.pending ? `<div class="note">🔔 عندك ${st.pending} طلب/حجز جديد في انتظار المراجعة. <a href="/admin/orders?status=new">افتحهم</a></div>` : ''}
<div class="box"><h2>أحدث الطلبات الجديدة</h2><table class="t">${nw.map((x) => `<tr><td><a href="/admin/orders/${h(x.number)}">${h(x.number)}</a></td><td>${x.kind === 'reservation' ? 'حجز' : 'طلب'}</td><td>${h(x.name)}</td><td>${x.total == null ? '-' : money(x.total)}</td><td>${h(U.STATUSES[x.status])}</td></tr>`).join('') || '<tr><td>لا يوجد</td></tr>'}</table></div>
<div class="box"><h2>الأكثر طلباً</h2><table class="t">${top.map((x) => `<tr><td><bdi>${h(x.sku)}</bdi></td><td>${h(x.name)}</td><td>${x.q}</td></tr>`).join('') || '<tr><td>لا توجد بيانات بعد</td></tr>'}</table><h2 style="margin-top:14px">أكثر الأقسام طلباً</h2><table class="t">${tc.map((x) => `<tr><td>${h(x.n)}</td><td>${x.q}</td></tr>`).join('') || '<tr><td>لا توجد بيانات بعد</td></tr>'}</table><p style="color:#777;font-size:13px">تتبع التحويلات (Conversion) يحتاج ربط GA4 أو Meta Pixel من الإعدادات.</p></div>`;
  }
  if (can(req.user, 'products')) {
    const pc = await db.one(`SELECT count(*)::int n, count(*) FILTER (WHERE status='published')::int pub, count(*) FILTER (WHERE needs_review)::int rev, count(*) FILTER (WHERE price IS NULL)::int np FROM products WHERE status<>'archived'`);
    body += `<div class="box"><h2>المنتجات</h2><p>${pc.n} منتج، منشور منها ${pc.pub}. تحتاج مراجعة: <a href="/admin/products?review=1">${pc.rev}</a>. بدون سعر: ${pc.np}.</p></div>`;
  }
  page(req, res, 'لوحة التحكم', body);
}));

// ---- categories
r.get('/categories', need('products'), wrap(async (req, res) => {
  const cs = await db.q('SELECT c.*, (SELECT count(*)::int FROM products p WHERE p.category_id=c.id) n FROM categories c ORDER BY position,id');
  page(req, res, 'الأقسام', `<form method="post" action="/admin/categories" class="box row">${csrf(req)}<input name="name_ar" placeholder="اسم القسم بالعربي" required style="width:200px"><input name="name_en" placeholder="English" style="width:160px"><select name="parent_id" style="width:160px"><option value="">قسم رئيسي</option>${cs.filter((c) => !c.parent_id).map((c) => `<option value="${c.id}">${h(c.name_ar)}</option>`).join('')}</select><button class="btn">إضافة</button></form>
<table class="t box">${cs.map((c) => `<tr><form method="post" action="/admin/categories/${c.id}">${csrf(req)}<td><input name="name_ar" value="${h(c.name_ar)}"></td><td><input name="name_en" value="${h(c.name_en || '')}"></td><td>${c.parent_id ? 'فرعي' : ''}</td><td><input name="position" value="${c.position}" style="width:60px"></td><td><label style="margin:0"><input type="checkbox" name="visible" value="1" style="width:auto" ${c.visible ? 'checked' : ''}> ظاهر</label></td><td>${c.n} منتج</td><td><button class="btn sm">حفظ</button></td></form><td><form method="post" action="/admin/categories/${c.id}/delete" ${confirmJs}>${csrf(req)}<button class="btn sm d">حذف</button></form></td></tr>`).join('')}</table>`);
}));
r.post('/categories', need('products'), form, wrap(async (req, res) => {
  const b = req.body; let slug = U.slugify(b.name_en || b.name_ar); if (await db.one('SELECT 1 FROM categories WHERE slug=$1', [slug])) slug += '-' + U.rid(2);
  await db.q('INSERT INTO categories(name_ar,name_en,slug,parent_id) VALUES($1,$2,$3,$4)', [b.name_ar, b.name_en || null, slug, b.parent_id || null]); await U.audit(req.user, 'category_add', b.name_ar); flash(res, '/admin/categories', 'تمت الإضافة');
}));
r.post('/categories/:id', need('products'), form, wrap(async (req, res) => { const b = req.body; await db.q('UPDATE categories SET name_ar=$1,name_en=$2,position=$3,visible=$4 WHERE id=$5', [b.name_ar, b.name_en || null, +b.position || 0, b.visible === '1', +req.params.id]); await U.audit(req.user, 'category_edit', b.name_ar); flash(res, '/admin/categories', 'تم الحفظ'); }));
r.post('/categories/:id/delete', need('products'), form, wrap(async (req, res) => { await db.q('UPDATE products SET category_id=NULL WHERE category_id=$1', [+req.params.id]); await db.q('UPDATE categories SET parent_id=NULL WHERE parent_id=$1', [+req.params.id]); await db.q('DELETE FROM categories WHERE id=$1', [+req.params.id]); await U.audit(req.user, 'category_delete', req.params.id); flash(res, '/admin/categories', 'تم الحذف'); }));

// ---- products
const AV = { confirm: 'تأكيد التوفر قبل الشحن', in_stock: 'متوفر', out: 'غير متوفر' };
r.get('/lookup', need('products'), wrap(async (req, res) => {
  const q = U.digitsAr(String(req.query.q || '')).trim().slice(0, 40).replace(/[%_]/g, ''); if (q.length < 1) return res.json([]);
  const ps = await db.q('SELECT id,sku,name_ar,size_text,price,wholesale,status,needs_review FROM products WHERE sku ILIKE $1 OR name_ar ILIKE $2 ORDER BY (lower(sku)=lower($3)) DESC, sku LIMIT 10', [q + '%', '%' + q + '%', q]);
  res.json(ps.map((p) => ({ sku: p.sku, name: p.name_ar || p.sku, size: p.size_text || '', price: p.price == null ? null : money(p.price), av: ({ draft: 'مسودة', published: 'منشور', archived: 'مؤرشف' }[p.status] || '') + (p.needs_review ? ' • تحتاج مراجعة' : ''), url: '/admin/products/' + p.id })));
}));
r.get('/products', need('products'), wrap(async (req, res) => {
  const Q = req.query; const w = ['1=1']; const p = [];
  if (Q.q) { p.push('%' + Q.q + '%'); w.push(`(sku ILIKE $1 OR name_ar ILIKE $1 OR name_en ILIKE $1)`); }
  w.push(Q.status ? (p.push(Q.status), `status=$${p.length}`) : "status<>'archived'"); if (Q.review) w.push('needs_review');
  if (Q.cat) { p.push(+Q.cat); w.push(`category_id=$${p.length}`); } if (Q.noprice) w.push('price IS NULL');
  const page_ = Math.max(1, +Q.page || 1); const tot = (await db.one(`SELECT count(*)::int n FROM products WHERE ${w.join(' AND ')}`, p)).n;
  const ps = await db.q(`SELECT id,sku,name_ar,price,wholesale,status,needs_review,availability,category_id FROM products WHERE ${w.join(' AND ')} ORDER BY sku LIMIT 50 OFFSET ${(page_ - 1) * 50}`, p);
  const cats = await db.q('SELECT id,name_ar FROM categories ORDER BY position,id');
  const qs = (n) => '?' + new URLSearchParams({ ...Q, page: n });
  page(req, res, `المنتجات (${tot})`, `<div class="row"><a class="btn" href="/admin/products/new">+ منتج جديد</a><a class="btn l" href="/admin/import">استيراد</a><a class="btn l" href="/admin/products/export.csv">تصدير CSV</a><a class="btn l" href="/admin/products/export.xlsx">تصدير Excel</a></div>
<form class="box row" method="get"><input name="q" value="${h(Q.q || '')}" placeholder="بحث بالكود أو الاسم" style="width:220px"><select name="status" style="width:150px"><option value="">كل (غير المؤرشف)</option>${['draft', 'published', 'archived'].map((s) => `<option value="${s}"${Q.status === s ? ' selected' : ''}>${{ draft: 'مسودة', published: 'منشور', archived: 'مؤرشف' }[s]}</option>`).join('')}</select><select name="cat" style="width:160px"><option value="">كل الأقسام</option>${cats.map((c) => `<option value="${c.id}"${+Q.cat === c.id ? ' selected' : ''}>${h(c.name_ar)}</option>`).join('')}</select><label style="margin:0"><input type="checkbox" name="review" value="1" style="width:auto" ${Q.review ? 'checked' : ''}> تحتاج مراجعة</label><label style="margin:0"><input type="checkbox" name="noprice" value="1" style="width:auto" ${Q.noprice ? 'checked' : ''}> بدون سعر</label><button class="btn">بحث</button></form>
<form method="post" action="/admin/products/bulk" ${confirmJs}>${csrf(req)}<div class="box row" style="align-items:end"><select name="op" style="width:210px"><option value="publish">نشر المحدد</option><option value="draft">تحويل لمسودة</option><option value="archive">أرشفة</option><option value="reviewed">إزالة علامة "تحتاج مراجعة" (اعتماد)</option><option value="delete">حذف نهائي</option><option value="pct">تعديل السعر بنسبة %</option><option value="fixed">تعديل السعر بمبلغ ثابت</option><option value="avail_in">تحديد "متوفر"</option><option value="avail_confirm">تحديد "تأكيد التوفر"</option><option value="avail_out">تحديد "غير متوفر"</option></select><input name="amount" placeholder="القيمة (للسعر)" style="width:140px"><button class="btn d">تنفيذ على المحدد</button></div>
<div style="overflow:auto"><table class="t box"><tr><th><input type="checkbox" onclick="document.querySelectorAll('.ck').forEach(c=>c.checked=this.checked)" style="width:auto"></th><th>الكود</th><th>الاسم</th><th>جملة</th><th>السعر</th><th>التوفر</th><th>الحالة</th><th></th></tr>${ps.map((x) => `<tr><td><input class="ck" type="checkbox" name="ids" value="${x.id}" style="width:auto"></td><td><bdi>${h(x.sku)}</bdi></td><td>${h(x.name_ar || '')}${x.needs_review ? ' <b style="color:#b00">⚑ مراجعة</b>' : ''}</td><td>${x.wholesale == null ? '-' : x.wholesale}</td><td>${x.price == null ? '<i>بدون</i>' : x.price}</td><td>${AV[x.availability || 'confirm']}</td><td>${{ draft: 'مسودة', published: 'منشور', archived: 'مؤرشف' }[x.status]}</td><td><a class="btn sm l" href="/admin/products/${x.id}">تعديل</a></td></tr>`).join('')}</table></div></form>
<div class="pg">${Array.from({ length: Math.ceil(tot / 50) }, (_, i) => i + 1).slice(Math.max(0, page_ - 4), page_ + 3).map((n) => (n === page_ ? `<b>${n}</b>` : `<a href="${qs(n)}">${n}</a>`)).join('')}</div>`);
}));
async function setPrice(user, p, field, val) {
  const old = p[field]; if (String(old ?? '') === String(val ?? '')) return;
  await db.q('INSERT INTO price_history(product_id,sku,field,old_value,new_value,by_user) VALUES($1,$2,$3,$4,$5,$6)', [p.id, p.sku, field, old == null ? null : String(old), val == null ? null : String(val), user.email]);
}
r.post('/products/bulk', need('products'), form, wrap(async (req, res) => {
  const ids = [].concat(req.body.ids || []).map(Number).filter(Boolean); if (!ids.length) return flash(res, '/admin/products', 'لم تحدد منتجات'); const op = req.body.op; const amt = parseFloat(U.digitsAr(req.body.amount));
  if (op === 'delete') { await db.q('DELETE FROM product_images WHERE product_id = ANY($1::int[])', [ids]); await db.q('DELETE FROM products WHERE id = ANY($1::int[])', [ids]); }
  else if (['publish', 'draft', 'archive'].includes(op)) {
    if (op === 'publish') { const bad = await db.q("SELECT sku FROM products WHERE id = ANY($1::int[]) AND needs_review", [ids]); if (bad.length) return flash(res, '/admin/products', `لا يمكن نشر منتجات محددة عليها علامة "تحتاج مراجعة" (${bad.slice(0, 3).map((b) => b.sku).join(', ')}...). راجعها أولاً.`); }
    await db.q('UPDATE products SET status=$1, updated_at=now() WHERE id = ANY($2::int[])', [{ publish: 'published', draft: 'draft', archive: 'archived' }[op], ids]);
  } else if (op === 'reviewed') await db.q('UPDATE products SET needs_review=false, review_note=NULL, updated_at=now() WHERE id = ANY($1::int[])', [ids]);
  else if (op.startsWith('avail_')) await db.q('UPDATE products SET availability=$1, updated_at=now() WHERE id = ANY($2::int[])', [op.slice(6), ids]);
  else if (op === 'pct' || op === 'fixed') {
    if (!isFinite(amt)) return flash(res, '/admin/products', 'اكتب القيمة');
    for (const p of await db.q('SELECT id,sku,price FROM products WHERE id = ANY($1::int[]) AND price IS NOT NULL', [ids])) { const n = Math.max(0, Math.round((op === 'pct' ? Number(p.price) * (1 + amt / 100) : Number(p.price) + amt) * 100) / 100); await setPrice(req.user, p, 'price', n); await db.q('UPDATE products SET price=$1, updated_at=now() WHERE id=$2', [n, p.id]); }
  }
  await U.audit(req.user, 'products_bulk_' + op, ids.length + ' items ' + (req.body.amount || '')); flash(res, '/admin/products', 'تم التنفيذ');
}));
async function exportRows() { return db.q(`SELECT p.sku,p.name_ar,p.name_en,c.name_ar category,p.size_text size,p.pack,p.wholesale,p.price,p.sale_price,p.availability,p.stock_qty,p.status,p.needs_review,p.catalog_page,p.desc_ar,p.weight,p.dimensions FROM products p LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.sku`); }
r.get('/products/export.csv', need('products'), wrap(async (req, res) => { const rows = await exportRows(); await U.audit(req.user, 'export_products', ''); res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename=products.csv').send('\ufeff' + stringify(rows, { header: true })); }));
r.get('/products/export.xlsx', need('products'), wrap(async (req, res) => { const rows = await exportRows(); const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('products'); if (rows.length) { ws.columns = Object.keys(rows[0]).map((k) => ({ header: k, key: k, width: 18 })); rows.forEach((x) => ws.addRow(x)); } res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', 'attachment; filename=products.xlsx'); await wb.xlsx.write(res); res.end(); }));
const FIELDS = (p, cats, req, allp) => {
  const sp = (p.specs || []).map((x) => `${x.k}: ${x.v}`).join('\n'); const vr = (p.variants || []).map((v) => (typeof v === 'string' ? v : v.label)).join('\n');
  const inp = (n, l, v, extra = '') => `<div><label>${l}</label><input name="${n}" value="${h(v ?? '')}" ${extra}></div>`;
  return `<form method="post" enctype="multipart/form-data" action="/admin/products/${p.id || 'new'}?_csrf=${h(req.csrf)}" class="box">${csrf(req)}
<div class="fg2">${inp('sku', 'كود المنتج (SKU) *', p.sku, 'required')}${inp('name_ar', 'الاسم بالعربي', p.name_ar)}${inp('name_en', 'الاسم بالإنجليزي', p.name_en)}
<div><label>القسم</label><select name="category_id"><option value="">بدون</option>${cats.map((c) => `<option value="${c.id}"${c.id === p.category_id ? ' selected' : ''}>${c.parent_id ? '— ' : ''}${h(c.name_ar)}</option>`).join('')}</select></div>
${inp('tool_type', 'نوع الأداة', p.tool_type)}${inp('brand', 'الماركة', p.brand || '')}${inp('size_text', 'المقاس / التفاصيل', p.size_text)}${inp('pack', 'العبوة', p.pack)}
${inp('wholesale', 'سعر الجملة (للمتجر فقط)', p.wholesale, 'inputmode="decimal"')}${inp('price', 'سعر البيع (جنيه) — فاضي = استفسر عن السعر', p.price, 'inputmode="decimal"')}${inp('sale_price', 'سعر العرض (اختياري)', p.sale_price, 'inputmode="decimal"')}
<div><label>عرض السعر للزبائن</label><select name="show_price"><option value="1"${p.show_price !== false ? ' selected' : ''}>إظهار</option><option value="0"${p.show_price === false ? ' selected' : ''}>إخفاء (استفسر عن السعر)</option></select></div>
<div><label>التوفر</label><select name="availability">${Object.entries(AV).map(([k, v]) => `<option value="${k}"${(p.availability || 'confirm') === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>${inp('stock_qty', 'كمية المخزون (اختياري)', p.stock_qty, 'inputmode="numeric"')}${inp('unavailable_msg', 'رسالة عدم التوفر (اختياري)', p.unavailable_msg)}
${inp('weight', 'الوزن', p.weight)}${inp('dimensions', 'الأبعاد', p.dimensions)}${inp('catalog_page', 'صفحة الكتالوج', p.catalog_page, 'inputmode="numeric"')}${inp('slug', 'رابط المنتج (URL)', p.slug)}${inp('seo_title', 'عنوان SEO', p.seo_title)}${inp('seo_desc', 'وصف SEO', p.seo_desc)}</div>
<label>الوصف بالعربي</label><textarea name="desc_ar" rows="4">${h(p.desc_ar || '')}</textarea><label>الوصف بالإنجليزي</label><textarea name="desc_en" rows="3">${h(p.desc_en || '')}</textarea>
<label>المواصفات (سطر لكل خاصية بالشكل: الاسم: القيمة)</label><textarea name="specs" rows="5">${h(sp)}</textarea><label>المقاسات / الموديلات المتاحة (سطر لكل واحد)</label><textarea name="variants" rows="3">${h(vr)}</textarea>
<label>أكواد منتجات مرتبطة (مفصولة بفاصلة)</label><input name="related" value="${h(allp || '')}">
<div class="row" style="margin-top:10px"><label style="margin:0"><input type="checkbox" name="featured" value="1" style="width:auto" ${p.featured ? 'checked' : ''}> مميز</label><label style="margin:0"><input type="checkbox" name="is_new" value="1" style="width:auto" ${p.is_new ? 'checked' : ''}> جديد</label><label style="margin:0"><input type="checkbox" name="recommended" value="1" style="width:auto" ${p.recommended ? 'checked' : ''}> مقترح</label><label style="margin:0"><input type="checkbox" name="needs_review" value="1" style="width:auto" ${p.needs_review ? 'checked' : ''}> يحتاج مراجعة</label></div>
${inp('review_note', 'ملاحظة المراجعة', p.review_note)}<div><label>الحالة</label><select name="status">${[['draft', 'مسودة (مخفي)'], ['published', 'منشور'], ['archived', 'مؤرشف']].map(([k, v]) => `<option value="${k}"${p.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
<label>رفع صور (حتى 12، JPG/PNG/WebP، 8MB للصورة)</label><input type="file" name="images" multiple accept="image/*"><div class="row" style="margin-top:14px"><button class="btn">حفظ</button><a class="btn l" href="/admin/products">إلغاء</a>${p.id ? `<a class="btn l" target="_blank" href="/product/${h(p.slug)}">معاينة</a>` : ''}</div></form>`;
};
r.get('/products/new', need('products'), wrap(async (req, res) => { const cats = await db.q('SELECT * FROM categories ORDER BY position,id'); page(req, res, 'منتج جديد', FIELDS({ status: 'draft', needs_review: false }, cats, req)); }));
r.get('/products/:id', need('products'), wrap(async (req, res) => {
  const p = await db.one('SELECT * FROM products WHERE id=$1', [+req.params.id]); if (!p) return res.redirect('/admin/products');
  const cats = await db.q('SELECT * FROM categories ORDER BY position,id'); const imgs = await db.q('SELECT id,is_main FROM product_images WHERE product_id=$1 ORDER BY is_main DESC,position,id', [p.id]);
  const rel = (p.related || []).length ? (await db.q('SELECT sku FROM products WHERE id = ANY($1::int[])', [p.related.map(Number)])).map((x) => x.sku).join(', ') : '';
  const hist = await db.q('SELECT * FROM price_history WHERE product_id=$1 ORDER BY at DESC LIMIT 15', [p.id]);
  page(req, res, `تعديل: ${p.sku}`, `${FIELDS(p, cats, req, rel)}<div class="box"><h2>الصور</h2><div class="row">${imgs.map((i) => `<div style="width:130px;text-align:center"><img src="/img/${i.id}" style="width:120px;height:120px;object-fit:contain;border:2px solid ${i.is_main ? 'var(--red)' : '#ddd'}"><form method="post" action="/admin/products/${p.id}/img/${i.id}">${csrf(req)}<button name="a" value="main" class="btn sm l">رئيسية</button> <button name="a" value="up" class="btn sm l">◀</button> <button name="a" value="del" class="btn sm d" ${confirmJs}>حذف</button></form></div>`).join('') || 'لا توجد صور'}</div></div>
<div class="row"><form method="post" action="/admin/products/${p.id}/duplicate">${csrf(req)}<button class="btn l">نسخ المنتج</button></form><form method="post" action="/admin/products/${p.id}/delete" ${confirmJs}>${csrf(req)}<button class="btn d">حذف نهائي</button></form></div>
<div class="box"><h2>سجل الأسعار</h2><table class="t">${hist.map((x) => `<tr><td>${new Date(x.at).toLocaleString('ar-EG')}</td><td>${h(x.field)}</td><td>${h(x.old_value ?? '-')} ← ${h(x.new_value ?? '-')}</td><td>${h(x.by_user)}</td></tr>`).join('') || '<tr><td>لا يوجد</td></tr>'}</table></div>`);
}));
const num = (v) => { const n = parseFloat(U.digitsAr(v)); return isFinite(n) ? n : null; };
r.post('/products/:id', need('products'), up.array('images', 12), mcsrf, wrap(async (req, res) => {
  const b = req.body; const isNew = req.params.id === 'new'; const old = isNew ? {} : await db.one('SELECT * FROM products WHERE id=$1', [+req.params.id]);
  const sku = String(b.sku || '').trim(); if (!sku) return flash(res, '/admin/products', 'الكود مطلوب');
  let slug = U.slugify(b.slug || sku); const clash = await db.one('SELECT id FROM products WHERE (slug=$1 OR sku=$2) AND id<>$3', [slug, sku, old.id || 0]);
  if (clash) { if ((await db.one('SELECT 1 FROM products WHERE sku=$1 AND id<>$2', [sku, old.id || 0]))) return flash(res, old.id ? '/admin/products/' + old.id : '/admin/products', 'الكود مستخدم لمنتج آخر'); slug += '-' + U.rid(2); }
  const specs = String(b.specs || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf(':'); return i < 0 ? { k: l, v: '' } : { k: l.slice(0, i).trim(), v: l.slice(i + 1).trim() }; });
  const variants = String(b.variants || '').split('\n').map((l) => l.trim()).filter(Boolean).map((label) => ({ label }));
  const relSkus = String(b.related || '').split(/[,،\n]/).map((x) => x.trim()).filter(Boolean); const relIds = relSkus.length ? (await db.q('SELECT id FROM products WHERE sku = ANY($1::text[])', [relSkus])).map((x) => x.id) : [];
  let status = b.status || 'draft'; const nr = b.needs_review === '1'; if (status === 'published' && nr) status = 'draft';
  const vals = [sku, slug, b.name_ar || null, b.name_en || null, +b.category_id || null, b.brand || '', b.tool_type || null, b.desc_ar || null, b.desc_en || null, JSON.stringify(specs), JSON.stringify(variants), b.pack || null, b.size_text || null, num(b.wholesale), num(b.price), num(b.sale_price), b.show_price !== '0', num(b.stock_qty), b.availability || 'confirm', b.unavailable_msg || null, b.weight || null, b.dimensions || null, +b.catalog_page || null, status, nr, b.review_note || null, b.featured === '1', b.is_new === '1', b.recommended === '1', b.seo_title || null, b.seo_desc || null, JSON.stringify(relIds)];
  const cols = ['sku', 'slug', 'name_ar', 'name_en', 'category_id', 'brand', 'tool_type', 'desc_ar', 'desc_en', 'specs', 'variants', 'pack', 'size_text', 'wholesale', 'price', 'sale_price', 'show_price', 'stock_qty', 'availability', 'unavailable_msg', 'weight', 'dimensions', 'catalog_page', 'status', 'needs_review', 'review_note', 'featured', 'is_new', 'recommended', 'seo_title', 'seo_desc', 'related'];
  let id;
  if (isNew) { const x = await db.one(`INSERT INTO products(${cols.join(',')},source) VALUES(${cols.map((_, i) => '$' + (i + 1)).join(',')},'manual') RETURNING id`, vals); id = x.id; }
  else { id = old.id; for (const f of ['price', 'sale_price', 'wholesale', 'stock_qty', 'availability']) await setPrice(req.user, old, f, vals[cols.indexOf(f)]); await db.q(`UPDATE products SET ${cols.map((c, i) => `${c}=$${i + 1}`).join(',')}, updated_at=now() WHERE id=$${cols.length + 1}`, [...vals, id]); }
  let pos = (await db.one('SELECT coalesce(max(position),0)+1 n FROM product_images WHERE product_id=$1', [id])).n; let bad = 0;
  for (const f of req.files || []) { const m = U.sniffImage(f.buffer); if (!m) { bad++; continue; } const hasMain = await db.one('SELECT 1 FROM product_images WHERE product_id=$1 AND is_main', [id]); await db.q('INSERT INTO product_images(product_id,mime,data,position,is_main) VALUES($1,$2,$3,$4,$5)', [id, m, f.buffer, pos++, !hasMain]); }
  await U.audit(req.user, isNew ? 'product_create' : 'product_edit', sku); flash(res, '/admin/products/' + id, 'تم الحفظ' + (status !== (b.status || 'draft') ? ' (المنتج عليه علامة مراجعة فتم حفظه كمسودة)' : '') + (bad ? ` — ${bad} ملف تم رفضه (مش صورة صالحة)` : ''));
}));
r.post('/products/:id/img/:iid', need('products'), form, wrap(async (req, res) => {
  const id = +req.params.id, iid = +req.params.iid, a = req.body.a;
  if (a === 'del') await db.q('DELETE FROM product_images WHERE id=$1 AND product_id=$2', [iid, id]);
  else if (a === 'main') { await db.q('UPDATE product_images SET is_main=(id=$1) WHERE product_id=$2', [iid, id]); }
  else if (a === 'up') await db.q('UPDATE product_images SET position=position-1 WHERE id=$1 AND product_id=$2', [iid, id]);
  await U.audit(req.user, 'product_image_' + a, id); res.redirect('/admin/products/' + id);
}));
r.post('/products/:id/duplicate', need('products'), form, wrap(async (req, res) => {
  const p = await db.one('SELECT * FROM products WHERE id=$1', [+req.params.id]); const sku = p.sku + '-COPY-' + U.rid(2);
  const x = await db.one(`INSERT INTO products(sku,slug,name_ar,name_en,category_id,brand,tool_type,desc_ar,desc_en,specs,variants,pack,size_text,price,show_price,availability,status,needs_review,source) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'draft',true,'duplicate') RETURNING id`, [sku, U.slugify(sku), p.name_ar, p.name_en, p.category_id, p.brand, p.tool_type, p.desc_ar, p.desc_en, JSON.stringify(p.specs), JSON.stringify(p.variants), p.pack, p.size_text, p.price, p.show_price, p.availability]);
  await U.audit(req.user, 'product_duplicate', p.sku); flash(res, '/admin/products/' + x.id, 'تم النسخ. غيّر الكود قبل النشر.');
}));
r.post('/products/:id/delete', need('products'), form, wrap(async (req, res) => { const p = await db.one('SELECT sku FROM products WHERE id=$1', [+req.params.id]); await db.q('DELETE FROM product_images WHERE product_id=$1', [+req.params.id]); await db.q('DELETE FROM products WHERE id=$1', [+req.params.id]); await U.audit(req.user, 'product_delete', p && p.sku); flash(res, '/admin/products', 'تم الحذف'); }));

// ---- import (CSV / Excel, with preview)
const ALIAS = { sku: ['sku', 'code', 'كود', 'كود الصنف', 'كود المنتج', 'product code', 'item code'], name_ar: ['name_ar', 'arabic name', 'الاسم', 'اسم عربي', 'بيان الصنف', 'الاسم بالعربي', 'description'], name_en: ['name_en', 'english name', 'name', 'اسم انجليزي', 'الاسم بالانجليزي'], price: ['price', 'السعر', 'سعر البيع', 'selling price'], wholesale: ['wholesale', 'السعر التجارى', 'السعر التجاري', 'trade price', 'cost', 'جملة'], size_text: ['size', 'المقاس', 'size_text'], pack: ['pack', 'العبوة', 'unit'], category: ['category', 'القسم', 'الفئة'], catalog_page: ['page', 'catalog_page', 'صفحة الكتالوج', 'صفحة'], desc_ar: ['desc_ar', 'الوصف', 'description_ar'], weight: ['weight', 'الوزن'], dimensions: ['dimensions', 'الأبعاد'], stock_qty: ['stock', 'stock_qty', 'المخزون', 'الكمية'] };
function mapRow(raw) {
  const out = {}; const lk = {}; for (const k of Object.keys(raw)) lk[String(k).trim().toLowerCase()] = raw[k];
  for (const [f, al] of Object.entries(ALIAS)) for (const a of al) if (lk[a.toLowerCase()] != null && String(lk[a.toLowerCase()]).trim() !== '') { out[f] = String(lk[a.toLowerCase()]).trim(); break; }
  return out;
}
r.get('/import', need('products'), wrap(async (req, res) => {
  const bs = await db.q('SELECT b.*, (SELECT count(*)::int FROM import_rows WHERE batch_id=b.id) n FROM import_batches b ORDER BY id DESC LIMIT 8');
  const s = await U.settings();
  page(req, res, 'استيراد المنتجات', `<div class="box"><p>ارفع ملف CSV أو Excel. الأعمدة المعروفة: كود/sku، الاسم، name_en، السعر، السعر التجاري (جملة)، المقاس، العبوة، القسم، صفحة الكتالوج. هيظهر لك معاينة بالمشاكل والمكرر قبل أي نشر. المنتجات المستوردة بتتسجل <b>مسودة + تحتاج مراجعة</b> ومش بتتنشر تلقائياً.</p>
<form method="post" enctype="multipart/form-data" action="/admin/import?_csrf=${h(req.csrf)}">${csrf(req)}<input type="file" name="file" accept=".csv,.xlsx" required><label><input type="checkbox" name="is_wholesale" value="1" style="width:auto" checked> الأسعار في الملف = سعر جملة (يتطبق عليها هامش الربح ${h(s.markup_pct)}% كسعر بيع)</label><button class="btn" style="margin-top:10px">رفع ومعاينة</button></form></div>
<div class="box"><h2>آخر عمليات الاستيراد</h2><table class="t">${bs.map((b) => `<tr><td>${h(b.filename)}</td><td>${b.n} صف</td><td>${h(b.status)}</td><td><a href="/admin/import/${b.id}">فتح</a></td></tr>`).join('') || '<tr><td>لا يوجد</td></tr>'}</table></div>`);
}));
r.post('/import', need('products'), up.single('file'), mcsrf, wrap(async (req, res) => {
  if (!req.file) return flash(res, '/admin/import', 'اختار ملف'); let rows = [];
  try {
    if (/\.xlsx$/i.test(req.file.originalname)) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(req.file.buffer); const ws = wb.worksheets[0]; const hd = []; ws.getRow(1).eachCell((c, i) => { hd[i] = String(c.value && c.value.text || c.value || '').trim(); }); ws.eachRow((row, n) => { if (n === 1) return; const o = {}; row.eachCell((c, i) => { if (hd[i]) o[hd[i]] = c.value && c.value.text || (c.value && c.value.result) || c.value; }); rows.push(o); }); }
    else rows = parse(req.file.buffer.toString('utf8').replace(/^\ufeff/, ''), { columns: true, skip_empty_lines: true, relax_column_count: true, bom: true });
  } catch (e) { return flash(res, '/admin/import', 'تعذر قراءة الملف: ' + e.message.slice(0, 80)); }
  if (rows.length > 5000) return flash(res, '/admin/import', 'الملف كبير (أقصى 5000 صف)');
  const s = await U.settings(); const wh = req.body.is_wholesale === '1'; const m = Number(s.markup_pct) || 0;
  const b = await db.one("INSERT INTO import_batches(filename,by_user) VALUES($1,$2) RETURNING id", [req.file.originalname.slice(0, 80), req.user.email]);
  const seen = new Set(); const exist = new Set((await db.q('SELECT sku FROM products')).map((x) => x.sku.toLowerCase())); let n = 0;
  for (const raw of rows) {
    n++; const d = mapRow(raw); const pr = []; if (d.sku) d.sku = U.digitsAr(d.sku).replace(/\s+/g, '').trim();
    if (!d.sku) pr.push('الكود مفقود'); if (!d.name_ar && !d.name_en) pr.push('لا يوجد اسم');
    const pv = d.price != null ? num(d.price) : null; if (d.price != null && pv == null) pr.push('سعر غير صالح');
    if (pv == null && d.wholesale != null && num(d.wholesale) != null) { d.wholesale = num(d.wholesale); d.price = Math.round(d.wholesale * (1 + m / 100)); }
    else if (pv != null) { if (wh) { d.wholesale = pv; d.price = Math.round(pv * (1 + m / 100)); } else d.price = pv; if (pv <= 0) pr.push('السعر صفر أو سالب'); } else if (d.price != null) delete d.price;
    const dup = d.sku && (seen.has(d.sku.toLowerCase()) ? 'مكرر داخل الملف' : exist.has(d.sku.toLowerCase()) ? 'موجود بالفعل في المتجر' : null); if (d.sku) seen.add(d.sku.toLowerCase());
    if (dup) pr.push(dup);
    await db.q('INSERT INTO import_rows(batch_id,row_no,data,problems,is_dup,action) VALUES($1,$2,$3,$4,$5,$6)', [b.id, n, JSON.stringify(d), JSON.stringify(pr), !!dup, pr.some((p) => !/موجود|مكرر/.test(p)) ? 'skip' : dup ? (/موجود/.test(dup) ? 'update' : 'skip') : 'create']);
  }
  await U.audit(req.user, 'import_preview', req.file.originalname + ' rows=' + n); res.redirect('/admin/import/' + b.id);
}));
r.get('/import/:id', need('products'), wrap(async (req, res) => {
  const b = await db.one('SELECT * FROM import_batches WHERE id=$1', [+req.params.id]); if (!b) return res.redirect('/admin/import');
  const rows = await db.q('SELECT * FROM import_rows WHERE batch_id=$1 ORDER BY row_no LIMIT 400', [b.id]); const cnt = await db.one("SELECT count(*)::int t, count(*) FILTER (WHERE action='create')::int c, count(*) FILTER (WHERE action='update')::int u, count(*) FILTER (WHERE action='skip')::int s FROM import_rows WHERE batch_id=$1", [b.id]);
  page(req, res, `معاينة الاستيراد: ${b.filename}`, `<div class="stats"><div><b>${cnt.c}</b>منتج جديد</div><div><b>${cnt.u}</b>تحديث (موجود بالفعل)</div><div><b>${cnt.s}</b>متخطى (مشاكل/مكرر)</div><div><b>${cnt.t}</b>إجمالي</div></div>
${b.status === 'preview' ? `<form method="post" action="/admin/import/${b.id}/commit" ${confirmJs}>${csrf(req)}<div class="note">الجديد هيتسجل <b>مسودة + تحتاج مراجعة</b>. التحديث بيغير السعر/الجملة/المقاس/العبوة فقط للأصناف الموجودة (ويتسجل في سجل الأسعار) ويحط عليها علامة مراجعة. مش هيتنشر حاجة تلقائياً.</div><button class="btn">تأكيد الاستيراد</button></form>` : `<div class="okb">تم تنفيذ هذا الاستيراد (${h(b.status)})</div>`}
<div style="overflow:auto"><table class="t box"><tr><th>#</th><th>الكود</th><th>الاسم</th><th>جملة</th><th>سعر البيع</th><th>المقاس</th><th>الإجراء</th><th>ملاحظات</th></tr>${rows.map((x) => `<tr style="${x.action === 'skip' ? 'background:#fff3f3' : ''}"><td>${x.row_no}</td><td><bdi>${h(x.data.sku || '')}</bdi></td><td>${h(x.data.name_ar || x.data.name_en || '')}</td><td>${h(x.data.wholesale ?? '')}</td><td>${h(x.data.price ?? '')}</td><td>${h(x.data.size_text || '')}</td><td>${{ create: 'إنشاء', update: 'تحديث', skip: 'تخطي' }[x.action]}</td><td>${(x.problems || []).map(h).join('، ')}</td></tr>`).join('')}</table></div>${cnt.t > 400 ? '<p>المعاينة تعرض أول 400 صف.</p>' : ''}`);
}));
r.post('/import/:id/commit', need('products'), form, wrap(async (req, res) => {
  const b = await db.one('SELECT * FROM import_batches WHERE id=$1 AND status=$2', [+req.params.id, 'preview']); if (!b) return res.redirect('/admin/import');
  const rows = await db.q("SELECT * FROM import_rows WHERE batch_id=$1 AND action<>'skip' ORDER BY row_no", [b.id]); let c = 0, u = 0;
  const catCache = {}; const getCat = async (n) => { if (!n) return null; if (catCache[n] !== undefined) return catCache[n]; let x = await db.one('SELECT id FROM categories WHERE name_ar=$1', [n]); if (!x) { let slug = U.slugify(n); if (await db.one('SELECT 1 FROM categories WHERE slug=$1', [slug])) slug += '-' + U.rid(2); x = await db.one('INSERT INTO categories(name_ar,slug) VALUES($1,$2) RETURNING id', [n, slug]); } return (catCache[n] = x.id); };
  for (const x of rows) {
    const d = x.data;
    if (x.action === 'create') { let slug = U.slugify(d.sku); if (await db.one('SELECT 1 FROM products WHERE slug=$1', [slug])) slug += '-' + U.rid(2);
      await db.q(`INSERT INTO products(sku,slug,name_ar,name_en,category_id,size_text,pack,wholesale,price,catalog_page,desc_ar,weight,dimensions,stock_qty,status,needs_review,review_note,source) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'draft',true,$15,$16)`, [d.sku, slug, d.name_ar || null, d.name_en || null, await getCat(d.category), d.size_text || null, d.pack || null, d.wholesale ?? null, d.price ?? null, +d.catalog_page || null, d.desc_ar || null, d.weight || null, d.dimensions || null, d.stock_qty ? parseInt(d.stock_qty) : null, 'مستورد من ' + b.filename + ' - يحتاج مراجعة قبل النشر', 'import:' + b.filename]); c++; }
    else { const p = await db.one('SELECT * FROM products WHERE lower(sku)=lower($1)', [d.sku]); if (!p) continue; for (const f of ['price', 'wholesale']) if (d[f] != null) await setPrice(req.user, p, f, d[f]);
      await db.q('UPDATE products SET price=coalesce($1,price), wholesale=coalesce($2,wholesale), size_text=coalesce($3,size_text), pack=coalesce($4,pack), needs_review=true, review_note=$5, updated_at=now() WHERE id=$6', [d.price ?? null, d.wholesale ?? null, d.size_text || null, d.pack || null, 'تم تحديثه من ' + b.filename, p.id]); u++; }
  }
  await db.q("UPDATE import_batches SET status='done' WHERE id=$1", [b.id]); await U.audit(req.user, 'import_commit', `${b.filename} created=${c} updated=${u}`); flash(res, '/admin/products?review=1', `تم: ${c} منتج جديد و ${u} تحديث. كلهم مسودة وتحتاج مراجعة.`);
}));
module.exports = { router: r, shell, page, flash, can, need, csrf, confirmJs, form, up, mcsrf, PERMS, num };
