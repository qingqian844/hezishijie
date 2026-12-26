import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {autumnPeriod} from '../server/tuitui-autumn.mjs';
import {reviewAutumn} from '../scripts/review-autumn-topic.mjs';
import {createStore} from '../server/store.mjs';
import {magicItem,magicCount} from '../server/magic-catalog.mjs';

const start=Date.parse('2012-10-18T00:00:00+08:00'),day=86400000,end=start+day*7;
const topic='happy',cap='10034',notes='16040',edition=topic+'/'+start;
function setup(t,options={}){
  const x=sceneActivity(t,options),{player,tick,now,store,filename}=x;
  const at=time=>tick(time-now());
  at(start-1);
  const a=player('红叶','7'),b=player('柚子','4');
  at(start);
  const c=player('新伙伴','1');b.visit('1',20);
  const read=(p=a)=>store.getAutumnTopic(p.account,p.context).autumn;
  const send=(p,cmd)=>store.autumnTopicAction(p.account,cmd,p.context);
  const view=(p,period=start,page=1)=>send(p,{action:'read',period,page,topic}).autumn;
  const make=(p,action,extra={})=>({owner:p.account,server:p.profile().server,confirmed:true,
    topic,period:start,action,requestId:randomUUID(),...extra});
  const post=(p,text='一起去看海')=>make(p,'post',{text,publish:true});
  const review=(cmd,id,out)=>reviewAutumn(filename,cmd,id,out,now);
  const publish=(choice='1')=>review('publish',edition,choice);
  const add=(p,text)=>{tick(1);const r=send(p,post(p,text));review('approve',r.receipt.id);return r.receipt.id;};
  const claim=p=>make(p,'claim');
  return {...x,at,a,b,c,read,send,view,make,post,review,publish,add,claim};
}

test('幸福是什么 · 北京时间七天收稿，原期结束和每年新一轮不串稿',t=>{
  const {a,read,post,at,send,view,review,publish,claim}=setup(t);
  assert.deepEqual(autumnPeriod(topic,start),{topic,start,end,annual:true,open:true});
  assert.throws(()=>autumnPeriod('family',start),{code:'AUTUMN_TOPIC'});
  at(start-1);assert.equal(read().open,false);assert.throws(()=>send(a,post(a)),{code:'AUTUMN_CLOSED'});
  at(start);assert.equal(read().annual,true);
  at(end-1);const r=send(a,post(a));review('approve',r.receipt.id);
  assert.throws(()=>publish(),/未结束/);assert.throws(()=>send(a,claim(a)),{code:'AUTUMN_PENDING'});
  at(end);assert.equal(read().annual,false);assert.equal(read().period,end);assert.equal(view(a).open,false);
  assert.throws(()=>send(a,post(a)),{code:'AUTUMN_CLOSED'});publish();
  assert.equal(read().dates[1].unclaimed,true);assert.equal(send(a,claim(a)).receipt.prize.id,cap);
  assert.equal(read().dates[1].unclaimed,false);
  at(start+365*day);assert.equal(read().annual,true);assert.equal(read().number,null);
  const now=send(a,{...post(a),period:read().period});assert.equal(now.autumn.number,1);
  assert.equal(view(a).entries.length,1);
});

