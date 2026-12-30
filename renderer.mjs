import {activeChannel,cartPositions} from './engine.mjs?v=4';
/**
 * Echo Courier — original canvas art and HUD-independent board renderer.
 * The engine has no dependency on this module: render(state) only observes.
 * Adapted to portrait and desktop layouts with a pixel-ratio-capped backing buffer.
 */
const CELL = 64, PAD = 20, TAU = Math.PI * 2;
const P = {
  bg:'#172a2c', floor:'#344d44', floor2:'#395348', edge:'#597062',
  grid:'#2c443d', wall:'#5d7062', wallTop:'#9b9d81', wallDark:'#1a3530',
  cyan:'#9eddd7', cyanDark:'#4d928f', cyanPale:'#d1f4ea',
  gold:'#fbc263', goldDark:'#a76037', goldPale:'#fff0bc', white:'#f0ead5',
  muted:'#a2ad9b', pink:'#eaa181'
};
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const lerp = (a,b,t)=>a+(b-a)*t;
const ease = t=>1-(1-t)**3;
const pos = v=>v ? {x:v.x,y:v.y} : null;
const same = (a,b)=>!!a&&!!b&&a.x===b.x&&a.y===b.y;
const mixPos = (a,b,t)=>!b?null:!a?b:{x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t)};
const has = (p,x,y)=>!!p&&p.x===x&&p.y===y;
const hash = (x,y)=>((x*19+y*53+x*y*7)%11+11)%11;
const now = ()=>typeof performance!=='undefined'?performance.now():Date.now();
const raf = (f)=>typeof requestAnimationFrame==='function'?requestAnimationFrame(f):setTimeout(()=>f(now()),16);
const caf = (id)=>typeof cancelAnimationFrame==='function'?cancelAnimationFrame(id):clearTimeout(id);

function pathRound(c,x,y,w,h,r){
  r=clamp(r,0,Math.min(w,h)/2);
  c.beginPath();
  c.moveTo(x+r,y); c.lineTo(x+w-r,y); c.quadraticCurveTo(x+w,y,x+w,y+r);
  c.lineTo(x+w,y+h-r); c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  c.lineTo(x+r,y+h); c.quadraticCurveTo(x,y+h,x,y+h-r);
  c.lineTo(x,y+r); c.quadraticCurveTo(x,y,x+r,y); c.closePath();
}
function rounded(c,x,y,w,h,r,fill,stroke,line=1){
  pathRound(c,x,y,w,h,r); if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke();}
}
function poly(c,pts,fill,stroke,line=1){
  c.beginPath(); c.moveTo(pts[0][0],pts[0][1]); for(let j=1;j<pts.length;j++)c.lineTo(pts[j][0],pts[j][1]); c.closePath();
  if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke();}
}
function line(c,x1,y1,x2,y2,col,w=1){
  c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=col;c.lineWidth=w;c.stroke();
}
function circle(c,x,y,r,fill,stroke,lineW=1){
  c.beginPath(); c.arc(x,y,r,0,TAU); if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=lineW;c.stroke();}
}
function glow(c,x,y,r,color){
  let g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'#00000000');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function center(x,y){return [PAD+(x+.5)*CELL,PAD+(y+.5)*CELL];}
function fitTile(x,y){return [PAD+x*CELL,PAD+y*CELL];}
function txt(c,value,x,y,col,size=10){
  c.fillStyle=col;c.font=`700 ${size}px ui-monospace, SFMono-Regular, Consolas, monospace`;
  c.textAlign='center';c.textBaseline='middle';c.fillText(value,x,y);
}

