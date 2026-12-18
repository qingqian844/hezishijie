import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {magicCount,propUnits} from './magic-catalog.mjs';
import {effectiveHat} from './transport-rules.mjs';

const itemId='16010',pageSize=12,frames=new Set(['honey','sea','mint']);
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const keys=['action','requestId','account','server','scene','skin','hat','x','y','direction','zoom','frame'];
const int=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const fail=(code,message,status=409)=>{throw new ApiError(status,code,message);};
function validate(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==keys.length||
     keys.some(k=>!Object.hasOwn(b,k))||b.action!=='shoot'||
     typeof b.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(b.requestId)||
     ![b.account,b.scene,b.hat,b.skin].every(v=>typeof v==='string'&&v.length&&v.length<=80)||
     !int(b.server,1,Number.MAX_SAFE_INTEGER)||!int(b.direction,0,7)||!int(b.zoom,1,3)||
     !int(b.x,36,988)||!int(b.y,110,604)||!frames.has(b.frame))
    fail('CAMERA_FIELDS','请选择有效的取景位置、朝向、大小和相框。',400);
}

// No uploaded images, DOM, player coordinates or visitor information. The
// only client-selected details are the staging of the portrait on the set.
export function cameraPrint(row){
  return {scene:row.scene,skin:row.skin,hat:row.hat,x:row.x,y:row.y,
    direction:row.direction,zoom:row.zoom,frame:row.frame,takenAt:row.taken_at};
}
function photo(row){return {id:row.photo_id,...cameraPrint(row)};}
function appearance(p){return {scene:p.scene,hat:effectiveHat(p),skin:p.skin};}
function remaining(p){return magicCount(p.inventory.items,itemId);}

export function createCameraStore({db,requireProfile,getLiveActor,now,transaction,persist,isDeploymentDraining}){
  // Immutable recipes, not binary files in a user's profile. The private
  // request key stays available for retries even after a scene change.
  db.exec(`CREATE TABLE IF NOT EXISTS camera_photos(
    serial INTEGER PRIMARY KEY,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    photo_id TEXT NOT NULL UNIQUE, request_id TEXT NOT NULL, server INTEGER NOT NULL,
    scene TEXT NOT NULL, skin TEXT NOT NULL, hat TEXT NOT NULL,
    x INTEGER NOT NULL, y INTEGER NOT NULL, direction INTEGER NOT NULL, zoom INTEGER NOT NULL,
    frame TEXT NOT NULL,taken_at INTEGER NOT NULL, UNIQUE(account,request_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS camera_album ON camera_photos(account,serial DESC);`);
  const byRequest=db.prepare('SELECT * FROM camera_photos WHERE account=? AND request_id=?');
  const cursor=db.prepare('SELECT serial FROM camera_photos WHERE account=? AND photo_id=?');
  const total=db.prepare('SELECT count(*) AS n FROM camera_photos WHERE account=?');
  const list=db.prepare('SELECT * FROM camera_photos WHERE account=? AND serial<? ORDER BY serial DESC LIMIT ?');
  const insert=db.prepare(`INSERT INTO camera_photos(account,photo_id,request_id,server,scene,skin,hat,x,y,direction,zoom,frame,taken_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  function inRoom(p,context){
    const live=context?.sessionId&&getLiveActor(p.account,{sessionId:context.sessionId});
    return !!live&&p.server===live.server&&p.scene===live.scene&&
      (p.visitOwner||'')===(live.owner||'')&&(p.visitTeamId??null)===(live.teamId??null)&&
      !['dada','story1act1'].includes(p.scene);
  }
  function getCamera(account,context,before){
    const p=requireProfile(account);
    let end=Number.MAX_SAFE_INTEGER;
    if(before!==undefined){
      end=typeof before==='string'&&uuid.test(before)&&cursor.get(account,before)?.serial;
      if(!end)fail('CAMERA_CURSOR','请从最新照片重新翻页。',400);
    }
    const rows=list.all(account,end,pageSize+1),photos=rows.slice(0,pageSize).map(photo);
    return {account,server:p.server,...appearance(p),ready:inRoom(p,context),serverTime:now(),
      remaining:remaining(p),photos,before:rows.length>pageSize?photos.at(-1).id:null,total:total.get(account).n};
  }
  function cameraAction(account,b,context){
    validate(b);
    return transaction(()=>{
      const p=requireProfile(account);
      if(account!==b.account)fail('CAMERA_CHANGED','账号已变化，请重新取景。');
      const old=byRequest.get(account,b.requestId);
      if(old){
        if(keys.slice(3).some(k=>old[k]!==b[k]))fail('CAMERA_REUSE','这次快门已使用，请重新取景。');
        return {profile:p,remaining:remaining(p),photo:photo(old),replayed:true};
      }
      if(isDeploymentDraining())fail('DEPLOYMENT_DRAIN','正在更新，请稍后拍照。',503);
      if(!inRoom(p,context))fail('CAMERA_ROOM','请回到普通场景，等房间连好后再拍。');
      const {scene,hat,skin}=appearance(p);
      if(p.server!==b.server||scene!==b.scene||hat!==b.hat||skin!==b.skin)
        fail('CAMERA_CHANGED','你的装扮、场景或服务器变了，请重新取景。');
      const rows=p.inventory.items,index=rows.findIndex(r=>Array.isArray(r)&&r[1]===itemId&&propUnits(r));
      if(index<0)fail('CAMERA_EMPTY','照相机已经用完了，可以到盒子商城补充。');
      const units=propUnits(rows[index]);
      if(units===1)rows.splice(index,1);else rows[index][3]=units-1;
      const id=randomUUID(),takenAt=now();
      insert.run(account,id,b.requestId,p.server,scene,skin,hat,b.x,b.y,b.direction,b.zoom,b.frame,takenAt);
      persist(p);
      return {profile:p,remaining:remaining(p),photo:photo(byRequest.get(account,b.requestId)),replayed:false};
    });
  }
  return {getCamera,cameraAction};
}
