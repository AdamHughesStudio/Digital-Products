import json,sys
d=sys.argv[1]
c={x['id']:x for x in json.load(open(f'{d}/cands.json'))};idx=json.load(open(f'{d}/sheets/index.json'))
with open(f'{d}/titles.txt','w') as f:
  for sh,rows in sorted(idx.items()):
    f.write(f'=== {sh}\n')
    for r in rows:
      cl=c[r['id']]
      f.write(f"{r['row']}. {r['id']} {cl['name']}\n")
      for i,k in enumerate(cl['candidates'][:6]): f.write(f"   {i+1}. {k['title']} | {k['dist']} m | named={k['named']}\n")
