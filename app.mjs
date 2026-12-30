import {createGame,step,rewind,restart} from './engine.mjs?v=4';
import {levels as classic} from './levels.mjs?v=4';
import {nightLevels} from './night.mjs?v=4';
const levels=[...classic,...nightLevels];
import {Renderer} from './renderer.mjs?v=4';

const $=id=>document.getElementById(id), KEY='echo-courier-progress-v1';
let progress={best:{},last:0};
try {
 const raw=JSON.parse(localStorage.getItem(KEY)||'null');
 if(raw&&typeof raw==='object'){progress.best=raw.best&&typeof raw.best==='object'?Object.fromEntries(Object.entries(raw.best).filter(([k,v])=>Number.isInteger(+k)&&+k>=0&&+k<levels.length&&Number.isFinite(v)&&v>=0)):{};progress.last=Number.isInteger(raw.last)&&raw.last>=0&&raw.last<levels.length?raw.last:0}
}catch{}
function save(){try{localStorage.setItem(KEY,JSON.stringify(progress))}catch{}}
const nightEntry=new URLSearchParams(globalThis.location?.search||'').get('chapter')==='night';
let history=[],index=nightEntry&&progress.last<classic.length?classic.length:progress.last,state=createGame(levels[index]),totalMoves=0,rewinds=0,hintVisible=false,renderedWin=false,notice='';
const canvas=$('map'),renderer=new Renderer(canvas),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const parFor=l=>l.par||Math.max(1,(l.solution?.record?.length||0)+(l.solution?.play?.length||0));
const pad=n=>String(n).padStart(2,'0');
function code(i){return i<classic.length?pad(i+1):'N'+(i-classic.length+1)}
function label(i){return levels[i].name || ('站点 '+pad(i+1))}
function renderLevels(){
 const container=$('levels');container.replaceChildren();
 levels.forEach((l,i)=>{
  const b=document.createElement('button'),best=progress.best[i],done=Number.isFinite(best);b.className='level-button'+(i===index?' current':'')+(done?' done':'')+(l.night?' night-station':'');
  b.setAttribute('aria-label','第 '+(i+1)+' 站：'+label(i)+(done?'，已完成，最佳 '+best+' 拍':''));
  b.setAttribute('aria-current',i===index?'true':'false');
  const n=document.createElement('span');n.className='n';n.textContent=(done?'✓ ':'')+code(i);
  const title=document.createElement('span');title.textContent=label(i);
  const score=document.createElement('small');score.textContent=done?'最佳 '+best+' 拍':'';
  b.append(n,title,score);b.addEventListener('click',()=>loadLevel(i));container.append(b);
 });
 $('progress').textContent=Object.keys(progress.best).filter(k=>+k<classic.length).length+'/'+classic.length;
 $('night-progress').textContent=Object.keys(progress.best).filter(k=>+k>=classic.length).length+'/'+nightLevels.length;
}
function paused(){return $('help-modal').open||$('stations-modal').open||$('win-modal').open}
function prompt(){
 if(notice)return notice;
 if(state.won)return '投递成功。';
 if(state.level.night){
  if(state.fault)return '撞上邮车。点「撤一拍」改走上一格。';
  if(!state.echoPath.length)return state.turn?'走到踏钮后可封带；原地等也会录下。':'先踩有编号的踏钮，再按「封带」。';
  return state.collected.length===state.totalCrystals?'星钥已齐，去信封出口。':'亮灯才可过同号闸；红框是邮车下一格。';
 }
 if(state.echoPath.length){const end=state.echoPath.length-1;return state.turn>=end?'回声已就位。':'回声重演 '+state.turn+' / '+end+' 拍';}
 if(state.gatesOpen&&state.collected.length===state.totalCrystals)return '星钥已齐，前往出口。';
 if(!state.gatesOpen)return levels[index].grid.join('').split('P').length>2?'让你和回声同时踩住压力板。':'踩亮压力板开门。';
 return '收齐星钥，前往出口。';
}
function update({animate=true}={}){
 const l=levels[index];
 $('level-num').textContent=code(index);
 $('level-num').setAttribute('aria-label','第 '+(index+1)+' 站');
 $('level-name').textContent=label(index);
 $('crystals').textContent=state.collected.length+' / '+state.totalCrystals;
 $('moves').textContent=totalMoves;
 const msg=prompt();if($('status').textContent!==msg)$('status').textContent=msg;
 const locked=state.won||state.fault;
 $('rewind').disabled=state.path.length<2||locked; $('wait').disabled=locked;
 $('rewind-label').textContent=l.night?'封带回放':'生成回声';
 $('chapter').textContent=l.night?'日班航线':'夜班密件 ↗';
 $('undo').hidden=!l.night; $('undo').disabled=!history.length||state.won;
 $('night-console').hidden=!l.night;
 $('night-console').dataset.fault=String(state.fault);
 if(l.night){
  const tape=state.echoPath.length?state.echoPath:state.path, replay=!!state.echoPath.length;
  $('tape-label').textContent=replay?'循环 '+(state.turn%tape.length+1)+'/'+tape.length:'录制 '+(tape.length-1)+' 拍';
  const row=$('tape');row.replaceChildren();
  const count=Math.min(8,tape.length);
  for(let k=0;k<count;k++){
   const p=tape[replay?(k+state.turn)%tape.length:tape.length-count+k], ch=l.grid[p.y][p.x];
   const slot=document.createElement('span');slot.textContent=ch==='a'?'Ⅰ':ch==='b'?'Ⅱ':'·';
   slot.dataset.chan=ch;slot.dataset.now=String(replay?k===0:k===count-1);
   row.append(slot);
  }
  $('tape').setAttribute('aria-label',replay?'本拍及随后节拍的踏钮预告':'最近记录的节拍');
  $('undo').dataset.fault=String(state.fault);
 }

 $('map-fit').style.setProperty('--board-ratio',(l.grid[0].length*64+40)/(l.grid.length*64+40));
 $('hint-content').textContent=l.hint||'观察压力板和门的位置。';
 $('hint-content').hidden=!hintVisible;
 $('hint').setAttribute('aria-expanded',String(hintVisible));
 for(const b of document.querySelectorAll('[data-dir]'))b.disabled=locked;
 canvas.setAttribute('aria-label',label(index)+'：当前位置第 '+(state.player.x+1)+' 列、第 '+(state.player.y+1)+' 行，已收集 '+state.collected.length+' 枚星钥。'+state.status);
 renderer.render(state,{animate:animate&&!reduced});
 if(state.won&&!renderedWin){renderedWin=true;win()}
}
function loadLevel(i){
 if(!Number.isInteger(i)||i<0||i>=levels.length)return;
 if($('win-modal').open)$('win-modal').close();
 if($('stations-modal').open)$('stations-modal').close();
 history=[];notice='';index=i;progress.last=i;save();state=createGame(levels[i]);totalMoves=0;rewinds=0;hintVisible=false;renderedWin=false;
 renderLevels();update({animate:false});
}
function checkpoint(){if(state.level.night){history.push({state,totalMoves,rewinds});if(history.length>96)history.shift();}}
function undo(){
 if(!history.length||!state.level.night||state.won||paused())return;
 ({state,totalMoves,rewinds}=history.pop());notice='已撤一拍。';update({animate:false});
}
function move(dir){
 if(state.won||state.fault||paused())return;
 checkpoint();
 const next=step(state,dir);
 if(next.turn>state.turn)totalMoves++;
 notice='';
 if(next.fault)notice='撞上邮车。点「撤一拍」换条路线。';
 else if(next.won)notice='投递成功。';
 else if(next.gatesOpen&&!state.gatesOpen)notice='门已解锁。';
 else if(next.collected.length>state.collected.length)notice=next.collected.length===next.totalCrystals?'星钥已齐，前往出口。':'取得一枚星钥。';
 else if(dir!=='wait'&&next.player.x===state.player.x&&next.player.y===state.player.y)notice=next.status.startsWith('信号')?'闸未通电，已过一拍。等同号踏钮亮起。':next.status.startsWith('门')?'门锁着，先踩亮压力板。':(state.level.night?'此路不通，已过一拍。':'此路不通。');
 else if(next.level.grid[next.player.y][next.player.x]==='E'&&next.collected.length<next.totalCrystals)notice='还差 '+(next.totalCrystals-next.collected.length)+' 枚星钥。';
 state=next;update();
}
function doRewind(){
 if(state.won||state.fault||state.path.length<2||paused())return;
 checkpoint();state=rewind(state);rewinds++;notice='';update({animate:false});
}
function doRestart(){
 if($('win-modal').open)$('win-modal').close();
 history=[];state=restart(state);totalMoves=0;rewinds=0;renderedWin=false;hintVisible=false;notice='';update({animate:false});
}
function win(){
 const prev=progress.best[index], best=!Number.isFinite(prev)||totalMoves<prev;
 if(best)progress.best[index]=totalMoves;
 save();renderLevels();
 const par=parFor(levels[index]),stars=totalMoves<=par?3:totalMoves<=Math.ceil(par*1.5)?2:1;
 $('medals').textContent='✦'.repeat(stars)+'✧'.repeat(3-stars);
 $('win-summary').textContent='消耗 '+totalMoves+' 拍 · 生成 '+rewinds+' 次回声 · '+(best?'新的最佳纪录！':'最佳 '+progress.best[index]+' 拍')+'。'+(index===levels.length-1?'航线已抵达终点。':'');
 $('next').textContent=index===levels.length-1?'返回第一站 ↻':'下一站 →';
 if(!$('win-modal').open)$('win-modal').showModal();
}
$('chapter').onclick=()=>loadLevel(state.level.night?0:classic.length);
$('undo').onclick=undo;
$('next').onclick=()=>loadLevel((index+1)%levels.length);
$('win-close').onclick=()=>$('win-modal').close();
$('help').onclick=()=>{if(!$('help-modal').open)$('help-modal').showModal()};
$('help-close').onclick=()=>$('help-modal').close();
$('stations').onclick=()=>{if(!$('stations-modal').open)$('stations-modal').showModal()};
$('stations-close').onclick=()=>$('stations-modal').close();
$('hint').onclick=()=>{hintVisible=!hintVisible; update({animate:false})};
$('rewind').onclick=doRewind;$('restart').onclick=doRestart;$('wait').onclick=()=>move('wait');
for(const b of document.querySelectorAll('[data-dir]'))b.onclick=()=>move(b.dataset.dir);
const keys={arrowup:'up',w:'up',arrowdown:'down',s:'down',arrowleft:'left',a:'left',arrowright:'right',d:'right',' ':'wait'};
window.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||e.repeat||paused())return;
 const k=e.key.toLowerCase();
 if(k==='escape'&&hintVisible){hintVisible=false;update({animate:false});return}
 // Space on a focused control keeps its native button activation.
 if(k===' '&&e.target?.closest?.('button, a'))return;
 if(Object.hasOwn(keys,k)){e.preventDefault();move(keys[k]);}
 else if(k==='z'){e.preventDefault();undo()}
 else if(k==='r'){e.preventDefault();doRewind()}else if(k==='q'){e.preventDefault();doRestart()}else if(k==='h'){e.preventDefault();$('hint').click()}
});
let touch=null;
canvas.addEventListener('pointerdown',e=>{
 if(e.pointerType==='mouse'&&e.button!==0)return;
 touch={id:e.pointerId,x:e.clientX,y:e.clientY};
 try{canvas.setPointerCapture(e.pointerId)}catch{}
});
canvas.addEventListener('pointerup',e=>{
 if(!touch||touch.id!==e.pointerId)return;
 const dx=e.clientX-touch.x,dy=e.clientY-touch.y;touch=null;
 if(Math.max(Math.abs(dx),Math.abs(dy))<14)return;
 move(Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up'));
});
canvas.addEventListener('pointercancel',()=>touch=null);
renderLevels();update({animate:false});
