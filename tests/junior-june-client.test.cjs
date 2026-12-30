const test=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite'),{randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const path='public/legacy/canvas/paint/';
const scripts=['junior-meeting','junior-june','junior-press'].map(f=>readFileSync(path+f+'.js','utf8'));
const settle=()=>new Promise(done=>setImmediate(done));
const story='种下一粒种子，雨后长出了小小的芽。';
const news='密使专属的蓝花能结双倍果实。';
const memo='我想读一本植物手册。',others='伙伴们想要多几处赏花的地方。';
function node(tag){
 return {tag,children:[],textContent:'',setAttribute(key,value){this[key]=value;},
  append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},
  walk(){return [this,...this.children.flatMap(c=>c.walk())];}};
}
async function setup(t,selected=true){
 const {createJuniorJune}=await import('../server/junior-june.mjs');
 const {createJuniorPress}=await import('../server/junior-press.mjs');
 const {reviewJuneStore}=await import('../scripts/review-junior-june.mjs');
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY);CREATE TABLE social_blocks(actor TEXT,target TEXT);');
 const people=new Map(),now=()=>1780800000000;
 const shared={db,now,requireProfile:a=>people.get(a),
  getLiveActor:a=>people.get(a),isDeploymentDraining:()=>false,assertCanSpeak(){}};
 shared.transaction=fn=>{
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
 };
 const press=createJuniorPress(shared),june=createJuniorJune(shared);
 const review=(id,action='approve')=>reviewJuneStore(db,action,id,now);
 function player(eligible=true){
  const account=String(7330400+people.size),identity={account,scene:'book',server:7,name:'保密署名'},ctx={sessionId:randomUUID()};
  db.prepare('INSERT INTO users VALUES(?)').run(account);people.set(account,identity);
  const base=()=>press.getJuniorPress(account,ctx).press;
  const read=()=>june.getJuniorJune(account,ctx).june;
  function body(action,version,fields){
   return {owner:account,action,version,scene:identity.scene,server:identity.server,requestId:randomUUID(),confirmed:true,...fields};
  }
  if(eligible){
   const act=(action,fields)=>press.juniorPressAction(account,body(action,base().version,fields),ctx);
   act('enrol');for(const [question,choice]of [1,0,2].entries())act('answer',{question,choice});
   act('comment',{text:base().article.examples[0],publish:true});
   for(const question of [1,2,0])act('ask',{guest:'bird',question});
   act('file',{...base().draft,publish:true});
   assert.equal(base().step,5);assert.equal(base().claim,null);
  }
  const submit=payload=>june.juniorJuneAction(account,payload,ctx);
  return {base,read,identity,submit,act:(action,fields)=>submit(body(action,read().version,fields))};
 }
 const mine=player(selected);
 async function open(book=true,showJune=true){
  const page=node('div'),scope=node('span'),notice=node('span'),messages=[],calls=[];
  scope.textContent='推推';let active=true,current=mine.identity,hook=null;
  const document={createElement:node,getElementById:id=>id==='ttScope'?scope:null};
  const win={document,location:{origin:'https://example.invalid'},parent:{postMessage:(v,o)=>messages.push([structuredClone(v),o])}};
  for(const [i,s] of scripts.entries())if(i!==1||showJune)vm.runInNewContext(s,{window:win});
  const app=win.BoxJuniorPress.create({book,page,notice,profile:()=>current,nonce:randomUUID,valid:()=>active,
   hasStory:()=>assert.fail('不得读取普通故事'),back:()=>{active=false;app.close();},
   request(path,options){
    assert.equal(options.adoptProfile,false);
    const b=options.body;assert.equal(options.method,b?'POST':'GET');
    if(path==='/api/junior-press')return {press:mine.base()};
    assert.equal(path,b?'/api/junior-june/action':'/api/junior-june');
    calls.push(structuredClone(b));const data=b?mine.submit(b):{june:mine.read()};
    return hook?hook(data,b):data;
   }});
  const find=label=>page.walk().find(b=>b.tag==='button'&&(b.textContent===label||b['aria-label']===label));
  const text=()=>page.walk().map(e=>e.textContent).join('\n')+'\n'+notice.textContent;
  const see=s=>assert.ok(text().includes(s),s+' in '+text());
  const nope=s=>assert.equal(text().includes(s),false,s+' in '+text());
  const click=async(...labels)=>{
   for(const label of labels){
    const b=find(label);assert.ok(b&&!b.disabled,label+' in '+text());b.onclick();await settle();
   }
  };
  const field=label=>page.walk().find(e=>['input','textarea'].includes(e.tag)&&e['aria-label']===label);
  const type=(label,value)=>{const e=field(label);assert.ok(e,label);e.value=value;e.oninput();};
  await app.open();if(showJune)await click('六月考核');
  return {app,click,find,calls,scope,messages,text,see,nope,notice,field,type,hook:fn=>hook=fn,
   change:delta=>current={...current,...delta}};
 }
 return {open,mine,review,player};
}

