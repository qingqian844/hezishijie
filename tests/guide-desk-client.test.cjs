const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),vm=require('node:vm'),{readFileSync}=require('node:fs');
const source=readFileSync('public/legacy/canvas/guide-desk.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
function node(tag,id=''){
  return {tag,id,dataset:{},children:[],attrs:{},isConnected:true,disabled:false,textContent:'',
    addEventListener(k,fn){this[k]=fn;},setAttribute(k,v){this.attrs[k]=v;},focus(){},
    append(...a){this.children.push(...a);},remove(){this.isConnected=false;for(const x of this.children)x.remove();},
    replaceChildren(...items){this.textContent='';for(const x of this.children)x.remove();this.children=items;},
    all(){return [this,...this.children.flatMap(x=>x.all())];},
    querySelectorAll(type){return this.all().filter(x=>x.tag===type);}};
}
async function setup(t,hook=null){
  const {sceneActivity}=await import('./helpers/scene-activity.mjs');
  const x=sceneActivity(t),a=x.player('桐花','book');
  const base=node('div','hall'),events={},sent=[],calls=[];
  const buttons=['exit'];
  for(const k of ['place','desk','tools','tip','title','nav','tag','number','memo',...buttons])
    base.append(node(buttons.includes(k)?'button':'div',k));
  const find=id=>base.all().find(k=>k.id===id);
  const get=id=>{const el=find(id);assert.ok(el,'missing '+id);return el;};
  const text=id=>get(id).all().map(el=>el.textContent||'').join('');
  const read=()=>x.store.getGuideDesk(a.account,a.context);
  const send=body=>x.store.guideDeskAction(a.account,body,a.context);
  const {account,scene,server}=a.profile();
  const state=structuredClone(a.profile());
  const parent={BoxScenes:{current:scene},BoxOnline:{ready:true,room:{server,scene}},
    BoxAPI:{getProfile:()=>state,adopt(v){Object.assign(state,v);},async request(path,opts){
      assert.equal(opts.adoptProfile,false);
      const b=opts.body&&structuredClone(opts.body);calls.push(b);
      assert.equal(path,b?'/api/guide-desk/action':'/api/guide-desk');assert.equal(opts.method,b?'POST':'GET');
      const data=structuredClone(b?send(b):read());
      return hook?hook(data,b):data;
    }},postMessage(data,origin){sent.push([structuredClone(data),origin]);},
    addEventListener(k,fn){events[k]=fn;},removeEventListener(k){delete events[k];}};
  const env={location:{origin:'http://127.0.0.1'},document:{createElement:n=>node(n),getElementById:find,
      addEventListener(k,fn){events[k]=fn;},removeEventListener(k){delete events[k];}},
    parent,crypto:{randomUUID},frameElement:{isConnected:true},addEventListener(k,fn){this[k]=fn;}};
  env.window=env;vm.runInNewContext(source,env);await settle();
  const press=async(...ids)=>{for(const id of ids){
    const el=get(id);assert.equal(el.disabled,false,id);el.click();await settle();
  }};
  return {x,a,find,get,read,send,press,env,parent,state,sent,calls,text,events,hook:fn=>hook=fn};
}

test('攻略团书桌 · 试写试炼场攻略，确认前不提交，错段回到原稿，可改选并存半页',async t=>{
  const {press,get,read,calls,text,find}=await setup(t);
  await press('join','since-2','time-0','skill-1','topic-course','compose');
  await press('part-3','part-1','review');
  assert.match(text('tip'),/三段/);assert.equal(find('apply'),undefined);
  await press('save');assert.equal(read().guides.state,'draft');assert.deepEqual(read().guides.form.order,[3,1]);
  await press('join','compose','part-0','review');
  assert.equal(calls.length,2);await press('apply');
  assert.match(text('tip'),/第1段/);assert.equal(get('part-3').attrs['aria-pressed'],'true');
  await press('part-3','part-0','part-3','part-0','review');
  assert.match(text('desk'),/六十个/);await press('apply');assert.equal(read().guides.state,'accepted');
  assert.deepEqual(read().guides.form.order,[1,3,0]);
  assert.equal(calls.filter(b=>b?.action==='claim').length,0);
  await press('drop','cancel','claim');assert.match(text('desk'),/背包/);
  await press('drop','clear');assert.equal(read().guides.form,null);assert.ok(find('bag'));
});

test('攻略团书桌 · 断线丢失报名或领奖回信，核对原单只入选一次且能打开背包',async t=>{
  const {press,hook,find,calls,state,read,sent}=await setup(t);
  const missed=new Set();
  hook((data,b)=>{if(b&&!missed.has(b.action)){missed.add(b.action);throw Error('没有收到');}return data;});
  await press('join','topic-pollen','compose','part-0','part-2','part-1','review','apply');
  assert.ok(find('retry'));assert.equal(find('claim'),undefined);
  await press('retry','claim');assert.ok(!state.inventory.caps.length);assert.equal(find('bag'),undefined);
  await press('retry','bag');
  assert.equal(calls.length,5);assert.deepEqual(calls[1],calls[2]);assert.deepEqual(calls[3],calls[4]);
  assert.equal(read().guides.version,2);assert.equal(state.inventory.caps[0][0],'10262');
  assert.deepEqual(sent,[[{type:'box-world:journey-go',rule:'guideDesk',destination:'10262',
    target:{account:state.account,server:state.server,scene:'book'}},'http://127.0.0.1']]);
});

test('攻略团书桌 · 自写稿检查、保留未存改动、预览、待审、撤回和清空',async t=>{
  const {press,find,calls,get,read,sent,text}=await setup(t);
  const fill=(id,v)=>{get(id).value=v;get(id).input();};
  await press('join','compose','own','review');assert.match(text('tip'),/标题/);
  fill('subject','试炼场');fill('body','先从小屋领蛋，孵出宝宝，比赛那天再去试炼场。');
  await press('exit','stay');assert.equal(get('subject').value,'试炼场');
  await press('review','edit');assert.match(get('body').value,/宝宝/);
  fill('body','先从小屋领蛋，孵出宝宝，电话１２３４５６７。');
  await press('review','apply');assert.match(text('tip'),/联系方式/);
  fill('body','先从小屋领蛋，孵出宝宝，比赛那天再去试炼场。');
  await press('review','apply');assert.equal(read().guides.state,'pending');
  assert.equal(find('claim'),undefined);assert.equal(find('join'),undefined);
  await press('reload','drop','clear');assert.equal(read().guides.form,null);
  await press('join','topic-course','exit','leave');
  assert.equal(sent[0][0].type,'box-world-close-game');assert.equal(calls.filter(b=>b?.action==='clear').length,1);
});

test('攻略团书桌 · 错角色、旧稿、冒领和无效回执不会写入角色或跳转',async t=>{
  const {press,state,hook,find,sent}=await setup(t);
  await press('join','compose','part-2','part-0','part-3','review');
  hook(data=>{data.guides.sample.text='另一份稿子';return data;});
  await press('apply');assert.equal(find('claim'),undefined);
  hook(d=>d);await press('retry');
  for(const [i,change]of [
    d=>d.profile.account='other',d=>d.guides.number++,d=>d.receipt.hat='10157',
    d=>d.guides.claim.version++,d=>d.profile.inventory.caps=[],d=>d.guides.form.order.reverse(),
    d=>d.guides.server++,d=>d.receipt.requestId='',d=>d.guides.topics.rush.parts.pop()
  ].entries()){
    hook(d=>{change(d);return d;});await press(i?'retry':'claim');
    assert.equal(find('bag'),undefined);assert.equal(state.inventory.caps.length,0);
  }
  hook(d=>d);await press('retry','visit');assert.equal(sent[0][0].destination,'rush');
  assert.equal(state.inventory.caps.length,1);
});

test('攻略团书桌 · 连接中断时不确认，关窗和退出后忽略迟到的领奖结果',async t=>{
  for(const stop of ['close','logout','scenechanged','profile']){
    const {press,state,hook,parent,env,events,find,calls}=await setup(t);
    await press('join','compose','part-2','part-0','part-3','review','apply');
    parent.BoxOnline.ready=false;await press('claim');assert.equal(calls.length,2);
    parent.BoxOnline.ready=true;
    let done;hook(data=>new Promise(ok=>{done=()=>ok(data);}));
    await press('claim');
    if(stop==='close')env.BoxGuideDesk.close();
    else{
      if(stop==='profile')state.account='other';if(stop==='scenechanged')parent.BoxScenes.current='home';
      events['box:'+stop]({type:'box:'+stop});
    }
    done();await settle();assert.equal(find('bag'),undefined);
    assert.equal(state.inventory.caps.length,0);assert.equal(Object.keys(events).length,0);
  }
});
