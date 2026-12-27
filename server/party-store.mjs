import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';

// Episode 3, 09:36–09:42: two boards, three lifetime counters and 1/3
// applications left. The recording ends before the application form.
// A fixed list avoids publishing unmoderated custom messages.
const kinds=['public','private'];
const quota={public:1,private:3},pageSize=8,minute=60000,slot=30*minute,dayMs=24*60*minute;
const topics={
  // August 10–15, 2012 update (5068/109835): meet came before duel.
  public:['精灵切磋','精灵联谊','Happy聚会活动','音乐舞会','交换礼物盒活动','好友见面会'],
  private:['Happy聚会活动','交换礼物盒活动','小家参观会','好友生日会','音乐舞会']
};
const places={
  public:[['9','昆塔山洞'],['1','中央车站'],['2','BOX乐园'],['3','巴拉布城西'],['4','巴拉布城东'],
    ['5','妞妞小庄'],['6','吐哈拉沙漠'],['7','干巴巴湿地'],['ballRoom','歌舞城'],['beach','海滩'],['matou','码头']],
  private:[['home','我的小家']]
};
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const invalid=()=>fail(400,'PARTY_FIELDS','派对申请内容不正确，请刷新后重试');
function checkId(id){
  if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id))invalid();
}
function fields(obj,required,optional=[]){
  if(!obj||typeof obj!=='object'||Array.isArray(obj)||required.some(k=>!Object.hasOwn(obj,k))||
    Object.keys(obj).some(k=>!required.includes(k)&&!optional.includes(k)))invalid();
}
function options(input){
  fields(input,[],['kind','page','id']);
  const {kind='public',page=1,id}=input;
  if(!kinds.includes(kind)||!Number.isSafeInteger(page)||page<1||page>1000000)invalid();
  if(Object.hasOwn(input,'id'))checkId(id);
  return {kind,page,id};
}
function phase(row,time){
  if(row.cancelled_at!==null)return 'cancelled';
  if(time>=row.ends_at)return 'ended';
  if(time>=row.starts_at)return 'live';
  return row.starts_at-time<=15*minute?'soon':'planned';
}
const labels={host:'已发布派对',cancel:'已取消派对',join:'报名成功',leave:'已取消报名',checkIn:'派对签到成功'};
const visible=`(p.host=$me OR (
  NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.actor=$me AND b.target=p.host) OR (b.actor=p.host AND b.target=$me))
  AND (p.kind='public' OR EXISTS(
    SELECT 1 FROM friendships f WHERE f.account_low=min($me,p.host) AND f.account_high=max($me,p.host)
  ))))`;
const projection=`SELECT p.*,json_extract(u.profile,'$.name') AS host_name,
    (SELECT count(*) FROM party_attendees WHERE party=p.id AND account<>p.host) AS attending,
    (SELECT count(*) FROM party_attendees WHERE party=p.id AND signed_at IS NOT NULL) AS signed,
    a.account AS participating,a.signed_at AS my_check_in
  FROM parties p JOIN users u ON u.account=p.host
  LEFT JOIN party_attendees a ON a.account=$me AND a.party=p.id`;
