// The July 2012 guide (504449) and Gazette 84 mention eggs and coins.
// A choice after the final chests, seedBaby and five coins are local rules.
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {requireCourse} from './spirit-course.mjs';

const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
const fields=['action','fightId','choice','ticket','requestId','server','scene','confirmed'];
function fail(code,message,status=409){throw new ApiError(status,'SPIRIT_GIFT_'+code,message);}
function invalid(){fail('FIELDS','请重新选择一份通关加赠并确认。',400);}
function check(body){
  if(!body||body.action!=='claim'||!uuid(body.fightId)||!['egg','coins'].includes(body.choice)||
     !uuid(body.requestId)||body.requestId[14]!=='4'||!'89ab'.includes(body.requestId[19])||body.confirmed!==true||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
     !Number.isSafeInteger(body.server)||typeof body.scene!=='string'||
     Object.keys(body).some(k=>!fields.includes(k)))invalid();
}
function ticket(p,ctx,id){
  return createHash('sha256').update(JSON.stringify(['course-gift',p.account,p.server,p.scene,ctx.sessionId,p.revision,id])).digest('hex').slice(0,32);
}

export function createCourseGifts({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining,
    read,write,expired,migrate,persist,needsStarter,hasEggSpace,egg,response}){
  db.exec(`CREATE TABLE IF NOT EXISTS spirit_course_gifts(
    id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    fight_id TEXT NOT NULL,day INTEGER NOT NULL,won_at INTEGER NOT NULL,boxes INTEGER NOT NULL CHECK(boxes IN (1,2)),
    request_id TEXT,ticket TEXT,receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
    UNIQUE(account,fight_id),UNIQUE(account,request_id),
    CHECK((receipt IS NULL)=(request_id IS NULL) AND (receipt IS NULL)=(ticket IS NULL))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS spirit_gifts_in_order ON spirit_course_gifts(account,id) WHERE receipt IS NULL;
  CREATE INDEX IF NOT EXISTS spirit_gifts_claimed ON spirit_course_gifts(account,id) WHERE receipt IS NOT NULL;`);
  const win=db.prepare('INSERT INTO spirit_course_gifts(account,fight_id,day,won_at,boxes) VALUES(?,?,?,?,?)');
  const lookup=db.prepare('SELECT day,won_at AS at,boxes,receipt FROM spirit_course_gifts WHERE account=? AND fight_id=?');
  const replay=db.prepare('SELECT ticket,receipt FROM spirit_course_gifts WHERE account=? AND request_id=?');
  const latest=db.prepare('SELECT receipt FROM spirit_course_gifts WHERE account=? AND receipt IS NOT NULL ORDER BY id DESC LIMIT 1');
  // A saved win is necessary but never sufficient. All original chest receipts
  // must exist, even if membership expired or the daily progress has reset.
  const queue=db.prepare(`SELECT COUNT(*) AS pending,MIN(g.id) AS first FROM spirit_course_gifts g
    WHERE g.account=? AND g.receipt IS NULL AND g.boxes=(SELECT COUNT(*) FROM spirit_course_chests c
      WHERE c.account=g.account AND c.fight_id=g.fight_id)`);
  const head=db.prepare('SELECT fight_id AS fightId,day,won_at AS at FROM spirit_course_gifts WHERE account=? AND id=?');
  const settle=db.prepare('UPDATE spirit_course_gifts SET request_id=?,ticket=?,receipt=? WHERE account=? AND fight_id=? AND receipt IS NULL');

  // Called only inside the same successful fight transaction as winCourse.
  // Do not manufacture eligibility from a historical fight or an old chest.
  function record(account,f){
    if(f.reward.stage===5)win.run(account,f.fightId,f.course.day,f.endedAt,f.reward.chestCount);
  }
  function waiting(account,data){
    const chest=data.courseChest;
    if(chest?.stage!==5)return null;
    const row=lookup.get(account,chest.fightId);
    if(!row||row.receipt)return null;
    return {fightId:chest.fightId,day:row.day,at:row.at,limit:row.boxes,remaining:row.boxes-(chest.picked?.length??0)};
  }
  function annotate(account,data,course){
    const {pending}=queue.get(account);
    if(pending)course.pendingGifts=pending;
    if(waiting(account,data))course.giftWaiting=true;
  }
  function room(account,ctx,site){
    const p=requireProfile(account);
    requireCourse(p,ctx?.sessionId&&getLiveActor(account,ctx),site);
    const d=read(account);
    expired(d);migrate(p,d); // In-memory projection only on a read or replay.
    return {p,d};
  }
  function view(p,d,ctx,checked=null){
    const {account,scene,server,coins}=p;
    const {pending,first}=queue.get(account);
    const offer=first==null?null:head.get(account,first);
    if(offer)offer.ticket=ticket(p,ctx,offer.fightId);
    const last=latest.get(account);
    return {account,scene,server,coins,space:hasEggSpace(p,d),needsStarter:needsStarter(p,d),
      pending,waiting:waiting(account,d),offer,latest:last?JSON.parse(last.receipt):null,checked};
  }
  function getCourseGifts(account,ctx,fightId){
    if(fightId!==undefined&&!uuid(fightId))invalid();
    return transaction(()=>{
      const {p,d}=room(account,ctx);
      const checked=fightId&&lookup.get(account,fightId)?.receipt;
      return {courseGifts:view(p,d,ctx,checked?JSON.parse(checked):null)};
    });
  }
  function claimCourseGift(account,body,ctx){
    check(body);
    return transaction(()=>{
      const {fightId,choice,server,scene,requestId}=body;
      const {p,d}=room(account,ctx,body);
      const result=(receipt,replayed)=>response(p,d,{courseGifts:view(p,d,ctx),receipt,replayed});
      const prev=replay.get(account,requestId);
      if(prev){
        const r=JSON.parse(prev.receipt);
        if(prev.ticket!==body.ticket||r.fightId!==fightId||r.choice!==choice||r.server!==server||r.scene!==scene)
          fail('CONFLICT','原单与本次选择不同，请查阅领取记录。');
        return result(r,true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再领取。',503);
      const row=lookup.get(account,fightId);
      if(row?.receipt)fail('CLAIMED','这次通关已经领过加赠，请查阅领取记录。');
      const {first}=queue.get(account);
      if(first==null||head.get(account,first).fightId!==fightId)
        fail('WAIT','请先开齐第五关的宝箱，再按通关顺序领取。');
      if(body.ticket!==ticket(p,ctx,fightId))fail('STALE','领取信息已变化，请刷新后再选择。');
      const at=now(),coinsBefore=p.coins;
      if(!Number.isSafeInteger(at)||at<row.at)fail('STALE','当前时间早于通关记录，请校准时钟后重试。');
      let eggId=null;
      if(choice==='egg'){
        if(needsStarter(p,d))fail('STARTER','请先选择免费新手蛋，加赠会为你保留。');
        eggId=egg(p,d,'seedBaby',false,'manual').eggId;
      }else{
        if(!Number.isSafeInteger(coinsBefore)||coinsBefore<0||coinsBefore>1_000_000_000-5)
          fail('COINS','盒币余额已满，通关加赠会为你保留。');
        p.coins+=5;
      }
      const r={action:'claim',fightId,day:row.day,wonAt:row.at,at,server,scene,choice,requestId,
        coinsBefore,coinsAfter:p.coins,eggId};
      if(settle.run(requestId,body.ticket,JSON.stringify(r),account,fightId).changes!==1)
        fail('CLAIMED','这次通关已经领过加赠，请查阅领取记录。');
      write(account,d);persist(p);
      return result(r,false);
    });
  }
  return {record,annotate,getCourseGifts,claimCourseGift};
}
