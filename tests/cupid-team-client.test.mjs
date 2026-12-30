import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

function setup(t){
 const x=sceneActivity(t),{store,db,actors,tick}=x;
 const a=x.player('爱心船长','4'),b=x.player('纸飞机','4');
 function connect(p){store.respondFriend(p.account,store.requestFriend(a.account,p.account).request.id,'accept');}
 connect(b);
 const open=p=>counter('wishing-light','4','',{},p.profile());
 const get=p=>store.getCupid(p.account,p.context);
 const send=(p,body)=>store.cupidAction(p.account,typeof body==='string'?
  {action:body,confirmed:true,ticket:get(p).cupid.ticket,requestId:randomUUID()}:body,p.context);
 function own(){
  a.visit('farm');actors.get(a.account).owner=a.account;
  store.savePosition(a.account,{scene:'farm',server:1,visitOwner:a.account});
  const farm=cmd=>store.farmAction(a.account,cmd,a.context),cropId='22000001';
  for(let i=0;i<2;i++){
   farm({action:'buy',cropId});const planting=farm({action:'sow',plot:0,cropId}).planting;tick(181000);
   farm({action:'harvest',...planting});
  }
  a.visit('4');send(a,'lightFly');
 }
 function high(){
  // Synthetic aggregate from other local players for the boundary only.
  db.prepare('INSERT INTO cupid_lights VALUES(?,0,140001,0,69999,23333,23333,23333)').run(b.account);
 }
 send(a,'lightStart');
 return {...x,a,b,open,get,send,connect,own,high};
}

test('团队面板 · 分页选择真实好友，先取消、再原单重试，受邀者答应但未自动参加',async t=>{
 const {a,b,open,get,send,connect,player}=setup(t);
 for(const name of ['蓝气球','小飞船','大风车'])connect(player(name,'4'));
 const ui=open(a);await ui.reply(get(a));ui.btn('团队奖励').click();assert.ok(ui.btn('领萌芽礼包').disabled);
 ui.btn('召集好友').click();ui.btn('下一页').click();assert.ok(ui.btn('下一页').disabled);ui.btn('上一页').click();
 const label='发召集令 · '+b.profile().name+' '+b.account;
 ui.btn(label).click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
 ui.btn(label).click();ui.btn('确定').click();const input=ui.requests.at(-1).body;
 assert.equal(input.action,'teamCall');assert.equal(input.target,b.account);
 const saved=send(a,input);ui.pending.shift().reject(Error('无回包'));await new Promise(r=>setImmediate(r));
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,input);
 const echo=send(a,input);assert.equal(echo.receipt.id,saved.receipt.id);await ui.reply(echo);
 assert.match(ui.byId('hint').textContent,/已核对原收据/);
 const v=open(b);await v.reply(get(b));v.btn('邀请 1').click();
 const who=' · '+a.profile().name+' '+a.account;
 v.btn('婉拒'+who).click();v.btn('再想想').click();v.btn('答应'+who).click();v.btn('确定').click();
 const yes=v.requests.at(-1).body;assert.equal(yes.target,a.account);assert.equal(yes.action,'teamAccept');
 await v.reply(send(b,yes));v.btn('回放飞台').click();assert.ok(v.btn('开启放飞'));assert.equal(v.btn('邀请 1'),undefined);
 assert.equal(v.adopted.length,0);assert.equal(get(a).cupid.team.total,0);
});
test('团队面板 · 七万次临界点角色未放飞不能领，错帽和错票不采信，重开可去背包',async t=>{
 const {a,open,get,send,own,high}=setup(t);high();
 const no=open(a);await no.reply(get(a));no.btn('团队奖励').click();
 for(const name of ['萌芽礼包','花开礼包','爱之翼'])assert.ok(no.btn('领'+name).disabled);
 own();const win=open(a);await win.reply(get(a));win.btn('团队奖励').click();
 win.btn('领爱之翼').click();win.btn('确定').click();const req=win.requests.at(-1).body;
 const wrong=send(a,req);wrong.receipt.itemId='60015';await win.reply(wrong);
 assert.equal(win.adopted.length,0);assert.match(win.byId('hint').textContent,/没有核对上/);
 win.btn('核对收据').click();await win.reply(send(a,req));assert.equal(win.adopted.length,1);
 assert.ok(!win.btn('领爱之翼'));win.btn('去背包试戴').click();
 assert.equal(win.messages[0].destination,'10272');assert.equal(win.messages[0].rule,'cupid');
 for(const edit of [
  c=>c.team.total=0,c=>c.team.people=-1,c=>c.teamWings=false,c=>c.team.ticket='old',
  c=>c.team.earned[2].need=700,c=>c.team.earned[2].itemId='60020',c=>c.team.earned[2].mine=0,
  c=>c.team.friends[0].account=c.account,c=>c.team.friends.push(c.team.friends[0])
 ]){
  const u=open(a),r=get(a);edit(r.cupid);await u.reply(r);assert.equal(u.btn('团队奖励'),undefined);assert.equal(u.adopted.length,0);
 }
});
test('团队面板 · 召集回单和接收对象、时效、送达方向与联系状态相符才展示',async t=>{
 const {a,b,open,get,send}=setup(t);
 const u=open(a);await u.reply(get(a));u.btn('团队奖励').click();u.btn('召集好友').click();
 u.btn('发召集令').click();u.btn('确定').click();const req=u.requests.at(-1).body;
 const reply=send(a,req);reply.receipt.target=a.account;await u.reply(reply);
 assert.match(u.byId('hint').textContent,/没有核对上/);assert.equal(u.adopted.length,0);
 for(const edit of [c=>c.sent=1,c=>c.until--,c=>c.id='invitation',c=>c.state='public']){
  const ui=open(b),r=get(b);edit(r.cupid.team.friends[0].call);
  await ui.reply(r);assert.equal(ui.btn('邀请 1'),undefined);
 }
});
