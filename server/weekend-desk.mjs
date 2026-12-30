// 盒报 75（12 月 8–9 日两场下午活动）。主持人沿用十一月同一人，另记当期写法。
// 盒报 51 的德智体三球和限时收获翻倍可互证。以下题目、提示、雪山留印均为本机新编。
// 保存过的期次和题序不可替换。新期另用 issue 与 slot，不拿旧房间号当期号。
import {ApiError} from './auth.mjs';
import {weekends} from './weekend-cards.mjs';
import {questionSheet} from './weekend-sessions.mjs';

const issue='75';
const cards=[
 {slot:'active',scene:'1',place:'中央车站',station:6,time:'2012 年 12 月 8 日 14:00',
  host:weekends.find(w=>w.scene==='5').host,byline:'姗姗',title:'活跃度up up up',
  cards:[
   ['盒报里的三个魔力球各代表什么？',['风、雨、雪','德、智、体','金、银、铜'],1,
    '想想「三好学生」。','盒报说集满德、智、体三个球，就有一段收获翻倍的时间。'],
   ['车站小狗摇摇尾巴。给它挠痒痒，哪颗球会亮一格？',['德','智','体'],0,
    '照顾小动物是暖心事。','本机按动作分组。成功给小狗挠痒痒，没满的德球会加一点。'],
   ['还是这只小狗，换个做法，让智球亮一格吧。',['挠痒痒','逗一下','提问'],2,
    '动动脑筋，想知道就开口问。','成功提问能积智。涂鸦也能积智，两种玩法都能在车站试。'],
   ['轮到体球了。这次去车站垃圾箱选哪个动作？',['翻找','清理','查看'],0,
    '要伸手翻一翻。','本机翻找积体，清理积德，查看积智。一次取材只记一种。'],
   ['本机三个球都满了，怎样决定什么时候开始双倍？',['再答一题','在公民状态里确认开启','换到另一站'],1,
    '可以先看「德智体」的说明。','在公民状态里点德智体，检查取材次数和背包余位，再确认开启。'],
   ['双倍时间里，成功取到一份材料，背包得留几个空位？',['一个','不用空位','两个'],2,
    '数一数，原来一份，再添一份。','本机只翻倍取材。两份材料要留两个空位，答题本身不会积球。']
  ]},
 {slot:'winter',scene:'book',place:'盒子书屋',station:2,time:'2012 年 12 月 9 日 14:00',
  host:weekends.find(w=>w.scene==='4').host,byline:'点点',title:'冬季旅游景点面面观',
  cards:[
   ['照片里，彩灯透过一座座冰雕。要去有名的冰雪大世界，车票选哪一站？',['三亚','广州','哈尔滨'],2,
    '目的地在黑龙江。','哈尔滨的冰雪大世界以冰雕和雪雕出名，夜晚还能看见彩灯映着冰墙。'],
   ['打开第二张照片，松花江畔的枝头像开了白花。吉林这道冬景叫什么？',['雾凇','晚霞','海市蜃楼'],0,
    '雾气遇冷，在枝条上结了冰。','吉林雾凇像一层白绒挂满树枝，和地上的积雪不同。'],
   ['小伙伴想看冬日海岸的椰树和沙滩。哪张明信片寄自海南？',['吉林雾凇','三亚海湾','哈尔滨冰灯'],1,
    '找找热带海边的风景。','从北方的冰城一路往南，冬天的三亚依然能看到海边的椰树。'],
   ['翻出盒子世界的地图，哪个景点听上去像一份冰凉甜点？',['火焰山','昆塔山洞','冰淇淋雪山'],2,
    '用小勺挖一球，甜甜凉凉的。','本机游记选了冰淇淋雪山作终点，答完可去雪山留一枚纪念印。'],
   ['在盒子世界里，去哪儿找通往冰淇淋雪山的路口？',['盒子书屋','BOX乐园','干巴巴湿地'],1,
    '先去有游戏大厅的乐园。','从 BOX 乐园能走到冰淇淋雪山。记下这条路，就能自己再来。'],
   ['给雪山游记配个标题。山上能体验哪种游戏？',['雪山挖宝','分拣包裹','赛特魔球'],0,
    '用工具挖一挖，看看雪下有什么。','雪山上可以挖宝。游记盖印和挖宝各玩各的，盖印不需要开局。']
  ]}
];

const nat=v=>Number.isSafeInteger(v)&&v>=0;
const order=/^(?:[0-9a-f]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const common=['action','issue','owner','scene','server','requestId'];
const answer=[...common,'turn','question','choice'];
const fail=(code,message,status=409)=>{throw new ApiError(status,'WEEKEND_DESK_'+code,message);};
function parse(b){
  const fields=b?.action==='answer'?answer:common;
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==fields.length||
    !fields.every(k=>Object.hasOwn(b,k))||b.issue!==issue||typeof b.owner!=='string'||!b.owner||
    !nat(b.server)||!b.server||typeof b.requestId!=='string'||!order.test(b.requestId)||
    !(b.action==='stamp'&&b.scene==='snowMount'||b.action==='answer'&&cards.some(e=>e.scene===b.scene)&&
      nat(b.turn)&&nat(b.question)&&nat(b.choice)&&b.choice<3))
    fail('FORM','请从这期周末活动选择。',400);
  return b;
}

