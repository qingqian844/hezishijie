// 推推涂鸦板只展示画室公开的原画。推荐由本机编辑单独选择，不改变画室审核和评奖。
import {ApiError} from './auth.mjs';
import {checkDrawing} from './studio-sketches.mjs';

export const publicDoodle="w.channel='paint' AND w.state='approved' AND w.content IS NOT NULL";
export const doodleId=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
const pageSize=4;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const fail=(key,message,status=409)=>{throw new ApiError(status,'DOODLE_'+key,message);};
function parse(q){
  const bad=()=>fail('FORM','请重新打开推推涂鸦板。',400);
  if(!q||typeof q!=='object'||Array.isArray(q))bad();
  const {owner,scene,server,action,feed,page,id}=q;
  if(!owner||typeof owner!=='string'||!scene||typeof scene!=='string'||!positive(server)||feed!=='featured')bad();
  const b={owner,scene,server,action,feed};
  if(action==='read'&&positive(page)&&page<=1000000)b.page=page;
  else if(action==='view'&&doodleId(id))b.id=id;
  else bad();
  if(Object.keys(q).length!==Object.keys(b).length||!Object.keys(b).every(k=>Object.hasOwn(q,k)))bad();
  return b;
}

function init(db){
  db.exec(`CREATE TABLE IF NOT EXISTS doodle_features(
    work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
    featured_at INTEGER NOT NULL CHECK(featured_at>=0)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS doodle_recent ON doodle_features(featured_at DESC,work_id);
  CREATE TRIGGER IF NOT EXISTS doodle_unhang AFTER UPDATE OF state,content,account,channel ON studio_works
    WHEN NEW.state<>'approved' OR NEW.channel<>'paint' OR NEW.content IS NOT OLD.content
      OR NEW.account<>OLD.account BEGIN
      DELETE FROM doodle_features WHERE work_id=OLD.id;
    END;`);
}

const picture=({content,mine,...row})=>({...row,mine:!!mine,art:checkDrawing(JSON.parse(content))});
export function createDoodleGallery({db,transaction,requireProfile,getLiveActor}){
  init(db);
  // 计数、翻页和放大都重查同一份可见范围，旧缩略图不是访问凭证。
  const from=` FROM doodle_features f JOIN studio_works w ON w.id=f.work_id
    JOIN users u ON u.account=w.account
    WHERE ${publicDoodle}
      AND NOT EXISTS(SELECT 1 FROM social_blocks s WHERE s.actor=?1 AND s.target=w.account)
      AND NOT EXISTS(SELECT 1 FROM social_blocks s WHERE s.actor=w.account AND s.target=?1)`;
  const select=`SELECT w.id,w.account=?1 AS mine,json_extract(u.profile,'$.name') AS name,
    w.content,w.submitted_at AS submittedAt,f.featured_at AS featuredAt`+from;
  const count=db.prepare('SELECT count(*) AS total'+from);
  const read=db.prepare(select+' ORDER BY f.featured_at DESC,f.work_id LIMIT ?2 OFFSET ?3');
  const view=db.prepare(select+' AND w.id=?2');
  function doodleGalleryAction(account,raw,ctx){
    const b=parse(raw);
    return transaction(()=>{
      const {scene,server}=requireProfile(account);
      const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||live.scene!==scene||live.server!==server||b.owner!==account||b.server!==server||b.scene!==scene)
        fail('ROOM','请等当前角色和站台连接好再试。');
      const base={account,scene,server,feed:b.feed};
      if(b.action==='view'){
        const row=view.get({'?1':account,'?2':b.id});
        if(!row)fail('GONE','暂时看不到这幅画，请重读涂鸦板。');
        return {gallery:{...base,entry:picture(row)}};
      }
      const {total}=count.get({'?1':account});
      const pages=Math.max(1,Math.ceil(total/pageSize)),page=Math.min(b.page,pages);
      const rows=read.all({'?1':account,'?2':pageSize,'?3':(page-1)*pageSize}).map(picture);
      return {gallery:{...base,total,page,pages,rows}};
    });
  }
  return {doodleGalleryAction};
}
