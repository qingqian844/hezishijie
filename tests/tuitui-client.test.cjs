const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const now=Date.parse('2013-03-27T03:12:00Z');
const empty={badge:'dream',name:'重温旧梦',version:0,earnedAt:null,readAt:null};
const own={account:'7512001',server:20};
const blank={...empty,badge:'face',name:'有头有脸'};
const reply=(card=empty,face=blank)=>({tuitui:{...own,badges:[{...card},{...face}]}});
function book(minigames){
  let valid=true;
  const elements={},calls=[],queue=[];
  class Node{
    constructor(nodeName){
      this.nodeName=nodeName;this.children=[];this.textContent=this.value='';
      this.classList={toggle(){},add(){}};
    }
    append(...kids){for(const child of kids){child.parent=this;this.children.push(child);}}
    replaceChildren(...kids){for(const child of this.children)child.parent=null;this.children=[];this.append(...kids);}
    get isConnected(){return this.root||!!this.parent?.isConnected;}
    after(...kids){this.parent.append(...kids);}
    showModal(){this.open=true;}
    close(){this.open=false;}
    focus(){}
    setAttribute(key,value){this[key]=value;}
    all(){return [this,...this.children.flatMap(n=>n.all())];}
  }
  const html=readFileSync(base+'index.html','utf8');
  for(const [,id] of html.matchAll(/id="([^"]+)"/g))elements[id]=Object.assign(new Node('div'),{root:true});
  const dialog=elements.tuitui;
  const doc={getElementById:id=>elements[id],createElement:tag=>new Node(tag)};
  const adopted=[];
  const win={BoxStrokes:{paper(lines,title){return Object.assign(new Node('canvas'),{lines,title});}},BoxAPI:{adopt:p=>adopted.push(p)},BoxTuituiFace:{
    draw(pixels){return Object.assign(new Node('canvas'),{pixels});},
    editor({page,save,button,cancel}){
      page.append(button('保存头像',()=>save('A'.repeat(14400))),button('取消上传',cancel));
      return ()=>{};
    }
  }};
  vm.runInNewContext(readFileSync(base+'year-voice.js','utf8'),{window:win,document:doc,atob,btoa});
  vm.runInNewContext(readFileSync(base+'autumn-topic.js','utf8'),{window:win,document:doc});
  vm.runInNewContext(readFileSync(base+'family-topic.js','utf8'),{window:win,document:doc});
  vm.runInNewContext(readFileSync(base+'forum-london.js','utf8'),{window:win,document:doc});
  vm.runInNewContext(readFileSync(base+'london-topics.js','utf8'),{window:win,document:doc});
  vm.runInNewContext(readFileSync(base+'sports-topics.js','utf8'),{window:win,document:doc});
  vm.runInNewContext(readFileSync(base+'tuitui.js','utf8'),{window:win,document:doc});
  const app=win.BoxTuitui.book({dialog,minigames,valid:()=>valid,profile:()=>({...own,...(minigames?{scene:'7'}:{})}),nonce:randomUUID,
    request(path,opt){calls.push({path,body:opt?.body});return new Promise((resolve,reject)=>queue.push({resolve,reject}));}});
  const all=()=>elements.ttPage.all();
  const get=s=>all().find(n=>n['aria-label']===s||n.textContent===s);
  const click=s=>{const b=get(s);assert.ok(b?.isConnected&&!b.disabled,s);b.onclick();};
  const fill=s=>{const el=all().find(n=>n.className==='ttDraft');assert.ok(el);el.value=s;el.oninput();};
  const resolve=async r=>{assert.ok(queue.length);queue.shift().resolve(r);await tick();};
  const reject=async e=>{assert.ok(queue.length);queue.shift().reject(e);await tick();};
  const open=async(c=empty)=>{app.open();await resolve(reply(c));};
  const preview=async(text='月亮游进了花园')=>{
    await open();click('重温旧梦');click('打开话题');fill(text);click('发布预览');
  };
  const response=()=>{
    const body=calls.at(-1).body,card={...empty,earnedAt:now,text:body.text,version:1};
    return {...reply(card),receipt:{action:'post',requestId:body.requestId,badge:'dream',awarded:true,server:20,at:now,version:1}};
  };
  return {adopted,app,dialog,e:elements,open,preview,fill,get,click,calls,all,resolve,reject,response,expire:()=>valid=false};
}
test('推推小游戏 · 确认离开前可取消，未发布的梦保留，旧稿和失效跳转不发消息',async()=>{
  const old=book();await old.open();assert.equal(old.get('推推小游戏'),undefined);
  const to=[],g=book(target=>{to.push({...target});return true;});await g.open();
  g.click('重温旧梦');g.click('打开话题');g.fill('自己的草稿');g.e.ttList.onclick();
  g.click('推推小游戏');const stale=g.get('去小游戏风云榜');
  assert.ok(g.all().some(x=>x.textContent.includes('未发布的草稿')));
  g.click('留在推推');stale.onclick();assert.equal(to.length,0);
  g.click('重温旧梦');g.click('打开话题');
  assert.equal(g.all().find(e=>e.className==='ttDraft').value,'自己的草稿');
  g.e.ttList.onclick();g.click('推推小游戏');g.click('去小游戏风云榜');
  assert.deepEqual(to,[{...own,scene:'7'}]);assert.equal(g.calls.length,1);
  g.expire();g.get('去小游戏风云榜').onclick();assert.equal(to.length,1);
});

test('推推册 · 回到话题保留草稿和输入计数，预览不发布，确认双击与断线使用同一张收据',async()=>{
  const g=book();await g.open();
  assert.equal(g.calls[0].path,'/api/tuitui');
  g.e.ttMail.onclick();g.click('去看勋章');
  g.click('重温旧梦');g.click('打开话题');g.fill('梦'.repeat(41));
  assert.ok(g.get('发布预览').disabled);
  g.fill('花'.repeat(40));assert.ok(!g.get('发布预览').disabled);g.click('发布预览');
  assert.equal(g.calls.length,1);g.click('返回修改');g.fill('会发光的蒲公英');
  g.e.ttClose.onclick();await g.open();
  g.click('重温旧梦');g.click('打开话题');
  assert.equal(g.all().find(e=>e.className==='ttDraft').value,'会发光的蒲公英');
  g.click('发布预览');const send=g.get('确认发布');send.onclick();send.onclick();
  assert.equal(g.calls.length,3);const original=g.calls[2];
  assert.equal(original.path,'/api/tuitui/action');assert.equal(original.body.text,'会发光的蒲公英');
  assert.equal(original.body.confirmed,true);assert.equal(original.body.version,0);
  await g.reject(Error('本地回包丢失'));assert.ok(!g.get('查看通知'));
  g.click('重试原操作');assert.equal(g.calls.at(-1).body,original.body);
  await g.resolve({...g.response(),replayed:true});assert.ok(g.get('获得「重温旧梦」'));
  g.click('查看通知');g.click('查看并标为已读');
  const body=g.calls.at(-1).body;assert.equal(body.action,'read');assert.equal(body.version,1);
  assert.ok(!('text' in body));
  await g.resolve({...reply({...empty,earnedAt:now,readAt:now+1,text:original.body.text,version:2}),
    receipt:{...body,version:2,awarded:false,at:now+1}});
  assert.equal(g.e.ttMail.textContent,'通知');g.click('打开话题');
  g.click('清除这段梦');g.click('取消清除');assert.equal(g.calls.length,5);
  g.click('清除这段梦');g.click('确认清除');
  const last=g.calls.at(-1).body;assert.equal(last.action,'forget');
  assert.equal(last.version,2);assert.ok(!('text' in last));
  await g.resolve({...reply({...empty,earnedAt:now,readAt:now+1,version:3}),
    receipt:{...last,version:3,awarded:false,at:now+2}});
  assert.match(g.e.ttNotice.textContent,/已清除/);g.click('打开话题');
  assert.equal(g.all().find(e=>e.className==='ttDraft').value,'');
});

test('推推册 · 账号、站台、勋章、原文、操作、版本或时间有出入都不显示成功',async()=>{
  for(const alter of [
    r=>r.tuitui.account='123',r=>r.tuitui.server=1,r=>r.tuitui.badges[0].badge='public',
    r=>r.tuitui.badges[0].text='别人的梦',r=>r.tuitui.badges[0].earnedAt--,
    r=>r.receipt.requestId='x',r=>r.receipt.action='read',r=>r.receipt.badge='item',
    r=>r.receipt.awarded=false,r=>r.receipt.version++,r=>r.receipt.server=3,
    r=>delete r.tuitui,r=>delete r.receipt
  ]){
    const g=book();await g.preview();g.click('确认发布');
    const bad=g.response();alter(bad);await g.resolve(bad);
    assert.ok(!g.get('查看通知'));assert.ok(g.get('重试原操作'));
    g.click('重新查看');assert.equal(g.calls.at(-1).path,'/api/tuitui');
    await g.resolve(reply());assert.ok(g.get('重温旧梦'));
  }
});

