// 51975「关注的好友」。本机只关注当前好友的一次已接受申请，跟主题号盒粉互相独立。
// 名单与筛选使用同一份好友关系。解除关系时同时清掉两个方向的关注，再加也不会自动恢复。
import {createHash} from 'node:crypto';

const peers=` FROM friendships p JOIN friend_requests r ON r.id=(
    SELECT max(id) FROM friend_requests
    WHERE account_low=p.account_low AND account_high=p.account_high AND state='accepted')
  JOIN users peer ON peer.account=CASE WHEN p.account_low=?1 THEN p.account_high ELSE p.account_low END
  WHERE (p.account_low=?1 OR p.account_high=?1)
    AND NOT EXISTS(SELECT 1 FROM social_blocks s WHERE s.actor=?1 AND s.target=peer.account)
    AND NOT EXISTS(SELECT 1 FROM social_blocks s WHERE s.actor=peer.account AND s.target=?1)`;
const chosen='EXISTS(SELECT 1 FROM doodle_follows d WHERE d.reader=?1 AND d.link=r.id)';
export const followedDoodles=' AND w.account IN (SELECT peer.account'+peers+' AND '+chosen+')';

function init(db){
  db.exec(`CREATE TABLE IF NOT EXISTS doodle_readers(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS doodle_follows(
    reader TEXT NOT NULL REFERENCES doodle_readers(account) ON DELETE CASCADE,
    link INTEGER NOT NULL REFERENCES friend_requests(id) ON DELETE CASCADE,
    PRIMARY KEY(reader,link)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS doodle_follow_link ON doodle_follows(link);
  CREATE TABLE IF NOT EXISTS doodle_actions(
    account TEXT NOT NULL REFERENCES doodle_readers(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS doodle_unfollow_pair AFTER DELETE ON friendships BEGIN
    UPDATE doodle_readers SET version=version+1 WHERE account IN (
      SELECT d.reader FROM doodle_follows d JOIN friend_requests r ON d.link=r.id
      WHERE r.account_low=OLD.account_low AND r.account_high=OLD.account_high AND r.state='accepted');
    DELETE FROM doodle_follows WHERE link IN (
      SELECT id FROM friend_requests WHERE account_low=OLD.account_low AND account_high=OLD.account_high AND state='accepted');
  END;`);
}

// 在画廊复核角色和站台的同一笔事务内调用。重试只回原单，名单始终依最新关系重读。
export function createDoodleFollowing({db,fail,isDeploymentDraining,pageSize}){
  init(db);
  const start=db.prepare('INSERT INTO doodle_readers(account) VALUES(?) ON CONFLICT DO NOTHING');
  const current=db.prepare('SELECT version FROM doodle_readers WHERE account=?');
  const advance=db.prepare('UPDATE doodle_readers SET version=version+1 WHERE account=? AND version=?');
  const prior=db.prepare('SELECT digest,receipt FROM doodle_actions WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO doodle_actions VALUES(?,?,?,?)');
  const count=db.prepare('SELECT count(*) AS total'+peers);
  const fields=`SELECT r.id AS link,json_extract(peer.profile,'$.name') AS name,${chosen} AS following`;
  const list=db.prepare(fields+peers+' ORDER BY r.id DESC LIMIT ?2 OFFSET ?3');
  const find=db.prepare(fields+peers+' AND r.id=?2');
  const add=db.prepare('INSERT INTO doodle_follows VALUES(?,?)');
  const remove=db.prepare('DELETE FROM doodle_follows WHERE reader=? AND link=?');
  return function roster(base,b){
    const {account}=base;
    function gallery(){
      const {total}=count.get({'?1':account});
      const pages=Math.max(1,Math.ceil(total/pageSize)),page=Math.min(b.page,pages);
      const friends=list.all({'?1':account,'?2':pageSize,'?3':(page-1)*pageSize})
        .map(r=>({...r,following:!!r.following}));
      return {...base,total,page,pages,friends,version:current.get(account)?.version??0};
    }
    if(b.action==='friends')return {gallery:gallery()};
    const key=b.requestId.replaceAll('-','');
    const digest=createHash('sha256').update(JSON.stringify(b)).digest('hex');
    const old=prior.get(account,key);
    if(old){
      if(old.digest!==digest)fail('CONFLICT','请勿更改原关注回单。');
      return {gallery:gallery(),receipt:JSON.parse(old.receipt),replayed:true};
    }
    if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
    const friend=find.get({'?1':account,'?2':b.link}),follow=b.action==='follow';
    if(!friend||friend.name!==b.friend)fail('FRIEND','好友名单有变化，请重新选择。');
    if(!!friend.following===follow)fail('STALE','关注状态有变化，请刷新名单。');
    start.run(account);
    if(advance.run(account,b.version).changes!==1)fail('STALE','关注状态有变化，请刷新名单。');
    (follow?add:remove).run(account,b.link);
    const receipt={action:b.action,requestId:b.requestId,version:b.version+1};
    save.run(account,key,digest,JSON.stringify(receipt));
    return {gallery:gallery(),receipt,replayed:false};
  };
}
