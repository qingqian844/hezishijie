import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';
import {createStore} from '../../server/store.mjs';

export function potionGame(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
  const {store,actors,db}=x,p=x.player('追踪黑影','3'),id=p.account;
  const read=()=>store.getSummer(id,p.context);
  const page=key=>read().summer.books[key];
  const act=(body,ctx=p.context)=>store.summerAction(id,body,ctx);
  const count=()=>db.prepare('SELECT count(*) AS n FROM summer_receipts WHERE account=?').get(id).n;
  const order=(story,action,choice)=>({story,action,ticket:page(story).ticket,requestId:randomUUID(),
    ...(choice===undefined?{}:Number.isInteger(choice)?{facet:choice}:{answer:choice})});
  function step(story,action,choice){
    const request=order(story,action,choice),r=act(request),b=r.summer.books[story];
    assert.equal(r.replayed,false);
    assert.deepEqual(r.receipt,{...request,account:id,scene:r.summer.scene,server:r.summer.server,
      step:b.step,marks:b.marks,changed:true,after:b.ticket,createdAt:x.now()});
    assert.deepEqual(b.last,r.receipt);
    assert.deepEqual(r.profile.summerStories[story],{step:b.step,marks:b.marks});
    assert.notEqual(r.receipt.ticket,b.ticket);
    return r;
  }
  function reopened(){
    const next=createStore({filename:x.filename,now:x.now,
      getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
    try{return next.getSummer(id,p.context);}finally{next.close();}
  }
  function shadow(){
    p.visit('3');step('shadow','louis','boost');step('shadow','follow','east');
    p.visit('4');step('shadow','ask',0);step('shadow','ask',1);step('shadow','decide','pier');
    p.visit('matou');for(const n of [2,0,1])step('shadow','trace',n);
    return step('shadow','watch','potion');
  }
  function tiny(){
    p.visit('4');step('tiny','mino');step('tiny','inspect','tiny');step('tiny','carry','green');
    p.visit('oasis');step('tiny','trial','guard');step('tiny','trial','strike');
    return step('tiny','aid','potion');
  }
  return {...x,id,p,read,page,act,step,count,order,reopened,shadow,tiny,pause:on=>paused=on};
}
