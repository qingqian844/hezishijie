import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 7k7k 585670, 587661, 588001 and 594171. Local replay keeps the three
// weeks side by side. These short notes belong to the writer alone. Never
// put them in profiles, public topic bubbles, mood posts or notifications.
const gifts=[
  ['10369','奶泡泡盒帽','你知道 3D 电影《昆塔》吗？'],
  ['10370','嘎嘎的盒帽','你想对嘎嘎说什么？'], // The original wording is unknown.
  ['10374','菠菜的盒帽','8 月 2 日，《昆塔》来了，你想说些什么？']
];
const fail=(code,message,status=409)=>{throw new ApiError(status,'LEMON_'+code,message);};
const key=(...args)=>createHash('sha256').update(JSON.stringify(args)).digest('hex');
const places=['coffee2','book'];
function note(text){
  if(typeof text!=='string'||text.length>80||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(text))
    fail('TEXT','请写一行普通文字。',400);
  const value=text.trim().normalize('NFC');
  if(!value||Array.from(value).length>40||!/[^\s\p{M}]/u.test(value))
    fail('TEXT','写下 1 到 40 个字吧。',400);
  if(/(?:https?:|www\.|[0-9]{7,}|[\w.+-]+@[\w.-]+\.)/i.test(value))
    fail('TEXT','请勿填写联系方式或链接。',400);
  return value;
}
function parse(body){
  const extra={answer:['text'],claim:[],forget:[]};
  if(!body||Array.isArray(body)||typeof body.action!=='string'||!Object.hasOwn(extra,body.action))
    fail('FORM','请重新选择要做的事。',400);
  const fields=['action','item','scene','server','requestId','ticket','confirmed',...extra[body.action]];
  if(Object.keys(body).length!==fields.length||fields.some(k=>!Object.hasOwn(body,k))||
     !gifts.some(r=>r[0]===body.item)||!places.includes(body.scene)||!Number.isSafeInteger(body.server)||body.server<1||
     typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId)||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||body.confirmed!==true)
    fail('FORM','请重新核对本期的盒帽。',400);
  return body.action==='answer'?note(body.text):null;
}
export function createLemonHats({db,transaction,requireProfile,getLiveActor,persist,reserved,now,isDeploymentDraining}){
  db.exec('CREATE TABLE IF NOT EXISTS lemon_hat_cards('+
    'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,'+
    'action TEXT NOT NULL,item TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),message TEXT,'+
    'PRIMARY KEY(account,request_id),UNIQUE(account,action,item)) STRICT;');
  const mine=db.prepare('SELECT detail,message FROM lemon_hat_cards WHERE account=?');
  const old=db.prepare('SELECT detail,message FROM lemon_hat_cards WHERE account=? AND request_id=?');
  const add=db.prepare('INSERT INTO lemon_hat_cards VALUES(?,?,?,?,?,?)');
  const forget=db.prepare("UPDATE lemon_hat_cards SET message=NULL WHERE account=? AND item=? AND action='answer'");
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||!places.includes(p.scene)||live.scene!==p.scene||live.server!==p.server||
       live.owner||live.teamId||p.visitOwner||p.visitTeamId)
      fail('ROOM','请等人物进入盒子书屋或咖啡馆二楼。');
    return p;
  }
  function view(p){
    const {account,server,scene,revision}=p;
    const rows=mine.all(account).map(row=>({...JSON.parse(row.detail),...(row.message&&{text:row.message})}));
    const offers=gifts.map(([item,name,topic])=>{
      const receipt=action=>rows.find(r=>r.action===action&&r.item===item);
      const answer=receipt('answer'),claim=receipt('claim'),erased=receipt('forget');
      const owned=p.inventory.caps.some(r=>String(r[0])===item),listed=reserved(account,item);
      const ticket=op=>key('lemon',account,server,scene,item,op,topic,answer?.requestId).slice(0,32);
      const op=answer?'claim':'answer';
      return {item,name,topic,owned,listed,answer,claim,erased,
        ...(!claim&&!owned&&!listed&&{action:op,ticket:ticket(op)}),
        ...(answer?.text&&!erased&&{forgetTicket:ticket('forget')})};
    });
    return {account,server,scene,revision,offers};
  }
  function getLemonHats(account,ctx){
    const profile=current(account,ctx);
    return {lemon:view(profile),profile};
  }
  function lemonHatAction(account,body,ctx){
    const message=parse(body);
    const {action,item,scene,server,requestId,ticket}=body;
    return transaction(()=>{
      const p=current(account,ctx);
      if(scene!==p.scene||p.server!==server)fail('PLACE','请回到原站台和场景核对。');
      const saved=old.get(account,requestId);
      if(saved){
        const receipt=JSON.parse(saved.detail);
        if(receipt.action!==action||receipt.item!==item||receipt.ticket!==ticket||receipt.scene!==scene||
           receipt.server!==server||saved.message!==message)
          fail('REUSED','请重新核对上次的记录。');
        return {lemon:view(p),profile:p,receipt,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再试。',503);
      const offer=view(p).offers.find(g=>g.item===item);
      if(action==='forget'){
        if(offer.forgetTicket!==ticket)fail('ERASED','没有待清除的文字。');
        forget.run(account,item);
      }else{
        if(offer.owned||offer.claim)fail('OWNED','这顶盒帽已经收好了。');
        if(offer.listed)fail('LISTED','同款盒帽仍在寄售中。');
        if(action!==offer.action||ticket!==offer.ticket)fail('STEP','请先核对本期推推和礼物。');
        if(action==='claim'){
          if(p.inventory.caps.length>=10000)fail('FULL','请先整理盒帽栏。');
          p.inventory.caps.push([item,offer.name,0,'Infinity','lemon-gift-v1']);
        }
      }
      const receipt={action,item,scene,server,requestId,ticket,at:now()};
      add.run(account,requestId,action,item,JSON.stringify(receipt),message);
      if(action==='claim')persist(p);
      return {lemon:view(p),profile:p,receipt,replayed:false};
    });
  }
  return {getLemonHats,lemonHatAction};
}
