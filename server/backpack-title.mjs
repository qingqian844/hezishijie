// E1 55:09–55:14. Owning a title and showing it are separate choices.
// Active grants belong to the formation, not to a nickname or a copied label.
import {ApiError} from './auth.mjs';

export function ownedOathTitle(one,profile) {
  const record=profile?.oath;
  if(!record?.groupId)return null;
  const row=one(`SELECT g.title FROM oath_group_members m
    JOIN oath_groups g ON g.id=m.group_id AND g.active=1
    JOIN oath_titles t ON t.group_id=m.group_id AND t.account=m.account
    WHERE m.account=? AND m.group_id=? AND m.left_at IS NULL AND t.revoked_at IS NULL
      AND t.title=g.title`,profile.account,record.groupId);
  if(!row||!row.title||row.title!==record.title)return null;
  return {title:row.title,groupId:record.groupId,equipped:record.equipped===true};
}

export function ownedAthleteTitle(one,p) {
  if(!p?.athlete||!one("SELECT 1 FROM sports_claims WHERE account=? AND kind='champion' LIMIT 1",p.account))return null;
  return {id:'athlete',title:'奥运健将',equipped:p.athlete.equipped===true};
}

export function visibleTitle(one,p) {
  if(p?.oath?.equipped===true)return ownedOathTitle(one,p)?.title||null;
  if(p?.athlete?.equipped===true)return ownedAthleteTitle(one,p)?.title||null;
  return null;
}

export function chooseBackpackTitle(one,persist,p,body) {
  if(body?.id==='athlete'&&!Array.isArray(body)&&Object.keys(body).length===2&&typeof body.equipped==='boolean'){
    const grant=ownedAthleteTitle(one,p);
    if(!grant)throw new ApiError(409,'TITLE_UNAVAILABLE','请先领取争霸赛冠军礼');
    if(body.equipped!==grant.equipped){
      p.athlete.equipped=body.equipped;
      if(body.equipped&&p.oath)p.oath.equipped=false;
      persist(p);
    }
    return {profile:p};
  }
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['groupId','equipped'].includes(k))||
     typeof body.equipped!=='boolean'||typeof body.groupId!=='string'||body.groupId.length!==36)
    throw new ApiError(400,'INVALID_TITLE','请选择当前结义称号');
  const grant=ownedOathTitle(one,p);
  if(!grant||grant.groupId!==body.groupId)
    throw new ApiError(409,'TITLE_UNAVAILABLE','结义称号已变更，请重新打开背包');
  if(body.equipped!==grant.equipped){
    p.oath.equipped=body.equipped;
    if(body.equipped&&p.athlete)p.athlete.equipped=false;
    persist(p);
  }
  return {profile:p};
}
