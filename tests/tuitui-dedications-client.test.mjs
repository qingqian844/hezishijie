import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {create,topic,saved,validDetail,validBook} from '../public/legacy/canvas/moodnote/dedication-topic.mjs';

const title='飞越糖果湾',wish='愿你的新学期充满惊喜！';
const settle=()=>new Promise(ok=>setImmediate(ok));
function pair(t){
  const x=sceneActivity(t),{store}=x;
  const a=x.player('松子糖','7'),b=x.player('小蓝帆','7');
  store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
  const read=p=>store.getDedications(p.account,p.context);
  const post=(p,body)=>store.dedicationAction(p.account,body,p.context);
  function send(){
    const {account:owner,scene,server,ticket}=read(a).dedications;
    const body={action:'send',owner,scene,server,ticket,confirmed:true,recipient:b.account,title,wish,requestId:randomUUID()};
    return {body,result:post(a,body)};
  }
  function fixture(p=a,storage=new Map()){
    const calls=[],timers=new Map(),events=[],handlers=new Map();
    let next=0,drop=false,closed=false,hold;
    const doc={getElementById:id=>id==='ttScope'?scope:null};
    doc.defaultView={
      location:{origin:'http://127.0.0.1'},
      parent:{addEventListener:(k,fn)=>handlers.set(k,fn),removeEventListener:k=>handlers.delete(k),postMessage:(data,origin)=>events.push([data,origin])},
      sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
      setTimeout:fn=>{timers.set(++next,fn);return next;},clearTimeout:n=>timers.delete(n)
    };
    class Element{
      constructor(tag,cls='',label=''){
        Object.assign(this,{tag,className:cls,textContent:label,attrs:{},children:[],ownerDocument:doc});
      }
      setAttribute(k,v){this.attrs[k]=v;}
      get isConnected(){return this===page||this.parent?.isConnected;}
      append(...args){for(const child of args){child.parent=this;this.children.push(child);}}
      replaceChildren(...args){for(const child of this.children)child.parent=null;this.children=[];this.append(...args);}
      all(){return [this,...this.children.flatMap(child=>child.all())];}
      click(){if(!this.disabled)return this.onclick?.();}
    }
    const make=(...args)=>new Element(...args),page=make('div'),notice=make('strong'),scope=make('span','','原页');
    const button=(label,on,cls)=>Object.assign(make('button',cls,label),{onclick:on});
    const host={make,button,page,notice,nonce:randomUUID,profile:p.profile,valid:()=>!closed,back(){app.close();},
      async request(path,{body,method,adoptProfile}){
        assert.equal(adoptProfile,false);assert.equal(path,'/api/tuitui/dedications'+(body?'/action':''));
        if(body)assert.equal(method,'POST');
        calls.push(body||null);
        const value=body?post(p,body):read(p);
        if(drop){drop=false;throw Error('中断');}
        if(hold){const paused=hold;hold=null;await paused;}
        return value;
      }};
    const app=create(host),lookup=k=>page.all().find(n=>n.tag==='button'&&(n.textContent===k||n.attrs['aria-label']===k));
    function field(id,value){
      const el=page.all().find(n=>n.id===id);assert.ok(el);
      if(value!==undefined){el.value=value;el.oninput();}
      return el;
    }
    const content=()=>page.all().map(n=>n.textContent).join('\n');
    async function click(label){
      const node=lookup(label);assert.ok(node&&!node.disabled,label+' / '+content());
      await node.click();await settle();return node;
    }
    function fill(){field('dcFriend',b.account);field('dcSong',title);field('dcWish',wish);}
    async function poll(){
      const [n,fn]=[...timers.entries()][0];
      timers.delete(n);await fn();await settle();
    }
    return {app,content,field,fill,click,lookup,calls,notice,scope,storage,events,timers,poll,handlers,
      drop(){drop=true;},pause(){return new Promise(ok=>{hold=new Promise(resolve=>ok(resolve));});},
      close(){app.close();closed=true;}};
  }
  return {...x,a,b,read,send,post,fixture};
}

test('点歌台只挂原话题页，不引入歌词、音频、外链或新消息通道',()=>{
  const read=f=>readFileSync(new URL('../public/legacy/canvas/moodnote/'+f,import.meta.url),'utf8');
  const menu=read('sports-topics.js'),src=read('dedication-topic.mjs');
  const sheet=read('index.html').match(/id="ttDedicationStyle" href="([^"]+)"/)[1];
  assert.equal(topic,51841);
  assert.ok(menu.includes(sheet)&&menu.includes("./"+sheet.replace('.css?', '.mjs?')));
  assert.match(menu,/cardStyle\?\.sheet/);
  for(const key of ['tsSpirits','tsDedication','tsSummer','tsDoodles','tsSkills'])assert.ok(menu.includes(key));
  assert.doesNotMatch(src,/innerHTML|insertAdjacentHTML|localStorage|https?:\/\/|new Audio|\.play\(|<audio|\/api\/(?:postal|private-chats|players)/);
});

test('选择好友和填两段短文字才许预览，改选保留，取消清空，过期按钮不提交',async t=>{
  const {fixture,a,b,read}=pair(t),e=fixture();await e.app.open();
  await e.click('活动旧闻');assert.match(e.content(),/2013 年 1 月 10 日至 16 日/);
  await e.click('回去写卡');assert.ok(e.lookup('预览卡片').disabled);
  e.fill();e.field('dcSong','网址.invalid');assert.ok(e.lookup('预览卡片').disabled);
  e.field('dcSong',title);e.field('dcFriend','');assert.ok(e.lookup('预览卡片').disabled);
  e.field('dcFriend',b.account);await e.click('预览卡片');
  assert.ok(e.content().includes(wish));const old=e.lookup('确认寄出');
  await e.click('修改');assert.equal(e.field('dcSong').value,title);
  await e.click('预览卡片');await e.click('取消');old.click();
  assert.equal(e.field('dcWish').value,'');assert.deepEqual(e.calls,[null]);
  assert.equal(read(a).dedications.outbox.total,0);
  e.close();assert.equal(e.scope.textContent,'原页');
});

