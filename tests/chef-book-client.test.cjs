const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {DatabaseSync}=require('node:sqlite');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-professions.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const copy=v=>JSON.parse(JSON.stringify(v));

// Small DOM, real profession catalog and validation. Hold each response until the test releases it.
async function stage(t){
  const {createProfessionStore}=await import('../server/profession-store.mjs');
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec("CREATE TABLE users(account TEXT PRIMARY KEY); INSERT INTO users VALUES('7010001'),('7010002')");
  const now=()=>Date.UTC(2026,11,21,8),who=account=>({account,name:'小厨师',server:1,scene:'1',coins:65,revision:1,inventory:{caps:[],items:[]}});
  let me=who('7010001');
  const store=createProfessionStore({db,now,one:(sql,...args)=>db.prepare(sql).get(...args),run:(sql,...args)=>db.prepare(sql).run(...args),
    transaction:fn=>fn(),requireProfile:who,persist:()=>assert.fail('不应写角色资料')});
  const get=()=>store.getProfessions(me.account),calls=[],walls=[],events={};
  const descendants=node=>node.children.flatMap(n=>[n,...descendants(n)]);
  class Element{
    constructor(tag){Object.assign(this,{tag,children:[],dataset:{},style:{},attrs:{},className:'',text:'',disabled:false,events:{}});}
    get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
    set textContent(s){this.replaceChildren();this.text=String(s);}
    append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
    replaceChildren(...nodes){this.text='';this.children=[];this.append(...nodes);}
    contains(n){return this===n||descendants(this).includes(n);}
    remove(){this.parent.children=this.parent.children.filter(n=>n!==this);}
    get isConnected(){return body.contains(this);}
    setAttribute(k,v){this.attrs[k]=String(v);}
    getAttribute(k){return this.attrs[k]??null;}
    focus(){doc.activeElement=this;}
    addEventListener(type,fn){this.events[type]=fn;}
    click(){if(!this.disabled)this.events.click?.();}
    querySelectorAll(q){return descendants(this).filter(n=>q.split(',').some(s=>s.startsWith('.')?
      n.className.split(' ').includes(s.slice(1)):n.tag===s||!n.disabled&&s===n.tag+':not(:disabled)'));}
    querySelector(s){return this.querySelectorAll(s)[0]??null;}
  }
  const body=new Element('body'),doc={body,activeElement:body,createElement:t=>new Element(t),querySelector:q=>body.querySelector(q)};
  const win={document:doc,performance:{now:()=>0},setInterval(){return 1;},clearInterval(){},addEventListener(k,fn){events[k]=fn;},
    BoxGame:{openMedals:page=>walls.push(page)},BoxAPI:{getProfile:()=>me,adopt:p=>(me=p),request(url,options){
      if(url==='/api/professions/catalog')return Promise.resolve(store.professionCatalog());
      return new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}));
    }}};
  win.window=win;vm.runInNewContext(source,win);
  const api=win.BoxProfessions,last=()=>calls.at(-1),find=s=>doc.querySelector('.prof-book-'+s);
  const button=label=>body.querySelectorAll('button').find(n=>n.getAttribute('aria-label')===label);
  const tap=(...labels)=>{for(const label of labels){const b=button(label);assert.ok(b&&!b.disabled,label+' 应可点');b.click();}};
  const open=async(data=get())=>{
    const job=api.open('chef');await settle();assert.equal(last().url,'/api/professions');
    last().resolve(copy(data));await job;
  };
  const answer=()=>store.professionAction(me.account,copy(last().options.body));
  const learn=async(skill,steps)=>{
    const send=button('完成练习'),start=calls.length;
    tap('完成练习');send.click();assert.equal(calls.length,start+1);
    const request=last();assert.equal(request.url,'/api/professions/action');
    assert.deepEqual(copy(request.options),{method:'POST',adoptProfile:false,body:{action:'chefPractice',skill,steps}});
    assert.ok(button('职业勋章').disabled);assert.ok(button('返回厨师页').disabled);
    assert.equal(await api.refresh(),null);assert.equal(last(),request);
    request.resolve(answer());await settle();send.click();
    assert.equal(calls.length,start+1);assert.equal(find('stamp').textContent,'已学会');
  };
  return {api,get,open,find,button,tap,calls,walls,learn,answer,last,doc,events,
    swap(){me=who('7010002');events['box:profile']({detail:me});},
    move(){me={...me,server:2};events['box:profile']({detail:me});},profile:()=>me};
}

