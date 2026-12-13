/* Local counterpart of the original dg:* room protocol. No online rooms.
 * Original layout and drawing client are retained in drawguess.js.
 * Server-only topic, timing and reward rules use the documented local rules below.
 */
(function () {
  'use strict';
  var ROUND_SECONDS = 90, REVEAL_SECONDS = 5, RESTART_SECONDS = 12;
  var BLACK = '#33291A', RED = '#C0331F', GREEN = '#5A8F1E', PURPLE = '#4A3A9B';
  function line(points, color, size) { return { pts: points, color: color || BLACK, size: size || 7, erase: false }; }
  function oval(x, y, rx, ry, color, start, end) {
    var pts = [], a = start === undefined ? 0 : start, b = end === undefined ? Math.PI * 2 : end;
    for (var i = 0; i <= 36; i++) { var t = a + (b - a) * i / 36; pts.push([Math.round(x + Math.cos(t) * rx), Math.round(y + Math.sin(t) * ry)]); }
    return line(pts, color);
  }
  function rect(x, y, w, h, color) { return line([[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]], color); }
  function ray(x, y, a, r1, r2, color) { return line([[x+Math.cos(a)*r1,y+Math.sin(a)*r1],[x+Math.cos(a)*r2,y+Math.sin(a)*r2]], color); }
  var topics = [
    { word:'太阳', cat:'自然', aliases:['日头'], draw:function(){ var s=[oval(235,177,67,67,RED)]; for(var i=0;i<12;i++)s.push(ray(235,177,i*Math.PI/6,86,111,RED));return s; } },
    { word:'房子', cat:'建筑', aliases:['房屋','小屋','小房子'], draw:function(){return [line([[104,153],[238,53],[370,153],[104,153]],RED),rect(127,153,220,153),rect(217,219,49,87),rect(155,186,39,42,PURPLE),line([[174,186],[174,228]],PURPLE),line([[155,207],[194,207]],PURPLE),rect(285,185,35,42,PURPLE),line([[302,185],[302,227]],PURPLE)];} },
    { word:'雨伞', cat:'生活用品', aliases:['伞'], draw:function(){return [oval(237,181,134,108,PURPLE,Math.PI,Math.PI*2),line([[103,181],[148,165],[192,181],[237,165],[282,181],[325,165],[371,181]],PURPLE),line([[237,165],[237,270],[246,287],[261,289],[274,281],[276,266]]),line([[237,72],[237,52]]),line([[192,82],[177,119],[173,166]],PURPLE),line([[280,82],[298,117],[301,167]],PURPLE)];} },
    { word:'苹果', cat:'水果', aliases:['红苹果'], draw:function(){return [line([[236,115],[204,95],[172,100],[146,125],[132,167],[137,220],[157,260],[193,276],[232,267],[270,278],[310,255],[330,213],[334,171],[320,130],[296,104],[266,99],[236,115]],RED),line([[238,114],[241,84],[255,63]]),line([[244,94],[275,62],[307,60],[282,83],[244,94]],GREEN),line([[171,147],[159,173],[160,198]],RED)];} },
    { word:'鱼', cat:'动物', aliases:['小鱼','金鱼'], draw:function(){return [oval(215,183,111,69,PURPLE),line([[318,182],[382,119],[374,244],[318,182]],PURPLE),oval(147,169,8,8),line([[199,116],[237,79],[267,122]],PURPLE),line([[194,248],[233,282],[261,246]],PURPLE),line([[160,131],[177,151],[181,179],[175,209],[157,231]],PURPLE),oval(91,109,11,11),oval( 70,75,7,7)];} },
    { word:'小猫', cat:'动物', aliases:['猫','猫咪'], draw:function(){return [line([[135,130],[135,65],[187,108],[257,108],[310,62],[320,133]]),oval(226,184,101, 80),oval(190,173,8,11),oval(259,173,8,11),line([[216,197],[237,197],[227,209],[216,197]],RED),line([[227,209],[227,225],[212,234],[198,226]]),line([[227,225],[242,233],[255,226]]),line([[159,203],[93,189]]),line([[159,216],[94,226]]),line([[291,200],[360,183]]),line([[291,216],[360,230]])];} },
    { word:'自行车', cat:'交通工具', aliases:['单车','脚踏车'], draw:function(){return [oval(126,235,61,61),oval(352,235,61,61),line([[126,235],[189,143],[240,235],[126,235],[285,147],[352,235]],PURPLE),line([[285,147],[302,109],[330,109]],PURPLE),line([[180,126],[212,126]]),line([[197,126],[190,149]]),oval(240,235,13,13),line([[240,235],[256,253],[274,253]])];} },
    { word:'花朵', cat:'植物', aliases:['花','小花','鲜花'], draw:function(){var s=[];for(var i=0;i<6;i++)s.push(oval(237+Math.cos(i*Math.PI/3)*47,131+Math.sin(i*Math.PI/3)*47,30,30,RED));s.push(oval(237,131,25,25),line([[237,209],[237,313]],GREEN),line([[237,275],[193,231],[167,230],[174,253],[237,287]],GREEN),line([[238,265],[273,221],[299,218],[290,246],[238,278]],GREEN));return s;} },
    { word:'雪人', cat:'冬天', aliases:[], draw:function(){return [oval(238,240,84,70,PURPLE),oval(238,133,53,51,PURPLE),rect(205,55,66,40),line([[187,96],[289,96]]),oval(220,124,4,5),oval(253,124,4,5),line([[234,137],[275,148],[235,151]],RED),line([[224,161],[238,169],[252,161]]),line([[154,227],[100,189],[88,162]]),line([[102,189],[80,189]]),line([[320,226],[370,179],[379,153]]),line([[370,180],[393,177]]),oval(238,220,5,5),oval(238,250,5,5),line([[184,184],[286,184],[281,201],[192,200],[184,184]],RED)];} },
    { word:'蘑菇', cat:'植物', aliases:['香菇','蘑菇伞'], draw:function(){return [line([[214,172],[204,290],[262,290],[251,172]]),oval(233,180,133,115,RED,Math.PI,Math.PI*2),line([[100,180],[366,180]],RED),oval(174,133,16,16,RED),oval(244,102,17,17,RED),oval(294,143,19,19,RED)];} },
    { word:'西瓜', cat:'水果', aliases:[], draw:function(){var s=[oval(236,151,134,125,GREEN,0,Math.PI),line([[102,151],[370,151]],GREEN),oval(236,154,114,100,RED,0,Math.PI)];[[157,180],[195,210],[240,194],[282,216],[315,177],[242,236]].forEach(function(p){s.push(line([[p[0],p[1]],[p[0]-3,p[1]+8]]));});return s;} },
    { word:'蛋糕', cat:'食物', aliases:['生日蛋糕'], draw:function(){return [rect(119,169,238,125,RED),oval(238,169,119,25,RED),line([[120,210],[143,224],[167,210],[191,224],[215,210],[239,224],[263,210],[287,224],[311,210],[335,224],[356,210]],PURPLE),line([[166,163],[166,111]],PURPLE),line([[238,157],[238,101]],PURPLE),line([[309,163],[309,111]],PURPLE),oval(166,98,6,11,RED),oval(238,88,6,11,RED),oval(309,98,6,11,RED)];} },
    { word:'眼镜', cat:'生活用品', aliases:['眼睛镜'], draw:function(){return [oval(153,194,66,60),oval(326,194,66,60),line([[219,191],[237,181],[260,191]]),line([[88,181],[ 70,113],[48,107]]),line([[391,181],[411,113],[433,107]])];} },
    { word:'杯子', cat:'生活用品', aliases:['水杯','茶杯','杯'], draw:function(){return [line([[135,107],[146,278],[282,278],[296,107]],PURPLE),oval(215,107,80, 20,PURPLE),line([[295,137],[335,137],[354,153],[354,206],[337,224],[288,224]],PURPLE),line([[183, 70],[173,54],[185,36]]),line([[230, 70],[220,52],[231,32]])];} },
    { word:'汽车', cat:'交通工具', aliases:['小汽车','轿车'], draw:function(){return [line([[ 60,232],[ 60,181],[119,166],[171,107],[278,107],[326,167],[407,181],[418,232],[ 60,232]],PURPLE),line([[132,166],[183,121],[221,121],[221,166],[132,166]],PURPLE),line([[238,121],[268,121],[307,166],[238,166],[238,121]],PURPLE),oval(137,237, 30,30),oval(344,237, 30,30),line([[ 70,193],[97,193]]),line([[389,193],[410,193]],RED)];} },
    { word:'树', cat:'植物', aliases:['大树','树木'], draw:function(){return [line([[210,204],[204,313],[264,313],[255,204]]),line([[228,254],[185,210]]),line([[244,247],[284,207]]),line([[177,221],[137,208],[124,179],[136,150],[160,136],[154,101],[171,72],[201,68],[223,48],[255,49],[279,71],[312, 80],[325,110],[316,135],[344,153],[350,181],[333,210],[301,222],[269,214],[242,226],[215,214],[177,221]],GREEN)];} },
    { word:'飞机', cat:'交通工具', aliases:['小飞机'], draw:function(){return [line([[224,52],[239,45],[254,53],[260,143],[387,221],[387,242],[259,211],[257,274],[299,303],[296,320],[239,300],[182,320],[179,303],[221,274],[219,211],[91,242],[91,221],[218,143],[224,52]],PURPLE),line([[232, 80],[246, 80],[246,113],[232,113],[232,80]])];} },
    { word:'蝴蝶', cat:'昆虫', aliases:[], draw:function(){return [oval(237,184,12,72),line([[228,122],[211, 90],[198,87]]),line([[245,122],[264,90],[278,87]]),line([[225,163],[191, 90],[146, 70],[107,86],[ 90,119],[98,157],[145,196],[211,194],[225,163]],PURPLE),line([[249,163],[283,90],[328,70],[367,86],[384,119],[376,157],[329,196],[263,194],[249,163]],PURPLE),oval(175,234,48,49,RED),oval(299,234,48,49,RED)];} }
  ];
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function clean(s) { return String(s || '').trim().replace(/[\s，。！？!?,.、]/g,'').toLowerCase(); }
  function create() {
    var listeners = {}, alive = true, room = null, clock = null, timers = [], me = null, sequence = [], topicIndex = Math.floor(Math.random()*topics.length), botId = 0;
    var aiGeneration = 0, guessTask = null, paintTask = null, guessTimer = null, lastGuessAt = -Infinity, guessCalls = 0;
    var aiScope = window.GameAI?.createScope(function(){fire('dg:closed',{reason:'账号或场景已变化，请重新打开画猜。'});api.disconnect();});
    function fire(name, data) { if (alive) (listeners[name] || []).slice().forEach(function(fn){fn(copy(data === undefined ? {} : data));}); }
    function later(fn, ms) { var t = setTimeout(function(){if(alive)fn();},ms);timers.push(t);return t; }
    function invalidateAI(){aiGeneration++;guessTask=paintTask=null;clearTimeout(guessTimer);guessTimer=null;aiScope?.cancel();}
    function clearTimers(){timers.forEach(clearTimeout);timers=[];invalidateAI();}
    function sys(text, kind){fire('dg:chat',{kind:kind||'sys',text:text});}
    function roomState(includeInk) {
      if (!room) return;
      var r={room:room.num,locked:room.locked,phase:room.phase,drawer:room.drawer&&room.drawer.uid,drawerName:room.drawer&&room.drawer.name,hint:room.phase==='result'?room.topic.word:room.topic?room.topic.cat+' · '+room.topic.word.length+' 个字 · '+Array(room.topic.word.length+1).join('＿'):'',endsAt:room.endsAt,left:Math.max(0,Math.ceil((room.endsAt-Date.now())/1000)),now:Date.now(),round:room.round,total:room.total,players:room.players.map(function(p){return Object.assign({},p,{drawing:room.phase==='drawing'&&room.drawer===p});})};
      if(room.drawer===me&&room.topic)r.answer=room.topic.word;
      if(includeInk)r.strokes=room.strokes;
      fire('dg:state',r);
    }
    function list(){fire('dg:rooms',{cap:6,list:room?[{num:room.num,humans:1,ai:room.players.length-1,cap:6,locked:room.locked,phase:room.phase,round:room.round,total:room.total,drawer:room.drawer?room.drawer.name:'',owner:me.name}]:[]});}
    function beginGame(){
      if(!room||room.players.length<2)return;
      clearTimers();room.players.forEach(function(p){p.gscore=0;});room.round=0;room.total=room.players.length*2;room.paid=false;
      sequence=room.players.map(function(p){return p.uid;});sequence=sequence.concat(sequence);nextRound();
    }
    function nextRound(){
      if(!room)return;clearTimers();
      if(room.players.length<2){room.phase='waiting';room.drawer=null;room.endsAt=0;roomState();return;}
      if(room.round>=room.total)return finishGame();
      room.round++;var uid=sequence[room.round-1];room.drawer=room.players.find(function(p){return p.uid===uid;})||room.players[room.round%room.players.length];
      room.topic=topics[topicIndex++%topics.length];room.phase='drawing';room.strokes=[];room.visible=[];room.ink=0;room.solved={};room.endsAt=Date.now()+ROUND_SECONDS*1000;lastGuessAt=-Infinity;guessCalls=0;
      fire('dg:reset');roomState(true);
      sys('第 '+room.round+'/'+room.total+' 轮，'+room.drawer.name+' 来画。');
      if(room.drawer===me)fire('dg:answer',{answer:room.topic.word,hint:room.topic.cat+' · '+room.topic.word.length+' 个字'});
      else drawBot();
    }
    function current(task){return alive&&room===task.room&&room.round===task.round&&room.phase==='drawing'&&aiGeneration===task.generation&&(!aiScope||aiScope.valid());}
    function drawSegments(strokes){
      var drawingRoom=room,drawingRound=room.round,drawer=room.drawer,segments=[];
      strokes.forEach(function(s){for(var i=1;i<s.pts.length;i++)segments.push({pts:[s.pts[i-1],s.pts[i]],color:s.color,size:s.size,erase:false});});
      segments.forEach(function(s,i){later(function(){if(room!==drawingRoom||room.round!==drawingRound||room.phase!=='drawing'||room.drawer!==drawer)return;var st=Object.assign({uid:drawer.uid},s);room.strokes.push(st);rememberVisible(st);room.ink+=Math.hypot(s.pts[1][0]-s.pts[0][0],s.pts[1][1]-s.pts[0][1]);fire('dg:stroke',st);botGuesses(false);},500+i*75);});
    }
    async function drawBot(fallbackOnly){
      var task={room:room,round:room.round,generation:aiGeneration};paintTask=task;
      try{
        var input={word:room.topic.word,width:478,height:356};
        var result=fallbackOnly?null:aiScope?await aiScope.decide('draw-paint',input):await window.GameAI?.decide('draw-paint',input);
        if(!current(task))return;
        if(result?.source==='model'&&result.decision&&window.GameAI?.validatePaint){
          var vectors=window.GameAI.validatePaint(result.decision.strokes);
          sys('AI画手使用模型绘图。');
          drawSegments(vectors.map(function(s){var pts=s.points.map(function(p){return[p[0]*478,p[1]*356];});if(pts.length===1)pts.push(pts[0].slice());return{pts:pts,color:s.color,size:s.width};}));
        }else{sys('模型绘图暂不可用，使用原预制图练习。');drawSegments(room.topic.draw());}
      }catch(error){if(current(task)&&error.name!=='AbortError'){sys('模型绘图暂不可用，使用原预制图练习。');drawSegments(room.topic.draw());}}
      finally{if(paintTask===task)paintTask=null;}
    }
    function pointDistance(p,a,b){var dx=b[0]-a[0],dy=b[1]-a[1],d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/d)):0;return Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t);}
    function rememberVisible(stroke){
      if(!room.visible)room.visible=[];
      if(!stroke.erase){room.visible.push({pts:stroke.pts.map(function(p){return p.slice();}),color:stroke.color,size:stroke.size});return;}
      // Conservatively omit ink touched by the visible 22px eraser; never send erased historical ink.
      var erased=stroke.pts,kept=[];
      room.visible.forEach(function(s){
        var points=[],part=[];
        for(var i=0;i<s.pts.length;i++){
          var a=s.pts[Math.max(0,i-1)],b=s.pts[i],steps=i?Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/4)):1;
          for(var j=i?1:0;j<=steps;j++)points.push([a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps]);
        }
        function save(){if(part.length)kept.push({pts:part,color:s.color,size:s.size});part=[];}
        points.forEach(function(p){var touched=erased.some(function(b,i){return pointDistance(p,erased[Math.max(0,i-1)],b)<=15+s.size/2;});if(touched)save();else part.push(p);});save();
      });room.visible=kept;
    }
    function visibleInput(){
      var strokes=[],total=0;
      (room.visible||[]).forEach(function(s){
        for(var offset=0;offset<s.pts.length&&strokes.length<64&&total<2048;offset+=127){
          var pts=s.pts.slice(offset,offset+Math.min(128,2048-total));if(!pts.length)break;
          strokes.push({color:s.color.toUpperCase(),width:Math.max(1,Math.min(24,s.size)),points:pts.map(function(p){return[Math.max(0,Math.min(1,p[0]/478)),Math.max(0,Math.min(1,p[1]/356))];})});total+=pts.length;
          if(offset+128>=s.pts.length)break;
        }
      });
      return{strokes:strokes,width:478,height:356,wordLength:room.topic.word.length};
    }
    function judgeGuess(p,text){
      if(!room||room.phase!=='drawing'||p===room.drawer||room.solved[p.uid]||!room.players.includes(p))return;
      if([room.topic.word].concat(room.topic.aliases).some(function(w){return clean(w)===clean(text);}))return guessRight(p);
      fire('dg:chat',{uid:p.uid,name:p.name,text:text});
    }
    function guessRight(p){
      if(!room||room.phase!=='drawing'||p===room.drawer||room.solved[p.uid])return;
      var points=Math.max(10,Math.ceil((room.endsAt-Date.now())/1000));
      room.solved[p.uid]=true;p.gscore+=points;room.drawer.gscore+=20;
      fire('dg:chat',{uid:p.uid,name:p.name,right:true,text:p===me?room.topic.word:'＊＊'});
      sys(p.name+' 猜对了！+'+points+' 分，画手 +20 分。','win');roomState();
      if(room.players.every(function(x){return x===room.drawer||room.solved[x.uid];}))endRound();
    }
    function botGuesses(immediately){
      if(immediately&&guessTimer){clearTimeout(guessTimer);guessTimer=null;}
      if(!room||room.phase!=='drawing'||guessTask||guessTimer||guessCalls>=4||(!immediately&&room.ink<80)||!room.players.some(function(p){return p.ai&&p!==room.drawer&&!room.solved[p.uid];}))return;
      var delay=Math.max(immediately?0:350,6000-(Date.now()-lastGuessAt));
      guessTimer=setTimeout(function(){guessTimer=null;void requestGuess();},delay);
    }
    async function requestGuess(){
      if(!room||room.phase!=='drawing'||guessTask||guessCalls>=4)return;
      var input=visibleInput();if(!input.strokes.length)return;
      var task={room:room,round:room.round,generation:aiGeneration};guessTask=task;guessCalls++;lastGuessAt=Date.now();
      try{
        var result=aiScope?await aiScope.decide('draw-guess',input):await window.GameAI?.decide('draw-guess',input);
        if(!current(task))return;
        if(result?.source==='model'&&Array.isArray(result.decision?.guesses)){
          sys('AI正在按当前笔画猜词。');
          result.decision.guesses.slice(0,3).forEach(function(text,i){if(typeof text!=='string'||!text.trim()||text.length>30)return;var bots=room.players.filter(function(p){return p.ai&&p!==room.drawer&&!room.solved[p.uid];});if(bots.length)judgeGuess(bots[i%bots.length],text);});
        }else sys('模型猜词暂不可用，继续画画；陪玩不会自动猜对。');
      }catch(error){if(current(task)&&error.name!=='AbortError')sys('模型猜词暂不可用，继续画画；陪玩不会自动猜对。');}
      finally{if(guessTask===task)guessTask=null;}
    }
    function endRound(){
      if(!room||room.phase!=='drawing')return;clearTimers();room.phase='result';room.endsAt=Date.now()+REVEAL_SECONDS*1000;
      sys('这一轮结束，答案是「'+room.topic.word+'」。','win');roomState();
    }
    function finishGame(){
      if(!room||room.phase==='over')return;clearTimers();room.phase='over';room.drawer=null;room.endsAt=Date.now()+RESTART_SECONDS*1000;
      var rows=room.players.slice().sort(function(a,b){return b.gscore-a.gscore;}).map(function(p,i){return {uid:p.uid,name:p.name,gscore:p.gscore,ai:!!p.ai,rank:i+1,coin:0};});
      room.paid=true;
      roomState();fire('dg:over',{rounds:room.round,board:rows});
      sys('本局为本地陪玩练习，得分不兑换账号盒币。');
    }
    function tick(){
      if(!room||!room.endsAt)return;
      if(Date.now()>=room.endsAt){if(room.phase==='drawing')endRound();else if(room.phase==='result')nextRound();else if(room.phase==='over')beginGame();}
      fire('dg:clock',{now:Date.now()});
    }
    function leave(){clearTimers();room=null;sequence=[];}
    function emit(name,d){
      d=d||{};if(!alive)return;
      if(name==='dg:list')return later(list,0);
      if(name==='dg:create'){
        leave();me={uid:String(d.uid||'local-player'),name:String(d.name||'小盒子').slice(0,20),skin:d.skin||'#FFBF0C',dress:d.dress||'default',title:'小画家',owner:true,ai:false,gscore:0};
        room={num:String(1000+Math.floor(Math.random()*9000)),locked:!!d.locked,players:[me],phase:'waiting',drawer:null,topic:null,endsAt:0,round:0,total:0,strokes:[]};
        roomState(true);sys('练习房间：AI只按当前已画出的笔画猜词，模型不可用时会明确提示。');
        sys('本地规则：每人画两轮，每轮 90 秒；猜对按剩余秒数得分（至少 10 分），画手每人次得 20 分。');return;
      }
      if(name==='dg:join'){if(!/^\d{4}$/.test(String(d.room)))return fire('dg:err',{reason:'请输入四位房号'});if(!room||room.num!==String(d.room))return fire('dg:err',{reason:'本地没有这间房，点击「自己建一间」开始'});return roomState(true);}
      if(name==='dg:leave')return leave();
      if(!room)return fire('dg:err',{reason:'请先创建本地房间'});
      if(name==='dg:lock'){room.locked=!!d.on;fire('dg:locked',{on:room.locked});return roomState();}
      if(name==='dg:inviteAi'){
        if(room.players.length>=6)return fire('dg:ai',{ok:false,reason:'六个位置都坐满啦'});
        var names=['画画小盒','苹果小盒','彩笔小盒','月亮小盒','星星小盒'],colors=['#C2DE78','#F5A0A8','#B59ADA','#8CCCE0','#FFD268'];
        var p={uid:'local-ai-'+(++botId),name:names[(botId-1)%5],skin:colors[(botId-1)%5],title:'本地陪玩',ai:true,owner:false,gscore:0,dress:'default'};
        var pendingPaint=!!paintTask;invalidateAI();room.players.push(p);fire('dg:ai',{ok:true,name:p.name});sys(p.name+' 进入本地房间。');roomState();if(room.phase==='waiting')later(beginGame,1200);else if(pendingPaint&&room.drawer?.ai)void drawBot(true);else botGuesses(false);return;
      }
      if(name==='dg:kick'){
        var p=room.players.find(function(p){return p.uid===String(d.uid)&&p.ai;});if(!p)return fire('dg:kicked',{ok:false,reason:'这个小盒子不在房间里'});
        var wasDrawer=room.drawer===p,pendingPaint=!!paintTask;invalidateAI();room.players=room.players.filter(function(x){return x!==p;});fire('dg:kicked',{ok:true,name:p.name});
        if(room.players.length<2){clearTimers();room.phase='waiting';room.drawer=null;room.endsAt=0;room.strokes=[];fire('dg:reset');}
        else if(wasDrawer&&room.phase==='drawing')endRound();else if(room.phase==='drawing'&&room.players.every(function(x){return x===room.drawer||room.solved[x.uid];}))endRound();
        if(pendingPaint&&room.phase==='drawing'&&room.drawer?.ai)void drawBot(true);return roomState();
      }
      if(name==='local:restart'){if(room.phase==='over')beginGame();return;}
      if(name==='local:finish'){
        if(room.phase!=='drawing')return;
        if(room.drawer===me){if(!room.visible?.length)return fire('dg:err',{reason:'先在白板上画几笔，再让小盒子来猜吧'});botGuesses(true);}
        else endRound();return;
      }
      if(name==='dg:stroke'){
        if(room.phase!=='drawing'||room.drawer!==me||!Array.isArray(d.pts))return;
        var pts=d.pts.filter(function(p){return Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);}).slice(0,300).map(function(p){return [Math.max(0,Math.min(478,p[0])),Math.max(0,Math.min(356,p[1]))];});
        if(pts.length<2)return;var st={uid:me.uid,pts:pts,color:/^#[0-9a-f]{6}$/i.test(d.color)?d.color:BLACK,size:7,erase:!!d.erase};if(st.erase)invalidateAI();room.strokes.push(st);rememberVisible(st);
        if(!st.erase)for(var i=1;i<pts.length;i++)room.ink+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);
        botGuesses(false);return;
      }
      if(name==='dg:clear'){
        if(room.phase==='drawing'&&room.drawer===me){clearTimers();room.strokes=[];room.visible=[];room.ink=0;fire('dg:cleared');}return;
      }
      if(name==='dg:guess'){
        var text=String(d.text||'').trim().slice(0,30);if(!text)return;
        if(room.phase==='drawing'&&room.drawer===me)return fire('dg:muted',{reason:'你在画，这一轮不能发言'});
        var face=text.match(/^\[表情(10|[1-9])\]$/);
        if(face)return fire('dg:chat',{uid:me.uid,name:me.name,face:Number(face[1])});
        if(room.phase==='drawing'&&room.solved[me.uid])return fire('dg:muted',{reason:'你已经猜对啦，等其他小盒子猜完'});
        if(room.phase==='drawing')return judgeGuess(me,text);
        fire('dg:chat',{uid:me.uid,name:me.name,text:text});return;
      }
    }
    function dispose(){if(!alive)return;leave();alive=false;clearInterval(clock);aiScope?.dispose();window.removeEventListener?.('pagehide',dispose);listeners={};}
    var api={on:function(name,fn){(listeners[name]||(listeners[name]=[])).push(fn);return api;},emit:emit,disconnect:dispose};
    window.addEventListener?.('pagehide',dispose);
    clock=setInterval(tick,250);later(function(){fire('connect');},0);return api;
  }
  window.LocalDrawRoom={create:create,rules:{roundSeconds:ROUND_SECONDS,revealSeconds:REVEAL_SECONDS,roundsPerPlayer:2,coinPerPoints:0,maxCoins:0}};
})();
