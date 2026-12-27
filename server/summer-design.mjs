// 清凉夏天交通工具设计赛。画室接收笔迹，推推只展出主持人核准的匿名参赛画。
// 2013 年实际冠军 40034 仍由原商城管理。这里不授奖，不写玩家背包或公民任务。
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {checkDrawing} from './studio-sketches.mjs';

const day=86400000,offset=8*3600000,size=4;
const start=year=>Date.UTC(year,6,11)-offset;
export function summerDesignRound(now){
  const y=new Date(now+offset).getUTCFullYear(),year=now<start(y)?y-1:y;
  const period=start(year);
  return {period,voteAt:period+14*day,end:period+35*day,next:start(year+1)};
}
const fail=(code,msg,status=409)=>{throw new ApiError(status,'SUMMER_DESIGN_'+code,msg);};
const gone=()=>fail('GONE','这幅画暂时不能查看或操作，请重新读展览。');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const designId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
const nat=n=>Number.isSafeInteger(n)&&n>=0;
function parse(q){
  const invalid=()=>fail('FORM','请核对参赛期、画稿和确认信息。',400);
  if(!q||typeof q!=='object'||Array.isArray(q)||!nat(q.period))invalid();
  const {action,period,id,page}=q;
  const body={action,period};
  if(action==='read'&&nat(page)&&page>0&&page<=1000000)body.page=page;
  else if(action==='view'&&designId(id))body.id=id;
  else{
    const {owner,scene,server,version,ticket,requestId,confirmed}=q;
    if(typeof owner!=='string'||!owner||typeof scene!=='string'||!scene||!nat(server)||!server||!nat(version)||
      typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||confirmed!==true||
      typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,64}$/.test(requestId))invalid();
    Object.assign(body,{owner,scene,server,version,ticket,requestId,confirmed});
    if(action==='submit'&&q.forReview===true)Object.assign(body,{forReview:true,content:checkDrawing(q.content)});
    else if((action==='vote'||action==='withdraw')&&designId(id))body.id=id;
    else invalid();
  }
  if(Object.keys(body).length!==Object.keys(q).length||!Object.keys(body).every(k=>Object.hasOwn(q,k)))invalid();
  return body;
}

function init(db){
  // 专题画稿不进普通作品墙。撤回或退稿清除笔迹，操作表只留请求摘要和无笔迹的回执。
  db.exec(`CREATE TABLE IF NOT EXISTS summer_design_entries(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    period INTEGER NOT NULL,submitted INTEGER NOT NULL,content TEXT CHECK(content IS NULL OR json_valid(content)),
    state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','withdrawn')),
    reviewed INTEGER,removed INTEGER,UNIQUE(account,period),UNIQUE(period,id),
    CHECK((content IS NULL)=(state IN ('rejected','withdrawn'))),
    CHECK((removed IS NOT NULL)=(state='withdrawn')),
    CHECK(state NOT IN ('approved','rejected') OR reviewed IS NOT NULL)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS summer_design_votes(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    period INTEGER NOT NULL,entry TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(account,period),
    FOREIGN KEY(period,entry) REFERENCES summer_design_entries(period,id) ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX IF NOT EXISTS summer_design_tally ON summer_design_votes(entry);
  CREATE TABLE IF NOT EXISTS summer_design_actions(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;`);
}

