(function(){
var el=document.getElementById('cart'),data=null,gov='',coupon=null;
function m(n){return Number(n).toLocaleString('en-US')+' ج.م'}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function load(){fetch('/api/cart',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:KT.get()})}).then(function(r){return r.json()}).then(function(d){data=d;var c={};d.items.forEach(function(i){c[i.sku]=i.qty});KT.set(c);render()})}
function totals(){var sub=0;data.items.forEach(function(i){sub+=i.price*i.qty});var disc=coupon?coupon.discount:0;var g=data.govs.filter(function(x){return x.name===gov})[0];var ship=null;if(g&&g.fee!=null){ship=g.fee;if(data.free_min&&sub-disc>=data.free_min)ship=0}return{sub:sub,disc:disc,g:g,ship:ship}}
function render(){
 if(!data.items.length){el.innerHTML='<div class="box">السلة فاضية. <a href="/products" style="color:var(--red)">تصفح المنتجات</a></div>';var f=document.getElementById('co');if(f)f.style.display='none';return}
 var t=totals(),co=window.CHECKOUT;
 var h=data.items.map(function(i){return '<div class="ci"><img src="'+esc(i.img)+'" alt=""><div><a href="/product/'+esc(i.slug)+'"><b>'+esc(i.name)+'</b></a><div style="font-size:12px;color:#777">كود: <bdi>'+esc(i.sku)+'</bdi></div><div>'+m(i.price)+'</div><div class="row" style="align-items:center"><span class="qty"><button data-s="'+esc(i.sku)+'" data-d="-1">−</button><input value="'+i.qty+'" readonly><button data-s="'+esc(i.sku)+'" data-d="1">+</button></span><button class="btn sm l" data-r="'+esc(i.sku)+'">حذف</button><b>'+m(i.price*i.qty)+'</b></div></div></div>'}).join('');
 var sel=!co?'<label>المحافظة (لحساب الشحن)</label><select id="gv"><option value="">اختار المحافظة</option>'+data.govs.filter(function(g){return g.available}).map(function(g){return '<option'+(g.name===gov?' selected':'')+'>'+esc(g.name)+'</option>'}).join('')+'</select>':'';
 var shipTxt=!gov?'حسب المحافظة':(t.ship==null?'هيتأكد معاك بعد الطلب':(t.ship===0?'مجاني':m(t.ship)));
 var days=t.g&&t.g.days?'<div style="font-size:13px;color:#555">مدة التوصيل المتوقعة: '+t.g.days+' أيام عمل (بتتأكد وقت الطلب)</div>':'';
 var total=t.sub-t.disc+(t.ship||0);
 h+='<div class="box" style="margin-top:12px">'+sel+'<div class="row" style="margin-top:8px"><input id="cp" placeholder="كود خصم" style="flex:1"><button class="btn sm d" id="cpb">تطبيق</button></div><div id="cpm"></div>'+
 '<div class="sumr"><span>المنتجات</span><span>'+m(t.sub)+'</span></div>'+(t.disc?'<div class="sumr"><span>خصم</span><span>- '+m(t.disc)+'</span></div>':'')+'<div class="sumr"><span>الشحن</span><span>'+shipTxt+'</span></div>'+days+'<div class="sumr tot"><span>الإجمالي'+(t.ship==null&&gov?' (بدون الشحن)':'')+'</span><span>'+m(total)+'</span></div></div>';
 if(!co)h+='<div class="row"><a class="btn" href="/products">كمّل تسوق</a><a class="btn d" href="/checkout">إتمام الطلب</a></div>';
 el.innerHTML=h;
 var f=document.getElementById('co');if(f){f.style.display='block';document.getElementById('items').value=JSON.stringify(KT.get());
  var gs=document.getElementById('gov');if(gs&&!gs._b){gs._b=1;gs.addEventListener('change',function(){gov=gs.value;render()})}if(gs&&gov)gs.value=gov;
  if(!document.getElementById('cpf')){var i=document.createElement('input');i.type='hidden';i.name='coupon';i.id='cpf';f.appendChild(i)}document.getElementById('cpf').value=coupon?coupon.code:''}
}
el.addEventListener('click',function(e){var b=e.target;if(b.dataset.s){var c=KT.get();c[b.dataset.s]=Math.max(1,Math.min(999,(c[b.dataset.s]||1)+parseInt(b.dataset.d)));KT.set(c);data.items.forEach(function(i){if(i.sku===b.dataset.s)i.qty=c[i.sku]});coupon=null;render()}
 if(b.dataset.r){var c2=KT.get();delete c2[b.dataset.r];KT.set(c2);data.items=data.items.filter(function(i){return i.sku!==b.dataset.r});coupon=null;render()}
 if(b.id==='cpb'){var code=document.getElementById('cp').value.trim();if(!code)return;fetch('/api/coupon',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:code,subtotal:totals().sub})}).then(function(r){return r.json()}).then(function(d){if(d.ok){coupon={code:code,discount:d.discount};render()}else{document.getElementById('cpm').innerHTML='<div class="err">'+esc(d.msg||'غير صحيح')+'</div>'}})}});
el.addEventListener('change',function(e){if(e.target.id==='gv'){gov=e.target.value;render()}});
load();
})();
