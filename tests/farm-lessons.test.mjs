import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync} from 'node:fs';
import {createStore} from '../server/store.mjs';

const courses={
  sow:['market','buy','plant','finish'],harvest:['harvest','produce','sell','finish'],delivery:['truck','merchant','sell','finish']
};
const trial={speed:10,'free-speed':1,'free-food':1,food:1};
const body=(courseId,step)=>({action:'lessonStep',courseId,step});
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'box-farm-guide-')),filename=join(dir,'guide.sqlite');
  let store=createStore({filename});const db=new DatabaseSync(filename);
  t.after(()=>{db.close();store.close();rmSync(dir,{recursive:true,force:true});});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$fixture'});
    store.savePosition(account,{scene:'farm',x:512,y:420,visitOwner:''});store.getFarm(account);return account;
  }
  const a=player('稻草人'),b=player('学种地');
  const apply=(input,actor=a)=>store.farmAction(actor,input);
  const step=(id,action,actor=a)=>apply(body(id,action),actor);
  const course=(id,actor=a)=>courses[id].map(action=>step(id,action,actor)).at(-1);
  const read=(actor=a)=>store.getFarm(actor).farm;
  const stock=(key,value,user=a)=>db.prepare('UPDATE farms SET data=json_set(data,?,?) WHERE account=?').run('$.'+key,value,user);
  const snapshot=()=>JSON.stringify(['users','farms','farm_receipts'].map(name=>db.prepare('SELECT * FROM '+name).all()));
  function reject(input,code){
    const before=snapshot();assert.throws(()=>apply(input),{code});assert.equal(snapshot(),before);
  }
  const count=()=>db.prepare("SELECT count(*) AS n FROM farm_receipts WHERE actor=? AND action='lessonStep'").get(a).n;
  return {a,b,apply,step,course,read,stock,snapshot,reject,count,get store(){return store;},
    visit(){db.prepare("UPDATE users SET profile=json_set(profile,'$.scene','farm','$.visitOwner',?) WHERE account=?").run(b,a);},
    restart(){store.close();store=createStore({filename});}};
}

test('only the last checkpoint grants real jars, no demo order/coins/plots/XP or mission progress; retry, restart and account isolation',t=>{
  const x=setup(t),before=x.read(),profile=x.store.getProfile(x.a);
  const first=x.step('sow','market');
  assert.equal(first.replayed,false);assert.equal(first.profile,undefined);
  assert.equal(x.step('sow','market').receiptId,first.receiptId);
  x.step('sow','buy');x.step('sow','plant');
  assert.equal(x.read().lessons.sow.next,'finish');assert.deepEqual(x.read().seeds,before.seeds);
  const done=x.step('sow','finish');
  assert.deepEqual(done.lesson,{courseId:'sow',step:'finish',seedId:'22000016',seedCount:6,toolId:'speed',toolCount:3});
  x.course('harvest');x.course('delivery');x.restart();
  assert.equal(x.count(),12);
  const retry=x.course('sow');assert.equal(retry.receiptId,done.receiptId);assert.equal(retry.replayed,true);
  assert.equal(x.count(),12);const after=x.read();
  assert.deepEqual(after.seeds,{...before.seeds,'22000016':6,'22000017':6,'22000026':5});
  assert.deepEqual(after.supplies.stock,{speed:6,food:1});
  for(const key of ['level','xp','plots','produce','magicCrystals','tasks','sowing','nextPlot'])assert.deepEqual(after[key],before[key],key);
  assert.deepEqual(x.store.getProfile(x.a),profile);
  assert.equal(x.store.getFarm(x.b,x.a).farm.lessons,undefined);
  assert.equal(x.read(x.b).lessons.sow.next,'market');assert.deepEqual(x.read(x.b).supplies.stock,{});
  x.course('delivery',x.b);assert.equal(x.read(x.b).seeds['22000026'],5);
  assert.equal(x.read(x.b).seeds['22000016'],undefined);
});

test('strict checkpoint order, no mixed IDs, quantity override, owner switch, visitor or scene bypass',t=>{
  const x=setup(t);
  for(const id of Object.keys(courses))x.reject(body(id,'finish'),'FARM_LESSON_ORDER');
  for(const malformed of [body('fake','buy'),body('toString','buy'),body('sow','harvest'),body(['sow'],'buy'),body('harvest',{}),body('delivery','next')])
    x.reject(malformed,'FARM_LESSON_ACTION');
  for(const key of ['quantity','seedId','requestId','toolCount','owner','coins'])
    x.reject({...body('sow','market'),[key]:1},'UNKNOWN_FIELD');
  x.step('harvest','harvest');x.reject(body('sow','buy'),'FARM_LESSON_ORDER');
  x.reject(body('harvest','sell'),'FARM_LESSON_ORDER');assert.equal(x.count(),1);
  x.store.savePosition(x.a,{scene:'station',x:500,y:400});x.reject(body('harvest','produce'),'FARM_LESSON_SCENE');
  x.visit();x.reject(body('harvest','produce'),'FARM_LESSON_SCENE');
});

test('full seed/tool stores roll back the final receipt and let the player resume without losing a step',t=>{
  const x=setup(t);x.course('sow');
  for(const k of courses.harvest.slice(0,-1))x.step('harvest',k);
  x.stock('seeds."22000017"',9994);x.reject(body('harvest','finish'),'SEED_CAPACITY');
  x.stock('seeds."22000017"',9993);x.stock('supplies.stock.speed',9997);
  x.reject(body('harvest','finish'),'FARM_SUPPLY_CAPACITY');
  x.restart();assert.equal(x.read().lessons.harvest.next,'finish');assert.equal(x.count(),7);
  x.stock('supplies.stock.speed',9996);const result=x.step('harvest','finish');
  assert.equal(result.farm.supplies.stock.speed,9999);assert.equal(result.farm.seeds['22000017'],9999);
  x.stock('supplies.stock.speed',0);x.stock('seeds."22000017"',0);
  const again=x.step('harvest','finish');assert.equal(again.replayed,true);assert.equal(again.receiptId,result.receiptId);
  assert.equal(again.farm.seeds['22000017'],0);assert.equal(again.farm.supplies.stock.speed,0);
});

for(const n of [0,1,2,3])test('the level five trial and tutorial overlap once, even when claimed after '+n+' lessons and doses are consumed',t=>{
  const x=setup(t),ids=['sow','delivery','harvest'];
  for(const id of ids.slice(0,n))x.course(id);
  if(n)x.stock('supplies.stock.speed',0);
  x.stock('xp',100);
  const claim={action:'claimSupplies',requestId:randomUUID()};
  const result=x.apply(claim);
  const expected={...trial,speed:10-(n===3?6:n?3:0)};if(n>1)delete expected.food;
  assert.deepEqual(result.supply.items,expected);
  x.restart();
  for(const id of ids.slice(n))assert.equal(x.course(id).lesson.toolCount,0);
  assert.deepEqual(x.apply(claim).supply.items,result.supply.items);
  assert.deepEqual(x.read().supplies.stock,{...trial,speed:result.supply.items.speed});
  for(const id of ids)assert.equal(x.read().lessons[id].completed,true);
  x.reject({...claim,requestId:randomUUID()},'FARM_TRIAL_CLAIMED');
});
