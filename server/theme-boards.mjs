// 51921 提到每周从明星榜和人气榜推荐主题推推。没有保留下来的排序公式，
// 本机由主持人分榜选号，按推荐时间展示，始终回查当周仍可见的原稿。
import {ApiError} from './auth.mjs';
import {channelId,positive,visibleChannel,channelFields} from './tuitui-themes.mjs';
import {themeDay} from './theme-stream.mjs';
import {themeWeek} from './theme-pay.mjs';

export const boardKeys=['star','popular'];
export const boardTitles=['推推明星榜','推推人气榜'];
const fail=(kind,msg,status=400)=>{throw new ApiError(status,'THEMEBOARD_'+kind,msg);};
const isWeek=n=>Number.isSafeInteger(n)&&n>=0&&n%7===0;
function parse(q){
  const bad=()=>fail('FORM','请从主题推推重新打开榜单。');
  if(!q||typeof q!=='object'||Array.isArray(q))bad();
  const {owner,scene,server,action,board,week,page,channel}=q;
  if(!positive(server)||typeof scene!=='string'||!scene||typeof owner!=='string'||!owner)bad();
  if(!boardKeys.includes(board)||week!==null&&!isWeek(week))bad();
  const fields=extra=>{
    const b={owner,scene,server,action,board,week,...extra},keys=Object.keys(b);
    if(keys.length!==Object.keys(q).length||!keys.every(k=>Object.hasOwn(q,k)))bad();
    return b;
  };
  if(action==='read'&&positive(page)&&page<=1000000)return fields({page});
  if(action==='visit'&&channelId(channel)&&isWeek(week))return fields({channel});
  bad();
}

export function createThemeBoards({db,transaction,requireProfile,getLiveActor,now}){
  db.exec(`CREATE TABLE IF NOT EXISTS theme_boards(
    week INTEGER NOT NULL CHECK(week>=0 AND week%7=0),
    board TEXT NOT NULL CHECK(board IN ('star','popular')),
    channel TEXT NOT NULL REFERENCES theme_channels(id) ON DELETE CASCADE,
    selected INTEGER NOT NULL,
    PRIMARY KEY(week,board,channel)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS theme_boards_week ON theme_boards(board,week,selected DESC);
  CREATE INDEX IF NOT EXISTS theme_boards_record ON theme_boards(channel,board,week);`);
  const publicRows=` FROM theme_boards h JOIN theme_channels c ON c.id=h.channel
    WHERE c.id IN (SELECT c.id${visibleChannel})
    AND EXISTS(SELECT 1 FROM theme_entries e WHERE e.channel=c.id AND e.state='published'
      AND e.day BETWEEN h.week AND h.week+6)`;
  const forWeek=publicRows+' AND h.board=?2 AND h.week=?3';
  const first=db.prepare('SELECT min(h.week) AS oldest'+publicRows+' AND h.week<=?2');
  const size=db.prepare('SELECT count(*) AS total'+forWeek);
  const order=' ORDER BY h.selected DESC,h.rowid DESC';
  const list=db.prepare('SELECT '+channelFields+forWeek+order+' LIMIT 4 OFFSET ?4');
  const one=db.prepare('SELECT '+channelFields+forWeek+' AND h.channel=?4');
  const personal=db.prepare(`SELECT c.id,c.number FROM theme_channels c WHERE c.owner=? AND c.state='open'`);
  const mentions=db.prepare('SELECT h.board'+publicRows+' AND h.week=?2 AND c.owner=?1 ORDER BY h.board');
  const stars=db.prepare("SELECT count(*) AS n"+publicRows+" AND h.board='star' AND h.week<=?2 AND c.id=?3");
  const articles=db.prepare(`SELECT count(*) AS n FROM theme_entries e WHERE e.channel=? AND e.state='published'
    AND e.day BETWEEN ? AND ?`);
  const picks=db.prepare(`SELECT count(*) AS n FROM theme_forwards f JOIN theme_entries e ON e.id=f.post
    WHERE e.channel=? AND e.state='published' AND f.state='featured' AND f.checked>=? AND f.checked<?`);
  const latest=db.prepare(`SELECT e.words FROM theme_entries e WHERE e.channel=? AND e.state='published'
    AND e.day BETWEEN ? AND ? ORDER BY e.checked DESC,e.rowid DESC LIMIT 1`);
  const date=day=>day*86400000-8*3600000;

  function view(p,b){
    const {account,scene,server}=p,current=themeWeek(themeDay(now())),board=b.board;
    const oldest=first.get({'?1':account,'?2':current}).oldest??current;
    const week=b.week??current;
    if(week>current)fail('WEEK','这一周还没有开始。');
    if(week<oldest&&b.action==='read')fail('WEEK','请回到现有的推荐周次。',409);
    const values={'?1':account,'?2':board,'?3':week};
    const mine=personal.get(account)??null;
    const history=id=>stars.get({'?1':account,'?2':week,'?3':id}).n;
    if(mine){
      mine.boards=mentions.all({'?1':account,'?2':week}).map(r=>r.board);
      mine.stars=history(mine.id);
    }
    const info={account,scene,server,current,week,oldest,board,mine};
    const format=r=>{
      const posts=articles.get(r.id,week,week+6).n;
      const forwards=picks.get(r.id,date(week),date(week+7)).n;
      return {...r,mine:!!r.mine,following:!!r.following,posts,forwards};
    };
    if(b.action==='visit'){
      const r=one.get({...values,'?4':b.channel});
      if(!r)fail('GONE','这里的推推暂时不能查看。',409);
      const sample=latest.get(r.id,week,week+6);
      return {...info,entry:{...format(r),stars:history(r.id),text:sample.words}};
    }
    const total=size.get(values).total;
    const pages=Math.max(1,Math.ceil(total/4)),page=Math.min(b.page,pages);
    const rows=list.all({...values,'?4':(page-1)*4}).map(format);
    return {...info,total,page,pages,rows};
  }
  function themeBoardAction(account,raw,ctx){
    const b=parse(raw);
    return transaction(()=>{
      const p=requireProfile(account);
      const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||live.scene!==p.scene||live.server!==p.server||b.owner!==account||b.server!==p.server||b.scene!==p.scene)
        fail('ROOM','请重新连接当前站台。',409);
      return {chart:view(p,b)};
    });
  }
  return {themeBoardAction};
}
