import {randomUUID} from 'node:crypto';
import {equippedKnight,isKnight} from './knight-store.mjs';

// Only the two participants see the invitation, each choice remains secret
// until the other one arrives. No encounter modifies the participants' saves.
const beats=new Map([['slash','charge'],['charge','guard'],['guard','slash']]);
const unavailable='暂时不能切磋，请确认两人穿好装备、在同一场景且都空闲。';
const fields=(m,only)=>Object.keys(m).every(k=>k==='type'||k==='op'||only.includes(k));

export function createKnightRoom({store,accounts,rooms,send,scope,now,allowed,visitAllowed,spirits}){
  const pairs=new Map(),declined=new WeakMap();
  function fighter(c,key){
    if(!c||c.removed||c.room!==key||accounts.get(c.account)!==c||c.ws.readyState!==1||
        !rooms.get(key)?.has(c)||spirits.busy(c)||!visitAllowed(c)||c.room!==key)return null;
    const session=store.readSessionValidity(c.cookie);
    if(!session||session.sessionId!==c.sessionId||session.account!==c.account)return null;
    store.assertIpAllowed?.(c.ip);
    const p=store.getProfile(c.account),hat=equippedKnight(p);
    if(!hat||p.server!==c.server||p.scene!==c.scene||(c.owner&&(p.visitOwner||c.account)!==c.owner)||
        (['tang','hmos'].includes(c.scene)&&p.visitTeamId!==c.teamId))return null;
    return {name:String(p.name||'小盒子').slice(0,24),hat};
  }
  function inspect(p){
    try{
      if(store.isSocialBlocked(p.users[0].account,p.users[1].account))return null;
      const fighters=p.users.map(c=>fighter(c,p.room));
      return fighters.every(Boolean)?fighters:null;
    }catch{return null;}
  }
  function tell(c,data){send(c,{type:'knight',...scope(c),account:c.account,...data});}
  function error(c,message){tell(c,{phase:'error',message,id:pairs.get(c)?.id||''});}
  function emit(p){
    p.users.forEach((c,self)=>{
      if(c.removed||c.room!==p.room||accounts.get(c.account)!==c)return;
      const {id,phase,message}=p;
      if(phase==='cancelled')return tell(c,{id,phase,message});
      const {fighters,score,winner,turn,expiresAt,last}=p;
      tell(c,{id,phase,self,fighters,score,winner,turn,expiresAt,serverTime:now(),last,
        mine:p.picks[self],peerReady:!!p.picks[1-self]});
    });
  }
  function end(p,message){
    if(pairs.get(p.users[0])!==p)return;
    for(const c of p.users)pairs.delete(c);
    p.phase=message?'cancelled':'finished';p.message=message;p.expiresAt=0;
    emit(p);
  }
  function valid(p,time,force=true){
    if(time>=p.expiresAt){end(p,p.phase==='invite'?'约战邀请已过期。':'等候出招超时，本次切磋结束。');return false;}
    if(!force&&time<p.checkAfter)return true;
    const cur=inspect(p);
    if(!cur||cur.some((f,i)=>f.hat!==p.fighters[i].hat)){
      end(p,'装备或场景有变化，切磋已结束。');return false;
    }
    p.checkAfter=time+3000;return true;
  }
  function invite(c,m){
    if(!allowed(c,'knight-invite',0.25,3))return error(c,'约战太频繁，稍等一会儿再试吧。');
    if(!fields(m,['target','targetHat'])||!isKnight(m.targetHat)||typeof m.target!=='string'||
        !/^[1-9]\d{6}$/.test(m.target)||m.target===c.account)return error(c,unavailable);
    const b=accounts.get(m.target),time=now();
    if(!b||!c.room||c.room!==b.room||pairs.has(c)||pairs.has(b)||declined.get(c)?.get(b)>time||
        ['dada','story1act1','divingroom'].includes(c.scene))return error(c,unavailable);
    const p={users:[c,b],room:c.room,phase:'invite',turn:0,score:[0,0],picks:[null,null],
      winner:null,last:null,expiresAt:time+20000,checkAfter:time+3000};
    p.fighters=inspect(p);
    if(!p.fighters||p.fighters[1].hat!==m.targetHat)return error(c,unavailable);
    p.id=randomUUID();
    pairs.set(c,p);pairs.set(b,p);emit(p);
  }
  function receive(c,m){
    if(!allowed(c,'knight',4,10))return error(c,'出招太快了，请稍等。');
    if(m.op==='invite')return invite(c,m);
    const p=pairs.get(c);
    if(!p||p.id!==m.id)return error(c,'这场切磋已经结束。');
    if(!valid(p,now()))return;
    const self=p.users.indexOf(c);
    if(m.op==='play'){
      if(p.phase!=='play'||!fields(m,['id','turn','move'])||p.picks[self]||m.turn!==p.turn||!beats.has(m.move))
        return error(c,'这次出招无效，请看当前回合。');
      p.picks[self]=m.move;
      if(p.picks.every(Boolean)){
        const [a,b]=p.picks,winner=a===b?null:beats.get(a)===b?0:1;
        if(winner!==null)p.score[winner]++;
        p.last={turn:p.turn,moves:p.picks,winner};
        p.picks=[null,null];
        if(p.score.includes(2)||p.turn===5){
          p.winner=p.score[0]===p.score[1]?null:p.score[0]>p.score[1]?0:1;
          return end(p);
        }
        p.turn++;p.expiresAt=now()+30000;
      }
      return emit(p);
    }
    if(!fields(m,['id']))return error(c,'请使用当前的邀请。');
    if(m.op==='cancel'){
      if(p.phase==='invite'&&self===1){
        const [a,b]=p.users;
        if(!declined.has(a))declined.set(a,new WeakMap());
        declined.get(a).set(b,now()+60000);
        return end(p,'本次邀请已婉拒。');
      }
      return end(p,p.phase==='invite'?'邀请已收回。':'一方离开了切磋。');
    }
    if(m.op!=='accept'||p.phase!=='invite'||self!==1)return error(c,'请等待对方接受邀请。');
    p.phase='play';p.turn=1;p.expiresAt=now()+30000;emit(p);
  }
  function leave(c){const p=pairs.get(c);if(p)end(p,'一方离开了场景，切磋结束。');}
  function changed(c){const p=pairs.get(c);if(p)valid(p,now());}
  function tick(time){for(const p of new Set(pairs.values()))valid(p,time,false);}
  return {receive,leave,changed,tick,busy:c=>pairs.has(c)};
}