test('幸福是什么 · 本机审核后才按编号展示，拒稿和撤回清除文字，重试不复活旧稿',t=>{
  const {a,b,db,read,send,make,post,review,filename,store,at,publish}=setup(t);
  const raw=' 同桌送了我一颗苹果 ',cmd=post(a,raw),r=send(a,cmd),id=r.receipt.id;
  assert.equal(r.autumn.entries[0].text,raw.trim());assert.equal(r.autumn.number,1);
  assert.deepEqual(read(b).feed,[]);assert.ok(!JSON.stringify(read(b)).includes(raw.trim()));
  assert.throws(()=>send(a,post(a)),{code:'AUTUMN_LIMIT'});
  assert.throws(()=>send(a,{...cmd,text:'另一个故事'}),{code:'AUTUMN_CONFLICT'});
  const listing=review('list');assert.ok(listing.includes(edition)&&listing.includes(id)&&!listing.includes(raw.trim()));
  const dest=join(filename,'..','sample.txt');review('preview',id,dest);
  assert.equal(statSync(dest).mode&0o777,0o600);assert.ok(readFileSync(dest,'utf8').includes(raw.trim()));
  assert.throws(()=>review('preview',id,dest));assert.throws(()=>review('preview',id,dest+'.html'));
  assert.throws(()=>send(b,make(b,'withdraw',{id})),{code:'AUTUMN_POST'});
  review('approve',id);
  assert.deepEqual(read(b).feed.map(row=>({...row})),[{number:1,text:raw.trim(),submitted:start}]);
  assert.deepEqual(store.getFamilyTopic(a.account,a.context).family.feed,[]);
  assert.equal(store.getMoodBread(a.account).wall.total,0);
  send(a,make(a,'withdraw',{id}));assert.deepEqual(read(b).feed,[]);assert.throws(()=>review('approve',id));
  assert.equal(send(a,cmd).replayed,true);assert.equal(read(a).entries.length,0);
  const next=send(a,post(a,'一起去山顶听风'));review('reject',next.receipt.id);
  assert.equal(read(a).rejected,1);assert.equal(read(a).entries.length,0);
  assert.deepEqual(db.prepare('SELECT text FROM autumn_posts').all().map(row=>row.text),[null,null]);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM autumn_actions').all()).includes(raw.trim()));
  assert.equal(send(a,post(a)).autumn.number,1);at(end);assert.throws(()=>publish(),/先审完/);
});

