const test=require('node:test');
const assert=require('node:assert/strict');
const {clone,setup,settle}=require('./helpers/tower-client-fixture.cjs');

function ui(a,options={}){
 return setup({script:'canvas/yinwei/expedition.js',scene:'boxSchool',account:a,
  search:'?area=1',secureRandomOnly:true,...options});
}
const press=(e,label)=>{
 const button=e.button(label);assert.ok(button,'missing '+label+' on '+e.app.textContent.slice(0,160));
 assert.ok(!button.disabled,label+' should be active');button.click();return button;
};
const actions=e=>e.requests.filter(r=>r.url==='/api/kunta/action');
function posted(e){
 const last=actions(e).at(-1);assert.ok(last,'expected an expedition request');
 assert.equal(last.options.method,'POST');assert.equal(last.options.adoptProfile,false);return last;
}
async function game(t,{enrolled=true,...options}={}){
 const {kuntaFixture}=await import('./helpers/kunta-fixture.mjs');
 const x=kuntaFixture(t),a=x.user();if(enrolled)x.enroll(a);
 x.scene(a,options.scene||'boxSchool');
 const read=()=>x.world.getKunta(a),act=body=>x.act(a,clone(body));
 const boot=async(override={})=>{const e=ui(a,{...options,...override});await e.boot(read());return e;};
 const accept=async e=>{const post=posted(e),result=act(post.options.body);e.ack(post,result);await settle();return result;};
 const advance=(e,t=430)=>{x.advance(t);e.tick(t);};
 const e=await boot();return {x,a,e,boot,act,accept,read,advance};
}

test('clicking the second door updates the honest pre-battle preview, gear changes persist, unrelated data is never submitted',async t=>{
 const {e,accept,read}=await game(t);
 assert.equal(e.app.dataset.page,'route');assert.equal(actions(e).length,0);
 assert.equal(e.button('第 2 关 · 优良').disabled,true);
 press(e,'坚韧');assert.match(e.app.textContent,/体力上限增加 16/);
 press(e,'前往备战');assert.equal(e.app.dataset.page,'prepare');
 assert.match(e.all('.tw-info')[0].textContent,new RegExp('体力 '+(read().kunta.stamina+16)));
 assert.match(e.all('.tw-info')[1].textContent,/萤火虫/);assert.equal(e.all('.tw-photo')[1].querySelector('img').alt,'萤火虫');
 const old=e.get('.tw-main-slot');old.click();press(e,'卸下');
 const remove=posted(e).options.body;assert.equal(remove.slot,'weapon');assert.equal(remove.action,'unequip');await accept(e);
 assert.equal(read().kunta.loadout.weapon,null);
 old.click();assert.equal(e.get('.tw-mask'),null);
 const start=press(e,'战斗');start.click();assert.equal(actions(e).length,2);
 const body=posted(e).options.body;
 assert.deepEqual(Object.keys(body).sort(),['action','areaId','depth','expectedRevision','gate','requestId']);
 assert.equal(body.gate,2);assert.equal(body.depth,1);assert.equal(body.expectedRevision,read().kunta.revision);
 const result=await accept(e);assert.equal(result.kunta.expedition.playerHp,result.kunta.stamina+16);
 assert.equal(e.app.dataset.page,'battle');assert.equal(e.saveAccess,0);assert.equal(e.get('.tw-skip-entry'),null);
});

test('a real six-depth route starts at the next unearned find and a reload during the encounter resumes it',async t=>{
 const {e,accept,read,advance,boot}=await game(t);
 press(e,'反击');press(e,'前往备战');press(e,'战斗');await accept(e);
 assert.equal(e.button('凝神').disabled,false);
 press(e,'格挡');await accept(e);assert.equal(e.button('武器攻击').disabled,true);
 advance(e);assert.equal(e.button('格挡').disabled,true);assert.ok(e.button('凝神'));
 const after=await boot({search:'?area=5'});
 assert.equal(after.app.dataset.page,'battle');assert.match(after.app.textContent,/教学楼/);
 assert.equal(actions(after).length,0);
 while(read().kunta.expedition.status==='active'){
  press(after,'武器攻击');await accept(after);advance(after);
 }
 assert.match(after.app.textContent,/挑战成功/);assert.match(after.app.textContent,/图鉴新增：普通/);
 assert.equal(read().kunta.dojo.energy,95);
 press(after,'重新选择');assert.match(after.app.textContent,/实验楼/);
 const first=await boot();assert.equal(first.button('第 2 关 · 优良').getAttribute('aria-pressed'),'true');
 assert.equal(first.button('第 1 关 · 普通 · 已收集').disabled,false);
 press(first,'探险图鉴');assert.equal(first.all('.ex-item').length,24);
 assert.equal(first.all('.lit').length,1);assert.match(first.app.textContent,/已收集 1 \/ 84/);
 for(let n=0;n<3;n++)press(first,'下一页');
 assert.equal(first.all('.ex-item').length,12);assert.equal(first.button('下一页').disabled,true);
 const book=await boot({search:'?view=album'});assert.equal(book.app.dataset.page,'album');press(book,'返回背包');
 assert.deepEqual(book.replacements,['kunta.html?view=bag']);assert.equal(actions(book).length,0);
});

