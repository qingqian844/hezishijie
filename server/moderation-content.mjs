import {randomUUID} from 'node:crypto';

// Only text actually committed by a successful action enters the outbox.
export function hasPublicText(path, body) {
  if(path==='/api/home/notes/action')return body.action==='post';
  if(path==='/api/dart/action')return body.action==='post';
  if(path==='/api/topic/action')return body.action==='post';
  if(path==='/api/mood-bread/action')return body.action==='bake';
  if(path==='/api/profile')return typeof body.name==='string';
  if(['/api/private-chats/send','/api/postal/send','/api/teams/chat/send'].includes(path))return true;
  if(path==='/api/home/gift')return typeof body.message==='string'&&!!body.message.trim();
  const actions={'/api/teams/action':['create','announcement'],'/api/oaths/action':['rename'],'/api/dream/action':['plant'],'/api/flea/action':['setSign'],'/api/theater/action':['roomSpeak']};
  return actions[path]?.includes(body.action)||false;
}
export function describePublicText(path,account,body,result) {
  if(result.replayed||result.postalSend?.replayed)return [];
  const entries=[],add=(channel,text,context={},id)=>{if(typeof text==='string'&&text.trim())entries.push({channel,text,eventId:id||channel+':'+randomUUID(),context});};
  if(path==='/api/home/notes/action'&&body.action==='post')
    add('privateChat',result.text,{field:'homeNote',id:result.id,owner:result.owner.account},'homeNote:'+result.id);
  if(path==='/api/dart/action'&&body.action==='post'){
    const {board,receipt}=result;
    const note=board.notes.find(n=>n.mine&&n.id===receipt.id);
    if(!note)throw Error('未能核实飞镖留言');
    add('chat',note.text,{field:'dart',id:note.id,scene:board.scene,server:board.server,teamId:board.hall},'dart:'+note.id);
  }
  if(path==='/api/topic/action'&&body.action==='post')add('chat',result.text,{field:'topic',id:result.id,scene:result.scene,server:result.server},'topic:'+result.id);
  if(path==='/api/mood-bread/action'&&body.action==='bake'&&result.post?.status==='visible')add('dreamText',result.post.text,{field:'moodBread',id:result.post.id},'moodBread:'+result.post.id);
  if(path==='/api/profile'&&typeof body.name==='string')add('nickname',result.profile.name,{});
  if(path==='/api/private-chats/send')add('privateChat',result.message.text,{id:result.message.id,peer:result.message.recipient.account},'privateChat:'+result.message.id);
  if(path==='/api/teams/chat/send')add('privateChat',result.message.text,{field:'teamChat',id:result.message.id,teamId:result.message.teamId},'teamChat:'+result.message.id);
  if(path==='/api/postal/send')add('postal',result.letter.text,{id:result.letter.id,peer:result.letter.recipient.account},result.letter.id);
  if(path==='/api/home/gift')add('homeGift',result.gift.message,{id:result.gift.id,peer:result.gift.recipient.account},'homeGift:'+result.gift.id);
  if(path==='/api/teams/action'){
    if(body.action==='create')add('teamName',result.team.name,{id:result.team.id},'teamName:'+result.receiptId);
    if(['create','announcement'].includes(body.action))add('teamAnnouncement',result.team.announcement,{id:result.team.id,sourceId:result.receiptId},'teamAnnouncement:'+result.receiptId);
  }
  if(path==='/api/oaths/action'&&body.action==='rename')add('oathName',result.oath.group.name,{id:result.receipt.groupId},'oathName:'+result.receipt.id);
  if(path==='/api/dream/action'&&body.action==='plant')add('dreamText',result.dream.text,{plantedAt:result.dream.plantedAt},'dreamText:'+result.receiptId);
  if(path==='/api/flea/action'&&body.action==='setSign')add('fleaSign',result.stall.sign,{id:result.stall.stallId},'fleaSign:'+body.requestId);
  if(path==='/api/theater/action'&&body.action==='roomSpeak'){
    const actor=result.theater.room.actors.find(item=>item.account===account);
    add('theaterSpeech',actor.text,{id:result.theater.room.id,speechAt:actor.speechAt},'theaterSpeech:'+randomUUID());
  }
  return entries;
}

