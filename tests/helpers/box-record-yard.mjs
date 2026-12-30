import {yardDay} from '../../server/home-growth.mjs';
import {recordWorld} from './box-record.mjs';

export function recordYard(t,options={}){
  const x=recordWorld(t,options),{p,store,actors,tick,now,player}=x;
  const {account,context}=p,host=player('小院主人','1');
  const friend=(other=host)=>store.respondFriend(other.account,store.requestFriend(account,other.account).request.id,'accept');
  friend();
  function home(other=host,server=1){
    const owner=other.account,scene='home';
    store.savePosition(account,{scene,server,visitOwner:owner,visitTeamId:null});
    actors.set(account,{account,sessionId:context.sessionId,scene,server,owner,teamId:null});
  }
  const formYard=(action,more={})=>({action,owner:actors.get(account).owner,day:yardDay(now()),...more});
  const yard=(action,more={})=>store.yardAction(account,formYard(action,more),context);
  const broom=()=>yard('start').sweep.ticket;
  const finish=ticket=>yard('sweep',{ticket});
  const sweep=()=>{const ticket=broom();tick(3000);return finish(ticket);};
  function nextDay(){
    tick(86400000);
    if(context.expiresAt<=now()+3600000){
      Object.assign(context,store.createSession(account));
      actors.get(account).sessionId=context.sessionId;
    }
  }
  function firstThree(){
    x.firstTwo();home();
    for(let i=0;i<100;i++){if(i)nextDay();sweep();}
  }
  return {...x,host,friend,home,formYard,yard,broom,finish,sweep,nextDay,firstThree};
}
