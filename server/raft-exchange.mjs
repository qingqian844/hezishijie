// Beach only. Either camp can publish a card, the other side first
// agrees on a specific card and its owner then confirms the named pair.
// Nothing is reserved. The final swap and both receipts commit together.
import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {count,give,take} from './island-inventory.mjs';
import {tracks} from '../public/legacy/canvas/rafts/loot.mjs';
import {exchange,operation,requests,shellNames,slotFields,swapActions} from '../public/legacy/canvas/rafts/shells.mjs';

const fail=(key,line,status=409)=>new ApiError(status,'RAFT_SWAP_'+key,line);
const reject=(...values)=>{throw fail(...values);};
const bad=()=>reject('FORM','请按换物牌上的选项操作。',400);
const natural=x=>Number.isSafeInteger(x)&&x>=0;
const same=(a,b)=>slotFields.every(k=>a[k]===b[k]);
const requireWrite=q=>{if(q.changes!==1)reject('WRITE','换物记录未更新，请核对原单。',503);};
const other=c=>c==='konglong'?'tuzhu':'konglong';
function verify(body,uuid){
  if(!body||Array.isArray(body)||typeof body!=='object')bad();
  const op=operation(body);
  if(body.action==='checkSwap'&&!swapActions.includes(op)||!Object.hasOwn(requests,op)||!uuid(body.requestId))bad();
  const fields=['owner','station','requestId',...requests[op]];
  const keys=[...fields,'action',...body.action==='checkSwap'?['original']:[]];
  if(keys.length!==Object.keys(body).length||keys.some(k=>!Object.hasOwn(body,k))||
    typeof body.owner!=='string'||!natural(body.station)||!body.station||
    'swapId'in body&&!uuid(body.swapId)||'pair'in body&&!(op==='cancelSwap'&&body.pair===null)&&!uuid(body.pair)||
    'give'in body&&(!shellNames.includes(body.give)||!shellNames.includes(body.want)||body.give===body.want||
    !natural(body.before)||!body.before||!natural(body.owned)))bad();
  return JSON.stringify([op,...fields.map(k=>body[k])]);
}
const publicCard=row=>({swapId:row.id,code:row.code,expires:row.expires});
const snapshot=(p,side)=>{
  const {material:give,need:want}=tracks[side],bag=p.inventory.items;
  return {give,want,before:count(bag,give),owned:count(bag,want)};
};
function fits(bag,{before,owned}){
  return before>0&&owned<1000000&&(owned>0||before===1||bag.length<10000);
}
const callout={
  camp:'请在巨石阵选好阵营。',quest:'请先接取本阵营的复活任务。',stock:'材料数量变了，先查看背包。',
  left:'请先回本站海滩，离开木筏。',busy:'已有一张进行中的换物牌。',blocked:'这张换物牌已经撤下。',
  time:'换物牌已到期，请重新查看。',cancel:'这张换物牌已经撤下。'
};
const closed=why=>fail('CLOSED',callout[why]||callout.cancel);

