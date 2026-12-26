import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {createStore} from '../../server/store.mjs';
export function kuntaFixture(t){
 const folder=mkdtempSync(join(tmpdir(),'box-kunta-')),filename=join(folder,'isolated.sqlite');let time=2000000000000,serial=0,account=8760000,world,db;
 const presence=new Map(),open=()=>{world=createStore({filename,now:()=>time,accountNumber:()=>String(++account),getPresence:a=>presence.get(a)||{online:false,authenticated:false}});db=new DatabaseSync(filename);};
 let closed=false;
 function close(){
  if(closed)return;
  closed=true;
  try{if(db?.isOpen)db.close();}
  finally{
   try{world?.close();}
   finally{
    const target=resolve(folder);
    assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-kunta-'));
    rmSync(target,{recursive:true,force:true});
   }
  }
 }
 t.after(close);open();
 const id=()=>`kunta-fixture-${++serial}`;
 function scene(a,scene='midao'){world.savePosition(a,{scene,server:1});presence.set(a,{online:true,authenticated:true,scene,server:1});}
 const user=name=>{const a=world.createUser({name:name||'昆塔测试',passwordHash:'scrypt$test-only-unused-fixture-hash'}).account;scene(a);return a;};
 const act=(a,body)=>world.kuntaAction(a,{requestId:id(),...body});
 const revision=a=>world.getKunta(a).kunta?.revision??0;
 function enroll(a){world.yinweiMissionAction(a,{action:'guard',missionId:1});return act(a,{action:'enroll',expectedRevision:revision(a)});}
 function fight(a){let value=act(a,{action:'startPractice',expectedRevision:revision(a)});while(value.kunta.practice.status==='active'){const b=value.kunta.practice;time+=401;value=act(a,{action:'turn',battleId:b.id,turn:b.turn,move:'attack'});}return value;}
 function missionFight(a){let result=world.yinweiMissionAction(a,{action:'startBattle',missionId:1,weapon:'bamboo',requestId:id()});while(result.yinweiMissions.battle.status==='active'){const b=result.yinweiMissions.battle;time+=401;result=world.yinweiMissionAction(a,{action:'turn',battleId:b.battleId,turn:b.turn,move:'attack',requestId:id()});}return result;}
 function friends(a,b){const r=world.requestFriend(a,b).request;world.respondFriend(b,r.id,'accept');}
 const duel=(a,body)=>world.yinweiDuelAction(a,{requestId:id(),...body});
 function start(a,b,mode='kunta'){const r=duel(a,{action:'invite',target:b,...(mode==='kunta'?{combatMode:mode}:{})}).duel;const accepted=duel(b,{action:'accept',duelId:r.id}).duel;time=accepted.startsAt;return accepted;}
 function input(a,id,values={}){const d=world.getYinweiDuels(a).yinweiDuels.current,f=d.fighters.find(v=>v.account===a);return duel(a,{action:'input',duelId:id,sequence:f.lastInputSequence+1,input:{horizontal:0,jump:false,attack:false,skill:null,...values}});}
 const count=table=>{assert.ok(['kunta_state','kunta_items','kunta_events','kunta_actions','kunta_practices','yinwei_practice_completions','yinwei_chapter_completions','yinwei_duel_completions','yinwei_duel_locks'].includes(table));return db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;};
 return {[Symbol.dispose]:close,get world(){return world;},get db(){return db;},user,scene,act,enroll,fight,missionFight,friends,duel,start,input,count,id,revision,presence,advance:ms=>time+=ms,now:()=>time,reopen(){db.close();world.close();open();}};
}
