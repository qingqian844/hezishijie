// 同服赛借用大世界现有的 /ws，不另开连接，不转发登录资料。
// 本页只发意图，帧、座位、进球和终场均由服务器决定。
(function(root){
  'use strict';
  root.WetlandSoccer=function(host){
    const owner=host.BoxAPI.getProfile(),account=owner?.account,server=owner?.server;
    const channel=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(3))).join('_');
    const listeners=new Map(),removers=[];
    let live=true,num='',round=0,playing=false,online=false,watching=false;
    let drive=null,moveTimer=null,watchTimer=null,lastMove=-Infinity;
    function valid(){
      const p=host.BoxAPI.getProfile();
      return live&&account&&account===p?.account&&p.server===server&&p.scene==='7'&&
        host.BoxScenes?.current==='7'&&root.frameElement?.isConnected!==false;
    }
    function ready(){
      const net=host.BoxOnline;
      return valid()&&net?.ready&&net.room?.scene==='7'&&net.room.server===server;
    }
    function listen(el,key,fn){
      el.addEventListener(key,fn);removers.push(()=>el.removeEventListener(key,fn));
    }
    function fire(event,data){
      if(live)for(const f of listeners.get(event)||[])f(data);
    }
    function send(event,data={}){
      return ready()&&host.BoxOnline.soccer({event,channel,num,round,data});
    }
    function clearDrive(){
      clearTimeout(moveTimer);drive=null;moveTimer=null;lastMove=-Infinity;
    }
    function flush(){
      moveTimer=null;
      if(!drive||!playing||!online||!ready())return clearDrive();
      lastMove=performance.now();
      send('sc:input',drive);
      // 摇杆停在边缘时没有 pointermove，要续发；松手必须补一次零向量。
      if(drive.dx||drive.dy)moveTimer=setTimeout(flush,200);
      else drive=null;
    }
    function move(dx,dy){
      if(!playing||!online||!Number.isFinite(dx)||!Number.isFinite(dy))return;
      if(!drive&&!dx&&!dy)return;
      if(drive?.dx===dx&&drive?.dy===dy)return;
      drive={dx,dy};clearTimeout(moveTimer);
      const wait=80-(performance.now()-lastMove);
      if(wait<=0)flush();else moveTimer=setTimeout(flush,wait);
    }
    function clearSeat(){
      playing=false;num='';round=0;clearDrive();
    }
    function receive({detail:p}){
      if(!ready()||p?.server!==server||p.scene!=='7')return;
      if(!p.channel&&p.event==='sc:invite'&&online&&!num)return fire('sc:invite',p.data);
      if(p.channel!==channel||!watching||!p.data)return;
      const d=p.data;
      if(!online){
        online=true;clearTimeout(watchTimer);
        fire('connect',{});
      }
      if(p.event==='sc:hello'){num=d.num;round=d.round;}
      if(p.event==='sc:state'){
        if(d.num!==num||d.round<round)return;
        round=d.round;playing=d.phase==='play';if(!playing)clearDrive();
      }
      if(!num&&['sc:tick','sc:count','sc:over','sc:goal','sc:soon','sc:kick'].includes(p.event))return;
      if(['sc:left','sc:closed','sc:rejected'].includes(p.event)||p.event==='sc:booted'&&d.out)clearSeat();
      fire(p.event,d);
    }
    function connect(){
      if(!valid()){
        fire('sc:offline',{reason:'你已经离开湿地，请回到湿地重新入场。'});
        return disconnect();
      }
      if(!ready()){
        if(watching){
          watching=false;online=false;clearSeat();clearTimeout(watchTimer);
          fire('disconnect',{});
        }
        return;
      }
      if(watching)return;
      watching=true;
      send('sc:watch');
      watchTimer=setTimeout(()=>{
        if(online||!live)return;
        watching=false;
        fire('sc:offline',{reason:'球场暂未连接，点写字板刷新重试，或选择单人陪练。'});
      },5000);
    }
    function disconnect(){
      if(!live)return;
      if(watching)send('sc:drop');
      live=false;clearTimeout(watchTimer);clearDrive();
      removers.splice(0).forEach(f=>f());listeners.clear();
    }
    const socket={
      on(event,fn){
        if(!listeners.has(event))listeners.set(event,[]);
        listeners.get(event).push(fn);return socket;
      },
      emit(event,data={}){
        if(!live)return;
        if(event==='sc:rooms'&&!online)return connect();
        if(!online||!ready())return;
        if(event==='sc:move')return move(data.dx,data.dy);
        if(event==='sc:aim')return;
        if(event==='sc:kick'&&!playing)return;
        send(event,data);
      },
      disconnect
    };
    listen(host,'box:soccer',receive);
    for(const name of ['box:profile','box:room-ready','box:scenechanged','box:online-count'])listen(host,name,connect);
    listen(host,'box:logout',disconnect);listen(root,'pagehide',disconnect);
    listen(root,'blur',()=>move(0,0));
    queueMicrotask(connect);
    return socket;
  };
})(window);
