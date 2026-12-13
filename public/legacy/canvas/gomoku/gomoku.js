/* Server-owned Gomoku. The browser draws confirmed snapshots and submits bounded actions only. */
(function(){
  'use strict';
  var $=function(id){return document.getElementById(id);},stage=$('stage'),canvas=$('board'),ctx=canvas.getContext('2d');
  var game=null,board=Array.from({length:15},function(){return Array(15).fill(0);}),history=[],turn=1,mode='ai',human=1,over=false,thinking=false,winCells=null;
  var hover=null,focus=[7,7],busy='',generation=0,disposed=false,authorized=true,owner=null,controller=null,requestTimer=null,followTimer=null,tickTimer=null;
  var notice='',retryAllowed=false,modalKind='',shownResult=null,reservationObserved=false,closeNotified=false;
  var room=null,rooms=[],roomFailures=0,roomLoaded=false,roomMembershipPending=false,pendingExit=null,roomResult=null,lobbyView='',booting=true;
  var host=window;
  try{if(window.parent!==window&&window.parent.BoxAPI)host=window.parent;}catch(_){}
  var api=host.BoxAPI||window.BoxAPI;
  function scope(){
    var p=api&&api.getProfile&&api.getProfile();if(!p||!p.account)return null;
    var scene=host.BoxScenes&&host.BoxScenes.current||p.scene||'';
    return {account:String(p.account),server:String(p.server===undefined?'':p.server),scene:String(scene),visitOwner:String(p.visitOwner||'')};
  }
  function same(a,b){return !!a&&!!b&&a.account===b.account&&a.server===b.server&&a.scene===b.scene&&a.visitOwner===b.visitOwner;}
  function attached(){try{return window.parent===window||!!window.frameElement&&window.frameElement.isConnected;}catch(_){return false;}}
  function current(slot){return !disposed&&authorized&&attached()&&host.BoxAPI===api&&slot.generation===generation&&(owner?same(owner,slot.owner)&&same(owner,scope()):!slot.owner&&!scope());}
  function acceptCurrent(slot){if(current(slot))return true;if(!disposed&&slot.generation===generation)dispose(false,false);return false;}
  function stopRequests(){if(controller)controller.abort();controller=null;clearTimeout(requestTimer);requestTimer=null;clearTimeout(followTimer);followTimer=null;}
  function foregroundBusy(){return !!busy&&busy!=='roomPoll';}
  function begin(kind){generation++;stopRequests();busy=kind;var passive=kind==='roomPoll';if(!passive){notice='';retryAllowed=false;}controller=new AbortController();var slot={generation:generation,owner:owner,controller:controller,passive:passive};if(!passive){status();render();}return slot;}
  function canPlay(){return !disposed&&authorized&&!foregroundBusy()&&!thinking&&!over&&$('modal').hidden&&(mode==='online'?!!room&&room.status==='playing'&&turn===room.you:!!game&&(mode==='local'||turn===human));}
  function fit(){var k=Math.min(innerWidth/1024,innerHeight/645);stage.style.transform='scale('+k+')';stage.style.left=Math.max(0,(innerWidth-1024*k)/2)+'px';stage.style.top=Math.max(0,(innerHeight-645*k)/2)+'px';}
  addEventListener('resize',fit);fit();
  function sound(){try{var AudioContext=window.AudioContext||window.webkitAudioContext;if(!AudioContext)return;var ac=sound.ac||(sound.ac=new AudioContext()),o=ac.createOscillator(),g=ac.createGain();o.type='sine';o.frequency.setValueAtTime(640,ac.currentTime);o.frequency.exponentialRampToValueAtTime(260,ac.currentTime+.06);g.gain.setValueAtTime(.055,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+.08);o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+.08);}catch(_){}}
  function stone(x,y,color,alpha){ctx.save();ctx.globalAlpha=alpha===undefined?1:alpha;ctx.shadowColor='#3a200a66';ctx.shadowOffsetX=2;ctx.shadowOffsetY=3;ctx.shadowBlur=3;var g=ctx.createRadialGradient(x-5,y-6,1,x,y,16);g.addColorStop(0,color===1?'#706c62':'#ffffff');g.addColorStop(.45,color===1?'#2c2b26':'#faf7e9');g.addColorStop(1,color===1?'#0d0c0a':'#c4bca7');ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,15.8,0,Math.PI*2);ctx.fill();ctx.shadowColor='transparent';ctx.strokeStyle=color===1?'#0b0805':'#aaa086';ctx.lineWidth=.8;ctx.stroke();ctx.restore();}
  function render(){
    ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,552,552);ctx.strokeStyle='#573919bf';ctx.lineWidth=1;ctx.beginPath();for(var i=0;i<15;i++){var p=24+i*36;ctx.moveTo(24,p);ctx.lineTo(528,p);ctx.moveTo(p,24);ctx.lineTo(p,528);}ctx.stroke();
    ctx.fillStyle='#513111';[[3,3],[11,3],[7,7],[3,11],[11,11]].forEach(function(p){ctx.beginPath();ctx.arc(24+p[0]*36,24+p[1]*36,3.3,0,Math.PI*2);ctx.fill();});
    ctx.font='10px Microsoft YaHei';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#68411e';for(var i=0;i<15;i++){ctx.fillText(String.fromCharCode(65+i),24+i*36,10);ctx.fillText(String(15-i),10,24+i*36);}
    for(var y=0;y<15;y++)for(var x=0;x<15;x++)if(board[y][x])stone(24+x*36,24+y*36,board[y][x]);
    if(hover&&!board[hover[1]][hover[0]]&&!over&&canPlay())stone(24+hover[0]*36,24+hover[1]*36,turn,.35);
    if(history.length){var last=history[history.length-1];ctx.strokeStyle=last.color===1?'#f4d549':'#9b4b24';ctx.lineWidth=2;ctx.strokeRect(24+last.x*36-4,24+last.y*36-4,8,8);}
    if(winCells){ctx.strokeStyle='#c43c29';ctx.lineWidth=4;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(24+winCells[0][0]*36,24+winCells[0][1]*36);var end=winCells[winCells.length-1];ctx.lineTo(24+end[0]*36,24+end[1]*36);ctx.stroke();}
    if(document.activeElement===canvas){ctx.strokeStyle='#6f862d';ctx.lineWidth=2;ctx.strokeRect(24+focus[0]*36-18,24+focus[1]*36-18,36,36);}
  }
  function sourceLabel(){
    if(mode==='online')return '好友在线对弈 · 不发放账号盒币';
    if(mode==='local')return '双人同屏 · 服务器判定棋局';
    if(thinking)return '服务器电脑正在思考…';
    if(game&&game.ai.source==='model')return '电脑落子：deepseek-v4-pro 模型';
    if(game&&game.ai.source==='fallback')return '电脑落子：规则后备';
    return game?'棋局已同步服务器':'正在读取服务器棋局…';
  }
  function resultTitle(){if(!game)return '';if(game.status==='abandoned')return '本局已结束，未发放奖励';return game.winner===0?'棋逢对手，这局和棋':(game.winner===1?'黑棋':'白棋')+'获胜！';}
  function status(){
    if(mode==='online'){onlineStatus();return;}
    $('close').disabled=false;$('onlinePanel').hidden=true;$('side').classList.toggle('online',false);$('modeOnline').classList.toggle('chosen',false);$('modeOnline').disabled=disposed||!authorized||!owner||booting;
    $('restart').textContent='重新开局';
    thinking=!!game&&game.status==='playing'&&(game.thinking||busy==='think');
    var p=api&&api.getProfile&&api.getProfile(),username=String(p&&p.name||'你的小盒子'),playing=!!game&&!over&&!disposed&&authorized;
    $('blackName').textContent=mode==='local'?'黑棋小盒':human===1?username:'电脑小盒';$('whiteName').textContent=mode==='local'?'白棋小盒':human===2?username:'电脑小盒';
    $('blackCard').classList.toggle('active',playing&&turn===1);$('whiteCard').classList.toggle('active',playing&&turn===2);
    $('blackTurn').textContent=playing&&turn===1?(thinking?'思考中':'落子中'):'';$('whiteTurn').textContent=playing&&turn===2?(thinking?'思考中':'落子中'):'';
    $('status').textContent=disposed?'棋局窗口已关闭':!authorized?'请重新登录后打开游戏':busy==='start'?'正在创建服务器棋局…':!game?'正在恢复服务器棋局…':over?resultTitle():thinking?'电脑小盒正在等待服务器落子…':busy?'正在确认服务器棋局…':'轮到'+(turn===1?'黑棋':'白棋')+'，请落子';
    $('moveCount').textContent=history.length;
    var locked=disposed||!authorized||!owner||busy==='start'||!game;
    $('undo').disabled=locked||over||!history.length||(mode==='ai'&&human===2&&history.length===1&&!thinking)||!!busy&&busy!=='think'&&busy!=='load';$('giveup').disabled=locked||over||!history.length||!!busy&&busy!=='think'&&busy!=='load';
    ['restart','modeAi','modeLocal','chooseBlack','chooseWhite'].forEach(function(id){$(id).disabled=disposed||!authorized||!owner||busy==='start'||booting;});
    $('seat').style.display=mode==='ai'?'block':'none';$('modeAi').classList.toggle('chosen',mode==='ai');$('modeLocal').classList.toggle('chosen',mode==='local');$('chooseBlack').classList.toggle('on',human===1);$('chooseWhite').classList.toggle('on',human===2);
    $('modeNote').textContent=sourceLabel();$('connection').textContent=notice||'棋局由服务器保存，刷新后可继续';$('retry').hidden=!retryAllowed;$('retry').disabled=disposed||!authorized||!!busy;
    if(p&&Number.isFinite(p.coins))$('coin').textContent=p.coins;
    canvas.setAttribute('aria-busy',String(!!busy||thinking));elapsed();
  }
  function elapsed(){if(!disposed&&owner&&(!attached()||!same(owner,scope())||host.BoxAPI!==api)){dispose(false,false);return;}var started=mode==='online'?room&&room.startedAt:game&&game.startedAt;var seconds=started===null||!started?0:Math.max(0,Math.floor((Date.now()-started)/1000));$('elapsed').textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
  function modal(title,html,kind){modalKind=kind;$('modalTitle').textContent=title;$('modalBody').innerHTML=html;$('modalOk').textContent=kind==='over'?'再来一局':kind==='onlineOver'?'准备再来':kind==='leave'?'确认离开':'知道啦';$('modalClose').textContent=kind==='leave'?'继续留在房间':'看看棋盘';$('modalClose').hidden=!['over','onlineOver','leave'].includes(kind);$('modal').hidden=false;}
  function rewardText(){
    if(!game||game.status!=='over')return '';
    var r=game.reward;if(r.settled)return '服务器已保存 '+r.coins+' 盒币';
    if(r.pending){if(r.code==='daily_limit')return '今日奖励达到上限，可稍后重新读取';if(r.code==='balance_limit')return '余额达到上限，奖励尚未保存';return '正在等待服务器结算，可重新读取';}
    return '服务器未确认本局奖励';
  }
  function result(){
    if(!game||game.status!=='over')return;
    if(shownResult!==game.id){shownResult=game.id;modal(resultTitle(),'<p>本局结果由服务器确认。</p><p>这一局共落下 '+history.length+' 手棋</p><p class="reward" id="rewardStatus"></p>','over');}
    if($('rewardStatus'))$('rewardStatus').textContent=rewardText();
  }
  function integer(n){return Number.isSafeInteger(n)&&n>=0;}
  function coordinate(p){return Array.isArray(p)&&p.length===2&&p.every(function(n){return Number.isInteger(n)&&n>=0&&n<15;});}
  function validGame(g){
    if(!g||typeof g.id!=='string'||!g.id||!integer(g.revision)||!['ai','local'].includes(g.mode)||![1,2].includes(g.human)||![1,2].includes(g.turn)||!['playing','over','abandoned'].includes(g.status)||![null,0,1,2].includes(g.winner)||typeof g.thinking!=='boolean'||!integer(g.startedAt))return false;
    if(!Array.isArray(g.board)||g.board.length!==15||!g.board.every(function(row){return Array.isArray(row)&&row.length===15&&row.every(function(n){return n===0||n===1||n===2;});}))return false;
    if(!Array.isArray(g.history)||g.history.length>225)return false;
    var seen=new Set();if(!g.history.every(function(p){if(!p||!coordinate([p.x,p.y])||![1,2].includes(p.color)||g.board[p.y][p.x]!==p.color)return false;var key=p.x+','+p.y;if(seen.has(key))return false;seen.add(key);return true;}))return false;
    if(g.board.reduce(function(n,row){return n+row.filter(Boolean).length;},0)!==g.history.length)return false;
    return (g.winCells===null||Array.isArray(g.winCells)&&g.winCells.length>0&&g.winCells.every(coordinate))&&g.ai&&['none','model','fallback'].includes(g.ai.source)&&g.reward&&Number.isFinite(g.reward.coins)&&g.reward.coins>=0&&typeof g.reward.settled==='boolean'&&typeof g.reward.pending==='boolean'&&(g.reward.eligibleAt===undefined||integer(g.reward.eligibleAt));
  }
  function invalidResponse(){return Object.assign(new Error('invalid response'),{code:'INVALID_RESPONSE'});}
  async function request(path,body,slot){
    requestTimer=setTimeout(function(){slot.controller.abort();},30000);
    var response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:slot.controller.signal,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
    var data=await response.json();
    if(slot.controller.signal.aborted)throw Object.assign(new Error('request cancelled'),{code:'REQUEST_ABORTED'});
    if(!response.ok)throw Object.assign(new Error('server rejected request'),{status:response.status,code:String(data&&data.code||data&&data.error&&data.error.code||'REQUEST_FAILED')});
    if(!data||typeof data!=='object')throw invalidResponse();return data;
  }
  function adopt(data,slot,body){
    if(!acceptCurrent(slot))return false;
    var g=data.gomoku;if(!Object.prototype.hasOwnProperty.call(data,'gomoku')||g!==null&&!validGame(g)||body&&g===null)throw invalidResponse();
    if(g&&body&&body.action!=='start'&&g.id!==body.gameId||g&&game&&g.id===game.id&&g.revision<game.revision)throw invalidResponse();
    var p=data.profile;if(p&&(String(p.account)!==owner.account||String(p.server===undefined?'':p.server)!==owner.server||!Number.isFinite(p.coins)))throw invalidResponse();
    if(p&&api.adopt)api.adopt(p);if(!current(slot))return false;
    var oldCount=history.length;game=g;
    if(g){board=g.board;history=g.history;turn=g.turn;mode=g.mode;human=g.human;over=g.status!=='playing';winCells=g.winCells;if(history.length>oldCount)sound();}
    else{board=Array.from({length:15},function(){return Array(15).fill(0);});history=[];over=false;winCells=null;}
    hover=null;result();return true;
  }
  function error(error,slot){
    if(!current(slot))return;
    if(error.status===401){authorized=false;generation++;stopRequests();clearInterval(tickTimer);tickTimer=null;busy='';notice='登录已失效，请重新打开游戏';retryAllowed=false;$('modal').hidden=true;status();render();return;}
    notice=error.code==='INVALID_RESPONSE'?'服务器棋局暂未确认，请重新读取':error.status===409?'棋局已更新，请重新读取':'连接服务器未完成，请重新读取棋局';retryAllowed=true;
  }
  function scheduleRead(ms,slot){followTimer=setTimeout(function(){followTimer=null;if(acceptCurrent(slot))readState({poll:true});},ms);}
  function follow(slot,kind,autoThink){
    if(!current(slot)||!game)return;
    if(game.status==='playing'&&game.thinking){reservationObserved=true;scheduleRead(1000,slot);return;}
    if(game.status==='playing'&&mode==='ai'&&turn!==human){
      if(autoThink&&kind!=='think'){Promise.resolve().then(function(){if(current(slot)&&!busy)action('think');});}
      else{notice='电脑落子尚未完成，可重新读取并重试';retryAllowed=true;status();}return;
    }
    if(game.status==='over'&&game.reward.pending){retryAllowed=true;var when=game.reward.eligibleAt;if(!game.reward.code&&Number.isSafeInteger(when)&&when>Date.now())scheduleRead(Math.min(30000,Math.max(100,when-Date.now())),slot);status();}
  }
  async function readState(options){
    if(mode==='online'||booting)return;
    options=options||{};if(disposed||!authorized||!owner||!same(owner,scope())||!attached())return;
    var waiting=reservationObserved;if(options.explicit)waiting=reservationObserved=false;
    var slot=begin('load'),ok=false;
    try{var data=await request('/api/gomoku',null,slot);if(!acceptCurrent(slot))return;ok=adopt(data,slot,null);}
    catch(e){error(e,slot);}finally{if(current(slot)){clearTimeout(requestTimer);requestTimer=null;controller=null;busy='';status();render();}}
    if(!ok||!current(slot))return;
    if(!game){if(options.initial)start(mode,human);else{notice='当前没有可继续的棋局，请重新开局';retryAllowed=false;status();}return;}
    follow(slot,'get',!waiting||!!options.explicit);
  }
  async function action(name,extra){
    if(mode==='online'||booting)return;
    if(disposed||!authorized||!owner||!same(owner,scope())||!attached())return;
    if(name==='start'&&busy==='start'||name!=='start'&&!game)return;
    var body=name==='start'?{action:name,mode:extra.mode,human:extra.human}:Object.assign({action:name,gameId:game.id,revision:game.revision},extra||{});
    var slot=begin(name),ok=false;
    try{var data=await request('/api/gomoku/action',body,slot);if(!acceptCurrent(slot))return;ok=adopt(data,slot,body);}
    catch(e){error(e,slot);}finally{if(current(slot)){clearTimeout(requestTimer);requestTimer=null;controller=null;busy='';status();render();}}
    if(ok&&current(slot))follow(slot,name,true);
  }
  function start(nextMode,nextHuman){if(disposed||!authorized||busy==='start'||booting)return;if(mode==='online')return exitOnline({mode:nextMode,human:nextHuman});reservationObserved=false;shownResult=null;$('modal').hidden=true;return action('start',{mode:nextMode,human:nextHuman});}
  function clearBoard(){board=Array.from({length:15},function(){return Array(15).fill(0);});history=[];turn=1;over=false;thinking=false;winCells=null;hover=null;}
  function uuid(id){return typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);}
  function account(value){return typeof value==='string'&&value.length>0&&value.length<=128;}
  function roomSummary(r){return !!r&&uuid(r.id)&&typeof r.code==='string'&&/^\d{6}$/.test(r.code)&&typeof r.ownerName==='string'&&r.ownerName.length<=128&&[1,2].includes(r.players)&&r.status==='waiting';}
  function validRoom(r,leaving){
    if(!r||!uuid(r.id)||typeof r.code!=='string'||!/^\d{6}$/.test(r.code)||!integer(r.revision)||!integer(r.round)||r.round<1||!['waiting','playing','over','closed'].includes(r.status)||!account(r.owner)||![1,2].includes(r.you)||![1,2].includes(r.turn)||![null,0,1,2].includes(r.winner)||![null,'five','draw','resign','left','disconnect','scope_changed','closed'].includes(r.reason)||!(r.startedAt===null||integer(r.startedAt))||!(r.endedAt===null||integer(r.endedAt)))return false;
    if(!Array.isArray(r.seats)||r.seats.length!==2||!r.seats.every(function(s,i){return s===null||s&&account(s.account)&&typeof s.name==='string'&&s.name.length<=128&&s.color===i+1&&typeof s.ready==='boolean'&&typeof s.connected==='boolean';}))return false;
    if((!r.seats[r.you-1]&&!leaving)||r.seats[r.you-1]&&r.seats[r.you-1].account!==owner.account||r.seats[0]&&r.seats[0].account!==r.owner||r.seats[0]&&r.seats[1]&&r.seats[0].account===r.seats[1].account)return false;
    if((r.status==='waiting'||r.status==='playing')&&!r.seats[0]||r.status==='playing'&&(!r.seats[1]||r.startedAt===null||r.endedAt!==null||r.winner!==null||r.reason!==null))return false;
    if(r.status==='waiting'&&(r.winner!==null||r.reason!==null||r.endedAt!==null))return false;
    if(r.status==='over'&&(r.endedAt===null||r.winner===null||r.reason===null))return false;
    if(!Array.isArray(r.board)||r.board.length!==15||!r.board.every(function(row){return Array.isArray(row)&&row.length===15&&row.every(function(n){return n===0||n===1||n===2;});})||!Array.isArray(r.history)||r.history.length>225)return false;
    var seen=new Set();if(!r.history.every(function(p,i){if(!p||!coordinate([p.x,p.y])||p.color!==(i%2)+1||r.board[p.y][p.x]!==p.color)return false;var key=p.x+','+p.y;if(seen.has(key))return false;seen.add(key);return true;}))return false;
    if(r.board.reduce(function(n,row){return n+row.filter(Boolean).length;},0)!==r.history.length)return false;
    if(r.status==='waiting'&&r.history.length||r.status==='playing'&&r.turn!==(r.history.length%2)+1)return false;
    if(r.winCells!==null){
      if(!Array.isArray(r.winCells)||r.winCells.length<5||r.winCells.length>15||!r.winCells.every(function(p){return coordinate(p)&&r.board[p[1]][p[0]]===r.winner;}))return false;
      var dx=r.winCells[1][0]-r.winCells[0][0],dy=r.winCells[1][1]-r.winCells[0][1];
      if(Math.abs(dx)>1||Math.abs(dy)>1||dx===0&&dy===0||!r.winCells.every(function(p,i){return !i||p[0]-r.winCells[i-1][0]===dx&&p[1]-r.winCells[i-1][1]===dy;}))return false;
    }
    if(r.reason==='five')return [1,2].includes(r.winner)&&r.winCells!==null;
    return r.winCells===null&&(r.reason!=='draw'||r.winner===0&&r.history.length===225);
  }
  function validateRooms(data,body){
    if(!data||!Object.prototype.hasOwnProperty.call(data,'room')||data.room!==null&&!validRoom(data.room,!!body&&body.action==='leave')||!Array.isArray(data.rooms)||data.rooms.length>20||!data.rooms.every(roomSummary)||!integer(data.serverTime)||data.disconnectGraceMs!==90000)throw invalidResponse();
    var ids=new Set(),codes=new Set();data.rooms.forEach(function(r){if(ids.has(r.id)||codes.has(r.code))throw invalidResponse();ids.add(r.id);codes.add(r.code);});
    var r=data.room;if(body&&body.roomId&&r&&r.id!==body.roomId){if(body.action==='leave')throw Object.assign(new Error('room changed'),{code:'ROOM_CHANGED',status:409});throw invalidResponse();}if(body&&body.action!=='leave'&&r===null)throw invalidResponse();
    if(r&&room&&r.id===room.id&&(r.revision<room.revision||r.round<room.round||r.revision===room.revision&&r.round!==room.round))throw invalidResponse();
    if(r&&room&&r.id===room.id&&r.revision===room.revision&&roomState(r)!==roomState(room))throw invalidResponse();
    return r;
  }
  function roomState(r){return JSON.stringify([r.round,r.status,r.owner,r.you,r.board,r.history,r.turn,r.winner,r.winCells,r.reason,r.startedAt,r.endedAt,r.seats.map(function(s){return s&&[s.account,s.color,s.ready];})]);}
  function roomView(r,list){return JSON.stringify([r&&[r.id,r.code,roomState(r),r.seats.map(function(s){return s&&[s.name,s.connected];})],list.map(function(s){return [s.id,s.code,s.ownerName,s.players,s.status];})]);}
  function roomBoard(r){return r&&JSON.stringify([r.id,r.round,r.status,r.board,r.turn,r.winCells]);}
  function roomTitle(){return !room?'':room.status==='closed'?'房间已关闭':room.winner===0?'棋逢对手，这局和棋':(room.winner===1?'黑棋':'白棋')+'获胜！';}
  function adoptRoom(data,slot,body){
    if(!acceptCurrent(slot))return false;var r=validateRooms(data,body);if(!current(slot))return false;
    roomMembershipPending=false;
    // A leave acknowledgement may describe the seat just removed. Never render it as a current membership.
    if(body&&body.action==='leave')return true;
    var oldCount=mode==='online'?history.length:0,boardChanged=roomBoard(room)!==roomBoard(r);
    slot.roomViewChanged=!roomLoaded||roomView(room,rooms)!==roomView(r,data.rooms);room=r;rooms=data.rooms;roomLoaded=true;
    if(r){mode='online';board=r.board;history=r.history;turn=r.turn;over=r.status!=='playing';thinking=false;winCells=r.winCells;if(boardChanged)hover=null;if(history.length>oldCount)sound();}
    else if(mode==='online'&&(boardChanged||history.length))clearBoard();
    if(mode==='online'){if(!slot.passive||slot.roomViewChanged)renderLobby();if(r&&r.status==='over'&&roomResult!==r.id+':'+r.round){roomResult=r.id+':'+r.round;if(modalKind!=='leave'||$('modal').hidden)modal(roomTitle(),'<p>本局结果由服务器确认。</p><p>好友房间不发放账号盒币，双方准备后可再来一局。</p>','onlineOver');}if(!r&&modalKind==='onlineOver')$('modal').hidden=true;}
    return true;
  }
  function renderLobby(){
    var list=$('roomList'),view=roomView(null,rooms);if(lobbyView!==view){lobbyView=view;list.replaceChildren();rooms.forEach(function(summary){var button=document.createElement('button');button.type='button';button.textContent=summary.code+' · '+summary.ownerName+' · '+summary.players+'/2';button.disabled=foregroundBusy()||!!room;button.onclick=function(){if(!room&&!foregroundBusy())onlineAction('join',{code:summary.code});};list.appendChild(button);});}
    $('lobbyStatus').textContent=roomLoaded?(rooms.length?'同服等候房间 · '+rooms.length+' 间':'同服暂无等候房间，创建一间邀请朋友吧'):'正在读取等候房间…';
  }
  function onlineStatus(){
    thinking=false;var p=api&&api.getProfile&&api.getProfile(),foreground=foregroundBusy(),locked=disposed||!authorized||!owner||foreground,playing=!!room&&room.status==='playing'&&!disposed&&authorized;
    $('onlinePanel').hidden=false;$('side').classList.toggle('online',true);$('side').classList.toggle('inRoom',!!room);$('roomInfo').hidden=!room;$('roomLobby').hidden=!!room;$('roomCode').textContent=room?'房间 '+room.code:'';$('roomRound').textContent=room?'第 '+room.round+' 局':'';
    $('blackName').textContent=room&&room.seats[0]?room.seats[0].name:'等候黑棋';$('whiteName').textContent=room&&room.seats[1]?room.seats[1].name:'等候朋友加入';
    ['black','white'].forEach(function(color,i){var seat=room&&room.seats[i];$(color+'Card').classList.toggle('active',playing&&turn===i+1);$(color+'Turn').textContent=!seat?'':!seat.connected?'暂离':playing?(turn===i+1?'落子中':''):seat.ready?'已准备':'未准备';});
    $('status').textContent=disposed?'棋局窗口已关闭':!authorized?'请重新登录后打开游戏':foreground?(busy==='roomLoad'?'正在同步房间…':'正在确认房间操作…'):!room?'创建或加入好友房间':room.status==='closed'?roomTitle():room.status==='over'?roomTitle():room.status==='waiting'?'等待双方准备 · 黑棋先行':'轮到'+(turn===1?'黑棋':'白棋')+(turn===room.you?'，请落子':'，请稍候');
    $('moveCount').textContent=history.length;$('undo').disabled=true;$('giveup').disabled=locked||!playing;$('restart').disabled=locked||!room||!['waiting','over'].includes(room.status);$('restart').textContent=room&&room.seats[room.you-1].ready?'取消准备':room&&room.status==='over'?'准备再来':'准备开局';
    ['modeAi','modeLocal','modeOnline'].forEach(function(id){$(id).disabled=disposed||!authorized||!owner||roomExitLocked();});$('close').disabled=roomExitLocked();$('modeAi').classList.toggle('chosen',false);$('modeLocal').classList.toggle('chosen',false);$('modeOnline').classList.toggle('chosen',true);$('seat').style.display='none';
    ['createRoom','joinRoom','joinCode','leaveRoom'].forEach(function(id){$(id).disabled=locked||roomMembershipPending;});$('modeNote').textContent=sourceLabel();$('connection').textContent=notice||'服务器同步房间 · 好友对弈不发账号盒币';$('retry').hidden=!retryAllowed;$('retry').disabled=locked;if(p&&Number.isFinite(p.coins))$('coin').textContent=p.coins;canvas.setAttribute('aria-busy',String(foreground));elapsed();
    Array.from($('roomList').children).forEach(function(button){button.disabled=locked||roomMembershipPending||!!room;});
  }
  function roomError(e,slot){
    if(!current(slot))return;error(e,slot);if(!authorized)return;roomFailures++;
    var messages={ROOM_CHANGED:'当前房间已变化，正在重新读取；离开新房间需要再次确认',GOMOKU_ROOM_NOT_FOUND:'同服未找到这个房间，请核对房间号',GOMOKU_ROOM_FULL:'房间已有两位玩家或已经开局',GOMOKU_ROOM_MEMBERSHIP:'房间成员已变化，请重新读取；对方离开后可离房重建',GOMOKU_ROOM_OFFLINE:'请等待两位玩家都回到房间',GOMOKU_ROOM_DRAINING:'服务器正在维护，请稍后重新读取'};
    notice=messages[e.code]||(e.status===409?'棋局已更新，正在重新读取':e.code==='INVALID_RESPONSE'?'服务器房间暂未确认，请重新读取':'连接房间未完成，正在重试，可重新读取');retryAllowed=true;
  }
  function scheduleRoom(ms){
    clearTimeout(followTimer);followTimer=null;if(disposed||!authorized||mode!=='online'&& !booting||modalKind==='leave'&&!$('modal').hidden)return;
    var slot={generation:generation,owner:owner};followTimer=setTimeout(function(){followTimer=null;if(acceptCurrent(slot)){if(booting)discoverRoom();else readRoom({poll:true});}},ms);
  }
  function nextRoomRead(e){return e&&e.status===409?100:roomFailures?Math.min(15000,1000*Math.pow(2,Math.min(roomFailures,4))):room?1000:3000;}
  async function discoverRoom(){
    if(disposed||!authorized||!owner||!same(owner,scope())||!attached()||busy)return;
    booting=true;var slot=begin('roomLoad'),ok=false,failure;
    try{var data=await request('/api/gomoku/rooms',null,slot);if(!acceptCurrent(slot))return;ok=adoptRoom(data,slot,null);if(ok){roomFailures=0;booting=false;}}
    catch(e){failure=e;roomError(e,slot);}finally{if(current(slot)){clearTimeout(requestTimer);requestTimer=null;controller=null;busy='';status();render();}}
    if(!current(slot))return;if(ok&&!room){mode='ai';readState({initial:true});}else scheduleRoom(nextRoomRead(failure));
  }
  function enterOnline(){
    generation++;stopRequests();busy='';reservationObserved=false;pendingExit=null;$('modal').hidden=true;room=null;rooms=[];roomLoaded=false;roomMembershipPending=false;roomFailures=0;mode='online';clearBoard();status();render();return readRoom();
  }
  async function readRoom(options){
    options=options||{};if(disposed||!authorized||mode!=='online'||busy&&!(options.explicit&&busy==='roomPoll')||!owner||!same(owner,scope())||!attached())return;
    var slot=begin(options.poll&&roomLoaded&&!roomMembershipPending?'roomPoll':'roomLoad'),failure;
    try{var data=await request('/api/gomoku/rooms',null,slot);if(!acceptCurrent(slot))return;if(adoptRoom(data,slot,null)){slot.recovered=roomFailures>0;roomFailures=0;if(slot.recovered){notice='';retryAllowed=false;}}}
    catch(e){failure=e;roomError(e,slot);}finally{if(current(slot)){clearTimeout(requestTimer);requestTimer=null;controller=null;busy='';if(!slot.passive||slot.roomViewChanged||slot.recovered||failure){status();render();}}}
    if(current(slot))scheduleRoom(nextRoomRead(failure));
  }
  async function onlineAction(name,extra,exit){
    if(disposed||!authorized||mode!=='online'||foregroundBusy()||!owner||!same(owner,scope())||!attached()||!['create','join','ready','move','resign','leave'].includes(name))return;
    if(roomMembershipPending&&['create','join'].includes(name))return;
    if(!['create','join'].includes(name)&&!room)return;
    var body=['create','join'].includes(name)?Object.assign({action:name},extra||{}):Object.assign({action:name,roomId:exit?exit.roomId:room.id,revision:exit?exit.revision:room.revision},extra||{});
    if(['create','join'].includes(name))roomMembershipPending=true;
    var slot=begin('roomAction'),ok=false,failure;
    try{var data=await request('/api/gomoku/rooms/action',body,slot);if(!acceptCurrent(slot))return;ok=adoptRoom(data,slot,body);if(ok)roomFailures=0;}
    catch(e){failure=e;roomError(e,slot);}finally{if(current(slot)){clearTimeout(requestTimer);requestTimer=null;controller=null;busy='';status();render();}}
    if(!current(slot))return;if(ok&&exit){finishExit(exit);return;}scheduleRoom(nextRoomRead(failure));
  }
  function finishExit(target){
    generation++;stopRequests();room=null;rooms=[];roomMembershipPending=false;pendingExit=null;mode=target.mode||'online';clearBoard();$('modal').hidden=true;modalKind='';if(target.mode){game=null;busy='';start(target.mode,target.human);}else{status();render();readRoom();}
  }
  // Aborting a response cannot undo a committed create/join. Reconcile membership before any exit.
  function roomExitLocked(){return busy==='roomAction'||roomMembershipPending||!roomLoaded;}
  function exitOnline(target){
    if(disposed||!authorized)return;if(roomExitLocked()){notice='正在确认房间成员，请等待同步后再离开';status();return;}if(!room){if(target.close){dispose(false,!!target.notify);return;}finishExit(target);return;}
    generation++;stopRequests();busy='';pendingExit=Object.assign({roomId:room.id,revision:room.revision,round:room.round},target);modal('离开在线房间？',room.status==='playing'?'<p>对局正在进行，离开将由服务器按退出判负。</p><p>确认离开这个房间吗？</p>':'<p>离开后可创建或加入其他房间。</p>','leave');status();render();
  }
  $('createRoom').onclick=function(){if(!$('createRoom').disabled&&!room)onlineAction('create');};
  $('joinRoom').onclick=function(){var code=$('joinCode').value.trim();if(!/^\d{6}$/.test(code)){notice='请输入六位数字房间号';status();return;}if(!$('joinRoom').disabled&&!room)onlineAction('join',{code:code});};
  $('joinCode').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();$('joinRoom').click();}});
  $('leaveRoom').onclick=function(){if(!$('leaveRoom').disabled)exitOnline({});};
  function cell(e){var r=canvas.getBoundingClientRect(),x=Math.round(((e.clientX-r.left)*552/r.width-24)/36),y=Math.round(((e.clientY-r.top)*552/r.height-24)/36);return coordinate([x,y])?[x,y]:null;}
  function move(x,y){if(canPlay()&&coordinate([x,y])&&!board[y][x]){focus=[x,y];if(mode==='online')onlineAction('move',{x:x,y:y});else action('move',{x:x,y:y});}}
  canvas.addEventListener('pointermove',function(e){hover=cell(e);render();});canvas.addEventListener('pointerleave',function(){hover=null;render();});canvas.addEventListener('pointerdown',function(e){e.preventDefault();var p=cell(e);if(p)move(p[0],p[1]);});
  canvas.addEventListener('focus',render);canvas.addEventListener('blur',render);canvas.addEventListener('keydown',function(e){if(!$('modal').hidden||disposed)return;var dx=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0,dy=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;if(dx||dy){e.preventDefault();focus=[Math.max(0,Math.min(14,focus[0]+dx)),Math.max(0,Math.min(14,focus[1]+dy))];hover=focus;render();}if(e.key==='Enter'||e.key===' '){e.preventDefault();move(focus[0],focus[1]);}});
  $('undo').onclick=function(){if(mode!=='online'&&!$('undo').disabled){reservationObserved=false;action('undo');}};$('giveup').onclick=function(){if(!$('giveup').disabled){if(mode==='online')onlineAction('resign');else action('resign');}};
  $('restart').onclick=function(){if(mode==='online'){if(room&&!$('restart').disabled)onlineAction('ready',{ready:!room.seats[room.you-1].ready});}else start(mode,human);};$('modeAi').onclick=function(){if(mode!=='ai')start('ai',human);};$('modeLocal').onclick=function(){if(mode!=='local')start('local',human);};$('modeOnline').onclick=function(){if(mode!=='online'&&!booting)enterOnline();};$('chooseBlack').onclick=function(){start('ai',1);};$('chooseWhite').onclick=function(){start('ai',2);};
  $('retry').onclick=function(){if(!$('retry').disabled){if(!owner)init();else if(booting)discoverRoom();else if(mode==='online')readRoom({explicit:true});else readState({explicit:true});}};
  $('rulesBtn').onclick=function(){modal('五子棋怎么玩','<p>黑棋先行，双方轮流把棋子放在交叉点。横、竖或斜线先连成五子的一方获胜，连成六子以上也算胜利，不设禁手。</p><p>电脑对战可选择黑白棋；双人同屏轮流操作。在线房间限同服两位玩家，每局双方准备后开始，创建者执黑；落子、胜负均由服务器确认。</p><p class="small">在线房间不发账号盒币，不支持悔棋；离开进行中的对局可能判负。刷新可恢复房间。</p>','rules');};
  $('modalOk').onclick=function(){if(modalKind==='leave'){var target=pendingExit;pendingExit=null;$('modal').hidden=true;if(target){if(target.close)dispose(true,!!target.notify,target);else onlineAction('leave',null,target);}}else if(modalKind==='onlineOver'){$('modal').hidden=true;if(room&&room.status==='over')onlineAction('ready',{ready:true});}else if(modalKind==='over')start(mode,human);else $('modal').hidden=true;};$('modalClose').onclick=function(){var leaving=modalKind==='leave';pendingExit=null;$('modal').hidden=true;if(leaving&&mode==='online')scheduleRoom(1000);};
  function dispose(abandon,notify,exactRoom){
    if(disposed)return;var leave=abandon&&mode!=='online'&&game&&game.status==='playing'&&authorized&&same(owner,scope())&&attached();
    var onlineLeave=abandon&&mode==='online'&&room&&authorized&&same(owner,scope())&&attached()&&exactRoom&&exactRoom.roomId===room.id;
    disposed=true;generation++;stopRequests();clearInterval(tickTimer);busy='';$('modal').hidden=true;
    if(leave)fetch('/api/gomoku/action',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'abandon',gameId:game.id,revision:game.revision})}).catch(function(){});
    if(onlineLeave)fetch('/api/gomoku/rooms/action',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'leave',roomId:exactRoom.roomId,revision:exactRoom.revision})}).catch(function(){});
    if(sound.ac&&sound.ac.state!=='closed')sound.ac.close().catch(function(){});
    ['box:profile','box:logout','box:scenechanged','pagehide'].forEach(function(n){host.removeEventListener&&host.removeEventListener(n,contextChanged);});
    status();render();if(notify&&!closeNotified){closeNotified=true;if(window.parent!==window)window.parent.postMessage({type:'box-world-close-game'},location.origin);else location.href='/legacy/game.html';}
  }
  function contextChanged(e){if(e.type==='box:logout'||e.type==='pagehide'||owner&&!same(owner,scope()))dispose(false,false);else status();}
  $('close').onclick=function(){if(mode==='online')exitOnline({close:true,notify:true});else dispose(true,true);};addEventListener('pagehide',function(){dispose(false,false);});
  ['box:profile','box:logout','box:scenechanged','pagehide'].forEach(function(n){host.addEventListener&&host.addEventListener(n,contextChanged);});
  window.BoxGomoku={close:function(){if(mode==='online')exitOnline({close:true,notify:false});else dispose(true,false);},refresh:function(){return owner?(booting?discoverRoom():mode==='online'?readRoom():readState({explicit:true})):init();}};
  async function init(){
    if(disposed||!authorized||!attached())return;
    $('modal').hidden=true;status();render();if(!api||!api.getProfile){authorized=false;notice='登录服务未就绪，请重新打开游戏';status();return;}
    owner=scope();if(owner){discoverRoom();return;}
    var slot=begin('load');
    try{var data=await request('/api/session',null,slot);if(!current(slot))return;var p=data.profile;if(!p||!p.account||!Number.isFinite(p.coins)||!api.adopt)throw invalidResponse();api.adopt(p);owner=scope();if(!owner)throw invalidResponse();clearTimeout(requestTimer);requestTimer=null;controller=null;busy='';discoverRoom();}
    catch(e){error(e,slot);if(current(slot)){clearTimeout(requestTimer);controller=null;busy='';status();}}
  }
  tickTimer=setInterval(elapsed,1000);init();
})();
