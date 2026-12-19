// 大闹三国的体验任务独立于公民 1044、三人结义和隐卫主线。
// 只保存任务游标、达成标记和领奖回执；任务面板不接收玩家自报的进度。
import {randomInt} from 'node:crypto';
import {charts,sail} from '../public/legacy/canvas/yinwei/straw-rules.mjs';
import {ApiError} from './auth.mjs';
import {ALCHEMY_RULES} from './alchemy-catalog.mjs';
import {magicCount,magicItem,propUnits} from './magic-catalog.mjs';

const steps=[
 {id:1,title:'桃园结义',scene:'ranch',place:'妞妞小庄牧场',npc:'小妞',goal:'发起好友申请，结交两位新朋友。',need:2,
  description:'接取后，点同场盒子的名片或在唛唛查找好友。发出申请、对方同意才计入；旧友重加不算，无需三人结义。',xp:15,coins:50,feathers:5},
 {id:2,title:'义讨董卓',scene:'midao',place:'密道',npc:'铁甲守卫',goal:'与同等级的隐卫完成一场对战。',need:1,
  description:'去道场选同级对手切磋，或与同级好友用当前昆塔装备对战。按开场等级判断，胜负都算，半途退出不算。',xp:20,coins:60,feathers:0},
 {id:3,title:'辕门射戟',scene:'1',place:'中央车站',npc:'烦不怕',goal:'在金字塔内完成一局赛特的魔球。',need:1,
  description:'到吐哈拉沙漠，点石像右边的金色魔方进入金字塔。再点左边的小金字塔，完成一局赛特的魔球，输赢都算。',xp:25,coins:70,feathers:0,game:'zuma',venue:'pyramid'},
 {id:4,title:'草船借箭',scene:'1',place:'中央车站',npc:'烦不怕',goal:'到码头借箭，左右船舷各接十支。',need:1,
  description:'到码头点草船。先看六轮箭数，再决定每一轮由哪一舷接。两舷相差不能超过六支，可撤回重试。',xp:30,coins:80,feathers:10},
 {id:5,title:'巧借东风',scene:'oasis',place:'绿洲',npc:'MOMO',goal:'戴上绿色小卫士，完成一场风沙怪算术战。',need:1,
  description:'每天 18:00 至 19:00，在绿洲找 MOMO 开局。答对扣怪物体力，答错扣自己，胜败都算。帽子在沙漠左侧领。',xp:30,coins:90,feathers:10},
 {id:6,title:'火烧赤壁',after:4,scene:'1',place:'中央车站',npc:'烦不怕',goal:'戴上阵营帽，参与击败一只巨蚊兽。',need:1,
  description:'乘船到海滩，去巨石阵选阵营。火焰山、恐龙岛可召集，土鱼沟还有定时场。用冰弹或火球命中，留在同场直到胜利。',xp:35,coins:90,feathers:20},
 {id:7,title:'水淹七军',scene:'1',place:'中央车站',npc:'烦不怕',goal:'在干巴巴湿地完成一局人工降雨。',need:1,
  description:'到湿地开新局，按 H、H、O 的顺序收集水滴。等三分钟倒计时结束、服务器结算后再离开。不限得分。',xp:35,coins:100,feathers:30,game:'rainmaking',venue:'7'},
 {id:8,title:'败走麦城',scene:'1',place:'中央车站',npc:'烦不怕',goal:'去恐龙丛林完成一局丛林捕鸟。',need:1,
  description:'从城东码头乘哒哒号到海滩，经恐龙岛去恐龙丛林。接取后开新局，潜力谷可选；输赢都要点结算。',xp:40,coins:110,feathers:30}
];
const fail=(code,text,status=409)=>{throw new ApiError(status,'SAGA_'+code,text);};
const find=id=>steps.find(s=>s.id===id);
const fields=['action','stage','expectedRevision','requestId','scene','server'];
export const SAGA_FIELDS=Object.freeze({startSaga:fields,claimSaga:fields,sailSaga:[...fields,'chart','moves']});
export function validateSaga(b){
 if(!find(b.stage)||!Number.isSafeInteger(b.server)||b.server<=0||typeof b.scene!=='string'||b.scene.length>64)
  fail('FIELDS','请选择三国体验任务。',400);
 if(b.action==='sailSaga'&&(b.stage!==4||!sail(b.chart,b.moves)||b.moves.length!==6))
  fail('SAIL','请完成六轮借箭。',400);
}
function feathers(p,n){
 if(!n)return;
 const bag=p.inventory.items,id='feather',row=bag.find(i=>Array.isArray(i)&&i[1]===id);
 if(magicCount(bag,id)+n>1_000_000||row&&!propUnits(row)||!row&&bag.length>=ALCHEMY_RULES.maxItems)
  fail('FULL','道具栏已满，请先给流星羽毛留个位置。');
 if(row)row[3]=propUnits(row)+n;
 else bag.push([magicItem(id).name,id,3,n]);
}
export function createSaga({db,one,run,all,now,getLiveActor,addXp,idle,persist,event,write}){
 db.exec(`CREATE TABLE IF NOT EXISTS kunta_saga(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  stage INTEGER NOT NULL,started_at INTEGER NOT NULL,cursor INTEGER NOT NULL DEFAULT 0,
  achieved INTEGER NOT NULL DEFAULT 0,receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
  PRIMARY KEY(account,stage)) STRICT;
 CREATE TABLE IF NOT EXISTS kunta_saga_starts(
  ticket TEXT PRIMARY KEY REFERENCES reward_tickets(token_hash) ON DELETE CASCADE,
  account TEXT NOT NULL,stage INTEGER NOT NULL,server INTEGER NOT NULL,
  FOREIGN KEY(account,stage) REFERENCES kunta_saga(account,stage) ON DELETE CASCADE) STRICT;
 CREATE INDEX IF NOT EXISTS kunta_saga_starts_account ON kunta_saga_starts(account);
 CREATE TABLE IF NOT EXISTS kunta_saga_rounds(
  account TEXT NOT NULL,stage INTEGER NOT NULL,server INTEGER NOT NULL,scene TEXT NOT NULL,round TEXT NOT NULL,
  PRIMARY KEY(account,stage,scene),
  FOREIGN KEY(account,stage) REFERENCES kunta_saga(account,stage) ON DELETE CASCADE) STRICT;`);
 function friends(a,cursor){
  // 以邀请编号划界，接取前发出的待处理邀请即使发生在同一毫秒也不计入。
  return one(`SELECT COUNT(*) AS n FROM (
   SELECT DISTINCT r.recipient FROM friend_requests r
   WHERE r.sender=? AND r.state='accepted' AND r.id>?
   AND NOT EXISTS (SELECT 1 FROM friend_requests old WHERE old.account_low=r.account_low
     AND old.account_high=r.account_high AND old.state='accepted' AND old.id<r.id)
   LIMIT 2)`,a,cursor).n;
 }
 function view(p,state){
  const saved=new Map(all('SELECT * FROM kunta_saga WHERE account=?',p.account).map(r=>[r.stage,r]));
  const list=steps.map((s,i)=>{
   const row=saved.get(s.id),receipt=row?.receipt?JSON.parse(row.receipt):null;
   const after=s.after??i;
   const available=!!state&&(!after||!!saved.get(after)?.receipt);
   const count=receipt?s.need:!row?0:s.id===1?friends(p.account,row.cursor):row.achieved;
   const status=receipt?'claimed':!available?'locked':!row?'available':count>=s.need?'ready':'active';
   return {...s,after,count,status,receipt,...(s.id===4&&['active','ready'].includes(status)?{chart:row.cursor}:{})};
  });
  return {account:p.account,server:p.server,scene:p.scene,enrolled:!!state,revision:state?.revision??0,steps:list};
 }
 function check(p,b,ctx){
  const live=ctx?.sessionId&&getLiveActor(p.account,{sessionId:ctx.sessionId}),s=find(b.stage);
  const pier=b.action==='sailSaga';
  if(!live||live.server!==p.server||live.scene!==p.scene||p.scene!==(pier?'matou':s.scene)||p.visitOwner||p.visitTeamId||
    b.scene!==p.scene||b.server!==p.server)fail('ROOM',pier?'请在码头连上房间后再借箭。':'请回到'+s.place+'，连接成功后找'+s.npc+'。');
 }
 function act(p,state,b){
  const a=p.account,s=view(p,state).steps.find(step=>step.id===b.stage);
  idle(a);
  if(s.status==='locked')fail('LOCKED','请先完成「'+find(s.after).title+'」并领取奖励。');
  if(s.status==='claimed')fail('DONE','已经领取过这一关的奖励。');
  let result;
  if(b.action==='startSaga'){
   if(s.status!=='available')fail('STARTED','任务已开始。');
   const cursor=s.id===1?one('SELECT coalesce(max(id),0) AS n FROM friend_requests').n:s.id===4?randomInt(charts.length):0;
   run('INSERT INTO kunta_saga(account,stage,started_at,cursor) VALUES(?,?,?,?)',a,s.id,now(),cursor);
   result={message:'已开始「'+s.title+'」'};
  }else if(b.action==='sailSaga'){
   if(s.status!=='active'||s.chart!==b.chart)fail('CHART','请核对码头当前箭阵。');
   if(!sail(s.chart,b.moves).win)fail('UNBALANCED','请保持平衡，两舷各接十支箭。');
   complete(a,4);
   result={message:'借箭成功，回中央车站找烦不怕领奖！'};
  }else{
   if(s.status!=='ready')fail('GOAL','请先完成「'+s.title+'」的任务目标。');
   feathers(p,s.feathers);p.coins+=s.coins;
   const receipt={stage:s.id,xpAdded:addXp(state,s.xp),coins:s.coins,feathers:s.feathers,at:now()};
   persist(p);
   if(!event(a,'saga',String(s.id),receipt)||!run(
    'UPDATE kunta_saga SET receipt=? WHERE account=? AND stage=? AND receipt IS NULL',
    JSON.stringify(receipt),a,s.id).changes)throw Error('Duplicate saga reward');
   result={message:'已领取「'+s.title+'」奖励',sagaReceipt:receipt};
  }
  state.revision++;write(a,state);
  return result;
 }
 function complete(a,id){
  run('UPDATE kunta_saga SET achieved=1 WHERE account=? AND stage=? AND receipt IS NULL AND achieved=0',a,id);
 }
 // 在战斗结算事务中使用开场等级；这一战本身就可能让玩家升级。
 function duel(account,self,other){
  if(Number.isSafeInteger(self)&&self>0&&self===other)complete(account,2);
 }
 function mark(p,game,ticket){
  const stage=steps.find(s=>s.game===game);
  if(!stage||p.scene!==stage.venue||p.visitOwner||p.visitTeamId)return;
  run(`INSERT INTO kunta_saga_starts SELECT ?,account,stage,? FROM kunta_saga
    WHERE account=? AND stage=? AND receipt IS NULL AND achieved=0`,ticket,p.server,p.account,stage.id);
 }
 // 连续在场才算一局；原游戏的钱包结算不在此改变。捕鸟另有可续玩的存盘，不在此清空。
 function depart(account){
  run('DELETE FROM kunta_saga_starts WHERE account=?',account);
 }
 function settled(p,row){
  const s=steps.find(step=>step.game===row.game_id);
  if(!s||p.scene!==s.venue||p.visitOwner||p.visitTeamId)return;
  if(!run('DELETE FROM kunta_saga_starts WHERE ticket=? AND account=? AND stage=? AND server=?',
   row.token_hash,p.account,s.id,p.server).changes)return;
  // 人工降雨的完整局为 180 秒，预留 5 秒给打开游戏时的出票延迟。
  if(s.game==='rainmaking'&&now()-row.started_at<175000)return;
  complete(p.account,s.id);
  return s.id;
 }
 // 由挑战所属的事务调用。算术战和丛林捕鸟在开局、巨蚊兽在命中时登记，结算时按同场同服同局销记。
 // 不接收客户端报来的成绩，也不把普通掉落或世界战当日额度用作任务完成依据。
 function round(account,kind,server,scene,id,finish=false){
  const stage=({wind:5,mosquito:6,bird:8})[kind];
  if(!stage||!id)return false;
  if(!finish){
   return !!run(`INSERT OR REPLACE INTO kunta_saga_rounds
     SELECT account,stage,?,?,? FROM kunta_saga WHERE account=? AND stage=? AND receipt IS NULL AND achieved=0`,
    server,scene,id,account,stage).changes;
  }
  if(!one('SELECT 1 FROM kunta_saga_rounds WHERE account=? AND stage=? AND server=? AND scene=? AND round=?',
   account,stage,server,scene,id))return false;
  complete(account,stage);
  run('DELETE FROM kunta_saga_rounds WHERE account=? AND stage=?',account,stage);
  return true;
 }
 return {view,check,act,duel,mark,settled,depart,round};
}
