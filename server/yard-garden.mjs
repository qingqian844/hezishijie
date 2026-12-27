import {propUnits} from './magic-catalog.mjs';
import {ApiError,requireAccount} from './auth.mjs';

// The campaign and item identities come from config entries 10104, 10112,
// 12108 and 12139. Gift refresh, progression and yields are local rules.
// Nothing here spends money or removes a friend's equipment or supplies.
const fail=(code,message)=>{throw new ApiError(409,code,message);};
const HATS={claimShare:['share','10104','分享使者套装'],claimBee:['bee','10112','小蜜蜂帽']};
const owns=(profile,[id,legacy])=>profile.inventory?.caps?.some(r=>Array.isArray(r)&&[id,legacy].includes(String(r[0])));
const wears=(profile,hat)=>owns(profile,hat)&&hat.slice(0,2).includes(String(profile.outfit?.hat));
const maxLevel=5,daily=10;
const pair=(a,b)=>a<b?[a,b]:[b,a];
const fields=Object.freeze({claimShare:[],claimBee:[],exchange:['partner'],nurture:['level'],pollinate:[],harvest:['harvested']});
export const gardenFields=fields;
export {daily as gardenDailyLimit};

export function createGarden({db,one,run,requireProfile,resolveVisit,getLiveActor,activeTrial}){
  db.exec(`CREATE TABLE IF NOT EXISTS yard_flowers(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    level INTEGER NOT NULL DEFAULT 0 CHECK(level BETWEEN 0 AND 5),
    seeds INTEGER NOT NULL DEFAULT 0 CHECK(seeds>=0),
    fruit INTEGER NOT NULL DEFAULT 0 CHECK(fruit>=0),
    harvested INTEGER NOT NULL DEFAULT 0 CHECK(harvested>=0),
    presents INTEGER NOT NULL DEFAULT 0 CHECK(presents>=0),
    pollen INTEGER NOT NULL DEFAULT 0 CHECK(pollen>=0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS yard_gifts(
    first TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    second TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL,stamp INTEGER NOT NULL,
    PRIMARY KEY(first,second,day),CHECK(first<second)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS yard_gifts_first ON yard_gifts(first,day);
  CREATE INDEX IF NOT EXISTS yard_gifts_second ON yard_gifts(second,day);
  CREATE INDEX IF NOT EXISTS yard_pollinators ON yard_events(owner,kind,created_at);`);
  const stats=account=>one('SELECT * FROM yard_flowers WHERE account=?',account)||
    {account,level:0,seeds:0,fruit:0,harvested:0,presents:0,pollen:0};
  const prepare=account=>run('INSERT OR IGNORE INTO yard_flowers(account) VALUES(?)',account);
  const exchanged=(a,b,day)=>!!one('SELECT 1 FROM yard_gifts WHERE first=? AND second=? AND day=?',...pair(a,b),day);
  const assisted=(a,b,day)=>!!one("SELECT 1 FROM yard_events WHERE actor=? AND owner=? AND day=? AND kind='pollen'",a,b,day);
  const honeyToday=(a,day)=>one("SELECT count(*) AS n FROM yard_events WHERE actor=? AND day=? AND kind='pollen'",a,day).n;
  const giftsToday=(a,day)=>one('SELECT count(*) AS n FROM yard_gifts WHERE (first=? OR second=?) AND day=?',a,a,day).n;
  function view(profile,owner,day,time){
    const a=profile.account,mine=a===owner,self=stats(a),level=mine?self.level:stats(owner).level;
    const has=(id,legacy)=>String(profile.inventory.caps.find(row=>Array.isArray(row)&&[id,legacy].includes(String(row[0])))?.[0]||'');
    // Never expose the host's private hive contents or whether they own a hat.
    return {level,...(level>0&&activeTrial?.(owner,time)?{blue:true}:{}),
      exchanged:!mine&&exchanged(a,owner,day),pollinated:!mine&&assisted(a,owner,day),
      self:{level:self.level,seeds:self.seeds,fruit:self.fruit,harvested:self.harvested,presents:self.presents,pollen:self.pollen,
        share:has('share','10104'),bee:has('bee','10112'),honey:profile.inventory.items.reduce((n,row)=>n+(Array.isArray(row)&&String(row[1])==='12139'?propUnits(row):0),0),
        giftsLeft:Math.max(0,daily-giftsToday(a,day)),pollenLeft:Math.max(0,daily-honeyToday(a,day))}};
  }
  // Only a player's own pollination and exchange book is visible. Remove
  // disconnected and blocked peers before ordering and limiting each page.
  function book(account){
    requireAccount(account);requireProfile(account);
    const scope=`WITH peers(a) AS (
      SELECT CASE WHEN account_low=? THEN account_high ELSE account_low END FROM friendships
      WHERE account_low=? OR account_high=?
    ), allowed(a) AS (
      SELECT a FROM peers WHERE NOT EXISTS(SELECT 1 FROM social_blocks WHERE
        (actor=? AND target=a) OR (actor=a AND target=?))
    )`;
    const rows=(sql,...params)=>db.prepare(scope+sql).all(account,account,account,account,account,...params);
    const players=`json_extract(u.profile,'$.name') AS name`;
    const records=rows(`, activity AS (
      SELECT actor AS peer,'helped' AS kind,created_at AS at FROM yard_events WHERE owner=? AND kind='pollen'
      UNION ALL SELECT owner,'helping',created_at FROM yard_events WHERE actor=? AND kind='pollen'
      UNION ALL SELECT CASE WHEN first=? THEN second ELSE first END,'exchange',stamp FROM yard_gifts WHERE first=? OR second=?
    ) SELECT peer AS account,${players},kind,at FROM activity JOIN allowed ON a=peer JOIN users u ON u.account=peer
      ORDER BY at DESC,peer,kind LIMIT 30`,account,account,account,account,account);
    const ranking=rows(`, board(peer) AS (SELECT a FROM allowed UNION SELECT ?)
      SELECT u.account,${players},g.pollen FROM board JOIN yard_flowers g ON g.account=peer JOIN users u ON u.account=peer
      WHERE g.pollen>0 ORDER BY g.pollen DESC,u.account LIMIT 20`,account);
    return {hive:{viewer:account,records,ranking}};
  }
  function exchange(a,peer,day,time,settle){
    if(exchanged(a,peer,day))fail('YARD_EXCHANGED','你们今天已经交换过啦');
    if(giftsToday(a,day)>=daily||giftsToday(peer,day)>=daily)fail('YARD_GIFT_LIMIT','今天的礼物已送完，明天再来吧');
    if(!settle)return;
    run('INSERT INTO yard_gifts(first,second,day,stamp) VALUES(?,?,?,?)',...pair(a,peer),day,time);
    for(const who of [a,peer]){
      prepare(who);
      run('UPDATE yard_flowers SET seeds=seeds+1,presents=presents+1 WHERE account=?',who);
    }
  }
  function live(users,day,time,settle){
    if(!users.every(p=>wears(p,HATS.claimShare)))return null;
    exchange(users[0].account,users[1].account,day,time,settle);
    return users.map(p=>String(p.name||'小盒子').slice(0,24));
  }
  function apply(profile,host,body,time,garden){
    const {account:a}=profile,{account:b}=host,{action,day}=body;
    const mine=a===b;
    const own=()=>{if(!mine)fail('YARD_NOT_MINE','请先回到自己的小家');};
    if(Object.hasOwn(HATS,action)){
      own();
      const hat=HATS[action];
      if(owns(profile,hat))return {replayed:true};
      if(profile.inventory.caps.length>=10000)fail('YARD_BAG_FULL','背包已满，先整理盒帽吧');
      profile.inventory.caps.push([hat[0],hat[2],0,'Infinity']);
      return {message:hat[2]+'已放进背包',save:true};
    }
    if(action==='exchange'){
      const peer=requireAccount(body.partner);
      if(peer===a)fail('YARD_PARTNER','要和别的盒子交换哦');
      // Card input is untrusted: resolve only friends and keep the "unknown"
      // and "not my friend" errors indistinguishable.
      if(!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',...pair(a,peer)))
        fail('YARD_PARTNER','请先和对方成为好友再来交换吧');
      resolveVisit(a,peer,'home');
      // A friend's yard gift can be picked up asynchronously. A card trade
      // instead requires an authenticated peer in the exact same yard.
      if(peer!==b){
        const remote=getLiveActor(peer);
        if(!remote||remote.scene!=='home'||remote.server!==profile.server||remote.owner!==b)
          fail('YARD_PARTNER','请在同一个院子里交换，或去好友家点礼盒');
        resolveVisit(peer,b,'home');
      }
      const other=peer===b?host:requireProfile(peer);
      if(!wears(profile,HATS.claimShare))fail('YARD_SHARE','请先穿上分享使者套装');
      if(!owns(other,HATS.claimShare))fail('YARD_GIFT_WAIT','小伙伴还没有准备好礼物盒');
      exchange(a,peer,day,time,true);
      return {message:'交换成功！你和'+other.name+'各得到 1 颗幸福种子。',peer};
    }
    if(action==='nurture'){
      own();
      const self=stats(a);
      if(body.level!==self.level)fail('YARD_CHANGED','小花有了新变化，请重新查看');
      if(self.level>=maxLevel)fail('YARD_BLOOM','小花已经长大了');
      if(!self.seeds)fail('YARD_SEED','去好友家交换礼物盒，收集幸福种子吧');
      run('UPDATE yard_flowers SET seeds=seeds-1,level=level+1 WHERE account=?',a);
      return {message:self.level?'小花升到了 LV '+(self.level+1)+'！':'小花开了！快请小伙伴来授粉吧！'};
    }
    if(action==='pollinate'){
      if(mine)fail('YARD_SELF','要飞到朋友家去授粉哦');
      if(!wears(profile,HATS.claimBee))fail('YARD_BEE','请先戴上小蜜蜂帽');
      if(!garden.level)fail('YARD_BUD','小花还没开呢');
      if(assisted(a,b,day))fail('YARD_POLLINATED','你今天已经帮这朵小花授过粉啦');
      if(honeyToday(a,day)>=daily)fail('YARD_POLLEN_LIMIT','小蜜蜂辛苦啦，明天再来吧');
      if(profile.inventory.items.length>=10000)fail('YARD_BAG_FULL','背包已满，先整理道具吧');
      // 2012 年 6 月 8 日密使说明第 11 项。重温按本次事务内房主的体验状态判定，
      // 只翻倍新结的果实。garden 来自服务端本次读数，访客无需看到主人期限或存果。
      const count=garden.blue?2:1;
      const visit=run("INSERT INTO yard_events(actor,owner,day,kind,created_at) VALUES(?,?,?,'pollen',?)",a,b,day,time);
      prepare(a);
      const helped=run('UPDATE yard_flowers SET pollen=pollen+1 WHERE account=?',a);
      const grown=run('UPDATE yard_flowers SET fruit=fruit+? WHERE account=? AND fruit<=?',count,b,Number.MAX_SAFE_INTEGER-count);
      if(visit.changes!==1||helped.changes!==1||grown.changes!==1)
        fail('YARD_CHANGED','小花有了新变化，请重新查看');
      profile.inventory.items.push(['蜂蜜','12139',3]);
      const message=garden.blue?'授粉成功，采到 1 罐蜂蜜！小伙伴的蓝色花儿结出 2 颗果实啦。':
        '授粉成功，采到 1 罐蜂蜜！小伙伴的花也结出果实啦。';
      return {message,peer:b,save:true};
    }
    if(action==='harvest'){
      own();
      const self=stats(a);
      if(self.harvested!==body.harvested)fail('YARD_CHANGED','已经摘过果实啦，请重新查看');
      if(!self.fruit)fail('YARD_NO_FRUIT','等朋友来帮小花授粉吧');
      const count=Math.min(self.fruit,10000-profile.inventory.items.length,100);
      if(count<1)fail('YARD_BAG_FULL','背包已满，先整理道具吧');
      const picked=run('UPDATE yard_flowers SET fruit=fruit-?,harvested=harvested+? WHERE account=?',count,count,a);
      if(picked.changes!==1)fail('YARD_CHANGED','小花有了新变化，请重新查看');
      for(let i=0;i<count;i++)profile.inventory.items.push(['果实','12108',3]);
      return {message:count+' 颗果实已放入背包',save:true};
    }
    fail('YARD_ACTION','请选择要做的事');
  }
  return {view,book,apply,live};
}
