// 麻辣课堂第二课。原公告说明花粉和恶魔石的来源，重温每次各用一份。
// 只将标记过的两地胜利战报计入新材料，旧战报、砂砾石和赛季积分不参与折算。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {FARM_POLLEN,pollenStock} from './farm-pollen-store.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'BOTTLE_'+code,message);};
const inputs=['action','colour','ticket','requestId','confirmed'];
function parse(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==inputs.length||
     !inputs.every(key=>Object.hasOwn(body,key))||body.action!=='mix'||body.confirmed!==true||
     typeof body.requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(body.requestId)||
     typeof body.ticket!=='string'||!/^[0-9a-f]{32}$/.test(body.ticket))
    fail('FIELDS','请重新核对两种材料，再确认放入魔法瓶。',400);
  if(!FARM_POLLEN.colours.some(c=>c.id===body.colour))fail('COLOUR','请选择一种花粉。',400);
  return body;
}

// 一场实战只认一个来源编号，不从最近一场战斗、首次通关或个人名片推测库存。
const drops=`source_kind='expedition' AND json_extract(payload,'$.demonStone.quantity')=1
  AND json_extract(payload,'$.outcome')='won' AND json_extract(payload,'$.depth')=0
  AND ((json_extract(payload,'$.areaId')=2401 AND json_extract(payload,'$.scene')='gravelDesert')
    OR (json_extract(payload,'$.areaId')=2402 AND json_extract(payload,'$.scene')='illusionSwamp'))`;
function init(db){
  db.exec(`CREATE INDEX IF NOT EXISTS magic_bottle_wins ON kunta_events(account,source_id) WHERE ${drops};
  CREATE TABLE IF NOT EXISTS magic_bottle_notes(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,number INTEGER NOT NULL CHECK(number>0),
    colour TEXT NOT NULL CHECK(colour IN ('white','red','purple','three','five','seven')),
    mixed_at INTEGER NOT NULL,server INTEGER NOT NULL,ticket TEXT NOT NULL,
    stones INTEGER NOT NULL CHECK(stones>0),held INTEGER NOT NULL CHECK(held>0),
    times INTEGER NOT NULL CHECK(times>=0 AND times<number),
    PRIMARY KEY(account,request_id),UNIQUE(account,number)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS magic_bottle_colours ON magic_bottle_notes(account,colour);`);
}
function receipt(row){
  const {colour,ticket,server,number,held,stones,times}=row;
  return {action:'mix',requestId:row.request_id,colour,ticket,scene:'4',server,number,at:row.mixed_at,
    before:{stones,held,times},after:{stones:stones-1,held:held-1,times:times+1}};
}

export function createMagicBottle({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining}){
  init(db);
  const member=db.prepare('SELECT 1 FROM kunta_state WHERE account=?');
  const wins=db.prepare('SELECT count(DISTINCT source_id) AS n FROM kunta_events WHERE account=? AND '+drops);
  const farm=db.prepare('SELECT data FROM farms WHERE account=?');
  // 只改选定的库存，不推进作物和蝴蝶计时，不向访客动态写入私人的实验记录。
  const spend=db.prepare(`UPDATE farms SET data=json_set(data,?,CAST(? AS INTEGER)),updated_at=?
    WHERE account=? AND json_extract(data,?)=?`);
  const counts=db.prepare('SELECT colour,count(*) AS times FROM magic_bottle_notes WHERE account=? GROUP BY colour');
  const latest=db.prepare(`SELECT number,colour,mixed_at AS at FROM magic_bottle_notes
    WHERE account=? ORDER BY number DESC LIMIT 1`);
  const prior=db.prepare('SELECT * FROM magic_bottle_notes WHERE account=? AND request_id=?');
  const add=db.prepare(`INSERT INTO magic_bottle_notes(account,request_id,number,colour,mixed_at,server,ticket,stones,held,times)
    VALUES(?,?,?,?,?,?,?,?,?,?)`);
  function inspect(account,ctx){
    const {scene,server,visitOwner,visitTeamId}=requireProfile(account);
    const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.server!==server||live.scene!==scene||visitOwner||visitTeamId!=null||live.owner||live.teamId!=null)
      fail('ROOM','请等当前角色和站台连接好。');
    if(scene!=='4')fail('PLACE','请到巴拉布城东找啾啾上实验课。');
    const enrolled=!!member.get(account),saved=farm.get(account);
    const stock=pollenStock(saved?JSON.parse(saved.data):{});
    const book=new Map(counts.all(account).map(row=>[row.colour,row.times]));
    const rows=FARM_POLLEN.colours.map(({id,name})=>({id,name,held:stock[id],times:book.get(id)??0}));
    const total=rows.reduce((sum,row)=>sum+row.times,0),last=latest.get(account);
    const earned=wins.get(account).n,stones=earned-total;
    if(!Number.isSafeInteger(stones)||stones<0||!enrolled&&earned>0||total!==(last?.number??0))
      fail('RECORD','实验记录与战报不符，请重新核对。');
    const ticket=createHash('sha256').update(JSON.stringify(['bottle:1',account,sessionId,scene,server,
      enrolled,stones,total,rows])).digest('hex').slice(0,32);
    return {account,scene,server,ticket,stones,enrolled,total,rows,last:last?{...last}:null};
  }
  function getMagicBottle(account,ctx){
    return transaction(()=>({bottle:inspect(account,ctx)}));
  }
  function magicBottleAction(account,body,ctx){
    const {requestId,colour,ticket}=parse(body);
    return transaction(()=>{
      const bottle=inspect(account,ctx),{server,stones,total}=bottle;
      const old=prior.get(account,requestId);
      if(old){
        if(old.colour!==colour||old.ticket!==ticket||old.server!==server)
          fail('CONFLICT','请回到原站台，按原先选择的材料核对实验单。');
        return {bottle,receipt:receipt(old),replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再做实验。',503);
      if(ticket!==bottle.ticket)fail('STALE','材料或站台有变化，请重新查看。');
      if(!bottle.enrolled||!stones)fail('STONES','还缺一颗恶魔石，先去挑战浮石小怪吧。');
      const {held,times}=bottle.rows.find(row=>row.id===colour);
      if(!held)fail('POLLEN','这种花粉还不够，请换一种或到农场收取花粉。');
      const time=now(),field='$.pollen.'+colour;
      if(spend.run(field,held-1,time,account,field,held).changes!==1)
        fail('STALE','花粉库存有变化，请重新查看。');
      if(add.run(account,requestId,total+1,colour,time,server,ticket,stones,held,times).changes!==1)
        fail('RECORD','实验单未保存，请稍后重试。');
      const next=inspect(account,ctx),row=next.rows.find(v=>v.id===colour);
      if(next.stones!==stones-1||row.held!==held-1||row.times!==times+1||next.total!==total+1)
        fail('RECORD','材料与实验单不符，请重新核对。');
      return {bottle:next,receipt:receipt(prior.get(account,requestId)),replayed:false};
    });
  }
  return {getMagicBottle,magicBottleAction};
}
