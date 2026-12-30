import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {flotilla} from './raft-turns.mjs';
import {tracks} from '../../public/legacy/canvas/rafts/loot.mjs';
import {replayOuting} from '../../public/legacy/canvas/island/board.mjs';

function path(board,moves=[]){
  if(board.game==='tide')return Array.from({length:5},(_,i)=>[board.cards.indexOf(i),board.cards.lastIndexOf(i)]).flat();
  const step=replayOuting(board,moves);
  if(step.won)return moves;
  for(const n of step.next){
    const route=path(board,[...moves,n]);
    if(route)return route;
  }
}
export const claim=(p,q=p.read().spoils.offer)=>({action:'claimSpoils',requestId:randomUUID(),
  owner:p.account,station:p.station,roomId:q.roomId,item:q.item,at:q.at});
export function revival(t){
  const x=flotilla(t);
  for(const p of x.sailors){
    const {name,piece,lamp,need}=tracks[p.camp];
    p.track=tracks[p.camp];
    const act=(action,extra)=>x.store.islandAction(p.account,{action,requestId:randomUUID(),...extra},p.context);
    p.accept=()=>{
      p.go('stonehenge',p.station);
      const q=act('fossil-accept',{piece,camp:p.camp,server:p.station});
      p.ticket=q.receipt.requestId;p.go('beach',p.station);
      return p.ticket;
    };
    p.cancel=()=>{
      p.go('stonehenge',p.station);
      act('fossil-cancel',{piece,camp:p.camp,server:p.station,ticket:p.ticket});
      p.ticket=null;p.go('beach',p.station);
    };
    p.awaken=()=>{
      p.go('stonehenge',p.station);
      const q=act('revive',{piece,task:p.ticket,needs:[lamp,need]});
      const f=q.island.journal.fossils.find(f=>f.piece===piece);
      assert.equal(f.name,name);assert.equal(f.ticket,null);assert.equal(q.receipt.finished,true);
      return f;
    };
    p.trip=game=>{
      const q=act('start',{game,boost:false});
      const {id:round,board}=q.island.journal.trips.find(a=>a.key===game).saved;
      const v=act('finish',{round,game,moves:path(board)});
      assert.equal(v.receipt.won,true);
    };
    p.loot=()=>p.read().spoils;
    p.collect=()=>p.post(claim(p));
  }
  x.fire=(first=0)=>{
    const [a,b,c,d]=first===0?x.sailors:[...x.sailors.slice(2),...x.sailors.slice(0,2)];
    a.row();b.aim();x.sail();
    c.row();d.aim();x.sail();
    b.row();a.aim();
    const r=x.sail();
    assert.equal(r.winner,first);assert.equal(r.reason,'empty');
    return r;
  };
  x.win=(first=0)=>{x.start(first);return x.fire(first);};
  x.clear=()=>x.sailors.forEach(p=>p.doIt('leave'));
  return x;
}
