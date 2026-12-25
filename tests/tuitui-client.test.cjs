const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const base='public/legacy/canvas/moodnote/';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const now=Date.parse('2013-03-27T03:12:00Z');
const empty={badge:'dream',name:'重温旧梦',version:0,earnedAt:null,readAt:null};
const own={account:'7512001',server:20};
const reply=(card=empty)=>({tuitui:{...own,badges:[{...card}]}});
function book(){
  let valid=true;
  const elements={},calls=[],queue=[];
  class Node{
    constructor(nodeName){
      this.nodeName=nodeName;this.children=[];this.textContent=this.value='';
      this.classList={toggle(){}};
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
  const win={};
  vm.runInNewContext(readFileSync(base+'tuitui.js','utf8'),{window:win,document:doc});
  const app=win.BoxTuitui.book({dialog,valid:()=>valid,profile:()=>({...own}),nonce:randomUUID,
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
  return {app,dialog,e:elements,open,preview,fill,get,click,calls,all,resolve,reject,response,expire:()=>valid=false};
}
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
