import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,step,rewind,restart,cartPositions,activeChannel,tileAt} from './engine.mjs';
import {nightLevels} from './night.mjs';

const dirs={L:'left',R:'right',U:'up',D:'down',W:'wait'};
const walk=(s,path)=>[...path].reduce((curr,k)=>step(curr,dirs[k]),s);

for(const [i,l] of nightLevels.entries()){
 test('夜班 N'+(i+1)+' '+l.name+'：完整录带、通闸、提取全部星钥、标准拍送达',()=>{
  let s=createGame(l),forecast,crossed=new Set();
  for(const k of l.tape){s=step(s,dirs[k]);assert.ok(!s.fault&&!s.won);}
  const recorded=s.path;
  s=rewind(s);assert.match(s.status,/循环/);
  for(const [j,k] of [...l.play].entries()){
   const before=s;forecast=cartPositions(s,1);s=step(s,dirs[k]);
   assert.deepEqual(cartPositions(s),forecast);
   assert.deepEqual(s.echo,recorded[s.turn%recorded.length]);
   assert.ok(!s.fault);assert.equal(s.won,j===l.play.length-1);
   const tile=tileAt(s,s.player.x,s.player.y);
   if('AB'.includes(tile)&&(s.player.x!==before.player.x||s.player.y!==before.player.y)){
    crossed.add(tile);assert.ok(activeChannel(before,tile.toLowerCase()));
   }
  }
  assert.equal(s.collected.length,s.totalCrystals);
  assert.equal(l.tape.length+l.play.length,l.par);
  assert.ok(crossed.has('A'));if(l.grid.some(r=>r.includes('B')))assert.ok(crossed.has('B'));
  assert.equal(JSON.stringify(l.grid),JSON.stringify(s.level.grid));
 });
}

test('踏钮按起拍状态控制对应闸：熄灯即关；站在熄灭的闸内仍可等待和离开',()=>{
 const l={night:true,grid:['########','#aS.A.E#','########']};
 const base=rewind(walk(createGame(l),'L'));
 let t=step(base,'right');assert.equal(activeChannel(t,'a'),true);assert.equal(activeChannel(t,'b'),false);
 t=step(t,'right');assert.equal(t.player.x,4);assert.equal(activeChannel(t,'a'),false);
 t=step(t,'wait');assert.equal(t.player.x,4);
 t=step(t,'right');assert.equal(t.player.x,5);
 const denied=step(t,'left');assert.equal(denied.player.x,5);assert.match(denied.status,/关闭/);
});
test('邮车确定性：迎面换格也会撞，跟进它空出来的一格不会；碰撞冻结直到恢复',()=>{
 const l={night:true,grid:['########','#S....E#','########'],carts:[[[2,1],[1,1],[2,1],[3,1]]]};
 const origin=createGame(l),hit=step(origin,'right');assert.equal(hit.fault,true);assert.equal(step(hit,'left'),hit);assert.equal(rewind(hit),hit);
 assert.equal(origin.fault,false);assert.equal(origin.turn,0);assert.deepEqual(restart(hit),restart(origin));
 const following=createGame({...l,carts:[[[2,1],[3,1],[4,1],[3,1]]]});
 const follow=step(following,'right');assert.equal(follow.fault,false);assert.equal(follow.player.x,2);
});
test('制动不能躲开预告的下一格；撞车不判送达；无效输入不推进邮车',()=>{
 const l={night:true,grid:['######','#S.E.#','######'],carts:[[[4,1],[3,1],[4,1],[3,1]]]};
 let s=createGame(l);assert.deepEqual(cartPositions(step(s,'bogus')),cartPositions(s));s=walk(s,'RR');assert.ok(s.won&&!s.fault);
 let bad=walk(createGame(l),'RWR');assert.ok(bad.fault&&!bad.won);
 const stationary=createGame({...l,carts:[[[2,1],[1,1],[2,1],[3,1]]]});assert.ok(step(stationary,'wait').fault);
});
test('拒绝非闭合、穿墙、起步冲突的邮车站点；封带重置邮车时相',()=>{
 const l={grid:['#####','#S.E#','#####'],night:true,carts:[]};
 for(const bad of [[[[3,1],[1,1]]],[[[3,1],[3,2]]],[[[1,1],[2,1]]]])assert.throws(()=>createGame({...l,carts:bad}));
 const base=createGame({...l,carts:[[[2,1],[3,1]]]});assert.deepEqual(cartPositions(rewind(walk(base,'W'))),cartPositions(base));
});
