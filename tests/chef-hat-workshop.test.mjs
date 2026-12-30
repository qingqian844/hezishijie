import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {createStore,defaultProfile} from '../server/store.mjs';
import {POSTAL_VERSION} from '../server/postal-catalog.mjs';
import {createApi} from '../server/api.mjs';
import {createProfessionStore} from '../server/profession-store.mjs';

const dough='71000030',foods=['71000033',dough,'71000032','71000031'];
const craft=(owner,hatId='10318')=>({action:'craftChefHat',owner,hatId,confirmed:true,
  materials:hatId==='10318'?[dough]:foods.slice(),parts:['left','center','right']});
const check=(owner,hatId='10318')=>({action:'checkChefHat',owner,hatId});
const old=(hatId='10318')=>({action:'claimHat',hatId});
const status=(v,id='10318')=>v.professions.hats.find(h=>h.id===id).status;
const chef=v=>v.professions.careers.find(c=>c.id==='chef');

function kitchen(t){
  let time=Date.UTC(2026,11,22,4),seq=7191000;
  const actors=new Map(),notices=[],now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++seq),
    getLiveActor:(a,c)=>!c||actors.get(a)?.sessionId===c.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  const player=name=>{
    const {account}=store.createUser({name,passwordHash:'scrypt$chef-test'});
    const ctx=store.createSession(account);
    const go=(server,scene='1')=>{
      store.savePosition(account,{scene,server,visitOwner:''});
      actors.set(account,{scene,server,sessionId:ctx.sessionId});
    };
    go(1);
    const act=b=>store.professionAction(account,b),read=()=>store.getProfessions(account);
    function study(courseId,n){
      for(let i=0;i<n;i++){
        const {session}=act({action:'start',courseId});
        time+=180000;
        act({action:'finish',sessionId:session.id});
      }
    }
    return {account,ctx,read,act,go,study};
  };
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
  async function post(p,body,expected=200){
    const bytes=Buffer.from(JSON.stringify(body));
    const req=Object.assign(Readable.from([bytes]),{url:'/api/professions/action',method:'POST',
      socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
        'content-type':'application/json','content-length':String(bytes.length),cookie:'box_session='+p.ctx.token}});
    let status,data;
    await api(req,{writeHead(n){status=n;},end(b){data=JSON.parse(b);this.writableEnded=true;}});
    assert.equal(status,expected,data.message);
    return data;
  }
  return {store,notices,post,a:player('小厨师'),b:player('小帮手')};
}