test('食神奶奶宝典 · 旧职业数据与其他职业不加入口，保留厨师原课、职业帽和活力',async t=>{
  const e=await stage(t),old=e.get();delete old.professions.chefBook;
  await e.open(old);assert.equal(e.find('launch'),null);assert.ok(e.button('学习为何要吃饭'));
  for(const completed of [['wash','wash'],['hat'],['cut','diet'],null]){
    await e.api.close();const data=e.get();data.professions.chefBook={completed};
    await e.open(data);assert.equal(e.find('launch'),null);
  }
  await e.api.close();await e.open();assert.equal(e.find('launch').textContent,'食神奶奶宝典0 / 4');
  assert.equal(e.doc.querySelector('.prof-skill-list').children.length,3);
  assert.ok(e.button('查看妙手小厨师职业帽'));assert.ok(e.button('查看公民活力和状态'));
  e.tap('食神奶奶宝典');assert.equal(e.doc.body.querySelectorAll('.prof-book-tab').length,4);
  assert.match(e.doc.body.textContent,/本机练法/);assert.match(e.doc.body.textContent,/五谷丰登勋章/);
  e.tap('返回厨师页');assert.equal(e.doc.activeElement,e.find('launch'));
  e.tap('返回职业总览','游戏达人');assert.equal(e.find('launch'),null);assert.ok(e.button('学习五子连珠'));
  assert.ok(e.calls.every(r=>r.url==='/api/professions'));assert.deepEqual(e.walls,[]);
});

test('食神奶奶宝典 · 自由换页、错选更正、四种实操、单次保存，重练不重发，职业勋章只跳转',async t=>{
  const e=await stage(t),start=e.get();
  await e.open();e.tap('食神奶奶宝典','可乐');
  assert.match(e.find('note').textContent,/菜单/);assert.equal(e.button('完成练习').disabled,true);
  const rice=e.button('米饭');rice.click();rice.click();
  assert.ok(e.button('米饭').disabled);assert.match(e.find('heading').textContent,/1 \/ 3/);
  e.tap('洗碗','晾干');assert.match(e.find('note').textContent,/倒掉残渣/);
  e.tap('倒掉残渣','冲净');assert.match(e.find('note').textContent,/初冲/);assert.ok(e.button('完成练习').disabled);
  e.tap('五谷杂粮','苹果','红豆','盐');assert.match(e.find('note').textContent,/不入粮仓/);
  e.tap('切菜','第2条刻线');
  const board=e.find('board');board.events.click({target:board});
  assert.match(e.find('note').textContent,/虚线/);assert.match(e.find('heading').textContent,/1 \/ 4/);
  e.tap('第4条刻线','重新开始');assert.match(e.find('heading').textContent,/0 \/ 4/);
  e.tap('第3条刻线','第1条刻线','第4条刻线','第2条刻线');
  assert.equal(e.calls.length,1);
  await e.learn('cut',['3','1','4','2']);assert.match(e.find('note').textContent,/小李飞刀/);
  e.tap('再练一次','第4条刻线','第2条刻线','第1条刻线','第3条刻线');
  assert.match(e.find('note').textContent,/重练完成/);assert.ok(!e.button('完成练习'));assert.equal(e.calls.length,2);
  e.tap('五谷杂粮','玉米','小米','大米','小麦');
  await e.learn('grain',['bean','corn','millet','rice','wheat']);assert.match(e.find('note').textContent,/五谷丰登/);
  e.tap('洗碗','初冲','刷洗','冲净','晾干');
  await e.learn('wash',['scrape','rinse','scrub','flush','dry']);assert.match(e.find('note').textContent,/洗碗高手/);
  e.tap('不偏食','青菜','鲫鱼');await e.learn('diet',['rice','greens','fish']);
  assert.match(e.find('note').textContent,/手动领取/);assert.match(e.find('head').textContent,/学会 4 \/ 4/);
  const end=e.get();assert.deepEqual(end.professions.chefBook.completed,['diet','wash','cut','grain']);
  end.professions.chefBook.completed=[];assert.deepEqual(end,start);
  e.tap('返回厨师页');assert.match(e.find('launch').textContent,/4 \/ 4/);assert.ok(e.button('学习为何要吃饭'));
  assert.deepEqual(e.walls,[]);e.tap('食神奶奶宝典','职业勋章');
  assert.equal(e.api.visible,false);assert.deepEqual(e.walls,['chefBook']);assert.equal(e.calls.length,5);
});

