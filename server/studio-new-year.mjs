// 2013.01.24 盒报 132 分列画室「蛇舞新春」与书屋「新年“新”气象」。
// 每题一个私稿格、手动保存与复投规则均属本机。私稿不进入 studio_works 或审核列表。
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {checkDrawing} from './studio-sketches.mjs';

const fail=(code,note,status=409)=>{throw new ApiError(status,'STUDIO_YEAR_'+code,note);};
export const yearTopic=channel=>channel==='paint'?'snake':'newYear';
const requests={yearRead:[],yearSave:['content','version'],yearErase:['version','confirmed'],yearCheck:['requestId']};
export const yearDeskAction=key=>typeof key==='string'&&Object.hasOwn(requests,key);
export const yearSubmit=(channel,b)=>b?.action==='submit'&&
  (channel==='paint'?b.topic==='snake':b.content?.topic==='newYear');
const validKey=s=>typeof s==='string'&&s.length===36&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const validSlip=s=>typeof s==='string'&&s.startsWith('year-')&&validKey(s.slice(5));
// Return false for the unmodified pre-existing handlers. In particular a normal
// paint submission must not be able to claim the request key of a saved draft.
export function validateYear(channel,b){
  if(!b||Array.isArray(b)||typeof b!=='object')return false;
  const topic=yearTopic(channel),send=yearSubmit(channel,b),remove=b.action==='withdraw'&&b.topic===topic;
  if(!send&&!remove&&!yearDeskAction(b.action))return false;
  const keys=send?['version','content','confirmed','forReview','requestId']:remove?['confirmed','id']:requests[b.action];
  const allowed=['owner','server','action',...keys];
  if(!(send&&channel==='story'))allowed.push('topic');
  if(Object.keys(b).length!==allowed.length||!allowed.every(k=>Object.hasOwn(b,k))||
     (send&&channel==='story'?b.content?.topic:b.topic)!==topic||
     !Number.isSafeInteger(b.server)||typeof b.owner!=='string'||
     keys.includes('version')&&!(b.version===''&&!send&&b.action==='yearSave'||validKey(b.version))||
     keys.includes('requestId')&&!validSlip(b.requestId)||send&&b.requestId!=='year-'+b.version||
     remove&&(typeof b.id!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(b.id)))
    fail('FIELDS','请核对新春作品的专题和稿纸。',400);
  if(keys.includes('confirmed')&&b.confirmed!==true||send&&b.forReview!==true)
    fail('CONFIRM','请先确认这项新春作品操作。',400);
  return true;
}

// Permit an unfinished title or opening sentence. Submission always runs the
// regular story checks as well, including the minimum length and topic rules.
function manuscript(value){
  const reject=()=>fail('DRAFT','私稿可暂缺题目或正文。题目至多 24 字，正文至多 800 字，请勿填写网址或控制符。',400);
  if(!value||typeof value!=='object'||Array.isArray(value)||value.topic!=='newYear'||
     Object.keys(value).some(k=>!['title','text','topic'].includes(k)))reject();
  function clean(s,max){
    if(typeof s!=='string')reject();
    const v=s.replace(/\r\n?/g,'\n').trim().normalize('NFC');
    if([...v].length>max||/[<>\p{Cs}\p{Cf}\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]|(?:https?:\/\/|www\.)/iu.test(v))reject();
    return v;
  }
  const title=clean(value.title,24),text=clean(value.text,800);
  if(title.includes('\n')||!title&&!text)reject();
  return {title,text,topic:'newYear'};
}

export function createYearDesk({db,one,run,isDeploymentDraining}){
  db.exec('CREATE TABLE IF NOT EXISTS studio_year_drafts('+
    'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,'+
    "channel TEXT NOT NULL CHECK(channel IN ('paint','story')),version TEXT NOT NULL,content TEXT,updated_at INTEGER NOT NULL,"+
    'PRIMARY KEY(account,channel)) STRICT;'+
    'CREATE TABLE IF NOT EXISTS studio_year_entries('+
    'work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,'+
    'station INTEGER NOT NULL CHECK(station BETWEEN 1 AND 120)) STRICT;');
  function writes(){
    if(isDeploymentDraining?.())fail('PAUSE','正在整理稿纸，请稍后再试。',503);
  }
  function owner(p,b){
    if(p.account!==b.owner||p.server!==b.server)fail('OWNER','角色或站台有变，请重新打开新春稿纸。');
  }
  const row=(p,channel)=>one('SELECT * FROM studio_year_drafts WHERE account=? AND channel=?',p.account,channel);
  const station=id=>one('SELECT station FROM studio_year_entries WHERE work_id=?',id)?.station;
  function order(p,channel,requestId){
    const r=one('SELECT w.id,w.state,y.station FROM studio_year_entries y JOIN studio_works w ON w.id=y.work_id '+
      'WHERE w.account=? AND w.channel=? AND w.request_id=?',p.account,channel,requestId);
    return r?{...r,requestId}:null;
  }
  function read(p,channel){
    const draft=row(p,channel);
    return {version:draft?.version??'',updatedAt:draft?.updated_at??null,
      content:draft?.content?JSON.parse(draft.content):null,
      order:draft?.content?order(p,channel,'year-'+draft.version):null};
  }
  function act(p,channel,b,time){
    const topic=yearTopic(channel);
    if(b.action==='yearCheck')return {topic,requestId:b.requestId,order:order(p,channel,b.requestId)};
    if(b.action!=='yearRead'){
      writes();
      const d=row(p,channel);
      if((d?.version??'')!==b.version)fail('STALE','私稿有新版本，请先重新读取。');
      const remove=b.action==='yearErase';
      if(remove&&!d?.content)fail('EMPTY','没有可删除的私稿。');
      const content=remove?null:JSON.stringify(channel==='paint'?checkDrawing(b.content):manuscript(b.content));
      if(content&&content===d?.content){
        const old=order(p,channel,'year-'+d.version);
        if(old?.state!=='withdrawn')return {topic,draft:read(p,channel)};
      }
      run('INSERT INTO studio_year_drafts(account,channel,version,content,updated_at) VALUES(?,?,?,?,?) '+
        'ON CONFLICT(account,channel) DO UPDATE SET version=excluded.version,content=excluded.content,updated_at=excluded.updated_at',
        p.account,channel,randomUUID(),content,time);
    }
    return {topic,draft:read(p,channel)};
  }
  function match(p,channel,b,content){
    if(!yearSubmit(channel,b)){
      if(validSlip(b.requestId)&&row(p,channel)?.version===b.requestId.slice(5))
        fail('FIELDS','新春投稿单号不能用于其他作品。',400);
      return;
    }
    writes();
    const draft=row(p,channel);
    if(!draft?.content||draft.version!==b.version||draft.content!==content)
      fail('STALE','请保存这份私稿，核对后再送审。');
  }
  function enter(id,p){
    run('INSERT INTO studio_year_entries(work_id,station) VALUES(?,?)',id,p.server);
  }
  function withdraw(channel,b){
    if(!!station(b.id)!==(b.topic===yearTopic(channel)))fail('MISMATCH','请重新打开要撤回的作品并确认。');
    if(b.topic===yearTopic(channel))writes();
  }
  function details(w,mine){
    if(!w.year_station)return {};
    return {...(w.channel==='paint'?{topic:'snake'}:{}),
      ...(mine?{yearOrder:{station:w.year_station,requestId:w.request_id}}:{})};
  }
  return {owner,act,match,enter,withdraw,details};
}
