import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync,statSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {reviewColumn} from '../scripts/review-guide-columns.mjs';
import {magicCount,magicItem} from '../server/magic-catalog.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'COLUMN_'+code});
const sample={topic:'course',title:'怎样算第三关',text:'先到自家小屋孵蛋，把宝宝带进试炼场。\n比赛日打赢第三关有六十个勇气之翼。'};
function setup(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
  const {store,now,filename,player,db}=x;
  const a=player('雨竹','book'),b=player('鸣沙','book'),c=player('山坡','book');b.visit('book',20);
  function identity(p){
    const {server,account}=p.profile();
    return {owner:account,server,scene:'book'};
  }
  const send=(q,p=a)=>store.guideColumnAction(p.account,q,p.context);
  const page=(p=a,shelf='mine',i=1)=>({...identity(p),action:'read',shelf,page:i});
  const read=(p,shelf,i)=>send(page(p,shelf,i),p).columns;
  function make(action,q,p=a){
    return {action,...identity(p),version:read(p).version,confirmed:true,requestId:randomUUID(),
      ...(action==='submit'?{byline:p.profile().name,publish:true,...q}:{work:q})};
  }
  const act=(action,q,p=a)=>send(make(action,q,p),p);
  const submit=(q=sample,p=a)=>act('submit',q,p).receipt.work;
  const review=(command,id,output)=>reviewColumn(filename,command,id,output,now);
  const enrol=(p=a)=>store.guideDeskAction(p.account,{action:'apply',...identity(p),confirmed:true,
    version:0,requestId:randomUUID(),form:{kind:'cards',order:[2,0,3],topic:'rush',time:1,since:0,skill:0}},p.context);
  const set=(p,k,v)=>db.prepare('UPDATE users SET profile=json_set(profile,?,json(?)) WHERE account=?')
    .run('$.'+k,JSON.stringify(v),p.account);
  return {...x,a,b,c,send,page,read,make,act,submit,review,enrol,set,pause:v=>paused=v};
}

test('攻略专栏 · 普通采用、署名、优秀推荐和分篇发奖，报名稿不会自动刊登',t=>{
  const {a,b,submit,review,read,act,enrol,db}=setup(t);
  const before=a.profile();
  no(()=>submit(),'MEMBER');assert.equal(read(b,'all').works.length,0);
  const practice=enrol().guides.sample;
  assert.equal(read().works.length,0);
  no(()=>submit({...sample,text:practice.text}),'PRACTICE');
  const id=submit();assert.equal(read().pending,true);assert.equal(read(b,'all').works.length,0);
  no(()=>submit(),'PENDING');no(()=>act('claim',id),'PRIZE');
  review('approve',id);assert.equal(read(b,'best').works.length,0);
  const w=read(b,'all').works[0];assert.deepEqual(Object.keys(w).sort(),['byline','excellent','reviewed','text','title','topic']);
  assert.equal(w.byline,before.name);assert.equal(w.text,sample.text);assert.equal(w.excellent,false);
  no(()=>act('claim',id),'PRIZE');assert.throws(()=>review('excellent',id));
  const ids=[0,1].map(i=>{
    const work=submit({...sample,text:sample.text+'\n练习顺序'+i});
    review('excellent',work);return work;
  });
  assert.equal(read(b,'best').works.length,2);assert.equal(read().unclaimed,2);
  assert.deepEqual(a.profile(),before);assert.equal(magicItem('partyBomb').sourceId,'16048');
  for(const [i,k]of ids.entries()){
    const r=act('claim',k);assert.equal(r.profile.coins,before.coins+3000*(i+1));
    assert.equal(magicCount(r.profile.inventory.items,'partyBomb'),2*(i+1));
    assert.equal(r.receipt.count,2*i);assert.equal(r.receipt.item,'partyBomb');assert.equal(r.receipt.quantity,2);
    assert.deepEqual(r.columns.works.find(row=>row.id===k).claim,r.receipt);no(()=>act('claim',k),'PRIZE');
  }
  assert.equal(read().unclaimed,0);assert.equal(db.prepare('SELECT count(*) n FROM guide_articles WHERE claim IS NOT NULL').get().n,2);
});
test('攻略专栏 · 待审稿只归作者，审核预览不带报名表，退回可重投，确认后改名要重核署名',t=>{
  const {a,b,db,read,set,submit,act,review,enrol,tmp}=setup(t);
  enrol();const id=submit(),name=a.profile().name;
  assert.equal(read(b,'mine').works.length,0);assert.equal(read(b,'all').works.length,0);
  assert.equal(review('list'),id);
  const out=join(tmp,'sample.txt');assert.throws(()=>review('preview',id,join(tmp,'sample.html')));
  review('preview',id,out);const text=readFileSync(out,'utf8');
  assert.match(text,/署名　雨竹/);assert.ok(text.includes(sample.text));assert.ok(!text.includes(a.account));
  assert.equal(statSync(out).mode&0o077,0);assert.throws(()=>review('preview',id,out));
  set(a,'name','新雨');assert.throws(()=>review('approve',id),/署名/);
  review('reject',id);assert.throws(()=>review('approve',id));
  const declined=read().works[0];assert.equal(declined.state,'declined');
  for(const k of ['text','title','byline'])assert.equal(declined[k],null);
  no(()=>act('claim',id),'PRIZE');
  const again=submit();assert.notEqual(again,id);review('approve',again);
  assert.equal(read(b,'all').works[0].byline,'新雨');
  set(a,'name',name);assert.equal(read(b,'all').works[0].byline,null);
  assert.ok(!JSON.stringify(read(b,'all')).includes('新雨'));
  assert.equal(db.prepare('SELECT count(*) n FROM guide_articles WHERE body IS NOT NULL').get().n,1);
});

