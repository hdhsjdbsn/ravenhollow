from base import *
t=T(2); pair(t); print('down', go(t,1))
# keep everything asleep: move all monsters' aggro off, choose one
t.ev(0,"window.quiet=()=>{for(const m of WORLD.monsters){m.aggro=false;m.think=function(){this.moveSpeedNow=0}}}; quiet(); VIG.ambushT=1e9; 0"); t.ev(1,"VIG.ambushT=1e9;0")
nid=t.ev(0,"(()=>{const m=WORLD.monsters.find(m=>m.id==='risen'&&!m.champion&&m.alive);m.maxHp=m.hp=4000;for(const o of WORLD.monsters)if(o!==m&&o.dist(m)<12)o.die(null);G.settings.rhythm=false;window.M=m;return m.nid})()"); time.sleep(1)
t.ev(1,f"(()=>{{const m=COOP.byNid.get({nid});window.M=m;m.maxHp=4000;G.settings.rhythm=false;COOP.me.x=m.x+0.7;COOP.me.z=m.z;}})()"); time.sleep(1)
print('hp both', t.ev(0,"M.hp"), t.ev(1,"M.hp"), 'guest pos on host', t.ev(0,"[...COOP.remotes.values()].map(r=>r.dist(M).toFixed(2))"))
# A: direct blows
t.ev(1,"window.D=0;{const f=applyDamage;applyDamage=function(t,d,s,o){const n=f(t,d,s,o);if(t===M)D+=n;return n}} for(let i=0;i<3;i++)heroHits(COOP.me,M,{noMiss:true}); 0")
time.sleep(1.2); print('A dealt', t.ev(1,"D"), 'host lost', t.ev(0,"4000-M.hp"), 'guest shows', t.ev(1,"4000-M.hp"))
# E: skills
for sk in ['bash','firebolt','cleave','warcry','fireball','whirlwind','firewall','meteor']:
    b=t.ev(0,"(M.vigStag=0,M.stun=0,M.freeze=0,M.burn=0,M.maxHp=M.hp=4000)"); time.sleep(.6)
    t.ev(1,"(()=>{M.maxHp=4000;D=0;COOP.me.mana=COOP.me.maxMana=500;COOP.me.x=M.x+0.9;COOP.me.z=M.z;COOP.me.action=null;COOP.me.rot=Math.atan2(M.x-COOP.me.x,M.z-COOP.me.z)})()"); time.sleep(.5)
    ok=t.ev(1,f"heroCastSkill(COOP.me,'{sk}')"); time.sleep(6 if sk in('firewall','meteor') else 3)
    print('E guest',sk,ok,'dealt',t.ev(1,"D"),'host lost',t.ev(0,"+(4000-M.hp).toFixed(1)"),'guest shows',t.ev(1,"+(4000-M.hp).toFixed(1)"))
# mirrored the other way: host casts, guest must not add damage
t.ev(0,"(()=>{window.D=0;const f=applyDamage;applyDamage=function(t,d,s,o){const n=f(t,d,s,o);if(t===M)D+=n;return n}})()")
for sk in ['bash','fireball','firewall','meteor']:
    t.ev(0,"(()=>{M.stun=0;M.maxHp=M.hp=4000;D=0;COOP.me.mana=COOP.me.maxMana=500;COOP.me.x=M.x+0.9;COOP.me.z=M.z;COOP.me.action=null;COOP.me.rot=Math.atan2(M.x-COOP.me.x,M.z-COOP.me.z)})()"); t.ev(1,"(COOP.me.x=M.x+5,COOP.me.hits=0,D=0)"); time.sleep(.5)
    ok=t.ev(0,f"heroCastSkill(COOP.me,'{sk}')"); time.sleep(6 if sk in('firewall','meteor') else 3)
    print('E host',sk,ok,'dealt',t.ev(0,"D"),'lost',t.ev(0,"+(4000-M.hp).toFixed(1)"),'guest dealt',t.ev(1,"D"),'guest shows',t.ev(1,"+(4000-M.hp).toFixed(1)"))
# kill
x=[t.ev(i,"[COOP.me.xp,WORLD.drops.length]") for i in(0,1)]
t.ev(0,"(M.hp=5)"); time.sleep(.6); t.ev(1,"(COOP.me.x=M.x+0.7,COOP.me.z=M.z,heroHits(COOP.me,M,{noMiss:true}))"); time.sleep(1)
print('kill alive?',t.ev(0,"M.alive"),t.ev(1,"M.alive"),'xp',x,[t.ev(i,"[COOP.me.xp,WORLD.drops.length]") for i in(0,1)])
t.dump(); t.close()
