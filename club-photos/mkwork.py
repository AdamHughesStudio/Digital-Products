import json,sys,os
src,out,prev=sys.argv[1],sys.argv[2],sys.argv[3:]
seen=set()
for p in prev: seen|={c['id'] for c in json.load(open(p))}
rows=[json.loads(l) for l in open(src) if l.strip()]
cands=[]
for r in rows:
    if r['id'] in seen or not r['candidates']: continue
    r['candidates']=r['candidates'][:6]; cands.append(r)
os.makedirs(out+'/img',exist_ok=True)
json.dump(cands,open(out+'/cands.json','w'))
with open(out+'/list.txt','w') as f:
    for c in cands:
        for i,k in enumerate(c['candidates']): f.write(f"{c['id']}_{i} {k['thumb'].split('?')[0]}\n")
print(len(cands),'clubs',sum(len(c['candidates']) for c in cands),'thumbs')
