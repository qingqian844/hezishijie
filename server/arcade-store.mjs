import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {propUnits} from './magic-catalog.mjs';
import {FRUIT,names,grab,validAim,validRound} from '../public/legacy/canvas/arcade/board.mjs';

function fail(code,message,status=409){throw new ApiError(status,'ARCADE_'+code,message);}
const matches=(r,id)=>Array.isArray(r)&&String(r[1])===id;
const count=(rows,id)=>rows.reduce((n,r)=>n+(matches(r,id)?propUnits(r):0),0);
function award(rows,id){
  if(count(rows,id)>=1_000_000)fail('FULL','这种奖品装满了，先整理一下背包吧。');
  const stack=rows.find(r=>matches(r,id)&&propUnits(r));
  if(stack){
    stack[2]??=3;
    stack[3]=propUnits(stack)+1;
  }
  else if(rows.length<10000)rows.push([names[id],id,3,1]);
  else fail('FULL','背包装不下了，先整理一下吧。');
}

export function createArcade({db,onClaw,followRabbit,one,run,transaction,requireProfile,persist,getLiveActor,now}){
  db.exec(`CREATE TABLE IF NOT EXISTS arcade_claw(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      day INTEGER NOT NULL, turn INTEGER NOT NULL, stamps INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS arcade_receipts(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
      PRIMARY KEY(account,request_id)
    ) STRICT;`);
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='gamehall'||p.scene!==live.scene||p.server!==live.server)
      fail('ROOM','请回到游戏大棚，等场景同步后再玩。');
    return p;
  }
  function state(p){
    const day=Math.floor((now()+28800000)/86400000);
    const row=one('SELECT * FROM arcade_claw WHERE account=?',p.account);
    const turn=row?.turn||0,stamps=row?.day===day?row.stamps:0;
    const round=createHash('sha256').update(['claw1',p.account,p.server,day,turn].join(':')).digest('hex').slice(0,32);
    return {day,turn,stamps,round};
  }
  function view(p,extra={}){
    const {account,scene,server}=p,{round,stamps}=state(p);
    const collected=FRUIT.filter((_,i)=>stamps&(1<<i));
    const counts=Object.fromEntries(FRUIT.map(id=>[id,count(p.inventory.items,id)]));
    return {profile:p,arcade:{account,scene,server,round,collected,counts,...(followRabbit?.(account)?{followRabbit:true}:{})},...extra};
  }
  function arcadeAction(account,body,ctx){
    const {action,requestId,round,aim}=body||{};
    if(action!=='grab'||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
        !validRound(round)||!validAim(aim)||Array.isArray(body)||Object.keys(body).length!==4)
      fail('INPUT','请用抓娃娃机的按钮。',400);
    return transaction(()=>{
      const p=current(account,ctx);
      const prior=one('SELECT receipt FROM arcade_receipts WHERE account=? AND request_id=?',account,requestId);
      if(prior){
        const receipt=JSON.parse(prior.receipt);
        if(receipt.action!==action||receipt.round!==round||receipt.aim!==aim||receipt.server!==p.server)
          fail('CONFLICT','本次操作和收据不匹配，请刷新。');
        return view(p,{receipt,replayed:true});
      }
      const board=state(p);
      if(round!==board.round)fail('STALE','奖品已经换过位置，请刷新再抓。');
      const caught=grab(round,aim),bit=caught?1<<FRUIT.indexOf(caught):0;
      const changed=!!bit&&!(board.stamps&bit);
      if(changed){award(p.inventory.items,caught);persist(p);}
      run(`INSERT INTO arcade_claw(account,day,turn,stamps) VALUES(?,?,?,?)
        ON CONFLICT(account) DO UPDATE SET day=excluded.day,turn=excluded.turn,stamps=excluded.stamps`,
        account,board.day,board.turn+1,board.stamps|bit);
      onClaw?.(p,ctx,caught);
      const receipt={action,requestId,round,aim,server:p.server,caught,changed};
      run('INSERT INTO arcade_receipts VALUES(?,?,?)',account,requestId,JSON.stringify(receipt));
      // The turn advances on every attempt. Even after the receipt window
      // rolls over, an old round cannot be settled a second time.
      run(`DELETE FROM arcade_receipts WHERE account=? AND rowid IN
        (SELECT rowid FROM arcade_receipts WHERE account=? ORDER BY rowid DESC LIMIT -1 OFFSET 32)`,account,account);
      return view(p,{receipt,replayed:false});
    });
  }
  return {getArcade:(account,ctx)=>view(current(account,ctx)),arcadeAction};
}
