import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// The recording preserves themepp_1, not the old service's questions.
// A daily prompt and responses are shared by both machines on one server.
const prompts=[
  '第一次来盒子世界，你最先记住了哪个地方？',
  '如果能和好友在这里约一次见面，你会选哪里？',
  '今天在农场，你最想种下什么？',
  '要是让你画一顶新盒帽，你会画成什么样？',
  '如果哒哒号能多停一站，你希望它开到哪儿？',
  '哪一个小游戏让你总想再玩一局？',
  '给第一次走进中央车站的小盒子留一句话吧！',
  '你和精灵一起做过什么有趣的事？',
  '如果来书屋写故事，你的主角是谁？',
  '站在梦乡里，你最想对哪一颗星星许愿？',
  '想给小家添一件什么家具？',
  '如果可以开一家小店，你想卖什么？',
  '在盒子世界，谁曾经帮过你？',
  '如果能带一件游戏里的东西回家，你会选什么？'
];
const DAY=86400000,ZONE=28800000,PAGE=6;
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function fields(body,allowed){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==allowed.length||
     allowed.some(k=>!Object.hasOwn(body,k)))fail(400,'TOPIC_FIELDS','话题操作格式有误。');
}
function normalize(text){
  if(typeof text!=='string'||text.length>160||/[\p{Cc}\p{Cs}<>]|[\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u.test(text))
    fail(400,'TOPIC_TEXT','请写一句不带标记的普通文字。');
  const value=text.trim().normalize('NFC');
  if(!value||Array.from(value).length>80||!/[^\s\p{M}]/u.test(value))
    fail(400,'TOPIC_TEXT','写下 1 到 80 个字吧。');
  if(/(?:https?:|www\.|[0-9]{7,}|[\w.+-]+@[\w.-]+\.)/i.test(value))
    fail(400,'TOPIC_TEXT','请不要公布个人联系方式或外部链接。');
  return value;
}
export function createTopicStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,recordSceneStep}){
  db.exec('CREATE TABLE IF NOT EXISTS topic_bubbles('+
    'id TEXT PRIMARY KEY,server INTEGER NOT NULL,day INTEGER NOT NULL,author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,'+
    'request_id TEXT NOT NULL,content_hash TEXT NOT NULL,scene TEXT NOT NULL,body TEXT,created_at INTEGER NOT NULL,UNIQUE(author,request_id)) STRICT;'+
    'CREATE INDEX IF NOT EXISTS topic_board ON topic_bubbles(server,day,created_at DESC,id DESC);'+
    'CREATE INDEX IF NOT EXISTS topic_authors ON topic_bubbles(author,day,created_at DESC);');
  function scope(account,context){
    const p=requireProfile(account),live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||!['coffee2','book'].includes(p.scene)||live.scene!==p.scene||live.server!==p.server)
      fail(409,'TOPIC_SCENE','请在咖啡馆二楼或盒子书屋连接后再打开话题泡泡。');
    const at=now(),day=Math.floor((at+ZONE)/DAY);
    return {p,at,identity:{account,server:p.server,scene:p.scene,day,question:prompts[day%prompts.length],nextAt:(day+1)*DAY-ZONE}};
  }
  function list(identity,page=1){
    if(!Number.isSafeInteger(page)||page<1||page>1000000)fail(400,'TOPIC_PAGE','页码无效。');
    const {server,day,account}=identity;
    const from=' FROM topic_bubbles t JOIN users u ON u.account=t.author WHERE t.server=? AND t.day=? AND t.body IS NOT NULL '+
      'AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE (actor=? AND target=t.author) OR (actor=t.author AND target=?))';
    const args=[server,day,account,account];
    const total=one('SELECT COUNT(*) AS n'+from,...args).n;
    const pages=Math.max(1,Math.ceil(total/PAGE));page=Math.min(page,pages);
    const rows=db.prepare("SELECT t.id,t.author,t.scene,t.body,t.created_at,json_extract(u.profile,'$.name') AS name"+from+
      ' ORDER BY t.created_at DESC,t.id DESC LIMIT ? OFFSET ?').all(...args,PAGE,(page-1)*PAGE);
    const posts=rows.map(v=>({id:v.id,name:v.name,scene:v.scene,text:v.body,createdAt:v.created_at,mine:v.author===account}));
    return {...identity,page,pages,total,posts};
  }
  function getTopic(account,context){return list(scope(account,context).identity);}
  function topicAction(account,body,context){
    return transaction(()=>{
      const {identity,p,at}=scope(account,context),{day,server,scene}=identity;
      if(body?.action==='page'){
        fields(body,['action','page']);return list(identity,body.page);
      }
      if(body?.action==='withdraw'){
        fields(body,['action','id','day']);
        if(body.day!==day||typeof body.id!=='string'||!uuid.test(body.id))fail(400,'TOPIC_ITEM','请刷新话题。');
        const found=run('UPDATE topic_bubbles SET body=NULL WHERE id=? AND day=? AND server=? AND author=?',body.id,day,server,account);
        if(!found.changes)fail(404,'TOPIC_ITEM','找不到这条自己的留言。');
        return {...identity,withdrawn:true};
      }
      fields(body,['action','day','text','requestId']);
      if(body.action!=='post'||typeof body.requestId!=='string'||!uuid.test(body.requestId))
        fail(400,'TOPIC_REQUEST','请重新打开话题泡泡。');
      if(body.day!==day)fail(409,'TOPIC_DAY','今天的话题已经更新，请先刷新。');
      const text=normalize(body.text),hash=createHash('sha256').update(text).digest('hex');
      const old=one('SELECT id,content_hash,server,scene,day,body FROM topic_bubbles WHERE author=? AND request_id=?',account,body.requestId);
      if(old){
        if(old.content_hash!==hash||old.server!==server||old.day!==day||old.scene!==scene)
          fail(409,'TOPIC_REPLAY','内容已改变，请重新发表。');
        return {...identity,replayed:true,withdrawn:old.body===null,id:old.id};
      }
      const quota=one('SELECT COUNT(*) n,MAX(created_at) latest FROM topic_bubbles WHERE author=? AND day=?',account,day);
      if(quota.n>=20)fail(429,'TOPIC_LIMIT','今天发了 20 条啦，明天再来吧。');
      if(quota.n&&at-quota.latest<5000)fail(429,'TOPIC_WAIT','请隔 5 秒再发。');
      const id=randomUUID();
      run('INSERT INTO topic_bubbles(id,server,day,author,request_id,content_hash,scene,body,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        id,server,day,account,body.requestId,hash,scene,text,at);
      const advanced=scene==='coffee2'&&recordSceneStep(p,'topicChat',id);
      return {...identity,id,text,advanced,replayed:false,...(advanced?{profile:persist(p)}:{})};
    });
  }
  return {getTopic,topicAction};
}
