import {createDreamFruit,flowering,drawWings} from './dream-fruit.mjs';
import {randomUUID} from 'node:crypto';
import {createDreamFlight} from './dream-flight.mjs';
import {createDreamSports} from './dream-sports.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';
import {ApiError,requireAccount} from './auth.mjs';
import {DREAM_RULES as R,DREAM_WINGS,DREAM_PACKS,dreamCatalog,dreamStage} from './dream-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
function fields(body,allowed){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');}
function dreamText(value){
  if(typeof value!=='string')fail(400,'INVALID_DREAM_TEXT','请写下你的梦想');
  const text=value.normalize('NFC').trim();
  if(!text||Array.from(text).length>R.maxTextLength||/[\u0000-\u0009\u000b-\u001f\u007f]/.test(text))fail(400,'INVALID_DREAM_TEXT','梦想需要1至50个字，请勿输入控制字符');
  return text;
}
const identity=p=>({account:p.account,name:p.name});
const empty=()=>({version:1,text:null,plantedAt:null,height:0,totalWater:0,totalPopped:0,dreamValue:0,bubble:null,nextBubbleAt:null});

/** Mount routes in the authenticated API; account must always come from cookie.
 * GET /api/dream/catalog -> dreamCatalog()
 * GET /api/dream/friends?page=1&skip=... -> dreamFriends(account, page, skip)
 * GET /api/dream?owner=... -> getDream(account, owner)
 * POST /api/dream/action -> dreamAction(account, body)
 * Hooks run INSIDE this transaction. Never expose a client event/hook endpoint.
 */
export function createDreamStore({advanceSprintFive,activeTrial=()=>null,grantDreamMaterials,drawDreamFlight,diamonds,getLiveActor,db,one,run,transaction,now=Date.now,requireProfile,persist,missionHooks,resolveVisit,grantDreamEgg,grantSignInSeeds,grantGarageGift,isItemReserved=()=>false}){
  db.exec(`CREATE TABLE IF NOT EXISTS dream_gardens(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS dream_receipts(id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES users(account),owner TEXT NOT NULL REFERENCES users(account),kind TEXT NOT NULL,day INTEGER NOT NULL,bubble_id TEXT,created_at INTEGER NOT NULL) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS dream_water_once ON dream_receipts(actor,owner,day) WHERE kind='water';
    CREATE UNIQUE INDEX IF NOT EXISTS dream_bubble_once ON dream_receipts(bubble_id) WHERE kind='pop';
    CREATE TABLE IF NOT EXISTS dream_exchanges(
      id TEXT PRIMARY KEY REFERENCES dream_receipts(id),actor TEXT NOT NULL REFERENCES users(account),request_id TEXT NOT NULL,
      item_id TEXT NOT NULL,cost INTEGER NOT NULL CHECK(cost>0),balance INTEGER NOT NULL CHECK(balance BETWEEN 0 AND 1000000),
      UNIQUE(actor,request_id),UNIQUE(actor,item_id)) STRICT;
    CREATE INDEX IF NOT EXISTS dream_owner_daily ON dream_receipts(owner,kind,day);`);
  const flights=createDreamFlight({db,getLiveActor,grantDreamMaterials,drawDreamFlight});
  const fruits=createDreamFruit({db,getLiveActor});
  const race=createDreamSports({db,diamonds,getLiveActor});
  const read=account=>{const row=one('SELECT data FROM dream_gardens WHERE account=?',account);return row?JSON.parse(row.data):empty();};
  const write=(account,data,time)=>run('INSERT INTO dream_gardens VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(data),time);
  function hostFor(account,owner){
    const target=owner===undefined?account:requireAccount(owner),host=requireProfile(target);
    if(target!==account){if(typeof resolveVisit!=='function')fail(403,'VISIT_FORBIDDEN','请先和对方成为好友，再拜访梦想之藤');resolveVisit(account,target,'home');}
    return host;
  }
  const dayAt=time=>Math.floor(time/86400000);
  const popCount=(owner,time)=>Number(one("SELECT count(*) AS count FROM dream_receipts WHERE owner=? AND kind='pop' AND day=?",owner,dayAt(time)).count);
  function prepareBubble(owner,data,time){
    if(flowering(data))return false;
    if(!data.text){
      if(!data.bubble&&data.nextBubbleAt==null)return false;
      data.bubble=null;data.nextBubbleAt=null;return true;
    }
    let changed=false;
    if(data.bubble&&time>=data.bubble.expiresAt){data.bubble=null;changed=true;}
    if(!data.bubble&&time>=data.nextBubbleAt&&popCount(owner,time)<R.maxPopsPerOwnerPerUtcDay){data.bubble={id:randomUUID(),createdAt:time,expiresAt:time+R.bubbleLifetimeMs};data.nextBubbleAt=time+R.bubbleIntervalMs;changed=true;}
    return changed;
  }
  function view(account,host,data,viewer,time){
    const planted=!!data.text,isOwner=host.account===account,watered=!!one("SELECT 1 FROM dream_receipts WHERE actor=? AND owner=? AND kind='water' AND day=?",account,host.account,dayAt(time));
    const growing=planted&&data.height<R.maxHeight,resetAt=(dayAt(time)+1)*86400000;
    const remaining=growing&&!flowering(data)?Math.max(0,R.maxPopsPerOwnerPerUtcDay-popCount(host.account,time)):0;
    const bubble=growing&&remaining>0&&data.bubble&&data.bubble.expiresAt>time?{...data.bubble}:null;
    return {owner:identity(host),planted,text:data.text,plantedAt:data.plantedAt,height:data.height,heightMetres:data.height/R.stepsPerMetre,stage:dreamStage(data.height),totalWater:data.totalWater,totalPopped:data.totalPopped,
      bubble,nextBubbleAt:growing&&!bubble?Math.max(data.nextBubbleAt||time,remaining?0:resetAt):null,popsRemaining:remaining,resetAt,
      viewer:{account,dreamValue:viewer.dreamValue,
        exchanged:db.prepare('SELECT item_id FROM dream_exchanges WHERE actor=? ORDER BY rowid').all(account).map(row=>row.item_id),
        canPlant:isOwner&&!planted,canWater:growing&&!isOwner&&!watered,wateredToday:watered,canPop:!!bubble},
      rulesVersion:R.provenance};
  }
  function response(profile,host,data,time,extra={},context){
    const dream=view(profile.account,host,data,host.account===profile.account?data:read(profile.account),time);
    const trial=activeTrial(profile.account,time);
    if(flights&&profile.account===host.account)dream.viewer.flight=flights.state(profile.account,time,trial);
    if(trial)dream.viewer.trial=trial;
    const mature=flowering(data);
    race?.show(dream,profile,context,time,mature);
    if(mature){
      if(fruits.prepare(data,time))write(host.account,data,time);
      fruits.show(dream,data,profile,context,time);
    }else if(dream.planted){
      const {total,visits,resetAt}=fruits.count(profile.account,host.account,time);
      const daily=total>=R.fruit.daily,visited=profile.account!==host.account&&visits>=R.fruit.perFriend;
      if(dream.viewer.bubbles){
        if(daily)dream.viewer.bubbles.wings=false;
      }else if(daily||visited){
        dream.viewer.canPop=false;dream.bubble=null;
        dream.nextBubbleAt=Math.max(resetAt,dream.nextBubbleAt||0);
        dream.viewer.popLimit={reason:daily?'daily':'friend',resetAt};
      }
    }
    return {profile,dream,serverTime:time,...extra};
  }
  // Only already-readable gardens of the session user's accepted friends.
  // Do not call getDream in a loop: that would also create bubbles and
  // generate stale profile snapshots just for opening the address book.
  function dreamFriends(account,page=1,skip=''){
    requireAccount(account);
    if(skip!=='')requireAccount(skip);
    if(!Number.isSafeInteger(page)||page<1||page>1000)
      fail(400,'DREAM_PAGE','请选择有效的页码');
    const perPage=R.friendsPerPage;
    const rows=db.prepare(`WITH peers AS MATERIALIZED (
      SELECT account_high AS other,created_at FROM friendships WHERE account_low=?
      UNION ALL
      SELECT account_low,created_at FROM friendships WHERE account_high=?
    )
    SELECT peers.other AS account,json_extract(u.profile,'$.name') AS name,
           json_extract(g.data,'$.text') AS text
    FROM peers JOIN dream_gardens g ON g.account=peers.other JOIN users u ON u.account=peers.other
    WHERE peers.other<>? AND json_type(g.data,'$.text')='text' AND length(json_extract(g.data,'$.text'))>0
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=peers.other)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=peers.other AND b.target=?)
    ORDER BY peers.created_at,peers.other
    LIMIT ? OFFSET ?`).all(account,account,skip,account,account,perPage+1,(page-1)*perPage);
    return {friends:rows.slice(0,perPage),page,hasNext:rows.length>perPage};
  }
  function getDream(account,owner,context){
    return transaction(()=>{const profile=requireProfile(requireAccount(account)),host=hostFor(account,owner),data=read(host.account),time=now();if(prepareBubble(host.account,data,time))write(host.account,data,time);return response(profile,host,data,time,{},context);});
  }
  function notify(profile,action,id,targetAccount){missionHooks?.specialAction?.(profile,{action,receiptId:id,success:true,...(targetAccount?{targetAccount}:{})});}
  function exchange(account,body,context){
    const pack=DREAM_PACKS.find(row=>row.id===body.itemId);
    const item=pack||DREAM_WINGS.find(row=>row.id===body.itemId);
    if(!item)fail(400,'DREAM_WING_ITEM','请选择梦想之翼中的礼物');
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'INVALID_REQUEST_ID','请重新确认兑换');
    if(body.confirmed!==true||body.cost!==item.cost)fail(409,'DREAM_WING_QUOTE','请核对梦想值后重新确认');
    return transaction(()=>{
      const profile=requireProfile(requireAccount(account)),time=now(),data=read(account);
      const previous=one('SELECT * FROM dream_exchanges WHERE actor=? AND request_id=?',account,body.requestId);
      if(previous){
        if(previous.item_id!==item.id||previous.cost!==item.cost)fail(409,'DREAM_REQUEST_CONFLICT','这次确认已经用于其他礼物');
        return response(profile,profile,data,time,{receiptId:previous.id,replayed:true,
          exchange:{itemId:previous.item_id,requestId:previous.request_id,cost:previous.cost,...(pack&&{destination:item.destination})},message:'这件礼物已兑换过了'},context);
      }
      if(!['home','homeEarly'].includes(profile.scene)||profile.visitOwner&&profile.visitOwner!==account)
        fail(403,'DREAM_HOME_ONLY','请回自己小家的院子兑换');
      const caps=profile.inventory.caps;
      if((!pack&&(caps.some(row=>String(row[0])===item.id)||isItemReserved(account,item.id)))||
         one('SELECT 1 FROM dream_exchanges WHERE actor=? AND item_id=?',account,item.id))
        fail(409,'DREAM_WING_OWNED',pack?'这个梦想礼包已经兑换过了。':'这件礼物已经拥有了');
      if(!pack&&caps.length>=10000)fail(409,'BAG_FULL','背包已满，先整理盒帽吧');
      if(!Number.isSafeInteger(data.dreamValue)||data.dreamValue<item.cost||data.dreamValue>1000000)
        fail(409,'DREAM_POINTS_REQUIRED','梦想值不足，去扎梦想泡泡吧');
      const id=randomUUID();
      data.dreamValue-=item.cost;
      if(!pack)caps.push([item.id,item.name,0,'Infinity']);
      else if(item.id==='dream-egg'&&grantDreamEgg)grantDreamEgg(profile);
      else if(item.id==='dream-farm'&&grantSignInSeeds){
        for(const [id,quantity] of [['22000001',4],['22000002',4],['22000005',2]])
          grantSignInSeeds(account,{id,quantity},time);
      }else if(item.id==='dream-car'&&grantGarageGift){
        grantGarageGift(account,[{id:'energy',quantity:500},{id:'wrenches',quantity:5}]);
      }else if(item.id==='dream-guard'){
        const bag=profile.inventory.items;
        if(bag.length+5>ONLINE_GIFT_RULES.maxItems)fail(409,'BAG_FULL','请先给隐卫药品留出五个背包空位。');
        for(const [name,id,count] of [['中瓶药水','60040001',3],['人参叶','60040005',2]])
          for(let n=0;n<count;n++)bag.push([name,id,3]);
      }else fail(409,'DREAM_PACK_UNAVAILABLE','这个礼包暂时不能领取，梦想值没有扣除。');
      run('INSERT INTO dream_receipts VALUES(?,?,?,?,?,?,?)',id,account,account,'wing',dayAt(time),null,time);
      run('INSERT INTO dream_exchanges VALUES(?,?,?,?,?,?)',id,account,body.requestId,item.id,item.cost,data.dreamValue);
      write(account,data,time);persist(profile);
      return response(profile,profile,data,time,{receiptId:id,replayed:false,
        exchange:{itemId:item.id,requestId:body.requestId,cost:item.cost,...(pack&&{destination:item.destination})},
        message:pack?item.name+'已送到'+item.destination+'。':item.name+'已放入公民背包，快去试戴吧！'},context);
    });
  }
  function dreamAction(account,body,context){
    if(body?.action==='fly'&&flights){
      fields(body,['action','id','requestId','confirmed','cost','chance','day',...(body.id==='envoy'?['previousEnd']:[])]);
      return transaction(()=>{
        const profile=requireProfile(requireAccount(account)),time=now(),data=read(account);
        const result=flights.take(profile,data,body,context,time,activeTrial(account,time));
        if(!result.replayed&&result.flight.spent){write(account,data,time);persist(profile);}
        return response(profile,profile,data,time,result,context);
      });
    }
    if(body?.action==='exchange'){
      fields(body,['action','itemId','requestId','confirmed','cost']);
      return exchange(account,body,context);
    }
    fields(body,['action','text','confirmed','owner','bubbleId']);
    const allowed={plant:['action','text','confirmed'],water:['action','owner'],pop:['action','owner','bubbleId'],inspect:['action']};
    if(typeof body.action!=='string'||!Object.hasOwn(allowed,body.action))fail(400,'INVALID_DREAM_ACTION','请选择梦想之藤的操作');fields(body,allowed[body.action]);
    if(body.action==='plant'&&body.confirmed!==true)fail(400,'DREAM_CONFIRMATION','提交后不能修改，请先确认你的梦想');
    const submitted=body.action==='plant'?dreamText(body.text):null;
    return transaction(()=>{
      const profile=requireProfile(requireAccount(account)),time=now(),host=hostFor(account,body.owner),data=read(host.account),day=dayAt(time),id=randomUUID();let message,earned=0,sports,fruit;
      if(body.action==='plant'){
        if(data.text)fail(409,'DREAM_ALREADY_PLANTED','梦想已经种下，提交后不能修改');
        Object.assign(data,{text:submitted,plantedAt:time,height:R.initialHeight,nextBubbleAt:time+R.bubbleIntervalMs});
        run('INSERT INTO dream_receipts VALUES(?,?,?,?,?,?,?)',id,account,account,'plant',day,null,time);
        notify(profile,'dreamSow',id);message='梦想的种子种下啦！';
      }else if(body.action==='inspect'){
        // Original mission 1003 explicitly allows existing owners to open the
        // vine again. This verifies planted server state, not a client event.
        if(!data.text)fail(409,'DREAM_NOT_PLANTED','先写下梦想，种下梦想的种子吧');
        notify(profile,'dreamSow','dream-inspect:'+account);message='每个人都有一个梦想';
      }else{
        if(!data.text)fail(409,'DREAM_NOT_PLANTED','这里还没有种下梦想之藤');
        const full=data.height>=R.maxHeight;
        const event=body.action==='pop'&&race?.event(profile,host.account,context,time,true);
        if(body.action==='pop'&&(typeof body.bubbleId!=='string'||body.bubbleId.length>80))fail(400,'INVALID_DREAM_BUBBLE','请选择正在飘起的梦想泡泡');
        // An already awarded pop remains readable on a full vine after the event.
        const prior=body.action==='pop'&&race?.replay(profile,host.account,context,body.bubbleId);
        const oldFruit=body.action==='pop'&&flowering(data)&&fruits.replay(profile,host.account,context,body.bubbleId);
        if(oldFruit||prior)return response(profile,host,data,time,{...prior,...oldFruit},context);
        if(full&&body.action==='water')fail(409,'DREAM_FULLY_GROWN','梦想之藤已达到当前成长上限');
        if(body.action==='water'){
          if(host.account===account)fail(400,'DREAM_WATER_OTHER','水壶可以帮助好友的梦想之藤成长');
          if(one("SELECT 1 FROM dream_receipts WHERE actor=? AND owner=? AND kind='water' AND day=?",account,host.account,day))fail(409,'DREAM_ALREADY_WATERED','今天已经帮这棵梦想之藤浇过水了');
          run('INSERT INTO dream_receipts VALUES(?,?,?,?,?,?,?)',id,account,host.account,'water',day,null,time);
          data.height=Math.min(R.maxHeight,data.height+R.waterHeight);data.totalWater++;
          notify(profile,'dreamWater',id,host.account);message='浇水完成，梦想之藤长高了！';
        }else{
          const own=host.account===account,actorData=own?data:read(account);
          const trial=activeTrial(account,time);
          let extra=false;
          if(flowering(data)){
            fruit=fruits.pick(data,profile,host.account,context,time,event,body.bubbleId,id,actorData.dreamValue,trial);
            earned=fruit.earned;
            extra=full;
          }else{
            const capped=popCount(host.account,time)>=R.maxPopsPerOwnerPerUtcDay;
            const {total,visits}=fruits.count(account,host.account,time),limit=total>=R.fruit.daily;
            extra=!!event&&capped;
            if(extra)race.consume(host.account,event,time,body.bubbleId);
            else{
              if(!data.bubble||data.bubble.id!==body.bubbleId||time>=data.bubble.expiresAt)fail(409,'DREAM_BUBBLE_GONE','这个泡泡已经消失，稍后再来看看吧');
              if(limit&&!event)fail(409,'DREAM_DAILY_LIMIT','今天已扎满 100 个泡泡，明天再来吧。');
              if(!event&&!own&&visits>=R.fruit.perFriend)fail(409,'DREAM_FRIEND_LIMIT','今天已在这位朋友家扎过泡泡了，去其他朋友家看看吧。');
              if(capped)fail(409,'DREAM_DAILY_LIMIT','今天的梦想泡泡已经收集好了');
              race?.clear(host.account);
              data.bubble=null;data.nextBubbleAt=time+R.bubbleIntervalMs;
            }
            const index=extra?event.count:data.totalPopped;
            const points=trial?drawWings(trial):own?R.ownPopValues[index%R.ownPopValues.length]:R.friendBubbleDreamValue;
            earned=limit||event&&!event.wings?0:Math.max(0,Math.min(1000000-actorData.dreamValue,points));
          }
          if(!extra){
            data.height=Math.min(R.maxHeight,data.height+R.bubbleGrowth);data.totalPopped++;
          }
          run('INSERT INTO dream_receipts VALUES(?,?,?,?,?,?,?)',id,account,host.account,fruit?'fruit':extra?'eventPop':'pop',day,body.bubbleId,time);
          const fifth=advanceSprintFive?.(profile,context,'bubble',body.bubbleId,time);
          if(fruit)fruits.record(fruit);
          if(event)sports=race.award(account,event,time,id,body.bubbleId,earned,extra);
          actorData.dreamValue+=earned;
          if(!own)write(account,actorData,time);
          message=fruit?'扎破了梦想泡泡！':extra?'赛时泡泡破啦！':'泡泡破啦，梦想之藤正在成长！';
          if(fifth)message+=' 急速⑤ '+fifth.count+' / 51';
        }
      }
      prepareBubble(host.account,data,time);write(host.account,data,time);persist(profile);
      return response(profile,host,data,time,{receiptId:id,message,...(body.action==='pop'?{dreamValueEarned:earned}:{}),
        ...(fruit&&{fruit,replayed:false}),...(sports&&{sports,replayed:false}),...(body.action==='water'?{notifyAccounts:[host.account]}:{})},context);
    });
  }
  return {dreamCatalog,getDream,dreamFriends,dreamAction,dreamCapsuleIncome:flights?.capsuleIncome};
}