const listFilter=`p.kind=$kind AND p.cancelled_at IS NULL AND p.ends_at>$time AND ${visible}`;
export function createPartyStore({db,one,run,transaction,requireProfile,now=Date.now,getLiveActor,resolveVisit}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS parties (
      id TEXT PRIMARY KEY, host TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('public','private')),
      topic TEXT NOT NULL, scene TEXT NOT NULL, server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),
      day INTEGER NOT NULL, created_at INTEGER NOT NULL, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL,
      cancelled_at INTEGER, UNIQUE(host,request_id),CHECK(starts_at>=created_at AND ends_at>starts_at)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS parties_day ON parties(host,day,kind);
    CREATE INDEX IF NOT EXISTS parties_board ON parties(kind,ends_at) WHERE cancelled_at IS NULL;
    CREATE TABLE IF NOT EXISTS party_attendees (
      party TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      joined_at INTEGER NOT NULL, signed_at INTEGER, PRIMARY KEY(party,account)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS party_history ON party_attendees(account,signed_at);
  `);
  const find=db.prepare(`${projection} WHERE p.id=$id AND ${visible}`);
  const count=db.prepare(`SELECT count(*) AS n FROM parties p WHERE ${listFilter}`);
  const list=db.prepare(`${projection} WHERE ${listFilter} ORDER BY p.starts_at,p.id LIMIT ${pageSize} OFFSET $skip`);
  const used=(account,day,kind)=>one('SELECT COUNT(*) AS n FROM parties WHERE host=? AND day=? AND kind=?',account,day,kind).n;
  function card(row,me,time){
    const mine=me===row.host;
    return {id:row.id,kind:row.kind,title:row.topic,host:{account:row.host,name:row.host_name},
      mine,server:row.server,scene:row.scene,place:row.kind==='private'?(mine?'我的小家':'他的小家'):
        places.public.find(([id])=>id===row.scene)?.[1]||'公共场景',
      start:row.starts_at,end:row.ends_at,status:phase(row,time),joined:!!row.participating,
      checked:row.my_check_in!=null,enrolled:row.attending,checkedCount:row.signed};
  }
  function board(me,input,time){
    const {kind,page,id}=options(input),day=yardDay(time),counts=one(`
        SELECT count(*) FILTER (WHERE kind='public') AS public,count(*) FILTER (WHERE kind='private') AS private
        FROM parties WHERE host=? AND cancelled_at IS NULL`,me);
    counts.checkIns=one('SELECT count(*) AS n FROM party_attendees WHERE account=? AND signed_at IS NOT NULL',me).n;
    const args={me,kind,time},total=count.get(args).n,pages=Math.max(1,Math.ceil(total/pageSize));
    const current=Math.min(page,pages),rows=list.all({...args,skip:(current-1)*pageSize});
    const selected=id&&find.get({me,id});
    return {account:me,serverTime:time,day,kind,page:current,pages,total,counts,
      remaining:Math.max(0,quota[kind]-used(me,day,kind)),quota:quota[kind],
      topics:[...topics[kind]],places:places[kind].map(([scene,name])=>({scene,name})),duration:slot,
      entries:rows.map(r=>card(r,me,time)),
      selected:selected?.kind===kind&&selected.ends_at>time&&selected.cancelled_at===null?card(selected,me,time):null};
  }
  function getParties(me,query={}){
    requireProfile(me);return board(me,query,now());
  }

  function createParty(p,body,time){
    fields(body,['action','requestId','day','kind','topic','server','scene','start']);
    const {requestId,day,kind,topic,server,scene,start}=body;
    if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(requestId)||!kinds.includes(kind)||
      !topics[kind].includes(topic)||!places[kind].some(([id])=>scene===id)||
      !Number.isSafeInteger(server)||server<1||server>120||!Number.isSafeInteger(day)||!Number.isSafeInteger(start)||start<0)invalid();
    const previous=one('SELECT * FROM parties WHERE host=? AND request_id=?',p.account,requestId);
    if(previous){
      if(previous.day!==day||previous.kind!==kind||previous.server!==server||previous.topic!==topic||previous.scene!==scene||
        previous.starts_at!==(start||previous.created_at))fail(409,'PARTY_REQUEST_CONFLICT','这份申请已经用于另一场派对');
      return {id:previous.id,replayed:true};
    }
    if(server!==p.server)fail(409,'PARTY_STATION','站台已变更，请重新申请');
    if(day!==yardDay(time))fail(409,'PARTY_DAY','已经跨天，请刷新派对板');
    if(start&&(start<=time||start>time+dayMs||start%slot!==0))fail(409,'PARTY_TIME','只能选择未来 24 小时内的整点或半点');
    if(used(p.account,day,kind)>=quota[kind])fail(409,'PARTY_QUOTA','今天的申请次数已用完，明天再来吧');
    const id=randomUUID(),begin=start||time,end=begin+slot;
    if(one(`SELECT 1 FROM parties WHERE host=? AND cancelled_at IS NULL AND starts_at<? AND ends_at>?`,p.account,end,begin))
      fail(409,'PARTY_BUSY','这段时间你已有一场派对，换个时间吧');
    run(`INSERT INTO parties(id,host,request_id,kind,topic,scene,server,day,created_at,starts_at,ends_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`,id,p.account,requestId,kind,topic,scene,server,day,time,begin,end);
    return {id,replayed:false};
  }

  function attendance(p,row,action,time,sessionId){
    const me=p.account,id=row.id,state=phase(row,time);
    if(action==='cancel'&&row.host===me&&state==='cancelled')return true;
    if(state==='cancelled'||state==='ended')fail(409,'PARTY_OVER','派对已经结束或取消');
    if(action==='cancel'){
      if(row.host!==me)fail(403,'PARTY_HOST','只有主办人可以取消派对');
      if(state==='live')fail(409,'PARTY_STARTED','已经开场，不可取消');
      run('UPDATE parties SET cancelled_at=? WHERE id=?',time,id);
      return false;
    }
    if(action==='join'||action==='leave'){
      if(row.host===me)fail(409,'PARTY_HOST','主办人不需要报名');
      if(row.my_check_in!==null)fail(409,'PARTY_SIGNED','已签到，不可变更报名');
      if(action==='leave')return !run('DELETE FROM party_attendees WHERE party=? AND account=?',id,me).changes;
      return !run('INSERT OR IGNORE INTO party_attendees(party,account,joined_at) VALUES(?,?,?)',id,me,time).changes;
    }
    if(state!=='live')fail(409,'PARTY_EARLY','派对还没开始，请在开场后到现场签到');
    if(row.my_check_in!==null)return true;
    const live=sessionId&&getLiveActor(me,{sessionId});
    const owner=row.kind==='private'?row.host:'';
    if(!live||live.server!==row.server||live.scene!==row.scene||live.owner!==owner||
      p.server!==row.server||p.scene!==row.scene||(owner&&(p.visitOwner||p.account)!==owner))
      fail(409,'PARTY_LOCATION','请先到派对所在站台和场景，连接成功后再签到');
    if(owner)resolveVisit(me,owner,'home');
    run(`INSERT INTO party_attendees(party,account,joined_at,signed_at) VALUES(?,?,?,?)
      ON CONFLICT(party,account) DO UPDATE SET signed_at=excluded.signed_at WHERE signed_at IS NULL`,id,me,time,time);
    return false;
  }
  // 12133–12136: one local preview. A replayed check-in is not proof of presence.
  function tryProp(me,body,sessionId){
    fields(body,['action','id','itemId']);
    const {id,itemId}=body;
    checkId(id);
    if(!['12133','12134','12136','12135'].includes(itemId))invalid();
    const p=requireProfile(me),row=find.get({me,id});
    if(!row)fail(404,'PARTY_MISSING','未找到这场派对');
    const at=now(),state=phase(row,at);
    if(state==='cancelled'||state==='ended')fail(409,'PARTY_OVER','派对已经结束或取消');
    if(state!=='live')fail(409,'PARTY_EARLY','请等派对开场');
    if(!Number.isSafeInteger(row.my_check_in)||row.my_check_in<row.starts_at||row.my_check_in>at)
      fail(409,'PARTY_CHECK_IN','请先在这场派对签到');
    const live=sessionId&&getLiveActor(me,{sessionId}),owner=row.kind==='private'?row.host:'';
    if(!live||live.server!==row.server||live.scene!==row.scene||live.owner!==owner||live.teamId!=null||
      p.server!==row.server||p.scene!==row.scene||p.visitTeamId!=null||(p.visitOwner||(owner?me:''))!==owner)
      fail(409,'PARTY_LOCATION','请先回到这场派对所在的站台和地点');
    if(owner)resolveVisit(me,owner,'home');
    return {prop:{account:me,id,itemId,server:row.server,scene:row.scene,owner,at,end:row.ends_at}};
  }
  function partyAction(me,body,{sessionId}={}){
    if(body?.action==='tryProp')return tryProp(me,body,sessionId);
    if(typeof body?.action!=='string'||!Object.hasOwn(labels,body.action))invalid();
    const {action}=body;
    return transaction(()=>{
      const p=requireProfile(me),time=now();
      let id,kind,replayed;
      if(action==='host'){
        kind=body.kind;
        ({id,replayed}=createParty(p,body,time));
      }else{
        fields(body,['action','id']);checkId(body.id);
        const row=find.get({me,id:body.id});
        if(!row)fail(404,'PARTY_MISSING','未找到这场派对');
        id=row.id;kind=row.kind;
        replayed=attendance(p,row,action,time,sessionId);
      }
      return {...board(me,{kind,id},time),receipt:{id,action,replayed},message:labels[action]};
    });
  }
  return {getParties,partyAction};
}