test('工坊 · 一星有面团仍需毕业；材料可寄售，职业帽不行。断线核对不会补发',async t=>{
  const {store,post,notices,a,b}=kitchen(t),id=a.account;
  a.study('chef-food',5);
  assert.ok(a.read().profile.inventory.items.some(row=>row[1]===dough));
  assert.equal((await post(a,craft(id),409)).code,'PROFESSION_HAT_LOCKED');
  a.study('chef-food',5);
  a.go(1,'mail');
  store.respondFriend(b.account,store.requestFriend(id,b.account).request.id,'accept');
  const letter={version:POSTAL_VERSION,requestId:randomUUID(),recipient:b.account,text:'毕业啦，来学厨吧！'};
  const sent=store.sendPostalLetter(id,letter,a.ctx);
  assert.throws(()=>store.sendPostalIngredient(id,{version:POSTAL_VERSION,requestId:randomUUID(),id:dough,
    recipient:b.account,confirmed:true,stock:2,server:1},a.ctx),{code:'POSTAL_FIELDS'});
  a.go(1,'shichang01');
  const flea=body=>store.fleaAction(id,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(id,1).flea.version,...body});
  const {stallId}=flea({action:'rent',slot:1}).stall;
  const list=(category,itemId,quantity)=>flea({action:'list',stallId,category,itemId,quantity,unitPrice:1});
  list('items',dough,2);
  const before=a.read();
  assert.equal(chef(before).level,2);
  assert.equal(status(before),'ready');
  assert.ok(!before.profile.inventory.items.some(row=>row[1]===dough));
  assert.equal((await post(a,check(id),409)).code,'CHEF_HAT_MISSING');
  assert.equal((await post(b,craft(id),409)).code,'CHEF_HAT_OWNER');
  assert.deepEqual(a.read(),before);
  assert.equal(notices.length,0);

  const both=await Promise.all([post(a,craft(id)),post(a,craft(id))]);
  assert.equal(both.filter(r=>r.replayed===false).length,1);
  const r=both[0];
  assert.equal(notices.length,1);
  assert.equal(r.receiptId,both[1].receiptId);
  assert.equal(status(r),'owned');
  assert.deepEqual(r.hat,{id:'10318',name:'小帮工',courseId:'chef-food'});
  const expected=structuredClone(before.profile);
  expected.inventory.caps.push(['10318','小帮工',0,'Infinity','career-v1']);
  expected.revision++;
  assert.deepEqual(r.profile,expected);
  assert.throws(()=>list('caps','10318',1),{code:'FLEA_ITEM_UNAVAILABLE'});
  assert.equal(store.getFlea(id,1).flea.ownStall.listings[0].remainingQuantity,2);
  assert.equal(store.getPostalNotice(b.account).unreadCount,1);
  assert.equal(store.getPostalLetter(b.account,sent.letter.id).letter.text,letter.text);
  a.go(2,'4');
  const saved=a.read();
  assert.equal((await post(b,check(id),409)).code,'CHEF_HAT_OWNER');
  assert.equal((await post(b,check(b.account),409)).code,'CHEF_HAT_MISSING');
  for(const x of [await post(a,check(id)),await post(a,craft(id)),a.act(old())]){
    assert.equal(x.replayed,true);
    assert.equal(x.receiptId,r.receiptId);
    assert.deepEqual(x.profile,saved.profile);
  }
  assert.equal(notices.length,1);
  assert.deepEqual(a.read(),saved);
});

test('工坊 · 九步五十节，先造小小厨师帽。旧领帽同按、佩戴与同伴学厨每天共一份夸奖',async t=>{
  const {store,a,b,post}=kitchen(t),id=a.account,cap='10319';
  a.act({action:'chefPractice',skill:'cut',steps:['4','2','1','3']});
  for(const c of chef(a.read()).courses)a.study(c.id,c.total-Number(c.id==='chef-menu'));
  assert.equal(chef(a.read()).level,9);
  assert.ok(foods.every(key=>a.read().profile.inventory.items.some(row=>row[1]===key)));
  assert.throws(()=>a.act(craft(id,cap)),{code:'PROFESSION_HAT_LOCKED'});
  a.study('chef-menu',1);
  const before=a.read(),wall=()=>store.getMedals(id,a.ctx).wall.rows;
  const prior=wall();
  assert.equal(chef(before).level,10);
  assert.equal(status(before,cap),'ready');
  assert.deepEqual(before.profile.inventory.caps,[]);
  const first=a.act(craft(id,cap));
  assert.equal(first.replayed,false);
  assert.equal(first.receiptId,a.act(old(cap)).receiptId);
  assert.deepEqual(first.profile.inventory.caps,[[cap,'小小厨师帽',0,'Infinity','career-v1']]);
  assert.deepEqual(first.profile.inventory.items,before.profile.inventory.items);
  assert.deepEqual(first.professions.chefBook.completed,['cut']);
  assert.deepEqual(chef(first),chef(before));
  assert.deepEqual(first.professions.vitality,before.professions.vitality);
  assert.deepEqual(first.profile.citizen,before.profile.citizen);
  assert.deepEqual(first.profile.outfit,before.profile.outfit);
  assert.equal(first.profile.coins,before.profile.coins);
  assert.deepEqual(wall(),prior);
  const pair=await Promise.all([post(a,old()),post(a,craft(id))]);
  assert.equal(pair[0].receiptId,pair[1].receiptId);
  assert.equal(pair.filter(r=>!r.replayed).length,1);
  assert.notEqual(pair[0].receiptId,first.receiptId);
  assert.equal(a.read().profile.inventory.caps.length,2);
  assert.deepEqual(wall(),prior);

  let receipt;
  for(const [hatId,correct] of [[cap,'苹果和香蕉'],['10318','香油']]){
    store.updateProfile(id,{outfit:{hat:hatId}});
    const dressed=a.read();
    const lesson=body=>store.hatSkillAction(b.account,{target:id,hatId,...body},b.ctx);
    const task=lesson({action:'show'});
    const learned=lesson({action:'answer',round:task.round,choice:task.choices.indexOf(correct)});
    assert.equal(learned.correct,true);
    assert.equal(!!learned.replayed,!!receipt);
    if(receipt)assert.equal(learned.receiptId,receipt);
    receipt=learned.receiptId;
    assert.deepEqual(learned.profile.inventory.items,[['夸奖','71000034',3]]);
    assert.deepEqual(a.read(),dressed);
  }
});

