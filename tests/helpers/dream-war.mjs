import {sceneActivity} from './scene-activity.mjs';
import {randomUUID} from 'node:crypto';

export function soldiers(t,options={}){
  const x=sceneActivity(t,options),{store}=x;
  function enlist(name){
    const user=x.player(name,'midao'),{account,context}=user;
    function read(){return store.getDreamWar(account,context).war;}
    const room=()=>read().room;
    function make(action,extra={},war=read()){
      return {action,roomId:action==='create'?null:war.room?.roomId??null,ticket:war.ticket,requestId:randomUUID(),confirmed:true,...extra};
    }
    const send=body=>store.dreamWarAction(account,body,context);
    const act=(action,extra)=>send(make(action,extra));
    const check=requestId=>send({action:'check',requestId});
    const move=move=>act('move',{round:room().battle.round,move});
    return {...user,read,room,make,send,act,check,move};
  }
  const a=enlist('赤霞'),b=enlist('蓝月');
  function match(left='red',right='blue',server=1){
    a.visit('midao',server);b.visit('midao',server);
    const r=a.act('create',{side:left}).war.room;
    return b.act('join',{side:right,roomId:r.roomId}).war.room;
  }
  function arrive(){
    const {server,scene}=a.room();
    a.visit(scene,server);b.visit(scene,server);
  }
  function prepare(){
    arrive();
    const body=b.make('ready');
    a.act('ready');b.send(body);
  }
  function step(left,right){
    const answer=b.make('move',{move:right,round:b.room().battle.round});
    a.move(left);
    return b.send(answer);
  }
  function fight(winner='red'){
    prepare();
    const picks=winner===null?['guard','guard']:a.room().side===winner?['guard','strike']:['strike','guard'];
    step(...picks);let r=step(...picks);
    if(!winner)r=step(...picks);
    return r.war.room;
  }
  return {...x,enlist,a,b,match,arrive,prepare,step,fight};
}
