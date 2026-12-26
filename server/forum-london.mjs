import {ApiError} from './auth.mjs';
import {MINING_RULES,mineralFor} from './mining-catalog.mjs';

// The 2012-07-05 to 07-11 forum post (396676) asks four questions.
// The two moon diamonds are for participation, regardless of the forecast.
// This local numbered board has no connection to the weekly Tuitui polls.
const topic=396676,gem=mineralFor('12028');
const fail=(code,text,status=409)=>{throw new ApiError(status,'FORUM_LONDON_'+code,text);};
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const list=a=>Array.isArray(a)&&a.length>0&&a.length<=36&&
  a.every((n,i)=>natural(n)&&n>=1&&n<=36&&(!i||n>a[i-1]));
const exact=(o,keys)=>!!o&&!Array.isArray(o)&&typeof o==='object'&&Object.keys(o).length===keys.length&&
  keys.every(k=>Object.hasOwn(o,k));
function checked(body){
  const {action,owner,server,ticket,requestId,version,page,confirmed,answers}=body??{};
  const basic=['action','owner','server','ticket','topic'];
  const writing=action!=='browse';
  const fields=writing?[...basic,'requestId','version','confirmed']:[...basic,'page'];
  if(action==='reply')fields.push('answers');
  if(!exact(body,fields)||body.topic!==topic||typeof owner!=='string'||!natural(server)||!server||
    typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket))
    fail('FORM','请从伦敦奥运大猜想重新进入。',400);
  const form={action,owner,server,ticket,topic};
  if(!writing){
    if(!natural(page)||!page)fail('PAGE','请选择有效的回复页。',400);
    return {...form,page};
  }
  if(!['reply','hide','show','claim'].includes(action)||!natural(version)||confirmed!==true||
    typeof requestId!=='string'||!/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(requestId))
    fail('FORM','请先核对回复或奖励。',400);
  if(action==='reply'){
    const {known,favourites,leader,gold}=answers??{};
    if(!exact(answers,['known','favourites','leader','gold'])||!list(known)||!list(favourites)||
      !natural(leader)||leader<1||leader>84||!natural(gold)||gold>302)
      fail('ANSWERS','请检查四道题的答案，项目不能重复。',400);
    form.answers={known,favourites,leader,gold};
  }
  return {...form,requestId,version,confirmed};
}

export function createLondonForum({db,context,transaction,now,persist,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS forum_london_replies(
    number INTEGER PRIMARY KEY AUTOINCREMENT,
    account TEXT NOT NULL UNIQUE REFERENCES users(account) ON DELETE CASCADE,
    answers TEXT NOT NULL CHECK(json_valid(answers)),
    visible INTEGER NOT NULL CHECK(visible IN (0,1)),
    claimed INTEGER NOT NULL CHECK(claimed IN (0,1)),
    version INTEGER NOT NULL CHECK(version>0)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS forum_london_feed ON forum_london_replies(visible,number);
  CREATE TABLE IF NOT EXISTS forum_london_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    serial TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,serial)
  ) STRICT;`);
  const own=db.prepare('SELECT number,answers,visible,claimed,version FROM forum_london_replies WHERE account=?');
  const total=db.prepare('SELECT count(*) AS n FROM forum_london_replies WHERE visible=1');
  const lookup=db.prepare('SELECT number,answers FROM forum_london_replies WHERE visible=1 ORDER BY number DESC LIMIT 1 OFFSET ?');
  const post=db.prepare('INSERT INTO forum_london_replies(account,answers,visible,claimed,version) VALUES(?,?,1,0,1)');
  const switchPost=db.prepare('UPDATE forum_london_replies SET visible=?,version=version+1 WHERE account=?');
  const grant=db.prepare('UPDATE forum_london_replies SET claimed=1,version=version+1 WHERE account=?');
  const prior=db.prepare('SELECT receipt FROM forum_london_receipts WHERE account=? AND serial=?');
  const record=db.prepare('INSERT INTO forum_london_receipts VALUES(?,?,?)');
  const count=bag=>bag.filter(row=>mineralFor(row[0])?.id===gem.id).length;
  const card=r=>({number:r.number,answers:JSON.parse(r.answers)});
  function actor(account,ctx){
    const info=context(account,ctx),p=info.profile;
    if(p.visitTeamId||p.visitOwner&&p.visitOwner!==account)fail('VISIT','请先结束拜访，再回到大猜想。');
    return info;
  }
  function view({profile:p,ticket},requested=1){
    const {account,server}=p;
    const r=own.get(account),pages=total.get().n;
    const page=Math.min(requested,pages),row=page&&lookup.get(page-1);
    const mine=r?{...card(r),visible:!!r.visible,claimed:!!r.claimed}:null;
    return {forum:{topic,account,server,ticket,version:r?.version??0,mine,page,pages,post:row?card(row):null,
      diamonds:count(p.inventory.gems),space:Math.max(0,MINING_RULES.maxInventory-p.inventory.gems.length)}};
  }
  function getLondonForum(account,ctx){return view(actor(account,ctx));}
  function londonForumAction(account,body,ctx){
    const input=checked(body),{action,ticket,version,requestId,owner,server}=input;
    return transaction(()=>{
      const info=actor(account,ctx),p=info.profile;
      if(owner!==account||server!==p.server||ticket!==info.ticket)fail('ROOM','站台或房间有变化，请重新看帖。');
      if(action==='browse')return view(info,input.page);
      const key=requestId.toLowerCase().replaceAll('-','');
      const old=prior.get(account,key);
      const result=(receipt,replayed)=>({...view(info),receipt,replayed,...(action==='claim'?{profile:p}:{})});
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(JSON.stringify(receipt.input)!==JSON.stringify(input))fail('REUSE','这张收据对应另一项操作。');
        return result(receipt,true);
      }
      if(isDeploymentDraining?.())fail('WAIT','请稍后再操作。',503);
      const r=own.get(account);
      if(version!==(r?.version??0))fail('STALE','回复有变化，请重新打开。');
      const receipt={action,requestId,input,at:now(),version:version+1,number:r?.number};
      if(action==='reply'){
        if(r)fail('DUPLICATE','你已经回答过四道题了。');
        receipt.number=post.run(account,JSON.stringify(input.answers)).lastInsertRowid;
      }else{
        if(!r)fail('REPLY','请先回答四道题。');
        if(action==='claim'){
          if(r.claimed)fail('RECEIVED','已经领过两颗月光白钻。');
          const bag=p.inventory.gems;
          if(bag.length+2>MINING_RULES.maxInventory)fail('FULL','宝石背包需要两个空位，奖励会为你保留。');
          const before=count(bag);
          bag.push([gem.id,gem.name],[gem.id,gem.name]);
          grant.run(account);persist(p);
          receipt.reward={item:gem.id,quantity:2,before,after:before+2,revision:p.revision};
        }else{
          const show=action==='show';
          if(!!r.visible===show)fail('VISIBILITY','回复已经是这个状态了。');
          switchPost.run(Number(show),account);
        }
      }
      record.run(account,key,JSON.stringify(receipt));
      return result(receipt,false);
    });
  }
  return {getLondonForum,londonForumAction};
}