test('推推册 · 关闭、重开或更换账号后不接受迟到回包，校验失败不自动重发',async()=>{
  const g=book();g.app.open();g.e.ttClose.onclick();g.app.open();
  await g.resolve(reply({...empty,version:1,earnedAt:now,text:'先前记录'}));
  assert.ok(!g.get('重温旧梦'));await g.resolve(reply());
  g.click('重温旧梦');g.click('打开话题');g.fill('一朵花');g.click('发布预览');g.click('确认发布');
  await g.reject(Object.assign(Error('修改这段文字'),{status:400,code:'TUITUI_TEXT'}));
  assert.ok(!g.get('重试原操作'));g.click('继续修改');g.fill('两朵花');g.click('发布预览');g.click('确认发布');
  const result=g.response();g.expire();g.app.destroy();await g.resolve(result);
  assert.equal(g.all().length,1);assert.ok(!g.dialog.open);assert.equal(g.e.ttNotice.textContent,'');
  g.app.open();assert.equal(g.calls.length,4);
});

test('勋章册 · 头像、旧梦与两条通知分开，重试仍核对头像像素，保留未发布梦境',async()=>{
  const g=book();
  await g.preview('花朵追上了云层');g.e.ttList.onclick();
  g.click('有头有脸');g.click('上传头像');g.click('取消上传');assert.equal(g.calls.length,1);
  g.click('上传头像');g.click('保存头像');
  const last=g.calls.at(-1).body;
  assert.equal(last.badge,'face');assert.equal(last.action,'photo');assert.ok(!('text' in last));
  const face={...blank,version:1,earnedAt:now,pixels:last.pixels};
  const success={...reply(empty,face),receipt:{...last,version:1,awarded:true,at:now}};
  const altered=structuredClone(success);altered.tuitui.badges[1].pixels='B'.repeat(14400);
  await g.resolve(altered);assert.ok(!g.get('查看通知'));g.click('重试原操作');
  assert.equal(g.calls.at(-1).body,last);await g.resolve(success);
  assert.ok(g.get('获得「有头有脸」'));g.click('返回勋章册');g.click('重温旧梦');g.click('打开话题');
  assert.equal(g.all().find(el=>el.className==='ttDraft').value,'花朵追上了云层');
  g.click('发布预览');g.click('确认发布');const data=g.response();data.tuitui.badges[1]=face;
  await g.resolve(data);assert.equal(g.e.ttMail.textContent,'通知 · 2');
  g.click('查看通知');g.click('查看并标为已读，有头有脸');
  const read=g.calls.at(-1).body;assert.equal(read.action,'read');assert.equal(read.badge,'face');
  assert.equal(read.version,1);assert.ok(!('pixels' in read));
  await g.resolve({...reply(data.tuitui.badges[0],{...face,version:2,readAt:now+1}),
    receipt:{...read,awarded:false,at:now+1,version:2}});
  assert.equal(g.e.ttMail.textContent,'通知 · 1');
  g.e.ttMail.onclick();g.click('查看勋章，有头有脸');g.click('清除头像');g.click('先留着');
  assert.equal(g.calls.at(-1).body,read);
  g.click('清除头像');g.click('确认清除头像');
  const clear=g.calls.at(-1).body;
  assert.equal(clear.badge,'face');assert.equal(clear.action,'forget');assert.equal(clear.version,2);
});

test('推推头像 · 只按固定方格逐像素绘制，不加载保存值为图像地址',()=>{
  const win={},stamp={};
  const cell={setAttribute(){},getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:d=>{stamp.data=d.data;}
  })};
  vm.runInNewContext(readFileSync(base+'portrait.js','utf8'),{window:win,atob,document:{
    createElement:type=>{assert.equal(type,'canvas');return cell;}
  }});
  const {draw}=win.BoxTuituiFace;
  for(const pixels of [null,'http://invalid','data:image/gif','='.repeat(14400),'A'.repeat(14401)])
    assert.throws(()=>draw(pixels),/头像记录/);
  assert.equal(draw('AQID'.repeat(3600)),cell);assert.equal(cell.width,60);assert.equal(cell.height,60);
  assert.deepEqual(Array.from(stamp.data.slice(0,4)),[1,2,3,255]);
  assert.deepEqual(Array.from(stamp.data.slice(-4)),[1,2,3,255]);
});

function matches(){
 const week=Date.parse('2026-12-10T00:00:00+08:00'),team='10249';
 const slots=[41452,41454,41446,41904,41906];
 const pages=[...slots,...slots].map((topic,i)=>({topic,week:week-(i>=5?604800000:0),
  version:0,draft:null,card:null,quote:null,others:[]}));
 pages[0].draft={team,marks:[16,0,0,1,0,0,3,0,0]};pages[0].quote='a'.repeat(32);
 pages[0].others.push({team:'10247',marks:[13,0,0,2,0,0,0,0,0]});
 return {scoreTopics:{...own,week,team,pages}};
}

test('推推话题 · 单独确认、断线核单、撤回与原有私人草稿互不干扰',async()=>{
 const g=book();await g.preview('小船装满南瓜');g.e.ttScores.onclick();
 assert.equal(g.calls.at(-1).path,'/api/tuitui/sports');
 const data=matches(),p=data.scoreTopics.pages[0];
 await g.resolve(data);
 assert.ok(g.get('活力丝带 × 16'));assert.equal(g.e.ttTitle.textContent,'推推话题');
 g.click('大家的成绩');assert.ok(g.get('菠菜队'));assert.ok(g.get('活力丝带 × 13'));
 g.click('看我的');g.click('上周');assert.ok(!g.get('晒成绩'));
 g.click('本周');g.click('晒成绩');g.click('再想想');assert.equal(g.calls.length,2);
 g.click('晒成绩');const yes=g.get('确认分享');yes.onclick();yes.onclick();
 const request=g.calls.at(-1),b=request.body;
 assert.equal(g.calls.length,3);assert.equal(request.path,'/api/tuitui/sports/action');
 assert.equal(b.quote,p.quote);assert.equal(b.action,'share');assert.equal(b.topic,41452);
 assert.ok(!('text' in b||'team' in b||'marks' in b));
 await g.reject(Error('断线'));g.click('核对收据');assert.strictEqual(g.calls.at(-1).body,b);
 const paid=structuredClone(data);
 const saved=paid.scoreTopics.pages[0];saved.card=structuredClone(saved.draft);saved.version=1;
 paid.receipt={...b,version:1,at:now};paid.replayed=true;
 const wrong=structuredClone(paid);wrong.scoreTopics.pages[0].card.marks[0]=22;
 await g.resolve(wrong);assert.ok(!g.get('我的分享'));g.click('核对收据');
 await g.resolve(paid);assert.ok(!g.get('晒成绩'));g.click('我的分享');g.click('撤回成绩卡');
 g.click('确认撤回');const remove=g.calls.at(-1).body;assert.equal(remove.action,'remove');assert.equal(remove.version,1);
 data.scoreTopics.pages[0].version=2;
 await g.resolve({...data,receipt:{...remove,version:2,at:now},replayed:false});
 assert.ok(g.get('晒成绩'));g.e.ttList.onclick();
 assert.equal(g.e.ttScope.textContent,'本机话题 · 仅自己可见');
 g.click('重温旧梦');g.click('打开话题');
 assert.equal(g.all().find(n=>n.className==='ttDraft').value,'小船装满南瓜');
});

test('话题响应拒绝其他账号、错周、越界和额外公开字段，迟到的回包不覆盖通知页',async()=>{
 for(const corrupt of [v=>v.server++,v=>v.account='777',v=>v.team='10247',v=>v.pages.pop(),
   v=>v.pages[8].week++,v=>v.pages[3].topic=41446,v=>v.pages[0].draft.marks.pop(),
   v=>v.pages[0].others[0].account='771',v=>v.pages[0].others[0].marks[6]=4,v=>v.pages[0].others[0].team='other']){
   const g=book();await g.open();g.e.ttScores.onclick();const data=matches();
   corrupt(data.scoreTopics);await g.resolve(data);
   assert.ok(g.get('重读话题'));assert.ok(!g.get('大家的成绩'));
 }
 const g=book();await g.open();g.e.ttScores.onclick();g.e.ttMail.onclick();
 await g.resolve(matches());assert.ok(g.get('去看勋章'));assert.ok(!g.get('晒成绩'));
 g.e.ttScores.onclick();g.e.ttClose.onclick();await g.resolve(matches());assert.ok(!g.dialog.open&&!g.get('晒成绩'));
});

