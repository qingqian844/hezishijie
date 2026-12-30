import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {orderKey,manuscript,angles} from '../public/legacy/canvas/paint/club-words.mjs';
import {verify} from '../public/legacy/canvas/paint/club-checks.mjs';
import {install} from '../public/legacy/canvas/paint/club.mjs';

const base={owner:'7118573',server:20};
const response={account:base.owner,server:base.server,scene:'book',topic:'film-club',channel:'story'};
const version=randomUUID(),requestId=orderKey(version),id=randomUUID();
const review={angle:'idea',title:'把问题留给自己',text:'看完之后想了很久，我更喜欢留给自己判断的余地。'};
const club={joinedAt:1000,updatedAt:2000,station:1,version,draft:review,receipt:null};
const order={id,requestId,state:'pending',station:20};
const ask=(action,extras)=>({action:'film'+action,...base,...extras});
const send=ask('Send',{content:review,version,requestId,original:true,confirmed:true});

test('共用文本规则。仅有手写短评入口，允许片段，正式稿限制非空内容与个人信息',()=>{
  const html=readFileSync(new URL('../public/legacy/canvas/paint/story.html',import.meta.url),'utf8');
  for(const id of ['yearOpen','heroOpen','juniorOpen','filmOpen','filmClub','fcSend','fcBest','fcAgree','fcMine','relayPicker'])
    assert.ok(html.includes('id="'+id+'"'));
  assert.doesNotMatch(html.slice(html.indexOf('<dialog id="filmClub"')),/<audio|<video|<iframe|<img|https?:|type="file"/i);
  for(const key of Object.keys(angles)){
    assert.deepEqual(manuscript({...review,angle:key},true),{...review,angle:key});
    assert.ok(!angles[key][1].includes('台词'));
  }
  assert.ok(manuscript({...review,title:'',text:'想法'}));assert.equal(manuscript({...review,text:'太短'},true),null);
  assert.equal(manuscript({...review,text:'想         法'},true),null);
  assert.ok(manuscript({...review,title:'扇'.repeat(24),text:'书'.repeat(320)},true));
  for(const v of [{...review,angle:'credits'},{...review,title:'！'},{...review,author:'其他'},
    {...review,text:'给我发电子邮件，我的地址是［a＠b］。'},{...review,text:'网址在此 https://invalid.test'}])
    assert.equal(manuscript(v,true),null);
});

test('匿名投稿回执须完整。拒绝不一致的作者、身份、内容、动作、版本、角色资料和伪入选状态',()=>{
  const reply={...response,receipt:order,content:review,replayed:false};
  assert.ok(verify(send,reply,club));
  for(const patch of [{server:1},{account:'0000000'},{scene:'paintingRoom'},{channel:'paint'},{profile:{}},{coins:1},
    {content:{...review,title:'换标题'}},{receipt:{...order,station:1}},{receipt:{...order,state:'selected'}},
    {receipt:{...order,requestId:orderKey(randomUUID())}},{receipt:{...order,author:'姓名'}}])assert.ok(!verify(send,{...reply,...patch},club));
  for(const b of [{...send,confirmed:false},{...send,version:randomUUID()},{...send,original:false}])assert.ok(!verify(b,reply,club));
  const read=ask('Open');
  assert.ok(verify(read,{...response,club}));assert.ok(verify(read,{...response,club:null}));
  assert.ok(!verify(read,{...response,club:{...club,receipt:{...order,requestId:orderKey(randomUUID())}}}));
  for(const malformed of [{},[],{angle:'pace'},{other:1}]){
    assert.ok(!verify(read,{...response,club:{...club,draft:malformed}}));
  }
  const erase=ask('Erase',{version,confirmed:true});
  assert.ok(!verify(erase,{...response,club:{...club,draft:null}},club));
  assert.ok(verify(erase,{...response,club:{...club,draft:null,version:randomUUID()}},club));
  const remove=ask('Withdraw',{id,requestId,confirmed:true}),withdrawn={...order,state:'withdrawn'};
  assert.ok(verify(remove,{...response,replayed:false,receipt:withdrawn},order));
  assert.ok(!verify(remove,{...response,replayed:false,receipt:{...withdrawn,station:1}},order));
  const check=ask('Check',{requestId});
  assert.ok(verify(check,{...response,requestId,receipt:withdrawn},{id}));
  assert.ok(!verify(check,{...response,requestId,receipt:withdrawn},{id:randomUUID()}));
});

