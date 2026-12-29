from coopt import *
def pair(t, names=('Aldric','Bertram','Corwin'), lvl=8):
    t.ready(); t.norender()
    mk=lambda n:f"const h=new Hero('penitent','{n}');giveStartingGear(h);h.lvl={lvl};h.base.vit+=30;h.base.str+=20;h.base.dex+=40;for(const s of CLASS_SKILLS.penitent)h.skills[s]=2;h.slots=CLASS_SKILLS.penitent.slice(0,4);h.recalc();h.hp=h.maxHp;h.mana=h.maxMana;"
    t.ev(0,"(()=>{"+mk(names[0])+"COOP.pend={mode:'host'};startGame(null,h)})()")
    assert t.until(0,"COOP.code.length===5&&COOP.here",40); code=t.ev(0,"COOP.code")
    for i in range(1,len(t.p)):
        t.ev(i,"(()=>{"+mk(names[i])+f"COOP.pend={{mode:'join',code:'{code}'}};startGame(null,h)}})()")
        assert t.until(i,"COOP.on&&COOP.here",60)
        assert t.until(0,f"COOP.remotes.size=={i}&&[...COOP.remotes.values()].every(r=>r.ep===COOP.epoch)",20)
    return code
def go(t,d,a='up',by=0):
    t.ev(by,f"changeLevel({d},'{a}')")
    ok=t.until(0,f"WORLD.depth==={d}&&COOP.here&&!Game.transitioning",80)
    for i in range(1,len(t.p)): ok=ok and t.until(i,f"WORLD.depth==={d}&&COOP.here&&!Game.transitioning",80)
    return ok