// A public family discussion has no access to the private badge draft.
const topicStart=Date.parse('2016-05-31T00:00:00+08:00'),week=7*86400000;
function family(){
  return {...own,period:topicStart,current:topicStart,annual:true,now:topicStart+60000,
    end:topicStart+week,open:true,eligible:true,blocked:false,entries:[],winners:[],feed:[],
    dates:[{period:topicStart}],number:null,pages:1,page:1,finished:null,result:null};
}
const textPair={tactic:'等大家心情平静下来',reason:'可以听清对方的话'};

test('六一话题 · 草稿预览和退回修改都不上传，断线按原收据核对，公开墙不读私人梦境',async()=>{
  const g=book();await g.preview('小鸟躲在树上');g.e.ttFamily.onclick();
  assert.equal(g.calls.at(-1).path,'/api/tuitui/family');
  const v=family();await g.resolve({family:v});
  g.click('预览投稿');assert.match(g.e.ttNotice.textContent,/办法和理由/);
  for(const [key,s] of [['我的办法',textPair.tactic],['我的理由',textPair.reason]]){
    const field=g.all().find(n=>n['aria-label']===key);field.value=s;field.oninput();
  }
  assert.equal(g.e.ttNotice.textContent,'');g.click('预览投稿');g.click('继续修改');
  assert.equal(g.all().find(n=>n['aria-label']==='我的理由').value,textPair.reason);
  g.click('预览投稿');assert.equal(g.calls.length,2);
  const yes=g.get('同意展示并投稿');yes.onclick();yes.onclick();assert.equal(g.calls.length,3);
  const b=g.calls.at(-1).body;
  assert.ok(b.confirmed&&b.publish);assert.equal(b.action,'post');assert.equal(b.tactic,textPair.tactic);
  assert.ok(!JSON.stringify(b).includes('小鸟'));
  await g.reject(Error('断线'));g.click('核对原收据');assert.strictEqual(b,g.calls.at(-1).body);
  const id=randomUUID(),r={requestId:b.requestId,action:'post',id,at:v.now,changed:false,period:v.period,server:v.server};
  v.entries=[{...textPair,id,state:'pending',submitted:v.now}];v.number=8;
  await g.resolve({receipt:r,family:v,replayed:true});assert.ok(g.get('撤回'));
  g.click('话题墙');assert.ok(!g.get(b.tactic));g.click('我的投稿');g.click('撤回');g.click('保留投稿');
  assert.ok(g.get(b.tactic));g.e.ttList.onclick();g.click('重温旧梦');g.click('打开话题');
  assert.equal(g.all().find(n=>n.className==='ttDraft').value,'小鸟躲在树上');
});

test('六一话题 · 拒绝额外公开字段、跨期串稿和迟到的响应，切页与关窗均清空未发送文字',async()=>{
  for(const bad of [v=>v.server++,v=>v.current-=week,v=>v.period++,v=>v.feed[0].account=own.account,
    v=>v.feed[0].submitted=v.end,v=>v.feed[0].number=0,v=>v.winners=[{number:1,total:1,rank:1}],
    v=>v.dates.push({...v.dates[0]}),v=>v.blocked=true]){
    const g=book();await g.open();g.e.ttFamily.onclick();const v=family();
    v.feed=[{number:5,...textPair,submitted:v.now}];bad(v);await g.resolve({family:v});
    assert.ok(g.get('重读本期'));assert.ok(!g.get('预览投稿'));
  }
  const g=book();await g.open();g.e.ttFamily.onclick();g.e.ttMail.onclick();
  await g.resolve({family:family()});assert.ok(g.get('去看勋章'));assert.ok(!g.get('预览投稿'));
  g.e.ttFamily.onclick();await g.resolve({family:family()});
  const field=g.all().find(n=>n['aria-label']==='我的办法');
  field.value=textPair.tactic;field.oninput();g.e.ttScores.onclick();await g.resolve(matches());
  g.e.ttFamily.onclick();await g.resolve({family:family()});
  assert.equal(g.all().find(n=>n['aria-label']==='我的办法').value,'');
  g.click('刷新本期');g.e.ttClose.onclick();
  await g.resolve({family:family()});assert.ok(!g.dialog.open&&!g.get('预览投稿'));
});

test('六一话题 · 公布后明示确认才领奖，金额、盒帽、作者、站台或排名与回执不符均不更新角色',async()=>{
  const g=book();await g.open();g.e.ttFamily.onclick();
  const v=family();v.current+=week;v.now+=week;v.finished=v.now-10;v.open=false;
  v.number=6;v.dates=[{period:v.current},{period:v.period,finished:true,unclaimed:true}];
  v.winners=[{number:6,rank:3,total:2}];
  v.result={...v.winners[0],period:v.period,excellent:true,winner:true,eligible:true,disqualified:false};
  const active={...family(),period:v.current,current:v.current,end:v.current+week,annual:false,now:v.now,dates:v.dates};
  await g.resolve({family:active});const select=g.get('选择话题日期');
  select.value=String(v.period);select.onchange();assert.equal(g.calls.at(-1).body.action,'read');
  await g.resolve({family:v});g.click('领取本轮奖励');g.click('返回结果');assert.equal(g.calls.length,3);
  g.click('领取本轮奖励');g.click('确认领取');const b=g.calls.at(-1).body;
  const r={period:v.period,action:'claim',at:v.now,server:v.server,requestId:b.requestId,
    before:3000,after:3520,base:520,hat:'10083',bonus:0,changed:true};
  const profile={...own,revision:5,coins:3520,inventory:{caps:[['10083','响铛铛',0,'Infinity']]}};
  v.result.claim={...r};delete v.dates[1].unclaimed;
  const data={family:v,profile,receipt:r,replayed:false};
  for(const bad of [x=>x.profile.inventory.caps=[],x=>x.profile.account='8000012',x=>x.profile.server--,
    x=>x.profile.coins++,x=>x.receipt.requestId=randomUUID(),x=>x.family.result.claim.base=0,
    x=>x.family.winners[0].rank=1,x=>x.family.result.rank=4,x=>x.receipt.bonus=5000]){
    const y=structuredClone(data);bad(y);await g.resolve(y);assert.equal(g.adopted.length,0);
    g.click('核对原收据');assert.strictEqual(g.calls.at(-1).body,b);
  }
  await g.resolve({...data,replayed:true});assert.deepEqual(g.adopted,[profile]);
  assert.ok(g.get('已领取　响铛铛 × 1　盒币 3000 → 3520'));assert.ok(!g.get('领取本轮奖励'));
});

const autumnStart=Date.parse('2012-10-18T00:00:00+08:00'),autumnDay=86400000;
const happy=(extra={})=>({...own,topic:'happy',now:autumnStart+530,period:autumnStart,current:autumnStart,end:autumnStart+7*autumnDay,
  annual:true,open:true,number:null,entries:[],rejected:0,winners:[],result:null,finished:null,page:1,pages:1,
  dates:[{period:autumnStart}],feed:[],...extra});
test('十月推推 · 草稿不串入另一话题，展示前手动确认，断线后复查同一投稿',async()=>{
  const g=book();await g.preview('别把这场梦带进话题墙');g.e.ttAutumn.onclick();
  assert.equal(g.calls.at(-1).path,'/api/tuitui/autumn');await g.resolve({autumn:happy()});
  const essay=g.all().find(n=>n.nodeName==='textarea');
  assert.equal(essay.value,'');essay.value='和朋友把第一盆草莓种熟';essay.oninput();
  g.click('预览投稿');g.click('继续修改');assert.equal(g.all().find(n=>n.nodeName==='textarea').value,essay.value);
  g.click('预览投稿');g.click('同意展示并投稿');const b=g.calls.at(-1).body;
  assert.equal(b.text,essay.value);assert.ok(b.publish&&b.confirmed);assert.equal(b.action,'post');
  await g.reject(Error('断线'));g.click('核对原收据');assert.deepEqual(g.calls.at(-1).body,b);
  const id=randomUUID(),at=autumnStart+253;
  const mine=happy({number:1,entries:[{id,submitted:at,text:b.text,state:'pending'}]});
  await g.resolve({autumn:mine,receipt:{action:'post',topic:'happy',requestId:b.requestId,server:20,period:b.period,at,id,changed:false},replayed:true});
  assert.equal(g.e.ttNotice.textContent,'已核对原收据');assert.ok(g.get('撤回投稿'));
  g.click('话题墙');assert.ok(!g.get(b.text));g.click('我的投稿');g.click('撤回投稿');g.click('保留投稿');
  g.e.ttFamily.onclick();await g.resolve({family:family()});
  assert.ok(!g.get(b.text));assert.equal(g.adopted.length,0);
});

