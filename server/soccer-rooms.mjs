import {randomInt,randomUUID} from 'node:crypto';
import {createPitch} from '../public/legacy/canvas/soccer/pitch.mjs';

// 球场只使用已加入湿地的那条 /ws。频道属于一次页面打开，场号属于一场房间，
// round 属于一次开球；三者分开，旧页的关窗、按键和重发不能操作新的一局。
const WETLAND='7', SECOND=1000, FRAME=SECOND/30, LENGTH=180, GRACE=15*SECOND;
const sides=['A','B'], roster=['星星','圆圆','小树','泡泡','弹簧','小雨'];
const active=r=>['count','play','goal'].includes(r.phase);
const sideSize=(r,team)=>r.players.filter(p=>p.team===team).length;
const humans=r=>r.players.filter(p=>!p.ai);
const everyone=r=>humans(r).every(p=>p.ready&&!p.away)&&humans(r).length>=2;
const nickname=c=>Array.from(String(c?.profile?.name||'小盒子')).slice(0,20).join('');
const fieldOf=c=>c&&!c.removed&&c.room&&c.scene===WETLAND&&c.profile?.scene===WETLAND&&c.profile.server===c.server;

export function createSoccerRooms({accounts,store,send,scope,allowed,now=Date.now,random=Math.random,
  startClock=fn=>setInterval(fn,FRAME),stopClock=clearInterval}){
  const rooms=new Map(), viewers=new Map(), resting=new Map(), offers=new Map();
  let timer=null;
  function valid(c){return fieldOf(c)&&accounts.get(c.account)===c;}
  function blocked(a,b){
    try{return a!==b&&store.isSocialBlocked(a,b)!==false;}catch{return true;}
  }
  function deliver(v,event,data={}){
    const c=v.client;
    if(!valid(c)||v.server!==c.server||viewers.get(c)!==v)return;
    send(c,{type:'soccer',...scope(c),channel:v.channel,event,data});
  }
  function all(r,event,data){for(const v of r.members)deliver(v,event,data);}
  function error(v,reason){deliver(v,'sc:err',{reason});}
  function player(r,v){return r.players.find(p=>p.uid===v.uid);}
  function sync(r,one=null){
    const data={num:r.num,round:r.round,locked:r.locked,phase:r.phase,owner:r.owner,
      scoreA:r.scoreA,scoreB:r.scoreB,left:Math.ceil(r.left),matchSec:LENGTH,
      bots:r.players.length-r.members.size,
      players:r.players.map(({uid,name,team,ai,ready,goals,away})=>({
        uid,name,team,ai,ready,goals,owner:r.owner===uid,away:!!away}))};
    if(one)deliver(one,'sc:state',data);else all(r,'sc:state',data);
  }
  function list(v){
    const rows=[];
    for(const r of rooms.values()){
      if(r.server!==v.server||r.banned.has(v.account))continue;
      rows.push({num:r.num,phase:r.phase,locked:r.locked,humans:r.members.size,max:6,seats:r.players.length});
    }
    rows.sort((a,b)=>(a.num===v.room?.num?-1:b.num===v.room?.num?1:
      Number(a.phase!=='lobby'||a.locked||a.seats===6)-Number(b.phase!=='lobby'||b.locked||b.seats===6)));
    deliver(v,'sc:roomList',{rooms:rows,max:6});
  }
  function refresh(server){
    for(const v of viewers.values())if(v.server===server&&(!v.room||!active(v.room)))list(v);
  }
  function uniqueNum(){
    // 同时存在的球场最多为四位场号的容量，绝不挤占别人的号码。
    const start=randomInt(9000);
    for(let i=0;i<9000;i++){
      const num=String(1000+(i+start)%9000);
      if(!rooms.has(num))return num;
    }
    return null;
  }
  function add(r,team,v){
    const ai=!v,uid=(ai?'bot-':'p-')+(++r.next);
    const name=ai?roster[(++r.botIndex)%roster.length]:nickname(v.client);
    r.players.push({uid,team,name,ai,ready:ai,goals:0});
    if(ai)return;
    offers.delete(v.client);
    r.members.add(v);v.room=r;v.uid=uid;
    if(!r.owner)r.owner=uid;
    deliver(v,'sc:hello',{num:r.num,pid:uid,round:r.round});
  }
  function wake(){
    if(timer!==null)return;
    timer=startClock(tick);timer?.unref?.();
  }
  function stopWhenIdle(){
    if(timer!==null&&![...rooms.values()].some(r=>r.pending||active(r))){
      stopClock(timer);timer=null;
    }
  }
  function change(r){
    for(const p of humans(r))p.ready=false;
    r.touch=now();r.pending=0;sync(r);refresh(r.server);stopWhenIdle();
  }
  function release(v){
    const r=v.room;if(!r)return;
    cancelOffers(v);
    if(resting.get(v.account)===v)resting.delete(v.account);
    const p=player(r,v);v.room=null;v.uid=null;r.members.delete(v);
    if(!r.members.size){
      rooms.delete(r.num);refresh(r.server);stopWhenIdle();return;
    }
    if(r.owner===p.uid)r.owner=Array.from(r.members).find(m=>m.client)?.uid||r.members.values().next().value.uid;
    if(active(r)){
      // 保留这个球位及控球权，不把玩家身份留给替补。剩下的玩家继续本轮。
      p.name=p.team==='A'?'蓝队替补':'粉队替补';p.ai=true;p.away=false;p.ready=true;
      sync(r);refresh(r.server);
    }else{
      r.players.splice(r.players.indexOf(p),1);change(r);
    }
  }
  function leave(c,network=false){
    offers.delete(c);
    const v=viewers.get(c);if(!v)return;
    viewers.delete(c);v.client=null;
    if(network&&v.room&&active(v.room)){
      player(v.room,v).away=true;v.room.pitch.move(v.uid,0,0);
      v.expires=now()+GRACE;resting.set(v.account,v);sync(v.room);
    }else release(v);
  }
  function changed(c){
    const v=viewers.get(c);if(!v)return;
    if(!valid(c)||v.server!==c.server)return leave(c);
    const r=v.room;if(!r)return;
    if(Array.from(r.members).some(peer=>blocked(v.account,peer.account))){
      release(v);deliver(v,'sc:rejected',{reason:'互动权限变化，已离开球场。'});return;
    }
    const p=player(r,v),name=nickname(c);
    if(p.name!==name){p.name=name;sync(r);}
  }
  function watch(c,channel){
    const existing=viewers.get(c);
    if(existing?.channel===channel){
      if(existing.room){
        const r=existing.room;
        deliver(existing,'sc:hello',{num:r.num,pid:existing.uid,round:r.round});
        sync(r,existing);
        if(r.phase==='over')deliver(existing,'sc:over',r.result);
      }
      return list(existing);
    }
    // 从大世界的邀请第一次打开足球时，还没有订阅者。别把这张票当成旧花名册清掉。
    if(existing)leave(c);
    const old=resting.get(c.account);
    if(old&&old.channel===channel&&old.session===c.sessionId&&old.server===c.server&&
       old.expires>now()&&!Array.from(old.room.members).some(m=>blocked(m.account,c.account))){
      resting.delete(c.account);old.client=c;viewers.set(c,old);
      const r=old.room;player(r,old).away=false;
      deliver(old,'sc:hello',{num:r.num,pid:old.uid,round:r.round});
      sync(r);
      if(r.pitch)deliver(old,'sc:tick',r.pitch.packet());
      if(r.phase==='count')deliver(old,'sc:count',{ms:Math.max(1,r.resume-now())});
      if(r.phase==='over')deliver(old,'sc:over',r.result);
      return list(old);
    }
    if(old)release(old);
    const v={channel,account:c.account,session:c.sessionId,server:c.server,client:c,room:null,uid:null};
    viewers.set(c,v);list(v);
  }
  function create(v,locked){
    if(v.room)return error(v,'请先离开当前球场。');
    const num=uniqueNum();
    if(!num||[...rooms.values()].filter(r=>r.server===v.server).length>=64)return error(v,'球场都有人了，请稍后再试。');
    const r={num,server:v.server,phase:'lobby',round:0,locked:locked===true,members:new Set(),
      players:[],owner:'',banned:new Set(),left:LENGTH,scoreA:0,scoreB:0,next:0,botIndex:-1};
    rooms.set(num,r);add(r,'A',v);change(r);
  }
  function join(v,num){
    if(v.room)return error(v,'请先离开当前球场。');
    const r=rooms.get(num);
    if(!r||r.server!==v.server||r.banned.has(v.account)||
      Array.from(r.members).some(m=>blocked(m.account,v.account)))return error(v,'当前线路没有可加入的这个球场。');
    if(r.locked)return error(v,'这座球场已锁门，请房主先开门。');
    if(r.phase!=='lobby')return error(v,'这场比赛已经开始了，请等下一局。');
    if(r.players.length>=6)return error(v,'这座球场坐满了，请换一个。');
    add(r,sideSize(r,'A')<=sideSize(r,'B')?'A':'B',v);change(r);
  }
  // 仅同服同在湿地、互为好友、均未屏蔽且还没有入场的玩家可以收到邀请。
  // 场号本来就公开；短期邀请编号防止重用旧弹窗，不赋予越过锁门的权限。
  function available(v,r){
    if(r.phase!=='lobby'||r.locked||r.players.length>=6||!valid(v.client)||v.room!==r)return [];
    return (store.friendAccounts?.(v.account)??[]).map(f=>accounts.get(String(f.account)))
      .filter(c=>valid(c)&&c!==v.client&&c.server===r.server&&!viewers.get(c)?.room&&!resting.has(c.account)&&
        !r.banned.has(c.account)&&!Array.from(r.members).some(p=>blocked(c.account,p.account)));
  }
  function offer(v,r,target){
    if(!allowed(v.client,'soccer-invite',.2,2))return error(v,'等一会儿再邀请。');
    const c=available(v,r).find(p=>p.account===target);
    if(!c)return error(v,'好友不在湿地或位置有变化，请重新选择。');
    if(!allowed(c,'soccer-notice',.05,1))return error(v,'好友刚收到过邀请，等一会再试。');
    const id=randomUUID();
    offers.set(c,{id,room:r,from:v,expires:now()+30000});
    send(c,{type:'soccer',...scope(c),event:'sc:invite',data:{id,num:r.num,name:nickname(v.client)}});
    deliver(v,'sc:invited',{name:nickname(c)});
  }
  function accept(v,id){
    const item=offers.get(v.client);
    if(!item||item.id!==id)return error(v,'这张球场邀请已失效。');
    offers.delete(v.client);
    const r=item.room;
    if(item.expires<=now()||rooms.get(r.num)!==r||!available(item.from,r).includes(v.client))
      return error(v,'邀请已过期或球场有变化，请重新选择。');
    join(v,r.num);
  }
  function cancelOffers(v){
    for(const [c,o] of offers)if(o.from===v||c===v.client)offers.delete(c);
  }
  function start(r,t){
    r.round++;r.pending=0;r.scoreA=r.scoreB=0;r.matchSec=r.left=LENGTH;
    for(const team of sides)while(sideSize(r,team)<3)add(r,team);
    r.players.forEach(p=>{p.goals=0;});
    for(const v of r.members)cancelOffers(v);
    r.phase='count';r.resume=t+3000;r.tick=0;
    r.pitch=createPitch(r,{random,expire:15,onKick:()=>all(r,'sc:kick',{})});
    sync(r);all(r,'sc:tick',r.pitch.packet());all(r,'sc:count',{ms:3000});refresh(r.server);
  }
  function replay(r){
    r.players=humans(r);for(const p of r.players)p.goals=0;
    r.phase='lobby';r.result=null;r.pitch=null;r.left=LENGTH;
    r.scoreA=r.scoreB=0;
    change(r);
  }
  function play(r,t){
    if(r.phase!=='play'){
      if(t<r.resume)return;
      if(r.phase==='goal')r.pitch.reset(r.kickoff);
      r.phase='play';r.nextStep=r.resume+FRAME;
      sync(r);all(r,'sc:tick',r.pitch.packet());
    }
    // 用实际经过的时间推进；每次最多补八帧，避免主循环长时间阻塞。
    let update=false;
    for(let i=0;i<8&&r.nextStep<=t;i++){
      r.nextStep+=FRAME;
      const out=r.pitch.step();
      if(out?.goal){
        r.resume=t+out.ms;r.kickoff=out.goal==='A'?'B':'A';
        sync(r);all(r,'sc:tick',r.pitch.packet());all(r,'sc:goal',out);return;
      }
      if(out?.over){
        r.touch=t;r.result=out;
        sync(r);all(r,'sc:tick',r.pitch.packet());all(r,'sc:over',out);
        refresh(r.server);return;
      }
      if(++r.tick%2===0)update=true;
    }
    if(update)all(r,'sc:tick',r.pitch.packet());
  }
  function clean(t=now()){
    for(const [c,o] of offers)if(o.expires<=t||!valid(c))offers.delete(c);
    for(const v of viewers.values())if(!valid(v.client)||v.server!==v.client.server)leave(v.client);
    for(const v of resting.values())if(v.expires<=t)release(v);
    for(const r of rooms.values())if(!active(r)&&t-r.touch>=10*60*SECOND){
      rooms.delete(r.num);
      for(const v of r.members){
        resting.delete(v.account);v.room=null;v.uid=null;deliver(v,'sc:closed',{room:r.num});
      }
      refresh(r.server);
    }
  }
  function tick(){
    const t=now();
    for(const v of resting.values())if(v.expires<=t)release(v);
    for(const r of rooms.values()){
      if(r.pending&&r.pending<=t){
        if(everyone(r))start(r,t);else r.pending=0;
      }else if(active(r))play(r,t);
    }
    stopWhenIdle();
  }
  function lobby(v,r,event,d){
    const p=player(r,v),owner=r.owner===v.uid;
    if(event==='sc:ready'&&typeof d.v==='boolean'){
      p.ready=d.v;r.touch=now();
      if(!everyone(r)){r.pending=0;stopWhenIdle();}
      else if(!r.pending){
        r.pending=now()+1500;
        all(r,'sc:soon',{why:'都准备好了，即将开球！'});wake();
      }
      sync(r);return;
    }
    if(event==='sc:team'&&sides.includes(d)&&p.team!==d){
      if(sideSize(r,d)>=3)return error(v,'那一队已经满了。');
      p.team=d;change(r);return;
    }
    if(!owner)return error(v,'只有房主可以这样做。');
    if(event==='sc:lock'&&typeof d.on==='boolean'){
      r.locked=d.on;r.touch=now();
      if(d.on)for(const member of r.members)cancelOffers(member);
      deliver(v,'sc:locked',{ok:true,on:r.locked});
      sync(r);refresh(r.server);return;
    }
    if(event==='sc:boot'){
      const target=Array.from(r.members).find(u=>u.uid===d.uid&&u!==v);
      if(!target)return error(v,'这个座位已经变了。');
      if(r.banned.size>=64)return error(v,'请换一座球场。');
      const name=player(r,target).name;
      r.banned.add(target.account);release(target);
      deliver(target,'sc:booted',{out:true,by:p.name,room:r.num});
      deliver(v,'sc:booted',{name});return;
    }
    if(event==='sc:bots'&&sides.includes(d.side)&&Number.isInteger(d.n)){
      const count=r.players.length-r.members.size;
      if(d.n===count+1&&sideSize(r,d.side)<3)add(r,d.side);
      else if(d.n===count-1){
        const i=r.players.findIndex(x=>x.ai&&x.team===d.side&&(!d.uid||x.uid===d.uid));
        if(i<0)return error(v,'这个座位已经变了。');
        r.players.splice(i,1);
      }else return error(v,'人数变了，请再选一次。');
      change(r);
    }
  }
  function receive(c,m){
    if(!valid(c)||typeof m.channel!=='string'||!/^[a-zA-Z0-9_-]{8,64}$/.test(m.channel))return;
    const {event,channel}=m,d=m.data??{};
    if(event!=='sc:team'&&(typeof d!=='object'||Array.isArray(d)))return;
    if(event==='sc:watch'){
      if(allowed(c,'soccer-watch',1,4))watch(c,channel);
      return;
    }
    const v=viewers.get(c);
    if(!v||v.channel!==channel||v.server!==c.server)return;
    if(event==='sc:drop')return leave(c);
    const r=v.room;
    if(event==='sc:input'||event==='sc:kick'){
      if(!r||r.phase!=='play'||m.num!==r.num||m.round!==r.round)return;
      if(event==='sc:input'){
        if(allowed(c,'soccer-move',14,6))r.pitch.move(v.uid,d.dx,d.dy);
      }else if(allowed(c,'soccer-shot',4,3))r.pitch.shoot(v.uid,d);
      return;
    }
    if(event==='sc:rooms'){
      if(allowed(c,'soccer-rooms',1,4))list(v);
      return;
    }
    if(event==='sc:leave'&&r&&r.num===m.num&&r.round===m.round){
      release(v);deliver(v,'sc:left');return;
    }
    if(!allowed(c,'soccer-lobby',3,9))return error(v,'操作太快了，请稍等。');
    if(event==='sc:accept')return accept(v,d.id);
    if(event==='sc:create')return create(v,d.locked);
    if(event==='sc:join')return join(v,d.room);
    if(!r||m.num!==r.num||m.round!==r.round)return;
    if(event==='sc:friends'){
      const friends=available(v,r).map(c=>({account:c.account,name:nickname(c)}));
      return deliver(v,'sc:friends',{friends,num:r.num});
    }
    if(event==='sc:invite')return offer(v,r,d.target);
    if(event==='sc:back'&&r.phase==='over')return replay(r);
    if(r.phase==='lobby')lobby(v,r,event,d);
  }
  function close(){
    if(timer!==null)stopClock(timer);
    timer=null;
    viewers.clear();rooms.clear();resting.clear();offers.clear();
  }
  return {receive,leave,changed,clean,close};
}
