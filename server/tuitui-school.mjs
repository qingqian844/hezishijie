// 2012 年盒子推推原公告 44448、45922、46522。短句为本机原创，只有原样使用才直接上墙。
// 题期和奖品按公告。每天能留多少条、同分先到、名额够用时自动出榜是本机重温规则。
import {ApiError} from './auth.mjs';
import {magicItem,magicCount,addMagicStack} from './magic-catalog.mjs';

const day=86400000;
const specs=new Map([
  ['term',{month:8,date:23,days:7,title:'新学期想对自己说……',limit:1,examples:[
    '每天给自己留十分钟读故事。','遇到不会的题，举手问一问。','试试把今天的收获画下来。',
    '下课约朋友一起跳绳。','明天的书包，今晚就收好。','每天学会写一个新字。','开学了，先跟同桌打个招呼。'
  ]}],
  ['firstnet',{month:9,date:13,days:7,title:'分享你的第一次上网',limit:3,examples:[
    '第一次上网，我找到了星星的名字。','第一次打字，只会用一根手指。','我和家人一起查了去公园的路线。',
    '我给远方的朋友发了第一封邮件。','我在网上听到了鲸鱼的叫声。','我点开地图，找到了家乡的那条河。',
    '第一次进盒子世界，我在广场上转了三圈。'
  ]}],
  ['fun',{month:9,date:20,days:7,title:'关于新学期的趣事',limit:1,examples:[
    '我四处找铅笔，同桌指了指我的耳朵。','老师说开卷，风先替我们翻了三页。','铃声响了，小猫也排到队尾做早操。',
    '我把书包里的小闹钟一起带去上课了。'
  ]}]
]);
export const schoolEditions=[...specs].map(([id,{month,date,days,title}])=>[id,{month,date,days,title}]);
export const schoolTopic=topic=>specs.has(topic);
const fail=(code,message)=>{throw new ApiError(409,'AUTUMN_'+code,message);};

export function checkSchoolPost(topic,mine,rejected,text,time,sameDay,ideaKey){
  if(topic==='term'&&rejected)fail('INELIGIBLE','这期已有违规寄语，请下期再参加。');
  const {limit,examples}=specs.get(topic);
  if(mine.filter(e=>topic==='fun'||sameDay(e.submitted,time)).length>=limit)
    fail('LIMIT',topic==='fun'?'本期可留一件趣事，修改前请先撤回。':'今天已留满 '+limit+' 条推推，修改前请先撤回。');
  if(mine.some(e=>ideaKey(e.text)===ideaKey(text)))fail('DUPLICATE','已经说过这句话了，试着写点新内容吧。');
  return examples.includes(text);
}

// Each edition starts at Beijing midnight. Ignore multiple posts on the same day.
function streak(entries,period){
  let best=0,run=0,prev=-2;
  const days=new Set(entries.map(e=>Math.floor((e.submitted-period)/day)));
  for(const d of [...days].sort((a,b)=>a-b)){
    if(d<0||d>=7)fail('DATE','投稿时间不在本期。');
    run=d===prev+1?run+1:1;
    prev=d;best=Math.max(best,run);
  }
  return best;
}

function board(db,topic,period){
  const entries=db.prepare(`SELECT a.id,a.number,p.submitted,p.state,p.rowid seq
    FROM autumn_authors a JOIN autumn_posts p ON a.id=p.author
    WHERE a.topic=? AND a.period=? AND p.state IN ('pending','approved','rejected')
    ORDER BY p.submitted,p.rowid`).all(topic,period);
  if(entries.some(e=>e.state==='pending'))return {status:'review'};
  const banned=new Set(topic==='term'?entries.filter(e=>e.state==='rejected').map(e=>e.id):[]);
  const authors=new Map();
  for(const e of entries){
    if(e.state!=='approved'||banned.has(e.id))continue;
    const author=authors.get(e.number)??{id:e.id,number:e.number,posts:[]};
    author.posts.push(e);author.last=e.submitted;author.seq=e.seq;
    authors.set(e.number,author);
  }
  if(!authors.size)return {status:'empty'};
  let candidates=[...authors.values()];
  if(topic==='term')candidates=candidates.filter(a=>streak(a.posts,period)>=5);
  if(topic==='firstnet'){
    candidates.sort((a,b)=>b.posts.length-a.posts.length||a.last-b.last||a.seq-b.seq);
    candidates=candidates.slice(0,1);
  }
  const seats=Math.min(topic==='term'?5:1,candidates.length);
  return {authors,candidates:candidates.map(a=>a.number),seats,status:seats<candidates.length?'jury':'ready'};
}

export function schoolView(db,topic,period,end,time,author,final,entries,rejected){
  const {title,limit,examples}=specs.get(topic);
  const approved=entries.filter(e=>e.state==='approved'),excluded=topic==='term'&&rejected>0;
  let status='open';
  if(final)status='published';
  else if(time>=end){
    if(excluded||!author||!entries.length)status='absent';
    else status=board(db,topic,period).status;
  }
  return {title,limit,examples,status,excluded,streak:streak(approved,period)};
}

