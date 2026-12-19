import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 四关八局是本地重温的组合，沿用已有开局和结算。小红旗是任务印记，不是可交易的物品。
const pairs=[['digTreasure','zuma'],['antguard','tetris'],['catchbaozi','jiaozi'],['supperzzle','mailhelper']];
const games=pairs.flat(),medal='red-flag';
const owns=p=>p.inventory.medals?.some?.(v=>(Array.isArray(v)?v[0]:v)===medal)===true;
const hash=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,32);
function fail(code,text,status=409){throw new ApiError(status,'RED_FLAG_'+code,text);}
// 关卡按序进行，同一关内的两局可以任选先后。
function phase(mask){
  for(let n=0;n<4;n++)if(((mask>>(n*2))&3)!==3)return n;
  return 4;
}
export function createRedFlagStore({db,run,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist}){
  db.exec(`CREATE TABLE IF NOT EXISTS flag_log(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    mask INTEGER NOT NULL DEFAULT 0 CHECK(mask BETWEEN 0 AND 255),
    delivered INTEGER NOT NULL DEFAULT 0 CHECK(delivered=0 OR (delivered=1 AND mask=255)),
    receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS flag_starts(
    account TEXT NOT NULL REFERENCES flag_log(account) ON DELETE CASCADE,
    game TEXT NOT NULL, round TEXT NOT NULL, PRIMARY KEY(account,game)
  ) STRICT;`);
  const find=db.prepare('SELECT * FROM flag_log WHERE account=?');
  const start=db.prepare(`INSERT INTO flag_starts VALUES(?,?,?)
    ON CONFLICT(account,game) DO UPDATE SET round=excluded.round`);
  const forget=db.prepare('DELETE FROM flag_starts WHERE account=? AND game=? AND round=?');
  const clear=db.prepare('DELETE FROM flag_starts WHERE account=?');
  const discard=(account,id,round)=>forget.run(account,id,round).changes;
  const depart=account=>clear.run(account);
  function eligible(row,index){
    return !!row&&!row.delivered&&index>=0&&Math.floor(index/2)===phase(row.mask)&&!(row.mask&(1<<index));
  }
  // 只接受原有同场、同会话的有效结算。领任务前或解锁这关前开的局都不回填。
  function mark(account,id,round){
    const i=games.indexOf(id);
    if(i!==-1&&eligible(find.get(account),i))start.run(account,id,round);
  }
  function settle(account,id,round){
    const i=games.indexOf(id);
    if(i<0||!discard(account,id,round)||!eligible(find.get(account),i))return;
    run('UPDATE flag_log SET mask=mask | ? WHERE account=?',1<<i,account);
  }
  function sheet(p,row,sessionId){
    const {account,scene,server}=p,mask=row?.mask??0,accepted=!!row,delivered=!!row?.delivered;
    const ticket=hash('red-flag-1',account,server,scene,sessionId,accepted,mask,delivered);
    return {account,scene,server,accepted,delivered,step:phase(mask),
      cleared:games.filter((_,index)=>mask&(1<<index)),ticket,medal:owns(p)};
  }
  function getRedFlag(account,ctx){
    const profile=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.server!==profile.server||live.scene!==profile.scene||profile.visitOwner||live.owner||
      profile.visitTeamId||live.teamId||['dada','divingroom'].includes(profile.scene))
      fail('ROOM','请先回到公共场景，等位置同步后再打开宝典。');
    return {profile,book:sheet(profile,find.get(account),ctx.sessionId)};
  }
  function redFlagAction(account,body,ctx){
    const {action,ticket,requestId}=body||{};
    if(Array.isArray(body)||!['join','deliver'].includes(action)||Object.keys(body).length!==3||
      typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||typeof requestId!=='string'||
      !/^[-a-zA-Z0-9_]{12,80}$/.test(requestId))fail('FIELDS','请从宝典选择下一步。',400);
    return transaction(()=>{
      const {profile,book}=getRedFlag(account,ctx),row=find.get(account);
      const last=row?.receipt&&JSON.parse(row.receipt);
      if(last?.requestId===requestId){
        if(last.action!==action||last.ticket!==ticket||last.after!==book.ticket)
          fail('CONFLICT','进度已变化，请重新翻开宝典。');
        return {profile,book,receipt:last,replayed:true};
      }
      if(ticket!==book.ticket)fail('STALE','地点或进度已变，请重新翻开宝典。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      let changed=false;
      if(action==='join'){
        if(profile.scene!=='1'||row)fail('JOIN','请在中央车站阅读市长来信后报名。');
        run('INSERT INTO flag_log(account) VALUES(?)',account);
      }else{
        if(profile.scene!=='townHall'||book.step!==4||book.delivered)fail('DELIVER','请带齐四面小红旗到议事厅找市长。');
        if(profile.inventory.medals!=null&&!Array.isArray(profile.inventory.medals))fail('BAG','请先核对旧勋章簿。');
        if(!owns(profile)){
          (profile.inventory.medals??=[]).push(medal);
          persist(profile);changed=true;
        }
        run('UPDATE flag_log SET delivered=1 WHERE account=?',account);
        depart(account);
      }
      const next=sheet(profile,find.get(account),ctx.sessionId);
      const receipt={requestId,action,ticket,after:next.ticket,changed};
      run('UPDATE flag_log SET receipt=? WHERE account=?',JSON.stringify(receipt),account);
      return {profile,book:next,receipt,replayed:false};
    });
  }
  return {mark,settle,depart,discard,getRedFlag,redFlagAction};
}
