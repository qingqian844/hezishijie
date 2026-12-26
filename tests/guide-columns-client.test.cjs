const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),vm=require('node:vm'),{readFileSync}=require('node:fs');
const source=readFileSync('public/legacy/canvas/guide-desk.js','utf8');
const col=readFileSync('public/legacy/canvas/guide-columns.js','utf8');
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
  const {reviewColumn}=await import('../scripts/review-guide-columns.mjs');
  const review=cmd=>reviewColumn(x.filename,cmd,reviewColumn(x.filename,'list'),undefined,x.now);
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
      if(path==='/api/guide-columns/action'){
        assert.equal(opts.method,'POST');
        const result=structuredClone(x.store.guideColumnAction(a.account,b,a.context));
        return hook?hook(result,b):result;
      }
      assert.equal(path,b?'/api/guide-desk/action':'/api/guide-desk');assert.equal(opts.method,b?'POST':'GET');
      const data=structuredClone(b?send(b):read());
      return hook?hook(data,b):data;
    }},postMessage(data,origin){sent.push([structuredClone(data),origin]);},
    addEventListener(k,fn){events[k]=fn;},removeEventListener(k){delete events[k];}};
  const env={location:{origin:'http://127.0.0.1'},document:{createElement:n=>node(n),getElementById:find,
      addEventListener(k,fn){events[k]=fn;},removeEventListener(k){delete events[k];}},
    parent,crypto:{randomUUID},frameElement:{isConnected:true},addEventListener(k,fn){this[k]=fn;}};
  env.window=env;vm.runInNewContext(col,env);vm.runInNewContext(source,env);await settle();
  const press=async(...ids)=>{for(const id of ids){
    const el=get(id);assert.equal(el.disabled,false,id);el.click();await settle();
  }};
  const fill=(title,body)=>{
    for(const [k,v]of [['title',title],['text',body]]){
      const n=get('article-'+k);n.value=v;n.input();
    }
  };
  const join=()=>press('join','compose','part-2','part-0','part-3','review','apply','columns');
  const write=async (n='一')=>{
    await press('write','theme-course');
    fill('第'+n+'次闯关','比赛日先带精灵过前两关，再去打第三关。第'+n+'次闯关。');await press('preview','post');
  };
  return {x,a,review,fill,join,write,find,get,read,send,press,env,parent,state,sent,calls,text,events,hook:fn=>hook=fn};
}

test('攻略专栏页面 · 新人只读，入团后才写。预览、撤回、退回与重新署名',async t=>{
  const {press,join,write,review,find,get,text,fill,calls}=await setup(t);
  await press('columns');assert.match(text('desk'),/还没有/);assert.equal(find('write'),undefined);
  await press('to-desk');await join();await press('write','theme-pollen');
  fill('蝴蝶之家','字少');await press('preview');assert.ok(find('article-text'));
  fill('蝴蝶之家','先放飞蝴蝶，等采集结束，再到自家农场收花粉。');await press('preview');
  assert.match(text('desk'),/作者　桐花/);assert.ok(!calls.some(q=>q?.action==='submit'));
  await press('revise','preview','post');assert.equal(find('write'),undefined);
  assert.match(text('desk'),/待审/);
  await press('article-0','pull','cancel','pull','confirm');assert.match(text('desk'),/已撤回/);
  await write();review('reject');await press('again');assert.match(text('desk'),/已退回/);
  await write('二');review('approve');await press('col-all','article-0');
  assert.match(text('desk'),/第二次闯关/);assert.match(text('desk'),/桐花/);
  assert.equal(find('pay'),undefined);assert.equal(find('pull'),undefined);
  await press('col-mine','article-0');assert.equal(find('pay'),undefined);assert.ok(get('pull'));
});