test('工坊 · 拒收错帽、夸奖、其他课程产物、重料和错片；未确认、越权以及变形的核单均不触发领取',t=>{
  const {a,b}=kitchen(t),id=a.account,body=craft(id),large=craft(id,'10319');
  a.study('chef-food',10);
  const bad=(b,code)=>assert.throws(()=>a.act(b),{code});
  for(const held of [false,true]){
    const before=a.read();
    for(const patch of [{owner:1},{confirmed:1},{confirmed:false},{confirmed:undefined},{hatId:'10315'},{hatId:10318}])
      bad({...body,...patch},'CHEF_HAT_FIELDS');
    bad({...body,owner:b.account},'CHEF_HAT_OWNER');
    for(const materials of [null,dough,[],[71000030],['71000008'],['71000034'],[dough,dough],foods,[[dough]]])
      bad({...body,materials},'CHEF_HAT_MATERIALS');
    for(const materials of [[dough],['71000034',...foods.slice(1)],[...foods,foods[0]],
      [foods[0],,foods[2],foods[3]],[foods[0],foods[0],...foods.slice(2)]])
      bad({...large,materials},'CHEF_HAT_MATERIALS');
    for(const parts of ['left,center,right',['center','left','right'],['left',,'right'],['left','center'],[...body.parts,'left']])
      bad({...body,parts},'CHEF_HAT_PARTS');
    for(const b of [{...old(),confirmed:true},{...check(id),confirmed:true},{...body,price:0},{...body,step:9},{...body,receiptId:randomUUID()}])
      bad(b,'UNKNOWN_FIELD');
    assert.deepEqual(a.read(),before);
    if(!held){
      const receipt=a.act(old());
      assert.equal(receipt.replayed,undefined);
      for(const r of [a.act(body),a.act(check(id))]){
        assert.equal(r.replayed,true);
        assert.equal(r.receiptId,receipt.receiptId);
      }
    }
  }
});