export function createWeekendDesk({db,transaction,getLiveActor,requireProfile,now,isDeploymentDraining,citizenActivity}){
  db.exec(`CREATE TABLE IF NOT EXISTS weekend_desk(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    issue TEXT NOT NULL,slot TEXT NOT NULL,scene TEXT NOT NULL,server INTEGER NOT NULL CHECK(server>0),
    turn INTEGER NOT NULL CHECK(turn>=0),question INTEGER CHECK(question>=0),choice INTEGER CHECK(choice BETWEEN 0 AND 2),
    request_id TEXT NOT NULL,at INTEGER NOT NULL,
    CHECK ((slot='snow' AND turn=0 AND question IS NULL AND choice IS NULL) OR
           (slot!='snow' AND question IS NOT NULL AND choice IS NOT NULL)),
    PRIMARY KEY(account,issue,slot,turn), UNIQUE(account,issue,slot,question,choice)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS weekend_desk_id ON weekend_desk(account,replace(request_id,'-',''));`);
  const history=db.prepare(`SELECT issue,slot,scene,server,turn,question,choice,request_id AS requestId,at
    FROM weekend_desk WHERE account=? AND issue=? AND slot=? ORDER BY turn`);
  const lookup=db.prepare("SELECT * FROM weekend_desk WHERE account=? AND replace(request_id,'-','')=?");
  const insert=db.prepare(`INSERT INTO weekend_desk(account,issue,slot,scene,server,turn,question,choice,request_id,at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`);
  function player(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||!['square','1','book','snowMount'].includes(p.scene)||live.scene!==p.scene||live.server!==p.server||
       live.owner||live.teamId!=null||p.visitOwner||p.visitTeamId!=null)
      fail('ROOM','请等广场、车站、书屋或雪山连好再看。');
    return p;
  }
  function view(p){
    const {account,server,scene}=p;
    const rounds=cards.map(event=>{
      const rows=history.all(account,issue,event.slot);
      if(rows.some(r=>r.scene!==event.scene||r.server!==event.station))fail('DATA','原场次与记录不符。');
      return questionSheet(event,rows);
    });
    const current=rounds.find(r=>r.scene===scene&&r.station===server)||null;
    const program=rounds.map(({note,done,next,turn,...entry})=>entry);
    const stamp=history.get(account,issue,'snow')||null;
    if(stamp&&(stamp.scene!=='snowMount'||stamp.server!==2||rounds[1].next!==null))fail('DATA','游记还没有核对好。');
    let activity=null;
    if(current?.slot==='active'){
      const {daily,active,ready}=citizenActivity.read(p,now());
      activity={daily,active,ready};
    }
    return {account,server,scene,issue,current,program,activity,stamp};
  }
  function weekendDeskAction(account,body,ctx){
    const b=parse(body);
    return transaction(()=>{
      const p=player(account,ctx);
      if(p.account!==b.owner||p.scene!==b.scene||p.server!==b.server)
        fail('ROOM','账号、场景或站台变了，请重看日程。');
      const desk=view(p),stamp=b.action==='stamp',c=desk.current;
      if(stamp?p.server!==2:!c)fail('ROOM','请到日程上的站台和场地再试。');
      const slot=stamp?'snow':c.slot;
      const old=lookup.get(account,b.requestId.replaceAll('-',''));
      if(old){
        if(old.request_id!==b.requestId||old.issue!==issue||old.slot!==slot||old.scene!==b.scene||
          old.server!==b.server||old.turn!==(b.turn??0)||old.question!==(b.question??null)||old.choice!==(b.choice??null))
          fail('CONFLICT','这份记录与刚才的操作不一致。');
        return {desk,receipt:stamp?desk.stamp:c.done[b.turn],replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
      if(stamp){
        if(desk.program[1].solved!==desk.program[1].total)fail('BOOK','先答完书屋的六道题。');
        if(desk.stamp)fail('END','雪山游记已经盖过章了。');
      }else{
        if(c.next===null)fail('END','这一场已经答完啦。');
        if(c.next!==b.question||c.turn!==b.turn)fail('STALE','题号有变化，请重读答卷。');
        if(c.note[c.next].tries.includes(b.choice))fail('REPEAT','这个选项已经试过了。');
      }
      insert.run(account,issue,slot,p.scene,p.server,b.turn??0,b.question??null,b.choice??null,b.requestId,now());
      const fresh=view(p);
      return {desk:fresh,receipt:stamp?fresh.stamp:fresh.current.done[b.turn],replayed:false};
    });
  }
  return {getWeekendDesk:(account,ctx)=>({desk:view(player(account,ctx))}),weekendDeskAction};
}
