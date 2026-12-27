import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {questionSheet} from './weekend-sessions.mjs';

// 2012-06-02 珊珊的 33 站绿洲活动，15 点。原题和奖品不详。
// 交接包 config.xml:410–414 标绝版盒帽，294 标绝版装备。题目按现有图样重写。
// 既有答卷按题号与选项下标回顾，勿交换顺序。
const deck=[
 ['10161','hat','圆顶上爬着几道深绿色弯纹，这顶盒帽叫什么？',
  ['荷叶伞','冰凉西瓜','冰凉企鹅'],1,'看顶上卷起来的小瓜蒂。','浅绿的圆顶配深绿的瓜纹，连瓜蒂也留下了。'],
 ['10162','hat','边沿像一圈小波浪，哪顶盒帽能把阳光挡住？',
  ['冰凉西瓜','白花花','荷叶伞'],2,'小青蛙在池塘里常把它当小船。','碧绿的叶片摊得很宽，叶脉从中间伸向伞边。'],
 ['10160','hat','黑色小翅膀往两边一张，猜猜这顶盒帽的名字。',
  ['冰凉企鹅','长鼻子大象','冰冰凉'],0,'这位小伙伴的翅膀适合在水里划。','白眼圈下有一张黄色小嘴，两边还伸出了黑翅膀。'],
 ['10159','hat','浅蓝色的方块也长了小眼睛。它是哪顶盒帽？',
  ['冰凉企鹅','冰凉西瓜','冰冰凉'],2,'放进热水里，棱角就会慢慢消失。','圆角方冰上有白色的反光，下面两点深蓝就是眼睛。'],
 ['10163','hat','额心开着一朵粉花，哪顶盒帽还藏着一根喷水管？',
  ['白花花','长鼻子大象','冰凉企鹅'],1,'那根能喷水的管子也能卷起食物。','两只大耳朵夹着长长的鼻子，鼻梁上还有一道道横纹。'],
 ['10030','equipment','加一题金字塔拍卖会的绝版装备，认得这张金色面罩吗？',
  ['图坦卡门N世面罩','猫头鹰面罩','骷髅发套'],0,'名字里藏着一位古埃及法老。','额前的蓝宝石和两侧的蓝金纹路最醒目。档案将它列作绝版装备。']
];
const cards=deck.map(([,,text,options,answer,hint,why])=>[text,Object.freeze(options),answer,hint,why]);
const fields=['owner','scene','server','turn','question','choice','ticket','requestId','confirmed'];
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const index=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<max;
const errors={
 FORM:'请核对图谜题号和选项。',ROOM:'请回到绿洲，等站台同步后再猜。',
 STALE:'答卷、站台或入场记录已变化，请重读这道题。',REPEAT:'这一项已经猜过了，换一个试试。',
 CONFLICT:'这张确认单已用于另一笔回答。',END:'六题都猜对啦，来回看纪念答卷吧。',
 DATA:'绿洲图谜答卷有缺失，请先核对。',PAUSE:'正在更新，稍后再猜吧。'
};
const fail=(key,status=409)=>{throw new ApiError(status,'OASIS_HAT_'+key,errors[key]);};
const key=b=>b.requestId.replaceAll('-','');
const valid=b=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===fields.length&&fields.every(k=>Object.hasOwn(b,k))&&
 typeof b.owner==='string'&&/^[1-9]\d{6}$/.test(b.owner)&&b.scene==='oasis'&&index(b.server,121)&&b.server>0&&
 index(b.turn,18)&&index(b.question,6)&&index(b.choice,3)&&hex(b.ticket)&&(uuid(b.requestId)||hex(b.requestId))&&b.confirmed===true;

export function createOasisHatQuiz({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining}){
 // Keep this six-picture souvenir independent of the coffee and weekend answer books.
 db.exec(`CREATE TABLE IF NOT EXISTS oasis_hat_answers(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  turn INTEGER NOT NULL CHECK(turn BETWEEN 0 AND 17),question INTEGER NOT NULL CHECK(question BETWEEN 0 AND 5),
  choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 2),server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),
  ticket TEXT NOT NULL,request_id TEXT NOT NULL,at INTEGER NOT NULL CHECK(at>=0),
  PRIMARY KEY(account,turn),UNIQUE(account,question,choice)
 ) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS oasis_hat_order ON oasis_hat_answers(account,replace(request_id,'-',''));`);
 const answers=db.prepare('SELECT server,turn,question,choice,ticket,request_id AS requestId,at FROM oasis_hat_answers WHERE account=? ORDER BY turn');
 const save=db.prepare('INSERT INTO oasis_hat_answers(account,turn,question,choice,server,ticket,request_id,at) VALUES(?,?,?,?,?,?,?,?)');
 function view(account,ctx){
  const {scene,server,visitOwner,visitTeamId,account:owner}=requireProfile(account);
  const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId,oasis:true});
  if(!live||live.online===false||live.authenticated===false||!uuid(live.oasisVisit)||live.sessionId!=null&&live.sessionId!==ctx.sessionId||
     live.account!=null&&live.account!==account||owner!==account||scene!=='oasis'||live.scene!==scene||live.server!==server||
     visitOwner||live.owner||visitTeamId!=null||live.teamId!=null)fail('ROOM');
  const rows=answers.all(account).map(({at,...row})=>{
   const b={owner,scene,...row,confirmed:true};
   if(!valid(b)||!Number.isSafeInteger(at)||at<0)fail('DATA');
   return {...b,at};
  });
  let sheet;
  try{sheet=questionSheet({cards},rows);}catch(e){if(e.code==='WEEKEND_DATA')fail('DATA');throw e;}
  sheet.note=sheet.note.map((n,i)=>n&&{...n,itemId:deck[i][0],kind:deck[i][1]});
  const ticket=sheet.next===null?null:createHash('sha256').update(JSON.stringify(
   ['oasis-hat-quiz-v1',account,ctx.sessionId,live.oasisVisit,server,sheet.turn,sheet.next])).digest('hex').slice(0,32);
  return {account,scene,server,...sheet,ticket};
 }
 function answerOasisHatQuiz(account,b,ctx){
  if(!valid(b))fail('FORM',400);
  if(b.owner!==account)fail('ROOM');
  return transaction(()=>{
   const quiz=view(account,ctx),old=quiz.done.find(r=>key(r)===key(b));
   if(old){
    if(fields.some(k=>old[k]!==b[k]))fail('CONFLICT');
    return {quiz,receipt:old,replayed:true};
   }
   if(b.server!==quiz.server)fail('ROOM');
   if(isDeploymentDraining?.())fail('PAUSE',503);
   if(quiz.next===null)fail('END');
   if(quiz.next!==b.question||quiz.turn!==b.turn||quiz.ticket!==b.ticket)fail('STALE');
   if(quiz.note[b.question].tries.includes(b.choice))fail('REPEAT');
   save.run(account,b.turn,b.question,b.choice,b.server,b.ticket,b.requestId,now());
   const fresh=view(account,ctx);
   return {quiz:fresh,receipt:fresh.done[b.turn],replayed:false};
  });
 }
 return {getOasisHatQuiz:(a,c)=>({quiz:view(a,c)}),answerOasisHatQuiz};
}