export class Renderer{
  constructor(canvas){
    if(!canvas||typeof canvas.getContext!=='function') throw new TypeError('Renderer requires a canvas element');
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});
    if(!this.ctx) throw new Error('Canvas 2D unavailable');
    this.state=null;this.anim=null;this.frame=0;this.level=null;this.turn=0;
    this.lastPlayer=null;this.lastEcho=null;this.displayPlayer=null;this.displayEcho=null;
    this.cols=0;this.rows=0;this.logicalW=0;this.logicalH=0;this.pixelW=0;this.pixelH=0;
    this.canvas.style.display='block';
    this.canvas.style.width='100%';
    this.canvas.style.height='auto';
    this.canvas.style.touchAction='none';
    this.canvas.setAttribute('role','img');
    this.canvas.setAttribute('aria-label','回声邮差游戏地图');
    this.onResize=()=>{if(this.state){let changed=this._size();if(changed)this._draw();}};
    this.observer=typeof ResizeObserver==='function'?new ResizeObserver(this.onResize):null;
    this.observer?.observe(canvas);
    if(typeof window!=='undefined')window.addEventListener('resize',this.onResize,{passive:true});
  }
  /** Update board and animate one tile action. Call after every engine action. */
  render(state,{animate=true}={}){
    if(!state?.level?.grid?.length)return;
    const level=state.level,player=pos(state.player),echo=pos(state.echo),turn=Number(state.turn)||0;
    const continuous=this.level===level&&turn===this.turn+1;
    this.state=state;this._size();
    const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    const motion=animate&&!reduced&&continuous&&player&&(!same(this.lastPlayer,player)||!!echo&&(!same(this.lastEcho,echo)));
    if(this.frame)caf(this.frame);this.frame=0;
    if(motion){
      this.anim={start:now(),duration:155,fromPlayer:this.displayPlayer||this.lastPlayer,toPlayer:player,fromEcho:this.lastEcho&&echo&&Math.abs(this.lastEcho.x-echo.x)+Math.abs(this.lastEcho.y-echo.y)>1?echo:this.displayEcho||this.lastEcho,toEcho:echo};
      this._tick(this.anim.start);
    } else {
      this.anim=null;this.displayPlayer=player;this.displayEcho=echo;this._draw();
    }
    this.level=level;this.turn=turn;this.lastPlayer=player;this.lastEcho=echo;
  }
  resize(){if(this.state){this._size();this._draw();}}
  destroy(){if(this.frame)caf(this.frame);this.frame=0;this.anim=null;this.observer?.disconnect();if(typeof window!=='undefined')window.removeEventListener('resize',this.onResize);}
  _size(){
    const grid=this.state.level.grid, rows=grid.length, cols=Math.max(...grid.map(r=>r.length));
    if(!rows||!cols)return false;
    let logicalW=cols*CELL+2*PAD,logicalH=rows*CELL+2*PAD;
    const aspect=logicalW/logicalH;
    this.canvas.style.aspectRatio=`${logicalW} / ${logicalH}`;
    const rect=this.canvas.getBoundingClientRect();
    let cssW=rect.width||this.canvas.clientWidth||logicalW;
    let dpr=clamp(typeof window!=='undefined'?(window.devicePixelRatio||1):1,1,2.5);
    // Backing resolution follows actual displayed width, not a fixed desktop width.
    const pw=Math.max(1,Math.round(cssW*dpr)),ph=Math.max(1,Math.round(pw/aspect));
    let changed=pw!==this.pixelW||ph!==this.pixelH||logicalW!==this.logicalW||logicalH!==this.logicalH;
    this.cols=cols;this.rows=rows;this.logicalW=logicalW;this.logicalH=logicalH;
    if(pw!==this.pixelW||ph!==this.pixelH){this.canvas.width=pw;this.canvas.height=ph;this.pixelW=pw;this.pixelH=ph;}
    return changed;
  }
  _tick(t){
    if(!this.anim)return;
    const a=this.anim,p=clamp((t-a.start)/a.duration,0,1),k=ease(p);
    this.displayPlayer=mixPos(a.fromPlayer,a.toPlayer,k);
    this.displayEcho=mixPos(a.fromEcho,a.toEcho,k);
    this._draw();
    if(p<1){this.frame=raf(v=>this._tick(v));}else{this.frame=0;this.anim=null;}
  }
  _draw(){
    const s=this.state;if(!s)return;const c=this.ctx;
    const w=this.logicalW,h=this.logicalH,grid=s.level.grid;
    c.setTransform(this.pixelW/w,0,0,this.pixelH/h,0,0);
    c.fillStyle=P.bg;c.fillRect(0,0,w,h);
    // An engraved postal routing tray: matte ink, brass registration marks.
    rounded(c,5,5,w-10,h-10,4,'#213a37','#40574b',1.6);
    rounded(c,12,12,w-24,h-24,2,'#203631','#738373',1);
    for (const dx of [0,1]) for (const dy of [0,1]){
      const x=dx?w-9:9,y=dy?h-9:9,sx=dx?-1:1,sy=dy?-1:1;
      line(c,x,y,x+sx*14,y,'#beae7a',1.2);
      line(c,x,y,x,y+sy*14,'#beae7a',1.2);
      circle(c,x+sx*4,y+sy*4,1.3,'#bbaf80');
    }
    for(let y=0;y<this.rows;y++)for(let x=0;x<this.cols;x++){let ch=grid[y]?.[x]||'#';this._floor(c,x,y,ch);}
    // Inlaid rails: the entire patrol itinerary is visible, even when stationary.
    for(const rail of s.level.carts||[]){
      c.save();c.setLineDash([3,5]);
      for(let i=0;i<rail.length;i++){
        const a=center(...rail[i]),b=center(...rail[(i+1)%rail.length]);
        line(c,...a,...b,'#ddab8270',3);
      }
      c.restore();
    }
    // Draw replay path under objects, showing the echo's recorded itinerary.
    this._trail(c,s);
    const collected=new Set(s.collected||[]);
    const ready=collected.size>=s.totalCrystals&&(!grid.some(r=>r.includes('P'))||s.gatesOpen);
    for(let y=0;y<this.rows;y++)for(let x=0;x<this.cols;x++){
      let ch=grid[y]?.[x]||'#';
      if(ch==='#')this._wall(c,x,y,grid);
      else if(ch==='S')this._start(c,x,y);
      else if(ch==='E')this._exit(c,x,y,ready);
      else if(ch==='*'&&!collected.has(`${x},${y}`))this._crystal(c,x,y);
      else if(ch==='P')this._plate(c,x,y,has(s.player,x,y)||has(s.echo,x,y),s.gatesOpen);
      else if(ch==='G')this._gate(c,x,y,grid,s.gatesOpen);
      else if('abAB'.includes(ch))this._signal(c,x,y,ch,activeChannel(s,ch.toLowerCase()));
    }
    const carts=cartPositions(s),targets=cartPositions(s,1);
    for(const [i,target] of targets.entries())this._cartTarget(c,carts[i],target);
    for(const cart of carts)this._cart(c,cart);
    let e=this.displayEcho,p=this.displayPlayer;
    if(e&&p&&Math.abs(e.x-p.x)<.12&&Math.abs(e.y-p.y)<.12){
      // Two distinct silhouettes remain identifiable even when sharing a tile.
      this._courier(c,e,true,-8,-3);
      this._courier(c,p,false,8,3);
    } else {
      if(e)this._courier(c,e,true);
      if(p)this._courier(c,p,false);
    }
    if(s.fault){
      const [x,y]=center(s.player.x,s.player.y);c.save();c.translate(x,y);
      rounded(c,-30,-30,60,60,4,'#972b292d','#ffc3a5',3);
      for(const i of [-1,1])for(const j of [-1,1]){line(c,i*28,j*28,i*18,j*28,'#e96348',5);line(c,i*28,j*28,i*28,j*18,'#e96348',5);}
      c.restore();
    }
    this.canvas.setAttribute('aria-label',`地图 ${this.cols} 列 ${this.rows} 行；邮差位置第 ${s.player.x+1} 列第 ${s.player.y+1} 行；第 ${s.turn||0} 拍；星钥 ${collected.size} / ${s.totalCrystals||0}；${s.echo?'回声已激活':'无回声'}；${s.status||''}`);
  }
  _floor(c,x,y,ch){
    const [a,b]=fitTile(x,y),v=hash(x,y);
    rounded(c,a+.5,b+.5,CELL-1,CELL-1,1,ch==='#'?'#203631':v<4?P.floor:P.floor2,P.grid,1);
    if(ch==='#')return;
    // Hairlines and small print marks; no visual noise around interactive objects.
    line(c,a+6,b+6,a+CELL-7,b+6,'#52675a',.7);
    line(c,a+6,b+CELL-6,a+CELL-7,b+CELL-6,'#2b443b',.7);
    if(v%3===0){for(let j=0;j<3;j++)circle(c,a+7+j*4,b+CELL-11,.8,'#88947b');}
    if(ch==='.'&&v%7===0){
      line(c,a+28,b+32,a+36,b+32,'#667b66',.8);
      line(c,a+32,b+28,a+32,b+36,'#667b66',.8);
    }
  }
  _wall(c,x,y,g){
    const [a,b]=fitTile(x,y),v=hash(x,y);
    // Industrial cabinets, rendered with three flat inks instead of chrome gradients.
    const top=v<4?'#7d8a72':v<8?'#758371':'#84917a';
    rounded(c,a+2,b+5,CELL-4,CELL-6,3,'#152d2b','#1a302e',1);
    rounded(c,a+3,b+2,CELL-6,CELL-12,3,top,'#384c41',1);
    line(c,a+6,b+5,a+CELL-6,b+5,'#aab098',1.3);
    poly(c,[[a+3,b+CELL-10],[a+CELL-3,b+CELL-10],[a+CELL-6,b+CELL-3],[a+5,b+CELL-3]],'#41594d');
    const panel=v%3===0;
    rounded(c,a+9,b+10,CELL-18,CELL-26,2,panel?'#485e4f':'#6a7e69','#536858',.8);
    if(panel){
      for(let j=0;j<4;j++) {
        line(c,a+15,b+17+j*6,a+CELL-15,b+17+j*6,'#243f35',2);
        line(c,a+15,b+19+j*6,a+CELL-15,b+19+j*6,'#7a8970',.7);
      }
    }else{
      line(c,a+14,b+14,a+CELL-17,b+14,'#98a18a',.8);
      line(c,a+14,b+14,a+14,b+CELL-23,'#98a18a',.8);
      rounded(c,a+CELL-20,b+22,5,13,1,'#3c5548');
      if(v===5)rounded(c,a+20,b+CELL-23,17,4,0,'#ba7953');
    }
    for(const xx of [a+8,a+CELL-8]){
      circle(c,xx,b+7,1.5,'#c1c2a3','#495c4f',.6);
      circle(c,xx,b+CELL-13,1.2,'#455f50');
    }
    if(g[y]?.[x+1]==='#')line(c,a+CELL-3,b+12,a+CELL-3,b+CELL-15,'#263e36',1);
  }
  _trail(c,s){
    if(!s.echoPath||s.echoPath.length<2)return;
    c.save();c.setLineDash([2,5]);c.strokeStyle='#4fe4db55';c.lineWidth=2;c.lineCap='round';c.beginPath();
    let prev=null;
    for(const p of s.echoPath){
      if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;let [x,y]=center(p.x,p.y);
      if(!prev)c.moveTo(x,y);else if(Math.abs(prev.x-p.x)+Math.abs(prev.y-p.y)<=1)c.lineTo(x,y);else c.moveTo(x,y);
      prev=p;
    }
    c.stroke();c.setLineDash([]);
    const last=s.echoPath[s.echoPath.length-1];if(last){let [x,y]=center(last.x,last.y);circle(c,x,y,5,null,'#55d9d780',1.4);circle(c,x,y,1.4,'#55d9d7');}
    c.restore();
  }
  _signal(c,x,y,ch,active){
    const [a,b]=center(x,y),one=ch.toLowerCase()==='a',pad=ch===ch.toLowerCase(),ink=one?'#edb264':'#9bd9dc',light=one?'#fff1ae':'#dcf6ed';
    c.save();c.translate(a,b);
    if(pad){
      if(one)circle(c,0,0,24,'#263c35',ink,1.8);
      else poly(c,[[0,-26],[26,0],[0,26],[-26,0]],'#233d3d',ink,1.8);
      circle(c,0,0,15,active?ink:'#405049',active?light:ink,2);
      txt(c,one?'I':'II',0,1,active?'#26392f':ink,18);
      for(const i of [-1,1])circle(c,i*19,0,1.8,active?light:ink);
    }else{
      rounded(c,-26,-22,52,44,3,'#293d36','#8b9680',1.5);
      for(const i of [-1,1]){
        rounded(c,i*21-3,-18,6,36,2,active?ink:'#7b8171',ink,1);
        if(!active){line(c,i*19,-13,i*3,9,ink,5);line(c,i*19,12,i*3,-8,ink,3);}
      }
      if(active){c.setLineDash([2,4]);line(c,-14,0,14,0,ink,1.5);c.setLineDash([]);}
      rounded(c,-10,-25,20,12,1,active?light:'#344a40',ink,1);
      txt(c,one?'I':'II',0,-18.5,active?'#26392f':ink,10);
    }
    c.restore();
  }
  _cartTarget(c,p,q){
    const [x,y]=center(q.x,q.y),dx=q.x-p.x,dy=q.y-p.y;
    c.save();c.translate(x,y);c.setLineDash([6,3]);
    rounded(c,-28,-28,56,56,5,'#d7523226','#ff9e74',2.2);c.setLineDash([]);
    if(dx||dy){c.rotate(Math.atan2(dy,dx));poly(c,[[16,-6],[23,0],[16,6]],'#ffb08c','#623a32',1);}
    c.restore();
  }
  _cart(c,p){
    const [x,y]=center(p.x,p.y);c.save();c.translate(x,y);
    rounded(c,-19,-15,38,29,4,'#b85338','#2c362c',2);
    rounded(c,-16,-18,32,6,2,'#f2b18c','#513a2c',1.2);
    for(const i of [-1,1])circle(c,i*12,16,4,'#393c33','#d0b386',1.4);
    rounded(c,-10,-6,20,13,1,'#f3d9ab','#65382c',1.2);
    poly(c,[[-9,-5],[0,2],[9,-5]],null,'#995f41',1.4);
    circle(c,15,9,2.2,'#ffe69f');c.restore();
  }
  _start(c,x,y){
    const [a,b]=center(x,y);
    c.save();c.translate(a,b);
    rounded(c,-24,-24,48,48,4,'#2a403a','#acb39a',1.4);
    c.setLineDash([3,3]);rounded(c,-20,-20,40,40,1.5,null,'#9da98b',1);c.setLineDash([]);
    poly(c,[[-10,7],[0,-7],[10,7]],null,'#d0d5ba',2.2);
    line(c,-10,12,10,12,'#a7af98',1.3);
    
    c.restore();
  }
  _exit(c,x,y,ready){
    const [a,b]=center(x,y),col=ready?P.cyan:'#9da890';
    c.save();c.translate(a,b);
    if(ready)glow(c,0,0,35,'#aee6cc38');
    rounded(c,-25,-25,50,50,5,'#1c3530',col,1.6);
    rounded(c,-20,-20,40,40,2,ready?'#7bada0':'#576c5b','#2b473b',1);
    // Destination is a double-lined postal stamp, not a generic glowing portal.
    c.setLineDash([1.5,2.5]);rounded(c,-16,-16,32,32,1,null,ready?'#d5ead2':'#9aaa91',1);c.setLineDash([]);
    rounded(c,-11,-7,22,14,1,ready?'#f2f1d2':'#c2c6a5');
    poly(c,[[-10,-6],[0,2],[10,-6]],null,'#425c50',1.5);
    line(c,-9,6,-3,0,'#425c50',1);line(c,9,6,3,0,'#425c50',1);
    txt(c,'EXIT',0,27,ready?P.cyanPale:'#d4d6b8',7);
    c.restore();
  }
  _crystal(c,x,y){
    let [a,b]=center(x,y);
    c.save();c.translate(a,b);
    glow(c,0,0,33,'#ffbc5e68');
    c.fillStyle='#090f1b88';c.beginPath();c.ellipse(0,15,13,5,0,0,TAU);c.fill();
    poly(c,[[0,-19],[11,-5],[8,10],[0,16],[-9,10],[-11,-5]],'#d8903c','#ffe4a5',1.5);
    poly(c,[[0,-19],[3,-5],[11,-5]],'#fff2b5');
    poly(c,[[0,-19],[-11,-5],[3,-5]],'#ffc96e');
    poly(c,[[-11,-5],[0,16],[3,-5]],'#eea848');
    poly(c,[[3,-5],[11,-5],[0,16]],'#a9652c');
    line(c,-7,-5,6,-5,'#ffe8b0',.9);
    circle(c,13,-13,1.3,'#fff3c2');circle(c,-13,8,1,'#ffd38b');
    c.restore();
  }
  _plate(c,x,y,active,latched){
    const [a,b]=center(x,y);
    c.save();c.translate(a,b);
    const col=active?P.cyan:latched?'#a1c4a6':'#88b7af',fill=active?'#558e81':'#355f5d';
    rounded(c,-24,-24,48,48,5,'#203c39',col,1.6);
    rounded(c,-19,-19,38,38,3,fill,active?P.cyan:'#557e77',1.2);
    poly(c,[[0,-14],[14,0],[0,14],[-14,0]],active?'#c2ddbb':'#447572',active?P.cyanPale:'#acd0c4',1.7);
    circle(c,0,0,4.5,active?'#f0f4d1':'#274f4e',active?null:'#8abbb1',1);
    for(const i of [-1,1])for(const j of [-1,1])circle(c,i*16,j*16,1.9,active?'#e8efd0':'#9cbca8');
    txt(c,'P',0,27,active?P.cyanPale:'#b3d1be',8);
    c.restore();
  }
  _gate(c,x,y,g,open){
    const [a,b]=center(x,y);
    c.save();c.translate(a,b);
    const left=g[y]?.[x-1]==='#',right=g[y]?.[x+1]==='#',up=g[y-1]?.[x]==='#',down=g[y+1]?.[x]==='#';
    if((up?1:0)+(down?1:0)>(left?1:0)+(right?1:0))c.rotate(Math.PI/2);
    const col=open?P.cyan:P.pink;
    rounded(c,-30,-15,60,30,5,'#263c34','#a3ab91',1.4);
    rounded(c,-27,-11,54,22,2,'#233c34','#637867',1);
    if(!open){
      for(let j=-18;j<=18;j+=9){
        rounded(c,j-3,-8,6,16,1,'#9a5439','#efab76',.65);
        line(c,j+2,-5,j-2,3,'#efd797',1.4);
      }
      rounded(c,-7,-7,14,14,2,'#583c2d','#f3bc8a',1.2);
      // Distinct lock glyph in the blocked channel.
      rounded(c,-3,-1,6,5,1,'#f2d39a');
      c.beginPath();c.arc(0,-1,2.4,Math.PI,TAU);c.strokeStyle='#f2d39a';c.lineWidth=1.2;c.stroke();
    }else{
      rounded(c,-26,-9,9,18,2,'#528e81',col,1);
      rounded(c,17,-9,9,18,2,'#528e81',col,1);
      line(c,-15,0,15,0,'#8ed7c58c',1.3);
      poly(c,[[-5,-4],[2,0],[-5,4]],null,col,1.5);
    }
    for(const j of [-1,1]){
      rounded(c,j*29-4,-17,8,34,2,'#7a8970','#aab399',.9);
      circle(c,j*29,-10,2.2,col,'#364b3d',.6);
    }
    c.restore();
  }
  _courier(c,p,echo,ox=0,oy=0){
    const [x,y]=center(p.x,p.y);
    c.save();c.translate(x+ox,y+oy);
    const lineInk=echo?'#366a67':'#413e30',hot=echo?P.cyan:P.gold,
      cream=echo?'#a6d8d0':'#f6e5b7',side=echo?'#629b9b':'#d5b981',
      jacket=echo?'#507f7b':'#c07143',black='#243c3a';
    // Hand-drawn-style courier silhouette: brass helmet and oversized post satchel.
    c.fillStyle='#0d292955';c.beginPath();c.ellipse(0,21,19,5,0,0,TAU);c.fill();
    if(echo){c.globalAlpha=.85;c.setLineDash([3,3.6]);circle(c,0,0,26,null,hot,1.6);c.setLineDash([]);}
    rounded(c,-14,12,12,10,2,lineInk,black,1.2);
    rounded(c,3,12,12,10,2,lineInk,black,1.2);
    rounded(c,-15,-3,31,22,5,jacket,black,1.8);
    rounded(c,-19,0,8,13,3,side,black,1.1);
    rounded(c,12,-1,8,15,3,jacket,black,1.1);
    // The woven strap crosses the cream uniform.
    poly(c,[[-12,-3],[-8,-5],[12,12],[8,15]],lineInk,black,.9);
    rounded(c,-1,3,17,15,2,echo?'#74b3ac':'#e3b26b',black,1.4);
    poly(c,[[0,4],[7,10],[15,4]],null,lineInk,1);
    circle(c,7,12,1.3,black);
    // Visor and two tiny rivets form a readable, friendly face at all map scales.
    rounded(c,-17,-23,34,26,9,cream,black,1.9);
    rounded(c,-12,-18,25,15,5,black,lineInk,1);
    rounded(c,-10,-16,10,2.5,1,echo?P.cyan:'#e9cf93');
    circle(c,5,-10,2,cream);circle(c,-4,-10,2,cream);
    rounded(c,-19,-16,4,11,1.5,side,black,.9);
    rounded(c,15,-16,4,11,1.5,side,black,.9);
    line(c,9,-23,13,-29,lineInk,1.5);circle(c,13,-29,2.2,hot,black,.7);
    if(echo)c.globalAlpha=1;
    poly(c,[[-4,-31],[0,-35],[4,-31],[0,-28]],hot,black,.8);
    c.restore();
  }
}
