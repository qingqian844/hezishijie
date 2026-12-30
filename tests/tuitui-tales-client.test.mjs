import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {create} from '../public/legacy/canvas/moodnote/tale-topic.mjs';
import {week} from '../public/legacy/canvas/moodnote/tale-book.mjs';
import {validPacket,saved} from '../public/legacy/canvas/moodnote/tale-check.mjs';
import {taleClub,first,second} from './helpers/tuitui-tales.mjs';

const feed=(p,storage=new Map())=>{
  const requests=[],adopted=[],issues=[];
  let disposed=false,intercept;
  const doc={getElementById:id=>id==='ttScope'?scope:null,defaultView:{
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,s)=>storage.set(k,s),removeItem:k=>storage.delete(k)},
    BoxAPI:{adopt:p=>adopted.push(p)}
  }};
  class Node{
    constructor(tag,className='',textContent=''){
      Object.assign(this,{tag,className,textContent,dataset:{},attrs:{},children:[],ownerDocument:doc});
    }
    setAttribute(k,v){this.attrs[k]=v;}
    get isConnected(){return this===page||!!this.parent?.isConnected;}
    append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
    replaceChildren(...nodes){for(const node of this.children)node.parent=null;this.children=[];this.append(...nodes);}
    all(){return [this,...this.children.flatMap(x=>x.all())];}
    click(){if(!this.disabled)return this.onclick?.();}
  }
  const make=(...a)=>new Node(...a),page=make('div'),scope=make('span','','原推推'),notice=make('p');
  const button=(label,onclick,cls)=>Object.assign(make('button',cls,label),{onclick});
  const app=create({page,notice,make,button,profile:p.profile,nonce:randomUUID,
    valid:()=>!disposed,back(){app.close();disposed=true;},
    async request(path,{body,method,adoptProfile}){
      assert.equal(path,'/api/tuitui/tales'+(body?'/action':''));
      if(body)assert.equal(method,'POST');assert.equal(adoptProfile,false);
      requests.push(body?.action||'get');
      const d=body?p.post(body):p.get();
      return intercept?intercept(d,body,issues):d;
    }
  });
  const text=()=>page.all().map(x=>x.textContent).join(' ');
  const find=key=>page.all().find(n=>n.id==='ta-'+key);
  const click=async(...steps)=>{
    for(const k of steps){const node=find(k);assert.ok(node&&!node.disabled,k+' / '+text());await node.click();}
  };
  return {app,page,scope,notice,text,find,click,storage,adopted,requests,issues,patch:fn=>intercept=fn};
};

test('趣事簿 · 原推推话题页保留点歌台，题库组件没有自由输入、外链或群发入口',()=>{
  const source=f=>readFileSync(new URL('../public/legacy/canvas/moodnote/'+f,import.meta.url),'utf8');
  const routes=source('sports-topics.js');
  for(const id of ['ttDedicationStyle','ttTaleStyle']){
    const href=source('index.html').match(new RegExp('id="'+id+'" href="([^"]+)"'))[1];
    assert.ok(routes.includes(href)&&routes.includes('./'+href.replace('.css?','.mjs?')));
  }
  for(const f of ['tale-book.mjs','tale-topic.mjs','tale-check.mjs']){
    assert.doesNotMatch(source(f),/innerHTML|insertAdjacentHTML|contentEditable|textarea|\binput\b|postMessage|https?:\/\/|localStorage|\/api\/(?:postal|messages|players|private-chats)/i);
  }
});

test('趣事簿 · 未选满不可预览，改趣事清旧结尾，退回不发帖，撤回须再次确认',async t=>{
  const {writer}=taleClub(t),p=writer(),ui=feed(p);
  await ui.app.open();assert.equal(ui.find('preview').disabled,true);
  await ui.click('part-pier','part-shadow','part-hat','preview');
  const stale=ui.find('send');
  await ui.click('edit','part-cloud');
  assert.equal(ui.find('preview').disabled,true);assert.equal(ui.find('part-hat'),undefined);
  await ui.click('part-rain','preview','drop');
  await stale.click();assert.equal(p.get().tales.entry,null);
  await ui.click('part-pier','part-cloud','part-fold','preview','send');
  assert.deepEqual(p.get().tales.entry,first);
  await ui.click('withdraw','keep');assert.deepEqual(p.get().tales.entry,first);
  await ui.click('withdraw','pull');assert.equal(p.get().tales.entry,null);
  assert.deepEqual(ui.requests,['get','preview','preview','preview','enter','withdraw']);
  assert.deepEqual(ui.adopted,[]);await ui.click('back');assert.equal(ui.scope.textContent,'原推推');
});

