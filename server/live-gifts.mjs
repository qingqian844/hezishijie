import {randomUUID} from 'node:crypto';
import {yardDay} from './home-growth.mjs';

// GiftChangeCtrl: a single 20-second handshake per avatar. No persistent
// invitation, no rewards on timeout and no gift data in the public room.
const unavailable='请在同一场景穿好分享使者，双方空闲时再试。';
export function createLiveGifts({store,accounts,send,scope,now,allowed,visitAllowed,busy}){
  const pending=new Map(),declined=new WeakMap();
  function tell(c,data){
    if(!c.removed&&c.room&&accounts.get(c.account)===c)send(c,{type:'gift-pair',account:c.account,...scope(c),...data});
  }
  function error(c,message=unavailable){tell(c,{phase:'error',message});}
  function end(p,message,phase='end'){
    if(!p||pending.get(p.host)!==p)return;
    pending.delete(p.host);pending.delete(p.guest);
    for(const c of [p.host,p.guest])if(c.room===p.room)tell(c,{phase,id:p.id,message});
  }
  function check(p,settle=false){
    const {host,guest,room,expiresAt,day}=p;
    if(now()>=expiresAt)return '20 秒内没有确认，礼物盒没有交换。';
    if(day!==yardDay(now()))return '新的一天到了，请重新交换。';
    for(const c of [host,guest]){
      if(!room||c.room!==room||c.removed||accounts.get(c.account)!==c||busy(c)||!visitAllowed(c)||room!==c.room)
        return unavailable;
    }
    try{
      const actor=c=>({account:c.account,sessionId:c.sessionId});
      const names=store.liveGift(actor(host),actor(guest),day,settle);
      if(!names)return unavailable;
      p.names=names;
    }catch(e){
      if(['YARD_EXCHANGED','YARD_GIFT_LIMIT'].includes(e.code))return e.message;
      return '交换没有完成。请稍后重试。';
    }
  }
  function invite(c,m){
    if(Object.keys(m).length!==3||typeof m.target!=='string'||!/^\d{1,9}$/.test(m.target)||m.target===c.account)return error(c);
    if(!allowed(c,'gift-invite',0.25,3))return error(c,'邀请太频繁，请稍后再试。');
    const b=accounts.get(m.target),time=now();
    if(!b||pending.has(c)||pending.has(b)||declined.get(c)?.get(b)>time)return error(c);
    const p={room:c.room,host:c,guest:b,id:randomUUID(),day:yardDay(time),expiresAt:time+20000,checkAfter:time+3000};
    const message=check(p);if(message)return error(c,message);
    pending.set(c,p);pending.set(b,p);
    const details={phase:'invite',id:p.id,expiresAt:p.expiresAt,serverTime:time};
    tell(c,{...details,role:'host',name:p.names[1]});
    tell(b,{...details,role:'guest',name:p.names[0]});
  }
  function receive(c,m){
    if(!allowed(c,'gift-pair',3,8))return error(c,'请慢一点。');
    if(m.op==='invite')return invite(c,m);
    const p=pending.get(c);
    if(!p||m.id!==p.id||Object.keys(m).length!==3)return error(c,'请确认当前的交换邀请。');
    if(m.op==='cancel')return end(p,'已取消交换。');
    if(c!==p.guest)return error(c);
    if(m.op==='decline'){
      if(!declined.has(p.host))declined.set(p.host,new WeakMap());
      declined.get(p.host).set(c,now()+60000);
      return end(p,'这次没有交换礼物盒。');
    }
    if(m.op!=='accept')return error(c);
    const message=check(p,true);
    if(message)return end(p,message);
    end(p,'交换成功！各有 1 颗幸福种子放进了小院。','done');
  }
  function leave(c){end(pending.get(c),'有一方已离开，未交换礼物盒。');}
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
