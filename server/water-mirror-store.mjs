import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// Independent from citizen tasks and the reading receipts of the similarly
// titled short story. No recorded prize, fee or consumable for this chapter.
const trail=[
  ['book',null],['xiaoma','inn'],['zuozuo','ditch'],['pandaGod','treeHouse'],['mirrorStone','ditch']
];
// The original words are unknown. This is a local clue learned from 作作.
const clue='潮起月明石开';
const fail=(code,message,status=409)=>{throw new ApiError(status,'WATER_MIRROR_'+code,message);};

export function createWaterMirrorStore({db,run,transaction,requireProfile,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS water_mirror_trail(
    account TEXT PRIMARY KEY NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    step INTEGER NOT NULL CHECK(step BETWEEN 1 AND 5)
  )`);
  const find=db.prepare('SELECT step FROM water_mirror_trail WHERE account=?');

  function getWaterMirror(account,ctx){
    const p=requireProfile(account),sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server||p.visitOwner||live.owner||p.visitTeamId||live.teamId)
      fail('ROOM','请先回到公共场景，等位置同步后再翻开任务书。');
    const {server,scene}=p,step=find.get(account)?.step||0;
    const ticket=createHash('sha256').update(JSON.stringify(['water-mirror-1',account,sessionId,server,scene])).digest('hex').slice(0,32);
    return {account,server,scene,ticket,step,clue:step>=3?clue:''};
  }

  function waterMirrorAction(account,body,ctx){
    const {action,ticket,answer}=body||{},index=trail.findIndex(([key])=>action===key);
    const stone=action==='mirrorStone';
    if(index<0||typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
      Array.isArray(body)||Object.keys(body).length!==(stone?3:2)||
      (stone&&(typeof answer!=='string'||answer.length!==clue.length||[...answer].some(c=>!clue.includes(c)))))
      fail('FIELDS','请按笔记上的提示继续。',400);
    return transaction(()=>{
      const page=getWaterMirror(account,ctx);
      if(page.ticket!==ticket)fail('STALE','已经换站或重新登录，请重新翻开任务书。');
      const place=trail[index][1];
      if(place&&page.scene!==place)fail('PLACE','请到笔记里的地点调查。');
      if(page.step!==index&&page.step!==index+1)fail('ORDER','笔记进度有变化，请重新翻开这一页。');
      if(stone&&answer!==clue){
        if(page.step!==index)fail('ORDER','已经解开石块，请翻开结局。');
        return {...page,correct:false};
      }
      if(page.step===index+1)return {...page,correct:true,replayed:true};
      if(isDeploymentDraining?.())fail('PAUSE','服务器更新中，请稍后再试。',503);
      run('INSERT INTO water_mirror_trail(account,step) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET step=excluded.step',
        account,index+1);
      return {...getWaterMirror(account,ctx),correct:true,replayed:false};
    });
  }
  return {getWaterMirror,waterMirrorAction};
}