test('趣事簿 · 截止前无名次，公布后不展示作者，只有本人的两档之一能领取',async t=>{
  const {writer,tick}=taleClub(t),a=writer('收件者'),b=writer('别人的盒号');
  const crowd=[b,...['红枣','海盐','冰山','火山','土豆'].map(writer)];
  a.enter(first);crowd.forEach(p=>p.enter(second));
  const firstPage=feed(a);await firstPage.app.open();assert.equal(firstPage.find('redeem'),undefined);
  tick(week);
  const p=crowd.find(p=>p.read(a.get().tales.past[0].period).tales.award==='joined');
  for(const [actor,qty] of [[a,40],[p,50]]){
    const ui=feed(actor);await ui.app.open();await ui.click('history','past-0','pick-1');
    assert.equal(ui.page.all().filter(x=>x.id?.startsWith('ta-pick-')).length,5);
    assert.ok(!ui.text().includes('别人的盒号')&&!ui.text().includes(actor.account));
    assert.ok(ui.text().includes('× '+qty));
    await ui.click('own');assert.match(ui.text(),/我的趣事/);
    await ui.click('redeem','cancel');assert.equal(ui.adopted.length,0);
    await ui.click('redeem','claim','review');assert.equal(ui.adopted.length,1);
    assert.equal(ui.find('redeem'),undefined);assert.ok(ui.find('receipt'));
  }
});

test('趣事簿 · 投稿和领取失联只查原单，二次失联重开也只恢复本人状态',async t=>{
  const {writer,tick}=taleClub(t),p=writer(),ui=feed(p);
  await ui.app.open();
  ui.patch((d,b)=>{if(b.action==='enter'||b.action==='check')throw Error('丢包');return d;});
  await ui.click('part-pier','part-cloud','part-fold','preview','send');
  assert.ok(ui.find('retry'));assert.equal(ui.storage.size,1);
  const pending=JSON.parse([...ui.storage.values()][0]);assert.ok(saved(pending,p.account));
  assert.ok(!saved({...pending,parts:first},p.account));
  ui.app.close();
  const next=feed(p,ui.storage);await next.app.open();
  assert.deepEqual(next.requests,['check']);assert.ok(next.find('withdraw'));assert.equal(ui.storage.size,0);
  tick(week);const award=feed(p);await award.app.open();
  await award.click('history','past-0','redeem');
  award.patch((d,b)=>{if(b.action==='claim')throw Error('中断');return d;});
  await award.click('claim');assert.deepEqual(award.requests.slice(-2),['claim','check']);
  assert.match(award.notice.textContent,/原单/);assert.equal(award.adopted.length,1);
  assert.equal(p.profile().inventory.items.find(x=>x[1]==='scepter')[3],40);
  assert.equal(award.storage.size,0);
});

test('趣事簿 · 换场和关窗后拒收迟到回包，旧回单只能给原角色核对',async t=>{
  for(const move of [true,false]){
    const {writer,tick}=taleClub(t),p=writer();p.enter();tick(week);
    const ui=feed(p);await ui.app.open();await ui.click('history','past-0','redeem');
    let finish;const pending=new Promise(resolve=>finish=resolve);
    ui.patch(async d=>{await pending;return d;});
    const sent=ui.find('claim').click();
    if(move)p.visit('4');else ui.app.close();
    finish();await sent;assert.equal(ui.adopted.length,0);
    const next=feed(p,ui.storage);await next.app.open();
    assert.deepEqual(next.requests,['check']);assert.equal(next.adopted.length,1);
    assert.equal(next.storage.size,0);
  }
});

test('趣事簿 · 错号、错单、越量、张冠李戴和六个名额均不写进背包',t=>{
  const {writer,tick}=taleClub(t),p=writer(),start=p.enter().tales.period;
  tick(week);const v=p.read(start).tales,b=p.body('claim',{},v),r=p.post(b);
  const order={account:p.account,server:v.server,scene:v.scene,period:start,action:b.action,requestId:b.requestId};
  assert.ok(validPacket(r,v,b,order));
  for(const mutate of [x=>x.profile.account='7654321',x=>x.profile.server=2,x=>x.receipt.quantity=800,
    x=>x.receipt.item='princessWand',x=>x.receipt.sourceId='16046',x=>x.receipt.requestId=randomUUID(),
    x=>x.tales.picks=Array(6).fill(first),x=>x.tales.award='joined',x=>x.tales.picks[0]=second,
    x=>x.tales.claim.before++,x=>x.profile.inventory.items.find(r=>r[1]==='scepter')[3]++]){
    const d=structuredClone(r);mutate(d);assert.equal(validPacket(d,v,b,order),false);
  }
});