test('攻略专栏 · 分页先过滤双向屏蔽，撤稿移出所有公示，保留已经评定的资格',t=>{
  const {a,b,c,store,db,enrol,read,submit,review,act}=setup(t);
  enrol(a);enrol(b);
  const ids=[];
  for(let n=0;n<5;n++){
    const p=n%2?b:a;
    const id=submit({...sample,title:'勇气篇'+n,text:sample.text+'\n第'+n+'次挑战'},p);
    review(n===1?'approve':'excellent',id);ids.push(id);
  }
  assert.equal(read(c,'all').pages,2);assert.deepEqual(read(c,'all',9).works.map(w=>w.title),['勇气篇1','勇气篇0']);
  assert.equal(read(c,'best',2).works.length,1);
  store.blockFriend(a.account,c.account);assert.equal(read(c,'all').pages,1);assert.equal(read(c,'best').works.length,1);
  assert.ok(read(c,'all').works.every(w=>w.byline===b.profile().name));
  store.blockFriend(c.account,b.account);assert.equal(read(c,'all').works.length,0);
  store.unblockFriend(a.account,c.account);assert.equal(read(c,'all').works.length,3);
  no(()=>act('withdraw',ids[0],b),'WORK');no(()=>act('claim',ids[0],b),'PRIZE');
  act('withdraw',ids[0]);assert.equal(read(c,'all').works.length,2);
  assert.equal(read().unclaimed,3);const w=read().works[2];
  assert.equal(w.state,'withdrawn');assert.equal(w.text,null);assert.equal(w.title,null);assert.equal(w.byline,null);
  act('claim',ids[0]);no(()=>act('claim',ids[0]),'PRIZE');no(()=>act('withdraw',ids[0]),'WORK');
  no(()=>submit({...sample,title:'换个名字',text:sample.text+'。 第０次挑战'}),'COPY');
  act('claim',ids[2]);act('withdraw',ids[2]);assert.equal(read().unclaimed,1);
  const raw=db.prepare('SELECT * FROM guide_article_actions').all();
  assert.ok(!JSON.stringify(raw).includes('勇气篇'));
});

test('攻略专栏 · 并发撤回与评定只有一种结果，回信丢失重试不复刊，不复活旧稿',t=>{
  const {a,db,submit,read,make,send,enrol,review}=setup(t);
  enrol();const s=make('submit',sample);
  const first=send(s),id=first.receipt.work,remove=make('withdraw',id);
  send(remove);assert.throws(()=>review('excellent',id));assert.equal(read().unclaimed,0);
  const again=submit(),stale=make('withdraw',again),old=read();
  db.exec("CREATE TRIGGER refuse BEFORE UPDATE ON guide_authors BEGIN SELECT RAISE(ABORT,'评审中断');END");
  assert.throws(()=>review('excellent',again),/评审中断/);
  assert.deepEqual(read(),old);assert.equal(review('list'),again);
  db.exec('DROP TRIGGER refuse');review('excellent',again);no(()=>send(stale),'STALE');
  const repeat=send(s);assert.equal(repeat.replayed,true);assert.deepEqual(repeat.receipt,first.receipt);
  assert.equal(repeat.columns.works.find(w=>w.id===id).text,null);
  assert.equal(repeat.columns.pending,false);assert.equal(read(a,'all').works.length,1);
  no(()=>send({...s,title:'同号另投'}),'CONFLICT');no(()=>send({...s,requestId:s.requestId.replaceAll('-','')}),'CONFLICT');
});