test('十月推推 · 奖品、金额、投稿编号与回信不符时不接受，换页不采用迟到数据',async()=>{
  for(const damage of [v=>v.period++,v=>v.topic='family',v=>v.winners.push(4),v=>v.feed.push({number:1,text:'已过审',submitted:autumnStart,account:own.account})]){
    const g=book();await g.open();g.e.ttAutumn.onclick();const v=happy();damage(v);
    await g.resolve({autumn:v});assert.ok(!g.get('写下幸福'));assert.ok(g.get('重读本期'));
  }
  const g=book();await g.open();g.e.ttAutumn.onclick();g.e.ttMail.onclick();await g.resolve({autumn:happy()});
  assert.ok(!g.get('写下幸福'));g.e.ttAutumn.onclick();await g.resolve({autumn:happy()});
  const now=autumnStart+7*autumnDay,prize={kind:'prop',id:'16040',quantity:30};
  const v=happy({finished:now,current:now,now:now+5,winners:[2],number:1,open:false,
    dates:[{period:now},{period:autumnStart,finished:true}],result:{total:1,prize,claim:null}});
  g.click('结果和领奖');g.click('刷新本期');await g.resolve({autumn:v});
  g.click('领取本期奖励');g.click('返回结果');g.click('领取本期奖励');g.click('确认领取');
  const b=g.calls.at(-1).body,r={topic:'happy',action:'claim',period:b.period,at:now+1,server:20,requestId:b.requestId,changed:true,prize,before:5,after:35};
  const profile={...own,revision:6,inventory:{caps:[],items:[['灵音绕','16040',3,35]]}};
  v.result.claim=r;
  const ok={autumn:v,receipt:r,profile,replayed:false};
  for(const bad of [s=>s.receipt.prize.quantity--,s=>s.receipt.prize.id='10034',s=>s.profile.inventory.items[0][3]--,s=>s.receipt.after++,s=>s.autumn.winners=[1]]){
    const x=structuredClone(ok);bad(x);await g.resolve(x);assert.equal(g.adopted.length,0);g.click('核对原收据');
  }
  await g.resolve(ok);assert.deepEqual(g.adopted,[profile]);
});

const inventionStart=Date.parse('2012-09-27T00:00:00+08:00');
const inventorView=(extra={})=>happy({topic:'inventor',now:inventionStart+500,current:inventionStart,period:inventionStart,
  end:inventionStart+14*autumnDay,dates:[{period:inventionStart}],draws:[],...extra});
test('发明家 · 独立入口，一人多篇可逐条撤回，切换话题不带草稿或接收上次回复',async()=>{
  const g=book();await g.open();g.e.ttInventor.onclick();const body=g.calls.at(-1).body;
  assert.equal(body.topic,'inventor');assert.equal(body.action,'current');
  assert.equal(g.calls.at(-1).path,'/api/tuitui/autumn/action');
  const entries=['云朵花盆','会唱歌的笔'].map((text,i)=>({id:randomUUID(),submitted:inventionStart+100-i,text,state:'approved'}));
  const feed=entries.map(({submitted,text})=>({text,submitted,number:1}));
  const v=inventorView({number:1,entries,feed});
  await g.resolve({autumn:v});const input=g.all().find(n=>n.nodeName==='textarea'&&n['aria-label']==='我的发明');
  input.value='我想发明会说话的云朵';input.oninput();
  g.click('话题墙');assert.ok(g.get(entries[0].text));assert.ok(g.get(entries[1].text));
  g.click('我的投稿');g.click('下一个点子');assert.ok(g.get(entries[1].text));assert.ok(!g.get(entries[0].text));
  g.click('撤回投稿');g.click('保留投稿');g.click('上一个点子');g.click('撤回投稿');g.click('确定撤回');
  const req=g.calls.at(-1).body;assert.equal(req.id,entries[0].id);assert.equal(req.action,'withdraw');
  g.e.ttAutumn.onclick();await g.resolve({autumn:v});await g.resolve({autumn:happy()});
  assert.ok(g.get('我的幸福'));assert.equal(g.all().find(n=>n.nodeName==='textarea').value,'');assert.ok(!g.get('我的发明'));
  g.e.ttInventor.onclick();await g.resolve({autumn:happy()});
  assert.ok(g.get('重读本期'));assert.ok(!g.get('我的幸福'));
});

test('发明家 · 名单限制一人一次，点子、金额、收据与入账相符后才显示可试戴',async()=>{
  const g=book();await g.open();g.e.ttInventor.onclick();await g.resolve({autumn:inventorView()});
  const now=inventionStart+14*autumnDay,prize={kind:'invention',id:'10109',coins:10000,day:1};
  const v=inventorView({finished:now,now:now+5,current:now,winners:[1],draws:[{number:1,day:1},{number:2,day:2}],
    number:1,open:false,dates:[{period:now},{period:inventionStart,finished:true}],result:{prize,claim:null,total:2}});
  g.click('结果和领奖');g.click('刷新本期');await g.resolve({autumn:v});
  g.click('抽奖日历');assert.ok(g.get('空缺'));assert.ok(g.get('1 号'));g.click('返回结果');
  g.click('领取本期奖励');g.click('返回结果');assert.equal(g.adopted.length,0);
  g.click('领取本期奖励');g.click('确认领取');
  const b=g.calls.at(-1).body,r={topic:'inventor',action:'claim',period:v.period,requestId:b.requestId,server:20,
    at:now+1,prize,changed:true,kept:false,before:3000,after:13000};
  v.result.claim=r;
  const profile={...own,revision:8,coins:13000,inventory:{caps:[['10109','西瓜帽',0,'Infinity']],items:[]}};
  const reply={autumn:v,receipt:r,profile,replayed:false};
  for(const bad of [t=>t.autumn.draws[0].day=2,t=>t.autumn.draws.reverse(),t=>t.autumn.draws[1].number=1,
     t=>t.autumn.draws[0].account='abc',t=>t.autumn.draws[1].day=15,t=>t.autumn.winners=[2],
     t=>t.receipt.prize.coins++,t=>t.receipt.prize.id='10034',t=>t.receipt.after++,t=>t.profile.coins++,
     t=>t.profile.inventory.caps=[],t=>t.autumn.result.total=43]){
    const copy=structuredClone(reply);bad(copy);await g.resolve(copy);
    assert.equal(g.adopted.length,0);g.click('核对原收据');
  }
  await g.resolve(reply);assert.deepEqual(g.adopted,[profile]);
  assert.ok(g.get('已领取。盒币 3000 → 13000。'));
});

const yearStart=Date.parse('2012-12-13T00:00:00+08:00');
const yearView=(extra={})=>happy({topic:'year',now:yearStart+90,current:yearStart,period:yearStart,
  end:yearStart+7*autumnDay,dates:[{period:yearStart}],...extra});

test('我的2012 · 独立话题，核对七日日期、回忆预览、跨话题回复和投稿收据',async()=>{
  const g=book();await g.open();g.e.ttYear.onclick();
  assert.equal(g.calls.at(-1).body.topic,'year');assert.equal(g.calls.at(-1).body.action,'current');
  assert.equal(g.e.ttYear['aria-pressed'],'true');assert.equal(g.e.ttTitle.textContent,'我的2012');
  await g.resolve({autumn:yearView()});
  const input=g.all().find(n=>n.nodeName==='textarea'&&n['aria-label']==='我的2012');
  const text='我在农场放飞了第一只小蝴蝶';input.value=text;input.oninput();
  g.click('预览投稿');g.click('继续修改');
  assert.equal(g.all().find(n=>n.nodeName==='textarea').value,text);
  g.click('预览投稿');g.click('同意展示并投稿');
  const cmd=g.calls.at(-1).body;
  assert.equal(cmd.topic,'year');assert.equal(cmd.publish,true);assert.equal(cmd.text,text);
  await g.reject(Error('未等到收据'));g.click('核对原收据');
  assert.deepEqual(g.calls.at(-1).body,cmd);
  const id=randomUUID(),submitted=yearStart+1,receipt={requestId:cmd.requestId,at:submitted,id,changed:false,
    topic:'year',period:yearStart,action:'post',server:20};
  await g.resolve({autumn:yearView({number:1,entries:[{id,submitted,text,state:'pending'}]}),receipt,replayed:true});
  assert.ok(g.get(text));assert.ok(g.get('撤回投稿'));assert.equal(g.e.ttNotice.textContent,'已核对原收据');
  g.click('刷新本期');g.e.ttInventor.onclick();
  await g.resolve({autumn:yearView()});await g.resolve({autumn:inventorView()});
  assert.ok(!g.get('写下回忆'));assert.equal(g.all().find(n=>n.nodeName==='textarea').value,'');
  g.e.ttYear.onclick();await g.resolve({autumn:happy()});assert.ok(g.get('重读本期'));
  g.click('重读本期');await g.resolve({autumn:yearView({annual:false})});assert.ok(g.get('重读本期'));
  g.click('重读本期');await g.resolve({autumn:yearView({end:yearStart+6*autumnDay})});assert.ok(g.get('重读本期'));
});

