import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as august from '../public/legacy/canvas/moodnote/august-guess.js';
import {createAugustForum} from '../server/forum-august.mjs';

const base='public/legacy/canvas/moodnote/',week=604800000;
const first=Date.parse('2012-08-09T00:00:00+08:00'),tick=()=>new Promise(done=>setImmediate(done));
const owner='9000001',ctx={sessionId:randomUUID()};
function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec("CREATE TABLE users(account TEXT PRIMARY KEY); INSERT INTO users VALUES ('9000001')");
 const user={account:owner,scene:'coffee2',server:7},calls=[],doc={};
 const e={user,calls,doc,now:first+100,enabled:true};
 const app=createAugustForum({db,now:()=>e.now,context:()=>({profile:user}),transaction:fn=>fn()});
 e.current=()=>app.getAugustForum(owner,ctx).august;
 e.send=body=>app.augustForumAction(owner,body,ctx);
 class Item{
  constructor(tag,cls='',text=''){
   Object.assign(this,{tag,cls,textContent:text,ownerDocument:doc,children:[],attrs:{}});
  }
  setAttribute(k,v){this.attrs[k]=v;}
  get isConnected(){return this===page||!!this.parent?.isConnected;}
  append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
  replaceChildren(...nodes){for(const c of this.children)c.parent=null;this.children=[];this.append(...nodes);}
  all(){return [this,...this.children.flatMap(child=>child.all())];}
  click(){if(!this.disabled)this.onclick?.();}
  focus(){doc.focus=this;}
 }
 const make=(...args)=>new Item(...args),button=(label,fn,cls)=>Object.assign(make('button',cls,label),{onclick:fn});
 const page=make('div'),notice=make('strong'),scope=make('span','','推推投票');
 const style={sheet:{},getAttribute:()=> 'august-guess.css?v=video-680'};
 doc.getElementById=id=>id==='ttScope'?scope:id==='ttAugustStyle'?style:null;
 const find=label=>page.all().find(n=>n.tag==='button'&&n.textContent===label);
 const get=tag=>page.all().find(n=>n.tag===tag);
 const text=()=>page.all().map(n=>n.textContent).join(' ')+' '+notice.textContent;
 const tap=async(...labels)=>{for(const label of labels){
  const b=find(label);assert.ok(b&&!b.disabled,label+' / '+text());b.click();await tick();
 }};
 const fill=value=>{const i=get('input');i.value=String(value);i.oninput();return i;};
 const key=(key,extra={})=>get('input').onkeydown({key,preventDefault(){},...extra});
 const request=async(path,opt)=>{
  const b=opt.body;
  calls.push({path,b});
  assert.equal(opt.adoptProfile,false);
  if(path==='/api/tuitui/london'){
   const {current}=e.current(),pages=[41894,41896,41894,41896].map((topic,i)=>({
    topic,version:0,week:current-(i>1?week:0),choice:null,totals:[],...(i===2?{answer:38}:{})
   }));
   return {london:{account:owner,server:user.server,week:current,pages}};
  }
  assert.equal(path,'/api/forum/august'+(b?'/action':''));
  if(b)assert.equal(opt.method,'POST');
  const data=b?e.send(b):{august:e.current()};
  return e.intercept?e.intercept(data,b):data;
 };
 const options={page,notice,profile:()=>user,nonce:randomUUID,request,make,button,valid:()=>e.enabled,back:()=>e.ui.close()};
 Object.assign(e,{page,scope,notice,style,find,get,text,tap,fill,key,options,ui:august.create(options)});
 return e;
}

function london(e,lazy=async()=>august){
 const window={lazy,BoxLondonForum:{create:({page,button,back})=>({
  open:()=>page.replaceChildren(button('退出七月四问',back)),close(){}
 })}};
 const source=readFileSync(base+'london-topics.js','utf8').replace(/import\('\.\/august-guess\.js\?v=video-\d+'\)/,'root.lazy()');
 vm.runInNewContext(source,{window});
 return window.BoxLondonTopics.create(e.options);
}

