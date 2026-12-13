import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {ALCHEMY_RULES} from './alchemy-catalog.mjs';

// 第一集 01:16–01:42。教学地图与真实房间隔离，奖品只由服务器入账。
const prize=Object.freeze({coins:200,item:'qingteng',quantity:10,hat:'rookie'});
const duration=20*60*1000;
const full=()=>{throw new ApiError(409,'LESSON_CAPACITY','背包已满，请整理后再领取奖励。');};

export function createNewcomerStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor}){
  db.exec(`CREATE TABLE IF NOT EXISTS handbook_map_lessons(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    ticket TEXT NOT NULL, started_at INTEGER NOT NULL, completed_at INTEGER
  ) STRICT`);
  function handbookMap(account,{action,ticket,target},{sessionId}={}){
    if(action!=='start'&&action!=='finish'||(action==='start'&&(ticket!==undefined||target!==undefined))||
      (action==='finish'&&(target!=='3'||typeof ticket!=='string'||ticket.length!==36))){
      throw new ApiError(400,'LESSON_ROUTE','请先从中央车站选择巴拉布城西。');
    }
    return transaction(()=>{
      const p=requireProfile(account),live=sessionId&&getLiveActor(account,{sessionId});
      if(!live||live.server!==p.server||live.scene!==p.scene||p.scene==='dada')
        throw new ApiError(409,'LESSON_LOCATION','请等场景连接成功、下船后再试。');
      const time=now();
      const row=one('SELECT * FROM handbook_map_lessons WHERE account=?',account);
      // Reopening, two overlapping tabs and a lost acknowledgement are all safe.
      if(action==='start'){
        if(row?.completed_at!=null)return {profile:p,completed:true};
        if(row&&row.started_at+duration>time)return {ticket:row.ticket};
        const id=randomUUID();
        run(`INSERT INTO handbook_map_lessons(account,ticket,started_at) VALUES(?,?,?)
          ON CONFLICT(account) DO UPDATE SET ticket=excluded.ticket, started_at=excluded.started_at`,account,id,time);
        return {ticket:id};
      }
      if(!row||row.ticket!==ticket)throw new ApiError(409,'LESSON_SESSION','请重新开始换场景引导。');
      if(row.completed_at!=null)return {profile:p,completed:true,replayed:true};
      if(time>=row.started_at+duration)throw new ApiError(409,'LESSON_EXPIRED','本次引导超时，重新开始就能领取。');
      const {items,caps}=p.inventory;
      const item=items.find(row=>row[1]===prize.item);
      if(item){
        const count=item[3]===undefined?1:item[3];
        if(!Number.isSafeInteger(count)||count<1||count>1000000-prize.quantity)full();
        item[3]=count+prize.quantity;
      }else{
        if(items.length>=ALCHEMY_RULES.maxItems)full();
        items.push(['竹蜻蜓',prize.item,3,prize.quantity]);
      }
      if(!caps.some(row=>row[0]===prize.hat)){
        if(caps.length>=10000)full();
        caps.push([prize.hat,'新手专属盒帽',0,'Infinity']);
      }
      p.coins+=prize.coins;
      p.handbookMapCompleted=true;
      persist(p);
      run('UPDATE handbook_map_lessons SET completed_at=? WHERE account=?',time,account);
      return {profile:p,completed:true,prize};
    });
  }
  // These are acknowledgements of the isolated tutorials, not shop, travel
  // or inventory writes. The rewarded map lesson always requires its ticket.
  const lessons=['news','shop','inventory','help'];
  function handbookPractice(account,{lesson},{sessionId}={}){
    if(!lessons.includes(lesson))throw new ApiError(400,'LESSON_UNKNOWN','请选择新蛋上路的练习。');
    return transaction(()=>{
      const p=requireProfile(account),live=sessionId&&getLiveActor(account,{sessionId});
      if(!live||live.server!==p.server||live.scene!==p.scene||p.scene==='dada')
        throw new ApiError(409,'LESSON_LOCATION','请等场景连接成功、下船后再试。');
      const done=Array.isArray(p.handbookPracticed)?p.handbookPracticed:[];
      const replayed=done.includes(lesson);
      if(!replayed){
        p.handbookPracticed=lessons.filter(id=>id===lesson||done.includes(id));
        persist(p);
      }
      return {profile:p,lesson,completed:true,replayed};
    });
  }
  return {handbookMap,handbookPractice};
}