test('我的2012 · 名单和奖项对应，核对参与奖与入选照相机，不接收错误数量或账目',async()=>{
  for(const selected of [false,true]){
    const g=book();await g.open();g.e.ttYear.onclick();await g.resolve({autumn:yearView()});
    const end=yearStart+7*autumnDay,prize={kind:'year',id:selected?'16010':null,coins:2012,quantity:selected?30:0};
    const v=yearView({finished:end,now:end+5,current:end,winners:[1,2,3,4,5,6,7,8,9,10],
      number:selected?1:11,open:false,dates:[{period:end},{period:yearStart,finished:true}],result:{prize,claim:null,total:1}});
    g.click('结果和领奖');g.click('刷新本期');await g.resolve({autumn:v});
    assert.ok(g.get(selected?'1 号 · 我':'1 号'));assert.ok(g.get('10 号'));
    g.click('领取本期奖励');g.click('返回结果');assert.equal(g.adopted.length,0);
    g.click('领取本期奖励');g.click('确认领取');
    const b=g.calls.at(-1).body,r={topic:'year',action:'claim',period:v.period,requestId:b.requestId,server:20,
      at:end+1,prize,changed:true,before:3000,after:5012,cameras:2,camerasAfter:2+prize.quantity};
    v.result.claim=r;
    const profile={...own,revision:9,coins:5012,inventory:{caps:[],items:[['照相机','16010',3,2+prize.quantity]]}};
    const reply={autumn:v,receipt:r,profile,replayed:false};
    for(const bad of [t=>t.autumn.winners=[],t=>t.autumn.winners.push(12),t=>t.autumn.winners[1]=1,t=>t.autumn.winners[0]=11,
        t=>t.receipt.prize.coins++,t=>t.receipt.prize.id='16040',t=>t.receipt.prize.quantity++,t=>t.receipt.prize.hat='10034',
        t=>t.receipt.before++,t=>t.profile.coins--,t=>t.receipt.camerasAfter++,t=>t.profile.inventory.items[0][3]++,
        t=>t.profile.inventory.items[0][2]=2,t=>t.profile.inventory.items[0][3]=null,t=>t.autumn.result.total=2,
        t=>{t.replayed=true;t.autumn.result.claim={...r,cameras:0,camerasAfter:prize.quantity};}]){
      const copy=structuredClone(reply);bad(copy);await g.resolve(copy);
      assert.equal(g.adopted.length,0);g.click('核对原收据');
    }
    await g.resolve(reply);assert.deepEqual(g.adopted,[profile]);
    assert.ok(g.get('已领取　盒币 3000 → 5012'+(selected?'　照相机 2 → 32':'')));
  }
});

const painted=(id=randomUUID())=>({id,lines:[['#1a6f97',4,0,0,719,539],['#ea8941',10,250,250]]});
async function artBook(){
  const g=book();await g.open();g.e.ttYear.onclick();await g.resolve({autumn:yearView()});return g;
}
test('我的2012 · 预览涂鸦不公开或清除文字草稿，确认只报作品编号，丢回信复查同一张稿',async()=>{
  const g=await artBook(),a=painted(),b=painted();
  const draft=()=>g.all().find(n=>n.nodeName==='textarea'&&n['aria-label']==='我的2012');
  const input=draft();input.value='先写好一句话';input.oninput();
  g.click('用涂鸦投稿');assert.equal(g.calls.at(-1).path,'/api/mood-bread/drawings');
  await g.resolve({account:own.account,drawings:[]});assert.ok(g.get('还没有能选的涂鸦'));
  g.click('返回文字稿');assert.equal(draft().value,'先写好一句话');
  g.click('用涂鸦投稿');await g.resolve({account:own.account,drawings:[a,b]});
  g.click('下一幅');g.click('上一幅');g.click('下一幅');g.click('预览这幅画');g.click('重新选画');
  assert.ok(g.get('选一幅自己的画 · 第 2 / 2 幅'));assert.ok(!g.calls.some(e=>e.body?.action==='post'));
  g.click('预览这幅画');g.click('同意展示并投稿');
  const cmd=g.calls.at(-1).body;
  assert.equal(cmd.drawingId,b.id);assert.equal(cmd.publish,true);assert.equal(cmd.confirmed,true);
  assert.ok(!('text'in cmd||'drawing'in cmd||'lines'in cmd));
  await g.reject(Error('没有收到回复'));g.click('核对原收据');assert.deepEqual(g.calls.at(-1).body,cmd);
  const id=randomUUID(),submitted=yearStart+5;
  const row={id,submitted,text:'',state:'pending',drawing:b.lines,drawingId:b.id};
  const receipt={id,at:submitted,requestId:cmd.requestId,topic:'year',period:yearStart,server:20,action:'post',changed:false};
  await g.resolve({autumn:yearView({number:1,entries:[row]}),receipt,replayed:true});
  assert.equal(g.e.ttNotice.textContent,'已核对原收据');assert.ok(g.get('撤回投稿'));
  g.click('撤回投稿');assert.ok(g.get('撤回这幅投稿？'));g.click('保留投稿');
  g.click('去话题墙');g.click('刷新本期');
  const feed=[{number:1,submitted,text:'',drawing:b.lines}];
  await g.resolve({autumn:yearView({number:1,entries:[{...row,state:'approved'}],feed})});
  g.click('查看 1 号的涂鸦');assert.ok(g.get('我的2012 · 涂鸦投稿'));
  g.click('返回话题墙');assert.ok(g.get('查看 1 号的涂鸦'));
  g.click('我的投稿');g.click('撤回投稿');g.click('确定撤回');
  assert.equal(g.calls.at(-1).body.id,id);
});

