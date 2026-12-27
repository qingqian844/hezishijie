// 《黑白的盒子世界》两章共用一本手记。开头三幕回顾怪博士的行动，
// 十颗宝石和十天十夜只在故事里出现。第二章亲自跑线，三天不作倒计时。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {mineralFor} from './mining-catalog.mjs';

const route=[
  ['rune'],['borrow'],['fade'],
  ['panda','treeHouse'],['mayor','townHall'],['crystal','treeHouse'],
  ['teacher','6'],['book','6'],['brew','mouth']
];
const stone='12033';
const fail=(kind,message,status=409)=>{throw new ApiError(status,'COLOUR_'+kind,message);};
const stamp=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32);
const fields=['action','step','confirmed','ticket','requestId'];
function parse(body){
  const brew=body?.action==='brew';
  const names=brew?[...fields,'itemId','quantity']:fields;
  if(!body||typeof body!=='object'||Array.isArray(body)||
     Object.keys(body).length!==names.length||!names.every(k=>Object.hasOwn(body,k))||
     body.confirmed!==true||!route.some(([action])=>action===body.action)||
     !Number.isSafeInteger(body.step)||body.step<0||body.step>route.length||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
     typeof body.requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(body.requestId)||
     brew&&(body.itemId!==stone||body.quantity!==1))
    fail('FIELDS','请从手记确认当前线索和所需材料。',400);
  return body;
}

// 矿石寄售时已从背包移到货架托管。只认个人矿石栏的真实行，兼容旧号 6。
const spinel=row=>Array.isArray(row)&&(typeof row[0]==='string'||Number.isSafeInteger(row[0]))&&
  mineralFor(row[0])?.id===stone;
const cost=row=>row?.step===route.length?{id:stone,count:1,before:row.held,after:row.held-1}:null;
function entry(row){
  return {action:route[row.step-1][0],scene:row.scene,server:row.server,at:row.at};
}
function receipt(row){
  return {...entry(row),step:row.step,requestId:row.request_id,ticket:row.ticket,cost:cost(row)};
}

export function createColourStory({db,transaction,requireProfile,getLiveActor,persist,now,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS colour_story_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    step INTEGER NOT NULL CHECK(step BETWEEN 1 AND 9),
    scene TEXT NOT NULL,server INTEGER NOT NULL,at INTEGER NOT NULL,
    request_id TEXT NOT NULL,ticket TEXT NOT NULL,scope TEXT NOT NULL,
    held INTEGER,CHECK((step=9 AND held IS NOT NULL AND held>0) OR (step<9 AND held IS NULL)),
    PRIMARY KEY(account,step),UNIQUE(account,request_id)
  ) STRICT;`);
  const records=db.prepare('SELECT * FROM colour_story_steps WHERE account=? ORDER BY step');
  const add=db.prepare(`INSERT INTO colour_story_steps(account,step,scene,server,at,request_id,ticket,scope,held)
    VALUES(?,?,?,?,?,?,?,?,?)`);
  function inspect(account,ctx){
    const profile=requireProfile(account),{scene,server,visitOwner,visitTeamId}=profile;
    const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||
       (live.teamId??null)!==(visitTeamId??null))
      fail('ROOM','角色或站台还没连好，请稍后再翻手记。');
    const rows=records.all(account),step=rows.length;
    if((profile.colourStory?.step??0)!==step||rows.some((r,i)=>r.step!==i+1||route[i][1]&&r.scene!==route[i][1]))
      fail('RECORD','剧情进度与手记不符，请重新核对。');
    const gems=profile.inventory.gems;
    if(!Array.isArray(gems))fail('RECORD','矿石背包记录不完整，请先核对存档。');
    const held=gems.filter(spinel).length;
    const scope=stamp(['colour-room:1',account,sessionId,scene,server,visitOwner||'',visitTeamId??null]);
    // 最后一步绑定提炼前的背包与版本。原单查回用当时的票，不受后续库存变化影响。
    const ticket=stamp(['colour-story:1',scope,step,...(step===route.length-1?[profile.revision,gems]:[])]);
    const story={account,scene,server,ticket,step,held,done:step===route.length,
      history:rows.map(entry),cost:cost(rows.at(-1))};
    return {profile,story,scope,rows};
  }
  function getColourStory(account,ctx){
    return transaction(()=>{
      const {profile,story}=inspect(account,ctx);
      return {profile,story};
    });
  }
  function colourStoryAction(account,body,ctx){
    const {action,step,ticket,requestId}=parse(body);
    return transaction(()=>{
      const {profile,story,scope,rows}=inspect(account,ctx),{scene,server}=story;
      const old=rows.find(r=>r.request_id===requestId);
      if(old){
        if(old.scope!==scope||old.step!==step+1||old.ticket!==ticket||entry(old).action!==action)
          fail('CONFLICT','这张回执属于另一条线索或原来的房间，请重读手记。');
        return {profile,story,receipt:receipt(old),replayed:true};
      }
      if(story.done||story.step!==step||route[step][0]!==action)
        fail('ORDER','线索有变化，请从手记的下一步继续。');
      if(profile.visitOwner||profile.visitTeamId!=null||route[step][1]&&route[step][1]!==scene)
        fail('PLACE','请到手记标出的地点继续，过场可以在公共场景阅读。');
      if(ticket!==story.ticket)fail('STALE','站台、登录或背包有变化，请重新核对。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再继续。',503);
      const brew=action==='brew';
      if(brew){
        const bag=profile.inventory.gems,index=bag.findIndex(spinel);
        if(index<0)fail('STONE','配方还缺一颗尖晶石，可从花生星球矿场带回来。');
        bag.splice(index,1);
      }
      profile.colourStory={step:step+1};
      persist(profile);
      if(add.run(account,step+1,scene,server,now(),requestId,ticket,scope,brew?story.held:null).changes!==1)
        fail('RECORD','手记未写入，请稍后重试。');
      const next=inspect(account,ctx);
      if(next.story.step!==step+1||next.story.held!==story.held-(brew?1:0))
        fail('RECORD','请重新核对材料和手记。');
      return {profile:next.profile,story:next.story,receipt:receipt(next.rows[step]),replayed:false};
    });
  }
  return {getColourStory,colourStoryAction};
}
