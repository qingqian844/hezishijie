import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {ALCHEMY_RULES} from './alchemy-catalog.mjs';

// 第一集 01:16–01:42 和 13:33–14:30。演示用背包、示例余额和地图
// 都不写入角色，只有下面的首次奖励能入账。原地图引导的回执继续有效。
const lessons=new Map([
  ['map',       {targets:['3'],                        coins:200,item:'qingteng',    name:'竹蜻蜓',hat:'rookie'}],
  ['news',      {targets:['3'],                        coins:200,item:'bianbiandou', name:'百变豆'}],
  ['shop',      {targets:['waterball'],                coins:300,item:'spotlight',   name:'聚光灯'}],
  ['inventory', {targets:['rookie'],                   coins:100,item:'bubblegum',   name:'泡泡糖'}],
  ['help',      {targets:['map','hat','chat','farm'],  coins:200,item:'feather',     name:'流星羽毛'}]
]);
const duration=20*60*1000;
function grant(p,{coins,item,name,hat}){
  const quantity=10,{items,caps}=p.inventory;
  const full=()=>{throw new ApiError(409,'LESSON_CAPACITY','背包已满，请整理后再领取奖励。');};
  const stack=items.find(row=>Array.isArray(row)&&row[1]===item);
  if(stack){
    const count=stack[3]===undefined?1:stack[3];
    if(!Number.isSafeInteger(count)||count<1||count>1000000-quantity)full();
    stack[3]=count+quantity;
  }else{
    if(items.length>=ALCHEMY_RULES.maxItems)full();
    items.push([name,item,3,quantity]);
  }
  const prize={coins,item,quantity};
  if(hat){
    prize.hat=hat;
    if(!caps.some(row=>row[0]===hat)){
      if(caps.length>=10000)full();
      caps.push([hat,'新手专属盒帽',0,'Infinity']);
    }
  }
  p.coins+=coins;
  return prize;
}

export function createNewcomerStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor}){
  db.exec(`CREATE TABLE IF NOT EXISTS handbook_map_lessons(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    ticket TEXT NOT NULL, started_at INTEGER NOT NULL, completed_at INTEGER
  ) STRICT;
  CREATE TABLE IF NOT EXISTS handbook_practice_lessons(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    lesson TEXT NOT NULL, ticket TEXT NOT NULL, started_at INTEGER NOT NULL, completed_at INTEGER,
    PRIMARY KEY(account,lesson)
  ) STRICT`);
  function runLesson(account,lesson,{action,ticket,target},{sessionId}={}){
    const rule=lessons.get(lesson),map=lesson==='map';
    if(!rule)throw new ApiError(400,'LESSON_UNKNOWN','请选择新蛋上路的练习。');
    if(action!=='start'&&action!=='finish'||(action==='start'&&(ticket!==undefined||target!==undefined))||
      (action==='finish'&&(!rule.targets.includes(target)||typeof ticket!=='string'||ticket.length!==36))){
      throw new ApiError(400,'LESSON_ROUTE',map?'请先从中央车站选择巴拉布城西。':'请按顺序完成本次引导。');
    }
    return transaction(()=>{
      const p=requireProfile(account),live=sessionId&&getLiveActor(account,{sessionId});
      if(!live||live.server!==p.server||live.scene!==p.scene||p.scene==='dada')
        throw new ApiError(409,'LESSON_LOCATION','请等场景连接成功、下船后再试。');
      const time=now();
      const row=map?one('SELECT * FROM handbook_map_lessons WHERE account=?',account):
        one('SELECT * FROM handbook_practice_lessons WHERE account=? AND lesson=?',account,lesson);
      // A pending attempt can be resumed. A completed receipt, not the number
      // of remaining props or the client view of a stamp, prevents repeat grants.
      if(action==='start'){
        if(row?.completed_at!=null)return {profile:p,completed:true};
        if(row&&row.started_at+duration>time)return {ticket:row.ticket};
        const id=randomUUID();
        if(map)run(`INSERT INTO handbook_map_lessons(account,ticket,started_at) VALUES(?,?,?)
          ON CONFLICT(account) DO UPDATE SET ticket=excluded.ticket, started_at=excluded.started_at`,account,id,time);
        else run(`INSERT INTO handbook_practice_lessons(account,lesson,ticket,started_at) VALUES(?,?,?,?)
          ON CONFLICT(account,lesson) DO UPDATE SET ticket=excluded.ticket, started_at=excluded.started_at`,account,lesson,id,time);
        return {ticket:id};
      }
      if(!row||row.ticket!==ticket)throw new ApiError(409,'LESSON_SESSION','请重新开始本次引导。');
      if(row.completed_at!=null)return {profile:p,completed:true,replayed:true};
      if(time>=row.started_at+duration)throw new ApiError(409,'LESSON_EXPIRED','本次引导超时，重新开始就能领取。');
      const prize=grant(p,rule);
      if(map){
        p.handbookMapCompleted=true;
        run('UPDATE handbook_map_lessons SET completed_at=? WHERE account=?',time,account);
      }else{
        const done=Array.isArray(p.handbookPracticed)?p.handbookPracticed:[];
        p.handbookPracticed=[...lessons.keys()].filter(id=>id!=='map'&&(id===lesson||done.includes(id)));
        run('UPDATE handbook_practice_lessons SET completed_at=? WHERE account=? AND lesson=?',time,account,lesson);
      }
      persist(p);
      return {profile:p,completed:true,prize};
    });
  }
  function handbookMap(account,body,options){return runLesson(account,'map',body,options);}
  function handbookPractice(account,body,options){
    const {lesson}=body;
    if(lesson==='map')throw new ApiError(400,'LESSON_UNKNOWN','请从换场景入口开始。');
    return {lesson,...runLesson(account,lesson,body,options)};
  }
  return {handbookMap,handbookPractice};
}
