import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {levels} from './levels.mjs';
import {createGame,step,rewind,restart} from './engine.mjs';

const dirs={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0],wait:[0,0]};
const point=p=>[p.x,p.y];
const key=p=>p.join(',');
const same=(a,b)=>!!a&&!!b&&a[0]===b[0]&&a[1]===b[1];

// Independent simple rules for map validation, compared at every recorded/replayed turn.
function reference(level) {
  const scan=letter=>level.grid.flatMap((row,y)=>[...row].flatMap((tile,x)=>tile===letter?[[x,y]]:[]));
  const first=scan('S')[0], plates=scan('P'), stars=scan('*');
  let player=[...first], echo=null, captured=new Set(), opened=!plates.length, beat=0, path=[[...player]], echoPath=[];
  const tile=p=>level.grid[p[1]]?.[p[0]]??'#';
  return {
    step(dir) {
      assert.ok(Object.hasOwn(dirs,dir));
      const [dx,dy]=dirs[dir], next=[player[0]+dx,player[1]+dy], t=tile(next);
      if(t!=='#'&&(t!=='G'||opened))player=next;
      path.push([...player]);beat++;
      echo=echoPath.length?echoPath[Math.min(beat,echoPath.length-1)]:null;
      if(tile(player)==='*')captured.add(key(player));
      opened ||= plates.every(p=>same(p,player)||same(p,echo));
    },
    rewind() {
      assert.ok(path.length>1);
      echoPath=path; player=[...first];echo=[...first];beat=0;
      path=[[...first]];captured=new Set();opened=!plates.length;
    },
    compare(actual) {
      assert.deepEqual(point(actual.player),player);
      assert.deepEqual(actual.echo?point(actual.echo):null,echo);
      assert.equal(actual.turn,beat);
      assert.equal(actual.gatesOpen,opened);
      assert.deepEqual([...actual.collected].sort(),[...captured].sort());
      assert.deepEqual(actual.path.map(point),path);
      assert.deepEqual(actual.echoPath.map(point),echoPath);
      assert.equal(actual.totalCrystals,stars.length);
      assert.equal(actual.won,tile(player)==='E'&&opened&&captured.size===stars.length);
    },
  };
}

test('map catalog is rectangular, bounded, has unique names, valid reference scores and complete routes',()=>{
  assert.equal(levels.length,9);
  assert.equal(new Set(levels.map(l=>l.name)).size,levels.length);
  for(const l of levels) {
    assert.ok(l.grid.length<=11 && l.grid.every(row=>row.length===l.grid[0].length));
    assert.ok(l.grid[0].length<=13);
    const grid=l.grid.join('');
    for(const marker of ['S','E'])assert.equal([...grid].filter(t=>t===marker).length,1);
    assert.ok([...grid].every(t=>'#.SE*PG'.includes(t)));
    assert.ok([...grid].filter(t=>t==='P').length<=2);
    assert.ok(grid.includes('*'));
    assert.equal(l.par,l.solution.record.length+l.solution.play.length);
    assert.ok(l.hint&&l.subtitle);
    if([...grid].filter(t=>t==='P').length===2)assert.ok(l.solution.record.length);
  }
});
for(const l of levels)test('reference route: '+l.name,()=>{
  const before=JSON.stringify(l), ref=reference(l);let s=createGame(l);ref.compare(s);
  for(const dir of l.solution.record){assert.ok(!s.won);ref.step(dir);s=step(s,dir);ref.compare(s);}
  if(l.solution.record.length){ref.rewind();s=rewind(s);ref.compare(s);}
  for(const dir of l.solution.play){assert.ok(!s.won,'reference route should not have post-win filler');ref.step(dir);s=step(s,dir);ref.compare(s);}
  assert.ok(s.won);assert.equal(s.collected.length,s.totalCrystals);
  assert.strictEqual(step(s,'wait'),s,'completed game must freeze');
  const r=restart(s);assert.equal(r.turn,0);assert.equal(r.won,false);assert.equal(r.echo,null);
  assert.equal(JSON.stringify(l),before,'level metadata and map remain unchanged');
});

