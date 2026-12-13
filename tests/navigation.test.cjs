const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-navigation.js'),'utf8'),context);
const nav=context.BoxNavigation;
let checks=0;
const point=(x,y)=>({x,y});
const near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)<1e-7;
function verifyPath(scene,start,route) {
  assert.ok(route.length>0,'a reachable path is returned');
  let last=start;
  for(const next of route) {
    assert.ok(nav.isWalkable(scene,next),`walkable waypoint ${JSON.stringify(next)}`);
    const count=Math.max(1,Math.ceil(Math.hypot(next.x-last.x,next.y-last.y)));
    for(let i=0;i<=count;i++) {
      const t=i/count;
      assert.ok(nav.isWalkable(scene,point(last.x+(next.x-last.x)*t,last.y+(next.y-last.y)*t)),`blocked segment ${JSON.stringify(last)} -> ${JSON.stringify(next)}`);
    }
    last=next;
  }
  for(let i=1;i<route.length-1;i++) {
    const a=route[i-1],b=route[i],c=route[i+1];
    assert.ok(Math.abs((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x))>1e-7,'no redundant collinear waypoint');
  }
  checks++;
}
const start=point(537,465);
for(const [scene,door,end] of [['coffee','cafe2',point(55,480)],['coffee2','cafe2Out',point(28,505)]]) {
  const route=nav.plan(scene,start,point(130,480),{doorId:door});
  verifyPath(scene,start,route);
  assert.ok(near(route.at(-1),end),'door has its canonical stair endpoint');
  assert.ok(route.length>1,'cross-rail door route must detour');
  if(scene==='coffee')assert.ok(route.some(p=>p.y>527),'route goes around the bottom end of the lower stair rail');
  else assert.ok(route.some(p=>p.x<56&&p.y<450),'route goes around the upper end of the upstairs rail');
  const reverse=nav.plan(scene,end,start);
  verifyPath(scene,end,reverse);
  assert.ok(near(reverse.at(-1),start));
}
for(const [scene,blocked] of [['coffee',point(120,470)],['coffee2',point(170,490)]]) {
  assert.equal(nav.isWalkable(scene,blocked),false,'test target lies inside rail');
  const projected=nav.plan(scene,start,blocked);
  verifyPath(scene,start,projected);
  assert.equal(near(projected.at(-1),blocked),false,'obstructed endpoint is projected');
  const a=nav.plan(scene,blocked,start),b=nav.plan(scene,blocked,point(25,590));
  assert.ok(near(a[0],b[0]),'invalid start recovery does not depend on target or choose the other side for convenience');
  assert.ok(nav.isWalkable(scene,a[0]),'invalid start recovers to a free point');
  verifyPath(scene,a[0],a.slice(1));
  const outside=nav.plan(scene,start,point(1200,100));
  verifyPath(scene,start,outside);
  assert.ok(outside.at(-1).x<=995&&outside.at(-1).y>=180,'out-of-bounds target projects into walk region');
}
for(const scene of ['coffee','coffee2']) {
  assert.equal(nav.isWalkable(scene,point(24,400)),false);
  assert.equal(nav.isWalkable(scene,point(996,400)),false);
  assert.equal(nav.isWalkable(scene,point(500,606)),false);
  assert.equal(nav.isWalkable(scene,point(500,179)),false);
  const target=point(700,350),direct=nav.plan(scene,point(500,300),target);
  assert.equal(direct.length,1,'unobstructed motion remains straight');
  assert.ok(near(direct[0],target));
  verifyPath(scene,point(500,300),direct);
}
// A set of opposing positions exercises both sides and every rail corner.
for(const scene of ['coffee','coffee2']) {
  const positions=[point(25,220),point(25,440),point(25,550),point(90,580),point(310,400),point(750,580),point(990,600)];
  for(const a of positions)for(const b of positions)if(nav.isWalkable(scene,a)&&nav.isWalkable(scene,b))verifyPath(scene,a,nav.plan(scene,a,b));
}
const remoteTarget=point(-40,720),remote=nav.plan('3',point(500,400),remoteTarget,{doorId:'cafe2'});
assert.equal(remote.length,1);
assert.ok(near(remote[0],remoteTarget),'non-coffee scenes remain unrestricted and direct');
assert.equal(nav.isWalkable('3',remoteTarget),true);
assert.deepEqual(Array.from(nav.plan('coffee',point(NaN,0),point(5,6))),[]);
console.log(`navigation: ${checks} sampled path cases passed`);
