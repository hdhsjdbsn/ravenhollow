from base import *
# 1. code panel, wrong code, controller-like focus
t=T(1,(1280,800)); t.ready()
t.ev(0,"coopMenu();[...document.querySelectorAll('.mopt')].filter(e=>e.textContent==='Join with a code').pop().click()"); time.sleep(1)
t.p[0].keyboard.type('zzz'); time.sleep(2); t.p[0].screenshot(path='s_code.png')
t.p[0].keyboard.type('zz'); t.p[0].keyboard.press('Enter'); time.sleep(3)
t.ev(0,"(()=>{const e=[...document.querySelectorAll('.mopt')].filter(e=>e.offsetParent&&e.textContent.includes('Take up')).pop(); e.click()})()")
t.until(0,"!!document.querySelector('.psub')&&/No open room/.test(document.body.textContent)",40); time.sleep(1.5); t.p[0].screenshot(path='s_nocode.png')
print('state', t.ev(0,"[Game.state,COOP.on,UI.stack.length,!!loadSave()]"))
# 2. alone: the old game
t.norender()
t.ev(0,"closeAllPanels();startGame(loadSave())"); print(t.until(0,"Game.state==='play'&&COOP.lvOK",40)); time.sleep(1)
t.ev(0,"changeLevel(1,'up')"); print('solo l1', t.until(0,"WORLD.depth===1&&COOP.lvOK&&!Game.transitioning",40), t.ev(0,"[COOP.on,WORLD.monsters.length,COOP.box?1:0]"))
t.ev(0,"openPause()"); time.sleep(.3); a=t.ev(0,"[topPanel().pauses,WORLD.monsters.map(m=>m.x).join().length]"); print('pause',a,[x for x in t.ev(0,"[...document.querySelectorAll('.mopt')].filter(e=>e.offsetParent).map(e=>e.textContent)")]); t.ev(0,"closeAllPanels()")
t.ev(0,"(()=>{const m=WORLD.monsters.find(m=>m.alive&&!m.champion&&m.id==='risen');COOP.me=null;for(let k=0;k<60;k++){const a=k*.5,x=m.x+Math.sin(a),z=m.z+Math.cos(a);if(canStand(x,z,.35)){WORLD.hero.x=x;WORLD.hero.z=z;break}};window.M=m;const H=WORLD.hero;H.hp=H.maxHp=500;for(let i=0;i<30;i++)heroHits(H,m,{noMiss:true})})()"); time.sleep(5)
print('kill', t.ev(0,"[M.alive,WORLD.hero.xp,WORLD.hero.hp]"))
t.ev(0,"WORLD.hero.die()"); time.sleep(2.5); print('death', t.ev(0,"[Game.state,!!document.querySelector('.death')]")); t.ev(0,"respawnInTown()"); print(t.until(0,"WORLD.depth===0&&!Game.transitioning",40))
t.dump(); t.close()