test('an uncertain acknowledgement replays the exact committed debit; duplicate click, new tab hint and stale result do not charge again',async t=>{
 const {e,act,accept,read}=await game(t);press(e,'前往备战');press(e,'战斗');
 const pending=posted(e),body=pending.options.body,result=act(body);
 const before=e.requests.length;
 e.emit('box:kunta-updated',{account:e.profile.account,revision:result.kunta.revision});
 assert.equal(e.requests.length,before);
 pending.reject(Error('interrupt'));await settle();
 assert.ok(e.button('战斗').disabled);
 press(e,'重试原操作');assert.deepEqual(posted(e).options.body,body);
 const replay=await accept(e);assert.equal(replay.replayed,true);assert.equal(read().kunta.dojo.energy,95);
 assert.equal(e.app.dataset.page,'battle');
 press(e,'退出探险');press(e,'继续战斗');assert.equal(actions(e).length,2);
 press(e,'退出探险');press(e,'确认退出');await accept(e);
 assert.equal(read().kunta.expedition.status,'abandoned');assert.equal(e.app.dataset.page,'route');
 press(e,'关闭');assert.equal(e.messages[0].data.type,'box-world-close-game');
});

test('field guards need no doors; automatic moves pause on document hide and scene changes invalidate outstanding work',async t=>{
 const {e,accept,read,advance}=await game(t,{search:'?area=1072',motion:true,reducedMotion:true});
 assert.equal(e.all('.ex-door').length,0);
 press(e,'前往备战');press(e,'战斗');assert.equal(posted(e).options.body.gate,0);assert.equal(posted(e).options.body.depth,0);await accept(e);
 press(e,'自动攻击');advance(e,570);
 assert.equal(posted(e).options.body.move,'attack');await accept(e);
 assert.equal(e.button('武器攻击').disabled,true);assert.equal(e.all('.tw-fighter')[1].querySelector('img').alt,'怪学生');
 e.document.hidden=true;e.document.emit('visibilitychange');advance(e,20000);assert.equal(actions(e).length,2);
 e.document.hidden=false;e.document.emit('visibilitychange');
 e.ack(e.requests.at(-1),read());await settle();advance(e);
 assert.equal(e.button('自动攻击').disabled,false);
 press(e,'武器攻击');const pending=posted(e);e.emit('box:scenechanged',{id:'square'});
 e.ack(pending,read());await settle();advance(e,2400);
 assert.equal(e.app.children.length,0);assert.equal(e.timerCount,0);
});

test('no enrollment, malformed target or inactive scene can spend energy; switch, logout and stale controls drop late responses',async t=>{
 const {e,boot}=await game(t,{enrolled:false});
 assert.ok(!e.button('战斗'));press(e,'前往密道');assert.equal(e.messages.at(-1).data.scene,'midao');
 const guest=await boot({profilePatch:{visitOwner:'9999999'}});assert.ok(!guest.button('前往密道'));
 const x=await game(t);for(const search of ['', '?area=6','?area=0','?area=1.2','?area=1.0','?area=01','?area=1e0','?area=1&area=5','?area=%201','?area=unknown']){
  const invalid=await x.boot({search});assert.equal(invalid.button('前往备战'),undefined);assert.equal(actions(invalid).length,0);
 }
 for(const action of [a=>a.update({account:'other'}),a=>a.update({server:2}),a=>a.emit('box:logout'),a=>a.context.emit('pagehide')]){
  const current=await x.boot();const old=press(current,'前往备战');press(current,'战斗');action(current);
  current.ack(posted(current),x.read());await settle();old.click();assert.equal(current.app.children.length,0);
  assert.equal(current.timerCount,0);assert.equal(actions(current).length,1);
 }
});

test('private records never render under a different identity; bad payloads, missing randomness and wrong battle scope fail closed',async t=>{
 const {e,read,boot,a}=await game(t);
 e.emit('box:kunta-updated',{account:'other',revision:900});assert.equal(e.requests.length,2);
 e.emit('box:kunta-updated',{account:a,revision:15});assert.equal(e.requests.length,3);
 const wrong=read();wrong.kunta.account='someone-else';e.ack(e.requests.at(-1),wrong);await settle();
 assert.ok(e.button('前往备战').disabled);assert.ok(e.button('重新读取'));assert.equal(actions(e).length,0);
 const crypto=await boot({nonceUnavailable:true});press(crypto,'前往备战');press(crypto,'战斗');
 assert.equal(actions(crypto).length,0);assert.match(crypto.app.textContent,/无法生成请求编号/);
});
