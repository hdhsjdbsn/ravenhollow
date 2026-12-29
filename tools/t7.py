from base import *
import random
t=T(3); 
LAG="(()=>{const o=RTCDataChannel.prototype.send;RTCDataChannel.prototype.send=function(d){const c=this;window.BY=(window.BY||0)+d.length;if(c.label==='s'){if(Math.random()<0.05)return;setTimeout(()=>{try{o.call(c,d)}catch(e){}},70+Math.random()*50)}else setTimeout(()=>{try{o.call(c,d)}catch(e){}},90)}})()"
for p in t.p: p.evaluate(LAG)
pair(t,lvl=14); 
BOT="""(()=>{VIG.ambushT=15;const H=COOP.me;H.base.vit+=60;H.recalc();H.hp=H.maxHp;window.ERR=0;window.DODGE=0;const pf=vPerfect;vPerfect=function(){DODGE++;return pf()};
clearInterval(window.BI);window.BI=setInterval(()=>{const H=COOP.me;if(!COOP.on||Game.transitioning||!COOP.lvOK||WORLD.depth===0||!H.alive)return;H.mana=H.maxMana;
let b=null,bd=1e9;const R=[...COOP.remotes.values()].find(r=>!r.alive&&r.ep===COOP.epoch);if(R){H.x+= (R.x-H.x)*.3;H.z+=(R.z-H.z)*.3;if(H.dist(R)<1.5)return}
for(const m of WORLD.monsters)if(m.alive){const d=m.dist(H);if(d<bd){bd=d;b=m}}
if(!b)return;if(bd>1.4){Game.walkTo={monster:b}}else{H.rot=Math.atan2(b.x-H.x,b.z-H.z);if(Math.random()<.35&&!H.busy())heroCastSkill(H,CLASS_SKILLS.penitent[(Math.random()*8)|0]);else heroBasicAttack(H,{angle:H.rot,target:b});if(Math.random()<.06)vStartDash(H)}
const o=WORLD.objects.find(o=>!o.used&&Math.hypot(o.x-H.x,o.z-H.z)<2);if(o)useObject(o);
},120)})()"""
print('l2',go(t,2))
for i in range(3): t.ev(i,BOT)
S="({d:WORLD.depth,me:[COOP.me.alive,Math.round(COOP.me.hp),COOP.me.maxHp,COOP.me.lvl,COOP.me.xp],mon:WORLD.monsters.filter(m=>m.alive).length,dead:WORLD.monsters.filter(m=>!m.alive).length,un:WORLD.monsters.filter(m=>m.alive&&COOP.guest&&!m.net).length,DODGE,fps:window.__fps,kb:Math.round((window.BY||0)/1024),q:COOP.up?COOP.up.out.length:0,near:WORLD.monsters.filter(m=>m.alive&&m.dist(COOP.me)<8).length})"
IDS="WORLD.monsters.filter(m=>m.alive).map(m=>m.nid).sort((a,b)=>a-b).join()"
for r in range(5):
    time.sleep(12)
    for i in range(3): print(r,i,t.ev(i,S))
for i in range(3): t.ev(i,"clearInterval(BI)")
time.sleep(1.5); a=[t.ev(i,IDS) for i in range(3)]; print('same living', a[0]==a[1]==a[2], len(a[0].split(',')))
print('hp drift', t.ev(1,"Math.max(0,...WORLD.monsters.filter(m=>m.alive).map(m=>Math.hypot(m.x-m.tx,m.z-m.tz)))"), [t.ev(i,"WORLD.monsters.filter(m=>m.alive&&m.aggro).slice(0,5).map(m=>[m.nid,Math.ceil(m.hp)].join(':')).join(' ')") for i in range(3)])
print('l4',go(t,4,by=1)); 
for i in range(3): t.ev(i,BOT)
for r in range(3):
    time.sleep(12)
    for i in range(3): print(r,i,t.ev(i,S))
# host window simply vanishes
t.p[0].close(); t0=time.time(); print('host lost', t.until(1,"!COOP.on&&WORLD.depth===0&&!Game.transitioning",60), t.until(2,"!COOP.on&&WORLD.depth===0&&!Game.transitioning",60), round(time.time()-t0,1), t.ev(1,"[COOP.me.alive,Game.state]"))
t.dump(); t.close()