test('六月小记者 · 两处原菜单都能加载，缺六月模块时选拔和见面会仍可用',async t=>{
 for(const [file,prefix]of [[path+'story.html',''],['public/legacy/canvas/moodnote/index.html','../paint/']]){
  const html=readFileSync(file,'utf8');
  for(const ext of ['css','js'])assert.ok(html.includes(prefix+'junior-june.'+ext+'?'));
  assert.ok(html.indexOf('junior-june.js')<html.indexOf('junior-press.js'));
 }
 const {open}=await setup(t,false),x=await open(true,false);
 assert.ok(x.find('见面会'));assert.ok(!x.find('六月考核'));assert.ok(x.find('报名参加'));
 const y=await open(false);y.see('入选后可交稿');
 await y.click('故事投稿');assert.ok(!y.field('题目'));await y.click('故事展','播报栏','任务单','先去选拔');
 assert.ok(y.find('见面会'));assert.equal(y.calls.filter(b=>b?.confirmed).length,0);
 assert.ok(!y.scope.textContent.includes('六月考核'));
});

test('六月小记者 · 本人任意顺序分次交稿，一件一确认，匿名展与私人签收互不串稿',async t=>{
 const {mine,open,review}=await setup(t),before=mine.base(),x=await open(false);
 await x.click('交给珊珊');x.type('我的建议',memo);x.type('伙伴意见',others);
 await x.click('暂存草稿','本周播报');x.type('新闻稿',news);
 await x.click('预览本项');x.see('先选择播报题目');
 await x.click('密使蓝花','预览本项');x.see('推推六月播报栏');x.nope(others);
 await x.click('返回修改');assert.equal(x.field('新闻稿').value,news);
 assert.deepEqual(x.calls,[undefined]);
 await x.click('预览本项');const confirm=x.find('确认送审并匿名展出');
 confirm.onclick();confirm.onclick();await settle();assert.equal(x.calls.length,2);
 const q=x.calls.at(-1);assert.equal(q.source,'flower');assert.equal(q.publish,true);assert.equal(q.private,undefined);
 assert.equal(q.others,undefined);assert.equal(q.title,undefined);assert.equal(q.text,news);
 x.see('待审');await x.click('播报栏');x.see('还没有');x.nope(news);
 await x.click('交给珊珊');assert.equal(x.field('伙伴意见').value,others);assert.equal(x.field('我的建议').value,memo);
 await x.click('预览本项');x.see('始终不公开');x.nope(news);await x.click('确认交给珊珊');
 const r=x.calls.at(-1);assert.equal(r.private,true);assert.equal(r.text,memo);assert.equal(r.others,others);
 assert.equal(r.publish,undefined);assert.equal(r.source,undefined);x.see('待签收');
 review(mine.read().memo.id);review(mine.read().news.id);await x.click('刷新');x.see('已签收');x.see('已通过 2 / 3');
 await x.click('播报栏');x.see(news);x.nope(memo);x.nope(others);x.nope(mine.identity.account);
 await x.click('故事投稿','去盒子书屋');assert.equal(x.messages.length,1);
 assert.deepEqual(x.messages[0][0],{type:'box-world:journey-go',rule:'junior',destination:'book',
  target:{account:mine.identity.account,server:7,scene:'book'}});
 x.app.close();mine.identity.server=12;
 const y=await open();y.see('已通过 2 / 3');await y.click('故事投稿');
 y.type('题目',' 我的农场 ');y.type('正文','  '+story+'\r\n田里有了新朋友。  ');
 await y.click('预览本项');y.see('【小记者】我的农场');y.see('故事泡泡机六月故事展');
 await y.click('确认送审并匿名展出');
 const storyPost=y.calls.at(-1);
 assert.equal(storyPost.server,12);assert.equal(storyPost.title,'【小记者】我的农场');
 assert.equal(storyPost.text,story+'\n田里有了新朋友。');assert.equal(mine.read().complete,false);
 review(mine.read().story.id);await y.click('刷新');y.see('三项已通过');
 await y.click('去故事展','【小记者】我的农场');y.see(story);y.nope(memo);y.nope(mine.identity.name);
 assert.deepEqual(mine.base(),{...before,server:12});
 assert.equal(y.calls.filter(b=>b?.action==='wall'&&b.kind==='memo').length,0);
});

