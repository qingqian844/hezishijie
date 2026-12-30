import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 2012-06-14 只记来客、奶酪、误认、归还与原谅。地点衔接、脚印和问答是本机叙事。
// 12832 仅作故事线索。与玩家库存、市长的袜子 12006、旧节日线和奖品完全分开。
const ship='colaShip',tree='treeHouse';
const route=[
  ['listen',ship,null],
  ['guests',ship,['pandaGod','cheeseMouse']],
  ['cheese',ship,'12832'],
  ['ask',tree,'12832'],
  ['tracks',tree,[1,2,3]],
  ['mistake',tree,'sock'],
  ['return',ship,'pair'],
  ['forgive',ship,null]
];
const fail=(code,message,status=409)=>{throw new ApiError(status,'FATHER_'+code,message);};
const valid=v=>typeof v==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(v);
const damaged=()=>fail('RECORD','故事手记不完整，请稍后重新查看。');
// 只提示原地图许可的路线。太空头盔也可经黑洞登船，已在船内无需再戴鲨鱼帽。
function shipRoute(p){
  const hat=String(p.outfit?.hat||p.hat||'');
  if(p.scene==='colaShip')return 'here';
  if(['space','10007'].includes(hat))return 'blackHole';
  return ['shark','10033'].includes(hat)?'8':null;
}
function fields(b){
  const {requestId,action,ticket,step,confirmed,pick}=b||{};
  if(!b||Array.isArray(b)||!valid(requestId)||Object.keys(b).length!==(action==='check'?2:6)||
    action!=='check'&&(!Number.isInteger(step)||step<0||step>=route.length||action!==route[step][0]||
      confirmed!==true||typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket)||!Object.hasOwn(b,'pick')||
      pick!==null&&typeof pick!=='string'&&!Array.isArray(pick)))
    fail('FIELDS','请按手记提示选择线索。',400);
}

export function createFatherGift({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS father_gift_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,step INTEGER NOT NULL CHECK(step BETWEEN 0 AND 7),
    action TEXT NOT NULL,scene TEXT NOT NULL,station INTEGER NOT NULL,
    pick TEXT NOT NULL CHECK(json_valid(pick)),ticket TEXT NOT NULL,at INTEGER NOT NULL,
    PRIMARY KEY(account,request_id),UNIQUE(account,step)) STRICT`);
  const read=db.prepare('SELECT * FROM father_gift_steps WHERE account=? ORDER BY step');
  const insert=db.prepare(`INSERT INTO father_gift_steps(account,request_id,step,action,scene,station,pick,ticket,at)
    VALUES(?,?,?,?,?,?,?,?,?)`);
  function inspect(account,ctx){
    const p=requireProfile(account),{scene,server}=p;
    const rows=read.all(account),step=rows.length;
    const history=rows.map((row,i)=>{
      const rule=route[i];
      if(!rule||i!==row.step||rule[0]!==row.action||rule[1]!==row.scene||row.pick!==JSON.stringify(rule[2]))damaged();
      return {account,scene:row.scene,server:row.station,step:i,action:row.action,pick:JSON.parse(row.pick),
        requestId:row.request_id,at:row.at};
    });
    const via=shipRoute(p);
    const ticket=createHash('sha256').update(JSON.stringify(['father-gift',account,scene,server,step,ctx?.sessionId,via]))
      .digest('hex').slice(0,32);
    return {p,rows,packet:{story:{account,scene,server,step,via,ticket,history,
      cheese:step>=3?'12832':null,socks:step>=7?'returned':step>=6?'mouse':null,done:step===route.length},
      serverTime:now()}};
  }
  function fatherGiftAction(account,body,ctx){
    fields(body);
    const {action,step,pick,ticket,requestId}=body;
    return transaction(()=>{
      const {p,rows,packet}=inspect(account,ctx),{story,serverTime}=packet;
      const old=rows.find(row=>row.request_id===requestId);
      if(old){
        if(action!=='check'&&(old.action!==action||step!==old.step||ticket!==old.ticket||old.pick!==JSON.stringify(pick)))
          fail('CONFLICT','这张回单属于手记里的另一步。');
        return {...packet,receipt:story.history[old.step],replayed:true};
      }
      if(action==='check')fail('MISSING','这一步还没有登记。',404);
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，稍后再继续吧。',503);
      if(step!==story.step||ticket!==story.ticket)fail('STALE','进度或所在站已改变，请重读手记。');
      const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
      const [,scene,expected]=route[step];
      if(!live||live.scene!==scene||p.scene!==scene||live.server!==p.server||live.owner||live.teamId||
        p.visitOwner||p.visitTeamId||live.sessionId!=null&&live.sessionId!==sessionId||
        live.account!=null&&live.account!==account)
        fail('ROOM',scene===ship?'请回可乐飞船找到小幽灵。':'请回魔法树屋找到 Panda 神。');
      if(JSON.stringify(pick)!==JSON.stringify(expected))fail('CLUE','线索还没对上，再听听他们怎么说。');
      if(insert.run(account,requestId,step,action,scene,p.server,JSON.stringify(pick),ticket,serverTime).changes!==1)damaged();
      const next=inspect(account,ctx).packet,receipt=next.story.history[step];
      if(next.story.step!==step+1||receipt?.requestId!==requestId)damaged();
      return {...next,receipt,replayed:false};
    });
  }
  return {getFatherGift:(account,ctx)=>transaction(()=>inspect(account,ctx).packet),fatherGiftAction};
}
