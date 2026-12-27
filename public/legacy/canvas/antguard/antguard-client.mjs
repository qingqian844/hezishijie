import {createAntguardGame,ANTGUARD_RULES as R} from './antguard-engine.mjs';
const batch=120;
const terminal=mode=>mode==='over'||mode==='win';
const makeId=()=>globalThis.crypto.randomUUID();

/** Ordered control transport, independent of the DOM. A lost reply retains the
 * exact request body/nonce. A response from a previous account or scene cannot
 * adopt its profile, revive its game, or start another economic operation. */
export function createAntguardClient({request,getScope,onState=()=>{},onStatus=()=>{},onProfile=()=>{},onEffects=()=>{},id=makeId}){
  let generation=0,closed=false,owner=null,game=null,verified=null,runId='',phase='loading',pauseReason='',buffer=[],pending=null,inFlight=null,settled=null;
  function scopeMatches(p){const s=getScope?.();return !!p&&(!s||s.account===p.account&&s.server===p.server&&s.scene===p.scene)&&(!owner||p.account===owner.account&&p.server===owner.server&&p.scene===owner.scene)&&p.scene===R.scene;}
  function live(epoch){return !closed&&epoch===generation&&(!owner||scopeMatches(owner));}
  function state(){return {phase,pauseReason,runId,owner:owner?{...owner}:null,pending:!!pending,buffered:buffer.length,settled,game:game?.state()||null};}
  function publish(){if(game){const s=game.state();if(terminal(s.mode))s.plan={...(s.plan||{}),coin:settled?.coins||0,pending:!settled};onState(s);}onStatus(state());}
  function pause(reason='manual'){if(phase==='play'){phase='paused';pauseReason=reason;publish();}}
  function resume(){if(closed||!game||pauseReason==='network'||pending&&pauseReason==='error'||!scopeMatches(owner))return false;if(phase==='paused'){phase=terminal(game.state().mode)?'finishing':'play';pauseReason='';publish();if(phase==='finishing')void flush();return true;}return false;}
  function invalidate(){generation++;closed=true;phase='closed';buffer=[];publish();}
  function adopt(data,epoch){if(!live(epoch)||!scopeMatches(data.profile))return false;onProfile(data.profile);return true;}
  function operationBody(action,extra={}){return {action,version:R.version,requestId:id(),...extra};}
  async function perform(item){
    const epoch=generation;
    try{
      const data=await request('/api/antguard/action',{method:'POST',body:item.body,adoptProfile:false});
      if(!live(epoch))return false;
      if(!scopeMatches(data.profile)||data.antguard?.owner?.account!==owner.account)throw new Error('账号或场景已经改变，请重新进入游戏');
      if(data.operation?.requestId!==item.body.requestId||data.operation?.action!==item.body.action)throw new Error('服务器没有确认本次游戏操作');
      item.accept(data);
      if(!adopt(data,epoch))return false;
      pending=null;
      if(pauseReason==='error'){
        // 终局最后一包补传成功后会自动核奖，只有未完局才需要玩家继续。
        const ended=game&&terminal(game.state().mode);
        phase=ended?'finishing':'paused';pauseReason=ended?'':'manual';
      }
      publish();return true;
    }catch(error){
      if(live(epoch)){phase='paused';pauseReason='error';onStatus({...state(),error:error.message||'保存失败，请重试'});}return false;
    }
  }
  async function sendPending(){
    if(inFlight)return inFlight;
    if(!pending||closed)return false;
    const item=pending;
    inFlight=perform(item);
    const success=await inFlight;inFlight=null;
    if(success&&live(generation)){
      if(pauseReason==='network'&&!buffer.length){phase=terminal(game.state().mode)?'finishing':'play';pauseReason='';publish();}
      // 游戏还在跑时，回包间隙多出的几帧等下一批再发。否则每次回包
      // 又触发一个微小请求，正常操作也会触发每分钟的请求上限。
      const draining=phase==='paused'||phase==='finishing';
      if(buffer.length>=batch||draining&&buffer.length||game&&terminal(game.state().mode)&&!settled)void flush();
    }
    return success;
  }
  async function load(){
    const epoch=generation;
    try{
      const data=await request('/api/antguard',{adoptProfile:false});
      if(!live(epoch))return false;
      if(!scopeMatches(data.profile)||data.antguard?.rules?.version!==R.version)throw new Error('请从白蚁窝重新打开灭蚁小卫士');
      owner={account:data.profile.account,server:data.profile.server,scene:data.profile.scene};
      if(!adopt(data,epoch))return false;
      const row=data.antguard.current;
      if(row?.resumable&&row.snapshot){runId=row.id;game=createAntguardGame(row.seed,row.snapshot);verified=createAntguardGame(row.seed,row.snapshot);phase='paused';pauseReason='manual';}
      else phase='intro';
      publish();return true;
    }catch(error){if(live(epoch)){phase='loading-error';onStatus({...state(),error:error.message});}return false;}
  }
  async function start(){
    if(closed||!owner||!scopeMatches(owner)||inFlight||pending||!['intro','settled'].includes(phase))return false;
    phase='starting';settled=null;buffer=[];publish();
    const body=operationBody('start');
    pending={body,accept(data){
      const row=data.antguard.current;
      if(!row?.resumable||row.id!==data.operation.runId||!row.snapshot||row.frame!==0)throw new Error('未取得有效的服务器开局');
      runId=row.id;game=createAntguardGame(row.seed,row.snapshot);verified=createAntguardGame(row.seed,row.snapshot);phase='play';pauseReason='';
    }};
    return sendPending();
  }
  function advance(mask){
    if(phase!=='play'||closed||!scopeMatches(owner))return false;
    if(!game.step(mask))return false;
    onEffects(game.events());
    buffer.push(mask);
    if(terminal(game.state().mode)){phase='finishing';pauseReason='';}
    if(buffer.length>=360){phase='paused';pauseReason='network';}
    publish();
    if(buffer.length>=batch||terminal(game.state().mode))void flush();
    return true;
  }
  async function flush(){
    if(closed||!game||settled||!scopeMatches(owner))return false;
    if(inFlight)return inFlight;
    if(pending)return sendPending();
    if(buffer.length){
      const inputs=buffer.splice(0,R.maxBatch),fromFrame=verified.state().frame,next=createAntguardGame(verified.snapshot().seed,verified.snapshot());
      for(const mask of inputs)if(!next.step(mask))throw new Error('本地结束后的输入无效');
      const expected=next.state(),body=operationBody('input',{runId,fromFrame,inputs});
      pending={body,accept(data){const result=data.operation;for(const key of ['frame','score','lives','levelIdx','mode','killed'])if(result[key]!==expected[key])throw new Error('游戏重放校验不一致，请重新读取');verified=next;}};
      return sendPending();
    }
    if(terminal(game.state().mode)){
      const body=operationBody('settle',{runId});
      pending={body,accept(data){
        const result=data.operation,expected=verified.state();
        if(result.runId!==runId||result.score!==expected.score||result.frames!==expected.frame||!Number.isInteger(result.coins)||result.coins<0||result.coins>R.MAX_PAYOUT)throw new Error('服务器结算回执无效');
        settled=result;phase='settled';pauseReason='';
      }};
      return sendPending();
    }
    return true;
  }
  async function retry(){if(phase==='loading-error')return load();if(pending)return sendPending();return flush();}
  function intro(){if(!settled)return false;phase='intro';game=null;verified=null;runId='';buffer=[];pending=null;settled=null;publish();return true;}
  function close(){
    if(closed)return;
    const body=runId&&!settled?operationBody('abandon',{runId}):null;
    invalidate();
    if(body)return request('/api/antguard/action',{method:'POST',body,adoptProfile:false,keepalive:true}).catch(()=>{});
  }
  return {load,start,advance,pause,resume,flush,retry,intro,close,invalidate,state};
}
