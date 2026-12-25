import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const room='mushroom1',modelId='32000018',version='bear-playroom-20130531-v1';
const pieces=['30010196','30010198','30010202','30010194'];
const crops={'22000044':25,'22000016':35,'22000031':25,'22000001':50,'22000043':48,'22000012':48,'22000029':28};
const supplies={'31000009':10,'31000010':4};
const day=86400000;
function family(t,{join=false}={}){
 const g=sceneActivity(t),{store,player,db,actors}=g;
 const p=player('绿叶小园丁','1'),other=player('小贝','1'),{account,context}=p;
 const scores=()=>store.getSports(account,context).sports;
 if(join)store.sportsAction(account,{action:'join',answers:[3,2,1],ticket:scores().ticket,requestId:randomUUID()},context);
 function enter(owner=account){
  p.visit(room);actors.get(account).owner=owner;
  store.savePosition(account,{scene:room,server:1,visitOwner:owner});
 }
 enter();
 const preview=(id=modelId)=>store.getModelSet(account,context,id);
 const act=b=>store.homeAction(account,b,context);
 const cmd=()=>({action:'craftSet',requestId:randomUUID(),modelId,room,server:1,version,confirmed:true,week:preview().plan.week});
 const use=index=>({action:'collectModel',pieceId:pieces[index],modelId,room,day:store.getHome(account).home.workshop.day});
 function stock(){
  store.getFarm(account);
  db.prepare("UPDATE farms SET data=json_set(data,'$.produce',json(?)) WHERE account=?")
   .run(JSON.stringify({...crops,'22000043':50,'22000013':5}),account);
  const workshop=store.getHome(account).home.workshop;
  Object.assign(workshop.quantities,supplies,{'31000006':6});
  db.prepare('INSERT INTO homes VALUES(?,?,?)').run(account,JSON.stringify({placements:[],workshop}),g.now());
 }
 const snapshot=()=>['users','homes','farms','home_pattern_receipts','sports_scores','sports_wings'].map(name=>
  db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all());
 return {...g,p,other,account,context,preview,act,cmd,use,stock,snapshot,enter,scores};
}

test('玩具总动员 · 九项材料按指定房间读取，蘑菇洗手间原入口不变，查询不写账',async t=>{
 const g=family(t),api=await activityApi(t,g),before=g.snapshot();
 const url='home/model-set',query='?modelId='+modelId;
 assert.equal((await api(null,url+query)).status,401);
 for(const extra of ['?modelId=',query+'&modelId=32000011','?modelId=32000099',query+'&owner='+g.other.account]){
  assert.equal((await api(g.p,url+extra)).status,400);
 }
 const bath=await api(g.p,url),start=await api(g.p,url+query);
 assert.equal(start.status,200);assert.equal(bath.plan.modelId,'32000011');
 assert.deepEqual(bath.plan,(await api(g.p,url+'?modelId=32000011')).plan);
 assert.deepEqual(start.plan.costs.map(v=>[v.name,v.quantity,v.group,v.held]),[
  ['汽车嘟嘟',25,'农场',0],['点子草',35,'农场',0],['抱抱熊',25,'农场',0],
  ['棉花',50,'农场',0],['七彩小丑',48,'农场',0],['竹材',48,'农场',0],
  ['转转扇',28,'农场',0],['七彩油漆桶',10,'休闲',0],['蜗牛卷尺',4,'休闲',0]
 ]);
 assert.throws(()=>g.act(g.cmd()),{code:'SET_MATERIAL_SHORT'});
 assert.deepEqual(g.snapshot(),before);
});

test('抱抱熊找卷尺、泡泡池找油漆，原先当天已经领过的另一种材料按原记录返回',t=>{
 const g=family(t),{act,use,db,account,store}=g;
 const bear=use(0),pool=use(1);
 assert.equal(act(bear).materialId,'31000010');
 assert.equal(act(pool).materialId,'31000009');
 const data=JSON.parse(db.prepare('SELECT data FROM homes WHERE account=?').get(account).data);
 const lab=data.workshop;
 lab.collected[pieces[0]]='31000009';
 lab.quantities['31000010']=0;lab.quantities['31000009']=2;
 db.prepare('UPDATE homes SET data=? WHERE account=?').run(JSON.stringify(data),account);
 const old=act(bear);assert.equal(old.replayed,true);assert.equal(old.materialId,'31000009');
 assert.equal(act(pool).replayed,true);
 g.tick(day);
 assert.equal(act(use(1)).materialId,'31000009');
 assert.equal(act(use(0)).materialId,'31000010');
 const now=store.getHome(account).home.workshop.quantities;
 assert.equal(now['31000009'],3);assert.equal(now['31000010'],1);
});

