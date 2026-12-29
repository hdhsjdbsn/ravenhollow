import sys, time, json
from playwright.sync_api import sync_playwright
ARGS=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-features=WebRtcHideLocalIpsWithMdns','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']
SRV=json.dumps({"host":"127.0.0.1","port":9000,"secure":False,"path":"/","ice":[]})
class T:
    def __init__(s, n=2, size=(960,540)):
        s.pw=sync_playwright().start(); s.b=s.pw.chromium.launch(args=ARGS); s.p=[]; s.log=[]
        for i in range(n): s.add(size)
    def add(s,size=(960,540)):
        c=s.b.new_context(viewport={'width':size[0],'height':size[1]}); c.add_init_script(f"localStorage.setItem('rh_coop_server',{json.dumps(SRV)});")
        p=c.new_page(); i=len(s.p); s.p.append(p)
        p.on('console',lambda m,i=i: s.log.append((i,m.type,m.text)) if m.type in('error','warning') and 'GL Driver' not in m.text and 'GPU stall' not in m.text else None)
        p.on('pageerror',lambda e,i=i: s.log.append((i,'PAGEERR',str(e))))
        p.goto('http://127.0.0.1:8765/index.html'); return p
    def ready(s):
        for p in s.p: p.wait_for_function('window.__ready===true',timeout=240000)
    def ev(s,i,js): return s.p[i].evaluate(js)
    def until(s,i,js,t=60):
        t0=time.time()
        while time.time()-t0<t:
            if s.ev(i,js): return True
            time.sleep(0.25)
        print('TIMEOUT',i,js[:120]); return False
    def norender(s,on=True):
        for p in s.p: p.evaluate("(on)=>{ if(!window._rw){window._rw=renderWorld} renderWorld = on? ()=>{ syncLights(); GFX.S.glows.length=0; GFX.S.trails.length=0; GFX.S.chars.length=0; if(FX.extraFlames)FX.extraFlames.length=0; for(const m of [WORLD.hero,...WORLD.monsters]) if(m&&m.vis)m.vis.dir(); } : window._rw }",on)
    def dump(s):
        for l in s.log: print(l)
        s.log=[]
    def close(s): s.b.close(); s.pw.stop()
