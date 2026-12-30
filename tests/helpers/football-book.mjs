import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';
export const needs=[['71000017',8],['71000023',8],['71000024',7]];
export const unlock={op:'unlock',confirmed:true,materials:needs};
export function footballBook(t){
  const x=sceneActivity(t),{store,db,player,tick}=x;
  const a=player('首发学员','1'),{account,context,profile}=a;
  const act=(body,ctx=context)=>store.professionAction(account,body,ctx);
  const state=()=>store.getProfessions(account).professions;
  const book=()=>state().debut;
  const body=(args,view=book())=>({action:'debut',owner:account,requestId:randomUUID(),ticket:view.ticket,...args});
  const run=args=>act(body(args));
  function course(n=6){
    for(let i=0;i<n;i++){
      const {session}=act({action:'start',courseId:'football-juggle'});
      tick(8000);
      act({action:'finish',sessionId:session.id});
    }
  }
  function edit(change){
    const p=profile();
    change(p);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
  }
  function supply(counts=[8,8,7]){
    edit(p=>{p.inventory.items=counts.flatMap((n,i)=>Array.from({length:n},()=>['旧材料',needs[i][0],3]));});
  }
  function practice(kind,index,choice){
    const s=run({op:'begin',kind}).professions.debut.active;
    assert.equal(s.kind,kind);assert.equal(s.index,index);assert.equal(s.choices.length,3);
    assert.ok(s.question);assert.equal(s.answer,undefined);assert.equal(s.readyAt-s.startedAt,8000);
    tick(8000);
    const r=run({op:'finish',sessionId:s.id,choice});
    assert.equal(r.receipt.result,'correct');return r;
  }
  function dribble(){
    run(unlock);
    [1,0,2].forEach((choice,index)=>practice('dribble',index,choice));
    assert.equal(book().dribbles,3);
  }
  return {...x,a,act,state,book,body,run,course,edit,supply,practice,dribble};
}
