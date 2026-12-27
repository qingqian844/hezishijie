import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {questionSheet} from './weekend-sessions.mjs';

// 推推 20120730085526 存档仅证实珊珊在 12 站咖啡馆一楼 13:20 主持有奖猜人物。
// 以下为本机新题。题号与选项顺序对应已交的答卷，后续新节目应另开一卷。
const cards=[
  // config.xml:652–655，珊瑚 12040
  ['想打开鱼头骨的贝壳，谁会送你珊瑚？',['伊妹妹','抱抱兔','阿瓜'],1,
   '名字开头两个字，像是要给朋友一个拥抱。','城西咖啡馆的抱抱兔送的珊瑚，正好能打开这只贝壳。'],
  // config.xml:155，公民任务 1026.xml:24,57 和 1027.xml:23
  ['邮局的包裹堆成山，谁忙得想买一台自动分拣机？',['伊妹妹','克拉妈妈','食神奶奶'],0,
   '她还会告诉你，给朋友寄信时可以捎上道具。','伊妹妹忙着分包裹，打算去蚂蚁商城买台自动分拣机。'],
  // config.xml:138，game_101
  ['热腾腾的包子来了！你要帮哪位师傅接包子？',['七大大','食神奶奶','包一笼'],2,
   '把“一笼包子”里的前三个字换个顺序试试。','包一笼师傅做的包子很美味，小盒子可以帮忙接包子。'],
  // config.xml:150，game_501
  ['一个人玩太寂寞了，谁正等着你一起跳绳？',['烦不怕','阿瓜','路易88'],1,
   '西瓜、南瓜，猜猜哪个字也在这位朋友的名字里。','阿瓜想找个伴儿，一起跳绳就不寂寞啦。'],
  // 公民任务 1046.xml:5,18,24 和 1040.xml:4–5
  ['谁爱逛跳蚤市场，常把淘来的好东西送给朋友？',['抱抱兔','包一笼','克拉妈妈'],2,
   '小盒子们亲切地叫她妈妈。','克拉妈妈是淘货高手。她说市场里有魔法道具、宝石和杂货。'],
  // config.xml:660–662，沙车飞轮 12048、补丁彩袜 12049、仙人刺球 12050
  ['在绿洲打风沙怪捡到沙车飞轮，带去火焰山能卖给谁？',['七大大','路易88','烦不怕'],0,
   '名字里有个数，比六多一。','七大大收沙车飞轮，也收补丁彩袜和仙人刺球。']
];
for(const [,options] of cards)Object.freeze(options);

const fields=['owner','scene','server','turn','question','choice','ticket','requestId','confirmed'];
const id=/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const index=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(key,message,status=409)=>{throw new ApiError(status,'COFFEE_QUIZ_'+key,message);};
const invalid=()=>fail('DATA','答卷记录不完整，请核对后再试。');
function valid(b){
  return b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===fields.length&&
    fields.every(k=>Object.hasOwn(b,k))&&typeof b.owner==='string'&&/^[1-9]\d{6}$/.test(b.owner)&&
    b.scene==='coffee'&&index(b.server)&&b.server>0&&b.server<=120&&index(b.turn)&&b.turn<18&&
    index(b.question)&&b.question<cards.length&&index(b.choice)&&b.choice<3&&b.confirmed===true&&
    typeof b.ticket==='string'&&/^[a-f0-9]{32}$/.test(b.ticket)&&typeof b.requestId==='string'&&id.test(b.requestId);
}
const key=r=>r.requestId.replaceAll('-','');

export function createCoffeeQuiz({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining}){
  // 原单本身就是作答记录。每题的每个选项只试一次，至多保留十八行。
  db.exec(`CREATE TABLE IF NOT EXISTS coffee_quiz_answers(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),
    turn INTEGER NOT NULL CHECK(turn BETWEEN 0 AND 17),
    question INTEGER NOT NULL CHECK(question BETWEEN 0 AND 5),
    choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 2),
    ticket TEXT NOT NULL,request_id TEXT NOT NULL,at INTEGER NOT NULL CHECK(at>=0),
    PRIMARY KEY(account,turn),UNIQUE(account,question,choice)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS coffee_quiz_order ON coffee_quiz_answers(account,replace(request_id,'-',''));`);
  const history=db.prepare(`SELECT server,turn,question,choice,ticket,request_id AS requestId,at
    FROM coffee_quiz_answers WHERE account=? ORDER BY turn`);
  const save=db.prepare('INSERT INTO coffee_quiz_answers(account,server,turn,question,choice,ticket,request_id,at) VALUES(?,?,?,?,?,?,?,?)');

  function view(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.account!==account||p.scene!=='coffee'||live.scene!==p.scene||live.server!==p.server||
       p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null)
      fail('ROOM','请到咖啡馆一楼，等站台同步后再打开。');
    const {scene,server}=p;
    const rows=history.all(account).map(({at,...row})=>{
      const order={owner:account,scene,...row,confirmed:true};
      if(!valid(order)||!index(at))invalid();
      return {...order,at};
    });
    let sheet;
    try{sheet=questionSheet({cards},rows);}
    catch(e){if(e.code==='WEEKEND_DATA')invalid();throw e;}
    const ticket=sheet.next===null?null:createHash('sha256').update(JSON.stringify(
      ['coffee-quiz-v1',account,ctx.sessionId,server,scene,sheet.turn,sheet.next])).digest('hex').slice(0,32);
    return {account,scene,server,...sheet,ticket};
  }

  function answerCoffeeQuiz(account,b,ctx){
    if(!valid(b))fail('FORM','请核对这道题的题号、选择和确认单。',400);
    if(b.owner!==account)fail('ROOM','请用本人账号查看答卷。');
    return transaction(()=>{
      const quiz=view(account,ctx),old=quiz.done.find(r=>key(r)===key(b));
      // 本人重登或换站后可以查旧回单，但不得转用旧票提交新答卷。
      if(old){
        if(fields.some(k=>old[k]!==b[k]))fail('CONFLICT','这张确认单已用于另一笔回答，请核对原答卷。');
        return {quiz,receipt:old,replayed:true};
      }
      if(quiz.server!==b.server)fail('ROOM','站台已变化，请重读答卷。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再回答。',503);
      if(quiz.next===null)fail('END','六位人物都猜对啦，可以回看答卷。');
      if(quiz.turn!==b.turn||quiz.next!==b.question||quiz.ticket!==b.ticket)
        fail('STALE','题目或登录状态已变化，请重新查看。');
      if(quiz.note[b.question].tries.includes(b.choice))fail('REPEAT','这个人选已经试过了，换一个吧。');
      save.run(account,b.server,b.turn,b.question,b.choice,b.ticket,b.requestId,now());
      const fresh=view(account,ctx);
      return {quiz:fresh,receipt:fresh.done[b.turn],replayed:false};
    });
  }
  return {getCoffeeQuiz:(account,ctx)=>({quiz:view(account,ctx)}),answerCoffeeQuiz};
}