test('匿名列表或详情夹带身份、私单、站台、重复稿号、错栏或改题一律不呈现',()=>{
  const row={id,title:review.title,angle:review.angle},shelf='selected',list=ask('List',{page:1,shelf});
  const payload={...response,shelf,works:[row],page:1,pages:1},detail=ask('View',{id,shelf});
  const article={...response,shelf,work:{id,content:review}};
  assert.ok(verify(list,payload));assert.ok(verify(detail,article,row));
  for(const extra of [{account:base.owner},{author:'署名'},{station:2},{receipt:order},{createdAt:5},{myPost:true}]){
    assert.ok(!verify(list,{...payload,works:[{...row,...extra}]}));
    assert.ok(!verify(detail,{...article,work:{...article.work,...extra}},row));
  }
  assert.ok(!verify(list,{...payload,works:[row,row]}));
  assert.ok(!verify(list,{...payload,works:[{...row,title:'https://invalid.example'}]}));
  assert.ok(!verify(list,{...payload,shelf:'mine'}));
  assert.ok(!verify(detail,article,{...row,title:'别的题目'}));
  assert.ok(verify({...list,shelf:'mine'},{...payload,shelf:'mine',works:[{...row,receipt:order}]}));
  assert.ok(!verify({...list,shelf:'mine'},{...payload,shelf:'mine',works:[row]}));
});


