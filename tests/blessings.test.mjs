import assert from 'node:assert/strict';
import test from 'node:test';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const trail=[['book','4'],['meet','square'],['xiaoma','inn'],['lonelyGhost','colaShip'],['mimi','ballRoom'],['zuozuo','ditch'],['claim','square'],['open','1']];
const seals=['平安喜乐','万事如意','年年有余','笑口常开'];
const ids=['12015','12016','12017','12018','12019'];
function setup(t,options){
  const x=sceneActivity(t,options),{store}=x,a=x.player('寄祝福','4');
  const read=()=>store.getBlessings(a.account,a.context);
  const act=body=>store.blessingsAction(a.account,body,a.context);
  function at(i){
    const [action,scene]=trail[i];
    a.visit(scene);
    return {action,ticket:read().blessing.ticket,requestId:'new-year-mail-'+i,...(i>=2&&i<=5?{card:i-2}:{})};
  }
  function put(change){
    const p=a.profile();change(p.inventory.items);
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  }
  return {...x,a,read,act,at,put};
}
test('新年好 · 四位朋友当面送达；福袋只能拆一次，五样年货能在火焰山按价出售',t=>{
  const {a,read,act,at,store,player}=setup(t);
  a.mission('1001',0);const task=a.progress(),before=a.profile(),b=player('也送祝福','square');
  for(let i=0;i<8;i++){
    const body=at(i),p=a.profile(),v=act(body);
    assert.equal(v.blessing.step,i+1);assert.equal(v.replayed,false);assert.equal(v.receipt.after,v.blessing.ticket);
    assert.deepEqual(v.blessing.cards,[0,1,2,3].slice(0,Math.max(0,i-1)));
    assert.equal(v.profile.revision,p.revision+(i>=6?1:0));assert.deepEqual(v.profile,read().profile);
    assert.deepEqual(act(body),{...v,replayed:true});
    assert.throws(()=>act({...body,requestId:body.requestId+'-new'}),{code:'BLESSING_ORDER'});
    if(i===6)assert.deepEqual(a.profile().inventory.items.at(-1),['福袋','12013',3]);
  }
  assert.deepEqual(a.progress(),task);assert.equal(store.getBlessings(b.account,b.context).blessing.step,0);
  assert.deepEqual(a.profile().inventory.items.slice(-5).map(r=>r[1]),ids);
  assert.equal(a.profile().coins,before.coins);
  a.visit('volcano');
  const cash=store.oasisAction(a.account,{action:'sell',requestId:'new-year-sale-001',items:ids.map(id=>({id,count:1}))},a.context);
  assert.equal(cash.profile.coins,before.coins+25);
  assert.deepEqual(cash.profile.inventory.items,before.inventory.items);
  assert.equal(read().blessing.step,8);
});
test('新年好 · 背包满、特殊道具、停服准备不会吞袋或预先记账，空位足够可接着拆',t=>{
  let drain=false;
  const {at,act,put,read}=setup(t,{isDeploymentDraining:()=>drain});
  for(let i=0;i<6;i++)act(at(i));
  const claim=at(6);drain=true;assert.throws(()=>act(claim),{code:'BLESSING_PAUSE'});drain=false;
  put(items=>{while(items.length<10000)items.push(['回天石','12126',3]);});
  assert.throws(()=>act(claim),{code:'BLESSING_FULL'});assert.equal(read().blessing.step,6);
  put(items=>items.pop());act(claim);const open=at(7),full=read();
  assert.throws(()=>act(open),{code:'BLESSING_FULL'});assert.deepEqual(read(),full);
  put(items=>{items.splice(0,4);items.at(-1).push(2);});
  assert.throws(()=>act(open),{code:'BLESSING_MISSING'});assert.equal(read().blessing.step,7);
  put(items=>items.at(-1).pop());assert.equal(act(open).profile.inventory.items.length,10000);
});
test('新年好 · 只认现场、顺序、收据和预设贺卡；读写都绑定登陆和分服',async t=>{
  const x=setup(t),{a,act,at,read,actors}=x,http=await activityApi(t,x);
  const post=body=>http(a,'blessings/action',body);
  assert.equal((await http(null,'blessings')).status,401);
  assert.equal((await http(a,'blessings?123')).status,400);
  const book=at(0);assert.equal((await http(a,'blessings')).blessing.ticket,book.ticket);
  assert.equal((await post({...book,card:0})).status,400);assert.equal((await post(book)).blessing.step,1);
  assert.equal((await post(book)).replayed,true);
  const meet={...book,ticket:read().blessing.ticket,action:'meet',requestId:'visit-the-square'};
  assert.throws(()=>act(meet),{code:'BLESSING_PLACE'});act(at(1));
  const first=at(2);
  assert.throws(()=>act({...first,action:'mimi'}),{code:'BLESSING_ORDER'});
  for(const card of ['0',1.2,-1,4,{},null])assert.throws(()=>act({...first,card}),{code:'BLESSING_FIELDS'});
  a.visit('inn',2);assert.throws(()=>act(first),{code:'BLESSING_ORDER'});
  a.visit('inn');act(first);assert.throws(()=>act({...first,card:1}),{code:'BLESSING_CONFLICT'});
  actors.get(a.account).owner='other';assert.throws(read,{code:'BLESSING_ROOM'});
  actors.delete(a.account);assert.equal((await post(first)).status,409);
});
test('新年好 · 真收据驱动选卡、二次确认、重读；只有领袋与拆袋采纳角色资料',async t=>{
  const {a,act,at,read}=setup(t);
  for(let i=0;i<8;i++){
    const {action,card}=at(i),scene=a.profile().scene;
    const entry=action==='open'?'bag':['meet','claim'].includes(action)?'yambean':action;
    const panel=counter('blessings',scene,'#'+entry,{},a.profile());await panel.reply(read());
    const click=label=>{const b=panel.btn(label);assert.ok(b,label);b.click();};
    const label=seals[card]||({book:'接下委托',meet:'拿好四张贺卡',claim:'领取福袋',open:'拆福袋'})[action];
    click(label);
    if(card!=null||i===7){
      click('再想想');assert.equal(panel.requests.length,1);click(label);click('确定');
    }
    const {body}=panel.requests.at(-1);assert.equal(body.action,action);assert.equal(body.card,card);
    const saved=act(body);
    if(i===7){
      panel.pending.shift().reject(new Error('offline'));await new Promise(r=>setImmediate(r));click('核对收据');
      assert.equal(panel.requests.at(-1).body.requestId,body.requestId);
    }
    await panel.reply(i===7?act(body):saved);
    assert.equal(panel.adopted.length,i>=6?1:0);
    if(i===3){click('听寂寞的小幽灵的回信');assert.match(panel.byId('hint').textContent,/小幽灵/);}
    if(i===1){click('去马里亚纳');assert.equal(panel.messages[0].destination,'xiaoma');assert.equal(panel.messages[0].target.account,a.account);}
  }
});
