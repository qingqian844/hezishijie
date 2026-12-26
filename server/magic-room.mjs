import {randomUUID,randomInt} from 'node:crypto';
import {MAGIC_ITEMS,magicItem} from './magic-catalog.mjs';
import {ApiError} from './auth.mjs';

const integer=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const common=['type','itemId','ticket'];
const activeProps=new Set(['bubblegum','spotlight','qingteng','mushroom','bianbiandou','scepter','princessWand','chargeOrb','16040']);
const transformations=['mushroom','bianbiandou','princessWand',...MAGIC_ITEMS.filter(item=>item.transform).map(item=>item.id)];

// Exactly one purchase-independent cast per private ticket. On room change the
// old ticket dies with its socket membership. Profile/authorization reads and
// inventory writes are synchronous so a leave cannot interleave the decision.
export function createMagicRoom({store,accounts,rooms,scope,send,broadcast,allowed,now}){
  function leave(c){
    c.magicTicket=null;c.charms?.clear();c.lastSplash=null;
  }

  function active(c,time){
    const effects=[];
    if(c.charms)for(const [id,effect] of c.charms){
      if(time>=effect.end)c.charms.delete(id);
      else effects.push({...effect.data,remaining:Math.min(effect.end-time,effect.data.duration)});
    }
    return effects;
  }

  function snapshot(c){
    if(typeof store.castMagic!=='function')return {};
    if(!c.magicTicket)c.magicTicket=randomUUID();
    const time=now(),effects=[];
    for(const target of rooms.get(c.room)||[])effects.push(...active(target,time));
    return {magic:{ticket:c.magicTicket,effects}};
  }

  function use(c,m){
    const answer=details=>send(c,{type:'magic-result',...scope(c),ticket:c.magicTicket,...details});
    const reject=(code,message)=>answer({ok:false,code,message});
    if(!c.magicTicket||m.ticket!==c.magicTicket)return reject('MAGIC_STALE','魔法盒已更新，请重新选择。');
    const item=magicItem(m.itemId),point=item?.target==='point';
    const keys=point?[...common,'x','y']:[...common,'target'];
    if(!item||item.target==='battle'||item.target==='camera'||Object.keys(m).some(k=>!keys.includes(k))||
       (point?(!integer(m.x,1023)||!integer(m.y,629)):typeof m.target!=='string'||!/^\d{1,9}$/.test(m.target)))
      return reject('MAGIC_INPUT','请选择魔法道具和正确的目标。');
    const target=point?null:accounts.get(m.target);
    if(!point&&(!target||target.removed||target.room!==c.room||!rooms.get(c.room)?.has(target)))
      return reject('MAGIC_TARGET','对方已不在当前场景。');
    if(item.target==='self'&&target!==c)return reject('MAGIC_SELF',item.transform?'请点自己的小盒子变身。':'请点自己的小盒子，不会移动其他玩家。');
    if(!allowed(c,'magic',2,4))return reject('MAGIC_WAIT','使用太快了，休息一下吧。');
    const time=now();
    if(target){
      active(target,time);
      if(target.charms?.has(item.id)||item.id==='waterball'&&target.lastSplash!=null&&time-target.lastSplash<1200||
         transformations.includes(item.id)&&transformations.some(id=>target.charms?.has(id)))
        return reject('MAGIC_ACTIVE','这个魔法还没结束，道具已保留。');
    }
    let profile;
    const room=scope(c),from={x:c.x+25,y:c.y+30};
    try{
      profile=store.castMagic(c.account,{itemId:item.id,room,sessionId:c.sessionId,target:target?.account});
    }catch(error){
      return error instanceof ApiError?reject(error.code,error.message):reject('MAGIC_BUSY','暂时不能使用魔法，请稍后再试。');
    }
    c.magicTicket=randomUUID();
    const result={itemId:item.id,duration:item.duration,account:c.account,
      ...(point?{x:m.x,y:m.y}:{target:target.account})};
    if(item.id==='feather'){
      c.pose=null;c.moving=false;c.x=profile.x;c.y=profile.y;c.direction=profile.direction;
      c.credit=0;c.moveAt=Date.now();c.saved=c.moveAt;
      result.from=from;
      result.destination={x:c.x,y:c.y,direction:c.direction,moving:false,pose:null};
    }else if(item.id==='waterball'){
      target.lastSplash=time;
      Object.assign(result,{from,x:target.x+25,y:target.y+28});
    }else if(activeProps.has(item.id)||item.transform){
      if(item.id==='bianbiandou')result.form=randomInt(6);
      (target.charms??=new Map()).set(item.id,{data:result,end:time+item.duration});
    }
    c.profile=profile;
    // No player other than the owner receives stack counts, ticket or wallet.
    send(c,{type:'account-profile',profile});
    answer({ok:true,itemId:item.id});
    broadcast(c.room,{type:'magic',...room,...result});
  }
  return {use,leave,snapshot};
}
