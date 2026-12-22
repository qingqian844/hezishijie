import {helpActions} from './bounty-help.mjs';
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {expeditionTarget} from './expedition-catalog.mjs';
import {awardDojoMaterials} from './kunta-dojo.mjs';

// The dojo issues bounties. This rotating list, the daily limit and payout
// are local rules. All choices use real dungeon routes with no paid gates.
const stops=[
  [[1,5],'盒子校园'],[[2,3,11],'迷幻沼泽'],[[4,7,12],'砂砾荒漠']
];
function offers(day){
  return stops.map(([ids,place])=>{
    const id=ids[(day%ids.length+ids.length)%ids.length],t=expeditionTarget(id,1);
    return {id,place,area:t.area,scene:t.scene,art:t.art,enemy:t.name};
  });
}
const error=(code,message,status=409)=>{throw new ApiError(status,'BOUNTY_'+code,message);};
const atDesk=p=>p.scene==='meditationRoom'&&!p.visitTeamId&&!p.visitOwner;
const stamp=(...fields)=>createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0,32);
const prize={bands:3,orders:2};

export function currentBounty(state,time){
  const b=state?.bounty;
  if(!b||b.day!==yardDay(time)&&(!b.done||b.paid))return null;
  return {day:b.day,id:b.id,done:b.done,paid:b.paid,...(b.assisted&&{assisted:true})};
}
export function bountyTarget(state,target,time){
  const b=currentBounty(state,time);
  return !!b&&!b.done&&target?.depth>0&&target.id===b.id;
}
export function completeBounty(state,battle,receipt,time){
  const b=state.bounty;
  if(!battle.bounty||!bountyTarget(state,battle.target,time)||battle.bounty.day!==b.day||
     battle.bounty.id!==b.id||battle.startedAt<b.acceptedAt||battle.scene!==battle.target.scene||
     battle.status!=='won'||battle.enemyHp!==0||battle.attacks<1)return;
  b.done=true;
  receipt.bounty={id:b.id,day:b.day};
}
export function createBounties({bountyHelp,actor,getLiveActor,one,run,now,read,write,transaction,event,idle,isDeploymentDraining}){
  function inspect(account,ctx){
    const profile=actor(account),{scene,server}=profile;
    const session=ctx?.sessionId,live=session&&getLiveActor(account,{sessionId:session});
    if(!atDesk(profile)||!live||live.scene!==scene||live.server!==server||live.owner||live.teamId)
      error('ROOM','请在隐卫道场连上房间再看悬赏。');
    const state=read(account),time=now(),today=yardDay(time),active=currentBounty(state,time);
    const day=active?.day??today,rows=offers(day);
    const help=bountyHelp.desk({account,server,today,day,active,enrolled:!!state});
    const ticket=stamp('bounty:v2',session,account,server,scene,today,day,state?.revision,active,help.mine,help.helping);
    const bounty={account,scene,server,day,today,rows,ticket,enrolled:!!state,active,help,...prize};
    return {bounty,profile,time,state};
  }
  function getBounty(account,ctx){
    const {profile,bounty}=inspect(account,ctx);
    return {profile,bounty};
  }
  function bountyAction(account,body,ctx){
    const {action,id,ticket,requestId}=body||{};
    const help=helpActions.includes(action),ref=help&&action!=='announce';
    if(!help&&!['accept','collect'].includes(action)||Array.isArray(body)||Object.keys(body).length!==(ref?5:4)||
       ref&&(typeof body.signal!=='string'||!/^[a-f0-9-]{36}$/.test(body.signal))||
       !Number.isSafeInteger(id)||typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
       typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId))
      error('FIELDS','请从悬赏牌上选择一项。',400);
    return transaction(()=>{
      const {bounty:v,state,profile,time}=inspect(account,ctx);
      const {scene,server,day,active}=v;
      const fingerprint=JSON.stringify(['bounty',action,id,ticket,server,...(ref?[body.signal]:[])]);
      const prior=one('SELECT result,fingerprint FROM kunta_actions WHERE account=? AND request_id=?',account,requestId);
      if(prior){
        if(prior.fingerprint!==fingerprint)error('CONFLICT','这个操作号已经使用过。');
        return {profile,bounty:v,replayed:true,receipt:JSON.parse(prior.result).receipt};
      }
      if(ticket!==v.ticket)error('STALE','悬赏或战绩有变化，请刷新。');
      if(!state)error('GUARD','先去密道登记成为隐卫。');
      const row=v.rows.find(o=>o.id===id);
      if(!row)error('OFFER','今天没有这张悬赏令。');
      idle(account);
      if(isDeploymentDraining?.())error('PAUSE','服务器正在更新。',503);
      const receipt={action,id,ticket,requestId,day,scene,server,enemy:row.enemy};
      if(help){
        bountyHelp.change(v,body,receipt,time);
        run('INSERT INTO kunta_actions VALUES(?,?,?,?,?)',account,requestId,fingerprint,JSON.stringify({receipt}),time);
        return {...getBounty(account,ctx),replayed:false,receipt};
      }
      if(action==='accept'){
        if(active)error('TAKEN','请先查看已经接下的悬赏。');
        state.bounty={day,id,done:false,paid:false,acceptedAt:time};
      }else{
        if(!active?.done||active.paid||active.id!==id)error('LOCKED','请先打败这张悬赏令上的怪物。');
        awardDojoMaterials(state,time,prize);
        state.bounty.paid=true;
        Object.assign(receipt,prize);
      }
      if(!event(account,action==='accept'?'bounty':'bounty-paid',String(day),receipt,time))
        error('USED','这张悬赏已有记录，请刷新。');
      if(!Number.isSafeInteger(++state.revision))error('VERSION','隐卫档案需要核对。');
      write(account,state);
      run('INSERT INTO kunta_actions VALUES(?,?,?,?,?)',account,requestId,fingerprint,JSON.stringify({receipt}),time);
      return {...getBounty(account,ctx),replayed:false,receipt,kuntaUpdated:{revision:state.revision}};
    });
  }
  return {getBounty,bountyAction};
}
