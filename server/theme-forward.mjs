// 原页 51921 允许发推推后向盒子世界或辅导员请求推荐。
// 本机用主持人核对代替外发。引用原稿，撤稿和停办即时移除推荐。
export const forwardTargets={official:'盒子世界',guide:'辅导员'};
export const validTarget=key=>typeof key==='string'&&Object.hasOwn(forwardTargets,key);
export const forwardFilter=` AND EXISTS(SELECT 1 FROM theme_forwards f
 WHERE f.post=e.id AND f.state='featured')`;
export const forwardOrder=`(SELECT f.checked FROM theme_forwards f WHERE f.post=e.id) DESC,
 (SELECT f.rowid FROM theme_forwards f WHERE f.post=e.id) DESC`;

export function createThemeForwards(db,fail){
  db.exec(`CREATE TABLE IF NOT EXISTS theme_forwards(
    post TEXT PRIMARY KEY REFERENCES theme_entries(id) ON DELETE CASCADE,
    target TEXT NOT NULL CHECK(target IN ('official','guide')),
    state TEXT NOT NULL CHECK(state IN ('requested','featured','declined','closed')),
    asked INTEGER NOT NULL,checked INTEGER,
    CHECK(state NOT IN ('featured','declined') OR checked IS NOT NULL)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS theme_forwards_list ON theme_forwards(state,checked DESC);
  CREATE TRIGGER IF NOT EXISTS theme_forwards_close AFTER UPDATE OF state ON theme_entries
    WHEN OLD.state='published' AND NEW.state<>'published' BEGIN
      UPDATE theme_forwards SET state='closed' WHERE post=OLD.id;
    END;`);
  const note=db.prepare("SELECT target,state FROM theme_forwards WHERE post=? AND state<>'closed'");
  const ask=db.prepare(`INSERT INTO theme_forwards(post,target,state,asked)
    SELECT id,?,'requested',? FROM theme_entries WHERE id=? AND channel=? AND state='published'
    ON CONFLICT(post) DO NOTHING`);
  function decorate(row){
    if(row.state!=='published')return row;
    const item=note.get(row.post);
    if(item&&(row.mine||item.state==='featured'))row.forward={...item};
    return row;
  }
  function requestForward(b,time){
    if(ask.run(b.target,time,b.post,b.channel).changes!==1)
      fail('FORWARD','只能为自己已发布且未申请过的推推请求推荐。');
    return {post:b.post,target:b.target,state:'requested'};
  }
  return {decorate,requestForward};
}
