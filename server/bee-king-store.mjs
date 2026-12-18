import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {magicItem,propUnits} from './magic-catalog.mjs';
import {ALCHEMY_RULES} from './alchemy-catalog.mjs';

// config.xml app_009 / app_2020-21 & item 16029. The exchanges and
// selectable non-cash gifts are local, not coupons or real-world goods.
const costs=new Map([['12139',1],['12108',2]]);
const gifts=['16010','spotlight','bubblegum','16054'];
const seal=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
const fail=(code,message,status=409)=>{throw new ApiError(status,'BEE_KING_'+code,message);};
const matches=(r,id)=>Array.isArray(r)&&String(r[1])===id;
const count=(rows,id)=>rows.reduce((n,r)=>n+(matches(r,id)?propUnits(r):0),0);

function parse(b){
  const {requestId,ticket,action,item}=b||{};
  if(!b||Array.isArray(b)||Object.keys(b).length!==4||
     typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
     typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
     !(action==='exchange'&&costs.has(item)||action==='open'&&gifts.includes(item)))
    fail('INPUT','请按蜂王的提示选择一种材料或一件礼物。',400);
  return {action,item,ticket,requestId};
}

function take(rows,id,n){
  if(count(rows,id)<n)fail('STOCK',id==='16029'?'先兑换一张蜂王卡吧。':'背包里的材料还不够，去小家看看吧。');
  for(let i=rows.length-1;i>=0&&n;i--){
    const row=rows[i],units=matches(row,id)&&propUnits(row);
    if(!units)continue;
    const spend=Math.min(units,n);
    if(units===spend)rows.splice(i,1);else row[3]=units-spend;
    n-=spend;
  }
}
function give(rows,id){
  const stack=rows.find(r=>matches(r,id)&&r[1]===id&&propUnits(r));
  if(count(rows,id)>=1000000||!stack&&rows.length>=ALCHEMY_RULES.maxItems)
    fail('FULL','道具背包满了，整理后再来。没有扣除任何材料。');
  if(stack){stack[2]??=3;stack[3]=propUnits(stack)+1;}
  else rows.push([id==='16029'?'蜂王卡':magicItem(id).name,id,3,1]);
}

export function createBeeKingStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor}){
  db.exec(`CREATE TABLE IF NOT EXISTS bee_king_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    serial INTEGER NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),created_at INTEGER NOT NULL,
    PRIMARY KEY(account,request_id),UNIQUE(account,serial)) STRICT;`);
  function read(account,ctx){
    const profile=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||profile.scene!==actor.scene||profile.server!==actor.server||
      (actor.owner||'')!==(profile.visitOwner||'')||(actor.teamId??null)!==(profile.visitTeamId??null)||
      ['dada','divingroom'].includes(profile.scene))
      fail('SCENE','请回盒子广场或在可以查看背包的场景重新打开。');
    return profile;
  }
  const serial=account=>one('SELECT max(serial) AS n FROM bee_king_receipts WHERE account=?',account).n||0;
  function view(profile,n=serial(profile.account)){
    const {account,scene,server,inventory:{items}}=profile;
    const cards=count(items,'16029'),fruit=count(items,'12108'),honey=count(items,'12139');
    const ticket=seal('royal-v1',account,server,scene,profile.visitOwner||'',profile.visitTeamId??null,n,cards,fruit,honey);
    return {profile,hive:{account,scene,server,honey,fruit,cards,ticket}};
  }
  function beeKingAction(account,body,ctx){
    const input=parse(body),{action,item,ticket,requestId}=input;
    return transaction(()=>{
      const p=read(account,ctx),n=serial(account);
      const old=one('SELECT receipt FROM bee_king_receipts WHERE account=? AND request_id=?',account,requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(receipt.ticket!==ticket||receipt.action!==action||receipt.item!==item)
          fail('REUSE','收据和选择不一致，请刷新。');
        if(receipt.scene!==p.scene||receipt.server!==p.server||receipt.scope!==seal(p.visitOwner||'',p.visitTeamId??null))
          fail('SCENE','请在原场景重新核对收据。');
        return {...view(p,n),receipt,replayed:true};
      }
      if(view(p,n).hive.ticket!==ticket)fail('STALE','背包或位置变了，请重新核对。');
      const exchange=action==='exchange',spent=exchange?costs.get(item):1;
      take(p.inventory.items,exchange?item:'16029',spent);
      give(p.inventory.items,exchange?'16029':item);
      persist(p);
      const receipt={...input,scene:p.scene,server:p.server,scope:seal(p.visitOwner||'',p.visitTeamId??null),spent,changed:true};
      run('INSERT INTO bee_king_receipts VALUES(?,?,?,?,?)',account,requestId,n+1,JSON.stringify(receipt),now());
      return {...view(p,n+1),receipt,replayed:false};
    });
  }
  return {getBeeKing:(a,c)=>view(read(a,c)),beeKingAction};
}