test('八月论坛 · 41894 并列七月四问和八月单题，返回保持原推推周次，不影响 41896',async t=>{
 const e=fixture(t),html=readFileSync(base+'index.html','utf8');
 assert.match(html,/id="ttAugustStyle" href="august-guess\.css\?v=video-\d+"/);
 let imports=0;
 const poll=london(e,async()=>{imports++;return august;});await poll.open();
 assert.ok(e.find('猜金牌')&&e.find('大家的选择 · 0'));
 assert.equal(e.find('七月论坛四问').parent,e.find('八月论坛竞猜').parent);
 await e.tap('七月论坛四问','退出七月四问','喜欢的项目');
 assert.ok(e.find('选个项目')&&!e.find('八月论坛竞猜'));assert.equal(imports,0);
 await e.tap('金牌猜想','上周','八月论坛竞猜');
 assert.equal(imports,1);assert.match(e.scope.textContent,/仅自己可见/);
 assert.match(e.text(),/2012 年 8 月 13 日.*3 位.*5000 盒币.*未查到.*不发奖/);
 assert.ok(e.get('input'));assert.doesNotMatch(e.text(),/闭幕时|相差|领取/);
 await e.tap('返回金牌猜想');
 assert.equal(e.scope.textContent,'推推投票');assert.match(e.text(),/上周回顾/);
 assert.ok(e.find('七月论坛四问')&&e.find('八月论坛竞猜'));
 assert.ok(e.calls.every(c=>!c.b));
 e.style.sheet=null;
 await e.tap('本周');assert.ok(e.find('论坛大猜想')&&!e.find('八月论坛竞猜'));
 poll.close();
});

test('八月论坛 · 键盘与触控 0 到 302，预览后可改，确认才锁定，原单跨站仍只有一张',async t=>{
 const e=fixture(t);await e.ui.open();
 for(const raw of ['','-1','1.2','2e1','303','1234',' 1']){
  e.fill(raw);e.key('Enter');assert.ok(e.find('预览猜想').disabled);
 }
 e.fill(0);assert.ok(e.find('−1').disabled);assert.ok(!e.find('预览猜想').disabled);
 e.fill(299);await e.tap('+10');assert.equal(e.get('input').value,'302');assert.ok(e.find('+1').disabled);
 e.fill(19);e.key('ArrowUp');await e.tap('+10','+1');assert.equal(e.get('input').value,'31');
 e.key('Enter',{repeat:true});e.key('Enter',{isComposing:true});assert.equal(e.calls.length,1);
 e.key('Enter');await tick();
 assert.equal(e.current().mine,null);assert.match(e.text(),/预览 · 31 枚/);
 assert.equal(e.doc.focus,e.find('继续修改'));assert.equal(e.calls.at(-1).b.action,'preview');
 await e.tap('继续修改','−1','预览猜想');
 assert.equal(e.current().mine,null);
 const send=e.find('确认锁定');send.click();send.click();await tick();
 const r=e.current().mine;
 assert.equal(r.gold,30);assert.equal(r.topic,397840);assert.equal(e.calls.filter(c=>c.b?.action==='guess').length,1);
 assert.ok(e.text().includes(r.id));assert.ok(!e.text().includes(owner)&&!e.text().includes(r.ticket));
 assert.doesNotMatch(e.text(),/相差|闭幕时|预览猜想|确认锁定/);
 e.ui.close();Object.assign(e.user,{scene:'7',server:9});
 const reopened=august.create(e.options);await reopened.open();
 assert.ok(e.text().includes(r.id));assert.match(e.text(),/7 号站台/);assert.ok(!e.get('input'));
});

test('八月论坛 · 北京时间周四零点封榜，未投过的上周独立，空一周后仍可翻出旧原单和差值',async t=>{
 const e=fixture(t);e.now=first+week-1;await e.ui.open();
 e.fill(38);await e.tap('预览猜想','确认锁定');
 const old=e.current().mine;
 assert.equal(old.at,first+week-1);assert.doesNotMatch(e.text(),/猜中了|相差/);
 e.now++;await e.tap('本周');assert.ok(e.get('input'));assert.equal(e.current().mine,null);
 await e.tap('上周');assert.match(e.text(),/闭幕时.*38 枚.*猜中了.*相差 0 枚/);assert.ok(!e.get('input'));
 e.now+=week;
 await e.tap('本周','上周');assert.match(e.text(),/这期你没有锁定/);
 assert.ok(!e.get('input'));assert.ok(!e.text().includes(old.id));
 await e.tap('本周');e.fill(0);await e.tap('预览猜想','确认锁定');
 const recent=e.current().mine;
 e.now+=week;await e.tap('本周','上周');assert.match(e.text(),/我猜 0 枚.*相差 38 枚/);
 const select=e.get('select');
 select.value=String(first+week);select.onchange();await tick();assert.ok(e.text().includes(recent.id));
 select.value=String(first);select.onchange();await tick();
 assert.ok(e.text().includes(old.id)&&!e.text().includes(recent.id));
 assert.deepEqual(e.calls.at(-1).b,{action:'read',week:first});
 assert.match(e.text(),/猜中了/);assert.ok(!e.find('确认锁定'));
});