test('攻略专栏页面 · 断线核对投稿、稿酬和撤稿。核对后定位背包，不消耗道具',async t=>{
  const {press,join,write,state,review,hook,sent,calls,text,find}=await setup(t);
  await join();const missed=new Set();
  hook((d,q)=>{if(q.action!=='read'&&!missed.has(q.action)){missed.add(q.action);throw Error('断开');}return d;});
  await write();await press('retry-column');assert.match(text('desk'),/待审/);
  review('excellent');await press('col-best','article-0','watch');assert.equal(sent[0][0].destination,'course');
  await press('col-mine','article-0','pay','confirm');assert.equal(state.coins,3000);
  assert.equal(find('show-prop'),undefined);await press('retry-column');assert.equal(state.coins,6000);
  assert.equal(state.inventory.items.at(-1)[3],2);assert.match(text('desk'),/3,000 → 6,000/);
  await press('show-prop');assert.equal(sent[1][0].destination,'partyBomb');
  await press('mailbox','article-0','pull','confirm','retry-column','article-0');
  assert.equal(find('pull'),undefined);assert.equal(find('pay'),undefined);
  assert.match(text('desk'),/已领/);assert.doesNotMatch(text('desk'),/第一次闯关/);
  for(const action of ['submit','claim','withdraw']){
    const rows=calls.filter(b=>b?.action===action);assert.equal(rows.length,2);
    assert.deepEqual(rows[0],rows[1]);
  }
});

test('攻略专栏页面 · 翻页与撤稿从最新进度重算，关窗时提醒未交的文字',async t=>{
  const {press,join,write,review,find,fill,get,sent,text}=await setup(t);
  await join();
  for(const n of ['一','二','三','四']){
    await write(n);review('excellent');await press('again');
  }
  await press('later');assert.ok(find('earlier'));assert.match(text('desk'),/第一次闯关/);
  await press('article-0','pay','confirm','mailbox');assert.match(text('title'),/2 \/ 2/);
  await press('col-all','later','article-0');assert.match(text('desk'),/第一次闯关/);
  await press('col-mine','article-0','pull','confirm','col-all');assert.equal(find('later'),undefined);
  await press('write');fill('伴我闯关','我想把这次闯关的过程写成一篇攻略。');
  await press('quit','stay-here');assert.equal(get('article-title').value,'伴我闯关');
  await press('exit','discard');assert.equal(sent[0][0].type,'box-world-close-game');
});

test('攻略专栏页面 · 错误的署名、稿箱与稿酬数据不能接管背包，离开后忽略迟到回信',async t=>{
  const {press,join,write,review,find,hook,state,env}=await setup(t);
  await join();await write();review('excellent');await press('again','article-0','pay');
  const cases=[d=>d.profile.account='other',d=>d.receipt.work='x',d=>d.receipt.after++,
    d=>d.receipt.item='other',d=>d.receipt.quantity=1,d=>d.profile.inventory.items=[],
    d=>d.columns.works[0].claim.before++,d=>d.columns.works[0].byline='',
    d=>d.columns.server++,d=>d.columns.version=0,d=>d.columns.unclaimed=7,d=>d.replayed=1];
  for(const [i,change]of cases.entries()){
    hook(d=>{change(d);return d;});await press(i?'retry-column':'confirm');
    assert.equal(state.coins,3000);assert.equal(find('show-prop'),undefined);
  }
  let late;hook(d=>new Promise(done=>{late=()=>done(d);}));
  await press('retry-column');env.BoxGuideDesk.close();late();await settle();assert.equal(state.coins,3000);
});

test('攻略专栏页面 · 目录打开以后作者撤回或改名，点旧标题先重读，不能读到旧署名和旧文',async t=>{
  const {press,join,write,review,x,a,find,text}=await setup(t);
  await join();await write();review('excellent');await press('col-best');
  assert.match(text('desk'),/桐花/);
  x.db.prepare("UPDATE users SET profile=json_set(profile,'$.name','船长') WHERE account=?").run(a.account);
  await press('article-0');assert.match(text('tip'),/有变化/);
  assert.doesNotMatch(text('desk'),/桐花/);assert.match(text('desk'),/原作者已改名/);
  const work=x.db.prepare('SELECT id FROM guide_articles').get().id;
  x.store.guideColumnAction(a.account,{owner:a.account,server:1,scene:'book',version:2,action:'withdraw',
    confirmed:true,work,requestId:randomUUID()},a.context);
  await press('article-0');assert.equal(find('article-0'),undefined);
  assert.doesNotMatch(text('desk'),/第一次闯关/);
});
