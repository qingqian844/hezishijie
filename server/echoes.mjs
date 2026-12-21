import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createSpiritState} from './spirit-state.mjs';
import {SPIRIT_SPECIES} from './spirit-catalog.mjs';
import {grantMedicines,medicineRows} from './spirit-medicines.mjs';

// 1039..1044: keep the type=11 object ids from each scene. 1036..1038
// had empty stage files. Their one echo each, the puzzle, and the one-time
// kits are local rules; points are not historical species or inventory ids.
export const mirrors=[
  ["mirrorWest","反转城西","巴拉布城西",["echo1036"]],
  ["mirrorPark","反转BOX乐园","BOX乐园",["echo1037"]],
  ["mirrorEast","反转城东","巴拉布城东",["echo1038"]],
  ["mirrorWetland","反转湿地","干巴巴湿地",["100001","100002","100003","100004","100005","100006"]],
  ["mirrorBeach","反转海滩","海滩",["100025","100026","100027","100028","100029","100030"]],
  ["reverseBlackHole","反转黑洞","黑洞",["100031","100032","100033"]],
  ["mirrorOasis","反转绿洲","绿洲",["100007","100008","100009","100010","100011","100012"]],
  ["mirrorDitch","反转落水沟","土鱼沟",["100019","100020","100021","100022","100023","100024"]],
  ["mirrorVolcano","反转火焰山","火焰山",["100013","100014","100015","100016","100017","100018"]]
].map(([scene,name,origin,keys])=>({scene,name,origin,keys}));
const scenes=new Map(mirrors.map(m=>[m.scene,m]));
const fail=(code,text,status=409)=>{throw new ApiError(status,'ECHO_'+code,text);};
const invalid=()=>fail('INPUT','请按镜中的提示操作。',400);
const species=SPIRIT_SPECIES.map(({id,name,image,elementName})=>({id,name,image,elementName}));
const points=mirrors.flatMap(m=>m.keys);
function validate(b){
  const {action,requestId,key,round,answer}=b||{};
  const fields=action==='listen'?['action','requestId','key']:action==='answer'?['action','requestId','key','round','answer']:null;
  if(!fields||Array.isArray(b)||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
    Object.keys(b).length!==fields.length||!fields.every(k=>Object.hasOwn(b,k))||!points.includes(key))invalid();
  if(action==='answer'&&(typeof round!=='string'||!/^[a-f0-9-]{36}$/.test(round)||
    !Array.isArray(answer)||answer.length<3||answer.length>6||!answer.every(a=>Number.isInteger(a)&&a>=0&&a<4)))invalid();
  return JSON.stringify(fields.map(k=>b[k]));
}
export function createEchoStore({db,one,run,transaction,now,requireProfile,getLiveActor}){
  const state=createSpiritState({db,one,run,now});
  db.exec(`
    CREATE TABLE IF NOT EXISTS mirror_finds(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, key TEXT NOT NULL,
      at INTEGER NOT NULL, PRIMARY KEY(account,key)) STRICT;
    CREATE TABLE IF NOT EXISTS mirror_rounds(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE, server INTEGER NOT NULL,
      key TEXT NOT NULL, id TEXT NOT NULL, pattern TEXT NOT NULL CHECK(json_valid(pattern))) STRICT;
    CREATE TABLE IF NOT EXISTS mirror_receipts(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, request_id TEXT NOT NULL,
      signature TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)), at INTEGER NOT NULL,
      PRIMARY KEY(account,request_id)) STRICT;
    CREATE INDEX IF NOT EXISTS mirror_times ON mirror_receipts(at);`);
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||!scenes.has(p.scene)||live.scene!==p.scene||live.server!==p.server||
       ctx.scene&&p.scene!==ctx.scene||ctx.server&&p.server!==ctx.server)
      fail('ROOM','请从场景里的魔镜进入，等房间连好再试。');
    return p;
  }
  const found=account=>new Set(db.prepare('SELECT key FROM mirror_finds WHERE account=?').all(account).map(row=>row.key));
  const pending=account=>one('SELECT * FROM mirror_rounds WHERE account=?',account);
  function view(profile,receipt,replayed=false){
    const {account,server,scene}=profile,done=found(account),p=pending(account);
    const list=mirrors.map(m=>({...m,done:m.keys.filter(k=>done.has(k)),lit:m.keys.every(k=>done.has(k))}));
    const round=p&&server===p.server&&scenes.get(scene).keys.includes(p.key)?
      {key:p.key,id:p.id,pattern:JSON.parse(p.pattern)}:null;
    const wins=state.read(account).mirrorWins||[];
    return {profile,echo:{account,scene,server,round,species,list,total:points.length,progress:done.size,
      cleared:scenes.get(scene).keys.filter(k=>wins.includes(k))},
      ...(receipt?{receipt,replayed}:{})};
  }
  function echoAction(account,body,ctx){
    const signature=validate(body),{action,requestId,key}=body;
    return transaction(()=>{
      const profile=current(account,ctx),m=scenes.get(profile.scene);
      if(!m.keys.includes(key))fail('SPOT','这个光点不在当前镜面。');
      const old=one('SELECT * FROM mirror_receipts WHERE account=? AND request_id=?',account,requestId);
      if(old){
        if(old.signature!==signature)fail('CONFLICT','请重新点一次光点。');
        return view(profile,JSON.parse(old.receipt),true);
      }
      const receipt={requestId,action,key};
      if(action==='listen'){
        const pattern=Array.from({length:3+points.indexOf(key)%4},()=>randomInt(4));
        if(pattern[0]===pattern.at(-1))pattern[0]=(pattern[0]+randomInt(1,4))%4;
        const id=randomUUID();
        run('INSERT OR REPLACE INTO mirror_rounds VALUES(?,?,?,?,?)',account,profile.server,key,id,JSON.stringify(pattern));
      }else{
        const r=pending(account);
        if(!r||r.id!==body.round||r.key!==key||r.server!==profile.server)fail('STALE','镜面已经变化，请重新聆听。');
        const answer=JSON.parse(r.pattern).reverse();
        if(body.answer.length!==answer.length)invalid();
        receipt.won=answer.every((a,i)=>a===body.answer[i]);
        receipt.first=receipt.won&&!found(account).has(key);
        if(receipt.first){
          run('INSERT INTO mirror_finds VALUES(?,?,?)',account,key,now());
          const done=found(account);
          if(m.keys.every(k=>done.has(k))){
            const data=state.read(account),kit=[{id:'leaf',count:1},{id:'spring',count:1}];
            if(done.size===points.length)kit.push({id:'vitality',count:1});
            grantMedicines(data,kit);state.write(account,data);
            receipt.granted=kit.map(({id,count})=>({id,count,name:medicineRows(data).find(m=>m.id===id).name}));
          }
        }
        run('DELETE FROM mirror_rounds WHERE account=?',account);
      }
      run('DELETE FROM mirror_receipts WHERE at<?',now()-86400000);
      run('INSERT INTO mirror_receipts VALUES(?,?,?,?,?)',account,requestId,signature,JSON.stringify(receipt),now());
      return view(profile,receipt);
    });
  }
  return {getEchoes:(account,ctx)=>view(current(account,ctx)),echoAction};
}