test('攻略专栏 · 余额接近上限、道具满、写收据失败都不漏发，已有炸弹在原堆叠加',t=>{
  const {a,db,enrol,submit,review,make,send,read,set,pause}=setup(t);
  enrol();const work=submit();review('excellent',work);const q=make('claim',work);
  const check=code=>{
    const p=a.profile();no(()=>send(q),code);assert.deepEqual(a.profile(),p);
    assert.equal(read().unclaimed,1);assert.equal(read().works[0].claim,null);
  };
  set(a,'coins',999997001);check('BALANCE');set(a,'coins',999997000);
  set(a,'inventory.items',[['炸弹','partyBomb',3,999999]]);check('FULL');
  set(a,'inventory.items',[['炸弹','partyBomb',3,5]]);
  const before=a.profile();
  db.exec("CREATE TRIGGER stop BEFORE INSERT ON guide_article_actions BEGIN SELECT RAISE(ABORT,'中断领奖');END");
  assert.throws(()=>send(q),/中断领奖/);assert.deepEqual(a.profile(),before);assert.equal(read().unclaimed,1);
  db.exec('DROP TRIGGER stop');
  pause(true);check('PAUSE');pause(false);
  const r=send(q);assert.equal(r.receipt.before,999997000);assert.equal(r.receipt.after,1_000_000_000);
  assert.equal(r.receipt.count,5);assert.deepEqual(r.profile.inventory.items,[['炸弹','partyBomb',3,7]]);
  assert.equal(r.profile.revision,before.revision+1);assert.equal(r.profile.bankCoins,before.bankCoins);
  pause(true);assert.deepEqual(send(q).profile,r.profile);assert.deepEqual(send(q).receipt,r.receipt);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('攻略专栏 · 表单与当前书屋身份逐项核对，不能自评、代署名或夹带奖励',t=>{
  const {a,b,enrol,actors,act,make,page,store,send,review,read}=setup(t);
  enrol();
  const q=make('submit',sample);
  for(const patch of [{publish:false},{confirmed:false},{work:randomUUID()},{state:'approved'},{topic:'constructor'},
    {excellent:true},{coins:3000},{body:sample.text},{version:1.5},{server:'1'},{action:'approve'},
    {requestId:'x'},{byline:4},{shelf:'best'}])no(()=>send({...q,...patch}),'FORM');
  no(()=>send({...q,byline:b.profile().name}),'NAME');
  no(()=>send({...q,owner:b.account}),'ROOM');no(()=>send({...q,server:20}),'ROOM');
  for(const patch of [{page:-1},{page:0},{page:1.2},{shelf:'constructor'},{action:'vote'},{id:3}])
    no(()=>send({...page(),...patch}),'FORM');
  for(const title of ['请来信x＠test.cn','请联系１２３ ４５６７','盒号ABC'])no(()=>send({...q,title}),'TEXT');
  assert.throws(()=>send({...q,text:'太短'}),{code:'STORY_TEXT'});
  assert.throws(()=>store.guideColumnAction(a.account,page(),{}),{code:'GUIDES_ROOM'});
  const live=actors.get(a.account);live.scene='home';
  assert.throws(()=>send(q),{code:'GUIDES_ROOM'});live.scene='book';
  const id=send(q).receipt.work;review('excellent',id);
  a.visit('book',2);no(()=>send(q),'ROOM');
  assert.equal(read().unclaimed,1);assert.equal(act('claim',id).receipt.server,2);
});

test('攻略专栏 HTTP · 本人真实提交、核单和收稿酬并发均只结算一次，读者只能看采用稿',async t=>{
  const env=setup(t),{a,b,make,page,review,enrol,db}=env;
  const request=await activityApi(t,env),path='guide-columns/action';
  const read=(p,shelf)=>request(p,path,page(p,shelf));
  assert.equal((await request(null,path,page())).status,401);
  assert.equal((await read(a,'mine')).columns.member,false);
  enrol();const q=make('submit',sample);
  assert.equal((await request(a,path,q,'https://example.org')).status,403);
  assert.equal((await request(b,path,q)).status,409);
  async function twice(body){
    const replies=await Promise.all([request(a,path,body),request(a,path,body)]);
    assert.deepEqual(replies.map(r=>r.status),[200,200]);assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
    assert.deepEqual(replies[0].receipt,replies[1].receipt);return replies[0];
  }
  const sent=await twice(q);assert.equal((await read(b,'all')).columns.works.length,0);
  const id=sent.receipt.work;review('excellent',id);
  const found=(await read(b,'best')).columns.works[0];assert.equal(found.byline,a.profile().name);
  assert.equal(found.id,undefined);assert.equal(found.account,undefined);assert.equal(found.claim,undefined);
  const pay=await twice(make('claim',id));assert.equal(pay.profile.coins,pay.receipt.before+3000);
  const drop=await twice(make('withdraw',id));assert.equal(drop.columns.works[0].state,'withdrawn');
  assert.equal((await read(b,'best')).columns.works.length,0);
  const old=await request(a,path,q);assert.equal(old.replayed,true);assert.deepEqual(old.receipt,sent.receipt);
  assert.equal(old.columns.works[0].text,null);assert.deepEqual(old.columns.works[0].claim,pay.receipt);
  assert.equal(db.prepare('SELECT count(*) n FROM guide_article_actions').get().n,3);
});