test('六月小记者 · 私人草稿只留在本次窗口，清空后原页和下一次考核不会带稿',async t=>{
 const {mine,open}=await setup(t),x=await open();
 await x.click('交给珊珊');x.type('我的建议',memo);x.type('伙伴意见',others);
 await x.click('故事展');x.see('先暂存');assert.equal(x.calls.length,1);
 await x.click('暂存草稿','回选拔','留在这里','交给珊珊');assert.equal(x.field('我的建议').value,memo);
 await x.click('回选拔','清空草稿并离开');assert.ok(x.find('见面会'));
 await x.click('六月考核','交给珊珊');assert.equal(x.field('我的建议').value,'');assert.equal(mine.read().memo,null);
 assert.deepEqual(x.calls,[undefined,undefined]);
});

test('六月小记者 · 重复标记、缺字、超长和联系信息不能确认，800 码点整文可以预览',async t=>{
 const {open}=await setup(t),x=await open();await x.click('故事投稿');
 for(const [title,text] of [['【小记者】重复',story],['标题','一 二 三 四 五 六 七 八 九'],['小雨','雨'.repeat(801)],['电话1234567',story],['小雨',story+' example.cn']]){
  x.type('题目',title);x.type('正文',text);await x.click('预览本项');assert.ok(!x.find('确认送审并匿名展出'));
 }
 x.type('题目','芽'.repeat(19));x.type('正文','苗🌱'.repeat(400));await x.click('预览本项');
 x.see('苗🌱'.repeat(400));assert.ok(x.find('确认送审并匿名展出'));await x.click('交给珊珊');
 x.type('我的建议',memo);await x.click('预览本项');assert.ok(!x.find('确认交给珊珊'));
 x.type('伙伴意见',others+'\n另起');await x.click('预览本项');assert.ok(!x.find('确认交给珊珊'));
 x.type('伙伴意见','意见'.repeat(51));await x.click('预览本项');assert.ok(!x.find('确认交给珊珊'));
 assert.deepEqual(x.calls,[undefined]);
});

test('六月小记者 · 审后撤回仅去掉该项，重交退稿、撤回待审各有记录',async t=>{
 const {open,mine,review}=await setup(t);
 for(const [kind,fields]of [
  ['news',{source:'gift',text:'进农场领每日礼包。',publish:true}],['memo',{text:memo,others,private:true}],
  ['story',{text:story,title:'【小记者】春天',publish:true}]
 ])review(mine.act(kind,fields).receipt.id);
 const x=await open();x.see('三项已通过');await x.click('交给珊珊','撤回本项','保留原稿');assert.ok(mine.read().complete);
 await x.click('撤回本项','确认撤回');const b=x.calls.at(-1);
 assert.deepEqual(Object.keys(b).sort(),['action','scene','owner','server','confirmed','version','id','requestId'].sort());
 assert.equal(b.id,mine.read().memo.id);assert.equal(mine.read().memo.state,'withdrawn');assert.equal(mine.read().approved,2);
 x.nope(others);assert.equal(x.field('我的建议').value,'');assert.equal(x.field('伙伴意见').value,'');
 x.type('我的建议',memo);x.type('伙伴意见',others);await x.click('预览本项','确认交给珊珊');
 review(mine.read().memo.id,'reject');await x.click('刷新');x.see('上次已退回');x.nope(others);assert.equal(x.field('我的建议').value,'');
 x.type('我的建议',memo);x.type('伙伴意见',others);await x.click('预览本项','确认交给珊珊','撤回本项','确认撤回');
 assert.equal(mine.read().memo.checked,null);assert.equal(mine.read().approved,2);
 await x.click('故事投稿','撤回本项','确认撤回','故事展');x.nope(story);x.see('还没有');
});

test('六月小记者 · 故事页码被撤稿钳回，拒绝匿名墙夹带作者或私人栏',async t=>{
 const {open,player,review}=await setup(t,false);
 let last;
 for(const name of ['金','木','水','火']){
  const author=player();review(author.act('story',{title:'【小记者】'+name,text:story,publish:true}).receipt.id);last=author;
 }
 const x=await open(false);
 await x.click('故事展');x.see('1 / 2');assert.equal(x.find('上一页').disabled,true);
 await x.click('下一页','【小记者】金');x.see(story);
 last.act('withdraw',{id:last.read().story.id});await x.click('回到列表');x.see('1 / 1');assert.equal(x.find('下一页').disabled,true);
 for(const extra of [{account:last.identity.account},{others},{name:last.identity.name},{number:42},{id:randomUUID()}]){
  x.hook(d=>{Object.assign(d.wall.works[0],extra);return d;});
  await x.click('故事展');x.see('没有读到');x.nope('【小记者】金');x.nope(last.identity.account);x.nope(others);
  x.hook(null);await x.click('重新读取');
 }
 x.hook(d=>{d.wall.kind='memo';return d;});await x.click('故事展');x.see('没有读到');
});

