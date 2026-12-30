import {randomUUID,randomInt} from 'node:crypto';
import {yardDay} from './home-growth.mjs';

// GiftChangeCtrl: a single 20-second handshake per avatar. No persistent
// invitation, no rewards on timeout and no gift data in the public room.
// Box News 21: young dragon hats and guessing hands. Local replay uses 10074.
const dragonWear='请和同一场景的伙伴都戴上幼龙帽，双方空闲时再猜拳。';
const beats=new Map([['rock','scissors'],['paper','rock'],['scissors','paper']]);
const footballWear='请和同场伙伴都戴好足球小将盒帽，双方空闲时再合练。';
function activity(p){
  if(p.dragon)return {game:'dragon'};
  if(p.football)return {game:'football',hats:[p.football.hat,p.football.peerHat]};
  return p.spring?{game:p.spring.game}:p.holiday?{holiday:true}:{};
}
// A local six-touch drill. The partner always receives a different target.
function footballSlots(){
  const slots=[randomInt(3)];
  while(slots.length<6)slots.push((slots.at(-1)+1+randomInt(2))%3);
  return slots;
}
const springWear='请戴好对应的新年盒帽，和同一场景的伙伴一起玩。';
const winter='戴好欢乐圣诞帽，和同一场景的伙伴一起过节吧。';
const unavailable='请在同一场景穿好分享使者，双方空闲时再试。';
export function createLiveGifts({store,accounts,send,scope,now,allowed,visitAllowed,busy,updateProfile}){
  const pending=new Map(),declined=new WeakMap();
  function tell(c,data){
    if(!c.removed&&c.room&&accounts.get(c.account)===c)send(c,{type:'gift-pair',account:c.account,...scope(c),...data});
  }
  function error(c,m,message='请确认当前的邀请。'){
    const p=pending.get(c),football=m.op==='football'||m.op==='footballStep'||(p?.football&&m.id===p.id);
    const dragon=m.op==='dragon'||m.op==='dragonPick'||(p?.dragon&&m.id===p.id);
    const details=dragon?{game:'dragon'}:football?{game:'football'}:{};
    if(((dragon&&m.op!=='dragon')||(football&&m.op!=='football'))&&typeof m.id==='string'&&
       /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(m.id)){
      details.id=m.id;
      if(m.op==='footballStep'&&Number.isInteger(m.turn)&&m.turn>=0&&m.turn<6)details.turn=m.turn;
    }
    tell(c,{phase:'error',message,...details});
  }
  function end(p,message,phase='end'){
    if(!p||pending.get(p.host)!==p)return;
    pending.delete(p.host);pending.delete(p.guest);
    for(const c of [p.host,p.guest])if(c.room===p.room)tell(c,{phase,id:p.id,message,...(p.dragon?{game:'dragon'}:p.football?{game:'football'}:{})});
  }
  function check(p,settle=false){
    const {host,guest,room,expiresAt,day,holiday,spring,football,dragon}=p;
    const missing=dragon?dragonWear:football?footballWear:spring?springWear:holiday?winter:unavailable;
    if(dragon&&(host.sessionId!==dragon.host||guest.sessionId!==dragon.guest))return missing;
    const time=now();
    if((spring||football||dragon)&&time>=expiresAt)return p.turn===undefined?'邀请已过期。':'本轮时间到了，重新邀请再来一次吧。';
    if(time>=expiresAt)return holiday?'20 秒内没有确认，这次邀请已过期。':'20 秒内没有确认，礼物盒没有交换。';
    if(day!==yardDay(time))return holiday||spring||football||dragon?'新的一天到了，请重新邀请。':'新的一天到了，请重新交换。';
    for(const c of [host,guest]){
      if(!room||c.room!==room||c.removed||accounts.get(c.account)!==c||busy(c)||!visitAllowed(c)||room!==c.room)
        return missing;
    }
    try{
      const actor=c=>({account:c.account,sessionId:c.sessionId});
      const pair=dragon?{game:'dragon',expiresAt}:football?{...football,expiresAt}:spring;
      const result=store.liveGift(actor(host),actor(guest),day,settle,holiday?p.id:null,pair);
      if(!result)return missing;
      if(spring||football){
        p.names=result.names;
        if(spring)spring.peerHat=result.peerHat;
        if(settle){p.pays=result.pays;p.profiles=result.profiles;}
      }else p.names=result;
    }catch(e){
      if(dragon)return dragonWear;
      if(football)return e.code==='FOOTBALL_PAIR_FULL'?e.message:'本轮合练没有完成，请稍后重新邀请。';
      if(spring)return ['SPRING_PAIR_FULL','SPRING_PAIR_LIMIT'].includes(e.code)?e.message:'本轮没有完成，请稍后重新邀请。';
      if(['YARD_EXCHANGED','YARD_GIFT_LIMIT'].includes(e.code))return e.message;
      if(holiday)return ['STATION_TREE_CLOSED','STATION_TREE_WEAR','STATION_TREE_LIMIT'].includes(e.code)?e.message:'这次没能收下材料，请稍后重试。';
      return '交换没有完成。请稍后重试。';
    }
  }
  function invite(c,m){
    const holiday=m.op==='christmas',spring=m.op==='spring',football=m.op==='football',dragon=m.op==='dragon';
    const missing=dragon?dragonWear:football?footballWear:spring?springWear:holiday?winter:unavailable;
    if(football&&(typeof m.hat!=='string'||typeof m.peerHat!=='string'))return error(c,m,missing);
    if(spring&&(!['10360','10361','10362','10363','10364'].includes(m.game)||
      m.hat!==m.game&&m.hat!=='10359'))return error(c,m,missing);
    if(Object.keys(m).length!==(spring||football?5:3)||typeof m.target!=='string'||!/^\d{1,9}$/.test(m.target)||m.target===c.account)return error(c,m,missing);
    if(!allowed(c,'gift-invite',0.25,3))return error(c,m,'邀请太频繁，请稍后再试。');
    const b=accounts.get(m.target),time=now();
    if(!b||pending.has(c)||pending.has(b)||declined.get(c)?.get(b)>time)return error(c,m,missing);
    const p={room:c.room,host:c,guest:b,holiday,id:randomUUID(),day:yardDay(time),expiresAt:time+20000,checkAfter:time+3000};
    if(dragon)p.dragon={host:c.sessionId,guest:b.sessionId};
    if(football)p.football={game:'football',hat:m.hat,peerHat:m.peerHat};
    if(spring)p.spring={game:m.game,hat:m.hat,id:p.id};
    const message=check(p);if(message)return error(c,m,message);
    pending.set(c,p);pending.set(b,p);
    const details={phase:'invite',id:p.id,expiresAt:p.expiresAt,serverTime:time,...activity(p)};
    tell(c,{...details,role:'host',name:p.names[1]});
    tell(b,{...details,role:'guest',name:p.names[0]});
  }
  // These activities stay private to the pair. The server owns turn order
  // and all targets. Accepting an invitation never grants a prize.
  function play(p,serverTime=now()){
    for(const [i,c] of [p.host,p.guest].entries()){
      tell(c,{phase:'play',id:p.id,...activity(p),role:i?'guest':'host',serverTime,
        expiresAt:p.expiresAt,turn:p.turn,slots:p.slots.slice(),name:p.names[1-i]});
    }
  }
  function start(p){
    const message=check(p);
    if(message)return end(p,message);
    if(p.football){
      const time=now();
      p.turn=0;p.slots=footballSlots();p.expiresAt=time+60000;
      return play(p,time);
    }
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
       c!==(p.turn%2?p.guest:p.host)||m.slot!==p.slots[p.turn])return error(c,m,'请轮流点亮起的位置。');
    const finish=p.turn===p.slots.length-1;
    const message=check(p,finish);
    if(message)return end(p,message);
    if(!finish){p.turn++;return play(p);}
    // Detach before updateProfile, which rechecks every active invitation.
    pending.delete(p.host);pending.delete(p.guest);
    for(const [i,peer] of [p.host,p.guest].entries()){
      const reward=p.pays[i];
      if(p.football){
        const message=reward.fresh?'合练成功！收到'+reward.name+' ×1。':'合练成功！今天已收过'+reward.name+'，谢谢陪练。';
        tell(peer,{phase:'done',game:'football',id:p.id,reward,message});
        continue;
      }
      const got=[...(reward.fresh?['福气火柴 ×1','盒币 ×1']:[]),...(reward.toy?[reward.toy+' ×1']:[])];
      tell(peer,{phase:'done',id:p.id,game:p.spring.game,reward,
        message:got.length?'合作成功！收到'+got.join('、')+'。':'合作成功！今天的奖励已收下。'});
    }
    for(const profile of p.profiles)updateProfile(profile);
  }
  // Keep both picks in this pair only. Until both are known, only the
  // sender receives an acknowledgement. A draw also releases both players.
  function dragonTell(p,c,phase,data){
    const host=c===p.host;
    tell(c,{id:p.id,game:'dragon',phase,role:host?'host':'guest',name:p.names[host?1:0],...data});
  }
  function dragonStart(p){
    const serverTime=now();
    p.turn=0;p.dragon.hands=[null,null];p.expiresAt=serverTime+30000;
    for(const c of [p.host,p.guest])dragonTell(p,c,'play',{serverTime,expiresAt:p.expiresAt});
  }
  function dragonPick(p,c,m){
    const {hands}=p.dragon,i=c===p.host?0:1;
    if(!hands||Object.keys(m).length!==4||!beats.has(m.hand))return error(c,m,'请在本局开始后选石头、剪刀或布。');
    if(hands[i]&&hands[i]!==m.hand)return error(c,m,'已经出拳，不能换拳。');
    hands[i]=m.hand;
    if(!hands[1-i])return dragonTell(p,c,'locked',{hand:m.hand,serverTime:now(),expiresAt:p.expiresAt});
    pending.delete(p.host);pending.delete(p.guest);
    for(const [j,peer] of [p.host,p.guest].entries()){
      const hand=hands[j],peerHand=hands[1-j];
      const outcome=hand===peerHand?'draw':beats.get(hand)===peerHand?'won':'lost';
      const message=outcome==='draw'?'平局！可以重新邀请。':outcome==='won'?'你赢了！':'对方赢了！';
      dragonTell(p,peer,'done',{hand,peerHand,outcome,message});
    }
  }
  function receive(c,m){
    if(!allowed(c,'gift-pair',3,8))return error(c,m,'请慢一点。');
    if(m.op==='invite'||m.op==='christmas'||m.op==='spring'||m.op==='football'||m.op==='dragon')return invite(c,m);
    const p=pending.get(c);
    if(p?.dragon&&p.id===m.id){
      const message=check(p);if(message)return end(p,message);
      if(m.op==='dragonPick')return dragonPick(p,c,m);
    }
    if(p?.football&&p.id===m.id&&m.op==='footballStep')return step(p,c,m);
    if(p?.spring&&p.id===m.id&&m.op==='springStep')return step(p,c,m);
    if(!p||m.id!==p.id||Object.keys(m).length!==3)return error(c,m);
    if(m.op==='cancel'&&p.dragon)return end(p,'已取消猜拳。');
    if(m.op==='cancel'&&p.football)return end(p,'已取消合练，本轮未发材料。');
    if(m.op==='cancel'&&p.spring)return end(p,'已结束新年互动，本轮未领奖。');
    if(m.op==='cancel')return end(p,p.holiday?'已取消圣诞邀请。':'已取消交换。');
    if(c!==p.guest||p.turn!==undefined)return error(c,m);
    if(m.op==='decline'){
      if(!declined.has(p.host))declined.set(p.host,new WeakMap());
      declined.get(p.host).set(c,now()+60000);
      return end(p,p.dragon?'这次没有一起猜拳。':p.football?'这次没有一起练球。':p.spring?'这次没有一起玩。':p.holiday?'这次没有一起过圣诞，材料未增加。':'这次没有交换礼物盒。');
    }
    if(m.op!=='accept')return error(c,m);
    if(p.dragon)return dragonStart(p);
    if(p.spring||p.football)return start(p);
    const message=check(p,true);
    if(message)return end(p,message);
    if(p.holiday)return end(p,'圣诞快乐！收到小彩虹、毛绒球和金丝球各 1 份。去车站圣诞树查看。','done');
    end(p,'交换成功！各有 1 颗幸福种子放进了小院。','done');
  }
  function leave(c){const p=pending.get(c);end(p,p?.dragon?'有一方已离开，猜拳结束。':p?.football?'有一方已离开，合练结束。':p?.spring?'有一方已离开，新年互动已结束。':p?.holiday?'有一方已离开，圣诞邀请已结束。':'有一方已离开，未交换礼物盒。');}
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
