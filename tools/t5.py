from base import *
t=T(2,(1280,800)); t.ready()
# the real menus: host by click, join by typing
def click(i,txt):
    t.p[i].evaluate("(x)=>{const e=[...document.querySelectorAll('.mopt')].filter(e=>e.offsetParent&&e.textContent.trim().startsWith(x)).pop(); if(!e) throw new Error('no '+x); e.click()}",txt)
click(0,'Play together'); time.sleep(2); t.p[0].screenshot(path='s_menu.png')
click(0,'Host a game'); time.sleep(3); click(0,'Take up'); assert t.until(0,"COOP.code.length===5",60); code=t.ev(0,"COOP.code"); print(code)
click(1,'Play together'); time.sleep(1); click(1,'Join with'); time.sleep(1)
for ch in code[:3].lower(): t.p[1].keyboard.press(ch)
time.sleep(2); t.p[1].screenshot(path='s_code.png')
for ch in code[3:].lower(): t.p[1].keyboard.press(ch)
t.p[1].keyboard.press('Enter'); time.sleep(3); print([e for e in t.ev(1,"[...document.querySelectorAll('.mopt')].filter(e=>e.offsetParent).map(e=>e.textContent)")])
click(1,'Take up'); print('in',t.until(1,"COOP.on&&COOP.here",90)); time.sleep(4)
t.p[0].screenshot(path='s_town0.png'); t.p[1].screenshot(path='s_town1.png')
t.ev(0,"openPause()"); time.sleep(2); click(0,'Co-op'); time.sleep(2); t.p[0].screenshot(path='s_party.png'); t.ev(0,"closeAllPanels()")
print(go(t,1)); 
for i in (0,1): t.ev(i,"(()=>{VIG.ambushT=1e9;const H=COOP.me;H.base.vit=300;for(const s of CLASS_SKILLS.penitent)H.skills[s]=3;H.recalc();H.hp=H.maxHp;H.mana=H.maxMana=300})()")
t.norender(); 
t.ev(0,"(()=>{const ms=WORLD.monsters.filter(m=>m.alive&&!m.T.flying);let b=null,bn=0;for(const m of ms){const n=ms.filter(o=>o.dist(m)<4).length;if(n>bn){bn=n;b=m}};window.M=b;for(let k=0;k<60;k++){const a=k*.5,x=b.x+Math.sin(a)*2.2,z=b.z+Math.cos(a)*2.2;if(canStand(x,z,.4)&&hasLOS(WORLD.level,x,z,b.x,b.z)){COOP.me.x=x;COOP.me.z=z;break}}})()")
q=t.ev(0,"[COOP.me.x,COOP.me.z]"); t.ev(1,f"(()=>{{for(let k=0;k<60;k++){{const a=k*.5,x={q[0]}+Math.sin(a)*1.5,z={q[1]}+Math.cos(a)*1.5;if(canStand(x,z,.4)){{COOP.me.x=x;COOP.me.z=z;break}}}}}})()")
time.sleep(1.5); t.norender(False); time.sleep(4)
t.ev(1,"COOP.me.rot=Math.atan2(COOP.byNid.size?[...COOP.byNid.values()].filter(m=>m.alive).sort((a,b)=>a.dist(COOP.me)-b.dist(COOP.me))[0].x-COOP.me.x:0,1);heroCastSkill(COOP.me,'cleave')")
t.ev(0,"heroCastSkill(COOP.me,'warcry')")
for k in range(4): time.sleep(2.5); t.p[0].screenshot(path=f's_f0{k}.png'); t.p[1].screenshot(path=f's_f1{k}.png')
t.ev(1,"(VIG.iframes=0,COOP.me.die())"); time.sleep(6); t.p[0].screenshot(path='s_dn0.png'); t.p[1].screenshot(path='s_dn1.png')
t.dump(); t.close()
