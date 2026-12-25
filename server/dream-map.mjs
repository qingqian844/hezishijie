// The August 2012 parchment uses five fragments of its own. A dinosaur
// fragment, a spirit compass or a mission key must never pay for this map.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'DREAM_MAP_'+code,message);};
const tiers=['bronze','silver','gold'];
const prizes={bronze:30,silver:60,gold:120};
const cost=5,goldPrice=79;
const canPay=s=>s.map?.found&&s.map.tier==='gold'&&s.beanStep===3&&s.keys===0;
// The shared counter also works on browsers without crypto.randomUUID().
const walletId=id=>id.replace(/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/,'$1-$2-$3-$4-$5');
const choices=[
  {answers:['star','paw','carrot'],correct:'paw'},
  {answers:['sun','moon','flower'],correct:'moon'},
  {answers:['bridge','grove','bell'],correct:'bridge'}
];
const blank=()=>({revision:0,pieces:0,attempts:0,crafted:0,beanStep:0,keys:0,map:null,lastOpen:null,lastDrop:null});
const signature=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,32);
const forms={bean:['step','choice'],sew:['replace'],seek:['mapId'],open:['mapId','method'],
  unlock:['mapId','price','currency','walletRevision','expectedBalance','confirmed']};
function check(body){
  const {action,ticket,requestId}=body||{};
  const allowed=typeof action==='string'&&Object.hasOwn(forms,action)&&['action','ticket','requestId',...forms[action]];
  if(!allowed||Array.isArray(body)||typeof requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(requestId)||
     typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||Object.keys(body).length!==allowed.length||
     !allowed.every(key=>Object.hasOwn(body,key)))fail('FORM','请重新读取羊皮卷。',400);
  const id=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
  if(action==='bean'&&(!Number.isSafeInteger(body.step)||!choices[body.step]?.answers.includes(body.choice))||
     action==='sew'&&body.replace!==null&&!id(body.replace)||
     ['seek','open','unlock'].includes(action)&&!id(body.mapId)||
     action==='open'&&!['key','free'].includes(body.method))fail('FORM','请选择图上的操作。',400);
  if(action==='unlock'&&(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(walletId(requestId))||
    body.price!==goldPrice||body.currency!=='crystals'||body.confirmed!==true||
    ![body.walletRevision,body.expectedBalance].every(n=>Number.isSafeInteger(n)&&n>=0)))
    fail('QUOTE','请确认本次要消耗 79 盒晶。',400);
  return signature(...allowed.map(key=>body[key]));
}