export function createSummerDesign({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,assertCanSpeak}){
  init(db);
  const visible=`e.state='approved' AND e.content IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=?1 AND b.target=e.account)
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=e.account AND b.target=?1)`;
  const previous=db.prepare(`SELECT e.period FROM summer_design_entries e
      WHERE e.period<?2 AND (e.account=?1 OR (${visible}))
    UNION SELECT period FROM summer_design_votes WHERE account=?1 AND period<?2 ORDER BY period DESC`);
  const own=db.prepare('SELECT id,state,submitted,content,reviewed,removed FROM summer_design_entries WHERE account=? AND period=?');
  // 截止前撤回使得票作废，截止后下架只隐藏画稿，原票数、并列和名次都不重排。
  const counted="e.state='approved' OR (e.state='withdrawn' AND e.reviewed IS NOT NULL AND e.removed>=?3)";
  const voted=db.prepare(`SELECT v.entry AS id,v.at,(${counted}) AS counted FROM summer_design_votes v
    JOIN summer_design_entries e ON e.id=v.entry WHERE v.account=?1 AND v.period=?2`);
  const scores=db.prepare(`SELECT e.id,e.submitted,e.account=?1 AS mine,(${visible}) AS visible,
    (SELECT count(*) FROM summer_design_votes v WHERE v.entry=e.id) AS votes
    FROM summer_design_entries e WHERE e.period=?2 AND (${counted}) ORDER BY e.submitted,e.id`);
  const picture=db.prepare(`SELECT content FROM summer_design_entries e WHERE e.period=?2 AND e.id=?3 AND ${visible}`);
  const submit=db.prepare(`INSERT INTO summer_design_entries(id,account,period,submitted,content,state)
    VALUES(?,?,?,?,?,'pending')`);
  const withdraw=db.prepare(`UPDATE summer_design_entries SET state='withdrawn',removed=?,content=NULL
    WHERE id=? AND account=? AND period=? AND state IN ('pending','approved')`);
  const vote=db.prepare('INSERT INTO summer_design_votes(account,period,entry,at) VALUES(?,?,?,?)');
  const previousAction=db.prepare('SELECT digest,receipt FROM summer_design_actions WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO summer_design_actions VALUES(?,?,?,?)');

  function here(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.account&&live.account!==account||live.scene!==p.scene||live.server!==p.server||
      (live.owner||account)!==(p.visitOwner||account)||(live.teamId??null)!==(p.visitTeamId??null))
      fail('ROOM','请等本人当前场景和站台连接好。');
    return p;
  }
  function snapshot(p,ctx,time,period){
    const {period:current,next}=summerDesignRound(time),{account,server,scene}=p;
    const periods=previous.all({'?1':account,'?2':current}).map(x=>x.period);
    if(period!==current&&!periods.includes(period))fail('DATE','请重新选择有记录的参赛期。');
    const {voteAt,end}=summerDesignRound(period);
    const phase=time<voteAt?'submit':time<end?'vote':'result';
    const mine=own.get(account,period);
    const ballot=voted.get({'?1':account,'?2':period,'?3':end});
    const version=Number(!!mine)+Number(mine?.reviewed!=null)+Number(mine?.removed!=null)+Number(!!ballot);
    const ticket=hash(['summer-design',account,scene,server,p.visitOwner,p.visitTeamId,ctx.sessionId,period,phase,version]).slice(0,32);
    return {account,scene,server,now:time,current,period,voteAt,end,next,phase,periods,version,ticket,
      mine:mine?{id:mine.id,state:mine.state,submitted:mine.submitted,
        art:mine.content?checkDrawing(JSON.parse(mine.content)):null,votes:0,rank:null}:null,
      vote:ballot?{id:ballot.id,at:ballot.at,counted:!!ballot.counted}:null};
  }
  function show(v,page=1,id){
    const {account:who,period,end,phase}=v;
    const args={'?1':who,'?2':period};
    const all=phase==='submit'?[]:scores.all({...args,'?3':end});
    const final=phase==='result';
    if(final)all.sort((a,b)=>b.votes-a.votes);
    const best=final&&all.length?all[0].votes:0;
    let winners=0,place=null;
    const pool=[];
    for(const [i,row] of all.entries()){
      if(final&&row.votes){
        if(row.votes!==all[i-1]?.votes)place=i+1;
        if(row.votes===best)winners++;
      }
      row.rank=final&&row.votes?place:null;
      if(row.mine){v.mine.votes=row.votes;v.mine.rank=row.rank;}
      if(row.visible)pool.push(row);
    }
    const total=pool.length,pages=Math.max(1,Math.ceil(total/size));
    page=Math.min(page,pages);
    // 排名只需计数。仅为可见的当前页和放大图读取笔迹，避免一次加载整届画稿。
    function paint(row){
      if(!row)gone();
      const found=picture.get({...args,'?3':row.id});
      if(!found)gone();
      return {id:row.id,mine:!!row.mine,submitted:row.submitted,art:checkDrawing(JSON.parse(found.content)),
        votes:row.votes,rank:row.rank};
    }
    const rows=pool.slice((page-1)*size,page*size).map(paint);
    const entry=id?rows.find(x=>x.id===id)??paint(pool.find(x=>x.id===id)):null;
    return {summerDesign:{...v,total,page,pages,rows,entry,best,winners}};
  }
  function getSummerDesign(account,ctx){
    return transaction(()=>{
      const p=here(account,ctx),at=now();
      return show(snapshot(p,ctx,at,summerDesignRound(at).period));
    });
  }
  function summerDesignAction(account,raw,ctx){
    const b=parse(raw);
    return transaction(()=>{
      const p=here(account,ctx),at=now();
      const {action,period,owner,scene,server,version,ticket,requestId}=b;
      if(action==='read'||action==='view')return show(snapshot(p,ctx,at,period),b.page,b.id);
      if(owner!==account)fail('ROOM','请重新打开本人参赛页。');
      const old=previousAction.get(account,requestId),digest=hash(b);
      if(old){
        if(old.digest!==digest)fail('CONFLICT','同一编号已有别的操作，请重新核单。');
        return {...show(snapshot(p,ctx,at,period)),receipt:JSON.parse(old.receipt),replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      if(p.scene!==scene||p.server!==server)fail('ROOM','站台或场景发生变化，请重读。');
      if(action!=='vote'&&(scene!=='paintingRoom'||p.visitOwner||p.visitTeamId!=null))
        fail('PLACE','请到画室投稿或撤回参赛画。');
      const v=snapshot(p,ctx,at,period);
      if(ticket!==v.ticket||version!==v.version)fail('STALE','参赛状态已更新，请重读后再确认。');
      let id=b.id;
      if(action==='submit'){
        if(v.phase!=='submit')fail('PHASE','每年 7 月 11 日至 24 日收稿。');
        if(v.mine)fail('ENTERED','每人每期只收一幅参赛画。');
        assertCanSpeak(account,ctx.ip);
        id=randomUUID();
        submit.run(id,account,period,at,JSON.stringify(b.content));
      }else if(action==='withdraw'){
        if(!withdraw.run(at,id,account,period).changes)gone();
      }else{
        if(v.phase!=='vote')fail('PHASE','每年 7 月 25 日至 8 月 14 日投票。');
        if(v.vote)fail('VOTED','每人每期只有一票。');
        if(v.mine?.id===id)fail('SELF','不能给自己的设计投票。');
        if(!picture.get({'?1':account,'?2':period,'?3':id}))gone();
        vote.run(account,period,id,at);
      }
      const receipt={action,owner,scene,server,period,version,ticket,requestId,id,at};
      record.run(account,requestId,digest,JSON.stringify(receipt));
      return {...show(snapshot(p,ctx,at,period)),receipt,replayed:false};
    });
  }
  return {getSummerDesign,summerDesignAction};
}
