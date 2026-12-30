import {randomUUID} from 'node:crypto';
import {count} from '../../server/island-inventory.mjs';
import {revival} from './raft-revival.mjs';

export function customers(t){
  const x=revival(t),[a,b,c,d]=x.sailors;
  for(const p of x.sailors){
    const old=p.live;
    p.live=(...args)=>{old(...args);x.actors.get(p.account).warVisit=randomUUID();};
    p.live();
    p.market=()=>p.read().exchange;
    p.pocket=()=>{
      const bag=p.profile().inventory.items;
      return [count(bag,p.track.material),count(bag,p.track.need)];
    };
    p.pairCmd=(action,fields={})=>{
      const [before,owned]=p.pocket();
      const stock={give:p.track.material,want:p.track.need,before,owned};
      const terms=['sealSwap','askSwap','postSwap'].includes(action)?stock:{};
      return {action,owner:p.account,station:p.station,requestId:randomUUID(),...terms,...fields};
    };
    p.announce=()=>p.post(p.pairCmd('postSwap'));
    p.invite=card=>p.post(p.pairCmd('askSwap',{swapId:card.swapId}));
    p.finishCard=(card,action='sealSwap')=>p.pairCmd(action,{swapId:card.swapId,pair:card.pair});
    p.seal=card=>p.post(p.finishCard(card));
    p.cancelCard=card=>p.post(p.finishCard(card,'cancelSwap'));
    p.bill=card=>p.post(p.pairCmd('readSwap',{swapId:card.swapId}));
    p.ready=()=>{p.accept();p.equip(p.track.material);return p;};
  }
  x.offer=(seller=a,buyer=c)=>{
    seller.ready();buyer.ready();
    return seller.announce().exchange.current;
  };
  x.match=(seller=a,buyer=c)=>{
    const offer=x.offer(seller,buyer);buyer.invite(offer);
    return seller.market().current;
  };
  x.receipts=()=>x.db.prepare('SELECT COUNT(*) AS n FROM raft_shell_goods').get().n;
  x.active=()=>x.db.prepare('SELECT COUNT(*) AS n FROM raft_shell_seats').get().n;
  x.pending=()=>x.db.prepare('SELECT COUNT(*) AS n FROM raft_shell_cards').get().n;
  return Object.assign(x,{a,b,c,d});
}
