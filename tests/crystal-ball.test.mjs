import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {followingSpirit} from '../server/community-store.mjs';

const ids='yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' ');
function setup(t,scene='treeHouse'){
  const x=sceneActivity(t),p=x.player('月光精灵',scene);
  const see=()=>x.store.getCrystalBall(p.account,p.context);
  const cmd=(action,data={})=>({action,...data,requestId:randomUUID(),expectedRevision:p.profile().revision});
  const run=body=>x.store.crystalBallAction(p.account,body,p.context);
  return {x,p,see,cmd,run};
}
function solve({masks,start,all}){
  assert.equal(masks.length,9);assert.equal(all,511);assert.notEqual(start,all);
  assert.deepEqual(masks,[11,23,38,89,186,308,200,464,416]);
  for(let n=1;n<=all;n++)if(masks.reduce((v,m,i)=>n&1<<i?v^m:v,start)===all)return n;
  assert.fail('星盘应当可以点亮');
}

test('水晶球按旧客户端月份表提供 12 个实装的个性精灵；不会改写战斗名额和精灵蛋',t=>{
  const {x,p,see,run,cmd}=setup(t),first=p.profile();
  assert.deepEqual(see().ball.companions,ids);
  assert.equal(see().ball.selected,null);
  const starter=x.store.chooseStarterEgg(p.account,'seedBaby','manual').egg;
  for(const companion of ids){
    const r=run(cmd('choose',{companion}));assert.equal(r.ball.selected,companion);assert.equal(r.ball.following,companion);
    assert.equal(r.profile.spirit,companion);assert.equal(r.profile.spiritInstance,null);
    const status=x.store.getSpirits(p.account);
    assert.equal(status.profile.spirit,companion);
    assert.equal(status.spirits.eggs[0].eggId,starter.eggId);
    assert.deepEqual(status.spirits.owned,[]);assert.deepEqual(status.profile.inventory.spirits,[]);
    assert.equal(followingSpirit(status.profile),null);
    assert.equal(status.profile.coins,first.coins);
    assert.equal(status.profile.revision,r.profile.revision);
    assert.equal(Object.hasOwn(r.profile,'birthMon'),false);
    const img=readFileSync(new URL('../public/legacy/map/spirit/'+companion+'.png',import.meta.url));
    assert.equal(img.toString('ascii',1,4),'PNG');assert.ok(img.readUInt32BE(16)>=50&&img.readUInt32BE(20)>=40);
    assert.equal(solve(see().ball.sky).toString(2).replaceAll('0','').length,3);
  }
  assert.equal(run(cmd('recall')).ball.selected,ids.at(-1));
  assert.equal(p.profile().spirit,null);
  assert.equal(run(cmd('follow')).profile.spirit,ids.at(-1));
});

test('魔戒不占战斗槽、不许摆摊；点亮九星才能获得一枚，外出召唤和收回都不消耗',t=>{
  const {x,p,see,run,cmd}=setup(t),before=p.profile();
  const presses=solve(see().ball.sky);
  assert.throws(()=>run(cmd('ring',{presses:1})),{code:'CRYSTAL_BALL_STARS'});
  assert.throws(()=>run(cmd('follow')),{code:'CRYSTAL_BALL_CHOOSE'});
  assert.deepEqual(p.profile(),before);
  const choose=cmd('choose',{companion:'pkx'});
  run(choose);assert.equal(run(choose).replayed,true);
  assert.throws(()=>run({...choose,companion:'llk'}),{code:'CRYSTAL_BALL_CONFLICT'});
  const first=run(cmd('recall'));assert.equal(first.profile.personalSpirit,'pkx');
  p.visit('7');
  assert.throws(()=>run(cmd('follow')),{code:'CRYSTAL_BALL_TREE'});
  assert.throws(()=>run(cmd('ring',{presses})),{code:'CRYSTAL_BALL_TREE'});
  p.visit('treeHouse');
  const find=cmd('ring',{presses:solve(see().ball.sky)});
  const won=run(find);assert.equal(won.ball.ring,true);
  assert.equal(run(find).replayed,true);
  assert.throws(()=>run(cmd('ring',{presses:find.presses})),{code:'CRYSTAL_BALL_OWNED'});
  assert.equal(won.profile.revision,p.profile().revision);
  assert.equal(fleaItemDescriptor('items',['魔戒','12044',3,1]),null);
  p.visit('1');const follow=cmd('follow');
  const r=run(follow);assert.equal(r.ball.following,'pkx');
  assert.throws(()=>run(cmd('choose',{companion:'xxx'})),{code:'CRYSTAL_BALL_TREE'});
  assert.throws(()=>run(cmd('follow')),{code:'CRYSTAL_BALL_ACTIVE'});
  const back=run(cmd('recall'));
  assert.equal(run(follow).ball.following,null);
  assert.equal(p.profile().revision,back.profile.revision);
  assert.deepEqual(p.profile().inventory.items,[...before.inventory.items,['魔戒','12044',3,1]]);
  const other=x.player('邻居','treeHouse');const v=x.store.getCrystalBall(other.account,other.context);
  assert.equal(v.ball.ring,false);assert.equal(v.ball.selected,null);
  assert.equal(p.profile().coins,before.coins);
});