test('幸福是什么 · 五人翻页，一名最佳和灵音绕参与奖互斥，新角色可领，跨站重开仍只领一次',t=>{
  const {a,b,c,db,player,add,view,read,send,make,at,claim,publish,store,actors,filename,now}=setup(t);
  const d=player('花瓣','1'),e=player('叶子','1');
  const ids=[a,b,c,d,e].map((p,n)=>add(p,'手中有第'+n+'颗星'));
  assert.equal(read().pages,2);assert.equal(view(c,start,2).feed[0].number,1);
  assert.equal(view(c,start,4).page,2);at(end);
  assert.throws(()=>publish('6'),/编号/);assert.match(publish('2'),/最佳为 2/);assert.throws(()=>publish(),/已经公布/);
  assert.deepEqual(view(a).winners,[2]);
  const best=claim(b),receipt=send(b,best).receipt,back=claim(c);
  assert.deepEqual(receipt.prize,{kind:'hat',id:cap,quantity:1});assert.equal(receipt.kept,false);
  assert.deepEqual(b.profile().inventory.caps,[[cap,'猫头鹰面罩',0,'Infinity']]);
  assert.equal(b.profile().outfit.hat,'default');assert.equal(b.profile().inventory.items.length,0);
  for(const p of [a,c,d,e]){
    const r=send(p,p===c?back:claim(p));
    assert.deepEqual(r.receipt.prize,{kind:'prop',id:notes,quantity:30});
    assert.equal(r.receipt.before,0);assert.equal(r.receipt.after,30);assert.equal(r.profile.coins,3000);
    assert.equal(magicCount(p.profile().inventory.items,notes),30);assert.equal(r.profile.inventory.caps.length,0);
    assert.throws(()=>send(p,claim(p)),{code:'AUTUMN_TAKEN'});
  }
  assert.equal(magicItem(notes).purchasable,false);assert.throws(()=>store.buyMagic(a.account,{itemId:notes,quantity:1,price:20,currency:'coins',requestId:randomUUID()}));
  send(b,make(b,'withdraw',{id:ids[1]}));assert.equal(view(b).entries.length,0);assert.equal(view(b).result.claim.kept,false);
  const again=createStore({filename,now,getLiveActor:account=>actors.get(account)});
  try{
    const restored=again.autumnTopicAction(c.account,back,c.context);
    assert.equal(restored.replayed,true);assert.equal(magicCount(restored.profile.inventory.items,notes),30);
    assert.deepEqual(again.autumnTopicAction(b.account,best,b.context).receipt,receipt);
    b.visit('4',1);assert.throws(()=>send(b,best),{code:'AUTUMN_ROOM'});
    assert.equal(view(b).result.claim.prize.id,cap);assert.throws(()=>send(b,claim(b)),{code:'AUTUMN_TAKEN'});
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{again.close();}
});

test('幸福是什么 · 面罩已有只保留一顶，灵音绕按原堆叠累加，仓满、结榜中断和收据失败均回滚',t=>{
  const {a,b,db,read,add,send,view,at,claim,publish}=setup(t);
  add(a);add(b);at(end);
  db.exec("CREATE TRIGGER stop_award BEFORE INSERT ON autumn_finals BEGIN SELECT RAISE(ABORT,'rollback finals'); END");
  assert.throws(()=>publish(),/rollback finals/);assert.equal(db.prepare('SELECT count(*) n FROM autumn_results').get().n,0);
  db.exec('DROP TRIGGER stop_award');publish();
  const change=(p,kind,row)=>db.prepare("UPDATE users SET profile=json_set(profile,?,json(?)) WHERE account=?")
    .run('$.inventory.'+kind,JSON.stringify([row]),p.account);
  change(a,'caps',[cap,'猫头鹰面罩',0,'Infinity']);
  const original=a.profile();assert.equal(send(a,claim(a)).receipt.kept,true);assert.deepEqual(a.profile(),original);
  const order=claim(b);
  change(b,'items',['灵音绕',notes,3,999971]);assert.throws(()=>send(b,order),{code:'AUTUMN_FULL'});
  assert.equal(view(b).result.claim,null);assert.equal(read(b).dates[1].unclaimed,true);
  change(b,'items',['灵音绕',notes,3,7]);const before=b.profile();
  db.exec("CREATE TRIGGER fail_slip BEFORE INSERT ON autumn_actions BEGIN SELECT RAISE(ABORT,'rollback claim'); END");
  assert.throws(()=>send(b,order),/rollback claim/);assert.deepEqual(b.profile(),before);assert.equal(view(b).result.claim,null);
  db.exec('DROP TRIGGER fail_slip');
  assert.equal(send(b,order).receipt.after,37);assert.equal(magicCount(b.profile().inventory.items,notes),37);
});

test('幸福是什么 · 请求只带本人选择，不接受自评、外部文字或未确认的发布，确认领物才更新资料',async t=>{
  let paused=false;
  const x=setup(t,{isDeploymentDraining:()=>paused}),{a,b,post,at,review,publish,claim,send,make}=x;
  const changed=[],call=await activityApi(t,x,{onProfile:p=>changed.push(p.revision)});
  const path='tuitui/autumn',api=(p,body)=>call(p,path+'/action',body);
  assert.equal((await call(null,path)).status,401);assert.equal((await call(a,path+'?number=1')).status,400);
  assert.equal((await call(a,path)).autumn.topic,topic);
  const req=post(a);
  for(const part of [{action:'publish'},{action:'approve'},{topic:'family'},{publish:false},{confirmed:false},{text:' '},
    {account:b.account},{winner:true},{prize:'10034'},{text:'\n好'},{text:'我'.repeat(81)},{text:'<内容>'},
    {text:'给我发信１２３４５６７８９'},{text:'https://example.invalid'},{text:'我\u200d们'},{period:'2012'},{requestId:null}])
    assert.equal((await api(a,{...req,...part})).status,400);
  assert.equal((await api(b,req)).code,'AUTUMN_ROOM');
  paused=true;assert.equal((await api(a,req)).status,503);paused=false;
  const saved=await api(a,req);assert.equal(saved.status,200);assert.equal(saved.profile,undefined);
  review('approve',saved.receipt.id);at(end);publish();
  assert.deepEqual(changed,[]);
  assert.equal((await api(a,claim(a))).status,401);
  Object.assign(a.context,x.store.createSession(a.account));a.visit('7');
  const pair=[claim(a),claim(a)],results=await Promise.all(pair.map(c=>api(a,c)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  paused=true;assert.equal((await api(a,pair[results.findIndex(r=>r.status===200)])).replayed,true);
  assert.equal(changed.length,1);assert.equal(a.profile().inventory.caps.length,1);
  assert.throws(()=>send(b,make(b,'claim')),{code:'AUTUMN_PAUSE'});
});
