// A voice post is private. Only a reviewed forward belongs on the year wall.
// No file names, recording metadata, containers or microphone handles are stored.
import {ApiError} from './auth.mjs';
import {randomUUID} from 'node:crypto';

const rate=12000,minimum=rate/2,maximum=rate*10;
const bad=(message='请重新选择要转发的语音。',status=409)=>{throw new ApiError(status,'AUTUMN_VOICE',message);};
const key=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const int=n=>Number.isSafeInteger(n)&&n>0;
export const yearTag='#我的2012#';

function samples(raw){
  if(typeof raw!=='string'||raw.length>maximum*8/3||raw.length<minimum*8/3||raw.length%4)
    bad('请选择半秒至十秒的语音。',400);
  const bytes=Buffer.from(raw,'base64');
  if(bytes.length%2||bytes.length<minimum*2||bytes.toString('base64')!==raw)bad('语音格式有误。',400);
  let low=32767,high=-32768;
  for(let i=0;i<bytes.length;i+=2){
    const n=bytes.readInt16LE(i);
    low=Math.min(low,n);high=Math.max(high,n);
  }
  if(high-low<128)bad('这段语音太轻，请重选。',400);
  return bytes;
}

export function checkVoiceRequest(data){
  const invalid=()=>bad('请从我的2012重新确认语音。',400);
  if(!data||typeof data!=='object'||Array.isArray(data)||data.topic!=='year'||!int(data.period)||
     data.period>8e15||typeof data.owner!=='string'||!int(data.server))invalid();
  const names=['action','topic','period','owner','server'];
  if(data.action==='listen'){
    if(Object.hasOwn(data,'id')){
      if(!key(data.id))invalid();
      names.push('id');
    }else{
      if(!int(data.number)||!int(data.submitted))invalid();
      names.push('number','submitted');
    }
  }else{
    if(typeof data.requestId!=='string'||!/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(data.requestId)||
       data.confirmed!==true)invalid();
    names.push('requestId','confirmed');
    if(data.action==='voiceSend'){
      if(data.privateOnly!==true)invalid();
      names.push('privateOnly','clip');
    }else if(data.action==='voiceRemove'&&key(data.id))names.push('id');
    else invalid();
  }
  if(names.length!==Object.keys(data).length||names.some(name=>!Object.hasOwn(data,name)))invalid();
  if(data.action==='voiceSend')return {...data,bytes:samples(data.clip)};
  return data;
}

export function voiceSchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS year_voices(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    period INTEGER NOT NULL,sent INTEGER NOT NULL,pcm BLOB,
    CHECK(pcm IS NULL OR (length(pcm) BETWEEN 12000 AND 240000 AND length(pcm)%2=0))) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS year_voice_slot ON year_voices(account,period) WHERE pcm IS NOT NULL;
  CREATE INDEX IF NOT EXISTS year_voice_dates ON year_voices(account,period);
  CREATE TABLE IF NOT EXISTS year_forwards(
    post_id TEXT PRIMARY KEY REFERENCES autumn_posts(id) ON DELETE CASCADE,
    voice_id TEXT NOT NULL UNIQUE REFERENCES year_voices(id) ON DELETE CASCADE) STRICT;
  CREATE TRIGGER IF NOT EXISTS year_unlink_forward AFTER UPDATE OF state ON autumn_posts
    WHEN NEW.state IN ('withdrawn','rejected') BEGIN
      DELETE FROM year_forwards WHERE post_id=NEW.id;
    END;
  CREATE TRIGGER IF NOT EXISTS year_retire_forward AFTER DELETE ON year_forwards BEGIN
      UPDATE autumn_posts SET state='withdrawn',text=NULL
        WHERE id=OLD.post_id AND state IN ('pending','approved');
    END;
  CREATE TRIGGER IF NOT EXISTS year_remove_source AFTER UPDATE OF pcm,account,period,sent ON year_voices
    WHEN NEW.pcm IS NOT OLD.pcm OR NEW.account<>OLD.account OR NEW.period<>OLD.period OR NEW.sent<>OLD.sent BEGIN
      DELETE FROM year_forwards WHERE voice_id=NEW.id;
    END;`);
}

// The public reader never receives either the private id or the account of the speaker.
const linked=` FROM year_forwards f JOIN autumn_posts p ON f.post_id=p.id
  JOIN autumn_authors a ON a.id=p.author
  JOIN year_voices v ON v.id=f.voice_id AND v.period=a.period AND v.account=a.account
  WHERE a.topic='year' AND p.text='' AND v.pcm IS NOT NULL AND v.sent<=p.submitted `;
export function voiceInPost(db,id){
  return db.prepare('SELECT v.id,length(v.pcm)/2 AS samples'+linked+
    "AND p.id=? AND p.state IN ('pending','approved')").get(id);
}

export function previewWave(db,id){
  const row=db.prepare('SELECT v.pcm'+linked+"AND p.id=? AND p.state IN ('pending','approved')").get(id);
  if(!row)bad();
  const out=Buffer.alloc(44+row.pcm.length);
  out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);
  out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*2,28);
  out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(row.pcm.length,40);
  out.set(row.pcm,44);
  return out;
}

export function yearVoices(db){
  const active=db.prepare('SELECT id,sent,length(pcm)/2 AS samples FROM year_voices WHERE account=? AND period=? AND pcm IS NOT NULL');
  const history=db.prepare('SELECT DISTINCT period FROM year_voices WHERE account=? AND period<? ORDER BY period DESC');
  const create=db.prepare('INSERT INTO year_voices(id,account,period,sent,pcm) VALUES(?,?,?,?,?)');
  const remove=db.prepare('UPDATE year_voices SET pcm=NULL WHERE id=? AND account=? AND period=? AND pcm IS NOT NULL');
  const link=db.prepare('INSERT INTO year_forwards(post_id,voice_id) VALUES(?,?)');
  const personal=db.prepare('SELECT pcm FROM year_voices WHERE id=? AND account=? AND period=? AND pcm IS NOT NULL');
  const published=db.prepare('SELECT v.pcm'+linked+"AND p.state='approved' AND a.period=? AND a.number=? AND p.submitted=?");
  return {
    history:(account,before)=>history.all(account,before),
    own(account,period){
      const row=active.get(account,period);
      return row?{id:row.id,sent:row.sent,samples:row.samples}:null;
    },
    listen({account,server},input){
      const {period,id,number,submitted}=input;
      if(input.owner!==account||input.server!==server)bad();
      const row=id?personal.get(id,account,period):published.get(period,number,submitted);
      if(!row)bad('语音已不可听，请刷新话题。');
      return {voice:{account,server,period,...(id?{id}:{number,submitted}),
        samples:row.pcm.length/2,clip:Buffer.from(row.pcm).toString('base64')}};
    },
    send(account,period,now,bytes){
      if(active.get(account,period))bad('本期已有一条语音，请先查看原语音。');
      const id=randomUUID();
      create.run(id,account,period,now,bytes);
      return id;
    },
    forward(account,period,time,id,post){
      const own=active.get(account,period);
      if(!own||own.id!==id||own.sent>time)bad();
      link.run(post,id);
    },
    remove(account,period,id){
      if(remove.run(id,account,period).changes!==1)bad();
    }
  };
}
