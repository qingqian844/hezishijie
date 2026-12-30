import {validReply,command} from './state.mjs?v=video-767';

// 轮询、下单和查单三个动作串行。遇到回包丢失时只查原单，不自动补招。
export function createChannel({owner,here,request,paint,note,
  now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout,uuid=()=>crypto.randomUUID()}){
  let state=null,queued=null,seeking=null,offline=false,busy=false,closed=false;
  let timer,offset=0,refreshAgain=false;
  const alive=()=>!closed&&here();
  const locked=()=>!!(queued||seeking||offline||!state);
  const clock=()=>Math.floor(now()+offset);
  const present=()=>{if(alive())paint(state,{locked:locked(),offline,checking:!!seeking});};
  function arm(delay){
    cancel(timer);
    if(alive()&&!busy)timer=schedule(run,delay);
  }
  function submit(action,choice){
    if(!alive()||locked())return false;
    const next=command(state,action,choice,uuid());
    if(!next)return false;
    queued=next;
    present();arm(0);
    return true;
  }
  function refresh(){
    if(!alive())return;
    if(busy)refreshAgain=true;
    else arm(0);
  }
  async function run(){
    if(!alive()||busy)return;
    busy=true;
    const checking=!!seeking,order=seeking||queued;
    const body=checking?{action:'check',requestId:order.requestId}:order;
    let retry=0;
    try{
      const msg=await request(body);
      if(!alive())return;
      if(!validReply(msg,owner,order,checking))throw Error('战报与本次行动不符');
      state=msg.war;
      offset=msg.serverTime-now();
      if(checking)note('已核对原单，本次行动只算一次。');
      else if(offline)note('已连上，继续当前战局。');
      offline=false;seeking=null;
      if(!order&&queued){
        const k=queued.action;
        const choice=k==='join'?queued.roomId:(queued.field??queued.move??queued.side);
        if(JSON.stringify(command(state,k,choice,queued.requestId))!==JSON.stringify(queued)){
          queued=null;note('战况有变化，请重新选择。',true);
        }
      }
    }catch(e){
      if(!alive())return;
      offline=true;queued=null;
      if(e.status>=400&&e.status<500){
        seeking=null;
        note(checking?'未找到原单，请看最新战报后再决定。':e.message,true);retry=900;
      }else{
        if(order)seeking=order;
        note(seeking?'正在核对原单，请稍候…':'暂未连上，正在重读战报…',true);
        retry=order&&!checking?240:1900;
      }
    }finally{
      busy=false;
      if(queued===order)queued=null;
      if(alive()){
        const delay=retry||(queued||refreshAgain?0:state?.room?.status==='battle'?950:1700);
        refreshAgain=false;present();arm(delay);
      }
    }
  }
  function close(){closed=true;cancel(timer);queued=null;seeking=null;}
  return {clock,submit,close,refresh};
}

// 同回合对方先按确认时，只改状态文字，保留本机正在按下的招式和确认按钮。
// 上一帧的序列化结果必须完全一致，换回合、切站、待核单等仍由完整渲染处理。
export function updatePeerMove(area,state,status,previous){
  const room=state?.room;
  if(!previous||room?.status!=='battle'||room.server!==state.server)return false;
  const peer=room.players.find(p=>p.side!==room.side);
  if(!peer?.sent)return false;
  const players=room.players.map(p=>p===peer?{...p,sent:false}:p);
  if(JSON.stringify([{...state,room:{...room,players}},status])!==previous)return false;
  const label=area.querySelector('.fighter.'+peer.side+' .status');
  if(!label)return false;
  label.textContent='已出招';
  return true;
}
