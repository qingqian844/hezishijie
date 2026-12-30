import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../../server/store.mjs';
import {give,take} from '../../server/island-inventory.mjs';
import {RACE,exitStage} from '../../public/legacy/canvas/rafts/course.mjs';

const crab='12098';
const ask=(p,action,fields={})=>({owner:p.account,station:p.station,action,requestId:randomUUID(),...fields});
export function flotilla(t){
  const root=resolve('work/test-databases');
  mkdirSync(root,{recursive:true});
  const dir=mkdtempSync(join(root,'raft-turns-')),filename=join(dir,'pilot.sqlite');
  let time=Date.UTC(2026,11,30,5,0),serial=7861000,store;
  const actors=new Map(),now=()=>time,tick=ms=>time+=ms;
  function restart(){
    store?.close();
    store=createStore({filename,now,accountNumber:()=>String(++serial),
      getLiveActor:(account,{sessionId}={})=>{
        const who=actors.get(account);
        return sessionId&&sessionId!==who?.sessionId?null:who;
      },getPresence:account=>({...actors.get(account),online:actors.has(account),authenticated:actors.has(account)})});
  }
  restart();
  const db=new DatabaseSync(filename);
  t.after(()=>{db.close();store.close();rmSync(dir,{force:true,recursive:true});});
  function player(name,camp='konglong',equipment=[crab]){
    const {account}=store.createUser({name,passwordHash:'scrypt$test-only-raft-duel'});
    const context=store.createSession(account),profile=()=>store.getProfile(account);
    const p={account,context,camp,profile,station:1};
    p.live=(scene='beach',server=p.station)=>actors.set(account,{account,scene,server,sessionId:p.context.sessionId});
    p.go=(scene,server=1)=>{
      p.station=server;p.live(scene,server);
      store.savePosition(account,{scene,server,visitOwner:''});
    };
    p.equip=(item,remove=false)=>{
      const state=profile();(remove?take:give)(state.inventory.items,item);
      db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(state),account);
    };
    if(camp){p.go('stonehenge');store.worldBattleAction(account,{action:'camp-choose',camp,requestId:randomUUID()});}
    p.go('beach');
    for(const item of equipment)p.equip(item);
    p.read=()=>store.getRaftDuel(account,p.context);
    p.room=()=>p.read().duel.room;
    p.ask=(action,more={},turns=true)=>{
      const mode=turns?{mode:'turns'}:{};
      if(action==='create'||action==='join')return ask(p,action,{...mode,camp,...more});
      const r=p.room();
      return ask(p,action,{...mode,roomId:r.id,...action==='ready'?{lineup:r.lineup}:
        action==='leave'?{stage:exitStage(r.phase)}:{round:r.round},...more});
    };
    p.post=b=>store.raftDuelAction(account,b,p.context);
    p.doIt=(...args)=>p.post(p.ask(...args));
    p.row=(step=0)=>p.doIt('row',{step});
    p.aim=(angle=26,item=crab)=>p.doIt('aim',{angle,item});
    return p;
  }
  const sailors=[player('蓝风'),player('芦苇'),player('橙叶','tuzhu'),player('小浪','tuzhu')];
  function start(side=0,turns=true){
    const opener=sailors[2*side],roomId=opener.doIt('create',{},turns).receipt.roomId;
    for(const p of sailors)if(p!==opener)p.doIt('join',{roomId},turns);
    for(const p of sailors)p.doIt('ready',{},turns);
    return roomId;
  }
  function sail(){
    tick(RACE.countdown);
    return sailors.map(p=>p.room())[0];
  }
  return {sailors,start,sail,actors,db,now,tick,restart,get store(){return store;}};
}
