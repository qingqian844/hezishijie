import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {phantomIds} from './transport-rules.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'PHANTOM_'+code,message);};

// 第 46 期盒报与物品 10181：兑换起一个月。按中国日历同日同刻，
// 下个月没有同日时取月末，不随服务器时区和夏令时变动。
export function phantomUntil(start){
  const offset=8*3600000,date=new Date(start+offset),day=date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()+1);
  const end=new Date(date);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  date.setUTCDate(Math.min(day,end.getUTCDate()));
  return date.getTime()-offset;
}

// No real-world scratch codes. A completed local journal is the only ticket.
export function createPhantomStore({db,run,transaction,now,requireProfile,getLiveActor,persist,reserved,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS phantom_cards(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    started INTEGER NOT NULL,expires INTEGER NOT NULL CHECK(expires>started)
  ) STRICT`);
  const journal=db.prepare("SELECT COUNT(*) AS pages,MAX(place) AS last FROM lightyear_pages WHERE account=?");
  const receipt=db.prepare('SELECT started,expires FROM phantom_cards WHERE account=?');
  function inspect(p,ctx){
    const {account,scene,server}=p,sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||scene!=='bank'||live.scene!==scene||live.server!==server||p.visitOwner||live.owner||p.visitTeamId||live.teamId)
      fail('ROOM','请到巴拉布城东的银行使用刮刮机。');
    const {pages,last}=journal.get(account),gate=pages===4&&last===4,card=receipt.get(account);
    const owned=p.inventory.caps.filter(row=>phantomIds.includes(row[0]));
    const row=owned.find(r=>r[0]===p.outfit?.hat)||owned[0],hat=row?.[0]||'';
    const state=row?(row[4]==='phantom-book-v1'&&hat==='10181'?'active':'owned'):
      card?(card.expires<=now()?'expired':'used'):gate?'ready':'locked';
    const ticket=createHash('sha256').update(JSON.stringify(['phantom-1',account,sessionId,server,scene,gate])).digest('hex').slice(0,32);
    return {account,scene,server,ticket,pages,gate,state,hat,worn:!!hat&&p.outfit?.hat===hat,
      expires:state==='owned'?0:card?.expires||0};
  }
  function getPhantom(account,ctx){return inspect(requireProfile(account),ctx);}
  function redeemPhantom(account,body,ctx){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==2||
      body.confirm!==true||typeof body.ticket!=='string'||!/^[0-9a-f]{32}$/.test(body.ticket))
      fail('FIELDS','请在刮刮机确认兑换。',400);
    return transaction(()=>{
      const p=requireProfile(account),card=inspect(p,ctx);
      if(body.ticket!==card.ticket)fail('STALE','你已经换站或重新登录，请重新打开刮刮机。');
      if(receipt.get(account))return {card,profile:p,replayed:true};
      if(card.hat)fail('OWNED','你已经有魅影啦，不需要重复兑换。');
      if(!card.gate)fail('LOCK','请先点亮不死光年的星光之门。');
      if(isDeploymentDraining?.())fail('PAUSE','服务器更新中，请稍后再来兑换。',503);
      if(phantomIds.some(id=>reserved(account,id)))fail('RESERVED','请先从跳蚤市场取回魅影。');
      if(p.inventory.caps.length>=10000)fail('FULL','背包已满，请先整理盒帽。');
      const started=now(),expires=phantomUntil(started);
      run('INSERT INTO phantom_cards(account,started,expires) VALUES(?,?,?)',account,started,expires);
      p.inventory.caps.push(['10181','魅影',0,expires,'phantom-book-v1']);
      persist(p);
      return {card:inspect(p,ctx),profile:p,replayed:false};
    });
  }
  return {getPhantom,redeemPhantom};
}
