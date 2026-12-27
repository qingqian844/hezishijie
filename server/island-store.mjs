import {createAntMall,isAntHat} from './ant-mall.mjs';
import {randomInt,randomUUID} from 'node:crypto';
import {islandRescue,aidFields,checkAid} from './island-rescue.mjs';
import {islandJournal,journalRoom,journalFields} from './island-journal.mjs';
import {issue,play,outing,replayOuting} from '../public/legacy/canvas/island/board.mjs';
import {WORLD_BATTLE_RULES,WORLD_BATTLE_ITEMS} from './world-battle-catalog.mjs';
import {adjustWorldItems,itemCount} from './world-ammo.mjs';
import {activities,fieldTrips,islandItems,islandItem,supplies,tokens} from './island-catalog.mjs';
import {count,take,give,fail,invalid} from './island-inventory.mjs';

// config.xml 12112、12113。蚂蚁商城按件出售，路易88原有六件货不变。
const ammoShelf=new Map([['12112','fireball'],['12113','icebomb']]);
const ammoPrice=5;
const requestFields=new Map([
  ...journalFields,...aidFields,
  ['resupply',['item','quantity','unitPrice','scene','server']],
  ['ant-hat',['item','price','currency','scene','server','ticket','confirmed']],
  ['ant-wand',['item','price','currency','scene','server','ticket','confirmed']],
  ['ant-ammo',['item','quantity','unitPrice','scene','server']],
  ['buy',['item','quantity']],['exchange',['item','quantity']],
  ['start',['game','boost']],['finish',['game','round','moves']]
]);
function validate(body){
  const {action,requestId,item,quantity,game,boost,round,moves}=body||{};
  const fields=action==='revive'&&Object.hasOwn(body,'needs')?
    (Object.hasOwn(body,'task')?['piece','needs','task']:['piece','needs']):requestFields.get(action);
  if(!fields||Array.isArray(body)||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
    Object.keys(body).length!==fields.length+2||!fields.every(key=>Object.hasOwn(body,key)))invalid();
  if(aidFields.has(action)){checkAid(body);return fields;}
  if(action==='revive'&&Object.hasOwn(body,'task')&&
     (typeof body.task!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.task)))invalid();
  if(action==='revive'&&Object.hasOwn(body,'needs')&&
     (!Array.isArray(body.needs)||body.needs.length>2||!body.needs.every(id=>typeof id==='string'&&/^[0-9]{5}$/.test(id))))invalid();
  if(journalFields.has(action))return fields;
  if(action==='ant-hat'||action==='ant-wand'){
    const offered=action==='ant-hat'?isAntHat(item,body.currency):item==='princessWand'&&body.currency==='coins';
    if(body.scene!=='termitarium'||!Number.isSafeInteger(body.server)||body.server<=0||!offered||
      body.confirmed!==true||!Number.isSafeInteger(body.price)||body.price<=0||
      typeof body.ticket!=='string'||!/^[0-9a-f]{32}$/.test(body.ticket))invalid();
  }else if(action==='ant-ammo'){
    if(body.scene!=='termitarium'||!Number.isSafeInteger(body.server)||body.server<=0||
      !ammoShelf.has(item)||![1,10].includes(quantity)||body.unitPrice!==ammoPrice)invalid();
  }else if(action==='resupply'){
    if(!['matou','beach'].includes(body.scene)||!Number.isSafeInteger(body.server)||body.server<=0||
      !supplies.includes(item)||quantity!==1||body.unitPrice!==islandItem(item).price)invalid();
  }else if(action==='buy'||action==='exchange'){
    if(!(action==='buy'?supplies:tokens).includes(item)||!Number.isInteger(quantity)||quantity<1||quantity>99)invalid();
  }else{
    const trip=fieldTrips.some(a=>a.key===game);
    if(!trip&&!activities.some(a=>a.key===game)||trip&&boost!==undefined&&boost!==false)invalid();
    if(action==='start'?typeof boost!=='boolean':typeof round!=='string'||!/^[a-f0-9-]{36}$/.test(round)||
      !Array.isArray(moves)||moves.length>20||!moves.every(i=>Number.isInteger(i)&&i>=0&&i<20))invalid();
  }
  return fields;
}
export function createIslandStore({otterHooks,antMall,sagaRound,db,one,run,transaction,now,requireProfile,persist,getLiveActor}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS island_rounds(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, game TEXT NOT NULL,
      server INTEGER NOT NULL, round TEXT NOT NULL, camp TEXT NOT NULL, board TEXT NOT NULL CHECK(json_valid(board)),
      PRIMARY KEY(account,game)) STRICT;
    CREATE TABLE IF NOT EXISTS island_points(
      server INTEGER NOT NULL, account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      camp TEXT NOT NULL, game TEXT NOT NULL, wins INTEGER NOT NULL, PRIMARY KEY(server,account,camp,game)) STRICT;
    CREATE TABLE IF NOT EXISTS island_receipts(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, request_id TEXT NOT NULL,
      receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)) STRICT;`);
  const caps=antMall&&createAntMall(antMall);
  const aid=islandRescue({db,one,run});
  const journal=islandJournal({db,one,run,now,transaction,getLiveActor,requireProfile,persist});
  const campOf=account=>one('SELECT camp FROM world_battle_camps WHERE account=?',account)?.camp||'';
  const rounds=account=>db.prepare('SELECT * FROM island_rounds WHERE account=?').all(account);
  function current(account,ctx,room){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!==live.scene||p.server!==live.server||room&&room!==p.scene)
      fail('ROOM','请回到对应场景，等房间连接好再打开罗盘。');
    return p;
  }
  function view(p,extra={}){
    const {account,server,scene}=p,bag=p.inventory.items,open=rounds(account);
    const camp=campOf(account);
    const totals=db.prepare('SELECT camp,SUM(wins) AS n FROM island_points WHERE server=? GROUP BY camp').all(server);
    const personal=db.prepare('SELECT game,SUM(wins) AS n FROM island_points WHERE server=? AND account=? GROUP BY game').all(server,account);
    const camps=WORLD_BATTLE_RULES.camps.map(({id,name})=>({id,name,points:totals.find(c=>c.camp===id)?.n||0}));
    const items=islandItems.map(item=>({...item,quantity:count(bag,item.id)}));
    const ammo=scene==='termitarium'?[...ammoShelf].map(([id,weapon])=>({
      id,weapon,name:WORLD_BATTLE_ITEMS[weapon].name,unitPrice:ammoPrice,quantity:itemCount(bag,weapon)
    })):undefined;
    const games=activities.map(a=>{
      const r=open.find(row=>row.game===a.key);
      return {...a,wins:personal.find(row=>row.game===a.key)?.n||0,
        saved:r?{id:r.round,board:JSON.parse(r.board),camp:r.camp,server:r.server}:null};
    });
    const shop=ammo&&caps?caps.quote(p,now()):null;
    return {profile:p,...(shop||{}),island:{account,server,scene,camp,camps,items,games,supplies,tokens,...(ammo?{ammo}:{}),rescue:aid.read(p),journal:journal.info(p,open),rule:'local-island-v1'},...extra};
  }
  function islandAction(account,body,ctx){
    const fields=validate(body);
    const {action,game,item,quantity,boost,requestId}=body;
    const activity=activities.find(a=>a.key===game);
    const trip=fieldTrips.find(a=>a.key===game);
    const event=journalFields.has(action),rescue=aidFields.has(action);
    const wand=action==='ant-wand',hat=action==='ant-hat',ammo=action==='ant-ammo',stall=action==='resupply';
    const room=rescue?'beach':stall||ammo||hat||wand?body.scene:event?journalRoom(body):trip?.room||activity?.room||(action==='buy'?'termitarium':'bank');
    return transaction(()=>{
      const p=current(account,ctx,room),bag=p.inventory.items;
      if(rescue&&(p.server!==body.server||p.visitOwner||p.visitTeamId))fail('ROOM','请回到本线海滩。');
      if((ammo||hat||wand)&&(p.server!==body.server||p.visitOwner||p.visitTeamId))fail('ROOM','请回到原站台的蚂蚁商城。');
      if(stall&&(p.server!==body.server||p.visitOwner||p.visitTeamId))fail('ROOM','请回到刚才的路易88补给摊。');
      const prior=one('SELECT receipt FROM island_receipts WHERE account=? AND request_id=?',account,requestId);
      if(prior){
        const saved=JSON.parse(prior.receipt);
        if(saved.action!==action||action==='revive'&&
           ['needs','task'].some(k=>Object.hasOwn(saved,k)!==Object.hasOwn(body,k))||
           fields.some(k=>JSON.stringify(body[k])!==JSON.stringify(saved[k])))
          fail('CONFLICT','这张收据不是同一次操作。');
        return view(p,{receipt:saved,replayed:true});
      }
      const receipt={...body,at:now(),changed:false};
      let updated=p;
      if(wand)updated=caps.buyWand(p,receipt,getLiveActor(account,{sessionId:ctx.sessionId}));
      else if(hat)caps.buy(p,receipt,getLiveActor(account,{sessionId:ctx.sessionId}));
      else if(rescue)aid.act(p,receipt);
      else if(event)journal.perform(p,receipt);
      else if(ammo){
        const cost=ammoPrice*quantity;
        if(p.coins<cost)fail('COINS','随身盒币不够，请先到银行取款。');
        const weapon=ammoShelf.get(item);
        p.inventory.items=adjustWorldItems(bag,weapon,quantity,()=>fail('FULL','道具背包已满，请先整理。'));
        p.coins-=cost;
        Object.assign(receipt,{changed:true,coins:-cost,weapon});
      }else if(stall||action==='buy'||action==='exchange'){
        const cost=islandItem(item).price*quantity;
        if(stall||action==='buy'){
          if(p.coins<cost)fail('COINS','随身盒币不够，请先到银行取款。');
          give(bag,item,quantity);receipt.coins=-cost;
        }else{
          take(bag,item,quantity);receipt.coins=cost;
        }
        p.coins+=receipt.coins;receipt.changed=true;
      }else if(action==='start'){
        if(rounds(account).some(r=>r.game===game))fail('BUSY','还有一局未完成，请继续上次的挑战。');
        if(boost){take(bag,activity.tool);receipt.changed=true;}
        const board=trip?outing(game,randomInt):issue(game,boost,randomInt),camp=campOf(account);
        receipt.round=randomUUID();
        run('INSERT INTO island_rounds VALUES(?,?,?,?,?,?)',account,game,p.server,receipt.round,camp,JSON.stringify(board));
        if(game==='fruit')otterHooks?.fruit(p,receipt.round,ctx);
        if(game==='bird'&&!p.visitOwner&&!p.visitTeamId)sagaRound?.(account,'bird',p.server,p.scene,receipt.round);
      }else{
        const r=rounds(account).find(r=>r.game===game);
        if(!r||r.round!==body.round)fail('ROUND','本局已结束或已经换题，请重新打开。');
        const result=(trip?replayOuting:play)(JSON.parse(r.board),body.moves);
        if(!result?.over)fail('STEPS','还没完成这局，检查一下走法吧。');
        receipt.won=result.won;
        if(result.won&&trip){
          receipt.rewards=trip.rewards;
          for(const id of trip.rewards)give(bag,id);
          receipt.changed=true;
        }else if(result.won){
          const token=r.camp==='tuzhu'?'12079':r.camp==='konglong'?'12080':activity.token;
          receipt.rewards=[token,...(activity.extra?[activity.extra]:[])];
          for(const id of receipt.rewards)give(bag,id);
          receipt.changed=true;
          // Credit the server and side that launched this round only. Re-sale
          // and exchanging a token must not change any of the points.
          run(`INSERT INTO island_points VALUES(?,?,?,?,1)
            ON CONFLICT(server,account,camp,game) DO UPDATE SET wins=wins+1`,r.server,account,r.camp,game);
        }
        if(game==='fruit'&&result.won&&r.server===p.server)otterHooks?.fruit(p,r.round,ctx,true);
        if(game==='bird'&&r.server===p.server&&!p.visitOwner&&!p.visitTeamId&&
           sagaRound?.(account,'bird',p.server,p.scene,r.round,true))receipt.sagaStage=8;
        run('DELETE FROM island_rounds WHERE account=? AND game=?',account,game);
      }
      if(receipt.changed&&!wand)persist(p);
      run('INSERT INTO island_receipts VALUES(?,?,?)',account,requestId,JSON.stringify(receipt));
      return view(updated,{receipt,replayed:false});
    });
  }
  return {settleDada:journal.settleDada,getIsland:(account,ctx)=>view(current(account,ctx)),islandAction};
}
