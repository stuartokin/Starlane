"""Game controller (11 Dec 2026): a simulated pad (navigator.getGamepads is replaced before the page loads).
A starts from the title screen; at the station the D-pad moves the yellow box, RB/LB change tabs, START opens
Pause and B goes back; on the GAME CONTROLLER page A picks a row and the next button pressed is saved (and
taken off the action that had it); in flight the remapped button fires, START pauses, a button held while a
menu closes does nothing until it is let go, and the invert and swap settings change the stick output."""
from rig import *

PAD = """(()=>{const B=n=>Array.from({length:n},()=>({pressed:false,value:0,touched:false}));
 window.__gp={id:'Rig pad (STANDARD GAMEPAD)',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:B(17),timestamp:0};
 navigator.getGamepads=()=>[window.__gp,null,null,null];})()"""
D = "Arcade._game()._dbg"

async def press(pg, i, hold=160):
    await pg.evaluate(f"(()=>{{const b=__gp.buttons[{i}];b.pressed=true;b.value=1;}})()"); await pg.wait_for_timeout(hold)
    await pg.evaluate(f"(()=>{{const b=__gp.buttons[{i}];b.pressed=false;b.value=0;}})()"); await pg.wait_for_timeout(160)

async def stick(pg, axes):
    await pg.evaluate(f"__gp.axes={axes}"); await pg.wait_for_timeout(120)

