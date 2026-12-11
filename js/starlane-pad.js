// Game controller (Gamepad API) for Starlane Trader — 11 Dec 2026.
// One pad is read once per frame (tick). Two contexts:
//  · flying (no overlay): buttons do the player's chosen actions by pressing that action's own key through
//    the game's onKey, so held actions (fire, speed, boost) and remapped keyboard keys all behave as on a keyboard;
//    the sticks are read by axes() inside controls().
//  · everywhere else (docked, menus, maps, questions, adventures): the D-pad or left stick moves a highlight over
//    the on-screen buttons, A presses it, B goes back, Start pauses, LB/RB change station tabs.
// Settings live in C.opt.pad: {map:{action:buttonIndex|-1}, invY, invX, invR, swap}.
(function(){
 // standard layout names (Xbox-style; other pads use the same positions)
 const BTN=['A','B','X','Y','LB','RB','LT','RT','BACK','START','L3','R3','D-PAD ↑','D-PAD ↓','D-PAD ←','D-PAD →','HOME'];
 const bName=i=>i<0||i===undefined||i===null?'—':(BTN[i]||'BUTTON '+i);
 // [id, label, default button, key to press (null = the action's first keyboard key), flight only?]
 const ACT=[['fire','Fire laser',0],['missile','Fire missile',1],['ecm','E.C.M.',2],['jump','Jump drive',3],['dock','Docking computer',4],['hyper','Hyperspace',5],
  ['slow','Slow down',6],['fast','Speed up',7],['chart','Galaxy chart',8],['pause','Pause menu',9,'@pause'],['boost','Boost (hold)',10,'Shift'],['view','Next view',11],
  ['bomb','Shock pulse',-1],['scan','Next radar target',-1],['face','Turn to target',-1],['time','Speed up time',-1],['cam','Outside camera',-1],['cargo','Cargo hold',-1],['missions','Missions',-1],['rlock','Roll lock on/off',-1]];
 const defaults=()=>({map:Object.fromEntries(ACT.map(a=>[a[0],a[2]])),invY:false,invX:false,invR:false,swap:false});
 function fix(o){const d=defaults();o=Object.assign(d,o||{});o.map=Object.assign(defaults().map,o.map||{});return o;}

 function make(api){
  // api: opt() → C.opt; onKey(type,key); keyOf(actionId) → first keyboard key; flying() → bool; intro() → bool;
  //      tap() starts from the attract screen; pause(arg) → G.onPause; btns() → current on-screen buttons;
  //      docked() → bool; tab(±1) switches station tab; enter()/esc() fall-backs; persist()
  let pad=null,prev=[],block=[],sent={},focus=null,capture=null,last={x:0,y:0},rep=0,repDir='',wasFly=null,seen=false,lastPad=0;
  const P=()=>{const o=api.opt();o.pad=fix(o.pad);return o.pad;};
  function read(){pad=null;try{const L=navigator.getGamepads?navigator.getGamepads():[];pad=[...L].find(p=>p&&p.connected)||null;}catch(e){}return pad;}
  const raw=i=>!!(pad&&pad.buttons[i]&&(pad.buttons[i].pressed||pad.buttons[i].value>.5));
  const down=i=>raw(i)&&!block[i];   // a button still held from a menu does nothing in flight until it is let go
  const edge=i=>down(i)&&!prev[i];
  function releaseAll(){for(const k in sent){try{api.onKey('up',k);}catch(e){}}sent={};}
  function keyFor(a){return a[3]||api.keyOf(a[0]);}
  // ---- flying: each mapped button presses its action's key while held
  function fly(){const m=P().map;
   for(const a of ACT){const i=m[a[0]];if(i===undefined||i<0)continue;const k=keyFor(a);if(!k)continue;
    if(k==='@pause'){if(edge(i))api.pause();continue;}
    const on=down(i);if(on&&!sent[k]){sent[k]=1;api.onKey('down',k);}else if(!on&&sent[k]&&!ACT.some(b=>b!==a&&keyFor(b)===k&&m[b[0]]>=0&&down(m[b[0]]))){delete sent[k];api.onKey('up',k);}}}
  // ---- menus: move a highlight over the on-screen buttons
  const ctr=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
  function list(){return (api.btns()||[]).filter(b=>b&&b.fn&&b.w>4&&b.h>4&&b.x<api.W&&b.y<api.H&&b.x+b.w>0&&b.y+b.h>0);}
  function find(){if(!focus)return null;const L=list();let best=null,bd=1e9;for(const b of L){const c=ctr(b),d=Math.hypot(c.x-focus.x,c.y-focus.y)+(b.label===focus.label?0:60);if(d<bd){bd=d;best=b;}}if(best&&bd<120){const c=ctr(best);focus={x:c.x,y:c.y,label:best.label};return best;}return null;}
  function move(dir){const L=list();if(!L.length){focus=null;return;}const cur=find();
   if(!cur){const b=L.slice().sort((p,q)=>(p.y-q.y)||(p.x-q.x))[0];const c=ctr(b);focus={x:c.x,y:c.y,label:b.label};return;}
   const c0=ctr(cur),[dx,dy]={l:[-1,0],r:[1,0],u:[0,-1],d:[0,1]}[dir];let best=null,bs=1e9;
   for(const b of L){if(b===cur)continue;const c=ctr(b),vx=c.x-c0.x,vy=c.y-c0.y,along=vx*dx+vy*dy;if(along<4)continue;const side=Math.abs(vx*dy)+Math.abs(vy*dx),s=along+side*2.2;if(s<bs){bs=s;best=b;}}
   if(best){const c=ctr(best);focus={x:c.x,y:c.y,label:best.label};}}
  function press(){const b=find();if(!b){if(focus===null)api.enter();return;}const c=ctr(b);try{b.fn(c.x,c.y);}catch(e){console.warn(e);}}
  function nav(dt){const a=pad.axes||[],lx=a[0]||0,ly=a[1]||0;
   const dir=down(12)||ly<-.6?'u':down(13)||ly>.6?'d':down(14)||lx<-.6?'l':down(15)||lx>.6?'r':'';
   if(dir){if(dir!==repDir){repDir=dir;rep=.38;move(dir);}else{rep-=dt;if(rep<=0){rep=.12;move(dir);}}}else repDir='';
   if(edge(0))press();
   if(edge(1)){if(api.esc())focus=null;}
   const pi=P().map.pause;if(pi>=0&&edge(pi))api.pause();
   if(api.docked()){if(edge(4))api.tab(-1);if(edge(5))api.tab(1);}}
  function tick(dt){if(!read()){if(wasFly)releaseAll();wasFly=null;prev=[];return;}
   seen=true;block=block.map((v,i)=>v&&raw(i));const nowB=pad.buttons.map((b,i)=>raw(i));if(nowB.some(Boolean)||(pad.axes||[]).some(v=>Math.abs(v)>.5))lastPad=performance.now();
   if(capture){const i=nowB.findIndex((v,j)=>v&&!prev[j]);if(i>=0){const m=P().map;for(const k in m)if(m[k]===i)m[k]=-1;m[capture]=i;capture=null;api.persist();}prev=nowB;return;}
   if(api.intro()){if(edge(0)||edge(9))api.tap();prev=nowB;return;}
   const f=api.flying();if(f!==wasFly){releaseAll();if(f&&wasFly!==null)block=nowB.slice();wasFly=f;}
   if(f){focus=null;fly();}else nav(dt);
   prev=nowB;}
  // ---- sticks while flying
  function axes(){if(!pad)return null;const s=P(),a=pad.axes||[];let lx=a[0]||0,ly=a[1]||0,rx=a[2]||0,ry=a[3]||0;if(s.swap){[lx,ly,rx,ry]=[rx,ry,lx,ly];}
   const dz=(v,d)=>Math.abs(v)>d?v:0;return{roll:dz(lx,.15)*(s.invX?-1:1),pitch:-dz(ly,.15)*(s.invY?-1:1),yaw:dz(rx,.2)*(s.invR?-1:1),ry:dz(ry,.2)};}
  // ---- the highlight, drawn after the game's own picture (menus only, and only once the pad has been used)
  function draw(ctx){if(!pad||api.intro()||api.flying()||performance.now()-lastPad>30000)return;const b=find();if(!b)return;
   ctx.save();const t=performance.now()/1000,a=.65+.35*Math.sin(t*6);ctx.strokeStyle=`rgba(255,228,94,${a})`;ctx.lineWidth=3;ctx.shadowColor='#ffe45e';ctx.shadowBlur=10;ctx.strokeRect(b.x-3,b.y-3,b.w+6,b.h+6);ctx.restore();}
  return{tick,axes,draw,get pad(){return pad;},get seen(){return seen;},get focus(){return focus;},get capture(){return capture;},
   setCapture:id=>{capture=id;},clearFocus:()=>{focus=null;},releaseAll,ACT,bName,defaults,fix,
   name:()=>pad?String(pad.id).replace(/\s*\(.*?Vendor.*?\)\s*/i,' ').trim():''};}
 window.StarPad={make,ACT,bName,defaults,fix};
})();