test('我的2012 · 原画状态与作者、话题、笔迹、公开字段或回执不相符时不展示画稿',async()=>{
  const g=await artBook(),x=painted();
  for(const payload of [
    {account:'7512002',drawings:[x]},{account:own.account,drawings:[x,x]},
    {account:own.account,drawings:[{...x,lines:[['#101010',1,720,0]]}]},
    {account:own.account,drawings:[{...x,lines:[['#ffffff',2,1,1]]}]},
    {account:own.account,drawings:[{...x,lines:[['#111111',37,1,1]]}]},
    {account:own.account,drawings:[{...x,lines:[['red',5,4,3]]}]},
    {account:own.account,drawings:[{...x,lines:[['#111111',4,...Array(12002).fill(1)]]}]}
  ]){
    g.click('用涂鸦投稿');await g.resolve(payload);
    assert.ok(!g.get('预览这幅画'));g.click('返回文字稿');
  }
  g.click('用涂鸦投稿');await g.resolve({account:own.account,drawings:[x]});
  g.click('预览这幅画');g.click('同意展示并投稿');
  const cmd=g.calls.at(-1).body,id=randomUUID(),submitted=yearStart+1;
  const entry={id,drawing:x.lines,drawingId:randomUUID(),text:'',submitted,state:'pending'};
  const receipt={id,at:submitted,requestId:cmd.requestId,topic:'year',period:yearStart,server:20,action:'post',changed:false};
  await g.resolve({autumn:yearView({number:1,entries:[entry]}),receipt,replayed:false});
  assert.ok(g.get('核对原收据'));assert.ok(!g.get('撤回投稿'));
  for(const field of [{drawingId:x.id},{author:own.account},{text:'夹带文字'},{drawing:[['#ffffff',2,0,3]]}]){
    g.click('重读本期');
    await g.resolve({autumn:yearView({feed:[{number:1,submitted,text:'',drawing:x.lines,...field}]})});
    assert.ok(g.get('重读本期'));assert.ok(!g.get('话题墙'));
  }
  g.click('重读本期');await g.resolve({autumn:yearView()});
  g.click('用涂鸦投稿');g.e.ttInventor.onclick();
  await g.resolve({account:own.account,drawings:[x]});await g.resolve({autumn:inventorView()});
  assert.ok(!g.get('预览这幅画'));assert.ok(g.get('写下发明'));
});
const voiceNote=()=>({id:randomUUID(),samples:24000,sent:yearStart+12});
async function messageBook(ownVoice,more={}){
  const g=book();await g.open();g.e.ttYear.onclick();await g.resolve({autumn:yearView({ownVoice,...more})});return g;
}
test('我的2012 · 原语音和转发分开确认，必须输入完整话题，转发重试不带原音或文字草稿',async()=>{
  const voice=voiceNote(),g=await messageBook(voice);
  const text=g.all().find(el=>el.nodeName==='textarea');
  text.value='另一篇草稿';text.oninput();g.click('我的语音');g.click('转发语音');
  const field=()=>g.all().find(n=>n.nodeName==='input'&&n['aria-label']==='转发话题');
  const tag=field();
  tag.value='我的2012';g.click('预览转发');
  assert.match(g.e.ttNotice.textContent,/完整输入/);
  const before=g.calls.length;
  tag.value='#我的2012#';g.click('预览转发');g.click('取消转发');g.click('返回文字稿');
  assert.equal(g.all().find(el=>el.nodeName==='textarea').value,'另一篇草稿');
  g.click('我的语音');g.click('转发语音');field().value='#我的2012#';g.click('预览转发');
  assert.equal(g.calls.length,before);g.click('同意公开并转发');
  const cmd=g.calls.at(-1).body;
  assert.equal(cmd.voiceId,voice.id);assert.equal(cmd.tag,'#我的2012#');
  assert.ok(cmd.publish&&cmd.confirmed&&!('clip'in cmd||'text'in cmd||'drawingId'in cmd));
  await g.reject(Error('回复丢失'));g.click('核对原收据');assert.deepEqual(g.calls.at(-1).body,cmd);
  const id=randomUUID(),at=yearStart+37;
  const entry={id,submitted:at,state:'pending',voiceId:voice.id,voiceSamples:voice.samples,text:''};
  const receipt={id,at,server:20,topic:'year',period:yearStart,changed:false,action:'post',requestId:cmd.requestId};
  await g.resolve({receipt,replayed:true,autumn:yearView({number:1,ownVoice:voice,entries:[entry]})});
  assert.ok(g.get('撤回转发'));
  g.click('撤回转发');g.click('保留转发');g.click('我的语音');g.click('移除原语音');
  g.click('保留语音');g.click('移除原语音');g.click('确定移除');
  const req=g.calls.at(-1);assert.equal(req.path,'/api/tuitui/voice/action');
  assert.equal(req.body.id,voice.id);assert.equal(req.body.action,'voiceRemove');
  await g.resolve({autumn:yearView({number:1,ownVoice:null}),receipt:{...receipt,id:voice.id,
    action:'voiceRemove',requestId:req.body.requestId},replayed:false});
  assert.ok(g.get('发语音'));assert.equal(g.e.ttNotice.textContent,'已移除原语音');
});
test('我的2012 · 不展示错误时长、错配原帖、混合图文或带私人信息的公开语音',async()=>{
  const voice=voiceNote(),submitted=yearStart+18,ownVoice=voice;
  const entry={id:randomUUID(),submitted,state:'approved',voiceId:voice.id,voiceSamples:voice.samples,text:''};
  const item={number:1,submitted,voiceSamples:voice.samples,text:''};
  for(const options of [{ownVoice:{...voice,samples:120001}},{ownVoice:{...voice,sent:yearStart-1}},
      {ownVoice:{...voice,clip:'private'}},{entries:[entry]},{ownVoice,entries:[{...entry,voiceId:randomUUID()}]},
      {ownVoice,entries:[{...entry,voiceSamples:6000}]},{ownVoice,entries:[{...entry,drawing:painted().lines}]},
      ...[{text:'冒名'},{voiceId:voice.id},{account:own.account},{clip:'private'},{voiceSamples:10}].map(x=>({feed:[{...item,...x}]}))]){
    const g=await messageBook(null,{number:1,...options});
    assert.ok(g.get('重读本期'));assert.ok(!g.get('播放'));
  }
});
test('我的2012 · 话题墙按需取语音，重读和切页忽略已离开的回复，校验编号与采样数',async()=>{
  const row={number:7,submitted:yearStart+18,voiceSamples:12000,text:''};
  const g=await messageBook(null,{feed:[row]});
  g.click('话题墙');g.click('听 7 号的语音');
  assert.equal(g.calls.length,2);
  g.click('播放');const {body,path}=g.calls.at(-1);
  assert.equal(path,'/api/tuitui/voice/action');assert.equal(body.action,'listen');
  assert.equal(body.number,7);assert.equal(body.submitted,row.submitted);assert.ok(!('id'in body));
  const bad={voice:{account:own.account,server:20,period:yearStart,number:8,submitted:row.submitted,samples:12000,clip:'1234'}};
  await g.resolve(bad);assert.match(g.e.ttNotice.textContent,/不一致/);
  g.click('播放');g.click('返回话题墙');await g.resolve(bad);
  assert.equal(g.e.ttNotice.textContent,'');assert.ok(g.get('年终回忆墙'));
  g.click('听 7 号的语音');g.click('播放');g.e.ttAutumn.onclick();
  await g.resolve(bad);await g.resolve({autumn:happy()});
  assert.ok(!g.get('播放'));g.e.ttYear.onclick();await g.resolve({autumn:yearView()});
  assert.ok(g.get('发语音'));assert.equal(g.e.ttNotice.textContent,'');
});

const mirrorStart=Date.parse('2012-10-11T00:00:00+08:00');
const mirrorView=(extra={})=>happy({topic:'mirror',lastState:null,period:mirrorStart,current:mirrorStart,now:mirrorStart+600,
  end:mirrorStart+7*autumnDay,dates:[{period:mirrorStart}],...extra});