test('六月小记者 · 丢单只重读，换站回来仍见上次提交，收据错人、错号、串栏目不当成功',async t=>{
 const {open,mine}=await setup(t),x=await open();
 await x.click('本周播报','每日礼包');x.type('新闻稿','小屋里可以领每日礼包。');await x.click('预览本项');
 x.hook(()=>{throw Error('断线');});await x.click('确认送审并匿名展出');x.see('未核实回单');
 x.hook(null);await x.click('重新读取');x.see('待审');assert.equal(x.calls.at(-1),undefined);
 assert.equal(x.calls.filter(b=>b?.confirmed).length,1);assert.equal(mine.read().version,1);
 x.app.close();mine.identity.server=11;
 const y=await open(false);await y.click('本周播报');y.see('小屋里可以领每日礼包。');
 for(const change of [
  d=>d.june.account='0000001',d=>d.receipt.requestId=randomUUID(),d=>d.receipt.kind='story',
  d=>d.receipt.server++,d=>d.june.memo.text='串稿',d=>d.receipt.at++,d=>d.receipt.others=others
 ]){
  await y.click('交给珊珊');y.type('我的建议',memo);y.type('伙伴意见',others);await y.click('预览本项');
  y.hook(d=>{change(d);return d;});await y.click('确认交给珊珊');y.see('未核实回单');y.nope(memo);
  y.hook(null);await y.click('重新读取');y.see('待签收');y.see(others);
  await y.click('撤回本项','确认撤回');
 }
});

test('六月小记者 · 主持人审稿改版后保留待核稿，重读后仍要再次预览确认',async t=>{
 const {open,mine,review}=await setup(t),prev=mine.act('news',{source:'flower',text:news,publish:true});
 const x=await open();await x.click('故事投稿');
 x.type('题目','我的种子');x.type('正文',story);await x.click('预览本项');review(prev.receipt.id);
 await x.click('确认送审并匿名展出');x.see('进度有变化');assert.equal(mine.read().story,null);
 await x.click('重新读取');assert.equal(x.field('正文').value,story);assert.ok(!x.find('确认送审并匿名展出'));
 await x.click('预览本项','确认送审并匿名展出');
 assert.equal(mine.read().story.state,'pending');assert.equal(x.calls.at(-1).version,2);
 assert.notEqual(x.calls[1].requestId,x.calls.at(-1).requestId);
});

test('六月小记者 · 切场、换人、关窗不接迟到稿，切换栏目后旧确认失效',async t=>{
 const {open,mine}=await setup(t);
 for(const delta of [{scene:'4'},{server:12},{account:'0000001'},{visitOwner:'0000002'},null]){
  const x=await open();await x.click('故事投稿');x.type('题目','红叶');x.type('正文',story);await x.click('预览本项');
  const old=x.find('确认送审并匿名展出');await x.click('交给珊珊');old.onclick();await settle();assert.equal(mine.read().story,null);
  let resume;x.hook(d=>new Promise(resolve=>resume=()=>resolve(d)));await x.click('刷新');
  const before=x.text();if(delta)x.change(delta);else x.app.close();resume();await settle();
  assert.equal(x.text(),before);assert.equal(x.calls.filter(b=>b?.confirmed).length,0);
 }
 const x=await open();await x.click('故事投稿');x.type('题目','风');x.type('正文',story);await x.click('预览本项');
 x.change({server:12});x.find('确认送审并匿名展出').onclick();await settle();assert.equal(mine.read().story,null);
});


test('六月小记者 · 作客时不发无效跳转，可交意见，签收后的回放只读最新状态',async t=>{
 const {open,mine,review}=await setup(t);
 Object.assign(mine.identity,{scene:'home',visitOwner:'7330401',owner:'7330401'});
 const x=await open(false);await x.click('故事投稿');x.see('公共场景');assert.ok(!x.find('去盒子书屋'));
 await x.click('交给珊珊');x.type('我的建议',memo);x.type('伙伴意见',others);await x.click('预览本项');
 x.hook((data,b)=>{
  review(data.receipt.id);
  return mine.submit(b);
 });
 await x.click('确认交给珊珊');x.see('核对原单');x.see('已签收');x.nope('等待签收');
 assert.equal(mine.read().version,2);assert.equal(x.messages.length,0);
});
