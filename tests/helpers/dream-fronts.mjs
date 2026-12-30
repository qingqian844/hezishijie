import {soldiers} from './dream-war.mjs';
import {randomUUID} from 'node:crypto';

export function campaign(t,options={}){
  const game=soldiers(t,options),{a,b,store,fight,match}=game;
  function fill(sides=['red','blue','red','blue','red','blue']){
    match();
    for(const side of sides)fight(side);
    return a.room();
  }
  function agree(field='6'){
    a.act('offer',{field});
    return b.act('accept',{field}).war.room;
  }
  function win(side='red'){
    fill(['red','blue','red','blue','red','blue']);
    agree(side==='red'?'8':'6');return fight(side);
  }
  function envoy(p=a){
    p.visit('4');
    const {trial:{day,slot,ticket}}=store.getDreamTrial(p.account,p.context);
    return store.dreamTrialAction(p.account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
  }
  return {...game,fill,agree,win,envoy};
}
