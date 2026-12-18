import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {lessons,replay,validTicket} from '../public/legacy/canvas/kung-fu/training.mjs';

const keys=Object.keys(lessons);
const fail=(code,message,status=409)=>{throw new ApiError(status,'TRAIN_'+code,message);};
const key=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,32);
export function createKungFuStore({db,one,run,requireProfile,getLiveActor,transaction,now}){
  // These attribute pairs belong to the practice journal, not a Kunta,
  // wallet or pile of sellable item 60023. Each pair advances together.
  db.exec(`CREATE TABLE IF NOT EXISTS kung_fu(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL,serial INTEGER NOT NULL,mask INTEGER NOT NULL CHECK(mask BETWEEN 0 AND 7),
    breath INTEGER NOT NULL,brick INTEGER NOT NULL,step INTEGER NOT NULL,
    last TEXT NOT NULL CHECK(json_valid(last))
  ) STRICT;`);
  function state(account,ctx){
    const profile=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    const {server,scene}=profile;
    if(!live||live.scene!==scene||scene!=='9'||server!==live.server)fail('ROOM','请先在昆塔山洞的木人桩旁站稳。');
    const day=yardDay(now()),row=one('SELECT * FROM kung_fu WHERE account=?',account);
    return {profile,day,account,server,scene,serial:row?.serial||0,mask:row?.day===day?row.mask:0,
      totals:Object.fromEntries(keys.map(k=>[k,row?.[k]||0])),last:row&&JSON.parse(row.last)};
  }
  function view(s){
    const {profile,account,scene,server,day,mask,serial,totals}=s;
    return {profile,training:{account,scene,server,day,totals,today:keys.filter((k,i)=>mask&(1<<i)),
      ticket:key('kung-fu',account,server,day,serial)}};
  }
  function kungFuAction(account,body,ctx){
    const {action,requestId,kind,moves,ticket}=body||{};
    if(action!=='train'||Array.isArray(body)||Object.keys(body).length!==5||!keys.includes(kind)||!validTicket(ticket)||
      typeof requestId!=='string'||!/^[-_A-Za-z0-9]{12,80}$/.test(requestId)||!Array.isArray(moves)||moves.length>7)
      fail('INPUT','请按练功册上的招式出招。',400);
    return transaction(()=>{
      const s=state(account,ctx),{last,server,day,totals}=s;
      if(last?.requestId===requestId){
        if(last.ticket!==ticket||last.server!==server||last.kind!==kind||JSON.stringify(moves)!==JSON.stringify(last.moves))
          fail('CONFLICT','这张收据用在了另一场练习。');
        return {...view(s),receipt:last,replayed:true};
      }
      if(view(s).training.ticket!==ticket)fail('STALE','招式已更新，请重新打开练功册。');
      if(!replay(kind,ticket,moves)?.won)fail('MOVES','请先完成整套招式。',400);
      const bit=1<<keys.indexOf(kind),advanced=!(s.mask&bit);
      if(advanced){totals[kind]++;s.mask|=bit;}
      const receipt={action,requestId,kind,ticket,moves,day,server,changed:false,advanced,total:totals[kind]};
      run(`INSERT INTO kung_fu(account,day,serial,mask,breath,brick,step,last) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(account) DO UPDATE SET day=excluded.day,serial=excluded.serial,mask=excluded.mask,
        breath=excluded.breath,brick=excluded.brick,step=excluded.step,last=excluded.last`,
        account,day,++s.serial,s.mask,totals.breath,totals.brick,totals.step,JSON.stringify(receipt));
      return {...view(s),receipt,replayed:false};
    });
  }
  return {getKungFu:(account,ctx)=>view(state(account,ctx)),kungFuAction};
}
