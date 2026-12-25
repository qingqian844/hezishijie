import {randomUUID,randomInt} from 'node:crypto';
import {yardDay} from './home-growth.mjs';

// GiftChangeCtrl: a single 20-second handshake per avatar. No persistent
// invitation, no rewards on timeout and no gift data in the public room.
const springWear='请戴好对应的新年盒帽，和同一场景的伙伴一起玩。';
const winter='戴好欢乐圣诞帽，和同一场景的伙伴一起过节吧。';
const unavailable='请在同一场景穿好分享使者，双方空闲时再试。';
export function createLiveGifts({store,accounts,send,scope,now,allowed,visitAllowed,busy,updateProfile}){
  const pending=new Map(),declined=new WeakMap();
  function tell(c,data){
    if(!c.removed&&c.room&&accounts.get(c.account)===c)send(c,{type:'gift-pair',account:c.account,...scope(c),...data});
  }
  function error(c,message='请确认当前的邀请。'){tell(c,{phase:'error',message});}
  function end(p,message,phase='end'){
    if(!p||pending.get(p.host)!==p)return;
    pending.delete(p.host);pending.delete(p.guest);
    for(const c of [p.host,p.guest])if(c.room===p.room)tell(c,{phase,id:p.id,message});
  }
  function check(p,settle=false){
    const {host,guest,room,expiresAt,day,holiday,spring}=p,missing=spring?springWear:holiday?winter:unavailable;
    if(spring&&now()>=expiresAt)return p.turn===undefined?'邀请已过期。':'本轮时间到了，重新邀请再来一次吧。';
    if(now()>=expiresAt)return holiday?'20 秒内没有确认，这次邀请已过期。':'20 秒内没有确认，礼物盒没有交换。';
    if(day!==yardDay(now()))return holiday||spring?'新的一天到了，请重新邀请。':'新的一天到了，请重新交换。';
    for(const c of [host,guest]){
      if(!room||c.room!==room||c.removed||accounts.get(c.account)!==c||busy(c)||!visitAllowed(c)||room!==c.room)
        return missing;
    }
    try{
      const actor=c=>({account:c.account,sessionId:c.sessionId});
      const result=store.liveGift(actor(host),actor(guest),day,settle,holiday?p.id:null,spring);
      if(!result)return missing;
      if(spring){
        p.names=result.names;spring.peerHat=result.peerHat;
        if(settle){p.pays=result.pays;p.profiles=result.profiles;}
      }else p.names=result;
    }catch(e){
      if(spring)return ['SPRING_PAIR_FULL','SPRING_PAIR_LIMIT'].includes(e.code)?e.message:'本轮没有完成，请稍后重新邀请。';
      if(['YARD_EXCHANGED','YARD_GIFT_LIMIT'].includes(e.code))return e.message;
      if(holiday)return ['STATION_TREE_CLOSED','STATION_TREE_WEAR','STATION_TREE_LIMIT'].includes(e.code)?e.message:'这次没能收下材料，请稍后重试。';
      return '交换没有完成。请稍后重试。';
    }
  }
  function invite(c,m){
    const holiday=m.op==='christmas',spring=m.op==='spring',missing=spring?springWear:holiday?winter:unavailable;
    if(spring&&(!['10360','10361','10362','10363','10364'].includes(m.game)||
      m.hat!==m.game&&m.hat!=='10359'))return error(c,missing);
    if(Object.keys(m).length!==(spring?5:3)||typeof m.target!=='string'||!/^\d{1,9}$/.test(m.target)||m.target===c.account)return error(c,missing);
    if(!allowed(c,'gift-invite',0.25,3))return error(c,'邀请太频繁，请稍后再试。');
    const b=accounts.get(m.target),time=now();
    if(!b||pending.has(c)||pending.has(b)||declined.get(c)?.get(b)>time)return error(c,missing);
    const p={room:c.room,host:c,guest:b,holiday,id:randomUUID(),day:yardDay(time),expiresAt:time+20000,checkAfter:time+3000};
    if(spring)p.spring={game:m.game,hat:m.hat,id:p.id};
    const message=check(p);if(message)return error(c,message);
    pending.set(c,p);pending.set(b,p);
    const details={phase:'invite',id:p.id,expiresAt:p.expiresAt,serverTime:time,...(spring?{game:m.game}:holiday?{holiday:true}:{})};
    tell(c,{...details,role:'host',name:p.names[1]});
    tell(b,{...details,role:'guest',name:p.names[0]});
  }
  // These activities stay private to the pair. The server owns turn order
  // and the four targets. Accepting an invitation never grants a prize.
  function play(p,serverTime=now()){
    for(const [i,c] of [p.host,p.guest].entries()){
      tell(c,{phase:'play',id:p.id,game:p.spring.game,role:i?'guest':'host',serverTime,
        expiresAt:p.expiresAt,turn:p.turn,slots:p.slots.slice(),name:p.names[1-i]});
    }
  }
  function start(p){
    const message=check(p);
    if(message)return end(p,message);
    const {game}=p.spring;
    const slots=[0,1,2,3];
    if(game!=='10361'&&game!=='10363'){
      for(let i=3;i>0;i--){
        const j=randomInt(i+1);
        [slots[i],slots[j]]=[slots[j],slots[i]];
      }
    }
    const time=now();
    p.turn=0;p.slots=slots;p.expiresAt=time+30000;
    play(p,time);
  }
  function step(p,c,m){
    if(Object.keys(m).length!==5||p.turn===undefined||m.turn!==p.turn||
       c!==(p.turn%2?p.guest:p.host)||m.slot!==p.slots[p.turn])return error(c,'请轮流点亮起的位置。');
    const finish=p.turn===3;
    const message=check(p,finish);
    if(message)return end(p,message);
    if(!finish){p.turn++;return play(p);}
    // Detach before updateProfile, which rechecks every active invitation.
    pending.delete(p.host);pending.delete(p.guest);
    for(const [i,peer] of [p.host,p.guest].entries()){
      const reward=p.pays[i];
      const got=[...(reward.fresh?['福气火柴 ×1','盒币 ×1']:[]),...(reward.toy?[reward.toy+' ×1']:[])];
      tell(peer,{phase:'done',id:p.id,game:p.spring.game,reward,
        message:got.length?'合作成功！收到'+got.join('、')+'。':'合作成功！今天的奖励已收下。'});
    }
    for(const profile of p.profiles)updateProfile(profile);
  }
  function receive(c,m){
    if(!allowed(c,'gift-pair',3,8))return error(c,'请慢一点。');
    if(m.op==='invite'||m.op==='christmas'||m.op==='spring')return invite(c,m);
    const p=pending.get(c);
    if(p?.spring&&p.id===m.id&&m.op==='springStep')return step(p,c,m);
    if(!p||m.id!==p.id||Object.keys(m).length!==3)return error(c,'请确认当前的邀请。');
    if(m.op==='cancel'&&p.spring)return end(p,'已结束新年互动，本轮未领奖。');
    if(m.op==='cancel')return end(p,p.holiday?'已取消圣诞邀请。':'已取消交换。');
    if(c!==p.guest||p.turn!==undefined)return error(c);
    if(m.op==='decline'){
      if(!declined.has(p.host))declined.set(p.host,new WeakMap());
      declined.get(p.host).set(c,now()+60000);
      return end(p,p.spring?'这次没有一起玩。':p.holiday?'这次没有一起过圣诞，材料未增加。':'这次没有交换礼物盒。');
    }
    if(m.op!=='accept')return error(c);
    if(p.spring)return start(p);
    const message=check(p,true);
    if(message)return end(p,message);
    if(p.holiday)return end(p,'圣诞快乐！收到小彩虹、毛绒球和金丝球各 1 份。去车站圣诞树查看。','done');
    end(p,'交换成功！各有 1 颗幸福种子放进了小院。','done');
  }
  function leave(c){const p=pending.get(c);end(p,p?.spring?'有一方已离开，新年互动已结束。':p?.holiday?'有一方已离开，圣诞邀请已结束。':'有一方已离开，未交换礼物盒。');}
  function changed(c){
    const p=pending.get(c);
    if(p){const message=check(p);if(message)end(p,message);}
  }
  function tick(time){
    for(const p of new Set(pending.values())){
      if(time<p.expiresAt&&time<p.checkAfter)continue;
      p.checkAfter=time+3000;changed(p.host);
    }
  }
  return {receive,leave,changed,tick,busy:c=>pending.has(c)};
}
