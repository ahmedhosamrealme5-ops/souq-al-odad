import csv,json,os,shutil,re
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bad=set(open('/tmp/bad.txt',encoding='utf8').read().split('\n'))
rows=list(csv.DictReader(open(root+'/data/pricelist_april2026.csv',encoding='utf-8-sig')))
out=[]
for r in rows:
    if r['sku'] in bad: continue
    w=r['wholesale'].strip()
    price=round(float(w)*1.15) if w else None
    out.append([r['sku'],r['name_ar'].strip(),r['size_text'].strip(),r['pack'].strip(),price])
d=root+'/docs'; os.makedirs(d,exist_ok=True)
json.dump(out,open(d+'/products.json','w',encoding='utf8'),ensure_ascii=False,separators=(',',':'))
for f in ['style.css','placeholder.svg']: shutil.copy(root+'/public/'+f,d+'/'+f)
shutil.copy(root+'/static_src/app.js',d+'/app.js'); shutil.copy(root+'/static_src/index.html',d+'/index.html'); shutil.copy(root+'/static_src/index.html',d+'/404.html')
open(d+'/.nojekyll','w').write('')
print(len(out),'products published; hidden',len(rows)-len(out))