test('HTML entry contains all referenced controller IDs and static modules',()=>{
  const base=import.meta.url,html=readFileSync(new URL('./index.html',base),'utf8'),app=readFileSync(new URL('./app.mjs',base),'utf8');
  const ids=[...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const m of app.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'missing controller element '+m[1]);
  for(const file of ['index.html','style.css','app.mjs','engine.mjs','renderer.mjs','levels.mjs'])assert.ok(existsSync(new URL('./'+file,base)),file);
});

// Minimal DOM/canvas harness only, not a browser or visual test.
// Provides the contracts used by app.mjs to exercise UI event wiring and local persistence.
function fakeDOM(initialProgress) {
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  const globalKeys=['document','window','localStorage','matchMedia'];
  const old=new Map(globalKeys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  const storage=new Map(initialProgress===undefined?[]:[['echo-courier-progress-v1',initialProgress]]);
  const listeners={};const noop=()=>{};
  const context=new Proxy({},{
    get(obj,prop){if(prop in obj)return obj[prop];if(prop==='createLinearGradient'||prop==='createRadialGradient')return ()=>({addColorStop:noop});return noop;},
    set(obj,prop,val){obj[prop]=val;return true;},
  });
  class Element {
    constructor(id='',dir=''){this.id=id;this.dataset=dir?{dir}:{};this.style={setProperty(name,val){this[name]=val}};this.attrs={};this.listeners={};this.disabled=false;this.hidden=false;this.open=false;this.children=[];this.textContent='';}
    addEventListener(type,fn){this.listeners[type]=fn;}
    setAttribute(name,val){this.attrs[name]=String(val);}
    replaceChildren(){this.children=[];}
    append(...args){this.children.push(...args);}
    click(){if(!this.disabled){this.onclick?.();this.listeners.click?.();}}
    showModal(){assert.ok(!this.open);this.open=true;}
    close(){this.open=false;}
    getContext(){return context;}
    getBoundingClientRect(){return{width:360,height:300};}
    setPointerCapture(){}
  }
  const elements=Object.fromEntries([...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m=>[m[1],new Element(m[1])]));
  const arrows=Object.keys(dirs).filter(d=>d!=='wait').map(d=>new Element('',d));
  Object.defineProperties(globalThis,{
    document:{configurable:true,value:{getElementById:id=>elements[id]??null,querySelectorAll:sel=>sel==='[data-dir]'?arrows:[],createElement:()=>new Element()}},
    window:{configurable:true,value:{addEventListener:(type,fn)=>listeners[type]=fn,devicePixelRatio:2}},
    localStorage:{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))}},
    matchMedia:{configurable:true,value:()=>({matches:true})},
  });
  return {elements,arrows,keyboard:key=>listeners.keydown({key,preventDefault:noop}),storage,cleanup(){for(const k of globalKeys){const desc=old.get(k);if(desc)Object.defineProperty(globalThis,k,desc);else delete globalThis[k];}}};
}
test('controller: keyboard/button controls, swipe, help, replay, score and persistence (mock DOM)',async()=>{
  let env=fakeDOM();
  try {
    await import('./app.mjs?integration=first');
    let e=env.elements;
    assert.equal(e['level-name'].textContent,levels[0].name);
    assert.equal(e.rewind.disabled,true);
    e.help.click();assert.equal(e['help-modal'].open,true);env.keyboard('d');assert.equal(e.moves.textContent,0);
    e['help-close'].click();env.keyboard('d');assert.equal(e.moves.textContent,1);
    e.map.listeners.pointerdown({pointerType:'touch',pointerId:1,clientX:10,clientY:10});
    e.map.listeners.pointerup({pointerId:1,clientX:45,clientY:10});
    assert.equal(e.crystals.textContent,'1 / 1');assert.equal(e.moves.textContent,2);
    env.arrows.find(b=>b.dataset.dir==='right').click();
    env.keyboard('ArrowRight');assert.equal(e['win-modal'].open,true);assert.equal(e.medals.textContent,'✦✦✦');
    let saved=JSON.parse(env.storage.get('echo-courier-progress-v1'));
    assert.equal(saved.best[0],4);assert.equal(e.progress.textContent,'1/9');
    e.next.click();assert.equal(e['level-name'].textContent,levels[1].name);
    assert.equal(e.moves.textContent,0);
    e.stations.click();assert.equal(e['stations-modal'].open,true);env.keyboard('d');assert.equal(e.moves.textContent,0);e['stations-close'].click();assert.equal(e['stations-modal'].open,false);e.stations.click();e.levels.children[2].click();assert.equal(e['stations-modal'].open,false);let l=levels[2];
    for(const dir of l.solution.record)env.arrows.find(b=>b.dataset.dir===dir).click();
    e.rewind.click();assert.match(e.status.textContent,/回声重演 0/);
    for(const dir of l.solution.play)(dir==='wait'?e.wait:env.arrows.find(b=>b.dataset.dir===dir)).click();
    assert.equal(e['win-modal'].open,true);assert.ok(e['win-summary'].textContent.includes('消耗 '+l.par+' 拍'));
    saved=JSON.parse(env.storage.get('echo-courier-progress-v1'));
    assert.equal(saved.best[2],l.par);assert.equal(saved.last,2);
    env.cleanup();env=fakeDOM(JSON.stringify(saved));await import('./app.mjs?integration=reload');e=env.elements;
    assert.equal(e['level-name'].textContent,levels[2].name);assert.equal(e.progress.textContent,'2/9');
    assert.equal(e.levels.children[0].children[2].textContent,'最佳 4 拍');assert.equal(e.levels.children[2].children[2].textContent,'最佳 '+l.par+' 拍');
    e.hint.click();assert.equal(e['hint-content'].hidden,false);assert.equal(e.hint.attrs['aria-expanded'],'true');env.keyboard('Escape');assert.equal(e['hint-content'].hidden,true);e.hint.click();e.hint.click();assert.equal(e['hint-content'].hidden,true);
    env.keyboard('d');env.keyboard('q');assert.equal(e.moves.textContent,0);
  } finally {env.cleanup();}
});

