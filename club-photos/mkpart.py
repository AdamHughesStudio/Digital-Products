import json,os,sys,base64
w=sys.argv[1]; out=sys.argv[2]; done_ids=set(json.load(open(sys.argv[3]))) if len(sys.argv)>3 and os.path.exists(sys.argv[3]) else set()
cands=json.load(open(f'{w}/cands.json'))
want={}
for line in open(f'{w}/list.txt'):
    k=line.split()[0]; cid,i=k.rsplit('_',1); want.setdefault(cid,[]).append(k)
ready=[c for c in cands if c['id'] not in done_ids and c['id'] in want and all(os.path.getsize(f'{w}/img/{k}.jpg')>0 if os.path.exists(f'{w}/img/{k}.jpg') else False for k in want[c['id']])]
thumbs={}
for c in ready:
    for k in want[c['id']]:
        cid,i=k.rsplit('_',1)
        thumbs[f'{cid}|{i}']='data:image/jpeg;base64,'+base64.b64encode(open(f'{w}/img/{k}.jpg','rb').read()).decode()
os.makedirs(out,exist_ok=True)
json.dump(ready,open(f'{out}/cands.json','w')); json.dump(thumbs,open(f'{out}/thumbs.json','w'))
print(len(ready),'clubs',len(thumbs),'thumbs')