test('八月论坛 · 丢回执后只读本人原期，隔周也不再提交或写入新周',async t=>{
 const e=fixture(t);await e.ui.open();e.fill(302);
 e.intercept=(d,b)=>{if(b.action==='guess')throw Error('断开');return d;};
 await e.tap('预览猜想','确认锁定');const r=e.current().mine;
 assert.match(e.text(),/不会重投/);assert.ok(!e.find('确认锁定'));
 e.now+=3*week;await e.tap('核对本人原单');
 assert.deepEqual(e.calls.at(-1).b,{action:'read',week:first});
 assert.equal(e.calls.filter(c=>c.b?.action==='guess').length,1);
 assert.equal(e.current().mine,null);assert.ok(e.text().includes(r.id));assert.match(e.text(),/相差 264 枚.*已核对/);
});

test('八月论坛 · 预览不跨周，过零点的确认不代猜下一期',async t=>{
 const e=fixture(t);await e.ui.open();e.fill(8);await e.tap('预览猜想');
 e.now+=week;await e.tap('确认锁定');
 assert.match(e.text(),/已经封榜/);assert.equal(e.current().mine,null);
 await e.tap('重读本周');assert.equal(e.get('input').value,'');assert.deepEqual(e.current().history,[]);
});

test('八月论坛 · 拒绝不符的角色、原期、附加字段、提前揭晓和被换掉的预览或原单',async t=>{
 const e=fixture(t);
 for(const patch of [{account:'other'},{server:1},{scene:'7'},{week:first-week},{ends:first},{answer:38},
                     {now:first+week},{history:[first]},{history:[first-week,first-week]},{reward:5000}]){
  e.intercept=d=>{Object.assign(d.august,patch);return d;};await e.ui.open();
  assert.ok(e.find('重读本周')&&!e.get('input'));assert.ok(!e.text().includes('other'));
 }
 e.intercept=d=>({...d,profile:{account:owner}});await e.ui.open();assert.ok(e.find('重读本周'));
 e.intercept=null;await e.ui.open();
 e.intercept=d=>{d.preview.gold=1;return d;};e.fill(2);await e.tap('预览猜想');
 assert.ok(!e.find('确认锁定'));assert.equal(e.current().mine,null);
 e.intercept=null;await e.tap('重读本周');e.fill(2);await e.tap('预览猜想');
 e.intercept=d=>({...d,receipt:{...d.receipt,id:randomUUID()}});
 await e.tap('确认锁定');assert.ok(e.find('核对本人原单'));
 e.intercept=d=>{d.august.mine.owner='other';return d;};
 await e.tap('核对本人原单');assert.ok(!e.text().includes(e.current().mine.id));
 e.intercept=d=>{d.august.mine.requestId=randomUUID();return d;};
 await e.tap('核对本人原单');assert.match(e.text(),/另一笔/);assert.doesNotMatch(e.text(),/已核对/);
 assert.equal(e.calls.filter(c=>c.b?.action==='guess').length,1);
});

test('八月论坛 · 切页或关闭后，迟到的模块和原单不能覆盖当前页',async t=>{
 const e=fixture(t);let release;
 const poll=london(e,()=>new Promise(resolve=>{release=resolve;}));await poll.open();
 await e.tap('八月论坛竞猜','喜欢的项目');release(august);await tick();
 assert.ok(e.find('选个项目'));assert.equal(e.calls.length,1);
 await e.tap('金牌猜想','八月论坛竞猜');release(august);await tick();
 e.intercept=d=>new Promise(resolve=>{release=()=>resolve(d);});
 await e.tap('上周','返回金牌猜想');const before=e.text();release();await tick();
 assert.equal(e.text(),before);assert.equal(e.scope.textContent,'推推投票');poll.close();
 for(const patch of [{account:'other'},{server:8},{scene:'7'},{visitOwner:'other'},{visitTeamId:1},null]){
  const x=fixture(t);x.intercept=d=>new Promise(resolve=>{release=()=>resolve(d);});
  const pending=x.ui.open();
  if(patch)Object.assign(x.user,patch);else x.ui.close();
  x.page.replaceChildren(x.options.make('p','','新的页面'));
  release();await pending;assert.equal(x.text().trim(),'新的页面');
 }
});

test('八月论坛 · 确认未送达只查当期，查空不冒充锁定，重开仍可预览',async t=>{
 const e=fixture(t),sent=[];
 e.ui=august.create({...e.options,request:(url,opts)=>{
  sent.push(opts.body);
  if(opts.body?.action==='guess')throw Error('未送达');
  return e.options.request(url,opts);
 }});
 await e.ui.open();e.fill(13);
 await e.tap('预览猜想','确认锁定','核对本人原单','核对本人原单');
 assert.match(e.text(),/暂未查到原单/);
 assert.deepEqual(sent.map(b=>b?.action),[undefined,'preview','guess','read','read']);
 assert.deepEqual(sent.at(-1),{action:'read',week:first});assert.equal(e.current().mine,null);
 e.ui.close();e.ui=august.create(e.options);await e.ui.open();assert.ok(e.find('预览猜想'));
});
