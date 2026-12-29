from base import *
t=T(2); pair(t,lvl=20)
A=lambda i,js: t.ev(i,"(()=>{"+js+"})()")
for i in range(2): A(i,"VIG.ambushT=1e9;window.spot=(m,d)=>{for(let k=0;k<60;k++){const a=k*0.7,x=m.x+Math.sin(a)*d,z=m.z+Math.cos(a)*d;if(canStand(x,z,0.4)&&hasLOS(WORLD.level,m.x,m.z,x,z))return[x,z]}return null}")
print(go(t,1))
A(0,"window.M=WORLD.monsters.filter(m=>m.id==='risen'&&!m.champion).sort((a,b)=>b.dist(COOP.me)-a.dist(COOP.me))[0];for(const o of WORLD.monsters)if(o!==M&&o.dist(M)<14)o.die(null);M.maxHp=M.hp=5000"); time.sleep(.6)
A(1,f"window.M=COOP.byNid.get({t.ev(0,'M.nid')});[COOP.me.x,COOP.me.z]=spot(M,2.5)")
h=t.ev(1,"COOP.me.hp"); time.sleep(10); print('melee on guest',h,t.ev(1,"COOP.me.hp"),t.ev(0,"M.tgt&&M.tgt.name"))
n=t.ev(0,"WORLD.monsters.length"); A(1,"const m=new Monster('risen',1);[m.x,m.z]=spot(COOP.me,1.2);WORLD.monsters.push(m)"); time.sleep(1); print('want',n,t.ev(0,"WORLD.monsters.length"),t.ev(1,"WORLD.monsters.filter(m=>m.alive&&m.dist(COOP.me)<3).length"))
for d in (3,6,9,12):
    ok=go(t,d); 
    A(0,"window.M=WORLD.monsters.find(m=>m.boss);for(const o of WORLD.monsters)if(o!==M&&o.dist(M)<16)o.die(null);window.K={};const f=toHere;")
    time.sleep(.5)
    A(1,"window.M=WORLD.monsters.find(m=>m.boss);COOP.me.maxHp=COOP.me.hp=100000;[COOP.me.x,COOP.me.z]=spot(M,4);window.EV={};if(!window.GG){window.GG=1;for(const k in GUEST_ON){const f=GUEST_ON[k];GUEST_ON[k]=function(){EV[k]=(EV[k]||0)+1;return f.apply(null,arguments)}}}")
    time.sleep(8); A(0,"M.hp=M.maxHp*0.6"); time.sleep(7); A(0,"M.hp=M.maxHp*0.3"); time.sleep(9)
    print(d,ok,t.ev(0,"M.name"),'guest lost',t.ev(1,"100000-Math.round(COOP.me.hp)"),t.ev(1,"EV"),'alive near',t.ev(0,"WORLD.monsters.filter(m=>m.alive&&m.dist(M)<15).length"),t.ev(1,"WORLD.monsters.filter(m=>m.alive&&m.dist(M)<15).length"),'dist',t.ev(1,"[M.dist(COOP.me).toFixed(2),Math.hypot(M.x-M.tx,M.z-M.tz).toFixed(2),M.hp/M.maxHp]"))
    A(0,"M.die(COOP.me)"); time.sleep(1)
print('victory', t.ev(1,"[COOP.me.quests,UI.stack.length]")); time.sleep(4); print(t.ev(0,"UI.stack.length"),t.ev(1,"UI.stack.length"))
t.dump(); t.close()
