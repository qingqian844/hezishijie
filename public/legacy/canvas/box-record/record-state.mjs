// 五项目标来自 2012 年 6 月 15 日攻略。计数由各项目自己的回执更新。
export const tasks=[
  {key:'jump',goal:1000,name:'蛤蟆跳绳',place:'干巴巴湿地',unit:'分',go:'去湿地跳绳',
    help:'单局跳到 1000 分。等光球进入黄圈，按空格或点跳。可以多试几局。'},
  {key:'zuma',goal:2500,name:'赛特的魔球',place:'吐哈拉沙漠 · 金字塔',unit:'分',go:'去金字塔',
    help:'单局累计 2500 分。连过几关都算，点「下一关」继续。重新开始会另算一局。'},
  {key:'sweep',goal:100,name:'打扫好友小家',place:'好友的小家',unit:'次',go:'找好友',
    help:'点「拜访」再选「参观小家」。点地上的垃圾打扫三秒。每院每天一次，可分几天完成。'},
  {key:'duel',goal:3,name:'对战俄罗斯',place:'游戏大棚',unit:'胜',go:'去游戏大棚',
    help:'在游戏大棚和其他盒子对战，取得三场胜利。'},
  {key:'pollen',goal:200,name:'给好友家的花授粉',place:'盒子广场 · 好友的小家',unit:'次',go:'去盒子广场',
    help:'去盒子广场点蜜蜂孵化器。戴好小蜜蜂帽，拜访好友，点开花的小花。每天每家一次，最多十家。'}
];
export const cup='local-box-record';
const count=x=>Number.isSafeInteger(x)&&x>=0;
const station=x=>count(x)&&x>0;
const id=x=>typeof x==='string'&&/^[-_a-zA-Z0-9]{12,80}$/.test(x);
export function saved(x,account){
  return !!x&&x.account===account&&station(x.server)&&id(x.requestId)&&['enroll','claim'].includes(x.action);
}
function receipt(x,v,now){
  return saved(x,v.account)&&x.scene==='2'&&count(x.at)&&x.at<=now&&count(x.version)&&x.version<=v.version&&
    (x.action==='enroll'?x.version===1&&x.itemId===undefined:x.itemId===cup&&x.version===v.version&&x.version>1);
}
function same(a,b){
  return ['account','scene','server','at','version','requestId','action','itemId'].every(k=>a[k]===b[k]);
}
function earned(v,history){
  if(history.length!==(v.step===7?2:v.step?1:0)||v.step>7)return false;
  if(v.step&&history[0]?.action!=='enroll')return false;
  if(v.step===7&&(history[1]?.action!=='claim'||history[1].requestId===history[0].requestId||
      history[1].at<history[0].at))return false;
  const p=v.prize;
  return v.openThrough<5 ? !p&&v.step<6 :
    !!p&&p.itemId===cup&&p.name==='吉尼斯纪念奖杯'&&typeof p.held==='boolean'&&typeof p.full==='boolean';
}
function progress(v,now){
  const {goals,progress:p,step,openThrough,series:s}=v;
  if(!p||!goals||!count(openThrough)||openThrough<1||openThrough>tasks.length||!count(step)||step>openThrough+(openThrough===5?2:1))return false;
  if(!v.version!==!step)return false;
  for(const [i,{key,goal}]of tasks.entries()){
    if(goals[key]!==goal||!count(p[key])||i+1>step&&p[key]!==0||(i+1<step)!==(p[key]>=goal))return false;
    if(i>=2&&p[key]>goal)return false;
  }
  if(p.jump>1200||p.jump%50!==0)return false;
  if(s===null)return p.zuma===0;
  return !!s&&step>=2&&station(s.level)&&count(s.score)&&count(s.sum)&&s.sum>=s.score&&s.sum<=p.zuma&&
    (s.level!==1||s.score===s.sum)&&typeof s.won==='boolean'&&count(s.at)&&s.at<=now;
}
export function valid(data,actor,old,body,order){
  const {serverTime:now,record:v,receipt:r}=data||{};
  if(!v||!actor||v.account!==actor.account||v.scene!=='2'||actor.scene!=='2'||v.server!==actor.server||
     !count(now)||!count(v.version)||typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||
     !progress(v,now)||!Array.isArray(v.history)||!earned(v,v.history)||!v.history.every(h=>receipt(h,v,now)))return false;
  if(old&&(old.version>v.version||old.step>v.step||tasks.some(t=>old.progress[t.key]>v.progress[t.key])||
     old.history.some((x,i)=>!same(x,v.history[i]))))return false;
  if(!body)return !r;
  if(!saved(order,actor.account)||body.requestId!==order.requestId||!receipt(r,v,now)||
     r.requestId!==body.requestId||r.action!==order.action||r.server!==order.server||!v.history.some(x=>same(r,x)))return false;
  if(r.action==='claim'){
    const p=data.profile;
    if(p?.account!==actor.account||p.server!==actor.server||p.scene!=='2'||!count(p.revision)||
        !Array.isArray(p.inventory?.furniture)||p.inventory.furniture.filter(row=>row?.[0]===cup).length!==Number(v.prize.held))return false;
    if(body.action==='check')return data.replayed===true;
    return data.replayed===false&&body.action==='claim'&&old?.step===6&&v.step===7&&
      !old.prize.held&&!old.prize.full&&v.prize.held&&r.server===actor.server&&v.version===old.version+1&&
      body.ticket===old.ticket&&body.confirmed===true&&v.ticket!==body.ticket;
  }
  if(body.action==='check')return data.replayed===true;
  return data.replayed===false&&old?.step===0&&v.step===1&&v.version===1&&r.server===actor.server&&
    body.action==='enroll'&&body.ticket===old.ticket&&body.confirmed===true&&v.ticket!==body.ticket;
}
