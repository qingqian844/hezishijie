import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import fixture from './helpers/tower-client-fixture.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

const source=readFileSync(new URL('../public/legacy/local-spirit-sundaes.js',import.meta.url),'utf8');
function shop(t){
 const x=sceneActivity(t),{store}=x;
 const a=x.player('巧克力','2'),{account,context}=a;
 const {document,Events,Element}=fixture.dom();
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 Element.prototype.focus=function(){document.activeElement=this;};
 const root=new Events(),calls=[],log=[];
 let profile=a.profile();
 Object.assign(root,{window:root,document,crypto:{randomUUID},AbortController,queueMicrotask,
  BoxScenes:{current:'2'},BoxGame:{stop(){},handbookAction:k=>log.push(k)},
  BoxInventory:{locateMedicine:id=>log.push(id)},
  BoxAPI:{getProfile:()=>profile,adopt:p=>{profile=p;},
   request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,root);
 const api=root.BoxSundaes;
 const read=()=>store.getSpiritSundaes(account,context);
 const click=selector=>{
  const button=document.querySelector(selector);assert.ok(button&&!button.disabled,selector);button.click();return button;
 };
 const reply=async(value=read())=>{calls.at(-1).resolve(value);await fixture.settle();};
 const result=()=>store.spiritSundaeAction(account,calls.at(-1).options.body,context);
 const get=s=>document.querySelector(s);
 const open=async()=>{assert.equal(api.open(),true);await reply();};
 return {api,calls,log,read,reply,result,get,click,open,root};
}
test('两种雪糕分别确认，错单不采纳，断线查收后无精灵也能定位公民背包',async t=>{
 const e=shop(t),{get,click,calls}=e;
 await e.open();assert.equal(e.api.open(),false);
 assert.match(get('.sundae-case').textContent,/又一喜慕丝.*70.*又一喜万花筒.*80/);
 click('.sundae-claim');click('.sundae-no');assert.equal(calls.length,1);
 click('.sundae-claim');const yes=click('.sundae-yes');yes.click();assert.equal(calls.length,2);
 const ok=e.result(),last=calls.at(-1);
 assert.equal(last.url,'/api/spirits/sundaes/action');
 assert.equal(last.options.body.id,'mousse');
 last.reject(new Error('offline'));await fixture.settle();
 assert.equal(get('.sundae-read').textContent,'查收原回执');
 for(const patch of [v=>v.receipt.cost=1,v=>v.receipt.id='kaleidoscope',v=>v.sundaes.items[0].stock++,
    v=>v.receipt.after=2,v=>v.receipt.requestId=randomUUID(),v=>v.sundaes.items[1].mp=999,
    v=>v.sundaes.items[0].claimed=false,v=>v.profile.scene='1']){
  click('.sundae-read');assert.deepEqual(calls.at(-1).options.body,last.options.body);
  const wrong=structuredClone(ok);patch(wrong);await e.reply(wrong);assert.equal(get('.sundae-bag'),null);
 }
 click('.sundae-read');await e.reply(e.result());
 assert.match(get('.sundae-note').textContent,/原领取记录.*又一喜慕丝/);
 click('.sundae-claim');click('.sundae-yes');await e.reply(e.result());
 assert.equal(get('.sundae-claim'),null);assert.deepEqual(e.read().sundaes.items.map(m=>m.stock),[1,1]);
 click('.sundae-bag');await fixture.settle();
 assert.equal(e.api.visible,false);assert.deepEqual(e.log,['inventory','mousse']);
});
test('离开乐园时撤销旧面板，其他房间不接收迟到回执',async t=>{
 const e=shop(t);await e.open();
 e.click('.sundae-claim');e.click('.sundae-yes');const genuine=e.result();
 e.root.BoxScenes.current='mirrorPark';e.root.emit('box:scenechanged');
 assert.ok(e.calls.at(-1).options.signal.aborted);await e.reply(genuine);
 assert.equal(e.api.visible,false);assert.equal(e.api.open(),false);assert.equal(e.get('.sundae-bag'),null);
 assert.deepEqual(e.log,[]);
});
