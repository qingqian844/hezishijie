import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {magicCount} from './magic-catalog.mjs';
import {cameraPrint} from './camera-store.mjs';

const stops=['1','treeHouse','5','volcano'];
const actions=['enrol',...stops.flatMap(()=>['brief','file']),'deliver'];
const fail=(code,message,status=409)=>{throw new ApiError(status,'REPORTERS_'+code,message);};
const completed=step=>Math.max(0,Math.min(4,Math.floor((step-1)/2)));

// Only the story cursor belongs to the profile. Store four references to the
// photographer's own private album, not copies or entries on the public wall.
export function createReportersStore({db,one,run,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist}){
  db.exec(`CREATE TABLE IF NOT EXISTS reporter_trail(
    account TEXT PRIMARY KEY NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    baseline INTEGER NOT NULL, shots TEXT NOT NULL, receipt TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS camera_scene_order ON camera_photos(account,scene,serial DESC);`);
  const record=a=>one('SELECT * FROM reporter_trail WHERE account=?',a);
  function getReporters(account,ctx){
    const profile=requireProfile(account),sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    const {scene,server,pressTrail:step=0}=profile;
    if(!live||live.scene!==scene||live.server!==server||profile.visitOwner||live.owner||profile.visitTeamId||live.teamId)
      fail('ROOM','请回到公共场景，等位置同步后再来。');
    const row=record(account),shots=row?JSON.parse(row.shots):[];
    const prints=shots.map(id=>one('SELECT * FROM camera_photos WHERE account=? AND photo_id=?',account,id));
    if(!Number.isInteger(step)||step<0||step>10||!!step!==!!row||prints.length!==completed(step)||
       prints.some((photo,i)=>photo?.scene!==stops[i]))fail('ALBUM','采访记录核对不上，请重新打开手册。');
    const fresh=actions[step]==='file'&&one(`SELECT * FROM camera_photos
      WHERE account=? AND scene=? AND serial>? ORDER BY serial DESC LIMIT 1`,account,stops[prints.length],row.baseline);
    const ticket=createHash('sha256').update(JSON.stringify(['press-1',account,sessionId,server,scene,step])).digest('hex').slice(0,32);
    return {profile,reporters:{account,scene,server,step,ticket,cameras:magicCount(profile.inventory.items,'16010'),
      prints:prints.map(cameraPrint),ready:fresh?{id:fresh.photo_id,...cameraPrint(fresh)}:null}};
  }

  function reportersAction(account,body,ctx){
    const {action,ticket,requestId,photoId}=body||{},file=action==='file';
    if(!actions.includes(action)||Array.isArray(body)||Object.keys(body).length!==(file?4:3)||
       typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
       typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId)||
       file&&(typeof photoId!=='string'||!/^[a-f0-9-]{36}$/.test(photoId)))fail('FIELDS','请从通讯手册重新确认。',400);
    return transaction(()=>{
      const before=getReporters(account,ctx),{profile:p,reporters:v}=before;
      const row=record(account),last=row&&JSON.parse(row.receipt);
      if(last?.requestId===requestId){
        if(last.action!==action||last.ticket!==ticket||last.after!==v.ticket||last.photoId!==photoId)
          fail('CONFLICT','回执已经变化，请重新查看。');
        return {...before,receipt:last,replayed:true};
      }
      if(p.marianaAlert!==3)fail('LETTER','请先把土鱼沟的照片交给市长。');
      if(v.ticket!==ticket||actions[v.step]!==action)fail('ORDER','任务或场景已改变，请重新确认。');
      const place=action==='enrol'||action==='deliver'?'townHall':stops[v.prints.length];
      if(place!==v.scene)fail('PLACE','请到手册标记的地点。');
      if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新。',503);
      if(file&&v.ready?.id!==photoId)fail('PHOTO','请核对本次采访后在这里拍的最新照片。');
      const shots=row?JSON.parse(row.shots):[];
      if(file)shots.push(photoId);
      // Serial position, not client time: an old shot or a replayed shutter
      // receipt can never count, even if several shots share a timestamp.
      const baseline=action==='brief'?one('SELECT COALESCE(MAX(serial),0) AS n FROM camera_photos WHERE account=?',account).n:0;
      p.pressTrail=v.step+1;persist(p);
      run(`INSERT INTO reporter_trail(account,baseline,shots,receipt) VALUES(?,?,?,'{}')
        ON CONFLICT(account) DO UPDATE SET baseline=excluded.baseline,shots=excluded.shots`,account,baseline,JSON.stringify(shots));
      const next=getReporters(account,ctx);
      const receipt={requestId,ticket,action,changed:true,after:next.reporters.ticket,step:p.pressTrail,...(file?{photoId}:{})};
      run('UPDATE reporter_trail SET receipt=? WHERE account=?',JSON.stringify(receipt),account);
      return {...next,receipt,replayed:false};
    });
  }
  return {getReporters,reportersAction};
}