test('寄出后丢回执只记核单字段，换站重读不会再寄，双击只写一次',async t=>{
  const {a,b,fixture,read}=pair(t),e=fixture();await e.app.open();e.fill();
  await e.click('预览卡片');e.drop();
  const send=e.lookup('确认寄出');send.click();send.click();await settle();
  assert.equal(e.calls.length,2);assert.equal(read(b).dedications.inbox.total,1);
  const savedText=[...e.storage.values()][0],memo=JSON.parse(savedText);
  assert.ok(saved(memo,a.account));assert.ok(!saved({...memo,title},a.account));
  for(const privateText of [b.account,title,wish])assert.ok(!Object.values(memo).includes(privateText));
  e.close();a.visit('7',20);const fresh=fixture(a,e.storage);await fresh.app.open();
  assert.equal(fresh.calls.length,0);
  await fresh.click('核对原单');assert.equal(fresh.calls.length,1);
  assert.deepEqual(fresh.calls[0],{action:'check',requestId:memo.requestId});
  assert.equal(fresh.storage.size,0);assert.equal(read(a).dedications.dayCount,1);
  assert.match(fresh.notice.textContent,/第 1 站/);
});
test('未拆开时只见信封，撤回后收件人的原卡自动收起，撤回确认可取消',async t=>{
  const {a,b,fixture,send,read}=pair(t);send();
  const owner=fixture(a),reader=fixture(b);
  for(const e of [owner,reader])await e.app.open();
  await reader.click('收到的卡　1');assert.ok(!reader.content().includes(wish));
  await reader.click('打开来自 松子糖的卡片');assert.ok(reader.content().includes(wish));
  assert.equal(reader.lookup('撤回卡片'),undefined);
  await owner.click('寄出的卡　1');await owner.click('打开送给 小蓝帆的卡片');
  await owner.click('撤回卡片');const old=owner.lookup('确认撤回');
  await owner.click('先保留');old.click();assert.equal(read(a).dedications.outbox.total,1);
  await owner.click('撤回卡片');await owner.click('确认撤回');
  await reader.poll();assert.equal(reader.timers.size,0);
  assert.match(reader.content(),/还没有收到/);assert.ok(!reader.content().includes(wish));
  assert.equal(owner.timers.size,0);
});

test('查看中屏蔽即收起，跳转名片之前重读双方权限，旧按钮不能继续跳转',async t=>{
  const {a,b,fixture,send,store}=pair(t);send();
  const e=fixture(b);await e.app.open();await e.click('收到的卡　1');
  await e.click('打开来自 松子糖的卡片');
  await e.click('名片与举报');assert.equal(e.events.length,1);
  assert.deepEqual(e.events[0][0],{type:'box-world:journey-go',rule:'dedication',destination:a.account,
    target:{account:b.account,scene:'7',server:1}});
  await e.click('打开来自 松子糖的卡片');const stale=e.lookup('名片与举报');
  store.blockFriend(a.account,b.account);
  await e.click('名片与举报');stale.click();await settle();
  assert.equal(e.events.length,1);assert.equal(e.timers.size,0);
  assert.ok(!e.content().includes(title)&&!e.content().includes('松子糖'));
});

test('不展示串号、错单、列表正文或过期明细，不把已离开的结果带到下个话题',async t=>{
  const {a,b,fixture,send,read,post}=pair(t),{body,result}=send();
  const packet=read(b),row=packet.dedications.inbox.rows[0];
  const open={action:'open',card:row.id},detail=post(b,open),actor=b.profile();
  assert.ok(validBook(packet,actor));assert.ok(validDetail(detail,actor,row,false));
  assert.equal(validDetail(detail,a.profile(),row,false),false);
  assert.equal(validDetail(detail,actor,row,true),false);
  assert.equal(validDetail(detail,actor,{...row,id:randomUUID()},false),false);
  for(const damage of [p=>p.account=a.account,p=>p.inbox.rows[0].wish=wish,
     p=>p.friends=[],p=>p.outbox.rows=p.inbox.rows,p=>p.topic=37056,p=>p.inbox.page=3]){
    const copy=structuredClone(packet);damage(copy.dedications);assert.ok(!validBook(copy,actor));
  }
  const order={account:a.account,server:1,scene:'7',requestId:body.requestId,action:'send',card:null};
  assert.ok(validBook(result,a.profile(),body,order));
  assert.ok(!validBook(result,a.profile(),body,{...order,requestId:randomUUID()}));
  const e=fixture(b);await e.app.open();await e.click('收到的卡　1');
  const resume=await e.pause(),opening=e.click('打开来自 松子糖的卡片');
  e.close();resume();await opening;
  assert.ok(!e.content().includes(wish));assert.equal(e.timers.size,0);
});
test('关系变动先收起旧信封，进行中的旧请求不能把原卡片重新画出来',async t=>{
  const {a,b,store,send,fixture}=pair(t);send();
  const e=fixture(b);await e.app.open();await e.click('收到的卡　1');
  const resume=await e.pause(),opening=e.click('打开来自 松子糖的卡片');
  store.blockFriend(a.account,b.account);
  const update=e.handlers.get('box:social')({detail:{type:'social-changed'}});
  assert.ok(!e.content().includes('松子糖'));
  await update;resume();await opening;
  assert.ok(!e.content().includes(wish));assert.match(e.content(),/还没有收到好友的卡片/);
  e.close();assert.equal(e.handlers.size,0);
});