test('魔镜 · 旧梦不会出现在愿望中，预览后另行同意，断线不换收据，撤回不领奖',async()=>{
  const g=book();await g.preview('勋章册里私人的梦境');
  g.e.ttMirror.onclick();assert.equal(g.calls.at(-1).body.topic,'mirror');
  await g.resolve({autumn:mirrorView()});
  assert.equal(g.e.ttMirror['aria-pressed'],'true');assert.equal(g.e.ttTitle.textContent,'魔镜许愿');
  const field=()=>g.all().find(n=>n.nodeName==='textarea'&&n['aria-label']==='我的愿望');
  const input=field();assert.equal(input.value,'');assert.ok(!g.get('结果和领奖'));
  const text='陪小伙伴一起飞到月亮上';input.value=text;input.oninput();g.click('预览投稿');g.click('继续修改');
  assert.equal(field().value,text);assert.equal(g.calls.length,2);
  g.click('预览投稿');g.click('同意展示并投稿');const req=g.calls.at(-1).body;
  assert.equal(req.text,text);assert.equal(req.publish,true);assert.ok(!JSON.stringify(req).includes('梦境'));
  await g.reject(Error('回复丢失'));g.click('核对原收据');assert.equal(g.calls.at(-1).body,req);
  const id=randomUUID(),submitted=mirrorStart+100;
  const receipt={action:'post',requestId:req.requestId,topic:req.topic,period:req.period,server:own.server,at:submitted,id,changed:false};
  const v=mirrorView({number:1,lastState:'pending',entries:[{state:'pending',id,submitted,text}]});
  await g.resolve({autumn:v,replayed:true,receipt:{...receipt,prize:{coins:2012}}});
  assert.ok(g.get('核对原收据'));g.click('核对原收据');
  await g.resolve({autumn:v,replayed:true,receipt});
  assert.equal(g.e.ttNotice.textContent,'已核对原收据');assert.ok(g.get(text));
  g.click('去愿望墙');assert.ok(!g.get(text));g.click('查看我的投稿');
  g.click('撤回投稿');g.click('保留投稿');g.click('撤回投稿');g.click('确定撤回');
  const remove=g.calls.at(-1).body;assert.equal(remove.id,id);assert.equal(remove.action,'withdraw');
  await g.resolve({autumn:mirrorView({number:1,lastState:'withdrawn',rejected:1}),receipt:{...receipt,action:'withdraw',requestId:remove.requestId},replayed:false});
  assert.ok(!g.get(text));assert.ok(g.get('你已撤回愿望，本期没有保留的投稿。'));assert.ok(!g.get('结果和领奖'));assert.deepEqual(g.adopted,[]);
});
test('魔镜 · 按编号翻阅与换页，切换日期时显示往期墙，过期的回复不能改写另一个话题',async()=>{
  const g=book();await g.open();g.e.ttMirror.onclick();
  const older=Date.parse('2011-10-11T00:00:00+08:00')+51*7*autumnDay,dates=[{period:mirrorStart},{period:older}];
  const feed=[5,4,3,2].map(number=>({number,text:'第'+number+'个愿望',submitted:mirrorStart+number}));
  const v=mirrorView({dates,feed,pages:2});
  await g.resolve({autumn:v});g.click('愿望墙');
  assert.ok(g.get('第5个愿望'));assert.equal(g.get('5 号')['aria-pressed'],'true');
  g.click('3 号');assert.ok(!g.get('第5个愿望'));assert.ok(g.get('第3个愿望'));
  g.click('下一页');assert.equal(g.calls.at(-1).body.page,2);
  await g.resolve({autumn:{...v,page:2,feed:[{number:1,text:'最早的愿望',submitted:mirrorStart}]}});
  assert.ok(g.get('最早的愿望'));assert.ok(g.get('上一页'));
  const field=g.get('选择话题日期');field.value=String(older);field.onchange();assert.equal(g.calls.at(-1).body.period,older);
  await g.resolve({autumn:{...v,period:older,annual:false,end:older+7*autumnDay,open:false,
    pages:1,feed:[{number:4,text:'曾经写过的梦',submitted:older+2}]}});
  assert.ok(g.get('曾经写过的梦'));assert.ok(!g.get('结果和领奖'));
  g.click('写下愿望');assert.ok(!g.get('我的愿望'));g.click('回到本期');g.e.ttYear.onclick();
  await g.resolve({autumn:v});await g.resolve({autumn:yearView()});
  assert.ok(!g.get('愿望墙'));assert.equal(g.e.ttTitle.textContent,'我的2012');
});
test('魔镜 · 忽略其他话题的音画、奖励和带作者身份的回包',async()=>{
  for(const data of [happy(),mirrorView({lastState:'approved'}),mirrorView({finished:mirrorStart+10}),mirrorView({winners:[1]}),mirrorView({result:{total:1}}),
    mirrorView({dates:[{period:mirrorStart,unclaimed:true}]}),mirrorView({feed:[{number:1,submitted:mirrorStart,text:'私信',account:own.account}]}),
    mirrorView({feed:[{number:1,submitted:mirrorStart,text:'',voiceSamples:12000}]})]){
    const g=book();await g.open();g.e.ttMirror.onclick();await g.resolve({autumn:data});
    assert.ok(g.get('重读本期'));assert.ok(!g.get('愿望墙'));assert.deepEqual(g.adopted,[]);
  }
});

function londonView(){
 const {week}=matches().scoreTopics;
 const pages=[41894,41896,41894,41896].map((topic,index)=>({topic,version:0,week:week-(index>1?604800000:0),
  choice:null,totals:[],...(index===2?{answer:38}:{})}));
 return {...own,week,pages};
}
async function londonBook(v=londonView()){
 const g=book();await g.open();g.e.ttScores.onclick();await g.resolve(matches());
 g.click('伦敦奥运');assert.equal(g.calls.at(-1).path,'/api/tuitui/london');
 await g.resolve({london:v});return g;
}
test('伦敦话题 · 先调数字再确认，只交本周选择，断线后核对旧单并按周揭晓',async()=>{
 const v=londonView(),g=await londonBook(v);
 assert.ok(g.get('预计中国获得几块金牌？'));assert.ok(!g.get('闭幕时中国代表团获得 38 枚金牌'));
 g.click('猜金牌');const input=g.get('猜金牌数');
 for(const s of ['','-1','3.8','303','三十','2e2']){input.value=s;input.oninput();assert.ok(g.get('预览猜想').disabled);}
 input.value='302';input.oninput();assert.ok(g.get('+1').disabled);assert.ok(!g.get('预览猜想').disabled);
 input.value='';input.oninput();g.click('+10');g.click('+10');g.click('+10');g.click('+10');g.click('−1');g.click('−1');
 assert.equal(input.value,'38');g.click('预览猜想');g.click('继续修改');assert.equal(g.get('猜金牌数').value,'38');
 g.click('预览猜想');assert.equal(g.calls.length,3);
 const go=g.get('确认分享');go.onclick();go.onclick();assert.equal(g.calls.length,4);
 const {body:b,path}=g.calls.at(-1);assert.equal(path,'/api/tuitui/london/action');assert.equal(b.choice,38);
 assert.equal(b.topic,41894);assert.equal(b.week,v.week);assert.ok(b.confirmed&&!('answer'in b)&&!('score'in b));
 await g.reject(Error('断线'));g.click('核对原收据');assert.equal(g.calls.at(-1).body,b);
 const receipt={requestId:b.requestId,action:b.action,topic:41894,week:v.week,server:own.server,choice:38,version:1,at:v.week+100};
 Object.assign(v.pages[0],{version:1,choice:38,totals:[{choice:38,count:1}]});
 const ok={london:v,receipt,replayed:true};
 for(const change of [x=>x.receipt.choice++,x=>x.receipt.version++,x=>x.receipt.at=x.london.week-1,
  x=>x.london.pages[0].totals=[],x=>x.receipt.prize=5000,x=>x.london.pages[0].answer=38,x=>x.profile=own]){
  const bad=structuredClone(ok);change(bad);await g.resolve(bad);g.click('核对原收据');assert.equal(g.calls.at(-1).body,b);
 }
 await g.resolve(ok);assert.ok(g.get('38 枚'));assert.ok(g.get('修改选择'));assert.deepEqual(g.adopted,[]);
 g.click('刷新话题');const next=londonView();next.week+=604800000;for(const p of next.pages)p.week+=604800000;
 next.pages[2]={...v.pages[0],answer:38};await g.resolve({london:next});g.click('上周');
 assert.ok(g.get('你猜了 38 枚，猜中了！'));assert.ok(!g.get('修改选择'));
 g.click('撤回选择');g.click('保留选择');g.click('撤回选择');g.click('确认撤回');
 const remove=g.calls.at(-1).body;assert.equal(remove.week,v.week);assert.ok(!('choice'in remove));
 Object.assign(next.pages[2],{choice:null,version:2,totals:[]});
 await g.resolve({london:next,receipt:{...receipt,action:'remove',choice:null,at:next.week,version:2,requestId:remove.requestId},replayed:false});
 assert.ok(g.get('上周你没有保留猜想。'));g.click('回到成绩卡');await g.resolve(matches());assert.ok(g.get('晒成绩'));
});
test('伦敦话题 · 每组六项，改选和取消不串题，按人数逐页查看，切走忽略迟到的回复',async()=>{
 const v=londonView();v.pages[1].totals=Array.from({length:5},(_,i)=>({choice:i+1,count:1}));
 const g=await londonBook(v);g.click('喜欢的项目');g.click('选个项目');
 assert.ok(g.get('上一组').disabled);assert.ok(g.get('预览项目').disabled);
 g.click('跳水');g.click('下一组');g.click('篮球');g.click('预览项目');g.click('继续修改');
 assert.equal(g.get('篮球')['aria-pressed'],'true');g.click('上一组');g.click('跳水');g.click('预览项目');g.click('确认分享');
 const b=g.calls.at(-1).body;assert.equal(b.topic,41896);assert.equal(b.choice,2);
 const r={requestId:b.requestId,topic:41896,week:v.week,action:'share',version:1,server:own.server,at:v.week+820,choice:2};
 Object.assign(v.pages[1],{choice:2,version:1,totals:[{choice:2,count:2},...v.pages[1].totals.filter(x=>x.choice!==2)]});
 await g.resolve({london:v,receipt:r,replayed:false});g.click('大家的选择 · 6');
 assert.ok(g.get('跳水 · 我'));assert.ok(g.get('2 人'));g.click('下一页');assert.ok(g.get('赛艇'));assert.ok(g.get('下一页').disabled);
 g.click('上一页');g.click('回到话题');g.click('修改选择');assert.ok(g.get('预览项目').disabled);
 for(let i=0;i<5;i++)g.click('下一组');
 assert.ok(g.get('下一组').disabled);assert.ok(g.get('铁人三项'));
 g.click('铁人三项');g.click('预览项目');g.click('金牌猜想');assert.ok(g.get('猜金牌'));
 g.click('刷新话题');g.e.ttMirror.onclick();await g.resolve({london:v});await g.resolve({autumn:mirrorView()});
 assert.ok(g.get('写下愿望'));assert.ok(!g.get('金牌猜想'));
});
test('伦敦话题 · 不接受额外身份、错误轮次、非法人数、无效项目和被换掉的闭幕成绩',async()=>{
 for(const edit of [v=>v.server++,v=>v.pages[2].answer=39,v=>v.pages[0].week++,v=>v.pages[1].topic=41892,
  v=>v.pages[1].totals=[{choice:37,count:1}],v=>v.pages[1].totals=[{choice:1,count:1,account:'别人'}],
  v=>v.pages[0].totals=[{choice:30,count:1},{choice:30,count:1}],v=>v.pages[0].totals=[{choice:40,count:0}],
  v=>v.pages[0].totals=[{choice:1,count:1},{choice:10,count:2}],v=>v.pages[1].choice=2]){
  const v=londonView();edit(v);const g=await londonBook(v);
  assert.ok(g.get('重读伦敦话题'));assert.ok(!g.get('金牌猜想'));assert.deepEqual(g.adopted,[]);
 }
});

