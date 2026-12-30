import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {transportRule} from './transport-rules.mjs';

// config.xml 469–473 只确认戴帽变身。本机的借还记录不代表取得正式帽子。
const dragons=['10225','10226','10227','10228','10229'];
const protectedForms=new Set([
  '10007','10020','10033','10040','10074','10080','10110','10111','10112','10119','10159','10181','10190','10273',
  '10124','10125','10177','10184','10186','10187','10188',
  'airballon','bee','change','cloud','ghost','ice','meiying_b','mooncake','no7','paopaotun','shark','shituotuo',
  'smile','soul','space','swim','tent','zztest',...dragons
]);
const hat=p=>String(p?.outfit?.hat||p?.hat||'default');
const blocked=p=>protectedForms.has(hat(p))||!!transportRule(hat(p),p);
const fail=(code,message,status=409)=>{throw new ApiError(status,'DRAGON_'+code,message);};
const key=fields=>createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0,32);

// 同场只带当前变身号。原装备始终不动，连同它的权限、期限和移动速度。
export function visibleDragon(profile){
  const d=profile?.dragonTrial;
  return d&&dragons.includes(d.id)&&d.base===hat(profile)&&!blocked(profile)?d.id:null;
}
export function normalizeDragonTrial(profile){
  const d=profile.dragonTrial;
  if(!d)return;
  if(!dragons.includes(d.id)){delete profile.dragonTrial;return;}
  // 换装或旧租件失效后保持卸下，不能因之后又穿回同一顶原帽而自动变身。
  if(!visibleDragon(profile))d.base=null;
}
const actions=['borrow','wear','remove','return'];
function validate(body){
  const {requestId,action,id,ticket,confirmed}=body||{};
  if(!body||Array.isArray(body)||typeof requestId!=='string'||!/^[-\w]{12,80}$/.test(requestId)||
    (action==='check'?Object.keys(body).length!==2:
      Object.keys(body).length!==5||!actions.includes(action)||!dragons.includes(id)||
      typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||confirmed!==true))
    fail('FIELDS','请核对龙帽编号和本次操作。',400);
}
const receipt=r=>({account:r.account,requestId:r.request_id,action:r.action,id:r.hat,version:r.version,
  scene:r.scene,server:r.station,at:r.at});

export function createDragonHats({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining}){
  db.exec("CREATE TABLE IF NOT EXISTS dragon_hat_steps (account TEXT NOT NULL REFERENCES users(account), "+
    "request_id TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN ('borrow','wear','remove','return')), "+
    "hat TEXT NOT NULL CHECK(hat IN ('10225','10226','10227','10228','10229')), "+
    "scene TEXT NOT NULL,station INTEGER NOT NULL,ticket TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>0), "+
    "at INTEGER NOT NULL,PRIMARY KEY(account,request_id),UNIQUE(account,version)) STRICT");
  const last=db.prepare('SELECT * FROM dragon_hat_steps WHERE account=? ORDER BY version DESC LIMIT 1');
  const old=db.prepare('SELECT * FROM dragon_hat_steps WHERE account=? AND request_id=?');
  const add=db.prepare('INSERT INTO dragon_hat_steps(account,request_id,action,hat,scene,station,ticket,version,at) VALUES(?,?,?,?,?,?,?,?,?)');
  function view(p,ctx){
    const {account,scene,server}=p,row=last.get(account),version=row?.version||0;
    const loan=p.dragonTrial?.id??null,wearing=!!visibleDragon(p),baseHat=hat(p),canWear=!blocked(p);
    const ticket=key([account,ctx?.sessionId,scene,server,p.visitOwner,p.visitTeamId,baseHat,loan,wearing,version,canWear]);
    return {account,scene,server,version,loan,wearing,baseHat,canWear,ticket,last:row?receipt(row):null};
  }
  function getDragonHats(account,ctx){
    return {dragonHats:view(requireProfile(account),ctx)};
  }
  function dragonHatsAction(account,body,ctx){
    validate(body);
    const {requestId,action,id,ticket}=body;
    return transaction(()=>{
      const prior=old.get(account,requestId),profile=requireProfile(account);
      if(prior){
        if(action!=='check'&&(prior.action!==action||prior.hat!==id||prior.ticket!==ticket))
          fail('CONFLICT','这张回单对应另一笔试戴操作。');
        return {dragonHats:view(profile,ctx),profile,receipt:receipt(prior),replayed:true};
      }
      if(action==='check')fail('MISSING','尚未查到这张回单，请再看当前试戴状态。',404);
      if(isDeploymentDraining?.())fail('PAUSE','更新中，请稍后重试。',503);
      const {sessionId}=ctx||{},a=sessionId&&getLiveActor(account,{sessionId}),v=view(profile,ctx);
      if(!a||a.server!==v.server||a.scene!==v.scene||a.account!=null&&a.account!==account||
         a.sessionId!=null&&a.sessionId!==sessionId)fail('SCENE','等本人连好当前场景后再操作。');
      if(v.ticket!==ticket)fail('STALE','装扮、站点或借戴记录已变，请重新查看。');
      if(action==='borrow'){
        if(v.loan)fail('HELD','请先归还手中的龙帽。');
        profile.dragonTrial={id,base:null};
      }else{
        if(v.loan!==id)fail('LOAN','请先借到这一顶龙帽。');
        if(action==='wear'){
          if(v.wearing)fail('WORN','你已经变身了。');
          if(!v.canWear)fail('FORM','请先卸下现有变身装扮或交通工具。');
          profile.dragonTrial.base=v.baseHat;
        }else if(action==='remove'){
          if(!v.wearing)fail('OFF','现在没有戴龙帽。');
          profile.dragonTrial.base=null;
        }else delete profile.dragonTrial;
      }
      add.run(account,requestId,action,id,v.scene,v.server,ticket,v.version+1,now());
      persist(profile);
      const dragonHats=view(profile,ctx);
      return {dragonHats,profile,receipt:dragonHats.last,replayed:false};
    });
  }
  return {getDragonHats,dragonHatsAction};
}
