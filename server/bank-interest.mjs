import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// Mission 1025 and the bank guides attest interest, but no rate or interval.
// Local simple interest: 1 coin per 1,000 deposited for 24 hours. Keep fractions
// as coin-milliseconds, including across withdrawals and empty accounts.
const unit=86_400_000_000,scale=BigInt(unit),scene='bank';
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'BANK_INTEREST_'+code,message);};
const invalid=()=>fail('FORM','请重新核对取息单。',400);
const stale=()=>fail('STALE','余额、站台或取息单已变化，请重新核对。');
const keys=['action','owner','requestId'];
const order=[...keys,'scene','server','version','ticket','amount','confirmed'];

function validate(account,b){
  if(!b||typeof b!=='object'||Array.isArray(b))invalid();
  const fields=b.action==='check'?keys:order;
  if(Object.keys(b).length!==fields.length||!fields.every(k=>Object.hasOwn(b,k))||
     typeof b.requestId!=='string'||b.requestId.length!==36||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(b.requestId))invalid();
  if(b.owner!==account)fail('OWNER','请回到原来的盒号。');
  if(b.action==='check')return;
  if(!['start','claim'].includes(b.action)||b.confirmed!==true||!integer(b.amount)||!b.amount||
     b.scene!==scene||!integer(b.server)||!b.server||!integer(b.version)||
     typeof b.ticket!=='string'||b.ticket.length!==32||!/^[a-f0-9]+$/.test(b.ticket))invalid();
}

