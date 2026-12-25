// app_102 / 308 / 1003. The public board exists only for the clients
// looking at it. It does not grant a role, an inventory item or chat rights.
import {randomUUID,randomInt} from 'node:crypto';
import {trafficOfficer} from './medals-store.mjs';
import {boardFor as here,moves,channelOK,shiftMs,requestMs} from '../public/legacy/canvas/duty/stops.mjs';

export function createDutyBoard({store,rooms,accounts,scope,send,allowed,now=Date.now,choose=randomInt}){
  const boards=new Map(),viewers=new Map();
  const exact=(packet,keys)=>Object.keys(packet).length===keys.length&&keys.every(k=>Object.hasOwn(packet,k));
  function valid(c,traffic=c.scene==='1'){
    if(!here(c.scene,traffic)||!c.room||c.removed||c.ws.readyState!==1||!rooms.get(c.room)?.has(c)||accounts.get(c.account)!==c)return false;
    try{
      const session=store.readSessionValidity(c.cookie);
      if(session?.account!==c.account||session.sessionId!==c.sessionId)return false;
      store.assertIpAllowed?.(c.ip);
      return true;
    }catch{return false;}
  }
  function blocked(a,b){
    if(!a||!b||a===b)return false;
    try{return store.isSocialBlocked(a.c.account,b.c.account)!==false;}
    catch{return true;}
  }
  const label=v=>String(v.c.profile?.name||'小盒子').slice(0,24);
  const site=(r,id)=>r.stops.some(p=>p[0]===id);
  function tell(v,packet){
    if(v.c.room===v.r.key&&!v.c.removed)
      send(v.c,{type:v.r.traffic?'traffic':'duty',...scope(v.c),account:v.c.account,channel:v.channel,...packet});
  }
  function error(v,message){tell(v,{error:message});}
  function next(r){
    const pool=r.stops.map(row=>row[0]).filter(id=>!r.practice.includes(id));
    r.lesson={id:randomUUID(),target:pool[choose(pool.length)]};
  }
  function visible(v,time,message){
    const r=v.r,officer=r.officer,mine=officer===v,hide=blocked(v,officer);
    const asking=r.requests.get(v),first=mine&&r.requests.values().next().value;
    // A question only goes to its author and the guide. Names aren't account
    // selectors. A stale screen cannot answer a future question or shift.
    const question=first||asking;
    const task=question?{id:question.id,target:question.target,remaining:question.end-time,
      ...(first?{name:label(first.viewer),waiting:r.requests.size}:{})}:null;
    const duty={
      // Only the viewer needs to know whether they can serve on the island.
      ...(v.islandUntil!=null?{island:v.islandUntil>time}:{}),
      open:!officer,mine,officer:officer&&!hide?label(officer):'',qualified:v.qualified,
      remaining:officer?r.end-time:0,shift:officer&&!hide?r.shift:'',
      task,answer:v.answer,done:mine?r.practice.length:0,
      lesson:mine&&!first&&r.lesson?{...r.lesson}:null
    };
    tell(v,{duty,...(message?{message}:{})});
  }
  function update(r,time,who,message){
    for(const v of r.list)visible(v,time,v===who?message:undefined);
  }
  function reset(r){
    r.requests.clear();r.officer=null;r.shift='';r.end=0;r.lesson=null;r.practice=[];
  }
  function drop(v){
    const r=v.r;
    if(v===r.officer)reset(r);
    r.list.delete(v);viewers.delete(v.c);r.requests.delete(v);
    if(!r.list.size)boards.delete(r.id);
  }
  function leave(c){
    const v=viewers.get(c);if(!v)return;
    const r=v.r,dirty=v===r.officer||r.requests.has(v);
    drop(v);
    if(dirty&&r.list.size){const t=now();sweep(r,t);update(r,t);}
  }
  // Prune expired, disconnected or now blocked pairs before publishing or
  // awarding. No work for inactive maps and no per-player intervals.
  function sweep(r,time){
    let dirty=false;
    for(const v of r.list){
      if(v.islandUntil&&v.islandUntil<=time){v.islandUntil=0;dirty=true;}
      if(v.c.room!==r.key||!valid(v.c,r.traffic)){drop(v);dirty=true;}
    }
    if(r.officer&&(time>=r.end||r.traffic&&!trafficOfficer(r.officer.c.profile))){reset(r);dirty=true;}
    for(const [v,q] of r.requests){
      if(q.end<=time||blocked(r.officer,v)){r.requests.delete(v);dirty=true;}
    }
    return dirty;
  }
  function tick(time=now()){
    for(const r of boards.values())if(sweep(r,time))update(r,time);
  }
  function islandEnd(c,time){
    try{return store.trafficIslandUntil(c.account,time);}catch{return 0;}
  }
  function changed(c){
    const v=viewers.get(c);
    if(!v)return;
    const t=now(),{r}=v;
    if(v.islandUntil!=null)v.islandUntil=islandEnd(c,t);
    sweep(r,t);update(r,t);
  }
  function watch(c,channel,time,traffic){
    let v=viewers.get(c);
    if(v?.channel===channel&&v.r.key===c.room&&v.r.traffic===traffic){
      if(sweep(v.r,time))update(v.r,time);else visible(v,time);
      return;
    }
    leave(c);
    const id=(traffic?'traffic:':'duty:')+c.room;
    let qualified;
    try{qualified=traffic?store.hasTrafficCredit(c.account):store.hasDutyCredit(c.account);}
    catch{return send(c,{type:traffic?'traffic':'duty',...scope(c),account:c.account,channel,error:'轮值记录暂时无法读取，请稍后再试。'});}
    let r=boards.get(id);
    if(r&&sweep(r,time))update(r,time);
    if(!r||!r.list.size){
      r={id,key:c.room,traffic,stops:here(c.scene,traffic).items,list:new Set(),requests:new Map()};
      reset(r);boards.set(id,r);
    }
    v={c,channel,r,qualified,answer:null};
    if(traffic&&c.scene==='dinosaur')v.islandUntil=islandEnd(c,time);
    viewers.set(c,v);r.list.add(v);visible(v,time);
  }
  function earn(v){
    if(v.qualified&&!v.r.traffic)return true;
    try{
      const credit=v.r.traffic?store.recordTrafficCredit:store.recordDutyCredit;
      credit(v.c.account,{scene:v.c.scene,server:v.c.server,sessionId:v.c.sessionId});
      v.qualified=true;return true;
    }catch{error(v,'轮值记录没有保存，请再指一次。');return false;}
  }
  function receive(c,m){
    const traffic=m.type==='traffic';
    if(!traffic&&m.type!=='duty')return;
    if(m.scene!==c.scene||m.server!==c.server||!channelOK(m.channel)||!moves.includes(m.op)||!valid(c,traffic))return;
    const {op,channel}=m,time=now(),keys=['type','op','channel','scene','server'];
    const required={watch:[],leave:[],serve:[],finish:['shift'],ask:['shift','target'],cancel:['id'],
      point:['id','target'],practice:['shift'],choose:['id','target']}[op];
    if(!exact(m,keys.concat(required)))return;
    if(op==='watch'){
      if(allowed(c,'duty-watch',2,5))watch(c,channel,time,traffic);
      return;
    }
    const v=viewers.get(c);
    if(!v||v.channel!==channel||v.r.traffic!==traffic)return;
    if(op==='leave')return leave(c);
    const r=v.r;
    if(sweep(r,time))update(r,time);
    if(!r.list.has(v))return;
    if(!allowed(c,'duty-act',3,7))return error(v,'慢一点，让轮值板跟上吧。');
    const mine=r.officer===v;
    if(required.includes('target')&&!site(r,m.target))return error(v,'请用本地路牌。');
    if(required.includes('shift')&&(!r.officer||r.shift!==m.shift))
      return visible(v,time,'这一班已经换人啦。');
    if(!['cancel','finish'].includes(op)){
      try{store.assertCanSpeak?.(c.account,c.ip);}
      catch{return error(v,'当前不能使用轮值服务。');}
    }
    if(op==='serve'){
      if(r.officer)return visible(v,time,'这班已经有人了。');
      if(r.traffic&&!trafficOfficer(c.profile))return error(v,'请到小交警报名处领旗并戴上小红旗。');
      if(!allowed(c,'duty-serve',.2,2))return error(v,'请稍候再接班。');
      let end=time+shiftMs;
      if(traffic){
        try{
          const until=store.trafficShift(c.account,{scene:c.scene,server:c.server,sessionId:c.sessionId});
          if(!(until>time))return error(v,'本次岗位资格已过期。');
          end=Math.min(end,until);
        }catch{return error(v,c.scene==='dinosaur'?'恐龙岛要戴着小红旗，由密使上岗。':'请先核对当前岗位和小红旗。');}
      }
      r.shift=randomUUID();r.officer=v;r.end=end;v.answer=null;
      return update(r,time,v,'接班了！有朋友问路时，请为他选对路牌。');
    }
    if(op==='ask'){
      if(mine||blocked(v,r.officer))return error(v,'现在不能向这位轮值官问路。');
      if(r.requests.has(v))return visible(v,time,'先等这一次问路结束吧。');
      if(r.requests.size>=6||!allowed(c,'duty-ask',.15,2))return error(v,'请先看看路牌，稍后再问。');
      const q={viewer:v,id:randomUUID(),target:m.target,end:Math.min(time+requestMs,r.end)};
      v.answer=null;r.requests.set(v,q);
      visible(v,time);return visible(r.officer,time);
    }
    if(op==='cancel'){
      if(r.requests.get(v)?.id!==m.id)return visible(v,time);
      r.requests.delete(v);visible(v,time,'已收起问路条。');return visible(r.officer,time);
    }
    if(!mine)return visible(v,time,'当前没有接班。');
    if(op==='finish'){
      reset(r);return update(r,time,v,'本次轮值结束，谢谢你！');
    }
    const q=r.requests.values().next().value;
    if(op==='point'){
      if(!q||q.id!==m.id)return visible(v,time,'问路条已更换。');
      if(q.target!==m.target)return error(v,'朋友要找的不是这里，再看看路牌。');
      if(!earn(v))return;
      q.viewer.answer=q.target;r.requests.delete(q.viewer);
      visible(q.viewer,time,r.traffic?'收到小交警的指路啦！':'收到轮值官的指路啦！');
      return visible(v,time,'已经把路牌交给朋友。');
    }
    if(q)return visible(v,time,'先给朋友指路，再继续练习。');
    if(op==='practice'){
      if(r.practice.length>=3)r.practice=[];
      if(!r.lesson)next(r);
      return visible(v,time);
    }
    if(op==='choose'){
      if(!r.lesson||r.lesson.id!==m.id)return visible(v,time,'请看当前提示。');
      if(r.lesson.target!==m.target)return error(v,'路牌选错啦，再看看提示。');
      if(r.practice.length===2&&!earn(v))return;
      r.practice.push(m.target);r.lesson=null;
      if(r.practice.length<3)next(r);
      return visible(v,time,r.lesson?'答对了，下一张！':'三张路牌都认对啦！');
    }
  }
  return {receive,leave,tick,changed};
}
