// 首期推推访谈。选的是提问者，每人一份奖，按提问时的小记者身份分组。
// 公布后只留匿名编号与领奖凭据，原文与回复随原问题一起撤下。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {magicItem,magicCount,addMagicStack} from './magic-catalog.mjs';
import {publicArtistQuestion} from './artist-posts.mjs';

const camera='16010';
export const questionPrize=reporter=>reporter?30:50;
export const questionTitle=reporter=>reporter?'优秀小记者奖':'潜力小记者奖';
const fail=(kind,message,status=409)=>{throw new ApiError(status,'ARTPRIZE_'+kind,message);};
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
function parse(q){
  const bad=()=>fail('FORM','请重新打开访谈提问奖。',400);
  if(!q||typeof q!=='object'||Array.isArray(q))bad();
  const {action,owner,scene,server,id,requestId,confirmed}=q;
  if(!Number.isSafeInteger(server)||server<=0||!owner||typeof owner!=='string'||!scene||typeof scene!=='string')bad();
  const data={action,owner,scene,server};
  if(action==='claim'){
    if(!uuid(id)||(!uuid(requestId)&&!(typeof requestId==='string'&&/^[a-f0-9]{32}$/.test(requestId)))||confirmed!==true)bad();
    Object.assign(data,{id,requestId,confirmed});
  }else if(action!=='read')bad();
  if(Object.keys(q).length!==Object.keys(data).length||!Object.keys(data).every(k=>Object.hasOwn(q,k)))bad();
  return data;
}
function init(db){
  db.exec(`CREATE TABLE IF NOT EXISTS artist_question_prizes(
    writer INTEGER PRIMARY KEY REFERENCES artist_writers(number) ON DELETE CASCADE,
    question TEXT NOT NULL UNIQUE,reporter INTEGER NOT NULL CHECK(reporter IN (0,1)),
    announced INTEGER NOT NULL,request_id TEXT,digest TEXT,receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
    CHECK((request_id IS NULL)=(digest IS NULL) AND (request_id IS NULL)=(receipt IS NULL))
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS artist_prizes_limit BEFORE INSERT ON artist_question_prizes
    WHEN (SELECT count(*) FROM artist_question_prizes WHERE reporter=NEW.reporter)>=5
    BEGIN SELECT RAISE(ABORT,'这一组已经选满五位。'); END;`);
}
export const eligibleQuestions=publicArtistQuestion+`
  AND NOT EXISTS(SELECT 1 FROM artist_question_prizes j WHERE j.writer=q.writer)
  AND (SELECT count(*) FROM artist_question_prizes j WHERE j.reporter=q.reporter)<5`;
const visible=publicArtistQuestion+`
  AND q.id IN (SELECT question FROM artist_question_prizes)
  AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
    (b.actor=?1 AND b.target IN (a.account,t.account)) OR (b.target=?1 AND b.actor IN (a.account,t.account)))`;

export function createArtistAwards({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,persist}){
  init(db);
  const writers=db.prepare('SELECT number FROM artist_writers WHERE account=?');
  const list=db.prepare('SELECT q.id,q.seat,q.writer AS number,q.body AS text,q.reporter'+visible+
    ' ORDER BY (SELECT announced FROM artist_question_prizes WHERE question=q.id),q.rowid');
  const own=db.prepare('SELECT * FROM artist_question_prizes WHERE writer=?');
  const mark=db.prepare(`UPDATE artist_question_prizes SET request_id=?,digest=?,receipt=?
    WHERE writer=? AND question=? AND request_id IS NULL`);
  function view(p,number){
    const winner=own.get(number);
    const mine=winner?{id:winner.question,reporter:!!winner.reporter,quantity:questionPrize(winner.reporter),
      receipt:winner.receipt?JSON.parse(winner.receipt):null}:null;
    const entries=list.all({'?1':p.account}).map(r=>({...r,reporter:!!r.reporter}));
    return {account:p.account,server:p.server,scene:p.scene,number,entries,mine,
      cameras:magicCount(p.inventory.items,camera)};
  }
  function artistAwardAction(account,raw,ctx){
    const b=parse(raw);
    return transaction(()=>{
      const p=requireProfile(account);
      const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||p.scene!==live.scene||p.server!==live.server||account!==b.owner||b.server!==p.server||b.scene!==p.scene)
        fail('ROOM','请等当前站台连接好再来。');
      const n=writers.get(account)?.number??null;
      if(b.action==='read')return {prizes:view(p,n)};
      const win=own.get(n);
      if(!win||win.question!==b.id)fail('WINNER','请核对自己的获奖记录。');
      const key=b.requestId.replaceAll('-',''),hash=createHash('sha256').update(JSON.stringify(b)).digest('hex');
      const reply=(r,replayed)=>({prizes:view(p,n),profile:p,receipt:r,replayed});
      if(win.receipt){
        if(key!==win.request_id)fail('CLAIMED','这份奖已经领过了。');
        if(hash!==win.digest)fail('CONFLICT','请回原站台核对这张回单。');
        return reply(JSON.parse(win.receipt),true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const items=p.inventory.items,before=magicCount(items,camera);
      const quantity=questionPrize(win.reporter);
      addMagicStack(items,magicItem(camera),quantity,()=>fail('FULL','请先为照相机留出空间。'));
      const receipt={action:'claim',requestId:b.requestId,id:b.id,scene:p.scene,server:p.server,at:now(),
        reporter:!!win.reporter,item:camera,before,quantity,after:magicCount(items,camera)};
      if(mark.run(key,hash,JSON.stringify(receipt),n,b.id).changes!==1)fail('CLAIMED','请重新核对领奖结果。');
      persist(p);
      return reply(receipt,false);
    });
  }
  return {artistAwardAction};
}
