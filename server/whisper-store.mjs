import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {propUnits} from './magic-catalog.mjs';
import {levels,course,replay} from '../public/legacy/canvas/whisper/training.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'WHISPER_'+code,message);};
const guardIds=['10193','10194'],uniforms=new Map([['10066','密语行动'],['10193','红卫队帽'],['10194','蓝卫队帽']]);
const issued=row=>guardIds.includes(row?.[0])&&row[4]==='whisper-rental-v1';
const bad=()=>fail('INPUT','请按行动地图上的说明训练。',400);
const owns=(p,id)=>p.inventory.items.some(r=>Array.isArray(r)&&String(r[1])===id&&propUnits(r)>0);
const seal=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
const valid=(v,re)=>typeof v==='string'&&re.test(v);

function intent(body){
  if(!body||Array.isArray(body))bad();
  const {requestId,action,ticket,moves,id,code,hatId,previous,version}=body;
  const n=Object.keys(body).length;
  if(!valid(requestId,/^[a-zA-Z0-9_-]{12,80}$/)||!valid(ticket,/^[a-f0-9]{32}$/))bad();
  const copy={action,requestId,ticket};
  if(action==='gear'&&n===6&&(hatId===''||uniforms.has(hatId))&&
    (previous===''||guardIds.includes(previous))&&Number.isSafeInteger(version)&&version>=0)
    return {...copy,hatId,previous,version};
  if(action==='map'&&n===3)return copy;
  if(action==='unlock'&&n===4&&valid(code,/^[1-9]{3}$/))return {...copy,code};
  if(action==='solve'&&n===5&&course(id)&&valid(moves,/^[udlr]{1,64}$/))return {...copy,id,moves};
  bad();
}
function add(profile,name,id){
  if(owns(profile,id))return false;
  if(profile.inventory.items.length>=500)fail('FULL','道具背包满了，整理后可以回来继续。');
  profile.inventory.items.push([name,id,3]);
  return true;
}

