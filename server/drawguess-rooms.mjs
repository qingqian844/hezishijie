import {randomInt as secureRandomInt, randomUUID, createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

export const DRAWGUESS_RULES = Object.freeze({protocol:1, cap:6, roundSeconds:90, revealSeconds:5, roundsPerPlayer:2,
  restartSeconds:12, startDelayMs:1200, disconnectGraceMs:90000, coinPerPoints:0, maxCoins:0,
  width:478, height:356, maxStrokePoints:128, maxRoundPoints:32768, maxRoundStrokes:2048, maxRoundInk:1000000});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE=/^[1-9]\d{3}$/, ACCOUNT=/^[1-9]\d{6}$/;
const TOPICS=[['太阳','自然',['日头']],['苹果','水果',[]],['小猫','动物',['猫','猫咪']],['雨伞','生活用品',['伞']],
  ['自行车','交通工具',['单车','脚踏车']],['花朵','植物',['花','小花','鲜花']],['蘑菇','植物',['香菇','蘑菇伞']],
  ['蝴蝶','昆虫',[]],['月亮','自然',['月球']],['西瓜','水果',[]],['房子','建筑',['房屋']],['小鱼','动物',['鱼']],
  ['飞机','交通工具',[]],['雪人','自然',[]],['兔子','动物',['小兔子','兔']],
  ['小狗','动物',['狗','狗狗']],['熊猫','动物',['大熊猫']],['老虎','动物',['虎']],['狮子','动物',[]],
  ['大象','动物',['象']],['长颈鹿','动物',[]],['斑马','动物',[]],['猴子','动物',['猴']],
  ['猩猩','动物',[]],['袋鼠','动物',[]],['考拉','动物',['树袋熊']],['松鼠','动物',[]],
  ['刺猬','动物',[]],['狐狸','动物',['狐']],['灰狼','动物',['狼']],['黑熊','动物',[]],
  ['河马','动物',[]],['犀牛','动物',[]],['骆驼','动物',[]],['绵羊','动物',[]],
  ['山羊','动物',[]],['奶牛','动物',[]],['小猪','动物',['猪']],['小马','动物',['马']],
  ['梅花鹿','动物',[]],['乌龟','动物',['龟']],['青蛙','动物',[]],['鳄鱼','动物',[]],
  ['企鹅','动物',[]],['鸭子','动物',['鸭']],['公鸡','动物',['雄鸡']],['孔雀','动物',[]],
  ['鸽子','动物',['鸽']],['猫头鹰','动物',[]],['啄木鸟','动物',[]],['燕子','动物',[]],
  ['天鹅','动物',[]],['海豚','动物',[]],['鲸鱼','动物',['鲸']],['章鱼','动物',['八爪鱼']],
  ['螃蟹','动物',['蟹']],['海星','动物',[]],
  ['蜜蜂','昆虫',[]],['蜻蜓','昆虫',[]],['蚂蚁','昆虫',[]],['瓢虫','昆虫',[]],
  ['蚱蜢','昆虫',[]],['螳螂','昆虫',[]],['甲虫','昆虫',[]],['蚕宝宝','昆虫',['蚕']],['知了','昆虫',['蝉']],
  ['香蕉','水果',[]],['橘子','水果',['桔子']],['橙子','水果',['橙']],['梨子','水果',['梨']],
  ['葡萄','水果',[]],['草莓','水果',[]],['樱桃','水果',[]],['桃子','水果',['桃']],
  ['李子','水果',['李']],['杏子','水果',['杏']],['菠萝','水果',['凤梨']],['芒果','水果',[]],
  ['柠檬','水果',[]],['石榴','水果',[]],['猕猴桃','水果',['奇异果']],['火龙果','水果',[]],
  ['榴莲','水果',[]],['椰子','水果',[]],['荔枝','水果',[]],['龙眼','水果',['桂圆']],
  ['哈密瓜','水果',[]],['木瓜','水果',[]],['山竹','水果',[]],
  ['白菜','蔬菜',[]],['菠菜','蔬菜',[]],['生菜','蔬菜',[]],['芹菜','蔬菜',[]],
  ['韭菜','蔬菜',[]],['香菜','蔬菜',[]],['黄瓜','蔬菜',[]],['苦瓜','蔬菜',[]],
  ['丝瓜','蔬菜',[]],['南瓜','蔬菜',[]],['冬瓜','蔬菜',[]],['茄子','蔬菜',[]],
  ['番茄','蔬菜',['西红柿']],['辣椒','蔬菜',[]],['土豆','蔬菜',['马铃薯','洋芋']],['红薯','蔬菜',['地瓜','番薯']],
  ['萝卜','蔬菜',['白萝卜']],['胡萝卜','蔬菜',[]],['玉米','蔬菜',['苞米']],['西兰花','蔬菜',['青花菜']],
  ['米饭','食物',[]],['面条','食物',[]],['馒头','食物',[]],['包子','食物',[]],
  ['饺子','食物',['水饺']],['汤圆','食物',[]],['粽子','食物',['粽']],['月饼','食物',[]],
  ['蛋糕','食物',[]],['面包','食物',[]],['饼干','食物',[]],['甜甜圈','食物',['甜面圈']],
  ['汉堡','食物',['汉堡包']],['披萨','食物',['比萨','匹萨']],['寿司','食物',[]],['薯条','食物',['炸薯条']],
  ['爆米花','食物',[]],['冰淇淋','食物',['冰激凌']],['棒棒糖','食物',[]],['巧克力','食物',[]],
  ['布丁','食物',[]],['果冻','食物',[]],['煎蛋','食物',[]],['鸡腿','食物',[]],
  ['烤鸭','食物',[]],['肉串','食物',[]],['火锅','食物',[]],['豆腐','食物',[]],
  ['油条','食物',[]],['烧饼','食物',[]],['春卷','食物',[]],['煎饼','食物',[]],
  ['馄饨','食物',['云吞']],['香肠','食物',[]],['热狗','食物',[]],['鸡翅','食物',[]],
  ['糖葫芦','食物',['冰糖葫芦']],['牛奶','食物',[]],['果汁','食物',[]],['奶茶','食物',[]],
  ['水杯','生活用品',['杯子']],['茶壶','生活用品',[]],['饭碗','生活用品',['碗']],['盘子','生活用品',['碟子']],
  ['筷子','生活用品',['筷']],['勺子','生活用品',['汤勺']],['叉子','生活用品',[]],['牙刷','生活用品',[]],
  ['牙膏','生活用品',[]],['毛巾','生活用品',[]],['肥皂','生活用品',['香皂']],['洗衣机','生活用品',[]],
  ['冰箱','生活用品',['电冰箱']],['电视机','生活用品',['电视']],['空调','生活用品',['空调机']],['电风扇','生活用品',['风扇']],
  ['台灯','生活用品',['桌灯']],['闹钟','生活用品',[]],['镜子','生活用品',[]],['梳子','生活用品',[]],
  ['吹风机','生活用品',['电吹风']],['衣架','生活用品',[]],['垃圾桶','生活用品',['垃圾筒']],['扫帚','生活用品',['扫把']],
  ['拖把','生活用品',[]],['水桶','生活用品',[]],['脸盆','生活用品',[]],['沙发','生活用品',[]],
  ['椅子','生活用品',[]],['桌子','生活用品',[]],['床铺','生活用品',['床']],['枕头','生活用品',[]],
  ['被子','生活用品',[]],['书包','生活用品',[]],['钱包','生活用品',[]],['手提包','生活用品',['手拎包']],
  ['眼镜','生活用品',[]],['手表','生活用品',[]],['帽子','生活用品',['帽']],['围巾','生活用品',[]],
  ['手套','生活用品',[]],['袜子','生活用品',[]],['拖鞋','生活用品',[]],['钥匙','生活用品',[]],
  ['锤子','工具',['榔头','铁锤']],['螺丝刀','工具',['改锥']],['扳手','工具',[]],['钳子','工具',[]],
  ['锯子','工具',['锯']],['斧头','工具',['斧子']],['铲子','工具',['铁铲']],['剪刀','工具',['剪子']],
  ['卷尺','工具',[]],['喷壶','工具',['洒水壶']],['梯子','工具',[]],['手电筒','工具',['手电']],
  ['铅笔','工具',[]],['毛笔','工具',[]],['橡皮擦','工具',['橡皮']],
  ['小汽车','交通工具',['汽车','轿车']],['公交车','交通工具',['公共汽车','巴士']],['出租车','交通工具',['计程车','的士']],['救护车','交通工具',['急救车']],
  ['消防车','交通工具',[]],['警车','交通工具',[]],['卡车','交通工具',['货车']],['挖掘机','交通工具',['挖土机']],
  ['推土机','交通工具',[]],['拖拉机','交通工具',[]],['摩托车','交通工具',['摩托']],['电动车','交通工具',['电瓶车']],
  ['三轮车','交通工具',[]],['滑板车','交通工具',[]],['火车','交通工具',[]],['高铁','交通工具',[]],
  ['地铁','交通工具',[]],['轮船','交通工具',['客轮']],['帆船','交通工具',[]],['潜水艇','交通工具',['潜艇']],
  ['直升机','交通工具',['直升飞机']],['热气球','交通工具',[]],['火箭','交通工具',[]],
  ['星星','自然',['星']],['彩虹','自然',[]],['白云','自然',['云朵','云']],['雨滴','自然',['雨点']],
  ['雪花','自然',[]],['闪电','自然',[]],['龙卷风','自然',[]],['火山','自然',[]],
  ['高山','自然',['山峰','大山']],['瀑布','自然',[]],['河流','自然',['小河','河']],['湖泊','自然',['湖']],
  ['海浪','自然',['浪花']],['沙漠','自然',[]],['小岛','自然',['岛屿']],['冰山','自然',[]],['山洞','自然',['洞穴']],
  ['大树','植物',['树木','树']],['竹子','植物',['竹']],['仙人掌','植物',[]],['向日葵','植物',['太阳花']],
  ['荷花','植物',['莲花']],['松树','植物',[]],['柳树','植物',[]],['四叶草','植物',[]],
  ['城堡','建筑',[]],['宝塔','建筑',[]],['桥梁','建筑',['大桥','桥']],['灯塔','建筑',[]],
  ['风车','建筑',[]],['医院','建筑',[]],['学校','建筑',[]],['超市','建筑',[]],
  ['邮局','建筑',[]],['帐篷','建筑',[]],['凉亭','建筑',['亭子']],['拱门','建筑',[]],['水井','建筑',['井']],['金字塔','建筑',[]],
  ['足球','体育用品',[]],['篮球','体育用品',[]],['排球','体育用品',[]],['乒乓球','体育用品',[]],
  ['羽毛球','体育用品',[]],['网球','体育用品',[]],['棒球','体育用品',[]],['保龄球','体育用品',[]],
  ['橄榄球','体育用品',[]],['跳绳','体育用品',[]],['哑铃','体育用品',[]],['滑板','体育用品',[]],
  ['滑雪板','体育用品',[]],['溜冰鞋','体育用品',['冰鞋']],['球拍','体育用品',[]],
  ['跑步','动作',[]],['游泳','动作',[]],['跳舞','动作',[]],['唱歌','动作',[]],
  ['刷牙','动作',[]],['洗脸','动作',[]],['睡觉','动作',[]],['吃饭','动作',[]],
  ['钓鱼','动作',['垂钓']],['放风筝','动作',[]],['踢毽子','动作',['踢毽']],['拔河','动作',[]],
  ['举重','动作',[]],['打鼓','动作',[]],['弹吉他','动作',['弹吉它']]];
const MAX_ROOMS=128, MAX_SCOPE_ROOMS=32, EVENT_LIMIT=512, MESSAGE_LIMIT=512, RECEIPT_TTL=15*60000, MAX_RECEIPTS=8192;
const CLOSED_REASONS={left:'你已离开房间',kicked:'你已被房主移出房间',expired:'连接已过期，请重新加入房间',scope_changed:'你已切换场景或服务器，请重新进入画猜'};
const fail=(status,code,message)=>{throw new ApiError(status,'DRAWGUESS_'+code,message);};
const copy=value=>structuredClone(value);
const clean=value=>value.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'').toLowerCase();
const common=['action','requestId','since','room','roomId','memberId'];
const shapes={create:['action','requestId','since','locked'],join:['action','requestId','since','room'],
  leave:common,disconnect:common,lock:[...common,'revision','on'],kick:[...common,'revision','uid'],
  stroke:[...common,'round','pts','color','size','erase'],clear:[...common,'round'],guess:[...common,'round','text']};

