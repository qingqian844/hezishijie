// 51921 十佳主题推推评选。原活动 1 月 17 日到 2 月 17 日，共 32 日。
// 本机以 2013 年 1 月 17 日为首期，五周一次，取前 32 天的作品，剩余三天开始评选。
import {ApiError} from './auth.mjs';
import {positive,channelId,visibleChannel,channelFields} from './tuitui-themes.mjs';
import {themeDay} from './theme-stream.mjs';

const issueDays=32,issueSpan=35;
export const themeDebut=Date.UTC(2013,0,17)/86400000;
export const themeIssue=day=>themeDebut+Math.floor((day-themeDebut)/issueSpan)*issueSpan;
export const issueDate=day=>new Date(day*86400000).toISOString().slice(0,10);
export const issueEnd=issue=>issue+issueDays;
const midnight=day=>day*86400000-28800000;
const fail=(kind,msg,status=400)=>{throw new ApiError(status,'THEMEHONOR_'+kind,msg);};
function parse(q){
  const bad=()=>fail('FORM','请从每周推荐打开十佳评选。');
  if(!q||typeof q!=='object'||Array.isArray(q))bad();
  const {owner,scene,server,action,issue,page,channel}=q;
  if(!positive(server)||typeof scene!=='string'||!scene||typeof owner!=='string'||!owner||
    issue!==null&&(!positive(issue)||themeIssue(issue)!==issue))bad();
  const fields=extra=>{
    const b={owner,scene,server,action,issue,...extra},keys=Object.keys(b);
    if(keys.length!==Object.keys(q).length||!keys.every(k=>Object.hasOwn(q,k)))bad();
    return b;
  };
  if(action==='read'&&positive(page)&&page<=3)return fields({page});
  if(action==='visit'&&channelId(channel)&&issue!==null)return fields({channel});
  bad();
}
export function themeFigures(db,id,issue){
  const end=issueEnd(issue);
  const posts=db.prepare(`SELECT count(*) AS n FROM theme_entries
    WHERE channel=? AND state='published' AND day>=? AND day<?`).get(id,issue,end).n;
  const fans=db.prepare('SELECT count(*) AS n FROM theme_fans WHERE channel=?').get(id).n;
  const shares=db.prepare(`SELECT f.checked FROM theme_entries e JOIN theme_forwards f ON f.post=e.id
    WHERE e.channel=? AND e.state='published' AND f.state='featured' AND f.checked>=? AND f.checked<?`)
    .all(id,midnight(issue),midnight(end));
  const forwards=Array(Math.ceil(issueDays/7)).fill(0);
  for(const r of shares)forwards[Math.floor((themeDay(r.checked)-issue)/7)]++;
  const stars=db.prepare(`SELECT count(*) AS n FROM theme_boards h
    WHERE h.board='star' AND h.channel=? AND h.selected>=? AND h.selected<?
    AND EXISTS(SELECT 1 FROM theme_entries e WHERE e.channel=h.channel AND e.state='published'
      AND e.day BETWEEN h.week AND h.week+6 AND e.day<?)`).get(id,midnight(issue),midnight(end),end).n;
  return {posts,fans,forwards,stars};
}

export function createThemeHonors({db,transaction,requireProfile,getLiveActor,now}){
  db.exec(`CREATE TABLE IF NOT EXISTS theme_honors(
    issue INTEGER NOT NULL,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    channel TEXT NOT NULL REFERENCES theme_channels(id) ON DELETE CASCADE,
    selected INTEGER NOT NULL,figures TEXT NOT NULL CHECK(json_valid(figures)),
    PRIMARY KEY(issue,account),UNIQUE(issue,channel)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS theme_honors_person ON theme_honors(account,issue DESC);`);
  const visible=` FROM theme_honors h JOIN theme_channels c ON c.id=h.channel
    WHERE c.id IN (SELECT c.id${visibleChannel})
      AND EXISTS(SELECT 1 FROM theme_entries e WHERE e.channel=h.channel
        AND e.state='published' AND e.day>=h.issue AND e.day<h.issue+${issueDays})`;
  const first=db.prepare('SELECT min(h.issue) AS earliest'+visible+' AND h.issue<=?2');
  const count=db.prepare('SELECT count(*) AS n'+visible+' AND h.issue=?2');
  const roster=db.prepare('SELECT '+channelFields+visible+' AND h.issue=?2 ORDER BY c.number LIMIT 4 OFFSET ?3');
  const award=db.prepare('SELECT '+channelFields+',h.figures'+visible+' AND h.issue=?2 AND c.id=?3');
  const article=db.prepare(`SELECT words FROM theme_entries WHERE channel=? AND state='published'
    AND day>=? AND day<? ORDER BY checked DESC,rowid DESC LIMIT 1`);
  const active=db.prepare("SELECT id,number,title,opened FROM theme_channels WHERE owner=? AND state='open'");
  const history=db.prepare('SELECT min(issue) AS oldest,max(issue) AS recent FROM theme_honors WHERE account=? AND issue<=?');
  const personal=db.prepare(`SELECT c.number,h.figures,h.selected FROM theme_honors h
    JOIN theme_channels c ON h.channel=c.id WHERE h.account=? AND h.issue=?`);
  const show=r=>({...r,mine:!!r.mine,following:!!r.following});

  function view(p,b){
    const {account,scene,server}=p,day=themeDay(now()),current=themeIssue(day),issue=b.issue??current;
    if(issue>current)fail('ISSUE','请重新选择评选期次。',409);
    const m=active.get(account);
    const own=history.get(account,current);
    const oldest=Math.min(current,first.get({'?1':account,'?2':current}).earliest??current,own.oldest??current,
      m?themeIssue(themeDay(m.opened)):current);
    if(issue<oldest&&b.action==='read')fail('ISSUE','暂时没有这期记录。',409);
    const values={'?1':account,'?2':issue};
    const mine=m&&themeDay(m.opened)<issueEnd(issue)?
      {id:m.id,title:m.title,number:m.number,figures:themeFigures(db,m.id,issue)}:null;
    const r=personal.get(account,issue);
    const honor=r?{number:r.number,figures:JSON.parse(r.figures),selected:r.selected}:null;
    const info={account,scene,server,current,issue,oldest,day,recent:own.recent,mine,honor};
    if(b.action==='visit'){
      const hit=award.get({...values,'?3':b.channel});
      if(!hit)fail('GONE','这份入选作品暂时不能查看。',409);
      const text=article.get(b.channel,issue,issueEnd(issue)).words;
      return {...info,entry:{...show(hit),text,figures:JSON.parse(hit.figures)}};
    }
    const total=count.get(values).n;
    const pages=Math.max(1,Math.ceil(total/4)),page=Math.min(pages,b.page);
    const rows=roster.all({...values,'?3':(page-1)*4}).map(show);
    return {...info,total,page,pages,rows};
  }
  function themeHonorAction(account,raw,ctx){
    const b=parse(raw);
    return transaction(()=>{
      const p=requireProfile(account);
      const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||live.scene!==p.scene||live.server!==p.server||b.owner!==account||b.server!==p.server||b.scene!==p.scene)
        fail('ROOM','请重新连接当前角色和站台。',409);
      return {honors:view(p,b)};
    });
  }
  return {themeHonorAction};
}
