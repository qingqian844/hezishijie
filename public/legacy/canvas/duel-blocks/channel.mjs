import {validReply,phase,seats,keys} from './model.mjs?v=video-757';

// 同一时刻只发一个请求。新按键按最新回执排号，换桌后旧按键不再生效。
export function createChannel({owner,here,request,notify,paint,
  now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout,
  requestId=()=>crypto.randomUUID()}){
  let current=null,offset=0,armed=false,task=null,timer=null,checking=null,busy=false;
  let lastKey=-Infinity,offline=false,closed=false;
  const queued=[];
  const live=()=>!closed&&here();
  const clock=()=>Math.floor(now()+offset);
  function arm(delay){
    cancel(timer);if(!live()||busy)return;
    timer=schedule(run,delay);
  }
  function playing(){
    return live()&&!offline&&current?.available&&armed&&phase(current.room,clock())==='playing';
  }
  function render(){
    if(live())paint(current,{offline,clock:clock(),armed,locked:!!task,queued:queued.length});
  }
  function key(value){
    if(!playing()||task||!keys.includes(value)||queued.length>=4)return;
    queued.push({key:value,roomId:current.room.roomId});
    arm(0);
  }
  function act(action,roomId){
    if(!live()||!current||task||offline)return;
    if(action==='leave'){
      if(!current.room||roomId!==current.room.roomId)return;
    }else if(!current.available||current.room||!(action==='create'||
      action==='join'&&current.waiting.some(v=>v.roomId===roomId)))return;
    queued.length=0;
    task={action,requestId:requestId()};
    if(action!=='create')task.roomId=roomId;
    render();arm(0);
  }
  function more(){
    return current?.room?.status==='playing'?390:current?.room?1200:2700;
  }
  function choose(){
    if(checking)return {action:'check',requestId:checking.requestId};
    if(task)return task;
    const room=current?.room;
    if(queued.length){
      const next=queued.shift();
      if(playing()&&room.roomId===next.roomId){
        lastKey=now();
        return {action:'key',...next,seq:seats(room,owner.account)[0].seq+1,requestId:requestId()};
      }
      queued.length=0;
    }
    return current?.available&&room?{action:'sync',roomId:room.roomId}:null;
  }
  async function run(){
    if(!live()||busy)return;
    if(!checking&&!task&&queued.length&&now()-lastKey<100){
      arm(Math.ceil(100-(now()-lastKey)));return;
    }
    const body=choose(),order=checking||body;
    let delay;
    busy=true;
    try{
      const message=await request(body);
      if(!live())return;
      if(!validReply(message,owner,order,!!checking))throw Error('桌面回包与本局不符');
      if(checking)notify('已核对原单，按键和胜负都只算一次。');
      else if(offline)notify('已重新连上，按当前桌面继续。');
      const old=current;
      current=message.duel;
      offset=message.serverTime-now();
      armed=phase(current.room,message.serverTime)==='playing'&&message.serverTime<current.room.expiresAt;
      if(!armed||current.room?.roomId!==old?.room?.roomId)queued.length=0;
      if(!body&&current.room&&current.available)delay=0;
      offline=false;checking=null;
    }catch(error){
      if(!live())return;
      queued.length=0;
      if(error.status>=400&&error.status<500&&(!checking||error.code==='BLOCKS_MISSING')){
        notify(checking?'这一步未收到，请核对桌面后再操作。':error.message,true);
        checking=null;
        current=null;
        offline=true;delay=450;
      }else{
        const first=body?.requestId&&!checking;
        if(first)checking=order;
        offline=true;delay=first?240:1100;
        notify(checking?'正在查原单，请稍候…':'桌面未同步，正在重连…',true);
      }
    }finally{
      busy=false;
      if(task===order||offline)task=null;
      if(live()){
        if(task&&task.action==='leave'&&task.roomId!==current?.room?.roomId)task=null;
        render();arm(task||queued.length?0:delay??more());
      }
    }
  }
  function close(){closed=true;queued.length=0;cancel(timer);}
  return {key,act,clock,playing,close,refresh:()=>arm(0)};
}