test('夜班直达与触屏：不覆盖旧分数；碰撞、撤一拍、送达、重载 (mock DOM)',async()=>{
 const {nightLevels}=await import('./night.mjs'),l=nightLevels[0],letters={L:'left',R:'right',U:'up',D:'down',W:'wait'};
 let env=fakeDOM(JSON.stringify({best:{2:19},last:2}));
 let prior=Object.getOwnPropertyDescriptor(globalThis,'location');
 try{
  Object.defineProperty(globalThis,'location',{configurable:true,value:{search:'?chapter=night&v=4'}});
  await import('./app.mjs?integration=night');const e=env.elements;
  assert.equal(e['level-name'].textContent,l.name);assert.equal(e['night-console'].hidden,false);assert.equal(e.undo.hidden,false);
  function go(k){if(k==='W')e.wait.click();else env.arrows.find(b=>b.dataset.dir===letters[k]).click();}
  for(const k of l.tape)go(k);e.rewind.click();assert.match(e['tape-label'].textContent,/循环 1\/4/);
  for(const k of l.play.slice(0,-1))go(k);
  const score=e.moves.textContent;
  e.map.listeners.pointerdown({pointerType:'touch',pointerId:8,clientX:85,clientY:40});
  e.map.listeners.pointerup({pointerId:8,clientX:85,clientY:100});
  assert.match(e.status.textContent,/撞上邮车/);assert.equal(e.wait.disabled,true);assert.equal(e.rewind.disabled,true);
  const frozen=e.moves.textContent;env.keyboard('a');assert.equal(e.moves.textContent,frozen);
  env.keyboard('z');assert.equal(e.moves.textContent,score);assert.equal(e.wait.disabled,false);go('R');
  assert.equal(e['win-modal'].open,true);assert.equal(e.medals.textContent,'✦✦✦');
  const save=JSON.parse(env.storage.get('echo-courier-progress-v1'));assert.equal(save.best[2],19);assert.equal(save.best[9],l.par);
  assert.equal(e['night-progress'].textContent,'1/5');e.next.click();assert.equal(e['level-name'].textContent,nightLevels[1].name);
  e.chapter.click();assert.equal(e['level-name'].textContent,levels[0].name);e.chapter.click();assert.equal(e['level-name'].textContent,l.name);
 }finally{env.cleanup();if(prior)Object.defineProperty(globalThis,'location',prior);else delete globalThis.location;}
});