test('四件套 · 同一确认并发只扣一次，四件进仓库，第一季按四件记 54 条丝带，第五季不变',async t=>{
 const g=family(t,{join:true}),{act,preview,p,stock,enter,other,db,account,context}=g;
 stock();
 const body=g.cmd(),before=p.profile(),api=await activityApi(t,g),post=b=>api(p,'home/action',b);
 assert.equal(preview().plan.ribbons,54);
 enter(other.account);assert.throws(()=>act(body),{code:'SET_ROOM'});enter();
 const [l,r]=await Promise.all([post(body),post(body)]);
 assert.deepEqual([l.status,r.status],[200,200]);assert.notEqual(l.replayed,r.replayed);
 assert.deepEqual(l.receipt,r.receipt);assert.deepEqual(l.receipt.pieces,pieces);
 assert.deepEqual(l.receipt.sports,{kind:'craft',itemId:'60011',amount:54,total:54,week:body.week,plays:4});
 assert.equal(p.profile().coins,before.coins);
 assert.equal(p.profile().inventory.furniture.length,before.inventory.furniture.length+4);
 assert.ok(g.scores().wings.now.matches.every(m=>!m.me.points));
 assert.deepEqual(preview().plan.costs.map(c=>c.held),[0,0,0,0,2,0,0,0,0]);
 assert.deepEqual(preview().plan.known,pieces);assert.equal(preview('32000011').plan.order,null);
 assert.equal(preview('32000011').plan.costs.find(c=>c.id==='22000013').held,5);
 assert.equal(preview('32000011').plan.costs.find(c=>c.id==='31000006').held,6);
 assert.equal(db.prepare('SELECT count(*) AS n FROM home_pattern_receipts').get().n,1);
 for(const pieceId of pieces)assert.throws(()=>act({action:'craftModel',pieceId,modelId,version:'local-pattern-v1',
  requestId:randomUUID()}),{code:'PATTERN_OWNED'});
 assert.throws(()=>act({...body,modelId:'32000011',version:'mushroom-bath-20130424-v1'}),{code:'PATTERN_REQUEST_CONFLICT'});
 assert.throws(()=>act(g.cmd()),{code:'SET_OWNED'});
 const snap=g.snapshot();g.tick(7*day);
 const copy=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
 try{
  assert.deepEqual(copy.getModelSet(account,context,modelId).plan.order,l.receipt);
  assert.equal(copy.homeAction(account,body,context).receiptId,l.receiptId);
  assert.deepEqual(g.snapshot(),snap);
 }finally{copy.close();}
});

test('玩具四件套 · 少一片收成、延迟到新一周、库存或订单落库失败不消耗其余材料',t=>{
 const g=family(t,{join:true}),{stock,cmd,act,db,account,snapshot}=g;
 stock();const old=cmd();
 const quantity=db.prepare("UPDATE farms SET data=json_set(data,'$.produce.22000043',?) WHERE account=?");
 quantity.run(47,account);let before=snapshot();
 assert.throws(()=>act(old),{code:'SET_MATERIAL_SHORT'});assert.deepEqual(snapshot(),before);
 quantity.run(48,account);
 g.tick(day*7);before=snapshot();
 assert.throws(()=>act(old),{code:'SET_WEEK_CHANGED'});assert.deepEqual(snapshot(),before);
 for(const change of [{version:'mushroom-bath-20130424-v1'},{modelId:'32000011'},{server:20},{confirmed:false},{quantity:1}]){
  assert.throws(()=>act({...cmd(),...change}));assert.deepEqual(snapshot(),before);
 }
 const order=cmd();
 for(const when of ['BEFORE INSERT ON home_pattern_receipts','BEFORE UPDATE ON farms','BEFORE UPDATE OF profile ON users']){
  db.exec("CREATE TRIGGER hold_set "+when+" BEGIN SELECT RAISE(ABORT,'stop writing'); END;");
  assert.throws(()=>act(order),/stop writing/);
  db.exec('DROP TRIGGER hold_set');assert.deepEqual(snapshot(),before);
 }
 assert.equal(act(order).replayed,false);
});
