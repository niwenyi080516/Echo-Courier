import {createGame,step,rewind,restart} from './engine.mjs';
import {levels} from './levels.mjs';
import {Renderer} from './renderer.mjs';

const $=id=>document.getElementById(id), KEY='echo-courier-progress-v1';
let progress={best:{},last:0};
try {
 const raw=JSON.parse(localStorage.getItem(KEY)||'null');
 if(raw&&typeof raw==='object'){progress.best=raw.best&&typeof raw.best==='object'?Object.fromEntries(Object.entries(raw.best).filter(([k,v])=>Number.isInteger(+k)&&+k>=0&&+k<levels.length&&Number.isFinite(v)&&v>=0)):{};progress.last=Number.isInteger(raw.last)&&raw.last>=0&&raw.last<levels.length?raw.last:0}
}catch{}
function save(){try{localStorage.setItem(KEY,JSON.stringify(progress))}catch{}}
let index=progress.last,state=createGame(levels[index]),totalMoves=0,rewinds=0,hintVisible=false,renderedWin=false;
const canvas=$('map'),renderer=new Renderer(canvas),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const parFor=l=>l.par||Math.max(1,(l.solution?.record?.length||0)+(l.solution?.play?.length||0));
const pad=n=>String(n).padStart(2,'0');
function label(i){return levels[i].name || ('站点 '+pad(i+1))}
function renderLevels(){
 const container=$('levels');container.replaceChildren();
 levels.forEach((l,i)=>{
  const b=document.createElement('button'),best=progress.best[i];b.className='level-button'+(i===index?' current':'')+(Number.isFinite(best)?' done':'');
  b.setAttribute('aria-label','第 '+(i+1)+' 站：'+label(i)+(Number.isFinite(best)?'，已完成，最佳 '+best+' 拍':''));
  b.setAttribute('aria-current',i===index?'true':'false');
  const title=document.createElement('span');title.textContent=pad(i+1);
  const sub=document.createElement('small');sub.textContent=Number.isFinite(best)?best+' 拍':'—';
  b.append(title,sub);b.addEventListener('click',()=>loadLevel(i));container.append(b);
 });
 $('progress').textContent=Object.keys(progress.best).length+'/'+levels.length;
}
function update({animate=true}={}){
 const l=levels[index], echo=state.echoPath.length>0;
 $('level-num').textContent=pad(index+1);
 $('level-name').textContent=label(index);
 $('subtitle').textContent=l.subtitle||'收集星钥并穿过出口。';
 $('sector').textContent=state.won?'投递成功':Number.isFinite(progress.best[index])?'已解锁档案':'档案未完成';
 $('crystals').textContent=state.collected.length+' / '+state.totalCrystals;
 $('moves').textContent=totalMoves;
 const hasPlates=l.grid.some(s=>s.includes('P'));
 $('gate').textContent=!hasPlates?'无锁 · 自由通行':state.gatesOpen?'✓ 已充能 · 通行':'▣ 需要同步压力板';
 $('frame-state').textContent=state.won?'✓ 投递成功':echo?'● 回声已激活':'● 正在记录';
 $('status').textContent=state.status;
 $('rewind').disabled=state.path.length<2||state.won;
 $('wait').disabled=state.won;
 $('echo-title').textContent=echo?'时间回声已生成':'暂无回声';
 const len=state.echoPath.length-1;
 $('echo-beat').textContent=echo?Math.min(state.turn,len)+' / '+len+' 拍':state.turn+' 拍';
 $('traceFill').style.width=echo?(len>0?Math.min(100,state.turn/len*100):100)+'%':'0%';
 $('echo-desc').textContent=echo?(state.turn>=len?'回声已到终点，会停在那里。':'回声正在同步重演路线，每次行动推进一拍。'):(hasPlates?'走到一块压力板，按「生成回声」。你回起点，回声将在最后位置停下。':'收集全部星钥并到出口。每一步都会被记住，后面的站点需要回声协作。');
 $('hint-content').textContent=l.hint||'仔细观察压力板和门的位置。';
 $('hint-content').hidden=!hintVisible;
 $('hint').textContent=hintVisible?'✧ 收起提示':'✧ 获取关卡提示';
 for(const b of document.querySelectorAll('[data-dir]'))b.disabled=state.won;
 canvas.setAttribute('aria-label',label(index)+'：当前位置第 '+(state.player.x+1)+' 列、第 '+(state.player.y+1)+' 行，已收集 '+state.collected.length+' 枚星钥。'+state.status);
 renderer.render(state,{animate:animate&&!reduced});
 if(state.won&&!renderedWin){renderedWin=true;win()}
}
function loadLevel(i){
 if(!Number.isInteger(i)||i<0||i>=levels.length)return;
 if($('win-modal').open)$('win-modal').close();
 index=i;progress.last=i;save();state=createGame(levels[i]);totalMoves=0;rewinds=0;hintVisible=false;renderedWin=false;
 renderLevels();update({animate:false});
}
function move(dir){
 if(state.won||$('help-modal').open||$('win-modal').open)return;
 const old=state.turn,next=step(state,dir);
 if(next.turn>old)totalMoves++;
 state=next;update();
}
function doRewind(){
 if(state.won||state.path.length<2||$('help-modal').open||$('win-modal').open)return;
 state=rewind(state);rewinds++;update({animate:false});
}
function doRestart(){
 if($('win-modal').open)$('win-modal').close();
 state=restart(state);totalMoves=0;rewinds=0;renderedWin=false;update({animate:false});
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
$('next').onclick=()=>loadLevel((index+1)%levels.length);
$('win-close').onclick=()=>$('win-modal').close();
$('help').onclick=()=>{if(!$('help-modal').open)$('help-modal').showModal()};
$('help-close').onclick=()=>$('help-modal').close();
$('hint').onclick=()=>{hintVisible=!hintVisible; update({animate:false})};
$('rewind').onclick=doRewind;$('restart').onclick=doRestart;$('wait').onclick=()=>move('wait');
for(const b of document.querySelectorAll('[data-dir]'))b.onclick=()=>move(b.dataset.dir);
const keys={arrowup:'up',w:'up',arrowdown:'down',s:'down',arrowleft:'left',a:'left',arrowright:'right',d:'right',' ':'wait'};
window.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||e.repeat||$('help-modal').open||$('win-modal').open)return;
 const k=e.key.toLowerCase();if(Object.hasOwn(keys,k)){e.preventDefault();move(keys[k]);}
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
