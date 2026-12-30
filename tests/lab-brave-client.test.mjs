import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './helpers/tower-client-fixture.cjs';
import {labGame} from './helpers/lab-brave.mjs';
const {setup,clone,settle}=fixture;
async function page(g,packet=g.packet()){
 const e=setup({script:'canvas/yinwei/expedition.js',scene:'boxSchool',account:g.a,
  search:'?area=5',secureRandomOnly:true});
 await e.boot(packet);
 const press=(...labels)=>{
  for(const label of labels){
   const b=e.button(label);assert.ok(b,'missing '+label+' on '+e.app.textContent.slice(0,180));
   assert.ok(!b.disabled,label);b.click();
  }
 };
 const posts=()=>e.requests.filter(r=>r.url==='/api/kunta/action');
 async function accept(edit){
  const req=posts().at(-1),body=clone(req.options.body),res=g.call(body);
  if(edit)edit(res);
  e.ack(req,res);await settle();
  return {body,res};
 }
 return {e,posts,press,accept};
}
test('实验楼备战 · 真实换下修炼符，双方预览和确认值同时更新，不点确认不开战',async t=>{
 const g=labGame(t),{e,posts,press,accept}=await page(g);
 press('坚韧','继续探险 3/4','备战小偷');
 const health=g.k().stamina+16;
 assert.match(e.get('.ex-lab-pair').textContent,new RegExp('我　'+health+'＝小偷　'+health));
 press('切换到固定体力');assert.match(e.get('.ex-lab-pair').textContent,/小偷　58/);
 press('切换到勇者挑战','战斗');
 const old=e.button('确认挑战');assert.ok(old);
 press('再想想');old.click();assert.equal(posts().length,0);
 press('主法宝：修炼符','卸下');
 assert.equal((await accept()).body.action,'unequip');
 e.get('.tw-panel-close')?.click();
 const now=health-4;
 assert.equal(e.get('.ex-lab-pair').textContent,'我　'+now+'＝小偷　'+now);
 press('战斗','确认挑战');
 const {body}=await accept();
 assert.equal(body.braveHp,now);assert.equal(body.gate,2);assert.equal(body.orders,0);assert.equal(body.energy,0);
 assert.equal(e.app.dataset.page,'battle');assert.match(e.app.textContent,new RegExp('勇者 · 起始 '+now));
 const again=await page(g);assert.equal(again.e.app.dataset.page,'battle');
 assert.equal(again.posts().length,0);
});
test('实验楼备战 · 固定体力旧路径不发送勇者字段，旧礼包可回看，也可主动补战',async t=>{
 const g=labGame(t),x=await page(g);
 x.press('继续探险 3/4','备战小偷','切换到固定体力','战斗');
 const {body,res}=await x.accept();assert.equal(body.braveHp,undefined);
 assert.equal(res.kunta.expedition.enemyMaxHp,58);
 g.finish(res.kunta.expedition);g.call(g.chest());
 const y=await page(g);
 y.press('宝箱记录','补战勇者','战斗');assert.match(y.e.app.textContent,/不重发通关奖励/);
 y.press('再想想','返回探险');assert.equal(y.posts().length,0);
 y.press('补战勇者','战斗','确认挑战');
 const ok=await y.accept();assert.equal(ok.res.kunta.expedition.lab.review,true);
 g.finish(ok.res.kunta.expedition);const z=await page(g);
 z.press('宝箱记录');assert.equal(z.e.button('补战勇者'),undefined);
 z.press('去试炼勋章');assert.equal(z.e.messages.at(-1).data.rule,'trial-wall');
 assert.equal(z.posts().length,0);assert.equal(g.count('raidChest'),1);
});
test('实验楼备战 · 拒绝伪造血量、攻击、关次、补战和串用别处战报',async t=>{
 const g=labGame(t),x=await page(g);
 x.press('继续探险 3/4','备战小偷','战斗','确认挑战');
 const {res}=await x.accept(r=>r.kunta.expedition.lab.hp++);
 assert.notEqual(x.e.app.dataset.page,'battle');
 const packet=g.packet(),b=packet.kunta.expedition;
 assert.notEqual(b.lab.hp,res.kunta.expedition.lab.hp);
 for(const edit of [r=>r.combat.maxHp++,r=>r.enemyMaxHp--,r=>r.enemyHp--,r=>r.target.combat.attackDamage++,
   r=>r.target.combat.guard++,r=>r.lab.server++,r=>r.target.depth--,r=>r.lab.review=true,r=>delete r.lab]){
  const bad=clone(packet);edit(bad.kunta.expedition);
  const {e,posts}=await page(g,bad);
  assert.notEqual(e.app.dataset.page,'battle');assert.equal(posts().length,0);
 }
 g.finish(b);const after=g.packet();after.kunta.raids[5].lab.receiptId='expedition:missing';
 const {e}=await page(g,after);assert.equal(e.button('领取宝箱'),undefined);
});
test('实验楼备战 · 普通前三战和教学楼不提供勇者补战，原扣费确认仍可取消',async t=>{
 const g=labGame(t,{stages:0}),x=await page(g);
 x.press('夺回实验楼','备战二氧化碳','战斗');assert.match(x.e.app.textContent,/25 密令、15 精力/);
 assert.equal(x.e.get('.ex-lab-pair'),null);x.press('再想想');assert.equal(x.posts().length,0);
 const other=setup({script:'canvas/yinwei/expedition.js',scene:'boxSchool',account:g.a,search:'?area=1',secureRandomOnly:true});
 await other.boot(g.packet());other.button('守卫教学楼').click();
 assert.equal(other.button('补战勇者'),undefined);assert.equal(other.button('勇者挑战'),undefined);
});
