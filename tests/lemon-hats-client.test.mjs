import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import fixture from './helpers/tower-client-fixture.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

const source=readFileSync(new URL('../public/legacy/canvas/lemon-hats/lemon.js',import.meta.url),'utf8');
function ui(t,scene='book'){
 const {player,store}=sceneActivity(t),a=player('青柠汽水',scene);
 const {document,Element,Events}=fixture.dom();
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 const root=new Events(),host=new Events(),calls=[],messages=[],adopted=[];
 let profile=a.profile();
 for(const id of ['weeks','leave','friend','note','status','actions']){
  const el=document.createElement(id==='leave'?'button':'div');el.id=id;document.body.append(el);
 }
 Object.assign(host,{BoxScenes:{current:scene},postMessage:value=>messages.push(value),
  BoxAPI:{getProfile:()=>profile,adopt(p){adopted.push(p);profile=p;host.emit('box:profile');}}});
 Object.assign(root,{window:root,document,parent:host,crypto:{randomUUID},AbortController,location:{origin:'https://local.test'},
  BoxAPI:{request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,root);
 const el=id=>document.getElementById(id);
 const buttons=()=>document.body.querySelectorAll('button');
 const press=name=>{
  const b=buttons().find(e=>e.textContent===name);
  assert.ok(b&&!b.disabled,name);
  b.onclick();return b;
 };
 const text=value=>{const input=el('words');input.value=value;input.oninput();};
 const friend=()=>el('friend').children[0].onclick();
 const submit=()=>{text('快来冒险吧！');press('预览推推');press('确认保存');};
 async function reply(mode){
  const q=calls.at(-1),{body,adoptProfile}=q.options;
  assert.equal(adoptProfile,false);
  if(mode==='before')q.reject(Error());
  else{
   const result=body?store.lemonHatAction(a.account,body,a.context):store.getLemonHats(a.account,a.context);
   if(mode==='after')q.reject(Error());
   else{
    if(mode==='wrong')result.receipt.item='10370';
    if(mode==='stale')result.profile.revision--;
    q.resolve(result);
   }
  }
  await new Promise(resolve=>setImmediate(resolve));
 }
 return {el,press,friend,text,submit,reply,calls,messages,profile:()=>profile,host,root,adopted};
}

test('柠檬礼盒 · 分期保留草稿，预览返回和跨页取消不提交，只有保存后点击右侧角色才领帽',async t=>{
 const {el,press,friend,text,reply,calls,messages,profile,root}=ui(t);
 await reply();friend();assert.equal(calls.length,1);
 text('5'.repeat(41));assert.equal(el('actions').children[0].disabled,true);
 text('我们一起看！');press('预览推推');press('再改改');assert.equal(el('words').value,'我们一起看！');
 const tab=el('weeks').children[1];tab.onclick();assert.equal(el('words').value,'');
 assert.match(el('note').textContent,/本机题目/);
 el('weeks').children[2].onclick();tab.onclick();assert.equal(el('words').value,'我们一起看！');
 press('预览推推');const save=press('确认保存');save.onclick();assert.equal(calls.length,2);
 await reply();friend();assert.equal(calls.length,2);press('合上纸条');
 friend();press('再想想');assert.equal(calls.length,2);friend();root.emit('keydown',{key:'Escape'});
 assert.equal(calls.length,2);friend();press('领取盒帽');await reply();
 assert.equal(calls.length,3);assert.equal(profile().inventory.caps.at(-1)[0],'10374');
 assert.equal(profile().outfit.hat,'default');
 press('清除文字');press('确认清除');await reply();
 assert.match(el('note').textContent,/已清除/);
 assert.doesNotMatch(el('note').textContent,/一起看/);
 press('去试戴');assert.equal(messages.at(-1).type,'box-world:lemon-bag');
 assert.equal(messages.at(-1).item,'10374');
 assert.equal(el('note').children.length,0);
});

test('柠檬礼盒 · 丢失回单、回单不符和未送达只读核对，确认背包前不换戴',async t=>{
 for(const mode of ['after','before','wrong','stale']){
  const {el,press,friend,submit,reply,calls,profile,adopted}=ui(t,'coffee2');
  await reply();submit();await reply('after');
  press('核对记录');await reply();press('合上纸条');friend();press('领取盒帽');
  await reply(mode);assert.equal(adopted.length,0);assert.ok(!profile().inventory.caps.some(r=>r[0]==='10374'));
  press('核对记录');await reply();
  assert.equal(calls.at(-1).options.body,undefined);assert.equal(calls.length,5);
  assert.deepEqual(calls.filter(c=>c.options.body).map(c=>c.options.body.action),['answer','claim']);
  if(mode==='before'){
   assert.equal(adopted.length,0);assert.match(el('status').textContent,/没查到/);
  }else{
   assert.match(el('status').textContent,/已核对/);assert.equal(profile().inventory.caps.at(-1)[0],'10374');
  }
 }
});
test('柠檬礼盒 · 切号、切场和退出后关闭页面，迟到的保存结果不改下一页',async t=>{
 for(const kind of ['account','scene','logout']){
  const {el,submit,reply,profile,host,calls,adopted}=ui(t);
  await reply();submit();
  if(kind==='account'){profile().account='new';host.emit('box:profile');}
  if(kind==='scene'){host.BoxScenes.current='square';host.emit('box:scenechanged');}
  if(kind==='logout')host.emit('box:logout');
  assert.equal(calls[1].options.signal.aborted,true);
  await reply();assert.equal(adopted.length,0);
  assert.equal(el('note').textContent,'');assert.equal(el('actions').children.length,0);
 }
});