export function createModerationContent({db,now,getProfile,persist,retractTeamChat,retractMoodBread}) {
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const replacement='[内容已撤回]';
  return function retract(job) {
    const {account,channel,text,context={}}=job,profiles=[],notifyAccounts=new Set([account]);
    const save=p=>{persist(p);profiles.push(p);notifyAccounts.add(p.account);};
    if(context.peer)notifyAccounts.add(context.peer);
    if(channel==='chat'&&context.field==='dart'&&job.eventId==='dart:'+context.id){
      run('UPDATE dart_notes SET body=NULL WHERE id=? AND author=? AND server=? AND hall=? AND body=?',context.id,account,context.server,context.teamId,text);
    }else if(channel==='chat'&&context.field==='topic'&&job.eventId==='topic:'+context.id){
      run('UPDATE topic_bubbles SET body=NULL WHERE id=? AND author=? AND server=? AND scene=? AND body=?',context.id,account,context.server,context.scene,text);
    }else if(channel==='nickname'){
      const p=getProfile(account);
      if(p?.name===text){p.name='小盒子';save(p);}
    }else if(channel==='privateChat'&&context.field==='dedication'){
      if(job.eventId==='dedication:'+context.id)
        run('DELETE FROM tuitui_dedications WHERE id=? AND sender=? AND recipient=? AND title||char(10)||wish=?',
          context.id,account,context.peer,text);
    }else if(channel==='privateChat'&&context.field==='homeNote'){
      if(job.eventId==='homeNote:'+context.id&&run('UPDATE home_notes SET body=NULL WHERE id=? AND author=? AND owner=? AND body=? AND retired=0',
        context.id,account,context.owner,text).changes)notifyAccounts.add(context.owner);
    }else if(channel==='privateChat'&&context.field==='teamChat'){
      const result=retractTeamChat?.(job);for(const who of result?.notifyAccounts||[])notifyAccounts.add(who);profiles.push(...(result?.profiles||[]));
    }else if(channel==='privateChat'){
      run('UPDATE private_chat_messages SET text=? WHERE id=? AND sender=? AND text=?',replacement,context.id,account,text);
      for(const a of notifyAccounts)run('INSERT INTO private_chat_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET revision=revision+1',a);
    }else if(channel==='postal'){
      run('UPDATE postal_letters SET text=? WHERE id=? AND sender=? AND text=?',replacement,context.id,account,text);
      for(const a of notifyAccounts)run('INSERT INTO postal_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET revision=revision+1',a);
    }else if(channel==='homeGift')run('UPDATE home_gifts SET message=? WHERE id=? AND sender=? AND message=?',replacement,context.id,account,text);
    else if(channel==='teamName'||channel==='teamAnnouncement'){
      const authorized=channel==='teamAnnouncement'&&context.sourceId?one("SELECT 1 FROM team_receipts WHERE id=? AND actor=? AND team_id=? AND action IN('create','announcement')",context.sourceId,account,context.id):null;
      const row=authorized?one('SELECT * FROM teams WHERE id=?',context.id):one('SELECT * FROM teams WHERE id=? AND owner=?',context.id,account);
      if(channel==='teamName'&&row?.name===text)run('UPDATE teams SET name=?,name_key=?,updated_at=? WHERE id=?','小盒子堂'+row.id,'小盒子堂'+row.id,now(),row.id);
      if(channel==='teamAnnouncement'&&row?.announcement===text)run('UPDATE teams SET announcement=?,updated_at=? WHERE id=?',replacement,now(),row.id);
      for(const member of db.prepare('SELECT account FROM team_members WHERE team_id=?').all(context.id)){
        const p=getProfile(member.account);if(p?.team?.id===context.id&&channel==='teamName'){p.team.name='小盒子堂'+context.id;save(p);}notifyAccounts.add(member.account);
      }
    }else if(channel==='oathName'){
      const row=one('SELECT * FROM oath_groups WHERE id=? AND name=?',context.id,text);
      if(row){const title='桃园结义';run('UPDATE oath_groups SET name=?,title=? WHERE id=?','',title,row.id);run('UPDATE oath_titles SET title=?,updated_at=? WHERE group_id=? AND revoked_at IS NULL',title,now(),row.id);
        for(const member of db.prepare('SELECT account FROM oath_group_members WHERE group_id=? AND left_at IS NULL').all(row.id)){const p=getProfile(member.account);if(p?.oath?.groupId===row.id){p.oath={...p.oath,name:'',title};save(p);}run('INSERT INTO oath_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET revision=revision+1',member.account);}
      }
    }else if(channel==='dreamText'&&context.field==='moodBread'){
      const result=retractMoodBread?.(job);for(const who of result?.notifyAccounts||[])notifyAccounts.add(who);profiles.push(...(result?.profiles||[]));
    }else if(channel==='dreamText'){
      const row=one('SELECT data FROM dream_gardens WHERE account=?',account);if(row){const data=JSON.parse(row.data);if(data.text===text&&data.plantedAt===context.plantedAt){data.text=replacement;run('UPDATE dream_gardens SET data=?,updated_at=? WHERE account=?',JSON.stringify(data),now(),account);}}
    }else if(channel==='fleaSign'){
      const row=one('SELECT server,zone FROM flea_stalls WHERE stall_id=? AND owner=? AND sign=?',context.id,account,text);if(row){run('UPDATE flea_stalls SET sign=? WHERE stall_id=?',replacement,context.id);run('INSERT INTO flea_zone_versions VALUES(?,?,1) ON CONFLICT(server,zone) DO UPDATE SET version=version+1',row.server,row.zone);}
    }else if(channel==='theaterSpeech')run("UPDATE theater_room_members SET speech='' WHERE room_id=? AND account=? AND speech_at=? AND speech=?",context.id,account,context.speechAt,text);
    return {profiles,notifyAccounts:[...notifyAccounts],nicknameChanged:channel==='nickname'&&profiles.length>0};
  };
}