async def main(p):
    R = Result('gamepad')
    pg = await browser(p, 1280, 800)
    await pg.add_init_script(PAD)
    await open_site(pg); await register(pg)
    await pg.click('#playBtn')
    await until(pg, "(()=>{try{return Arcade.status().view==='game'&&!!Arcade._game()._dbg}catch(e){return false}})()")
    R.check(await pg.evaluate("Arcade._game().intro") is True, 'the game opens on its title screen')
    await press(pg, 0)
    R.check(bool(await until(pg, "!Arcade._game().intro", 3000)), 'A starts the game from the title screen')
    await pg.evaluate(f"(()=>{{const d={D};d.C.introSeen=true;if(d.overlay==='intro')d.set('overlay',null);}})()"); await pg.wait_for_timeout(300)
    R.check(await pg.evaluate(f"{D}.mode") == 'docked', 'docked at the station')
    # station tabs
    t0 = await pg.evaluate(f"{D}.tab")
    await press(pg, 5); t1 = await pg.evaluate(f"{D}.tab")
    await press(pg, 4); t2 = await pg.evaluate(f"{D}.tab")
    R.check(t1 != t0 and t2 == t0, 'RB / LB move to the next / previous station tab', [t0, t1, t2])
    seen = []
    for b in (15, 13, 13, 14):
        await press(pg, b); seen.append(await pg.evaluate(f"({D}.pad.focus||{{}}).label"))
    R.check(all(seen) and len(set(seen)) >= 2, 'the D-pad puts the yellow box on a button and moves it', seen)
    # pause and back
    await press(pg, 9)
    R.check(await pg.evaluate(f"{D}.overlay") == 'menu', 'START opens Pause')
    await press(pg, 1)
    R.check(await pg.evaluate(f"{D}.overlay") is None, 'B goes back (closes Pause)')
    # the controller page: pick a row with the D-pad and A, then press the new button
    await press(pg, 9); await pg.evaluate(f"{D}.set('menuTab','pad')"); await pg.wait_for_timeout(250)
    labels = await pg.evaluate(f"{D}.btns.map(b=>b.label)")
    R.check('RESET CONTROLLER' in labels and any('INVERT UP' in l for l in labels), 'the GAME CONTROLLER page shows its rows, invert switches and RESET', labels[:6])
    bx = await pg.evaluate(f"{D}.btns.filter(b=>b.x<800&&b.y<600).map(b=>[b.x,b.y,b.w,b.h,b.label])")
    over = [(a[4], b[4]) for i, a in enumerate(bx) for b in bx[i + 1:] if a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]]
    R.check(not over, 'nothing overlaps on the controller page', over[:3])
    await pg.evaluate(f"{D}.pad.clearFocus()")
    path = []                     # D-pad down from the top until the box is on the Fire laser row (reads "A")
    for _ in range(6):
        await press(pg, 13); path.append(await pg.evaluate(f"(()=>{{const f={D}.pad.focus;return f?f.label+'@'+Math.round(f.x)+','+Math.round(f.y):''}})()"))
        if path[-1].startswith('A@'): break
    first = path
    await press(pg, 0)
    R.check(await pg.evaluate(f"{D}.pad.capture") == 'fire', 'A on the Fire laser row waits for a button', [first, await pg.evaluate(f"{D}.pad.capture")])
    await press(pg, 2)           # X
    m = await pg.evaluate(f"(()=>{{const m={D}.C.opt.pad.map;return [m.fire,m.ecm];}})()")
    R.check(m == [2, -1], 'pressing X saves it for Fire and takes it off E.C.M.', m)
    R.check('X' in await pg.evaluate(f"{D}.btns.map(b=>b.label)"), 'the row now reads X')
    await press(pg, 9)            # START closes Pause
    # flight
    await pg.evaluate(f"{D}.launchDbg()")
    R.check(bool(await until(pg, f"{D}.mode==='flight'", 25000)), 'launch → flight')
    await pg.wait_for_timeout(500)
    await pg.evaluate("(()=>{const b=__gp.buttons[2];b.pressed=true;b.value=1;})()"); await pg.wait_for_timeout(200)
    on = await pg.evaluate(f"{D}.ctrlOut.fire")
    await pg.evaluate("(()=>{const b=__gp.buttons[2];b.pressed=false;b.value=0;})()"); await pg.wait_for_timeout(200)
    off = await pg.evaluate(f"{D}.ctrlOut.fire")
    R.check(on is True and off is False, 'the remapped button (X) fires while held', [on, off])
    await pg.evaluate("(()=>{const b=__gp.buttons[0];b.pressed=true;b.value=1;})()"); await pg.wait_for_timeout(200)
    a_fire = await pg.evaluate(f"{D}.ctrlOut.fire")
    await pg.evaluate("(()=>{const b=__gp.buttons[0];b.pressed=false;b.value=0;})()"); await pg.wait_for_timeout(200)
    R.check(a_fire is False, 'A no longer fires once Fire is moved to X')
    # START pauses; A held while closing Pause does nothing in flight until let go
    await press(pg, 9)
    R.check(await pg.evaluate(f"{D}.overlay") == 'menu', 'START pauses in flight')
    await pg.evaluate(f"{D}.C.opt.pad.map.fire=0")
    await pg.evaluate("(()=>{const b=__gp.buttons[0];b.pressed=true;b.value=1;})()"); await pg.wait_for_timeout(150)
    await pg.evaluate(f"{D}.set('overlay',null)"); await pg.wait_for_timeout(250)
    held = await pg.evaluate(f"{D}.ctrlOut.fire")
    await pg.evaluate("(()=>{const b=__gp.buttons[0];b.pressed=false;b.value=0;})()"); await pg.wait_for_timeout(150)
    await pg.evaluate("(()=>{const b=__gp.buttons[0];b.pressed=true;b.value=1;})()"); await pg.wait_for_timeout(200)
    again = await pg.evaluate(f"{D}.ctrlOut.fire")
    await pg.evaluate("(()=>{const b=__gp.buttons[0];b.pressed=false;b.value=0;})()"); await pg.wait_for_timeout(150)
    R.check(held is False and again is True, 'a button held while leaving a menu waits to be let go, then works', [held, again])
    # sticks: invert and swap
    async def out(axes):
        await stick(pg, axes); o = await pg.evaluate(f"{D}.ctrlOut"); return [round(o['pitch'], 2), round(o['roll'], 2), round(o['yaw'], 2)]
    base = await out('[0.8,-0.8,0.6,0]')
    await pg.evaluate(f"Object.assign({D}.C.opt.pad,{{invY:true,invX:true,invR:true}})")
    inv = await out('[0.8,-0.8,0.6,0]')
    R.check(base[0] != 0 and inv[0] == -base[0] and inv[1] == -base[1] and inv[2] == -base[2], 'invert switches flip up/down, roll and turn', [base, inv])
    await pg.evaluate(f"Object.assign({D}.C.opt.pad,{{invY:false,invX:false,invR:false,swap:true}})")
    sw = await out('[0.6,0,0.8,-0.8]')
    R.check(sw == base, 'swap sticks: the right stick steers and the left turns', [base, sw])
    await stick(pg, '[0,0,0,0]')
    R.check(not pg.errors, 'no page errors', pg.errors[:3]); await pg.close_all(); return R

if __name__ == '__main__': run(main)