test('普通跟随和个性精灵互斥；初始选择、试炼首选及原有背包不受影响',t=>{
  const {x,p,run,cmd}=setup(t),store=x.store;
  run(cmd('choose',{companion:'yk'}));
  assert.equal(store.getSpirits(p.account).spirits.canChooseStarter,true);
  const {egg}=store.chooseStarterEgg(p.account,'dropBaby');
  const action=body=>store.spiritAction(p.account,body);
  const {hatched}=action({action:'instantHatch',eggId:egg.eggId});
  const instanceId=hatched.instanceId;
  assert.equal(p.profile().spirit,'yk');
  action({action:'prefer',instanceId,preferred:true,expectedRevision:p.profile().revision});
  const carry={action:'follow',instanceId};
  action(carry);assert.equal(p.profile().spirit,'dropBaby');
  const prev=p.profile();assert.throws(()=>run(cmd('recall')),{code:'CRYSTAL_BALL_ABSENT'});
  const r=run(cmd('follow'));assert.equal(r.profile.spiritInstance,null);
  assert.equal(store.getSpirits(p.account).spirits.preferred,instanceId);
  assert.deepEqual(p.profile().inventory,prev.inventory);
  assert.equal(followingSpirit(p.profile()),null);
  action(carry);assert.equal(followingSpirit(p.profile()).instanceId,instanceId);
  assert.equal(p.profile().personalSpirit,'yk');
  assert.throws(()=>store.updateProfile(p.account,{spirit:'yk'}),{code:'INVALID_SPIRIT'});
  run(cmd('follow'));assert.equal(p.profile().spirit,'yk');
  x.actors.get(p.account).spiritInteraction=true;
  assert.throws(()=>run(cmd('recall')),{code:'CRYSTAL_BALL_BUSY'});
});

test('水晶球 HTTP 只接受当前房间和存档版本；重试只发布一次，不收真实生日或自定义图',async t=>{
  const {x,p,cmd}=setup(t),seen=[],req=await activityApi(t,x,{onProfile:r=>seen.push(r.revision)});
  const path='crystal-ball/action',choose=cmd('choose',{companion:'hmz'});
  assert.equal((await req(null,'crystal-ball')).status,401);
  assert.equal((await req(p,'crystal-ball')).ball.companions.length,12);
  assert.equal((await req(p,'crystal-ball?room=treeHouse')).status,400);
  for(const changes of [{birthday:'01'},{account:p.account},{month:1},{companion:'bad-name'},{companion:1},{companion:'dropBaby'},
    {companion:['hmz']},{expectedRevision:null},{requestId:'short'},{action:'ring'},{action:'follow'},{action:'save'}])
    assert.equal((await req(p,path,{...choose,...changes})).status,400);
  assert.deepEqual(seen,[]);
  let r=await req(p,path,choose);assert.equal(r.status,200);assert.equal(r.profile.spirit,'hmz');
  assert.equal((await req(p,path,choose)).replayed,true);assert.deepEqual(seen,[r.profile.revision]);
  const outdated=cmd('recall');p.visit('treeHouse');
  assert.equal((await req(p,path,outdated)).status,409);
  x.actors.get(p.account).scene='7';
  assert.equal((await req(p,'crystal-ball')).status,409);
  assert.equal((await req(p,path,cmd('recall'))).status,409);
  p.visit('treeHouse',2);
  const other=x.store.createSession(p.account);
  assert.equal((await req({context:other},path,cmd('recall'))).status,409);
  assert.equal((await req(p,path,cmd('recall'))).profile.spirit,null);
});

test('旧背包的零数量信物不能随身召唤，点亮星盘后补回原格',t=>{
  const {x,p,see,run,cmd}=setup(t);
  const player=run(cmd('choose',{companion:'yk'})).profile;
  player.inventory.items.push(['魔戒','12044',3,0]);
  x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(player),p.account);
  run(cmd('recall'));
  p.visit('7');assert.equal(see().ball.ring,false);
  assert.throws(()=>run(cmd('follow')),{code:'CRYSTAL_BALL_TREE'});
  p.visit('treeHouse');
  const r=run(cmd('ring',{presses:solve(see().ball.sky)}));
  assert.equal(r.ball.ring,true);
  assert.deepEqual(r.profile.inventory.items.filter(row=>row[1]==='12044'),[['魔戒','12044',3,1]]);
});
