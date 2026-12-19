// In the old config game_801 exists in two different sections. The solo
// dragBallMain_wolf and the oasis team game are not interchangeable.
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createSpiritState} from './spirit-state.mjs';
import {grantMedicines,medicineRows} from './spirit-medicines.mjs';
import {course,courses,validTicket,replay} from '../public/legacy/canvas/marbles/track.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'MARBLES_'+code,message);};
const dayOf=now=>Math.floor((now+28800000)/86400000);
const ticketFor=(account,server,day)=>createHash('sha256')
  .update(JSON.stringify(['dragBall-1',account,server,day])).digest('hex').slice(0,32);

export function createMarbleStore({db,one,run,transaction,now,getLiveActor,requireProfile,persist}){
  const bag=createSpiritState({db,one,run,now});
  // Practice and unsuccessful attempts make no writes. The three first wins
  // are shared by all stations; retries read the original, not a new prize.
  db.exec(`CREATE TABLE IF NOT EXISTS marble_wins(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL, course INTEGER NOT NULL CHECK(course BETWEEN 1 AND 3),
    request_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,day,course), UNIQUE(account,request_id)
  ) STRICT;`);
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='midao'||p.scene!==live.scene||p.server!==live.server||
        live.owner||p.visitOwner||p.visitTeamId)
      fail('ROOM','请回到密道，等房间连好后再找铁甲守卫。');
    return p;
  }
  function board(profile,day){
    const {account,server,scene}=profile;
    const stock=medicineRows(bag.read(account));
    const cleared=db.prepare('SELECT course FROM marble_wins WHERE account=? AND day=? ORDER BY course')
      .all(account,day).map(row=>row.course);
    const counts=courses.map(c=>stock.find(m=>m.id===c.prize)?.count??0);
    return {account,server,scene,day,counts,cleared,ticket:ticketFor(account,server,day)};
  }
  function getMarbles(account,ctx){
    const profile=current(account,ctx);
    return {profile,marbles:board(profile,dayOf(now()))};
  }
  function marbleAction(account,input,ctx){
    const {action,requestId,ticket,id,shots}=input||{};
    if(!input||Array.isArray(input)||Object.keys(input).length!==5||action!=='finish'||
       !validTicket(ticket)||!course(id)||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId))
      fail('INPUT','请用刚才的弹珠台和发射记录。',400);
    const result=replay(id,shots);
    if(!result?.done)fail('SHOT','这一局还没有结束。',400);
    return transaction(()=>{
      const profile=current(account,ctx),day=dayOf(now()),marbles=board(profile,day);
      const old=one('SELECT receipt FROM marble_wins WHERE account=? AND request_id=?',account,requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(receipt.ticket!==ticket||receipt.id!==id||receipt.server!==profile.server||
            JSON.stringify(receipt.shots)!==JSON.stringify(shots))
          fail('CONFLICT','收据与这次的发射记录不符。');
        return {profile,marbles,receipt,replayed:true};
      }
      if(ticket!==marbles.ticket)fail('STALE','弹珠台已更换，请刷新后重新挑战。');
      const changed=result.won&&!marbles.cleared.includes(id);
      const receipt={action,id,ticket,shots,requestId,server:profile.server,day,won:result.won,
        stars:result.lit.length,best:result.best,changed,prize:changed?course(id).prize:null};
      if(changed){
        const data=bag.read(account);
        grantMedicines(data,[{id:receipt.prize,count:1}]);
        bag.write(account,data);
        persist(profile);
        run('INSERT INTO marble_wins VALUES(?,?,?,?,?)',account,day,id,requestId,JSON.stringify(receipt));
      }
      return {profile,marbles:changed?board(profile,day):marbles,receipt,replayed:false};
    });
  }
  return {getMarbles,marbleAction};
}
