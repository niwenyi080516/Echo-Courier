/**
 * Echo Courier — original canvas art and HUD-independent board renderer.
 * The engine has no dependency on this module: render(state) only observes.
 * Adapted to portrait and desktop layouts with a pixel-ratio-capped backing buffer.
 */
const CELL = 64, PAD = 20, TAU = Math.PI * 2;
const P = {
  bg:'#080f20', floor:'#14263d', floor2:'#162940', edge:'#283f57',
  grid:'#20344a', wall:'#293e55', wallTop:'#415b73', wallDark:'#152639',
  cyan:'#79f1e9', cyanDark:'#2e999e', cyanPale:'#c1fffa',
  gold:'#ffc96e', goldDark:'#ae7436', goldPale:'#fff1b8', white:'#e4f5ff',
  muted:'#617992', pink:'#f78ba5'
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
      this.anim={start:now(),duration:155,fromPlayer:this.displayPlayer||this.lastPlayer,toPlayer:player,fromEcho:this.displayEcho||this.lastEcho,toEcho:echo};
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
    let halo=c.createLinearGradient(0,0,w,h);halo.addColorStop(0,'#142548');halo.addColorStop(.52,'#0b192d');halo.addColorStop(1,'#0a1020');
    rounded(c,5,5,w-10,h-10,13,halo,'#30405a',1.4);
    rounded(c,13,13,w-26,h-26,7,'#091526','#31485e',1.2);
    // Thin luminous station-panel edges.
    for(let dx of [0,1])for(let dy of [0,1]){
      let x=dx?w-10:10,y=dy?h-10:10,sx=dx?-1:1,sy=dy?-1:1;
      line(c,x,y,x+sx*15,y,'#5a7f96',1.6);line(c,x,y,x,y+sy*13,'#5a7f96',1.6);
      circle(c,x+sx*4,y+sy*4,1.5,P.cyanDark);
    }
    for(let y=0;y<this.rows;y++)for(let x=0;x<this.cols;x++){let ch=grid[y]?.[x]||'#';this._floor(c,x,y,ch);}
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
    }
    let e=this.displayEcho,p=this.displayPlayer;
    if(e&&p&&Math.abs(e.x-p.x)<.12&&Math.abs(e.y-p.y)<.12){
      // Two distinct silhouettes remain identifiable even when sharing a tile.
      this._courier(c,e,true,-8,-3);
      this._courier(c,p,false,8,3);
    } else {
      if(e)this._courier(c,e,true);
      if(p)this._courier(c,p,false);
    }
    this.canvas.setAttribute('aria-label',`地图 ${this.cols} 列 ${this.rows} 行；邮差位置第 ${s.player.x+1} 列第 ${s.player.y+1} 行；第 ${s.turn||0} 拍；星钥 ${collected.size} / ${s.totalCrystals||0}；${s.echo?'回声已激活':'无回声'}；${s.status||''}`);
  }
  _floor(c,x,y,ch){
    let [a,b]=fitTile(x,y),v=hash(x,y);
    rounded(c,a+.7,b+.7,CELL-1.4,CELL-1.4,1.5,ch==='#'?'#0d1a2c':v<4?P.floor:P.floor2,'#1c3146',.8);
    if(ch==='#')return;
    const k=v%3;
    line(c,a+5,b+9,a+CELL-6,b+9,'#21384e',.8);
    line(c,a+5,b+CELL-7,a+CELL-6,b+CELL-7,'#0d1c2e',.8);
    if(k===0){line(c,a+8,b+13,a+8,b+21,'#314c64',.9);line(c,a+8,b+13,a+15,b+13,'#314c64',.9);}
    if(k===1){line(c,a+CELL-9,b+CELL-13,a+CELL-9,b+CELL-21,'#314c64',.9);line(c,a+CELL-9,b+CELL-13,a+CELL-16,b+CELL-13,'#314c64',.9);}
    if(k===2){for(let j=0;j<3;j++)circle(c,a+7+j*4,b+CELL-13,1,'#314c64');}
    if(ch==='.'&&v%7===0){
      // Tiny engraved detail, subordinate to game symbols.
      line(c,a+24,b+32,a+39,b+32,'#233c52',.7);
      line(c,a+32,b+25,a+32,b+39,'#233c52',.7);
    }
  }
  _wall(c,x,y,g){
    let [a,b]=fitTile(x,y),v=hash(x,y);
    let gradient=c.createLinearGradient(a,b,a,b+CELL);gradient.addColorStop(0,'#3b5269');gradient.addColorStop(1,'#293f55');
    // Depthy armored partitions and recessed service grille.
    rounded(c,a+2,b+6,CELL-4,CELL-5,5,'#0a1527','#0b1424',1);
    rounded(c,a+3,b+2,CELL-6,CELL-12,4,gradient,'#4a637b',1);
    rounded(c,a+9,b+9,CELL-18,CELL-25,3,v%3===0?'#253c52':'#2d465b','#20354b',1);
    line(c,a+8,b+CELL-12,a+CELL-8,b+CELL-12,'#14283c',2);
    line(c,a+8,b+5,a+CELL-8,b+5,'#526e83',1);
    for(let xx of [a+8,a+CELL-8]){circle(c,xx,b+7,1.35,'#90a6b6');}
    if(v%3===0){
      for(let j=0;j<4;j++)line(c,a+16,b+15+j*6,a+CELL-16,b+15+j*6,'#172d40',1.5);
    }else{
      line(c,a+13,b+13,a+CELL-18,b+13,'#567188',.8);
      line(c,a+13,b+13,a+13,b+CELL-22,'#48657a',.8);
      rounded(c,a+CELL-19,b+14,6,3,1,v%5===0?'#78d8d8':'#59768a');
      if(v%5===0)glow(c,a+CELL-16,b+15,10,'#5be9e922');
    }
    // Broken edges mark continuous neighbors while preserving wall tile boundaries.
    if(g[y]?.[x+1]==='#') line(c,a+CELL-3,b+13,a+CELL-3,b+CELL-16,'#1b3044',1);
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
  _start(c,x,y){
    let [a,b]=center(x,y);
    c.save();c.translate(a,b);
    rounded(c,-23,-23,46,46,8,'#28434d','#648a9b',1.3);
    rounded(c,-19,-19,38,38,5,'#17313d','#466272',1);
    // Origin: white outlined chevrons and center crosshair.
    poly(c,[[-9,7],[0,-6],[9,7]],null,'#b0c4cd',2.2);
    line(c,-9,12,9,12,'#8aa5b2',1.2);
    txt(c,'START',0,24,'#9fb4c3',8);
    c.restore();
  }
  _exit(c,x,y,ready){
    let [a,b]=center(x,y),col=ready?P.cyan:P.muted;
    c.save();c.translate(a,b);
    if(ready)glow(c,0,0,38,'#58efba55');
    rounded(c,-25,-25,50,50,9,'#132e3a',col,1.8);
    circle(c,0,0,20,ready?'#265a55':'#223747',col,1.4);
    c.setLineDash([3,4]);circle(c,0,0,15,null,col,1);c.setLineDash([]);
    // Mailbox icon, a distinct destination from the diamond pad.
    rounded(c,-11,-7,22,14,2,ready?'#88f7da':'#718da1',null);
    poly(c,[[-10,-6],[0,2],[10,-6]],null,'#224d55',1.5);
    line(c,-9,6,-3,0,'#224d55',1);line(c,9,6,3,0,'#224d55',1);
    txt(c,'EXIT',0,25,ready?P.cyanPale:'#b0bfca',8);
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
    let [a,b]=center(x,y);
    c.save();c.translate(a,b);
    let col=active?P.cyan:latched?'#75a49a':'#638aa0',fill=active?'#225b55':'#22384c';
    if(active)glow(c,0,0,36,'#57e7d24d');
    rounded(c,-24,-24,48,48,8,'#0f2233',col,1.4);
    rounded(c,-20,-20,40,40,6,fill,active?P.cyan:'#3a566d',1.4);
    poly(c,[[0,-14],[14,0],[0,14],[-14,0]],active?'#8de6d3':'#324e65',active?P.cyanPale:'#81a2b3',1.6);
    circle(c,0,0,5,active?'#e0ffef':'#0e2336',active?null:'#638aa0',1);
    for(let i of [-1,1])for(let j of [-1,1])circle(c,i*16,j*16,2,active?P.cyan:'#516c7e');
    txt(c,'P',0,25,active?P.cyanPale:'#b0becb',9);
    c.restore();
  }
  _gate(c,x,y,g,open){
    let [a,b]=center(x,y);
    c.save();c.translate(a,b);
    const left=g[y]?.[x-1]==='#',right=g[y]?.[x+1]==='#',up=g[y-1]?.[x]==='#',down=g[y+1]?.[x]==='#';
    // Gate spans a corridor. Choose orientation from adjacent walls.
    if((up?1:0)+(down?1:0)>(left?1:0)+(right?1:0))c.rotate(Math.PI/2);
    let col=open?P.cyan:P.pink;
    rounded(c,-30,-15,60,30,7,'#101b30','#48627c',1.4);
    rounded(c,-27,-11,54,22,4,'#152b41','#324d63',1);
    if(!open){
      for(let j=-18;j<=18;j+=9){
        rounded(c,j-3,-8,6,16,1,'#6b4056','#a45f79',.65);
        line(c,j-1,-6,j-1,6,'#e28aa3',1);
      }
      rounded(c,-7,-6,14,12,3,'#1a2337','#f4a2b9',1.2);
      circle(c,0,0,2.3,col);
    }else{
      // Door stacks disappear into paired rails, leaving a visible open channel.
      rounded(c,-26,-9,9,18,3,'#276d71',col,1);
      rounded(c,17,-9,9,18,3,'#276d71',col,1);
      line(c,-15,0,15,0,'#6be9da88',1.3);
      poly(c,[[-5,-4],[2,0],[-5,4]],null,col,1.4);
    }
    for(let j of [-1,1]){rounded(c,j*29-4,-17,8,34,2,'#425670','#5c7891',.8);circle(c,j*29,-10,2.1,col);}
    c.restore();
  }
  _courier(c,p,echo,ox=0,oy=0){
    const [x,y]=center(p.x,p.y);
    c.save();c.translate(x+ox,y+oy);
    let hot=echo?P.cyan:P.gold,light=echo?P.cyanPale:P.goldPale,shadow=echo?'#1e6e7d':'#a96c37';
    glow(c,0,0,32,echo?'#5ef6eb4c':'#ffbd574a');
    // Shadow and feet. Courier shape is a suit & satchel silhouette.
    c.fillStyle=echo?'#105d7055':'#050a18a0';c.beginPath();c.ellipse(0,20,17,6,0,0,TAU);c.fill();
    if(echo){
      c.globalAlpha=.78;
      c.setLineDash([2.5,3.5]);circle(c,0,0,25,null,hot,1.3);c.setLineDash([]);
    }
    rounded(c,-13,12,9,10,2,shadow,hot,.8);
    rounded(c,4,12,9,10,2,shadow,hot,.8);
    rounded(c,-19,0,7,15,3,shadow,hot,.8);
    rounded(c,12,0,7,15,3,shadow,hot,.8);
    let suit=c.createLinearGradient(0,-7,0,16);suit.addColorStop(0,echo?'#4bacb2':'#e8ae59');suit.addColorStop(1,echo?'#215c6a':'#a96330');
    rounded(c,-14,-5,28,23,6,suit,hot,1.15);
    rounded(c,-10,2,20,14,3,echo?'#173e50':'#573844',hot,.8);
    // Mail/packet chest badge.
    rounded(c,-6,5,12,7,1,light);
    poly(c,[[-5,5.5],[0,9.5],[5,5.5]],null,shadow,.9);
    // Helmet with visor, tiny highlights and antenna.
    rounded(c,-15,-20,30,24,9,echo?'#72c8ce':'#f7c171',light,1.2);
    rounded(c,-11,-15,22,13,5,echo?'#1c5266':'#2d3046',shadow,1.1);
    rounded(c,-7,-12,11,3,1.2,echo?P.cyan:'#d0e6fb');
    circle(c,8,-9.5,1.4,echo?P.cyan:light);
    line(c,8,-19,12,-24,hot,1.4);circle(c,12,-24,1.9,light);
    if(echo){
      // Translucent replay marker independent of hue.
      c.globalAlpha=1;poly(c,[[-5,-29],[0,-35],[5,-29]],light);
    }else{
      poly(c,[[-5,-29],[0,-35],[5,-29]],hot);
    }
    c.restore();
  }
}
