import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';

export function blocks(t,world=sceneActivity(t)){
  const {store,player,tick,now}=world;
  function seat(p){
    if(p.context.expiresAt<=now())Object.assign(p.context,store.createSession(p.account));
    const {account,context}=p;
    const get=()=>store.getDuelBlocks(account,context).duel;
    const send=body=>store.duelBlocksAction(account,body,context);
    const make=(action,more={})=>({action,...(action==='sync'?{}:{requestId:randomUUID()}),...more});
    const create=()=>send(make('create')).duel.room;
    const join=roomId=>send(make('join',{roomId})).duel.room;
    const state=()=>get().room;
    const mine=()=>state().players.find(side=>side.account===account);
    const step=key=>make('key',{roomId:state().roomId,seq:mine().seq+1,key});
    const play=key=>send(step(key));
    const sync=(roomId=state().roomId)=>send(make('sync',{roomId})).duel;
    const leave=()=>send(make('leave',{roomId:state().roomId})).duel;
    p.visit('gamehall');
    return {...p,get,send,make,create,join,state,mine,step,play,sync,leave};
  }
  const a=seat(world.p||player('红方同学','gamehall')),b=seat(world.host||player('蓝方同学','gamehall'));
  function match(){
    const room=b.join(a.create().roomId);tick(3000);
    return room;
  }
  function top(winner=a,loser=b){
    for(let i=0;i<3;i++){tick(130);winner.play('drop');}
    for(let i=0;i<24;i++){
      tick(130);const body=loser.step('drop'),res=loser.send(body);
      if(!res.duel.room)return {body,res};
    }
    throw Error('堆顶后未正常收局');
  }
  function win(winner=a,loser=b){match();return top(winner,loser);}
  return {...world,a,b,seat,match,top,win};
}