function request(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))fail(400,'FIELDS','房间请求格式无效');
  const keys=shapes[input.action];
  if(!keys||Reflect.ownKeys(input).length!==keys.length||Reflect.ownKeys(input).some(key=>!keys.includes(key)))fail(400,'FIELDS','房间请求包含不允许的字段');
  if(typeof input.requestId!=='string'||!UUID.test(input.requestId)||!Number.isSafeInteger(input.since)||input.since<0)fail(400,'REQUEST','请求编号或事件版本无效');
  if(input.action!=='create'&&(typeof input.room!=='string'||!CODE.test(input.room)))fail(400,'ROOM','请输入四位房间号');
  if(!['create','join'].includes(input.action)&&(typeof input.roomId!=='string'||typeof input.memberId!=='string'||!UUID.test(input.roomId)||!UUID.test(input.memberId)))fail(400,'MEMBERSHIP','房间或成员代次无效');
  if(input.action==='create'&&typeof input.locked!=='boolean'||input.action==='lock'&&typeof input.on!=='boolean')fail(400,'LOCK','锁房状态必须为布尔值');
  if(['lock','kick'].includes(input.action)&&(!Number.isSafeInteger(input.revision)||input.revision<0))fail(400,'REVISION','房间版本无效');
  if(input.action==='kick'&&(typeof input.uid!=='string'||!ACCOUNT.test(input.uid)))fail(400,'PLAYER','请选择房间内的玩家');
  if(['stroke','clear','guess'].includes(input.action)&&(!Number.isSafeInteger(input.round)||input.round<(input.action==='guess'?0:1)))fail(400,'ROUND','绘画轮次无效');
  if(input.action==='stroke'){
    if(!Array.isArray(input.pts)||input.pts.length<2||input.pts.length>DRAWGUESS_RULES.maxStrokePoints||input.pts.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>typeof v!=='number'||!Number.isFinite(v))||p[0]<0||p[0]>478||p[1]<0||p[1]>356)||typeof input.color!=='string'||!/^#[0-9a-f]{6}$/i.test(input.color)||!Number.isInteger(input.size)||input.size<1||input.size>24||typeof input.erase!=='boolean')fail(400,'STROKE','笔迹坐标、颜色或粗细无效');
  }
  if(input.action==='guess'&&(typeof input.text!=='string'||!input.text.trim()||input.text.length>120||/[\u0000-\u001f\u007f]/.test(input.text)||Array.from(input.text).some(c=>c.length===1&&/[\uD800-\uDFFF]/.test(c))))fail(400,'TEXT','消息须为1至120字');
  return Object.fromEntries(keys.map(key=>[key,copy(input[key])]));
}

