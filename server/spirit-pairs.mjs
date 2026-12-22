import {randomUUID} from 'node:crypto';
import {followingSpirit} from './community-store.mjs';

const inviteMs=20000,turnMs=30000,meetMs=15000,maxTurns=30;
const moves=new Set(['attack','element','heal']);
const greetings=new Set(['clap','spin','hug']);
const only=(packet,keys)=>Object.keys(packet).every(k=>k==='type'||k==='op'||keys.includes(k));
const textId=id=>typeof id==='string'&&id.length>0&&id.length<=80;
const unavailable='暂时无法邀请，请确认你们在同一场景、带着精灵且都空闲。';

// E1 23:13 shows the two controls. 5068 guide 109843 specifies 50 XP for
// the winner of a follower duel. Greetings, draws and exits give nothing.
export function createSpiritPairs({store,accounts,rooms,scope,send,allowed,visitAllowed,updateProfile=()=>{},otherBusy=()=>false,now=Date.now,uuid=randomUUID}){
  const active=new Map(),cooldown=new WeakMap();
  function connected(c){
    if(!c||c.removed||!c.room||accounts.get(c.account)!==c||!rooms.get(c.room)?.has(c)||c.ws.readyState!==1)return false;
    try{
      const session=store.readSessionValidity(c.cookie);
      if(!session||session.account!==c.account||session.sessionId!==c.sessionId)return false;
      store.assertIpAllowed?.(c.ip);
      return visitAllowed(c);
    }catch{return false;}
  }
  function inspect(c,instanceId,mode){
    const profile=store.getProfile(c.account);
    if(!profile||profile.account!==c.account||profile.server!==c.server||profile.scene!==c.scene||
        (c.owner&&(profile.visitOwner||c.account)!==c.owner)||(['tang','hmos'].includes(c.scene)&&profile.visitTeamId!==c.teamId))return null;
    const pet=followingSpirit(profile);
    if(!pet||pet.instanceId!==instanceId||!store.spiritAvailable(c.account,instanceId))return null;
    const {id,name,level,evolutionStage,hp,mp,maxHp,maxMp,attack,defense,speed}=pet;
    if(mode==='duel'&&(![level,hp,mp,maxHp,maxMp,attack,defense,speed].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000)||
        !level||!hp||hp>maxHp||mp>maxMp))return null;
    const owner=String(profile.name||c.account).slice(0,24);
    return {owner,id,name,level,evolutionStage,...(pet.appearance===2?{appearance:2}:{}),...(mode==='duel'?{hp,mp,maxHp,maxMp,attack,defense,speed,
      skill:pet.skills.find(x=>x.id==='element')?.name||'属性技能'}:{})};
  }
  function readPair(p){
    const [a,b]=p.users;
    try{
      if(a.room!==p.room||b.room!==p.room||!connected(a)||!connected(b)||store.isSocialBlocked(a.account,b.account))return null;
      const fighters=p.users.map((c,i)=>inspect(c,p.ids[i],p.mode));
      return fighters.every(Boolean)?fighters:null;
    }catch{return null;}
  }
  function reply(c,body){
    send(c,{type:'spirit-pair',...scope(c),account:c.account,...body});
  }
  function reject(c,message){
    reply(c,{phase:'error',id:active.get(c)?.id||'',message});
  }
  function emit(p){
    const serverTime=now();
    p.users.forEach((c,self)=>{
      if(c.removed||c.room!==p.room||accounts.get(c.account)!==c)return;
      if(p.phase==='cancelled'){
        reply(c,{id:p.id,phase:p.phase,message:p.message});return;
      }
      reply(c,{id:p.id,mode:p.mode,phase:p.phase,self,serverTime,expiresAt:p.expiresAt,
        fighters:p.fighters,turn:p.turn,actor:p.actor,log:p.log,winner:p.winner,message:p.message,
        ...(self===p.winner&&p.reward?{reward:p.reward}:{}),
        ...(p.offer?{meetXp:p.offer.xp,...(p.shared?{reward:p.shared[self]}:{})}:{}),
        ...(p.mode==='meet'?{choice:p.choices[self],choices:p.phase==='finished'?p.choices:undefined}:{})});
    });
  }
  function finish(p,message,phase='cancelled',winner=null){
    if(active.get(p.users[0])!==p)return;
    for(const c of p.users)active.delete(c);
    p.phase=phase;p.message=message;p.winner=winner;p.expiresAt=0;
    emit(p);
  }
  function check(p,time=now(),force=true){
    if(time>=p.expiresAt){
      finish(p,p.phase==='request'?'这次邀请已过期。':'等候时间已到，互动结束。');
      return false;
    }
    if(!force&&time<p.nextCheck)return true;
    const current=readPair(p);
    if(!current||JSON.stringify(current)!==p.original){
      finish(p,'场景或精灵状态有变化，本次互动已结束。');
      return false;
    }
    if(p.mode==='meet'&&p.offer){
      const current=store.spiritMeetOffer(p.users[0].account,p.users[1].account);
      if(!current||current.day!==p.offer.day||current.xp!==p.offer.xp){
        finish(p,'好友关系或联谊日期有变化，请重新邀请。');return false;
      }
    }
    p.nextCheck=time+5000;return true;
  }
  function invite(c,m){
    if(!allowed(c,'spirit-invite',.2,2))return reject(c,'邀请太频繁，稍等片刻再试吧。');
    if(!only(m,['mode','target','senderInstance','targetInstance'])||!['meet','duel'].includes(m.mode)||
        typeof m.target!=='string'||!/^[1-9]\d{6}$/.test(m.target)||m.target===c.account||
        !textId(m.senderInstance)||!textId(m.targetInstance))return reject(c,'精灵邀请资料不完整。');
    const b=accounts.get(m.target),time=now();
    if(!b||!c.room||b.room!==c.room||active.has(c)||active.has(b)||otherBusy(c)||otherBusy(b)||cooldown.get(c)?.get(b)>time)return reject(c,unavailable);
    const pair={phase:'request',mode:m.mode,room:c.room,users:[c,b],ids:[m.senderInstance,m.targetInstance],
      actor:null,turn:0,log:[],choices:[null,null],nextCheck:time+5000,expiresAt:time+inviteMs};
    const fighters=readPair(pair);
    if(!fighters)return reject(c,unavailable);
    if(pair.mode==='meet')pair.offer=store.spiritMeetOffer?.(c.account,b.account);
    pair.id=uuid();pair.fighters=fighters;pair.original=JSON.stringify(fighters);
    active.set(c,pair);active.set(b,pair);
    emit(pair);
  }
  function play(p,c,m,self){
    if(p.phase!=='play'||!only(m,['id','move','turn'])||m.turn!==p.turn)return reject(c,'回合已变化，请重新选择。');
    if(p.mode==='meet'){
      if(!greetings.has(m.move)||p.choices[self])return reject(c,'请选择一种招呼。');
      p.choices[self]=m.move;
      if(p.choices.every(Boolean)){
        let results;
        if(p.offer?.xp){
          const seats=p.users.map(({account,sessionId},i)=>({account,sessionId,instanceId:p.ids[i],level:p.fighters[i].level}));
          try{results=store.settleSpiritMeet(p.id,seats,p.offer.day);}
          catch{return finish(p,'本次联谊未能结算，请重新邀请。');}
          p.shared=results.map(row=>row.reward);
        }
        finish(p,p.choices[0]===p.choices[1]?'好有默契！':'认识你很高兴！','finished');
        if(results)for(const {profile} of results)updateProfile(profile);
        return;
      }
      // Do not reveal the first choice until both have committed.
      emit(p);return;
    }
    if(p.actor!==self||!moves.has(m.move))return reject(c,'现在不能使用这一招。');
    const f=p.fighters[self],other=p.fighters[1-self];
    const cost=m.move==='element'?12:m.move==='heal'?15:0;
    if(f.mp<cost)return reject(c,'魔法值不足，请换一招。');
    let note;
    if(m.move==='heal'){
      const amount=Math.min(f.maxHp-f.hp,Math.max(1,Math.floor(f.maxHp*.3)));
      if(!amount)return reject(c,'生命值已满。');
      f.hp+=amount;note='生命恢复，回复 '+amount+' 点生命';
    }else{
      const damage=Math.min(other.hp,Math.max(1,Math.floor(f.attack*(cost?1.5:1))-Math.floor(other.defense/2)));
      other.hp-=damage;note=(cost?f.skill:'普通攻击')+'，造成 '+damage+' 点伤害';
    }
    f.mp-=cost;
    p.log.push({actor:self,move:m.move,note});p.log=p.log.slice(-3);
    if(!other.hp){
      let result;
      try{result=store.settleSpiritDuel(c.account,p.ids[self],p.id);}
      catch{return finish(p,'这场切磋未能结算，请查看精灵背包后再试。');}
      p.reward=result.reward;
      // Remove both active seats before publishing the new level. Profile
      // notifications also check for changes to pending invitations.
      finish(p,'切磋结束','finished',self);
      updateProfile(result.profile);
      return;
    }
    if(p.turn>=maxTurns)return finish(p,'三十回合未分胜负，平局！','finished');
    p.turn++;p.actor=1-self;p.expiresAt=now()+turnMs;
    emit(p);
  }
  function receive(c,m){
    if(!allowed(c,'spirit-pair',3,6))return reject(c,'操作太快，请稍后再试。');
    if(m.op==='invite')return invite(c,m);
    const p=active.get(c);
    if(!p||m.id!==p.id)return reject(c,'没有对应的精灵邀请。');
    if(!check(p))return;
    const self=p.users.indexOf(c);
    if(m.op==='play')return play(p,c,m,self);
    if(!only(m,['id']))return reject(c,'互动请求无效。');
    if(m.op==='cancel'){
      if(p.phase==='request'&&self===1){
        const [a,b]=p.users;
        if(!cooldown.has(a))cooldown.set(a,new WeakMap());
        cooldown.get(a).set(b,now()+60000);
        return finish(p,'这次邀请已婉拒。');
      }
      return finish(p,p.phase==='request'?'邀请已撤回。':'一方已退出，互动结束。');
    }
    if(m.op!=='accept'||p.phase!=='request'||self!==1)return reject(c,'这次邀请无法确认。');
    p.phase='play';p.turn=1;
    if(p.mode==='duel')p.actor=p.fighters[0].speed>=p.fighters[1].speed?0:1;
    p.expiresAt=now()+(p.mode==='meet'?meetMs:turnMs);
    emit(p);
  }
  function leave(c){
    const p=active.get(c);if(p)finish(p,'有一方离开了场景，互动结束。');
  }
  function changed(c){const p=active.get(c);if(p)check(p);}
  function tick(time=now()){for(const p of new Set(active.values()))check(p,time,false);}
  return {receive,leave,changed,tick,busy:c=>active.has(c)};
}
