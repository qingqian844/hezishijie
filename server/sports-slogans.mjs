import {ApiError} from './auth.mjs';
import {medal,title,nominees,period,roundAt,squad,validCode,voting} from '../public/legacy/canvas/sports/phrases.mjs';

// July 19–30: five slogans per team, four to eight selections per voter.
// A single top author gets the hat. Entries freeze before ballots open.
// The repeating cycle, phrase builder and tie break are local conventions.
function fail(reason,message,status=409){throw new ApiError(status,'SLOGAN_'+reason,message);}
const requestPattern=/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
function form(body){
  const {requestId,ticket,owner,server,edition,action,confirmed,code,picks}=body??{};
  const field=action==='vote'?'picks':'code';
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==8||
     !['requestId','ticket','owner','server','edition','action','confirmed',field].every(k=>Object.hasOwn(body,k))||
     typeof requestId!=='string'||!requestPattern.test(requestId)||typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
     typeof owner!=='string'||!Number.isSafeInteger(server)||server<1||confirmed!==true||
     !Number.isSafeInteger(edition)||edition<=0||roundAt(edition)!==edition||
     !['enter','vote','claim'].includes(action)||(action==='vote'?!voting(picks):!validCode(code)))
    fail('FORM','请核对活动日期和口号。投票需选 4 至 8 条不同的口号。',400);
  return {requestId,ticket,owner,server,edition,action,confirmed,[field]:body[field]};
}
export function createSlogans({db,now,transaction,context,persist,reserved,isDeploymentDraining}){
  // Retain submitted words and counts when a user leaves. Never recycle an
  // occupied slot or change who won a closed contest on account deletion.
  db.exec(`CREATE TABLE IF NOT EXISTS slogan_posts(
    seq INTEGER PRIMARY KEY,
    edition INTEGER NOT NULL,author TEXT REFERENCES users(account) ON DELETE SET NULL,
    code INTEGER NOT NULL CHECK(code BETWEEN 0 AND 99),
    UNIQUE(edition,author),UNIQUE(edition,code)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS slogan_by_author ON slogan_posts(author,edition);
  CREATE TABLE IF NOT EXISTS slogan_picks(
    edition INTEGER NOT NULL,voter TEXT REFERENCES users(account) ON DELETE SET NULL,
    code INTEGER NOT NULL CHECK(code BETWEEN 0 AND 99),
    UNIQUE(edition,voter,code)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS slogan_tally ON slogan_picks(edition,code);
  CREATE TABLE IF NOT EXISTS slogan_hats(
    edition INTEGER PRIMARY KEY,author TEXT UNIQUE REFERENCES users(account) ON DELETE SET NULL,
    code INTEGER NOT NULL CHECK(code BETWEEN 0 AND 99)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS slogan_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    serial TEXT NOT NULL,receipt TEXT NOT NULL,PRIMARY KEY(account,serial)
  ) STRICT;`);
  const posts=db.prepare('SELECT author,code FROM slogan_posts WHERE edition=? ORDER BY seq');
  const counted=db.prepare('SELECT code,count(*) AS total FROM slogan_picks WHERE edition=? GROUP BY code');
  const ballot=db.prepare('SELECT code FROM slogan_picks WHERE edition=? AND voter=? ORDER BY code');
  const previously=db.prepare('SELECT edition FROM slogan_posts WHERE author=? AND edition<? ORDER BY edition');
  const award=db.prepare('SELECT edition,code FROM slogan_hats WHERE author=?');
  const received=db.prepare('SELECT receipt FROM slogan_receipts WHERE account=? AND serial=?');
  const enter=db.prepare('INSERT INTO slogan_posts(edition,author,code) VALUES(?,?,?)');
  const vote=db.prepare('INSERT INTO slogan_picks(edition,voter,code) VALUES(?,?,?)');
  const give=db.prepare('INSERT INTO slogan_hats(edition,author,code) VALUES(?,?,?)');
  const record=db.prepare('INSERT INTO slogan_receipts(account,serial,receipt) VALUES(?,?,?)');
  function editionView(edition,account,closed){
    const entries=posts.all(edition);
    const codes=entries.map(row=>row.code);
    const picks=ballot.all(edition,account).map(row=>row.code);
    const totals=closed||picks.length?new Map(counted.all(edition).map(r=>[r.code,r.total])):null;
    // Server order decides ties. Real entries precede local examples.
    const order=nominees(codes);
    const counts=totals?order.map(code=>totals.get(code)??0):null;
    const high=closed?Math.max(...counts):0;
    const winner=high?codes.find(code=>totals.get(code)===high)??null:null;
    const mine=entries.find(row=>row.author===account)?.code??null;
    return {edition,codes,mine,picks,counts,winner};
  }
  function permission(account,ctx){
    const v=context(account,ctx),p=v.profile;
    if(p.visitTeamId||p.visitOwner&&p.visitOwner!==account)
      fail('VISIT','请离开拜访中的小家或队伍，回到自己的场景。');
    return v;
  }
  function view(account,ctx,at){
    const {profile,ticket}=permission(account,ctx);
    const edition=roundAt(at);
    const live=editionView(edition,account,false);
    const past=editionView(edition-period,account,true);
    const future=posts.all(edition+period);
    const next={edition:edition+period,codes:future.map(row=>row.code),
      mine:future.find(row=>row.author===account)?.code??null};
    const owns=profile.inventory.caps.some(row=>String(row?.[0])===medal);
    const paid=award.get(account),claimed=paid?{...paid}:null;
    let gift=null;
    // One special item per account. Keep a missed win claimable even after
    // the public results have moved on.
    if(!claimed&&!owns){
      for(const row of previously.iterate(account,edition)){
        const result=row.edition===past.edition?past:editionView(row.edition,account,true);
        if(result.mine!==null&&result.mine===result.winner){
          gift={edition:row.edition,code:result.mine,votes:result.counts[nominees(result.codes).indexOf(result.mine)]};
          break;
        }
      }
    }
    const {server,scene}=profile;
    return {profile,slogans:{account,server,scene,ticket,live,past,next,owns,claimed,gift}};
  }
  function getSlogans(account,ctx){return view(account,ctx,now());}
  function sloganAction(account,body,ctx){
    const input=form(body);
    const {action,owner,server,requestId,code,picks,ticket,edition}=input;
    const serial=requestId.toLowerCase().replaceAll('-','');
    return transaction(()=>{
      const at=now(),before=view(account,ctx,at),{profile,slogans:v}=before;
      if(owner!==account||server!==v.server||ticket!==v.ticket)
        fail('STALE','站台、房间或报名信息已变化，请重开评选。');
      const previous=received.get(account,serial);
      if(previous){
        const receipt=JSON.parse(previous.receipt);
        if(JSON.stringify(receipt.input)!==JSON.stringify(input))fail('REUSE','收据对应另一份操作。');
        return {...before,receipt,replayed:true};
      }
      if(isDeploymentDraining?.())fail('WAIT','请稍后再试。',503);
      if(action==='enter'){
        if(edition!==v.next.edition)fail('DATE','投稿时间已经改变，请重看下一轮。');
        if(v.next.mine!==null)fail('ENTERED','本轮你已经有一条口号了。');
        if(v.next.codes.includes(code))fail('TAKEN','这条口号已经有人想到了，再换一个吧。');
        if(v.next.codes.filter(n=>squad(n)===squad(code)).length>=5)
          fail('TEAM','这队的五条口号都选好了，请换一队。');
        enter.run(edition,account,code);
      }else if(action==='vote'){
        if(edition!==v.live.edition)fail('DATE','本轮已经结束，请重新打开选票。');
        if(v.live.picks.length)fail('VOTED','这一轮已经投过票啦。');
        const candidates=nominees(v.live.codes);
        if(!picks.every(n=>candidates.includes(n)))fail('OPTION','只能投给选票上的口号。');
        for(const n of picks)vote.run(edition,account,n);
      }else{
        if(!v.gift||edition!==v.gift.edition||code!==v.gift.code)
          fail('WIN','请核对获奖口号，已有飞侠帽无需再领。');
        if(reserved?.(account,medal))fail('TRADE','请先收回市场里的飞侠帽。');
        if(profile.inventory.caps.length>=10000)fail('FULL','请给飞侠帽留一个背包位置。');
        give.run(edition,account,code);
        profile.inventory.caps.push([medal,title,0,'Infinity','sports-v1']);
        persist(profile);
      }
      const receipt={action,requestId,at,input,item:action==='claim'?medal:null};
      record.run(account,serial,JSON.stringify(receipt));
      return {...view(account,ctx,at),receipt,replayed:false};
    });
  }
  return {getSlogans,sloganAction};
}
