import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../../server/store.mjs';
import {createApi} from '../../server/api.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../../server/mission-catalog.mjs';
import {once} from 'node:events';
import {createServer} from 'node:http';

export function sceneActivity(t,options={}){
  const dir=resolve('work/test-databases');mkdirSync(dir,{recursive:true});
  const tmp=mkdtempSync(join(dir,'activity-')),filename=join(tmp,'box.sqlite');
  let serial=7512406,clock=Date.parse('2026-12-10T03:00:00Z');
  const actors=new Map(),now=()=>clock;
  const store=createStore({...options,filename,now,accountNumber:()=>String(++serial),
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
  const db=new DatabaseSync(filename);
  // 多组日期共用一个 test 时，允许 using 在每次循环结束就释放这份隔离存档。
  let closed=false;
  function close(){
    if(closed)return;
    closed=true;
    db.close();store.close();
    assert.ok(resolve(tmp).startsWith(dir+sep));rmSync(tmp,{recursive:true,force:true});
  }
  t.after(close);
  function player(name='阿木学徒',scene='paintingRoom',channel='paint'){
    const {account}=store.createUser({name,passwordHash:'scrypt$isolated-studio-check'});
    const context=store.createSession(account);
    const profile=()=>store.getProfile(account);
    const visit=(next,server=1)=>{
      actors.set(account,{account,scene:next,server,sessionId:context.sessionId});
      return store.savePosition(account,{scene:next,server,visitOwner:''});
    };
    visit(scene);
    function mission(id,index){
      const item=MISSIONS.find(row=>row.id===id),p=profile();
      p.citizen={xp:CITIZEN_LEVEL_XP[item.level-1],honor:0};
      db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
      const data={version:1,activeId:id,step:index,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,MISSIONS.indexOf(item)).map(row=>row.id),acceptedAt:clock,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
      db.prepare('INSERT OR REPLACE INTO mission_progress VALUES(?,?,?)').run(account,JSON.stringify(data),clock);
    }
    const read=()=>store.getStudio(account,channel,context);
    const act=body=>store.studioAction(account,channel,body,context);
    const mine=()=>act({action:'list',page:1,mine:true}).works;
    const view=id=>act({action:'view',id});
    const withdraw=id=>act({action:'withdraw',id});
    const progress=()=>store.getMissions(account).missions.active;
    return {account,context,visit,profile,read,act,mine,view,withdraw,mission,progress};
  }
  return {[Symbol.dispose]:close,store,db,tmp,filename,now,actors,player,tick:(ms=1)=>clock+=ms};
}

export async function listenActivity(server){
  // The test host can hand out ports reserved by fetch (e.g. 10080).
  // Discard only those listeners, before sending any requests.
  const blocked=new Set([2049,3659,4045,4190,5060,5061,6000,6566,6665,6666,6667,6668,6669,6697,10080]);
  for(let attempt=0;attempt<6;attempt++){
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const {port}=server.address();
    if(port>1024&&!blocked.has(port))return;
    await new Promise(done=>server.close(done));
  }
  throw Error('No loopback port suitable for HTTP fetch');
}

export async function activityApi(t,x,options={}){
  const api=createApi({store:x.store,now:x.now,rateLimits:false,...options});
  const server=createServer((req,res)=>api(req,res));
  await listenActivity(server);
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port;
  return async function request(player,path,body,site=origin){
    const response=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{
      ...(player?{Cookie:'box_session='+player.context.token}:{}),Origin:site,'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined});
    return {...await response.json(),status:response.status};
  };
}
