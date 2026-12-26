import {ApiError} from './auth.mjs';
import {traced,validId,validPart} from '../public/legacy/canvas/pumpkin/outline.mjs';

// The activity report only mentions helping Yambean in the square.
// Our practice material, patterns, lights and personal shelf are local.
// No harvests, home decor, party attendance or wallet entries are involved.
const deny=(code,explain,status=409)=>{throw new ApiError(status,'PUMPKIN_'+code,explain);};
const uuid=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
function check(body){
  const {action,owner,server,requestId,revision,face,part,points,lamp}=body??{};
  const fields=['action','owner','server','requestId','revision','face','confirmed'];
  if(action==='cut')fields.push('part','points');
  if(action==='light')fields.push('lamp');
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==fields.length||
     !fields.every(k=>Object.hasOwn(body,k))||!['start','cut','discard','light'].includes(action)||
     body.confirmed!==true||typeof owner!=='string'||!Number.isSafeInteger(server)||server<1||
     typeof requestId!=='string'||!uuid.test(requestId)||!Number.isSafeInteger(revision)||revision<0||
     !validId(face)||action==='light'&&!validId(lamp)||action==='cut'&&(!validPart(part)||!traced(face,part,points)))
    deny('FORM','请从地瓜的工作台按顺序描过亮点。',400);
  return body;
}

export function createPumpkinStore({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS pumpkin_boards(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK(revision>0),
    face INTEGER CHECK(face IS NULL OR face BETWEEN 1 AND 3),
    done INTEGER NOT NULL CHECK(done BETWEEN 0 AND 3 AND (face IS NOT NULL OR done=0))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS pumpkin_lamps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    face INTEGER NOT NULL CHECK(face BETWEEN 1 AND 3),
    lamp INTEGER NOT NULL CHECK(lamp BETWEEN 1 AND 3),
    finished INTEGER NOT NULL,PRIMARY KEY(account,face)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS pumpkin_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    key TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,key)
  ) STRICT;`);
  const board=db.prepare('SELECT revision,face,done FROM pumpkin_boards WHERE account=?');
  const shelf=db.prepare('SELECT face,lamp,finished FROM pumpkin_lamps WHERE account=? ORDER BY face');
  const save=db.prepare(`INSERT INTO pumpkin_boards VALUES(?,?,?,?) ON CONFLICT(account)
    DO UPDATE SET revision=excluded.revision,face=excluded.face,done=excluded.done`);
  const place=db.prepare(`INSERT INTO pumpkin_lamps VALUES(?,?,?,?) ON CONFLICT(account,face)
    DO UPDATE SET lamp=excluded.lamp,finished=excluded.finished`);
  const previous=db.prepare('SELECT receipt FROM pumpkin_receipts WHERE account=? AND key=?');
  const store=db.prepare('INSERT INTO pumpkin_receipts VALUES(?,?,?)');
  function getPumpkin(account,ctx){
    const profile=requireProfile(account),{scene,server}=profile;
    const sessionId=ctx?.sessionId,actor=sessionId&&getLiveActor(account,{sessionId});
    if(!actor||scene!=='square'||actor.scene!==scene||actor.server!==server||
       profile.visitOwner||profile.visitTeamId||actor.owner||actor.teamId)
      deny('ROOM','请到盒子广场，等站台和位置同步后再找地瓜。');
    const state=board.get(account)??{revision:0,face:null,done:0};
    return {profile,pumpkin:{account,server,...state,shelf:shelf.all(account)}};
  }
  function pumpkinAction(account,body,ctx){
    const {action,owner,server,requestId,revision,face,part=null,points=null,lamp=null}=check(body);
    const key=requestId.toLowerCase().replaceAll('-','');
    return transaction(()=>{
      const view=getPumpkin(account,ctx),v=view.pumpkin;
      if(account!==owner||v.server!==server)deny('OWNER','账号或站台已变化，请重开工作台。');
      const old=previous.get(account,key);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(receipt.requestId!==requestId||receipt.action!==action||receipt.server!==server||
           receipt.revision!==revision+1||receipt.face!==face||receipt.part!==part||
           receipt.lamp!==lamp||JSON.stringify(receipt.points)!==JSON.stringify(points))
          deny('REUSED','原收据和这次操作不同，请刷新工作台。');
        return {...view,receipt,replayed:true};
      }
      if(isDeploymentDraining?.())deny('WAIT','请稍后再雕刻。',503);
      if(revision!==v.revision)deny('STALE','工作台已经变化，请刷新后继续。');
      const at=now();
      if(action==='start'){
        if(v.face!==null)deny('BUSY','先完成或放下手里的南瓜。');
        save.run(account,revision+1,face,0);
      }else{
        if(v.face!==face)deny('DRAFT','请先选择表情，拿好手里的南瓜。');
        if(action==='cut'){
          if(v.done!==part)deny('ORDER','请按左眼、右眼、嘴巴的顺序雕刻。');
          save.run(account,revision+1,face,part+1);
        }else{
          if(action==='light'){
            if(v.done!==3)deny('EARLY','把两只眼睛和嘴巴都刻好才能点灯。');
            place.run(account,face,lamp,at);
          }
          save.run(account,revision+1,null,0);
        }
      }
      const receipt={requestId,action,server,revision:revision+1,face,part,points,lamp,at};
      store.run(account,key,JSON.stringify(receipt));
      return {...getPumpkin(account,ctx),receipt,replayed:false};
    });
  }
  return {getPumpkin,pumpkinAction};
}