const forumAnswer={known:[2,7],favourites:[36],leader:5,gold:38};
function forumView(){
 return {...own,ticket:'a'.repeat(32),topic:396676,version:0,mine:null,post:null,page:0,pages:0,diamonds:0,space:2000};
}
async function openForum(initial=forumView()){
 const g=await londonBook();
 g.click('论坛大猜想');assert.equal(g.calls.at(-1).path,'/api/forum/london');
 await g.resolve({forum:structuredClone(initial)});
 return g;
}
function answeredForum(){
 const post={answers:structuredClone(forumAnswer),number:1};
 return {...forumView(),page:1,pages:1,version:1,post,mine:{...post,claimed:false,visible:true}};
}
function forumResponse(input,forum,replayed=false){
 return {forum,receipt:{input,action:input.action,requestId:input.requestId,at:now,number:1,version:input.version+1},replayed};
}
test('伦敦论坛 · 四题逐步填写、跨组多选、改答案、草稿不发出，用同一个编号找回丢失的投稿',async()=>{
 const g=await openForum(),old=g.calls.length;
 g.click('开始答题');assert.ok(g.get('下一题').disabled);
 g.click('跳水');g.click('球场');g.click('篮球');g.click('水上');
 assert.equal(g.get('跳水')['aria-pressed'],'true');
 g.click('下一题');assert.ok(g.get('下一题').disabled);
 g.click('个人与全能');g.click('铁人三项');g.click('下一题');
 g.click('第7组');assert.ok(g.get('下一题').disabled);
 g.click('第1组');g.click('美国');g.click('下一题');
 const input=g.get('中国金牌预测');
 for(const s of ['303','-1','1e2','3.4','']){input.value=s;input.oninput();assert.ok(g.get('预览四题').disabled);}
 input.value='37';input.oninput();g.click('预览四题');
 g.click('改第4题');g.click('+1');g.click('预览四题');
 assert.equal(g.calls.length,old);
 const submit=g.get('确认回帖');submit.onclick();submit.onclick();
 assert.equal(g.calls.length,old+1);
 const {path,body}=g.calls.at(-1);
 assert.equal(path,'/api/forum/london/action');assert.equal(body.action,'reply');
 assert.deepEqual(JSON.parse(JSON.stringify(body.answers)),forumAnswer);
 assert.equal(body.topic,396676);assert.equal(body.owner,own.account);
 await g.reject(Error('连接已断开'));
 assert.ok(g.get('「回帖」还没核对上'));assert.ok(g.get('核对原收据，已经发出的回帖不会重复盖楼。'));
 g.click('核对原收据');assert.equal(g.calls.at(-1).body,body);
 const ok=forumResponse(body,answeredForum(),true);
 for(const change of [d=>d.receipt.input.answers.gold++,d=>d.forum.mine.answers.leader=2,d=>d.receipt.number++,
  d=>d.forum.post.account='wrong',d=>d.forum.post.answers.known=[1,1],d=>d.profile=own]){
   const packet=structuredClone(ok);change(packet);await g.resolve(packet);
   assert.ok(!g.get('去领奖'));g.click('核对原收据');
 }
 await g.resolve(ok);assert.ok(g.get('去领奖'));assert.equal(g.adopted.length,0);
 g.click('对照闭幕成绩');assert.ok(g.get('你猜中国拿 38 金，正好猜中！'));
 g.click('返回伦敦话题');assert.equal(g.calls.at(-1).path,'/api/tuitui/london');
 await g.resolve({london:londonView()});assert.ok(g.get('猜金牌'));
});

test('伦敦论坛 · 背包位置和两颗实物缺一不可，切走不接收迟到的领奖结果',async()=>{
 const v=answeredForum(),g=await openForum(v);
 g.click('白钻 · 可领');await g.resolve({forum:{...v,space:1}});assert.ok(g.get('领取两颗白钻').disabled);
 g.click('刷新背包');await g.resolve({forum:v});g.click('领取两颗白钻');g.click('暂不领取');
 g.click('领取两颗白钻');g.click('确认领取');
 const body=g.calls.at(-1).body;assert.equal(body.action,'claim');
 const packet=forumResponse(body,{...v,version:2,mine:{...v.mine,claimed:true},diamonds:2,space:1998});
 packet.receipt.reward={revision:4,before:0,after:2,item:'12028',quantity:2};
 packet.profile={...own,revision:4,inventory:{gems:[['12028','月光白钻'],['12028','月光白钻']]}};
 for(const change of [d=>d.receipt.reward.quantity=1,d=>d.receipt.reward.item='12039',d=>d.profile.inventory.gems.pop(),
  d=>d.profile.revision++,d=>d.profile.server=1,d=>d.forum.mine.claimed=false,d=>d.forum.diamonds--]){
  const copy=structuredClone(packet);change(copy);await g.resolve(copy);
  assert.equal(g.adopted.length,0);assert.ok(!g.get('两颗月光白钻已领取'));
  assert.ok(g.get('「领取白钻」还没核对上'));assert.ok(g.get('核对原收据，已经收到的白钻不会再发一次。'));
  g.click('核对原收据');assert.equal(g.calls.at(-1).body,body);
 }
 await g.resolve(packet);assert.ok(g.get('两颗月光白钻已领取'));assert.deepEqual(g.adopted,[packet.profile]);
 const other=await openForum(v);
 other.click('白钻 · 可领');await other.resolve({forum:v});other.click('领取两颗白钻');other.click('确认领取');
 const sent=other.calls.at(-1).body;
 assert.equal(other.e.ttMirror.disabled,false);other.e.ttMirror.onclick();
 assert.equal(other.calls.at(-1).path,'/api/tuitui/autumn/action');
 const late=structuredClone(packet);late.receipt.input=sent;late.receipt.requestId=sent.requestId;
 await other.resolve(late);
 assert.equal(other.adopted.length,0);
 await other.resolve({autumn:mirrorView()});assert.ok(other.get('写下愿望'));
 assert.ok(!other.get('两颗月光白钻已领取'));
});

test('伦敦论坛 · 撤下公开回复后保留私人答案，空页可返回，读其他楼层拒绝附带身份',async()=>{
 const v=answeredForum(),g=await openForum(v);
 g.click('我的回帖');g.click('撤下回帖');g.click('先不改');
 g.click('撤下回帖');g.click('确认撤下');
 const hiding=g.calls.at(-1).body;await g.reject(Error('网络中断'));
 assert.ok(g.get('「撤下回帖」还没核对上'));g.click('核对原收据');assert.equal(g.calls.at(-1).body,hiding);
 const next={...v,post:null,page:0,pages:0,version:2,mine:{...v.mine,visible:false}};
 await g.resolve(forumResponse(g.calls.at(-1).body,next));
 assert.ok(g.get('重新公开'));g.click('大家的回帖');await g.resolve({forum:next});
 assert.ok(g.get('还没有公开的回复。'));
 g.click('刷新回帖');
 const current={...next,page:1,pages:2,post:{number:3,answers:{...forumAnswer,leader:2,gold:30}}};
 await g.resolve({forum:current});g.click('下一楼');assert.equal(g.calls.at(-1).body.page,2);
 await g.resolve({forum:{...current,page:2,post:{...current.post,number:2,owner:'wrong'}}});
 assert.ok(g.get('重新看帖'));assert.equal(g.adopted.length,0);
});