function fake(){
  const stage=readFileSync(new URL('../public/legacy/canvas/paint/story.html',import.meta.url),'utf8');
  class Node{
    constructor(){
      this.children=[];this.value='';this.hidden=false;this.disabled=false;
      this.open=false;this.checked=false;this.inert=false;this.classList={toggle(){}};
      this.parentElement={};this.textContent='';
    }
    append(...els){this.children.push(...els);}
    contains(node){return this.children.includes(node);}
    replaceChildren(...els){this.children=els;}
    setAttribute(k,v){this[k]=v;}
    showModal(){this.open=true;}
    close(){this.open=false;}
    focus(){document.activeElement=this;}
    click(){if(!this.hidden&&!this.disabled)this.onclick?.();}
  }
  const el={};for(const [,id] of stage.matchAll(/id="([^"]+)"/g)){assert.ok(!el[id]);el[id]=new Node();}
  for(const id of ['filmOpen','busy','check'])el[id].hidden=true;
  const document={getElementById:id=>el[id],createElement:()=>new Node()};
  const live={...base,account:base.owner,scene:'book'};
  const parentEvents={},events={},pending=[],calls=[];
  const parent={addEventListener:(event,fn)=>{parentEvents[event]=fn;},BoxScenes:{current:'book'},BoxAPI:{getProfile:()=>live}};
  const root={document,parent,addEventListener:(event,fn)=>{events[event]=fn;},BoxAPI:{
    request:(url,o)=>new Promise((resolve,reject)=>{
      assert.equal(url,'/api/story/action');assert.equal(o.method,'POST');assert.equal(o.adoptProfile,false);
      calls.push(o.body);pending.push({resolve,reject,signal:o.signal});
    })
  }};
  const tick=()=>new Promise(done=>setImmediate(done));
  async function reply(fields){
    pending.shift().resolve({...response,...fields});await tick();
  }
  async function fail(){pending.shift().reject(Error('断线'));await tick();}
  const hit=(...keys)=>keys.forEach(k=>el[k].click());
  async function editor(){
    hit('filmOpen');await reply({club});hit('fcWrite');await reply({club});
  }
  function agree(){el.fcAgree.checked=true;el.fcAgree.onchange();hit('fcYes');}
  function esc(){events.keydown({key:'Escape',preventDefault(){},stopImmediatePropagation(){}});}
  install(root);
  return {live,el,hit,calls,reply,fail,parentEvents,events,pending,editor,agree,esc};
}
test('加入与投稿都要主动确认，浏览无需加入，取消不改正文，旧故事稿原样保留',async()=>{
  const {el,hit,calls,reply,agree,esc}=fake();
  el.heading.value='老稿子';hit('filmOpen');await reply({club:null});
  hit('fcRead');await reply({shelf:'selected',page:1,pages:1,works:[]});assert.equal(el.fcEmpty.hidden,false);
  hit('fcHome');await reply({club:null});
  hit('fcJoin');esc();assert.equal(calls.length,3);assert.equal(el.fcAsk.hidden,true);
  hit('fcJoin','fcYes');await reply({club:{...club,station:20,draft:null},replayed:false});
  el.fcText.value=review.text;el.fcTitle.value=review.title;el.fcText.oninput();hit('fcIdea');
  hit('fcSave');const stored={...club,station:20,version:randomUUID()};await reply({club:stored});
  hit('fcSend');assert.equal(el.fcYes.disabled,true);hit('fcYes');assert.equal(calls.length,5);
  hit('fcNo','fcSend');assert.equal(el.fcPreviewText.textContent,review.text);
  agree();const posted=calls.at(-1);
  assert.equal(posted.action,'filmSend');assert.ok(posted.original&&posted.confirmed);
  assert.equal(posted.requestId,orderKey(stored.version));
  await reply({content:review,receipt:{...order,requestId:posted.requestId},replayed:false});
  assert.equal(el.fcStatus.textContent,'待审核');assert.equal(el.fcRemove.hidden,false);
  hit('fcRemove','fcNo');assert.equal(calls.length,6);
  hit('fcExit');assert.equal(el.fcContent.textContent,'');assert.equal(el.heading.value,'老稿子');
});
test('回信丢失后仅核对原单。未核对、错站回包和伪资料均不触发再次写入',async()=>{
  const {el,hit,calls,reply,fail,editor,agree}=fake();await editor();
  hit('fcSend');agree();await fail();assert.equal(el.fcCheck.hidden,false);
  hit('fcCheck');await reply({server:1,requestId,receipt:order});assert.equal(el.fcCheck.hidden,false);
  hit('fcCheck');await reply({profile:{},requestId,receipt:order});assert.equal(el.fcCheck.hidden,false);
  hit('fcCheck');await reply({requestId,receipt:order});assert.equal(el.fcCheck.hidden,true);
  assert.match(el.fcNotice.textContent,/已核对第 20 站/);
  assert.deepEqual(calls.map(b=>b.action),['filmOpen','filmOpen','filmSend','filmCheck','filmCheck','filmCheck']);
  assert.equal(el.fcText.value,review.text);
});
test('私稿数据只响应当前盒号。换角色、换站、离开书屋、登出、关窗都会清空编辑器，不接受迟到的回信',async()=>{
  for(const [key,value,event] of [['account','1235555','box:profile'],['server',1,'box:profile'],['scene','4','box:scenechanged'],['scene','book','box:logout']]){
    const e=fake();await e.editor();e.hit('fcSend');e.live[key]=value;e.parentEvents[event]();
    assert.equal(e.el.fcText.value,'');assert.equal(e.el.fcPreviewText.textContent,'');assert.equal(e.el.filmClub.open,false);
    e.agree();assert.equal(e.calls.length,2);
  }
  const x=fake();await x.editor();x.hit('fcReload');x.events.pagehide();
  assert.equal(x.pending[0].signal.aborted,true);await x.reply({club});
  assert.equal(x.el.fcText.value,'');assert.equal(x.el.filmClub.open,false);
});
test('未保存的改动切换栏目要确认。旧窗覆盖失败保留文字，不能按旧版本送出',async()=>{
  const e=fake();await e.editor();
  e.el.fcText.value+='这也是我自己的感受。';e.el.fcText.oninput();
  e.hit('fcBest');assert.equal(e.el.fcAsk.hidden,false);e.esc();assert.equal(e.calls.length,2);
  e.hit('fcSave','fcYes');await e.reply({club});
  assert.equal(e.el.fcSend.disabled,true);assert.match(e.el.fcText.value,/自己的感受/);
  e.hit('fcReload','fcYes');await e.reply({club});
  assert.equal(e.el.fcSend.disabled,false);assert.equal(e.el.fcText.value,review.text);
});
