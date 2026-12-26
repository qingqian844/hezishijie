const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const script=readFileSync('public/legacy/canvas/moodnote/mask-topic.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
const start=Date.parse('2012-07-12T00:00:00+08:00'),day=86400000;
function node(tag,cls='',text=''){
 return {tag,className:cls,textContent:text,children:[],focus(){},setAttribute(k,v){this[k]=v;},
  append(...nodes){this.children.push(...nodes);},
  replaceChildren(...nodes){this.children=nodes;},
  list(){return [this,...this.children.flatMap(n=>n.list())];}};
}
async function setup(t,won=false){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),{tick,store,now}=x,at=time=>tick(time-now());
 at(start-1);const a=x.player('青梨','1');at(start);
 const {account,context}=a;
 const read=()=>store.getMaskTopic(account,context).maskTopic;
 if(won){
  for(let i=0;i<3;i++){
   at(start+i*day);
   const v=read();
   store.maskTopicAction(account,{owner:account,server:1,requestId:randomUUID(),confirmed:true,action:'post',
    period:start,version:v.version,publish:true,mode:'favorite',day:i+1,mask:'lubu',rival:null,reason:v.phrases.favorite[i]},context);
  }
  at(start+7*day);
 }
 const page=node('div'),notice=node('span'),adopted=[],calls=[],pending=[];
 let current=a.profile(),hook=null,delay=false,alive=true;
 const win={BoxAPI:{adopt:p=>{current=p;adopted.push(p);}}};
 vm.runInNewContext(script,{window:win});
 const app=win.BoxMaskTopic.create({page,notice,valid:()=>alive,nonce:randomUUID,make:node,
  button:(label,fn,cls)=>Object.assign(node('button',cls,label),{onclick:fn}),
  profile:()=>current,back:()=>{alive=false;app.close();},
  request(path,opt){
   assert.equal(opt.adoptProfile,false);
   const q=opt.body;calls.push(q);
   assert.equal(path,'/api/tuitui/masks'+(q?'/action':''));
   const data=q?store.maskTopicAction(account,q,context):store.getMaskTopic(account,context);
   if(delay)return new Promise(resolve=>pending.push(()=>resolve(data)));
   return hook?hook(data,q):data;
  }});
 const get=label=>page.list().find(e=>e.tag==='button'&&(e.textContent===label||e['aria-label']===label));
 const see=text=>assert.ok(page.list().some(e=>e.textContent.includes(text)),text);
 const click=async(...labels)=>{
  for(const label of labels){
   const b=get(label);assert.ok(b,label);assert.equal(!!b.disabled,false,label);b.onclick();await settle();
  }
 };
 const fill=text=>{const f=page.list().find(e=>e.tag==='textarea');f.value=text;f.oninput();};
 await app.open();
 return {a,read,at,app,calls,get,click,see,fill,notice,adopted,pending,delay:()=>delay=true,
  change:fn=>hook=fn,switch:()=>{current={...current,server:20};}};
}

test('面具推推页面 · 两种提问分开预览，取消和过期按钮不发推，自写稿看得到待审状态',async t=>{
 const {read,get,click,fill,see,calls}=await setup(t);
 await click('甄姬面具');assert.ok(get('预览推推').disabled);
 fill('我喜欢它的花朵。');await click('预览推推');
 const old=get('确认发送');await click('再想想','重选面具','新旧面具对战','塔层面具','百变小丑面具');
 old.onclick();assert.equal(calls.length,1);assert.equal(read().entries.length,0);
 assert.equal(get('大眼呆熊面具'),undefined);
 await click('六将名牌','吕布面具');see('百变小丑面具 对 吕布面具');
 fill('我想看看他们一起闯塔。');await click('预览推推','确认发送');
 see('待审核');assert.equal(read().days[0].pending,1);
 assert.equal(calls.at(-1).rival,'lubu');assert.equal(calls.at(-1).mask,'mask-tower-clown');
 await click('撤回','再想想','撤回','确认撤回');
 assert.equal(read().entries.length,0);assert.equal(read().days[0].pending,0);
});

test('面具推推页面 · 断线后换日，核对本人原稿，原日只记一次，不发第二条',async t=>{
 const {read,get,click,change,at,see,calls,notice}=await setup(t);
 const words=read().phrases.favorite[0];
 await click('黄忠面具',words,'预览推推');
 change(()=>{throw Error('回信中断');});
 await click('确认发送');see('还没确认结果');
 assert.equal(get('确认发送'),undefined);
 at(start+day);change(null);await click('核对原收据');
 assert.equal(calls[1],calls[2]);assert.equal(read().days[0].approved,1);assert.equal(read().days[1].approved,0);
 assert.match(notice.textContent,/原收据/);see('已通过');
 await click('发推推','黄忠面具',words,'预览推推','确认发送');
 see('已经发过');await click('返回修改');see('我最喜欢黄忠面具');
});

test('面具推推页面 · 领奖前核对金额、道具、余额和连续天数，错单不报喜，重试沿用一张收据',async t=>{
 for(const bad of ['coins','quantity','after','profile','days','request','owner','streak']){
  const {a,click,get,change,adopted,calls,see}=await setup(t,true);
  see('往期有奖可领');await click('查看奖励','去领往期奖','领取奖励','再想想','领取奖励');
  assert.equal(a.profile().coins,3000);
  change(data=>{
   if(bad==='coins')data.receipt.coins=600;
   if(bad==='quantity')data.receipt.quantity=40;
   if(bad==='after')data.receipt.ownedAfter--;
   if(bad==='profile')data.profile.coins++;
   if(bad==='days')data.maskTopic.days[2].approved=0;
   if(bad==='request')data.receipt.requestId=randomUUID();
   if(bad==='owner')data.maskTopic.account='other';
   if(bad==='streak')data.maskTopic.streak=1;
   return data;
  });
  await click('确认领取');assert.equal(adopted.length,0,bad);see('还没确认结果');
  assert.equal(a.profile().coins,3500);assert.equal(get('领取奖励'),undefined);
  change(null);await click('核对原收据');
  assert.equal(calls.at(-1),calls.at(-2));assert.equal(adopted.length,1);
  see('本期奖励已到账');see('魔法棒 0 → 20');assert.equal(adopted[0].coins,3500);
 }
});

test('面具推推页面 · 连按确认只提交一次，换站和关闭后迟到的回信不覆盖新窗口',async t=>{
 for(const move of ['station','close']){
  const {a,app,click,get,delay,pending,adopted,calls,switch:away}=await setup(t,true);
  await click('查看奖励','上一期','领取奖励');
  delay();const b=get('确认领取');b.onclick();b.onclick();
  assert.equal(pending.length,1);assert.equal(calls.filter(c=>c?.action==='claim').length,1);
  if(move==='station')away();else app.close();
  pending[0]();await settle();
  assert.equal(adopted.length,0);assert.equal(a.profile().coins,3500);
 }
});
