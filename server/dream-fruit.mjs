import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 7k7k, 2012-08-02 (506881, 506878). Only the six bubbles at 200 m
// are documented. Flowering at 3 m, intermediate tiers, the ceiling and
// the 0.1 m growth per fruit are local continuations of the recorded vine.
export const FRUIT=Object.freeze({
  currency:'60020',regrowMs:300000,daily:100,perFriend:1,min:1,max:5,
  tiers:Object.freeze([30,100,500,1000,1500,2000])
});
const dayMs=86400000,offset=8*3600000;
const dayStart=t=>Math.floor((t+offset)/dayMs)*dayMs-offset;
const fail=(code,message)=>{throw new ApiError(409,'DREAM_'+code,message);};
export function drawWings(trial){
  const {min,max}=trial||FRUIT;
  return randomInt(min,max+1);
}
export const flowering=data=>!!data.text&&data.height>=FRUIT.tiers[0];
export function inGarden(getLiveActor,p,owner,ctx){
  const live=ctx?.sessionId&&getLiveActor?.(p.account,{sessionId:ctx.sessionId});
  return !!(live&&['home','homeEarly'].includes(p.scene)&&live.server===p.server&&live.scene===p.scene&&
    live.owner===owner&&(p.visitOwner||p.account)===owner&&live.teamId==null&&p.visitTeamId==null);
}

export function createDreamFruit({db,getLiveActor}){
  db.exec(`CREATE INDEX IF NOT EXISTS dream_actor_pops ON dream_receipts(actor,created_at,owner)
      WHERE kind IN ('pop','fruit','eventPop');
    CREATE TABLE IF NOT EXISTS dream_fruit_results(
      receipt TEXT PRIMARY KEY REFERENCES dream_receipts(id) ON DELETE CASCADE,
      bubble_id TEXT NOT NULL UNIQUE,detail TEXT NOT NULL CHECK(json_valid(detail))
    ) STRICT;`);
  const daily=db.prepare(`SELECT count(*) AS total,count(*) FILTER(WHERE owner=?) AS visits
    FROM dream_receipts WHERE actor=? AND created_at>=? AND created_at<? AND kind IN ('pop','fruit','eventPop')`);
  const prior=db.prepare(`SELECT f.detail FROM dream_fruit_results f JOIN dream_receipts r ON f.receipt=r.id
    WHERE f.bubble_id=? AND r.actor=? AND r.owner=?`);
  const save=db.prepare('INSERT INTO dream_fruit_results VALUES(?,?,?)');
  function count(actor,owner,time){
    const day=dayStart(time);
    return {...daily.get(owner,actor,day,day+dayMs),resetAt:day+dayMs};
  }
  // The garden owns these IDs and cool-downs. A visitor never receives
  // a future ID. An earlier single bubble may still be visible on a client.
  function prepare(data,time){
    const capacity=FRUIT.tiers.filter(h=>h<=data.height).length;
    let changed=false;
    if(!Array.isArray(data.fruit)){data.fruit=[];changed=true;}
    while(data.fruit.length<capacity){
      const cloud=!data.fruit.length&&data.bubble?.expiresAt>time?data.bubble:null;
      data.fruit.push({id:cloud?.id||randomUUID(),readyAt:cloud?.createdAt??time});
      changed=true;
    }
    if(data.bubble||data.nextBubbleAt!=null){
      data.bubble=null;data.nextBubbleAt=null;changed=true;
    }
    return changed;
  }
  function quota(p,owner,ctx,time,event){
    const {total,visits,resetAt}=count(p.account,owner,time);
    const blocked=!inGarden(getLiveActor,p,owner,ctx)?'room':
      event?null:total>=FRUIT.daily?'daily':p.account!==owner&&visits>=FRUIT.perFriend?'friend':null;
    return {total,resetAt,blocked};
  }
  function show(dream,data,p,ctx,time){
    const owner=dream.owner.account,event=dream.viewer.bubbles;
    const {total,resetAt,blocked}=quota(p,owner,ctx,time,event);
    const slots=(data.fruit||[]).map(({id,readyAt},index)=>({
      index,readyAt,...(!blocked&&readyAt<=time&&{id})
    }));
    const first=slots.find(s=>s.id),pending=slots.filter(s=>s.readyAt>time).map(s=>s.readyAt);
    const next=pending.length?Math.min(...pending):null;
    dream.harvest={slots,next,total,resetAt,blocked};
    dream.viewer.canPop=!!first;
    dream.bubble=first?{id:first.id,createdAt:first.readyAt}:null;
    dream.nextBubbleAt=first||blocked==='room'?null:blocked?resetAt:next;
    dream.popsRemaining=blocked?0:Math.max(0,FRUIT.daily-total);
    dream.resetAt=resetAt;
    if(event)event.wings=event.wings&&total<FRUIT.daily;
  }
  function pick(data,p,owner,ctx,time,event,id,receipt,balance,trial){
    const {total,resetAt,blocked}=quota(p,owner,ctx,time,event);
    if(blocked==='room')fail('EVENT_ROOM','请先回到这座小家院子，等房间连好再扎泡泡。');
    if(blocked==='daily')fail('DAILY_LIMIT','今天已扎满 100 个泡泡，明天再来吧。');
    if(blocked==='friend')fail('FRIEND_LIMIT','今天已在这位朋友家扎过泡泡了，去其他朋友家看看吧。');
    const index=data.fruit?.findIndex(s=>s.id===id&&s.readyAt<=time)??-1;
    if(index<0)fail('BUBBLE_GONE','这个泡泡已经消失，稍后再来看看吧。');
    const readyAt=time+FRUIT.regrowMs;
    data.fruit[index]={id:randomUUID(),readyAt};
    const points=total<FRUIT.daily&&(!event||event.wings)?drawWings(trial):0;
    const earned=Math.max(0,Math.min(1000000-balance,points));
    const fruit={receipt,bubbleId:id,index,readyAt,ordinal:total+1,resetAt,currency:FRUIT.currency,earned,...(trial&&{trialUntil:trial.expiresAt})};
    return fruit;
  }
  function replay(p,owner,ctx,id){
    const old=prior.get(id,p.account,owner);
    if(!old)return null;
    if(!inGarden(getLiveActor,p,owner,ctx))fail('EVENT_ROOM','请回到这座小家院子查看原收据。');
    const fruit=JSON.parse(old.detail);
    return {fruit,replayed:true,receiptId:fruit.receipt,dreamValueEarned:fruit.earned,message:'已返回原来的扎泡泡结果。'};
  }
  function record(fruit){save.run(fruit.receipt,fruit.bubbleId,JSON.stringify(fruit));}
  return {prepare,count,show,pick,record,replay};
}
