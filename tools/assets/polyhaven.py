import json,sys,os,time,urllib.request,concurrent.futures as cf
H={"User-Agent":"StroyGen/0.6 (home planner asset import; https://github.com/Klaydah/Home-builder)"}
def get(u,out=None):
    for i in range(4):
        try:
            b=urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=90).read()
            if out: os.makedirs(os.path.dirname(out),exist_ok=True); open(out,'wb').write(b)
            return b
        except Exception as e: err=e; time.sleep(1.5*(i+1))
    raise err
def files(i):
    p=f"files/{i}.json"
    if not os.path.exists(p): get(f"https://api.polyhaven.com/files/{i}",p)
    return json.load(open(p))
def pmap(f,xs,n=6):
    def g(x):
        try: return x,f(x),None
        except Exception as e: return x,None,repr(e)[:120]
    with cf.ThreadPoolExecutor(n) as ex: return list(ex.map(g,xs))
