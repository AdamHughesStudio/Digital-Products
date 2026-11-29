import json,sys
p=json.load(open(sys.argv[1]))
q=lambda s:"'"+s.replace("'","''")+"'"
vals=",".join(f"({q(r['id'])},{q(r['photo_url'])},{q(r['photo_credit'])},{q(r['photo_page'])},{q(r['photo_licence'])},{q(r['photo_source'])})" for r in p)
open(sys.argv[2],'w').write(f"with v(id,url,credit,page,licence,source) as (values {vals}) update public.clubs c set photo_url=v.url, photo_credit=v.credit, photo_page=v.page, photo_licence=v.licence, photo_source=v.source, updated_at=now() from v where c.id=v.id and c.photo_url is null and c.active returning c.id;")