export function schoolWinners(topic,data){
  if(!Array.isArray(data)||(topic==='term'?data.length>5:data.length!==1)||
     !data.every(x=>Number.isSafeInteger(x)&&x>0)||new Set(data).size!==data.length)
    fail('PRIZE','请重新核对开学季名单。');
  return {winners:data};
}

const hats={
  firstnet:{id:'10241',name:'可爱小红帽',aliases:['10241'],coins:500},
  fun:{id:'10107',name:'薄荷帽',aliases:['10107','bohemao'],coins:300}
};
function prizeFor(topic,winner){
  if(topic==='term')return {kind:'term',wands:10,bombs:winner?10:0};
  return winner?{kind:'hat',id:hats[topic].id}:{kind:'coins',coins:hats[topic].coins};
}

// Called inside the caller's transaction. The in-game button supplies only
// the caller's own number. Only the local review command can judge a tie
// for limited editorial places. No simulated posts or authors are added.
export function publishSchool(db,round,time,{number,choice}={}){
  const {topic,start:period,end}=round;
  if(!schoolTopic(topic)||time<end)fail('OPEN','本轮未结束。');
  if(db.prepare('SELECT 1 FROM autumn_finals WHERE topic=? AND period=?').get(topic,period))
    fail('FINAL','本轮已经公布。');
  const {authors,candidates,seats,status}=board(db,topic,period);
  if(status==='review')fail('REVIEW','请先审完本轮所有投稿。');
  if(status==='empty')fail('EMPTY','本轮没有合格的投稿。');
  if(number!==undefined&&(!authors.has(number)||choice!==undefined))fail('EMPTY','请用参加本期的角色查看结果。');
  if(topic==='firstnet'&&choice!==undefined)fail('AUTO','第一次上网按投稿数统计，不指定获奖者。');
  let winners=candidates;
  if(choice!==undefined){
    if(typeof choice!=='string'||!/^[1-9]\d*(?:,[1-9]\d*){0,4}$/.test(choice))
      fail('CHOICE','请用半角逗号隔开入选的作者编号。');
    winners=choice.split(',').map(Number);
    if(winners.length!==seats||new Set(winners).size!==seats||winners.some(n=>!candidates.includes(n)))
      fail('CHOICE','请从符合条件的作者中选出 '+seats+' 个不同编号。');
  }else if(status==='jury')fail('JURY','请等本机评选结束。');
  const award=db.prepare('INSERT INTO autumn_results(author,total,prize) VALUES(?,?,?)');
  for(const a of authors.values()){
    const prize=prizeFor(topic,winners.includes(a.number));
    award.run(a.id,a.posts.length,JSON.stringify(prize));
  }
  db.prepare('INSERT INTO autumn_finals VALUES(?,?,?,?)').run(topic,period,time,JSON.stringify(winners.sort((a,b)=>a-b)));
  return '已公布「'+specs.get(topic).title+'」结果，共 '+authors.size+' 位参与者，'+winners.length+' 位入选。请在推推中领取。';
}

export function grantSchool(p,topic,prize,winner,reserved){
  const expected=prizeFor(topic,winner);
  if(!prize||Object.keys(prize).length!==Object.keys(expected).length||Object.keys(expected).some(k=>prize[k]!==expected[k]))
    fail('PRIZE','请重新核对开学季奖励。');
  const {items,caps}=p.inventory;
  if(prize.kind==='term'){
    // Source 16046 and 16048 share the shop's actual stacks. Check both on
    // a copy, so running out of space for the second never grants the first.
    const rows=items.map(row=>row.slice()),stacks=[];
    for(const [id,amount] of [['princessWand',prize.wands],['partyBomb',prize.bombs]]){
      if(!amount)continue;
      const before=magicCount(rows,id),item=magicItem(id);
      addMagicStack(rows,item,amount,()=>fail('FULL','请为 '+amount+' 个'+item.name+'留出背包空间。'));
      stacks.push({id,before,after:before+amount});
    }
    p.inventory.items=rows;
    return {changed:true,stacks};
  }
  if(prize.kind==='coins'){
    const before=p.coins;
    if(!Number.isSafeInteger(before)||before<0||before>1_000_000_000-prize.coins)
      fail('BALANCE','请为 '+prize.coins+' 盒币留出余额。');
    p.coins+=prize.coins;
    return {before,after:p.coins,changed:true};
  }
  const {aliases,id,name}=hats[topic];
  if(caps.some(row=>aliases.includes(String(row[0])))||aliases.some(id=>reserved(p.account,id)))return {kept:true,changed:false};
  if(caps.length>=10000)fail('FULL','请为'+name+'留一个盒帽位置。');
  caps.push([id,name,0,'Infinity']);
  return {kept:false,changed:true};
}