export function createRaftExchange({db,requireProfile,persist,getLiveActor,blocked,camp,mine,legacy,uuid,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS raft_shell_cards(
    id TEXT PRIMARY KEY, code TEXT NOT NULL, station INTEGER NOT NULL,
    host TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    guest TEXT REFERENCES users(account) ON DELETE CASCADE,
    side TEXT NOT NULL CHECK(side IN ('konglong','tuzhu')),
    expires INTEGER NOT NULL, stage TEXT NOT NULL CHECK(stage IN ('posted','asked')),
    proof TEXT NOT NULL CHECK(json_valid(proof)),CHECK(host<>guest)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS raft_shell_codes ON raft_shell_cards(station,code);
  CREATE INDEX IF NOT EXISTS raft_shell_dock ON raft_shell_cards(station,side,stage,expires);
  CREATE TABLE IF NOT EXISTS raft_shell_seats(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    card TEXT NOT NULL REFERENCES raft_shell_cards(id) ON DELETE CASCADE
  ) STRICT;
  CREATE TABLE IF NOT EXISTS raft_shell_closed(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,card TEXT NOT NULL,code TEXT NOT NULL,
    station INTEGER NOT NULL,reason TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS raft_shell_goods(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,card TEXT NOT NULL,revision INTEGER NOT NULL,
    settlement TEXT NOT NULL CHECK(json_valid(settlement)),PRIMARY KEY(account,card)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS raft_shell_last ON raft_shell_goods(account,revision DESC);
  CREATE TABLE IF NOT EXISTS raft_shell_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    signature TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)
  ) STRICT;`);
  // Even a block and immediate unblock between two polls ends a consent.
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='social_blocks'").get()){
    db.exec(`CREATE TRIGGER IF NOT EXISTS raft_shell_block AFTER INSERT ON social_blocks
    BEGIN
      INSERT OR REPLACE INTO raft_shell_closed(account,card,code,station,reason)
        SELECT host,id,code,station,'cancel' FROM raft_shell_cards
        WHERE (host=NEW.actor AND guest=NEW.target) OR (guest=NEW.actor AND host=NEW.target);
      INSERT OR REPLACE INTO raft_shell_closed(account,card,code,station,reason)
        SELECT guest,id,code,station,'cancel' FROM raft_shell_cards
        WHERE (host=NEW.actor AND guest=NEW.target) OR (guest=NEW.actor AND host=NEW.target);
      DELETE FROM raft_shell_cards WHERE (host=NEW.actor AND guest=NEW.target) OR
        (guest=NEW.actor AND host=NEW.target);
    END;`);
  }
  const sql=s=>db.prepare(s);
  const byAccount=sql('SELECT * FROM raft_shell_cards WHERE id=(SELECT card FROM raft_shell_seats WHERE account=?)');
  const byId=sql('SELECT * FROM raft_shell_cards WHERE id=?');
  const atPort=sql("SELECT * FROM raft_shell_cards WHERE station=? AND side=? AND stage='posted' AND expires>? ORDER BY expires,id LIMIT ?");
  const codeExists=sql('SELECT 1 FROM raft_shell_cards WHERE station=? AND code=?');
  const create=sql("INSERT INTO raft_shell_cards VALUES(?,?,?,?,NULL,?,?,'posted',?)");
  const invite=sql("UPDATE raft_shell_cards SET stage='asked',guest=?,expires=?,proof=? WHERE id=? AND stage='posted'");
  const bind=sql('INSERT INTO raft_shell_seats VALUES(?,?)');
  const unpost=sql('DELETE FROM raft_shell_cards WHERE id=?');
  const dropOld=sql('SELECT * FROM raft_shell_cards WHERE expires<=?');
  const stop=sql('INSERT OR REPLACE INTO raft_shell_closed VALUES(?,?,?,?,?)');
  const clear=sql('DELETE FROM raft_shell_closed WHERE account=?');
  const lastStop=sql('SELECT card AS swapId,code,station,reason FROM raft_shell_closed WHERE account=?');
  const receive=sql('INSERT INTO raft_shell_goods VALUES(?,?,?,?)');
  const latest=sql('SELECT settlement FROM raft_shell_goods WHERE account=? ORDER BY revision DESC LIMIT 1');
  const find=sql('SELECT settlement FROM raft_shell_goods WHERE account=? AND card=?');
  const log=sql('INSERT INTO raft_shell_receipts VALUES(?,?,?,?)');
  const prior=sql('SELECT signature,receipt FROM raft_shell_receipts WHERE account=? AND request_id=?');
  let task;
  function end(row,reason){
    if(unpost.run(row.id).changes&&reason){
      stop.run(row.host,row.id,row.code,row.station,reason);
      if(row.guest)stop.run(row.guest,row.id,row.code,row.station,reason);
    }
  }
  function number(port){
    for(let i=0;i<20;i++){
      const code=String(randomInt(10000,100000));
      if(!codeExists.get(port,code))return code;
    }
    reject('BUSY','码头正忙，稍后再试。');
  }
  function start(p,t){
    const side=camp(p.account);
    if(!Object.hasOwn(tracks,side))return {why:'camp'};
    const q=(task??=sql('SELECT ticket,accepted_at AS at FROM island_fossil_tasks WHERE account=? AND piece=?'))
      .get(p.account,tracks[side].piece);
    if(!q?.ticket||q.at>t)return {why:'quest'};
    const items=snapshot(p,side);
    if(!fits(p.inventory.items,items))return {why:'stock'};
    return {side,items,ticket:q.ticket,at:q.at};
  }
  function present(p,station){
    if(p.scene!=='beach'||p.server!==station||p.visitOwner||p.visitTeamId||mine.get(p.account)||legacy(p.account))return null;
    // Private scope on the authenticated live actor. This identifier is
    // replaced on every room departure, even a rapid disconnect/rejoin.
    const a=getLiveActor(p.account,{war:true});
    if(!a||!a.warVisit||a.owner||a.teamId||a.scene!=='beach'||a.server!==station||
       a.account!=null&&a.account!==p.account)return null;
    return a.warVisit;
  }
  function proof(p,b,t){
    const current=start(p,t);
    if(current.why)throw closed(current.why);
    if(!same(b,current.items))throw closed('stock');
    const visit=present(p,p.server);
    if(!visit)throw closed('left');
    return {...current,visit,name:p.name};
  }
  function changed(p,source,row,t){
    if(present(p,row.station)!==source.visit||p.name!==source.name)return 'left';
    const fresh=start(p,t);
    if(fresh.why)return fresh.why;
    if(fresh.side!==source.side||fresh.ticket!==source.ticket||fresh.at!==source.at)return 'quest';
    if(!same(fresh.items,source.items))return 'stock';
    return '';
  }
  function inspect(row,t){
    if(!row)return {};
    const old=JSON.parse(row.proof);
    let why=t>=row.expires?'time':row.guest&&blocked?.(row.host,row.guest)?'blocked':'';
    const a=requireProfile(row.host),b=row.guest&&requireProfile(row.guest);
    if(!why)why=changed(a,old.a,row,t);
    if(!why&&b)why=changed(b,old.b,row,t);
    if(!why&&b&&old.a.side!==other(old.b.side))why='quest';
    if(why){end(row,why);return {why};}
    return {row,a,b,old};
  }
  function view(p,t){
    const {account:owner,server:station}=p;
    const found=inspect(byAccount.get(owner),t);
    const own=start(p,t),closed=lastStop.get(owner),prior=latest.get(owner);
    const state={owner,station,can:own.why||'ready',offers:[],current:null,
      closed:closed?{...closed}:null,last:prior?JSON.parse(prior.settlement):null};
    if(found.row){
      const {row,old}=found,hosting=row.host===owner;
      const self=hosting?old.a:old.b,peer=hosting?old.b:old.a;
      state.current={...publicCard(row),...self.items,hosting,stage:row.stage,pair:old.pair,peer:peer?.name??''};
    }else if(!own.why){
      const list=atPort.all(station,other(own.side),t,exchange.maximum);
      for(const candidate of list){
        if(blocked?.(owner,candidate.host))continue;
        const {row,old}=inspect(candidate,t);
        if(row)state.offers.push({...publicCard(row),peer:old.a.name,give:old.a.items.give,want:old.a.items.want});
      }
    }
    return state;
  }
  function publish(p,b,t){
    const a=proof(p,b,t);
    for(const q of dropOld.all(t))end(q,'time');
    const id=randomUUID(),code=number(p.server),expires=t+exchange.notice;
    requireWrite(create.run(id,code,p.server,p.account,a.side,expires,JSON.stringify({a,pair:null})));
    requireWrite(bind.run(p.account,id));clear.run(p.account);
    return {swapId:id,code,pair:null,expires};
  }
  function join(p,b,t,row,old){
    if(row.stage!=='posted'||row.host===p.account||row.station!==p.server||blocked?.(row.host,p.account))
      reject('GONE','这张牌已不可用，请刷新换物牌。');
    const guest=proof(p,b,t);
    if(guest.side!==other(row.side))reject('SIDE','同阵营要找另一队的伙伴交换。');
    const pair=randomUUID(),expires=t+exchange.consent;
    const state=JSON.stringify({...old,pair,b:guest});
    requireWrite(invite.run(p.account,expires,state,row.id));
    requireWrite(bind.run(p.account,row.id));clear.run(p.account);
    return {code:row.code,pair,expires};
  }
  function deliver(p,q,row,pair,t){
    const {give,want,before,owned}=q.items;
    const bill={owner:p.account,swapId:row.id,station:row.station,at:t,code:row.code,pair,
      give,want,before,owned,after:before-1,received:owned+1,revision:p.revision};
    requireWrite(receive.run(p.account,row.id,p.revision,JSON.stringify(bill)));
    return bill;
  }
  function exchangeBoth(found,b,t){
    const {a,b:guest,old,row}=found;
    if(!same(old.a.items,b)||!guest||a.account!==b.owner||old.a.items.give!==old.b.items.want||
       old.b.items.give!==old.a.items.want)reject('PAIR','请重新核对交换的两件物品。');
    // Preflight BOTH backpacks at submission. Both outgoing items first:
    // a single item stack may free the last slot in an otherwise full bag.
    for(const [p,q] of [[a,old.a],[guest,old.b]])take(p.inventory.items,q.items.give);
    for(const [p,q] of [[a,old.a],[guest,old.b]])give(p.inventory.items,q.items.want);
    persist(a);persist(guest);
    const settlement=deliver(a,old.a,row,old.pair,t);
    deliver(guest,old.b,row,old.pair,t);
    end(row);return {settlement,code:row.code};
  }
  function action(p,b,t){
    const signature=verify(b,uuid);
    if(b.owner!==p.account)reject('OWNER','角色已经变化，请重新查看换物牌。');
    const old=prior.get(p.account,b.requestId);
    if(old){
      if(old.signature!==signature)reject('REUSE','原单内容不符，请先核对。');
      return {profile:p,receipt:JSON.parse(old.receipt),replayed:true};
    }
    if(b.action==='checkSwap')reject('NO_ORDER','没有查到这笔操作，请刷新查看换物牌。');
    if(b.station!==p.server)reject('STATION','站台变了，请重新查看换物牌。');
    if(b.action==='readSwap'){
      const past=find.get(p.account,b.swapId);
      if(!past)reject('NO_ORDER','没有查到本人的这笔交换。');
      return {profile:p,receipt:{...b,at:t,settlement:JSON.parse(past.settlement)},replayed:true};
    }
    if(b.action!=='cancelSwap'&&isDeploymentDraining?.())reject('PAUSE','正在更新，请稍后再打开换物牌。',503);
    const mine=inspect(byAccount.get(p.account),t);
    let patch;
    if(b.action==='postSwap'||b.action==='askSwap'){
      if(mine.row)throw closed('busy');
      if(b.action==='postSwap')patch=publish(p,b,t);
      else{
        const row=byId.get(b.swapId);
        if(!row||row.station!==p.server||row.stage!=='posted'||blocked?.(row.host,p.account))
          reject('GONE','换物牌已被接下或撤下，请重新查看。');
        const open=inspect(row,t);
        if(!open.row)return {error:closed(open.why)};
        patch=join(p,b,t,row,open.old);
      }
    }else{
      if(!mine.row)return {error:closed(mine.why)};
      if(mine.row.id!==b.swapId||mine.old.pair!==b.pair)
        reject('STALE','人选已变，请重新查看双方的换物牌。');
      if(b.action==='cancelSwap'){
        patch={code:mine.row.code};end(mine.row,'cancel');
      }else{
        if(mine.row.stage!=='asked'||mine.row.host!==p.account||!b.pair)
          reject('HOST','请等挂牌的伙伴本人确认。');
        patch=exchangeBoth(mine,b,t);
        p=mine.a;
      }
    }
    const receipt={...b,...patch,at:t};
    requireWrite(log.run(p.account,b.requestId,signature,JSON.stringify(receipt)));
    return {profile:p,receipt,replayed:false};
  }
  const busy=(account,t)=>!!inspect(byAccount.get(account),t).row;
  function depart(account){
    const row=byAccount.get(account);if(row)end(row,'left');
  }
  return {view,action,busy,depart,used:(a,key)=>!!prior.get(a,key)};
}
