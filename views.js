const { h, money, waLink } = require('./util');
const eff = (p) => (p.price == null || p.show_price === false ? null : (p.sale_price != null && Number(p.sale_price) < Number(p.price) ? Number(p.sale_price) : Number(p.price)));
function availability(p, s) {
  if (p.availability === 'in_stock') return { text: 'متوفر', cls: 'ok', can: true };
  if (p.availability === 'out') return { text: p.unavailable_msg || 'غير متوفر حالياً', cls: 'no', can: false };
  return { text: s.default_unavail_msg || 'تأكيد التوفر قبل الشحن', cls: 'wait', can: true };
}
function priceHtml(p) {
  const e = eff(p); if (e == null) return '<span class="ask">استفسر عن السعر</span>';
  if (p.sale_price != null && Number(p.sale_price) < Number(p.price)) return `<span class="price">${money(p.sale_price)}</span> <s class="old">${money(p.price)}</s>`;
  return `<span class="price">${money(p.price)}</span>`;
}
function imgUrl(p) { return p.img_id ? `/img/${p.img_id}` : '/placeholder.svg'; }
function card(p, s) {
  const a = availability(p, s);
  return `<a class="card" href="/product/${h(p.slug)}"><div class="ph"><img loading="lazy" src="${imgUrl(p)}" alt="${h(p.name_ar || p.sku)}">${p.sale_price != null && eff(p) ? '<b class="tag">عرض</b>' : p.is_new ? '<b class="tag new">جديد</b>' : ''}</div>
<div class="cb"><div class="sku">كود: <bdi>${h(p.sku)}</bdi></div><h3>${h(p.name_ar || p.name_en || p.sku)}</h3>${p.size_text ? `<div class="sz">${h(p.size_text)}</div>` : ''}<div class="pr">${priceHtml(p)}</div><div class="av ${a.cls}">${h(a.text)}</div></div></a>`;
}
function layout({ s, title, desc, body, cats = [], pages = [], canonical, og, ld, cartCount }) {
  const nav = String(s.nav || '').split('\n').map((l) => l.split('|')).filter((x) => x[1]).map(([t, u]) => `<a href="${h(u.trim())}">${h(t.trim())}</a>`).join('');
  const t = title ? `${title} | ${s.store_name}` : s.store_name;
  const socials = [['facebook', 'فيسبوك'], ['instagram', 'إنستجرام'], ['youtube', 'يوتيوب'], ['tiktok', 'تيك توك']].filter(([k]) => s['social_' + k]).map(([k, n]) => `<a rel="noopener" target="_blank" href="${h(s['social_' + k])}">${n}</a>`).join(' ');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(t)}</title><meta name="description" content="${h(desc || s.hero_sub)}">${canonical ? `<link rel="canonical" href="${h(canonical)}">` : ''}
<meta property="og:title" content="${h(t)}"><meta property="og:description" content="${h(desc || s.hero_sub)}"><meta property="og:type" content="${og && og.type || 'website'}"><meta property="og:locale" content="ar_EG">${og && og.image ? `<meta property="og:image" content="${h(og.image)}">` : ''}
<meta name="theme-color" content="${h(s.dark)}"><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css"><style>:root{--red:${h(s.primary)};--dark:${h(s.dark)}}</style>${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
${s.ga4 ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${h(s.ga4)}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${h(s.ga4)}')</script>` : ''}</head><body>
${s.announcement ? `<div class="ann">${h(s.announcement)}</div>` : ''}
<header class="hd"><div class="w hdr"><a class="logo" href="/"><span class="lg">سع</span><span><b>${h(s.store_name)}</b><small>عدد وأدوات احترافية</small></span></a>
<form class="sf" action="/products" method="get" autocomplete="off"><input name="q" type="search" data-live="/api/suggest" placeholder="ابحث بالاسم أو كود المنتج..." aria-label="بحث"><button aria-label="بحث">🔍</button></form>
<a class="cartb" href="/cart" aria-label="السلة">🛒<i id="cc">0</i></a><button class="mb" onclick="document.body.classList.toggle('nv')" aria-label="القائمة">☰</button></div>
<nav class="nav"><div class="w">${nav}</div></nav></header>
<main>${body}</main>
<footer class="ft"><div class="w fg"><div><h4>${h(s.store_name)}</h4><p>${h(s.footer_text)}</p><p>📞 <a href="tel:${h(s.phone)}">${h(s.phone)}</a></p>${socials ? `<p>${socials}</p>` : ''}</div>
<div><h4>المتجر</h4>${cats.slice(0, 8).map((c) => `<a href="/products?cat=${h(c.slug)}">${h(c.name_ar)}</a>`).join('')}</div>
<div><h4>معلومات</h4>${pages.map((p) => `<a href="/p/${h(p.slug)}">${h(p.title)}</a>`).join('')}<a href="/track">تتبع الطلب</a><a href="/bulk">طلب كمية / عرض سعر</a></div></div>
<div class="w disc">${h(s.disclaimer)}</div></footer>
<a class="wa" href="${waLink(s)}" target="_blank" rel="noopener" aria-label="واتساب"><span class="wai">واتساب</span></a>
<script src="/app.js"></script></body></html>`;
}
module.exports = { eff, availability, priceHtml, imgUrl, card, layout };