/** Process-local shared human rooms. No SQL, coin reward or AI path.
 * The optional mission hook receives only verified participants, never chat or ink.
 * HTTP authentication/origin/body limits belong to createApi. assertCurrent must
 * synchronously revalidate the captured authenticated HTTP session and scope.
 * Default chat uses the existing moderation outbox; ROOT forwards onDecision to
 * retractModeration so both polling history and already delivered chat retract.
 */
export function createDrawGuessRooms({store,now=Date.now,isDeploymentDraining=()=>false,moderateChat,randomInt=secureRandomInt}={}){
  if(typeof store?.getProfile!=='function'||typeof now!=='function'||typeof randomInt!=='function')throw new TypeError('Drawguess requires getProfile and a server clock');
  const rooms=new Map(),memberships=new Map(),tombstones=new Map(),receipts=new Map();
  let disposed=false,pendingActions=0;
  const clock=()=>{const value=now();if(!Number.isSafeInteger(value)||value<0||value>253402271000000)fail(503,'CLOCK','房间时钟暂不可用');return value;};
  function profile(account){try{return store.getProfile(account);}catch{return null;}}
  const matching=(p,r)=>p&&p.account&&p.scene==='coffee2'&&p.server===r.server;
  function actor(account){
    if(disposed)fail(503,'CLOSED','房间服务已关闭');
    if(typeof account!=='string'||!ACCOUNT.test(account))fail(401,'AUTH_REQUIRED','请先登录');
    const p=profile(account);
    if(!p||p.account!==account)fail(401,'AUTH_REQUIRED','请重新登录');
    if(p.scene!=='coffee2'||!Number.isInteger(p.server)||p.server<1||p.server>120)fail(403,'SCOPE','请到同一服务器的咖啡馆2楼进入画猜');
    return p;
  }
  function identity(p){return {uid:p.account,name:String(p.name||'小盒子'),skin:/^#[0-9a-f]{6}$/i.test(p.skin||'')?p.skin:'#FFBF0C',dress:/^[a-zA-Z0-9_-]{1,50}$/.test(p.outfit?.hat||'')?p.outfit.hat:'default'};}
  function bump(r){if(r.revision>=Number.MAX_SAFE_INTEGER)fail(503,'VERSION_LIMIT','请重新建房');r.revision++;}
  function event(r,name,data={}){
    if(r.cursor>=Number.MAX_SAFE_INTEGER)fail(503,'VERSION_LIMIT','请重新建房');
    const row={id:++r.cursor,name,data:copy(data)};r.events.push(row);if(r.events.length>EVENT_LIMIT)r.events.shift();return row;
  }
  function system(r,text,kind='sys'){event(r,'dg:chat',{id:randomUUID(),kind,text});}
  function rememberClosed(m,r,reason,time){tombstones.set(m.account,{room:r.num,roomId:r.id,reason,until:time+RECEIPT_TTL});}
  function closeRoom(r,reason,time){for(const m of r.members.values()){memberships.delete(m.account);rememberClosed(m,r,reason,time);}rooms.delete(r.num);}
  function waiting(r){r.phase='waiting';r.drawer=null;r.topic=null;r.queue=[];r.completed=0;r.round=0;r.total=0;r.endsAt=0;r.startAt=0;r.strokes=[];r.played=null;r.solved.clear();event(r,'dg:reset');}
  // Completion comes from the room clock/solved set, not a client score.
  // Keep membership and session leases private; neither is put in room events.
  function tookPart(r,m,options,guessId){
    if(!options.sessionId)return;
    let proof=r.played.get(m.account);
    if(!proof||proof.memberId!==m.id||proof.sessionId!==options.sessionId){
      proof={memberId:m.id,sessionId:options.sessionId,guesses:new Set()};
      r.played.set(m.account,proof);
    }
    if(guessId)proof.guesses.add(guessId);
  }
  function endRound(r,time){
    if(r.phase!=='drawing')return;
    r.phase='result';r.endsAt=time+5000;bump(r);system(r,'这一轮结束，答案是「'+r.topic[0]+'」。','win');
    if(!r.members.has(r.drawer)||!store.recordDrawGuessRound)return;
    const players=[];
    for(const [account,proof] of r.played){
      const m=r.members.get(account);
      if(!m?.connected||m.id!==proof.memberId||account!==r.drawer&&!proof.guesses.size)continue;
      players.push({account,sessionId:proof.sessionId});
    }
    if(!players.length)return;
    try{
      const advanced=store.recordDrawGuessRound({roundId:r.drawId,startedAt:r.startedAt,server:r.server,players});
      for(const account of advanced)r.members.get(account).missionRound=r.drawId;
    }catch{
      // A failed mission write must not roll back the round or duplicate scores.
      for(const {account} of players)r.members.get(account).missionError=r.drawId;
    }
  }
  function finish(r,time){r.phase='over';r.drawer=null;r.topic=null;r.endsAt=time+12000;r.round=r.completed;r.total=r.completed;bump(r);
    const board=[...r.members.values()].sort((a,b)=>b.score-a.score||a.joined-b.joined).map((m,i)=>({uid:m.account,name:identity(profile(m.account)).name,gscore:m.score,ai:false,rank:i+1,coin:0}));event(r,'dg:over',{rounds:r.completed,board});}
  function nextRound(r,time){
    if(r.members.size<2){waiting(r);bump(r);return;}
    if(r.phase==='result')r.completed++;
    let uid;while(r.queue.length&&!uid){const candidate=r.queue.shift();if(r.members.has(candidate))uid=candidate;}
    if(!uid){finish(r,time);return;}
    let available=TOPICS.filter(topic=>!r.usedTopics.has(topic[0]));if(!available.length){r.usedTopics.clear();available=TOPICS.filter(topic=>topic!==r.topic);}
    r.phase='drawing';r.drawer=uid;r.round=r.completed+1;r.total=r.completed+1+r.queue.length;r.topic=available[randomInt(0,available.length)];r.usedTopics.add(r.topic[0]);r.endsAt=time+90000;
    r.drawId=randomUUID();r.startedAt=time;r.played=new Map();
    r.strokes=[];r.points=0;r.strokeCount=0;r.ink=0;r.solved.clear();bump(r);event(r,'dg:reset');system(r,'第 '+r.round+'/'+r.total+' 轮，'+identity(profile(uid)).name+' 来画。');
  }
  function begin(r,time){
    if(isDeploymentDraining()||r.members.size<2)return;
    r.completed=0;r.participants=new Set(r.members.keys());r.usedTopics=new Set();r.queue=[...r.members.keys(),...r.members.keys()];for(const m of r.members.values())m.score=0;
    r.phase='waiting';r.startAt=0;nextRound(r,time);
  }
  function remove(r,account,reason,time){
    const m=r.members.get(account);if(!m)return;
    r.members.delete(account);memberships.delete(account);rememberClosed(m,r,reason,time);r.queue=r.queue.filter(uid=>uid!==account);r.total=r.completed+(r.drawer?1:0)+r.queue.length;
    if(reason==='kicked'){r.banned.set(account,time+RECEIPT_TTL);if(r.banned.size>128)r.banned.delete(r.banned.keys().next().value);}
    if(!r.members.size){closeRoom(r,reason,time);return;}
    if(r.owner===account)r.owner=r.members.keys().next().value;
    bump(r);system(r,m.name+' 离开了房间。');
    if(r.members.size<2)waiting(r);else if(r.drawer===account&&r.phase==='drawing')endRound(r,time);
  }
  function sweep(time){
    for(const[key,value]of tombstones)if(value.until<=time)tombstones.delete(key);
    for(const[key,value]of receipts)if(!value.pending&&value.until<=time)receipts.delete(key);
    for(const r of [...rooms.values()]){
      for(const m of [...r.members.values()]){
        if(!matching(profile(m.account),r))remove(r,m.account,'scope_changed',time);
        else if(time-m.lastSeen>90000)remove(r,m.account,'expired',time);
      }
      if(!rooms.has(r.num))continue;
      for(const[account,until]of r.banned)if(until<=time)r.banned.delete(account);
      for(let transitions=0;transitions<32;transitions++){
        if(r.phase==='waiting'){
          if(r.members.size>=2&&!isDeploymentDraining()){
            if(!r.startAt)r.startAt=time+1200;
            if(r.startAt<=time){begin(r,r.startAt);continue;}
          }else r.startAt=0;
        }else if(r.endsAt&&r.endsAt<=time){
          const deadline=r.endsAt;
          if(r.phase==='drawing')endRound(r,deadline);
          else if(r.phase==='result')nextRound(r,deadline);
          else if(r.phase==='over'){if(isDeploymentDraining())r.endsAt=0;else begin(r,deadline);}
          continue;
        }
        break;
      }
    }
  }
  function touch(m,time){m.lastSeen=time;m.connected=true;}
  function member(account,body){
    const m=memberships.get(account),r=m&&rooms.get(m.room);
    if(!m||!r||r.num!==body.room||r.id!==body.roomId||m.id!==body.memberId)fail(403,'NOT_MEMBER','你已不在这个房间，请重新读取');
    return {m,r};
  }
  function snapshot(r,m,time,ink){
    const drawer=r.members.get(r.drawer),topic=r.topic;
    const state={room:r.num,roomId:r.id,memberId:m.id,revision:r.revision,locked:r.locked,phase:r.phase,drawer:drawer?.account||null,drawerName:drawer?identity(profile(drawer.account)).name:'',hint:topic?(r.phase==='result'?topic[0]:topic[1]+' · '+Array.from(topic[0]).length+' 个字 · '+'＿'.repeat(Array.from(topic[0]).length)):'',endsAt:r.endsAt,left:r.endsAt?Math.max(0,Math.ceil((r.endsAt-time)/1000)):0,now:time,round:r.round,total:r.total,
      players:[...r.members.values()].map(p=>({...identity(profile(p.account)),gscore:p.score,ai:false,owner:p.account===r.owner,drawing:r.phase==='drawing'&&p.account===r.drawer,connected:p.connected}))};
    if(m.missionRound)state.missionRound=m.missionRound;
    if(m.missionError)state.missionError=m.missionError;
    if(topic&&m.account===r.drawer)state.answer=topic[0];
    if(ink)state.strokes=copy(r.strokes);
    return state;
  }
  function response(p,since,{room,forceReset=false,touchMember=true}={}){
    const time=clock(),m=memberships.get(p.account),r=m&&rooms.get(m.room),base={self:identity(p),state:null,events:[],cursor:0,reset:false,closed:null,now:time,rules:DRAWGUESS_RULES};
    if(!m||!r||room&&room!==r.num){
      const former=tombstones.get(p.account);
      if(room&&former?.room===room)return {...base,closed:{code:former.reason,reason:CLOSED_REASONS[former.reason]||'房间已关闭，请重新加入'}};
      if(room){const other=rooms.get(room);if(other?.server===p.server)fail(403,'NOT_MEMBER','你不是这个房间的成员');fail(404,'NOT_FOUND','这个服务器没有这间房');}
      return base;
    }
    if(touchMember)touch(m,time);const reset=forceReset||since===0||since>r.cursor||since<(r.events[0]?.id??1)-1;
    return {...base,state:snapshot(r,m,time,reset),events:copy(r.events.filter(e=>e.id>since)),cursor:r.cursor,reset};
  }
  function list(account){const time=clock();sweep(time);const p=actor(account);
    return {cap:6,list:[...rooms.values()].filter(r=>r.server===p.server).slice(0,50).map(r=>({num:r.num,humans:r.members.size,ai:0,cap:6,locked:r.locked,phase:r.phase,round:r.round,total:r.total,drawer:r.drawer&&r.members.has(r.drawer)?identity(profile(r.drawer)).name:'',owner:identity(profile(r.owner)).name})),now:time};
  }
  function state(account,query={}){
    if(!query||typeof query!=='object'||Array.isArray(query)||Object.keys(query).some(k=>!['room','since'].includes(k))||query.room!==undefined&&(typeof query.room!=='string'||!CODE.test(query.room))||query.since!==undefined&&(!Number.isSafeInteger(query.since)||query.since<0))fail(400,'QUERY','房间查询格式无效');
    sweep(clock());return response(actor(account),query.since??0,{room:query.room});
  }
  function consume(m,key,time,rate,cap){const b=m.buckets[key]||{at:time,tokens:cap};b.tokens=Math.min(cap,b.tokens+(time-b.at)*rate/1000);b.at=time;if(b.tokens<1)fail(429,'RATE','操作太快，请稍后再试');b.tokens--;m.buckets[key]=b;}
  function addMember(r,p,time){const m={id:randomUUID(),account:p.account,name:p.name,room:r.num,joined:time,lastSeen:time,connected:true,score:0,buckets:{}};r.members.set(p.account,m);memberships.set(p.account,m);tombstones.delete(p.account);bump(r);return m;}
  function assertLease(options){options.assertCurrent?.();if(options.signal?.aborted)fail(409,'CANCELLED','本次房间操作已取消');}
  async function execute(p,body,options){
    assertLease(options);let time=clock();sweep(time);p=actor(p.account);
    if(['create','join'].includes(body.action)){
      if(isDeploymentDraining())fail(503,'DRAINING','服务器正在维护，请稍后创建或加入');
      const existing=memberships.get(p.account);
      if(body.action==='create'){
        if(existing)return;
        if(rooms.size>=MAX_ROOMS||[...rooms.values()].filter(r=>r.server===p.server).length>=MAX_SCOPE_ROOMS)fail(503,'CAPACITY','房间较多，请稍后再试');
        let num;for(let attempt=0;attempt<64;attempt++){const value=randomInt(1000,10000);if(Number.isInteger(value)&&value>=1000&&value<=9999&&!rooms.has(String(value))){num=String(value);break;}}
        if(!num)for(let value=1000;value<=9999;value++)if(!rooms.has(String(value))){num=String(value);break;}
        if(!num)fail(503,'CAPACITY','暂时无法分配房号');
        const r={num,id:randomUUID(),server:p.server,owner:p.account,locked:body.locked,revision:0,cursor:0,events:[],messages:new Map(),members:new Map(),banned:new Map(),phase:'waiting',drawer:null,topic:null,queue:[],participants:new Set(),usedTopics:new Set(),completed:0,round:0,total:0,endsAt:0,startAt:0,strokes:[],points:0,strokeCount:0,ink:0,solved:new Set()};rooms.set(num,r);addMember(r,p,time);return;
      }
      const r=rooms.get(body.room);
      if(!r||r.server!==p.server)fail(404,'NOT_FOUND','这个服务器没有这间房');
      if(existing){if(existing.room!==r.num)fail(409,'MEMBERSHIP','请先离开当前房间');existing.id=randomUUID();touch(existing,time);bump(r);return;}
      if(r.banned.has(p.account))fail(403,'KICKED','你已被移出这间房');
      if(r.locked)fail(403,'LOCKED','这个房间已锁定');
      if(r.members.size>=6)fail(409,'FULL','六个位置都坐满了');
      addMember(r,p,time);system(r,p.name+' 进入了房间。');
      if(['drawing','result'].includes(r.phase)&&!r.participants.has(p.account)){r.participants.add(p.account);r.queue.push(p.account,p.account);r.total=r.completed+1+r.queue.length;}
      if(r.phase==='waiting'&&r.members.size>=2&&!r.startAt)r.startAt=time+1200;
      return;
    }
    if(body.action==='leave'){
      const old=memberships.get(p.account),r=old&&rooms.get(old.room);
      if(!old||!r||r.id!==body.roomId||r.num!==body.room||old.id!==body.memberId)return;
      remove(r,p.account,'left',time);return;
    }
    let {m,r}=member(p.account,body);touch(m,time);
    if(body.action==='disconnect'){m.connected=false;return;}
    if(['lock','kick'].includes(body.action)){
      if(r.owner!==p.account)fail(403,'OWNER','只有房主能管理房间');
      if(r.revision!==body.revision)fail(409,'STALE','房间已经变化，请重新读取');
      if(body.action==='lock'){if(r.locked!==body.on){r.locked=body.on;bump(r);event(r,'dg:locked',{on:r.locked});}return;}
      if(body.uid===p.account||!r.members.has(body.uid))fail(400,'PLAYER','请选择房间内的其他玩家');remove(r,body.uid,'kicked',time);return;
    }
    if(r.round!==body.round||body.action!=='guess'&&r.phase!=='drawing')fail(409,'ROUND','这一轮已经变化，请重新读取');
    if(['stroke','clear'].includes(body.action)){
      if(r.drawer!==p.account)fail(403,'DRAWER','只有本轮画手能画或清空');
      consume(m,body.action,time,body.action==='stroke'?30:2,body.action==='stroke'?60:4);
      if(body.action==='clear'){r.strokes=[];event(r,'dg:cleared');return;}
      let ink=1;for(let i=1;i<body.pts.length;i++)ink+=Math.hypot(body.pts[i][0]-body.pts[i-1][0],body.pts[i][1]-body.pts[i-1][1]);
      if(r.points+body.pts.length>32768||r.strokeCount+1>2048||r.ink+ink>1000000)fail(429,'INK_LIMIT','本轮笔迹已达上限，请等待下一轮');
      const stroke={uid:p.account,pts:body.pts,color:body.color.toUpperCase(),size:body.size,erase:body.erase};r.points+=body.pts.length;r.strokeCount++;r.ink+=ink;r.strokes.push(copy(stroke));event(r,'dg:stroke',stroke);
      if(!body.erase&&ink>1)tookPart(r,m,options);
      return;
    }
    if(r.phase==='drawing'&&(r.drawer===p.account||r.solved.has(p.account)))fail(409,'MUTED',r.drawer===p.account?'你在画，这一轮不能发言':'你已经猜对啦，请等待下一轮');
    consume(m,'chat',time,1,4);
    const phase=r.phase,drawId=r.drawId,id=randomUUID(),text=body.text.trim(),job={account:p.account,ip:options.ip,channel:'chat',text,eventId:id,context:{field:'drawguess',roomId:r.id,id,server:r.server,scene:'coffee2'}};
    if(typeof store.assertCanSpeak!=='function'||typeof store.enqueueModeration!=='function')fail(503,'MODERATION_UNAVAILABLE','聊天审核暂不可用');
    store.assertCanSpeak(job.account,job.ip);
    // Optional asynchronous precheck must not enqueue/commit a message. The
    // existing synchronous outbox is written only after the final lease check.
    if(moderateChat){const approved=await moderateChat(job,{signal:options.signal});if(!approved||approved.allowed===false||approved.state==='violation')fail(403,'MODERATION','这条消息不能发送');}
    assertLease(options);time=clock();sweep(time);const current=actor(p.account);
    if(!matching(current,r))fail(409,'SCOPE','场景已经改变');
    ({m,r}=member(p.account,body));
    if(r.round!==body.round||r.phase!==phase||r.drawId!==drawId||r.phase==='drawing'&&(r.drawer===p.account||r.solved.has(p.account)))fail(409,'ROUND','这一轮已经变化，请重新读取');
    store.assertCanSpeak(job.account,job.ip);
    const accepted=store.enqueueModeration(job);
    if(!accepted||typeof accepted.then==='function'||!['pending','allowed'].includes(accepted.state))fail(503,'MODERATION_UNAVAILABLE','聊天审核暂不可用');
    const topic=r.topic,isAnswer=!!topic&&[topic[0],...topic[2]].some(word=>clean(word)===clean(text)),right=r.phase==='drawing'&&isAnswer,face=/^\[表情(10|[1-9])\]$/.exec(text);
    const data={id,uid:p.account,name:identity(current).name,...(face?{face:Number(face[1])}:{text:isAnswer?'＊＊':text}),...(right?{right:true}:{})};
    event(r,'dg:chat',data);r.messages.set(id,{account:p.account,text,data:copy(data),retracted:false});if(r.messages.size>MESSAGE_LIMIT)r.messages.delete(r.messages.keys().next().value);
    if(r.phase==='drawing'&&!face)tookPart(r,m,options,id);
    if(right){const points=Math.max(10,Math.ceil((r.endsAt-time)/1000));r.solved.add(p.account);m.score+=points;const drawer=r.members.get(r.drawer);if(drawer)drawer.score+=20;bump(r);system(r,current.name+' 猜对了！+'+points+' 分，画手 +20 分。','win');if([...r.members.keys()].every(uid=>uid===r.drawer||r.solved.has(uid)))endRound(r,time);}
  }
  async function action(account,input,options={}){
    const body=request(input);assertLease(options);sweep(clock());const p=actor(account),key=account+':'+body.requestId,fingerprint=createHash('sha256').update(JSON.stringify(body)).digest('hex');
    let entry=receipts.get(key),replayed=!!entry;
    if(entry&&entry.fingerprint!==fingerprint)fail(409,'REQUEST_CONFLICT','同一请求编号不能用于不同操作');
    if(!entry){
      if(receipts.size>=MAX_RECEIPTS){const oldest=[...receipts].find(([,v])=>!v.pending);if(oldest)receipts.delete(oldest[0]);else fail(503,'BUSY','房间服务较忙，请稍后再试');}
      entry={fingerprint,pending:true,until:clock()+RECEIPT_TTL,promise:null};receipts.set(key,entry);pendingActions++;
      entry.promise=Promise.resolve().then(()=>execute(p,body,options)).finally(()=>{entry.pending=false;pendingActions--;});
    }
    await entry.promise;assertLease(options);sweep(clock());return {...response(actor(account),body.since,{forceReset:['create','join'].includes(body.action),touchMember:body.action!=='disconnect'}),replayed};
  }
  function retractModeration(result,job){
    if(!result?.applied||job?.channel!=='chat'||job.context?.field!=='drawguess')return false;
    const r=[...rooms.values()].find(v=>v.id===job.context.roomId),message=r?.messages.get(job.eventId);
    if(!message||message.retracted||message.account!==job.account||message.text!==job.text||job.context.id!==job.eventId)return false;
    r.played?.get(message.account)?.guesses.delete(job.eventId);
    message.retracted=true;message.data={...message.data,text:'[内容已撤回]',face:undefined,right:false};
    for(const e of r.events)if(e.name==='dg:chat'&&e.data.id===job.eventId)e.data=copy(message.data);
    event(r,'dg:retracted',{id:job.eventId,text:'[内容已撤回]'});bump(r);return true;
  }
  const timer=setInterval(()=>{if(!disposed)try{sweep(clock());}catch{/* HTTP reports a safe clock/profile failure. */}},1000);timer.unref?.();
  return {list,state,action,retractModeration,busyCount(){if(disposed)return 0;sweep(clock());return [...rooms.values()].filter(r=>['drawing','result'].includes(r.phase)).length+pendingActions;},
    close(){if(disposed)return;disposed=true;clearInterval(timer);rooms.clear();memberships.clear();tombstones.clear();receipts.clear();}};
}