export function createWhisperStore({db,one,run,requireProfile,getLiveActor,persist,transaction,isReserved,isHatReserved,now}){
  // Only the map, three completed routes and the first unlock are persisted.
  // Unlocking is permanent even if the prize has been sold in 火焰山.
  db.exec(`CREATE TABLE IF NOT EXISTS whisper_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    step TEXT NOT NULL CHECK(step IN ('map','206','303','704','unlock')),
    request_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,step), UNIQUE(account,request_id)
  ) STRICT`);
  // The current issue slip is enough: old versions cannot renew a returned cap.
  db.exec(`CREATE TABLE IF NOT EXISTS whisper_locker(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK(version>0), request_id TEXT NOT NULL,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)), claimed INTEGER NOT NULL CHECK(claimed IN (0,1))
  ) STRICT`);
  const current=db.prepare('SELECT * FROM whisper_locker WHERE account=?');
  const change=db.prepare(`INSERT INTO whisper_locker VALUES(?,?,?,?,?)
    ON CONFLICT(account) DO UPDATE SET version=excluded.version,request_id=excluded.request_id,
      receipt=excluded.receipt,claimed=excluded.claimed`);
  function locker(profile,unlocked){
    const {account,inventory:{caps}}=profile;
    const slip=current.get(account),row=caps.find(issued);
    const owned=[...uniforms.keys()].filter(id=>caps.some(c=>String(c[0])===id&&!issued(c)));
    const special=owned.includes('10066')?'owned':slip?.claimed?'claimed':unlocked?'ready':'locked';
    return {owned,special,version:slip?.version||0,lease:row?{id:row[0],expiresAt:row[3]}:null};
  }
  function gearAction(profile,gear,input){
    const {hatId,previous,version}=input,{account,inventory:{caps}}=profile;
    const take=hatId==='10066',old=gear.lease?.id||'';
    if(version!==gear.version||previous!==old||hatId===old||gear.owned.includes(hatId)||take&&gear.special==='claimed')
      fail('GEAR','装备已变更、已持有或队帽已到期，请重新打开装备柜。');
    if(take&&gear.special!=='ready')fail('LOCKED','先完成三项训练，打开黑色密码箱。');
    if(hatId&&isHatReserved(account,hatId))fail('RESERVED','请先取回货架上的同款装备。');
    if(old&&!take)caps.splice(caps.findIndex(issued),1);
    if(hatId){
      if(caps.length>=10000)fail('FULL','盒帽栏已满，请整理后再来。');
      const expiry=gear.lease?.expiresAt??now()+30*60000;
      caps.push([hatId,uniforms.get(hatId),0,take?'Infinity':expiry,take?'whisper-special-v1':'whisper-rental-v1']);
      profile.outfit={...profile.outfit,hat:hatId};
    }else if(profile.outfit.hat===old)profile.outfit={...profile.outfit,hat:'default'};
    if(Object.hasOwn(profile,'hat'))profile.hat=profile.outfit.hat;
    persist(profile);
    const receipt={...input,changed:true};
    change.run(account,version+1,input.requestId,JSON.stringify(receipt),take?1:current.get(account)?.claimed||0);
    return {...view(profile),receipt,replayed:false};
  }
  const progress=db.prepare('SELECT step,receipt FROM whisper_steps WHERE account=?');
  function read(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server||['dada','divingroom'].includes(p.scene))
      fail('ROOM','请在可以打开地图的场景连接后再试。');
    if(p.scene!=='midao'&&!owns(p,'16024'))fail('MAP','请先在密道墙上的黑色密码箱领一张行动地图。');
    return p;
  }
  function view(profile){
    const {account,server,scene}=profile;
    const entries=new Map(progress.all(account).map(row=>[row.step,JSON.parse(row.receipt)]));
    const ticket=seal('whisper1',account,server,scene);
    const codes=levels.map(row=>entries.get(row.id)?.digit??null);
    return {profile,camp:{account,scene,server,ticket,codes,gear:locker(profile,entries.has('unlock')),
      owned:owns(profile,'16024'),unlocked:entries.has('unlock'),ball:owns(profile,'12121')}};
  }
  function whisperAction(account,body,ctx){
    const input=intent(body),{action,requestId,ticket,id,code,moves}=input;
    const step=id??action;
    return transaction(()=>{
      const profile=read(account,ctx),data=view(profile),{camp}=data;
      if(ticket!==camp.ticket)fail('STALE','已换场或换服，请重新打开行动地图。');
      const old=one(`SELECT receipt FROM whisper_steps WHERE account=? AND request_id=?
        UNION ALL SELECT receipt FROM whisper_locker WHERE account=? AND request_id=?`,account,requestId,account,requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(Object.keys(input).some(k=>input[k]!==receipt[k]))fail('CONFLICT','这张收据不是本次行动的，请刷新。');
        return {...data,receipt,replayed:true};
      }
      if(action==='gear'){
        if(!camp.owned)fail('MAP','请先领取行动地图。');
        return gearAction(profile,camp.gear,input);
      }
      const done=!!one('SELECT 1 FROM whisper_steps WHERE account=? AND step=?',account,step);
      const receipt={...input,changed:false};
      let completed=false;
      if(action==='map'){
        if(!camp.owned){
          if(done||isReserved(account,'16024'))fail('RESERVED','行动地图已经领过，请检查背包或收回托管的地图。');
          if(camp.scene!=='midao')fail('ROOM','请在密道里取图。');
          receipt.changed=add(profile,'行动地图','16024');
          completed=true;
        }
      }else{
        if(!camp.owned)fail('MAP','请先领取行动地图。');
        if(action==='solve'){
          if(!replay(id,moves)?.won)fail('MOVES','还没有完成本关，请从起点重来。');
          const i=levels.indexOf(course(id));
          const start=parseInt(seal('camp-combination',account).slice(0,6),16);
          receipt.digit=camp.codes[i]??String((start+i*4)%9+1);
          completed=!done;
        }else{
          if(camp.codes.includes(null))fail('LOCKED','请先完成全部三关，收集三位密语。');
          receipt.correct=code===camp.codes.join('');
          if(receipt.correct&&!done){
            if(!camp.ball&&isReserved(account,'12121'))fail('RESERVED','请先取回货架上的密语魔法球。');
            receipt.changed=add(profile,'密语魔法球','12121');
            completed=true;
          }
        }
      }
      if(receipt.changed)persist(profile);
      if(completed)run('INSERT INTO whisper_steps VALUES(?,?,?,?)',account,step,requestId,JSON.stringify(receipt));
      return {...(completed?view(profile):data),receipt,replayed:false};
    });
  }
  return {getWhisper:(account,ctx)=>view(read(account,ctx)),whisperAction};
}
