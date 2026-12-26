// 创意杯私人剧照本。只保留本机谢幕版本的剧本和所选台词序号，图片由客户端按剧场图集重绘。
// 图册存档与排练分别计版，翻相册、设封面不会倒带或替换演员的剧本。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const fail=(code,text,status=409)=>{throw new ApiError(status,'STILL_'+code,text);};
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const fields=['owner','scene','yard','server','requestId','confirmed','action','revision','take','index'];
function parse(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==fields.length||
    fields.some(k=>!Object.hasOwn(b,k))||!['snap','cover','remove'].includes(b.action)||
    !nat(b.revision)||!nat(b.take)||!b.take||!nat(b.index)||b.index>=15||!nat(b.server)||!b.server||
    ![b.owner,b.scene,b.yard,b.requestId].every(s=>typeof s==='string')||b.confirmed!==true||
    !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(b.requestId))
  fail('INPUT','请从剧照本选择一张画面。',400);
 return b;
}

export function createCreativeStills({db,transaction,actor,read,now,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS creative_albums(
   account TEXT PRIMARY KEY REFERENCES creative_scripts(account) ON DELETE CASCADE,
   revision INTEGER NOT NULL CHECK(revision>0),
   reels TEXT NOT NULL CHECK(json_valid(reels) AND json_type(reels)='array' AND json_array_length(reels)<=3)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS creative_still_actions(
   account TEXT NOT NULL REFERENCES creative_albums(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
  ) STRICT;`);
 const album=db.prepare('SELECT * FROM creative_albums WHERE account=?');
 const store=db.prepare(`INSERT INTO creative_albums(account,revision,reels) VALUES(?,?,?)
  ON CONFLICT(account) DO UPDATE SET revision=excluded.revision,reels=excluded.reels
   WHERE creative_albums.revision=excluded.revision-1`);
 const receipt=db.prepare('SELECT digest,receipt FROM creative_still_actions WHERE account=? AND request_id=?');
 const issue=db.prepare('INSERT INTO creative_still_actions(account,request_id,digest,receipt) VALUES(?,?,?,?)');
 function page(where,extra={}){
  const row=album.get(where.account),desk=read.get(where.account);
  return {stills:{...where,revision:row?.revision??0,reels:row?JSON.parse(row.reels):[],
    current:desk?.phase==='done'?desk.version:null},...extra};
 }
 const getCreativeStills=(account,ctx)=>page(actor(account,ctx));
 function creativeStillsAction(account,body,ctx){
  const {action,requestId,owner,server,scene,yard,revision,take,index}=parse(body);
  const key=requestId.replaceAll('-','').toLowerCase();
  const digest=createHash('sha256').update(JSON.stringify([action,server,scene,yard,revision,take,index])).digest('hex');
  return transaction(()=>{
   const where=actor(account,ctx);
   if(owner!==account||where.server!==server||where.scene!==scene||where.yard!==yard)
    fail('ROOM','院子、站台或角色已变化，请重开剧照本。');
   const prior=receipt.get(account,key);
   if(prior){
    const saved=JSON.parse(prior.receipt);
    if(prior.digest!==digest||saved.requestId!==requestId)fail('CONFLICT','这次选片与原单不符。');
    return page(where,{replayed:true,receipt:saved});
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
   const {stills}=page(where),{reels,current}=stills;
   const stale=()=>fail('STALE','剧照本已有变化，请重读最新版本。');
   if(revision!==stills.revision)stale();
   let reel=reels.find(r=>r.take===take);
   if(!reel&&action==='snap'){
    if(current!==take)fail('TAKE','请先谢幕，再从回看中拍剧照。');
    if(reels.length>=3)fail('SHELF','剧照本最多收三版演出，请先整理旧版。');
    const desk=read.get(account);
    reel={take,script:JSON.parse(desk.script),finished:desk.finished,shots:[],cover:index};
    reels.unshift(reel);
   }
   if(!reel||index>=reel.script.lines.length)fail('SCENE','请重新选择演出和台词。');
   const slot=reel.shots.indexOf(index);
   if(action==='snap'){
    if(slot!==-1)fail('EXISTS','这句的剧照已在本里。');
    if(reel.shots.length===5)fail('FULL','一版演出最多选五张。');
    reel.shots.push(index);reel.shots.sort((a,b)=>a-b);
   }else{
    if(slot===-1)fail('MISSING','请先收下这张剧照。');
    if(action==='cover'){
     if(reel.cover===index)fail('EXISTS','这张已经是封面。');
     reel.cover=index;
    }else{
     reel.shots.splice(slot,1);
     if(!reel.shots.length)reels.splice(reels.indexOf(reel),1);
     else if(reel.cover===index)reel.cover=reel.shots[0];
    }
   }
   if(store.run(account,revision+1,JSON.stringify(reels)).changes!==1)stale();
   const record={action,requestId,server,scene,yard,take,index,revision:revision+1,
    cover:reel.shots.length?reel.cover:null,total:reel.shots.length,at:now()};
   issue.run(account,key,digest,JSON.stringify(record));
   return page(where,{replayed:false,receipt:record});
  });
 }
 return {getCreativeStills,creativeStillsAction};
}
