import {WORLD_BATTLE_RULES} from './world-battle-catalog.mjs';

const gas=WORLD_BATTLE_RULES.boss.den.gas;

// 只取实时连接已接受的脚底位置。每个人只看见自己的预警和结果。
function feet(getLiveActor,account,server,scene){
  const actor=getLiveActor(account,{feet:true});
  if(actor?.server!==server||actor.scene!==scene||!Number.isFinite(actor.feet?.x)||!Number.isFinite(actor.feet?.y))return null;
  return actor.feet;
}

export function advanceDenGas(b,server,scene,now,getLiveActor){
  if(!getLiveActor||now<b.liveAt+gas.firstMs)return false;
  const round=Math.floor((now-b.liveAt-gas.firstMs)/gas.periodMs);
  const wave=b.gas;
  const expired=!!wave&&now>=wave.arrivesAt+gas.blockMs;
  if(expired)delete b.gas;
  if(!expired&&wave?.round===round){
    if(wave.settled||now<wave.arrivesAt)return false;
    wave.settled=true;
    for(const [account,point] of Object.entries(wave.marks)){
      const pos=feet(getLiveActor,account,server,scene);
      // 跳过离场以及停机期间错过的判定，不拿后来人的位置补罚。
      if(!pos||now-wave.arrivesAt>1000){delete wave.marks[account];continue;}
      point.caught=Math.hypot(pos.x-point.x,pos.y-point.y)<=gas.radius;
    }
    return true;
  }
  const start=b.liveAt+gas.firstMs+round*gas.periodMs;
  // 掉帧或重启时不追发已过期的波次。每个新目标都有完整预警。
  if(now-start>1000||now+gas.warningMs>=b.endsAt)return expired;
  const marks={};
  for(const [account,last] of Object.entries(b.lastHits)){
    if(last>now||now-last>gas.periodMs||!(b.damage[account]>0))continue;
    const pos=feet(getLiveActor,account,server,scene);
    if(pos)marks[account]={x:pos.x,y:pos.y};
  }
  if(!Object.keys(marks).length)return expired;
  b.gas={round,arrivesAt:now+gas.warningMs,settled:false,marks};
  return true;
}

export function myDenGas(b,account,t){
  const wave=b.gas,point=wave?.marks[account];
  if(!point||b.state!=='live'||t>=b.endsAt)return null;
  const {x,y}=point;
  if(!wave.settled){
    if(t>wave.arrivesAt+1000)return null;
    return {state:'warning',until:wave.arrivesAt,x,y,radius:gas.radius};
  }
  const until=wave.arrivesAt+(point.caught?gas.blockMs:2000);
  return t<until?{state:point.caught?'caught':'dodged',until,x,y,radius:gas.radius}:null;
}
