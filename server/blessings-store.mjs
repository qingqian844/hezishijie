import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// Only the route survived. The four selectable verses and the single
// non-transferable bag of five trade goods are local replay rules.
const trail=[['book'],['meet','square'],['xiaoma','inn'],['lonelyGhost','colaShip'],
  ['mimi','ballRoom'],['zuozuo','ditch'],['claim','square'],['open']];
const gifts=['蔬菜','水果','坚果','海鲜','点心'];
const bag=row=>Array.isArray(row)&&String(row[1])==='12013'&&(row.length===2||row.length===3&&row[2]===3);
const fail=(code,message,status=409)=>{throw new ApiError(status,'BLESSING_'+code,message);};

export function createBlessingsStore({db,run,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist}){
  db.exec(`CREATE TABLE IF NOT EXISTS blessing_route(
    account TEXT PRIMARY KEY NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    step INTEGER NOT NULL CHECK(step BETWEEN 1 AND 8), cards TEXT NOT NULL, receipt TEXT NOT NULL
  ) STRICT`);
  const find=db.prepare('SELECT step,cards,receipt FROM blessing_route WHERE account=?');
  function view(account,ctx){
    const profile=requireProfile(account),sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    const {scene,server}=profile;
    if(!live||live.scene!==scene||live.server!==server||profile.visitOwner||live.owner||profile.visitTeamId||live.teamId)
      fail('ROOM','请先回到公共场景，等位置同步再来送祝福。');
    const state=find.get(account),step=state?.step||0,cards=state?JSON.parse(state.cards):[];
    const ticket=createHash('sha256').update(JSON.stringify(['blessings-1',account,sessionId,server,scene,step])).digest('hex').slice(0,32);
    return {profile,blessing:{account,scene,server,step,ticket,cards}};
  }
  function blessingsAction(account,body,ctx){
    const {action,requestId,ticket,card}=body||{},index=trail.findIndex(([name])=>action===name);
    const delivery=index>=2&&index<=5;
    if(index<0||Array.isArray(body)||typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId)||
      typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||Object.keys(body).length!==(delivery?4:3)||
      delivery&&(!Number.isInteger(card)||card<0||card>3))
      fail('FIELDS','请用手册里的贺卡送祝福。',400);
    return transaction(()=>{
      const current=view(account,ctx),{profile,blessing:v}=current;
      const last=find.get(account)?.receipt,receipt=last&&JSON.parse(last);
      if(receipt?.requestId===requestId){
        if(receipt.ticket!==ticket||receipt.action!==action||receipt.card!==card||receipt.after!==v.ticket)
          fail('CONFLICT','这张回执已经用过，请重新查看。');
        return {...current,receipt,replayed:true};
      }
      if(v.ticket!==ticket||v.step!==index)fail('ORDER','手册或位置已经变化，请重新查看。');
      if(trail[index][1]&&v.scene!==trail[index][1])fail('PLACE','请当面送祝福，先去手册标出的地点吧。');
      if(isDeploymentDraining?.())fail('PAUSE','服务器更新中，请稍后再试。',503);
      if(delivery)v.cards.push(card);
      const changed=index>=6,items=profile.inventory.items;
      if(action==='claim'){
        if(items.length>=10000)fail('FULL','背包要留一个空位才能领福袋，整理后再来。');
        items.push(['福袋','12013',3]);
      }else if(action==='open'){
        const slot=items.findIndex(bag);
        if(slot<0)fail('MISSING','请先找回福袋。');
        if(items.length+gifts.length-1>10000)fail('FULL','拆福袋要再留四个空位，整理后再来。');
        items.splice(slot,1,...gifts.map((name,i)=>[name+'年货',String(12015+i),3]));
      }
      if(changed)persist(profile);
      run(`INSERT INTO blessing_route(account,step,cards,receipt) VALUES(?,?,?,'')
        ON CONFLICT(account) DO UPDATE SET step=excluded.step,cards=excluded.cards`,account,index+1,JSON.stringify(v.cards));
      const next=view(account,ctx),saved={action,requestId,ticket,after:next.blessing.ticket,step:index+1,changed,...(delivery?{card}:{})};
      run('UPDATE blessing_route SET receipt=? WHERE account=?',JSON.stringify(saved),account);
      return {...next,receipt:saved,replayed:false};
    });
  }
  return {getBlessings:view,blessingsAction};
}