test('工坊 · 旧五课毕业生和旧赠礼，寄售、满包、保存中断与重读原单',t=>{
  const db=new DatabaseSync(':memory:'),id='7192626',time=Date.UTC(2026,11,22);
  t.after(()=>db.close());
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);
    CREATE TABLE profession_progress(account TEXT,course_id TEXT,completed INTEGER CHECK(completed BETWEEN 0 AND 5),
      paid_at INTEGER,finished_at INTEGER,PRIMARY KEY(account,course_id));
    CREATE TABLE profession_sessions(id TEXT PRIMARY KEY,account TEXT,course_id TEXT,lesson_index INTEGER,
      started_at INTEGER,ready_at INTEGER,status TEXT,ended_at INTEGER,receipt_id TEXT,reward TEXT);`);
  run('INSERT INTO users VALUES(?,?)',id,JSON.stringify(defaultProfile(id,'厨师学徒')));
  run("INSERT INTO profession_progress VALUES(?,'chef-food',5,100,200)",id);
  let reserved=false,legacy=false,interrupt=false;
  const read=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const save=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),id);
  const setCaps=caps=>{const p=read();p.inventory.caps=caps;save(p);};
  const open=()=>createProfessionStore({db,one,run,now:()=>time,requireProfile:read,hasLegacyGift:()=>legacy,
    isItemReserved:(a,code)=>reserved&&a===id&&code==='10318',persist:p=>{
      save(p);
      if(interrupt)throw Error('保存中断');
    },transaction:fn=>{
      db.exec('BEGIN IMMEDIATE');
      try{const r=fn();db.exec('COMMIT');return r;}
      catch(e){db.exec('ROLLBACK');throw e;}
    }});
  let s=open();
  const act=b=>s.professionAction(id,b),view=()=>s.getProfessions(id);
  const writes=()=>one('SELECT total_changes() AS n').n;
  assert.equal(chef(view()).courses[0].completed,10);
  assert.equal(status(view()),'ready');
  assert.deepEqual(read().inventory.items,[]);
  for(const caps of [[[10318,'旧帽']], [['10318','警察帽',0,'Infinity']], []]){
    legacy=!caps.length;
    setCaps(caps);
    const n=writes();
    assert.equal(status(view()),legacy?'claimed':'owned');
    for(const r of [act(craft(id)),act(check(id))]){
      assert.equal(r.alreadyOwned,true);
      assert.equal(r.replayed,true);
      assert.equal(r.receiptId,undefined);
    }
    assert.equal(writes(),n);
  }
  legacy=false;
  reserved=true;
  assert.equal(status(view()),'reserved');
  assert.throws(()=>act(craft(id)),{code:'FLEA_ITEM_RESERVED'});
  assert.throws(()=>act(check(id)),{code:'CHEF_HAT_MISSING'});
  reserved=false;
  setCaps(Array(10000).fill(['x','旧帽']));
  assert.throws(()=>act(craft(id)),{code:'BAG_FULL'});
  setCaps([]);
  interrupt=true;
  assert.throws(()=>act(craft(id)),/保存中断/);
  interrupt=false;
  assert.equal(status(view()),'ready');
  assert.deepEqual(read().inventory.caps,[]);
  assert.throws(()=>act(check(id)),{code:'CHEF_HAT_MISSING'});
  const first=act(craft(id));
  assert.equal(first.replayed,false);
  assert.equal(read().inventory.caps.length,1);
  setCaps([]); // 模拟仅留领帽回执的历史存档。
  s=open();
  assert.equal(status(view()),'claimed');
  const n=writes();
  for(const r of [act(old()),act(craft(id)),act(check(id))]){
    assert.equal(r.receiptId,first.receiptId);
    assert.equal(r.replayed,true);
    assert.deepEqual(r.profile.inventory.caps,[]);
  }
  assert.equal(writes(),n);
});

test('工坊 · 数字旧帽原样留在帽栏并可穿戴，不从道具或车栏认领',t=>{
  const dir=mkdtempSync(join(tmpdir(),'chef-hat-')),filename=join(dir,'only.sqlite');
  let store;
  t.after(()=>{try{store?.close();}finally{rmSync(dir,{recursive:true,force:true});}});
  store=createStore({filename,accountNumber:()=>'7194567'});
  const {account}=store.createUser({name:'小厨房',passwordHash:'scrypt$chef-test'});
  const db=new DatabaseSync(filename),profile=store.getProfile(account);
  const rows=[[10318,'旧小帮工'],[10319,'小小厨师帽',0,'Infinity']];
  const save=()=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);
  try{
    profile.inventory.transports=[[10318,'同号旧车']];
    profile.inventory.items=[['旧物',10319]];
    save();
    const wear=hat=>store.updateProfile(account,{outfit:{hat}});
    for(const id of ['10318','10319'])assert.throws(()=>wear(id),{code:'ITEM_NOT_OWNED'});
    profile.inventory.caps=rows;
    profile.inventory.items=[];profile.inventory.transports=[];save();
    for(const id of ['10318','10319']){
      assert.equal(status(store.getProfessions(account),id),'owned');
      assert.ok(store.professionAction(account,craft(account,id)).alreadyOwned);
      assert.equal(wear(id).outfit.hat,id);
      assert.deepEqual(store.getProfile(account).inventory.caps,rows);
    }
    assert.throws(()=>wear('010318'),{code:'ITEM_NOT_OWNED'});
    assert.throws(()=>wear('10320'),{code:'ITEM_NOT_OWNED'});
    assert.deepEqual(store.getProfile(account).inventory.caps,rows);
  }finally{db.close();}
});
