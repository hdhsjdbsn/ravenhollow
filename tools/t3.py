from base import *
t=T(3); pair(t); print('down', go(t,1,by=2))
A=lambda i,js: t.ev(i,"(()=>{"+js+"})()")
for i in range(3): A(i,"VIG.ambushT=1e9")
print('party', [t.ev(i,"[COOP.id,[...COOP.remotes.values()].map(r=>r.name+r.alive)]") for i in range(3)])
# B: a monster against a guest far from the host
A(0,"window.M=WORLD.monsters.filter(m=>m.id==='risen'&&!m.champion).sort((a,b)=>b.dist(COOP.me)-a.dist(COOP.me))[0];for(const o of WORLD.monsters)if(o!==M&&o.dist(M)<14)o.die(null);M.maxHp=M.hp=5000;return M.nid")
nid=t.ev(0,"M.nid"); print('host far', t.ev(0,"M.dist(COOP.me)"))
time.sleep(1)
A(1,f"window.M=COOP.byNid.get({nid});M.maxHp=5000;COOP.me.x=M.x+1.5;COOP.me.z=M.z;window.TL=0;const p=VIG.tele.push;VIG.tele.push=function(x){{TL++;return p.call(this,x)}}")
A(2,f"window.M=COOP.byNid.get({nid});COOP.me.x=M.x+7;COOP.me.z=M.z;"); 
h0=[t.ev(i,"COOP.me.hp") for i in range(3)]; time.sleep(9)
print('B hp',h0,[t.ev(i,"Math.round(COOP.me.hp)") for i in range(3)],'telegraphs',t.ev(1,"TL"),'aggro',t.ev(0,"[M.aggro,M.tgt&&M.tgt.name]"),'dist',t.ev(0,"M.dist(M.tgt)"), t.ev(1,"M.dist(COOP.me)"))
# C: down & raise
A(1,"COOP.me.hp=1;COOP.me.armor=0"); t.until(1,"!COOP.me.alive",40); time.sleep(.8)
print('fallen', t.ev(1,"[COOP.me.alive,Game.state,!!COOP.down]"), 'seen by others', t.ev(0,"COOP.remotes.get(1).alive"), t.ev(2,"COOP.remotes.get(1).alive"))
A(0,"M.die(null)")
A(2,"COOP.me.x=COOP.remotes.get(1).x+0.5;COOP.me.z=COOP.remotes.get(1).z")
print('raised', t.until(1,"COOP.me.alive",12), t.ev(1,"[COOP.me.hp,COOP.me.maxHp]"), t.until(2,"COOP.remotes.get(1).alive",5))
# D: everyone falls
g=[t.ev(i,"COOP.me.gold") for i in range(3)]
for i in range(3): A(i,"VIG.iframes=0;COOP.me.die()")
print('wipe', [t.until(i,"WORLD.depth===0&&COOP.here&&COOP.me.alive&&!Game.transitioning",60) for i in range(3)], g, [t.ev(i,"[COOP.me.gold,Game.state,COOP.me.hp]") for i in range(3)])
# G: portal round trip, waystone, boss level
print('l3', go(t,3)); print('boss', [t.ev(i,"WORLD.monsters.filter(m=>m.boss).map(m=>[m.name,m.maxHp,m.nid])") for i in range(3)])
A(1,"castTownPortal()"); time.sleep(1); print('portal', [t.ev(i,"!!WORLD.portalObj&&!!PORTAL_VIS") for i in range(3)])
A(1,"window.PX=[COOP.me.x,COOP.me.z];usePortal()"); print('town', all([t.until(i,"WORLD.depth===0&&COOP.here&&!Game.transitioning",60) for i in range(3)]))
A(2,"usePortal()"); print('back', all([t.until(i,"WORLD.depth===3&&COOP.here&&!Game.transitioning",60) for i in range(3)]), t.ev(1,"[PX,COOP.me.x,COOP.me.z]"), [t.ev(i,"!!WORLD.portalObj") for i in range(3)])
# boss killed by host; quests for all; guest 2 was rewarded already
A(2,"COOP.me.quests.q1=3"); A(0,"const b=WORLD.monsters.find(m=>m.boss);b.die(COOP.me)"); time.sleep(1.5)
print('quests', [t.ev(i,"COOP.me.quests.q1") for i in range(3)], 'drops', [t.ev(i,"WORLD.drops.length") for i in range(3)])
# F: objects
idx=t.ev(0,"WORLD.objects.findIndex(o=>o.type==='chest'&&!o.used)"); idb=t.ev(0,"WORLD.objects.findIndex(o=>o.type==='barrel'&&!o.used)"); ids=t.ev(0,"WORLD.objects.findIndex(o=>o.type==='votive')")
A(1,f"for(const i of [{idx},{idb},{ids}]) if(i>=0) useObject(WORLD.objects[i])"); time.sleep(1)
print('objects', idx,idb,ids,[t.ev(i,f"[{idx},{idb},{ids}].map(i=>i<0?null:WORLD.objects[i].used)") for i in range(3)])
# coffin wake / ambush asked by a guest
n=t.ev(0,"WORLD.monsters.length"); A(1,"const m=new Monster('risen',3);m.x=COOP.me.x+1;m.z=COOP.me.z;m.aggro=true;WORLD.monsters.push(m)"); time.sleep(1)
print('want', n, t.ev(0,"WORLD.monsters.length"), [t.ev(i,"WORLD.monsters.filter(m=>m.alive&&m.dist(COOP.id==1?COOP.me:COOP.remotes.get(1))<4).length") for i in range(3)])
# G: hand over an item
A(1,"const it=makeItem('shortSword');it.rarity=1;const d=spawnDrop(it,COOP.me.x,COOP.me.z,true);coopShareDrop(d)"); time.sleep(1)
print('shared', [t.ev(i,"WORLD.drops.filter(d=>d.share).length") for i in range(3)])
A(2,"window.N=COOP.me.inv.filter(Boolean).length;pickupDrop(WORLD.drops.find(d=>d.share))"); A(0,"window.N=COOP.me.inv.filter(Boolean).length"); time.sleep(1)
print('taken', [t.ev(i,"WORLD.drops.filter(d=>d.share).length") for i in range(3)], t.ev(2,"COOP.me.inv.filter(Boolean).length-N"))
# leave: one guest goes, then the host
A(1,"coopLeave('bye')"); time.sleep(2); print('after leave', t.ev(0,"COOP.remotes.size"), t.ev(2,"COOP.remotes.size"), t.until(1,"WORLD.depth===0&&!COOP.on&&!Game.transitioning",40), t.ev(1,"[Object.keys(Game.seeds),COOP.me.alive]"))
A(0,"coopLeave('closing')"); print('host closed', t.until(2,"WORLD.depth===0&&!COOP.on&&!Game.transitioning",40), t.ev(0,"[COOP.on,WORLD.depth,WORLD.monsters.length]"))
A(2,"changeLevel(1,'up')"); print('solo again', t.until(2,"WORLD.depth===1&&!Game.transitioning",40), t.ev(2,"WORLD.monsters.some(m=>m.net)"))
t.dump(); t.close()