export function createDreamMap({db,now,transaction,requireProfile,persist,getLiveActor,isDeploymentDraining,readWallet,purchaseBoxCrystalItem}){
  db.exec('CREATE TABLE IF NOT EXISTS dream_maps('+
    'account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data))) STRICT;'+
    'CREATE TABLE IF NOT EXISTS dream_map_drops('+
    'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,source TEXT NOT NULL,source_id TEXT NOT NULL,'+
    'attempt INTEGER NOT NULL CHECK(attempt>0),detail TEXT NOT NULL CHECK(json_valid(detail)),'+
    'PRIMARY KEY(account,source,source_id),UNIQUE(account,attempt)) STRICT;'+
    'CREATE TABLE IF NOT EXISTS dream_map_actions('+
    'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,'+
    'signature TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),PRIMARY KEY(account,request_id)) STRICT;');
  const select=db.prepare('SELECT data FROM dream_maps WHERE account=?');
  const read=account=>{const row=select.get(account);return row?JSON.parse(row.data):blank();};
  const put=db.prepare('INSERT INTO dream_maps VALUES(?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data');
  const findDrop=db.prepare('SELECT detail FROM dream_map_drops WHERE account=? AND source=? AND source_id=?');
  const logDrop=db.prepare('INSERT INTO dream_map_drops VALUES(?,?,?,?,?)');
  const findAction=db.prepare('SELECT * FROM dream_map_actions WHERE account=? AND request_id=?');
  const logAction=db.prepare('INSERT INTO dream_map_actions VALUES(?,?,?,?)');
  function save(account,state){
    state.revision++;
    if(![state.revision,state.pieces,state.attempts,state.crafted,state.beanStep,state.keys].every(v=>Number.isSafeInteger(v)&&v>=0)||
       state.beanStep>choices.length||state.keys>1)fail('LIMIT','羊皮卷上的记录已满。');
    put.run(account,JSON.stringify(state));
  }
  // Internal settlement hook. It shares the transaction with the race or duel result.
  // A miss is persisted too. Refreshing cannot reroll a finished event.
  function dropMapPiece(account,source,sourceId,time){
    if(!db.isTransaction||!['race','duel'].includes(source)||!sourceId)throw Error('Invalid map settlement');
    const old=findDrop.get(account,source,sourceId);
    if(old)return JSON.parse(old.detail);
    const s=read(account),attempt=++s.attempts,amount=attempt%4===0?0:1;
    s.pieces+=amount;
    const detail={source,sourceId,attempt,amount,pieces:s.pieces,time};
    s.lastDrop=detail;
    logDrop.run(account,source,sourceId,attempt,JSON.stringify(detail));save(account,s);
    return detail;
  }
  function here(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='4'||live.scene!=='4'||live.server!==p.server||p.visitOwner||live.owner||
      p.visitTeamId!=null||live.teamId!=null)fail('ROOM','请在巴拉布城东等场景连好，再打开羊皮卷。');
    return p;
  }
  const ticket=(p,ctx,s)=>signature('dreamMap',p.account,p.server,p.scene,ctx.sessionId,s.revision);
  function view(p,ctx,s,extra){
    return {profile:p,dreamMap:{...s,account:p.account,scene:p.scene,server:p.server,ticket:ticket(p,ctx,s),
      next:tiers[s.crafted%tiers.length],cost,goldPrice,prizes:{...prizes}},
      ...(canPay(s)||extra?.receipt?.action==='unlock'?{boxCrystals:readWallet(p.account)}:{}),...extra};
  }
  function getDreamMap(account,context){
    return view(here(account,context),context,read(account));
  }
  function pay(account,s,body){
    if(!canPay(s))fail('LOCK','只有用完迷糊豆任务的金钥匙，才可选择用盒晶开金箱。');
    const wallet=readWallet(account);
    if(body.walletRevision!==wallet.revision||body.expectedBalance!==wallet.balance)
      fail('WALLET','盒晶余额已更新，请重新确认。');
    const itemId='dream-map:'+s.map.id,requestId=walletId(body.requestId);
    const payment=purchaseBoxCrystalItem(account,{itemId,requestId,currency:'crystals',price:goldPrice},{
      resolveItem:()=>({id:itemId,name:'梦境寻宝金箱',currency:'crystals',price:goldPrice,purchasable:true}),
      // The enclosing map transaction grants the coins and consumes this exact chest.
      grantItem:()=>{}
    });
    const r=payment.receipt;
    if(payment.replayed||r?.kind!=='shopPurchase'||r.itemId!==itemId||r.requestId!==requestId||
      r.currency!=='crystals'||r.crystalsSpent!==goldPrice||r.balanceBefore!==wallet.balance||
      r.balanceAfter!==wallet.balance-goldPrice||r.walletRevision!==wallet.revision+1)
      fail('PAYMENT','盒晶收据没有核对上。');
    return r;
  }
  function dreamMapAction(account,body,context){
    const digest=check(body),{requestId,action}=body;
    return transaction(()=>{
      const p=here(account,context),s=read(account),old=findAction.get(account,requestId);
      if(old){
        if(old.signature!==digest)fail('CONFLICT','这张收据对应另一次操作。');
        return view(p,context,s,{receipt:JSON.parse(old.detail),replayed:true});
      }
      if(ticket(p,context,s)!==body.ticket)fail('STALE','羊皮卷已更新，请刷新后再试。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const receipt={action,requestId,ticket:body.ticket,changed:false,time:now(),revision:s.revision+1};
      if(action==='bean'){
        const step=s.beanStep;
        if(step!==body.step||!choices[step])fail('STEP','米诺的线索已变化，请重新查看。');
        const correct=choices[step].correct===body.choice;
        if(correct)s.beanStep++;
        const key=correct&&s.beanStep===choices.length?1:0;
        s.keys+=key;
        Object.assign(receipt,{step,choice:body.choice,correct,key});
      }else if(action==='sew'){
        if((s.map?.id??null)!==body.replace)fail('REPLACE','请确认要替换的旧图。');
        if(s.pieces<cost)fail('PIECES','集齐 5 张碎片才能合成。');
        s.pieces-=cost;
        s.map={id:randomUUID(),tier:tiers[s.crafted++%tiers.length],found:false};
        Object.assign(receipt,{mapId:s.map.id,tier:s.map.tier,replace:body.replace,spent:cost,pieces:s.pieces});
      }else{
        const map=s.map;
        if(!map||map.id!==body.mapId)fail('MAP','请先查看最新的藏宝图。');
        Object.assign(receipt,{mapId:map.id,tier:map.tier});
        if(action==='seek'){
          if(map.found)fail('FOUND','宝箱已找到。');
          map.found=true;
        }else{
          if(!map.found)fail('HIDDEN','请先跟着图上的 GO 找到宝箱。');
          const paid=action==='unlock',needsKey=!paid&&map.tier==='gold';
          const method=paid?'crystals':body.method;
          if(!paid&&method!==(needsKey?'key':'free'))fail('METHOD','请核对开箱方式。');
          if(needsKey&&!s.keys)fail('KEY','请先完成迷糊豆任务，或另合一张图。');
          const coins=prizes[map.tier],before=p.coins,after=before+coins;
          if(!Number.isSafeInteger(after)||after>1000000000)fail('FULL','盒币余额已满，宝箱仍会保留。');
          if(paid)receipt.payment=pay(account,s,body);
          if(needsKey)s.keys--;
          p.coins=after;persist(p);
          Object.assign(receipt,{changed:true,method,keySpent:Number(needsKey),coins,before,after});
          s.lastOpen={mapId:map.id,tier:map.tier,coins,time:receipt.time,method};
          s.map=null;
        }
      }
      save(account,s);logAction.run(account,requestId,digest,JSON.stringify(receipt));
      return view(p,context,s,{receipt,replayed:false});
    });
  }
  // Both versions of 迷糊豆 share the original one-time grant. A spent
  // key is still a completed quest. Keep the map, drops and wallet intact.
  const beanKey={
    read(account){
      const s=read(account);
      return {claimed:s.beanStep===choices.length,keys:s.keys};
    },
    finish(account){
      if(!db.isTransaction)throw Error('Missing story settlement');
      const s=read(account);
      if(s.beanStep===choices.length)return 0;
      s.beanStep=choices.length;s.keys++;save(account,s);return 1;
    }
  };
  return {getDreamMap,dreamMapAction,dropMapPiece,beanKey};
}