test('食神奶奶宝典 · 丢单只读核对，未入账保留原步骤，重试须手动，已入账不覆盖新余额',async t=>{
  const e=await stage(t);await e.open();e.tap('食神奶奶宝典','鲫鱼','青菜','米饭','完成练习');
  const first=e.last();first.reject(Error('断线'));await settle();
  assert.equal(e.calls.length,2);assert.ok(e.button('重新开始').disabled);
  e.tap('核对进度');assert.equal(e.last().url,'/api/professions');assert.equal(e.last().options.body,undefined);
  e.last().resolve(e.get());await settle();assert.match(e.find('note').textContent,/还没查到/);assert.equal(e.calls.length,3);
  e.tap('完成练习');assert.deepEqual(e.last().options.body,first.options.body);e.answer();
  e.last().reject(Error('回执丢失'));await settle();e.tap('核对进度');
  const result=e.get();result.profile.coins=0;e.last().resolve(result);await settle();
  assert.equal(e.profile().coins,65);assert.equal(e.find('stamp').textContent,'已学会');
  assert.deepEqual(e.calls.map(r=>r.options.method||'GET'),['GET','POST','GET','POST','GET']);
});

test('食神奶奶宝典 · 乱序、串号和错项回执不记完成，重新进入按服务端已学记录展示',async t=>{
  const e=await stage(t);await e.open();e.tap('食神奶奶宝典','青菜','米饭','鲫鱼','完成练习');
  const right=e.answer(),wrong=copy(right);wrong.professions.chefBook.completed=['wash'];
  e.last().resolve(wrong);await settle();
  for(const bad of [d=>d.profile.account='7010002',d=>d.professions.owner.account='7010002',
      d=>d.professions.chefBook.completed=['wash','diet'],d=>d.professions.chefBook.completed=['diet','diet']]){
    assert.equal(e.find('stamp'),null);e.tap('核对进度');const data=e.get();bad(data);e.last().resolve(data);await settle();
  }
  assert.equal(e.find('stamp'),null);e.tap('关闭职业窗口');await e.open();
  assert.match(e.find('launch').textContent,/1 \/ 4/);
  e.tap('食神奶奶宝典');assert.match(e.find('heading').textContent,/洗碗/);e.tap('不偏食');
  assert.ok(e.find('stamp'));assert.ok(!e.button('完成练习'));assert.equal(e.calls.filter(r=>r.options.body).length,1);
});

test('食神奶奶宝典 · 等待中可关闭，换场换人或换站后迟到的回执不能写到新窗口',async t=>{
  const e=await stage(t);
  for(const leave of [()=>e.tap('关闭职业窗口'),()=>e.events['box:scenechanged'](),e.move,e.swap]){
    await e.open();e.tap('食神奶奶宝典','米饭','青菜','鲫鱼','完成练习');
    const pending=e.last(),receipt={...e.get(),replayed:false};receipt.professions.chefBook.completed=['diet'];
    leave();assert.equal(e.api.visible,false);await e.open();e.tap('食神奶奶宝典','切菜','第1条刻线');
    pending.resolve(receipt);await settle();assert.equal(e.api.visible,true);
    assert.match(e.find('head').textContent,/0 \/ 4/);assert.match(e.find('heading').textContent,/1 \/ 4/);
    assert.equal(e.profile().account,e.get().professions.owner.account);await e.api.close();
  }
});

test('食神奶奶宝典 · 没活力也能学，迟到的首单与手动重试只算一次，重读可消除待核对',async t=>{
  const e=await stage(t),state=e.get();state.professions.vitality.value=0;
  await e.open(state);e.tap('食神奶奶宝典','青菜','鲫鱼','米饭','完成练习');
  e.last().reject(Error('超时'));await settle();e.tap('核对进度');e.last().resolve(e.get());await settle();
  e.tap('完成练习');
  assert.equal(e.answer().replayed,false);
  const again=e.answer();assert.equal(again.replayed,true);e.last().resolve(again);await settle();
  assert.match(e.find('head').textContent,/学会 1 \/ 4/);
  e.tap('切菜','第1条刻线','第2条刻线','第3条刻线','第4条刻线','完成练习');
  e.answer();e.last().reject(Error('掉线'));await settle();assert.ok(e.button('核对进度'));
  const read=e.api.refresh();await settle();e.last().resolve(e.get());await read;
  assert.match(e.find('head').textContent,/学会 2 \/ 4/);assert.match(e.find('note').textContent,/小李飞刀/);
  assert.ok(!e.button('核对进度'));assert.equal(e.button('再练一次').disabled,false);
  assert.equal(e.calls.filter(r=>r.options.body).length,3);
});
