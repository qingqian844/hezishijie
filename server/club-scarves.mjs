// config.xml 443–449, Box News 83. The archived colours and IDs are
// known. The thresholds and a separate free claim per colour are local.
const colours=['黄','绿','蓝','紫','橙','红','黑'].map((colour,i)=>({
  itemId:String(10199+i),name:colour+'色头巾',required:i+1
}));
const byId=new Map(colours.map(item=>[item.itemId,item]));

// The wardrobe sends strings, including for old numeric inventory rows.
// Restrict this compatibility to actual headband rows in the hat bag.
export function legacyClubScarf(caps,id){
  return (id==='10028'||byId.has(id))&&caps.some(row=>Array.isArray(row)&&row[0]===Number(id));
}

export function createClubScarves({db,one,run,now,transaction,isDeploymentDraining,current,view,persist,ticket,fail,hatReserved,tonic}){
  db.exec(`CREATE TABLE IF NOT EXISTS kunta_club_scarves(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    item_id TEXT NOT NULL, request_id TEXT NOT NULL,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,item_id), UNIQUE(account,request_id)
  ) STRICT;`);
  const claims=db.prepare('SELECT item_id FROM kunta_club_scarves WHERE account=?');
  function old(account,id){
    const row=one('SELECT receipt FROM kunta_club_scarves WHERE account=? AND request_id=?',account,id);
    return row&&JSON.parse(row.receipt);
  }
  function read(p,ctx,credit){
    if(!credit)return null;
    const {account,server,scene,visitOwner,visitTeamId,inventory:{caps}}=p;
    const {teamId,total,day}=credit;
    const relation=one(`SELECT m.joined_at,coalesce(e.serial,0) AS epoch
      FROM team_members m LEFT JOIN team_combat_membership_epoch e ON e.account=m.account
      WHERE m.account=? AND m.team_id=?`,account,teamId);
    if(!relation)return null;
    const full=caps.length>=10000;
    const bag=new Set(caps.map(row=>String(row?.[0])));
    const issued=new Set(claims.all(account).map(row=>row.item_id));
    const rows=colours.map(item=>{
      const eligible=total>=item.required,owned=bag.has(item.itemId);
      const reserved=!!hatReserved(account,item.itemId),claimed=issued.has(item.itemId);
      return {...item,eligible,owned,reserved,claimed,canClaim:eligible&&!owned&&!reserved&&!claimed&&!full};
    });
    // A potion changes spent credit, never lifetime qualification in this hall.
    return {teamId,total,full,rows,ticket:ticket('club-scarf-v1',account,ctx.sessionId,server,scene,
      visitOwner,visitTeamId,teamId,relation.joined_at,relation.epoch,day,total,caps,rows)};
  }
  function claim(account,body,ctx){
    const {action,teamId,itemId,requestId,ticket:quote}=body;
    const fields=['action','teamId','itemId','requestId','ticket','confirmed'];
    const check=body.check===true;
    if(check)fields.push('check');
    if(Array.isArray(body)||Object.keys(body).length!==fields.length||fields.some(key=>!Object.hasOwn(body,key))||
       !Number.isSafeInteger(teamId)||teamId<1||!byId.has(itemId)||body.confirmed!==true||
       typeof quote!=='string'||!/^[0-9a-f]{32}$/.test(quote)||
       typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId))
      fail('INPUT','请选择一种头巾并确认领取。',400);
    return transaction(()=>{
      const profile=current(account,ctx),at=now(),club=view(profile,ctx,at),prior=old(account,requestId);
      if(prior){
        if(prior.itemId!==itemId||prior.teamId!==teamId||prior.ticket!==quote)
          fail('CONFLICT','请核对原头巾领取回单。');
        return {profile,club,receipt:prior,replayed:true};
      }
      if(tonic.old(account,requestId)||
        one("SELECT 1 FROM kunta_club WHERE account=? AND json_extract(receipt,'$.requestId')=?",account,requestId))
        fail('CONFLICT','此编号已在手册中用过。');
      if(check)fail('MISSING','未查到本次领取，请重新查看头巾。');
      if(isDeploymentDraining())fail('PAUSE','手册暂缓发放，请稍后再试。',503);
      if(!club.member)fail('PASS','请先找锦囊领取昆塔会令牌。');
      const c=club.scarves;
      if(!c||c.teamId!==teamId)fail('TEAM','请先查看当前加入的堂。');
      if(c.ticket!==quote)fail('STALE','领取资格或背包有变化，请重新查看头巾。');
      const item=c.rows.find(row=>row.itemId===itemId);
      if(item.claimed||item.owned)fail('OWNED','这条头巾已经领取或在背包里了。');
      if(item.reserved)fail('RESERVED','请先取回摊位上的同色头巾。');
      if(!item.eligible)fail('LEVEL','本次入堂累计贡献还不足。');
      if(c.full)fail('FULL','请先在盒帽背包中留一个空位。');
      const {server,scene,inventory:{caps}}=profile;
      const receipt={action,teamId,itemId,name:item.name,required:item.required,total:c.total,
        ticket:quote,requestId,changed:true,server,scene,at,before:caps.length,after:caps.length+1};
      caps.push([itemId,item.name,0,'Infinity','club-v1']);
      persist(profile);
      run('INSERT INTO kunta_club_scarves VALUES(?,?,?,?)',account,itemId,requestId,JSON.stringify(receipt));
      return {profile,club:view(profile,ctx,at),receipt,replayed:false};
    });
  }
  return {read,old,claim};
}
