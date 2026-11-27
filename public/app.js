(function(){
var K='kt_cart';
function get(){try{return JSON.parse(localStorage.getItem(K)||'{}')}catch(e){return{}}}
function set(c){localStorage.setItem(K,JSON.stringify(c));upd()}
function upd(){var n=0,c=get();for(var k in c)n+=c[k];var e=document.getElementById('cc');if(e)e.textContent=n}
window.KT={get:get,set:set,toast:function(t){var d=document.createElement('div');d.className='toast';d.textContent=t;document.body.appendChild(d);setTimeout(function(){d.remove()},1800)},
add:function(sku,q){var c=get();c[sku]=Math.min(999,(c[sku]||0)+(q||1));set(c);KT.toast('اتضاف للسلة ✔')}};
upd();
document.addEventListener('click',function(e){
 var t=e.target.closest('[data-copy]');if(t){navigator.clipboard&&navigator.clipboard.writeText(t.dataset.copy);KT.toast('تم نسخ الكود');}
 t=e.target.closest('[data-share]');if(t){var u=location.href;if(navigator.share)navigator.share({title:document.title,url:u});else{navigator.clipboard&&navigator.clipboard.writeText(u);KT.toast('تم نسخ الرابط')}}
 t=e.target.closest('[data-add]');if(t){var q=document.getElementById('q');KT.add(t.dataset.add,q?parseInt(q.value)||1:1);if(t.dataset.go)location.href='/cart'}
 t=e.target.closest('.gal .main');if(t)t.classList.toggle('z');
 t=e.target.closest('.thumbs img');if(t){document.querySelector('.gal .main img').src=t.dataset.full}
 t=e.target.closest('[data-qd]');if(t){var i=document.getElementById('q');i.value=Math.max(1,(parseInt(i.value)||1)+parseInt(t.dataset.qd))}
});
})();
(function(){
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
document.querySelectorAll('input[data-live]').forEach(function(inp){
 var box=document.createElement('div');box.className='lv';box.hidden=true;inp.parentNode.style.position='relative';inp.parentNode.appendChild(box);
 var t,n=0;
 inp.addEventListener('input',function(){clearTimeout(t);var q=inp.value.trim();if(q.length<(inp.dataset.live.indexOf('admin')>-1?1:2)){box.hidden=true;return}
  t=setTimeout(function(){var my=++n;fetch(inp.dataset.live+'?q='+encodeURIComponent(q),{credentials:'same-origin'}).then(function(r){return r.json()}).then(function(a){if(my!==n)return;
   box.innerHTML=a.length?a.map(function(p){return '<a href="'+esc(p.url)+'"><b dir="ltr">'+esc(p.sku)+'</b><span>'+esc(p.name)+(p.size?' - '+esc(p.size):'')+'</span><em>'+(p.price?esc(p.price):'استفسر عن السعر')+'</em><small>'+esc(p.av)+'</small></a>'}).join(''):'<div class="lve">مفيش نتيجة بالكود ده</div>';box.hidden=false}).catch(function(){})},180)});
 inp.addEventListener('keydown',function(e){if(e.key==='Enter'){var f=box.querySelector('a');if(f&&!box.hidden&&inp.closest('form').onsubmit){e.preventDefault();location.href=f.getAttribute('href')}}});
 document.addEventListener('click',function(e){if(!box.contains(e.target)&&e.target!==inp)box.hidden=true});
});
})();
