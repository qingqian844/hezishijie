import {LIFE_RULES} from './life-catalog.mjs';
import {ApiError, requireAccount} from './auth.mjs';
import {createSpiritVisits} from './spirit-visits.mjs';

export const VISITABLE_SCENES = Object.freeze(['home','homeEarly','farm','mushroom1','garden1','bear1','strawberry1','garage']);
const visitable = new Set(VISITABLE_SCENES);
// The recordings show 6/420 and 12/449. 500 is a local capacity, not a
// recovered maximum. Pending applications still use their own smaller cap.
const MAX_FRIENDS = 500, MAX_PENDING = 200;
const identity = p => ({account:String(p.account), name:String(p.name)});
const pair = (a,b) => a < b ? [a,b] : [b,a];
const id = value => {
  if (!Number.isSafeInteger(value) || value < 1) throw new ApiError(400,'INVALID_REQUEST','好友申请无效');
  return value;
};

/** Friendships are one undirected row. All identities come from users; this
 * module never puts another user's wallet, inventory or session into a result.
 * resolveVisit deliberately does not begin a transaction: HTTP life reads and
 * realtime join can call it inside their existing transaction/session checks.
 */
export function createSocialStore({unity,db,one,run,transaction,now=Date.now,requireProfile,persist,missionHooks,isHomeLocked,getLiveActor=()=>null}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS friendships(account_low TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,account_high TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,created_at INTEGER NOT NULL,PRIMARY KEY(account_low,account_high),CHECK(account_low<account_high)) STRICT;
    CREATE INDEX IF NOT EXISTS friendships_high ON friendships(account_high,account_low);
    CREATE TABLE IF NOT EXISTS friend_requests(id INTEGER PRIMARY KEY AUTOINCREMENT,sender TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,account_low TEXT NOT NULL,account_high TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('pending','accepted','rejected','cancelled')),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,CHECK(sender<>recipient),CHECK(account_low<account_high)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS friend_request_pending_pair ON friend_requests(account_low,account_high) WHERE state='pending';
    CREATE INDEX IF NOT EXISTS friend_requests_recipient ON friend_requests(recipient,state);
    CREATE INDEX IF NOT EXISTS friend_requests_sender ON friend_requests(sender,state);
    CREATE INDEX IF NOT EXISTS friend_accepted_pair ON friend_requests(account_low,account_high,id) WHERE state='accepted';
    CREATE TABLE IF NOT EXISTS social_blocks(actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,target TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,created_at INTEGER NOT NULL,PRIMARY KEY(actor,target),CHECK(actor<>target)) STRICT;
    CREATE TABLE IF NOT EXISTS social_versions(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,revision INTEGER NOT NULL DEFAULT 0) STRICT;
  `);
  const all = (sql,...args) => db.prepare(sql).all(...args);
  const nursery=createSpiritVisits({unity,db,one,run,all,now,transaction,requireProfile,getLiveActor,resolveVisit});
  function actor(value) { return identity(requireProfile(requireAccount(value))); }
  function targetFor(account,target) {
    const user=actor(target);
    if (account === user.account) throw new ApiError(400,'SELF_FRIEND','不能把自己添加为好友');
    return user;
  }
  function connected(a,b) { const [low,high]=pair(a,b);return !!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',low,high); }
  function blocked(a,b) { return !!one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',a,b,b,a); }
  function bump(accounts) {
    for (const account of new Set(accounts)) run('INSERT INTO social_versions(account,revision) VALUES(?,1) ON CONFLICT(account) DO UPDATE SET revision=revision+1',account);
  }
  function publicRequest(row) {
    return {id:row.id,sender:actor(row.sender),recipient:actor(row.recipient),state:row.state,createdAt:row.created_at,updatedAt:row.updated_at};
  }
  function relation(a,b) {
    if (a===b) return 'self';
    if (one('SELECT 1 FROM social_blocks WHERE actor=? AND target=?',a,b)) return 'blocked';
    if (blocked(a,b)) return 'unavailable';
    if (connected(a,b)) return 'friend';
    const [low,high]=pair(a,b),pending=one("SELECT sender FROM friend_requests WHERE account_low=? AND account_high=? AND state='pending'",low,high);
    return pending ? pending.sender===a?'outgoing':'incoming' : 'none';
  }
  // The room change path needs only the destination accounts, never the
  // other players' profiles, pending requests or block lists.
  function friendAccounts(account){
    return all('SELECT account_high AS account FROM friendships WHERE account_low=? UNION ALL SELECT account_low FROM friendships WHERE account_high=?',account,account);
  }
  function getFriends(account) {
    actor(account);
    const friends=all(`SELECT u.account,json_extract(u.profile,'$.name') AS name,f.created_at AS since
      FROM (SELECT account_high AS peer,created_at FROM friendships WHERE account_low=?
        UNION ALL SELECT account_low AS peer,created_at FROM friendships WHERE account_high=?) f
      JOIN users u ON u.account=f.peer ORDER BY since,u.account`,account,account);
    const incoming=all("SELECT * FROM friend_requests WHERE recipient=? AND state='pending' ORDER BY created_at,id",account).map(publicRequest);
    const outgoing=all("SELECT * FROM friend_requests WHERE sender=? AND state='pending' ORDER BY created_at,id",account).map(publicRequest);
    return {friends,incoming,outgoing,blocks:all('SELECT target FROM social_blocks WHERE actor=? ORDER BY created_at,target',account).map(row=>actor(row.target)),revision:one('SELECT revision FROM social_versions WHERE account=?',account)?.revision||0,limit:MAX_FRIENDS};
  }
  function searchFriends(account,query) {
    actor(account);
    if (typeof query!=='string') throw new ApiError(400,'INVALID_SEARCH','请输入名字或盒号');
    const q=query.trim();
    if (!q || q.length>24 || /[\u0000-\u001f\u007f]/.test(q)) throw new ApiError(400,'INVALID_SEARCH','请输入 1–24 字的名字或盒号');
    if (!/^\d+$/.test(q) && Array.from(q).length<2) throw new ApiError(400,'INVALID_SEARCH','请输入至少两个字的昵称');
    const rows=/^\d+$/.test(q) ? all('SELECT account FROM users WHERE account=? AND account<>? LIMIT 15',q,account) : all("SELECT account FROM users WHERE account<>? AND instr(lower(json_extract(profile,'$.name')),lower(?))>0 ORDER BY account LIMIT 15",account,q);
    return {users:rows.map(row=>({...actor(row.account),relation:relation(account,row.account)}))};
  }
  function requestFriend(account,target) { return transaction(()=>{
    actor(account); const user=targetFor(account,target),other=user.account;
    if (blocked(account,other)) throw new ApiError(403,'FRIEND_BLOCKED','当前不能向这个盒子发送好友申请');
    if (connected(account,other)) return {message:'已经是好友了',notifyAccounts:[]};
    const [low,high]=pair(account,other),existing=one("SELECT * FROM friend_requests WHERE account_low=? AND account_high=? AND state='pending'",low,high);
    if (existing) return {request:publicRequest(existing),message:existing.sender===account?'已发送申请，等待对方同意':'对方已经申请，请在好友申请中同意',notifyAccounts:[]};
    for (const who of [account,other]) {
      if (one('SELECT count(*) AS count FROM friendships WHERE account_low=? OR account_high=?',who,who).count>=MAX_FRIENDS) throw new ApiError(409,'FRIEND_LIMIT','好友名单已满');
      if (one("SELECT count(*) AS count FROM friend_requests WHERE (sender=? OR recipient=?) AND state='pending'",who,who).count>=MAX_PENDING) throw new ApiError(409,'REQUEST_LIMIT','待处理好友申请已满，请先处理申请');
    }
    const time=now(),result=run("INSERT INTO friend_requests(sender,recipient,account_low,account_high,state,created_at,updated_at) VALUES(?,?,?,?,'pending',?,?)",account,other,low,high,time,time);
    bump([account,other]);return {request:publicRequest(one('SELECT * FROM friend_requests WHERE id=?',Number(result.lastInsertRowid))),message:'好友申请已发送',notifyAccounts:[account,other]};
  }); }
  function respondFriend(account,requestId,decision) { return transaction(()=>{
    actor(account);
    if (!['accept','reject'].includes(decision)) throw new ApiError(400,'INVALID_DECISION','请选择同意或拒绝');
    const row=one('SELECT * FROM friend_requests WHERE id=?',id(requestId));
    if (!row || row.recipient!==account) throw new ApiError(404,'REQUEST_NOT_FOUND','没有找到这条好友申请');
    const wanted=decision==='accept'?'accepted':'rejected';
    if (row.state!== 'pending') {
      if (row.state===wanted) return {message:decision==='accept'?'已经同意申请':'已经拒绝申请',notifyAccounts:[]};
      throw new ApiError(409,'REQUEST_HANDLED','这条申请已经处理');
    }
    const time=now();
    if (decision==='accept') {
      if (blocked(account,row.sender)) throw new ApiError(403,'FRIEND_BLOCKED','当前不能添加这个盒子');
      for (const who of [account,row.sender]) if (one('SELECT count(*) AS count FROM friendships WHERE account_low=? OR account_high=?',who,who).count>=MAX_FRIENDS) throw new ApiError(409,'FRIEND_LIMIT','好友名单已满');
      run('INSERT OR IGNORE INTO friendships(account_low,account_high,created_at) VALUES(?,?,?)',row.account_low,row.account_high,time);
      if(missionHooks)for(const who of [account,row.sender]){const p=requireProfile(who);missionHooks.friendAccepted(p,{otherAccount:who===account?row.sender:account,receiptId:'friend-accepted:'+row.id});persist(p);}
    }
    run('UPDATE friend_requests SET state=?,updated_at=? WHERE id=?',wanted,time,row.id);
    bump([account,row.sender]);
    return {message:decision==='accept'?'已经成为好友':'已拒绝好友申请',notifyAccounts:[account,row.sender],
      ...(decision==='accept'?{acceptedFriend:{applicant:row.sender,peer:account,requestId:row.id,since:time}}:{})};
  }); }
  // A queued socket update must still describe the current friendship,
  // not a previous application accepted before a removal or a block.
  function currentFriendAcceptance({applicant,peer,requestId,since}) {
    const [low,high]=pair(applicant,peer);
    return !blocked(applicant,peer)&&!!one(`
      SELECT 1 FROM friendships f JOIN friend_requests r
        ON r.account_low=f.account_low AND r.account_high=f.account_high
      WHERE f.account_low=? AND f.account_high=? AND f.created_at=?
        AND r.id=? AND r.sender=? AND r.recipient=? AND r.state='accepted'
        AND NOT EXISTS (SELECT 1 FROM friend_requests n WHERE n.account_low=f.account_low
          AND n.account_high=f.account_high AND n.state='accepted' AND n.id>r.id)
    `,low,high,since,requestId,applicant,peer);
  }
  function cancelFriend(account,requestId) { return transaction(()=>{
    actor(account);const row=one('SELECT * FROM friend_requests WHERE id=?',id(requestId));
    if (!row || row.sender!==account) throw new ApiError(404,'REQUEST_NOT_FOUND','没有找到这条好友申请');
    if (row.state==='cancelled') return {message:'申请已撤回',notifyAccounts:[]};
    if (row.state!=='pending') throw new ApiError(409,'REQUEST_HANDLED','这条申请已经处理');
    run("UPDATE friend_requests SET state='cancelled',updated_at=? WHERE id=?",now(),row.id);bump([account,row.recipient]);
    return {message:'申请已撤回',notifyAccounts:[account,row.recipient]};
  }); }
  function removeFriend(account,target) { return transaction(()=>{
    actor(account);const other=targetFor(account,target).account,[low,high]=pair(account,other);
    const changed=Number(run('DELETE FROM friendships WHERE account_low=? AND account_high=?',low,high).changes)>0;
    if (changed){nursery.forget(account,other);bump([account,other]);}
    return {message:'已从好友名单移除',notifyAccounts:changed?[account,other]:[]};
  }); }
  function blockFriend(account,target) { return transaction(()=>{
    actor(account);const other=targetFor(account,target).account,[low,high]=pair(account,other);
    const changed=Number(run('INSERT OR IGNORE INTO social_blocks(actor,target,created_at) VALUES(?,?,?)',account,other,now()).changes)>0;
    run('DELETE FROM friendships WHERE account_low=? AND account_high=?',low,high);
    nursery.forget(account,other);
    run("UPDATE friend_requests SET state='cancelled',updated_at=? WHERE account_low=? AND account_high=? AND state='pending'",now(),low,high);
    if (changed) bump([account,other]);return {message:'已加入黑名单',notifyAccounts:changed?[account,other]:[]};
  }); }
  function unblockFriend(account,target) { return transaction(()=>{
    actor(account);const other=targetFor(account,target).account,changed=Number(run('DELETE FROM social_blocks WHERE actor=? AND target=?',account,other).changes)>0;
    if (changed) bump([account,other]);return {message:'已移出黑名单，可以重新申请好友',notifyAccounts:changed?[account,other]:[]};
  }); }
  function resolveVisit(account,owner=account,scene='home') {
    const viewer=actor(account),host=actor(owner||account);
    if(host.account!==viewer.account){
      if((!visitable.has(scene)&&scene!=='spiritRoom')||blocked(account,host.account)||!connected(account,host.account))
        throw new ApiError(403,'VISIT_FORBIDDEN','只有已同意的好友可以参观。');
      // Not part of the general allowlist: every legacy room stays private
      // until its owner explicitly opens the six display positions.
      if(scene==='spiritRoom'&&!nursery.isOpen(host.account))
        throw new ApiError(403,'VISIT_FORBIDDEN','主人尚未开放精灵小屋。');
    }
    if(host.account!==viewer.account&&LIFE_RULES.homeRooms.includes(scene)&&isHomeLocked?.(host.account))
      throw new ApiError(403,'HOME_LOCKED','主人已经锁门，暂时不能进屋。');
    return {owner:host,ownerAccount:host.account,readOnly:host.account!==viewer.account};
  }
  return {...nursery.methods,practiceRival:nursery.practiceRival,practiceRemaining:nursery.practiceRemaining,isSocialBlocked:blocked,currentFriendAcceptance,friendAccounts,getFriends,searchFriends,requestFriend,respondFriend,cancelFriend,removeFriend,blockFriend,unblockFriend,resolveVisit};
}