export function createBankInterest({db,transaction,requireProfile,persist,now,getLiveActor,isDeploymentDraining,maxBalance}){
  db.exec(`CREATE TABLE IF NOT EXISTS bank_interest(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK(version>0),at INTEGER NOT NULL CHECK(at>=0),
    earning INTEGER NOT NULL CHECK(earning>=0),whole INTEGER NOT NULL CHECK(whole>=0),
    remainder INTEGER NOT NULL CHECK(remainder>=0 AND remainder<${unit})
  ) STRICT;
  CREATE TABLE IF NOT EXISTS bank_interest_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,version INTEGER NOT NULL,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id),UNIQUE(account,version)
  ) STRICT`);
  const find=db.prepare('SELECT version,at,earning,whole,remainder FROM bank_interest WHERE account=?');
  const save=db.prepare(`INSERT INTO bank_interest(account,version,at,earning,whole,remainder) VALUES(?,?,?,?,?,?)
    ON CONFLICT(account) DO UPDATE SET version=excluded.version,at=excluded.at,
    earning=excluded.earning,whole=excluded.whole,remainder=excluded.remainder`);
  const last=db.prepare('SELECT receipt FROM bank_interest_receipts WHERE account=? ORDER BY version DESC LIMIT 1');
  const lookup=db.prepare('SELECT receipt FROM bank_interest_receipts WHERE account=? AND request_id=?');
  const insert=db.prepare('INSERT INTO bank_interest_receipts(account,request_id,version,receipt) VALUES(?,?,?,?)');

  function present(account,ctx){
    const p=requireProfile(account),sessionId=ctx?.sessionId;
    const a=sessionId&&getLiveActor(account,{sessionId});
    if(!a||a.scene!==p.scene||a.server!==p.server||a.owner||a.teamId||p.visitOwner||p.visitTeamId||
       a.account!=null&&a.account!==account||a.sessionId!=null&&a.sessionId!==sessionId)
      fail('ROOM','请等银行场景同步后再来。');
    if(p.scene!==scene)fail('PLACE','请到巴拉布城东银行。');
    return p;
  }

  function project(p,transfer=false){
    const time=now(),s=find.get(p.account)||{version:0,at:time,earning:0,whole:0,remainder:0};
    // Leave ordinary banking usable during a clock rollback. A transfer may
    // change principal at the saved anchor but cannot count the interval twice.
    if(!integer(time)||time<s.at&&!transfer)fail('CLOCK','银行时钟尚未同步，请稍后核对。');
    const at=Math.max(s.at,time);
    if(s.earning>p.bankCoins)fail('LIMIT','请先核对原存款余额。');
    const sum=BigInt(at-s.at)*BigInt(s.earning)+BigInt(s.remainder);
    const whole=s.whole+Number(sum/scale);
    if(!integer(whole)||!integer(s.version+1))fail('LIMIT','累积利息或存取次数超出上限。');
    return {version:s.version,at,earning:s.earning,whole,remainder:Number(sum%scale)};
  }
  function commit(account,s){
    save.run(account,++s.version,s.at,s.earning,s.whole,s.remainder);
  }

  // Called only inside store.bank's transaction, before changing the profile.
  function transfer(p,action,amount){
    const s=project(p,true);
    s.earning=action==='deposit'?s.earning+amount:Math.min(s.earning,p.bankCoins-amount);
    commit(p.account,s);
  }

  // At a large balance new coins can accrue while a dialog is open. Bind the
  // original amount, not the ticking clock. Later earnings stay unclaimed.
  function quote(p,s,ctx,amount){
    const hash=createHash('sha256').update(JSON.stringify(['bank-v1',ctx.sessionId,p.account,p.server,
      p.coins,p.bankCoins,s.version,s.earning,amount])).digest('hex');
    return amount.toString(16).padStart(8,'0')+hash.slice(0,24);
  }
  function view(p,s,ctx){
    const {account,server,coins,bankCoins:balance}=p,{version,at,earning,whole,remainder}=s;
    const claimable=Math.min(whole,maxBalance-coins);
    const nextAt=earning?at+Math.ceil((unit-remainder)/earning):null;
    return {profile:p,interest:{account,scene,server,now:at,version,ticket:quote(p,s,ctx,claimable),
      coins,balance,earning,legacy:balance-earning,unit,whole,remainder,nextAt,claimable,
      latest:JSON.parse(last.get(account)?.receipt??'null')}};
  }
  function getBankInterest(account,ctx){
    const p=present(account,ctx);
    return view(p,project(p),ctx);
  }
  function bankInterestAction(account,b,ctx){
    validate(account,b);
    return transaction(()=>{
      const p=present(account,ctx),s=project(p),old=lookup.get(account,b.requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(b.action!=='check'&&order.some(key=>b[key]!==receipt[key]))
          fail('CONFLICT','这张取息单已有其他记录，请核对原单。');
        return {...view(p,s,ctx),receipt,replayed:true};
      }
      if(b.action==='check')fail('MISSING','没有查到这笔操作，未重新办理。');
      if(isDeploymentDraining())fail('PAUSE','银行正在更新，请稍后再试。',503);
      const offered=parseInt(b.ticket.slice(0,8),16);
      if(b.server!==p.server||b.version!==s.version||b.ticket!==quote(p,s,ctx,offered)||
         offered>Math.min(s.whole,maxBalance-p.coins))stale();

      const {coins:before,bankCoins:balance}=p,{earning:earningBefore,whole:wholeBefore}=s;
      if(b.action==='start'){
        if(balance===s.earning)fail('STARTED','没有尚未开始计息的旧存款。');
        if(b.amount!==balance-s.earning)stale();
        s.earning=balance;
      }else{
        if(!s.whole)fail('EMPTY','利息还未攒够一枚盒币。');
        if(before>=maxBalance)fail('FULL','随身盒币已满，利息会保留。');
        if(b.amount!==offered)stale();
        p.coins+=b.amount;
        s.whole-=b.amount;
        persist(p);
      }
      commit(account,s);
      const receipt={...b,at:s.at,balance,before,after:p.coins,earningBefore,earningAfter:s.earning,
        wholeBefore,wholeAfter:s.whole,remainder:s.remainder};
      insert.run(account,b.requestId,b.version,JSON.stringify(receipt));
      return {...view(p,s,ctx),receipt,replayed:false};
    });
  }
  return {transfer,getBankInterest,bankInterestAction};
}
