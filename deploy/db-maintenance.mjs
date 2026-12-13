// Invoked only by deployment tooling. Never imports createStore or changes game schema.
import {DatabaseSync} from 'node:sqlite';
import {existsSync,readFileSync,writeFileSync,renameSync,unlinkSync,mkdirSync,createReadStream} from 'node:fs';
import {dirname,resolve,basename} from 'node:path';
import {createHash} from 'node:crypto';

const [mode,argument,releaseId]=process.argv.slice(2);
const filename=resolve(process.env.DATA_FILE||'/app/data/world.sqlite');
const marker=resolve(dirname(filename),'deploy-drain.json');
const output=value=>console.log(JSON.stringify(value));
function readMarker(){if(!existsSync(marker))return null;return JSON.parse(readFileSync(marker,'utf8'));}
function database(){if(!existsSync(filename))throw Error('Existing DATA_FILE is missing; refusing to create a database');return new DatabaseSync(filename,{readOnly:true,timeout:10000});}
function busy(db){
  // One read snapshot keeps a committed war/lock pair coherent while the live
  // server settles another account. This tool never imports stores or sweeps.
  db.exec('BEGIN');
  try{
    const result={},time=Date.now();
    const invalid=(table,reason)=>{throw Error('Invalid deployment activity state: '+table+' ('+reason+')');};
    const has=table=>{const row=db.prepare('SELECT type FROM sqlite_schema WHERE name=?').get(table);if(row&&row.type!=='table')invalid(table,'expected table');return !!row;};
    const moduleTable=(prefix,table)=>{const present=has(table);if(!present&&db.prepare('SELECT 1 FROM sqlite_schema WHERE name GLOB ? LIMIT 1').get(prefix+'*'))invalid(table,'partial module schema');return present;};
    const object=(raw,table)=>{let value;try{value=JSON.parse(raw);}catch{invalid(table,'malformed JSON');}if(!value||typeof value!=='object'||Array.isArray(value))invalid(table,'expected JSON object');return value;};
    const timestamp=(value,table)=>{if(!Number.isSafeInteger(value)||value<0)invalid(table,'invalid deadline');return value;};
    for(const table of ['yinwei_duels','garage_pk_sessions']){
      if(!has(table))throw Error('Match table missing: '+table);
      result[table]=Number(db.prepare(`SELECT count(*) AS count FROM ${table} WHERE status IN ('pending','active')`).get().count);
    }
    // Expired antguard input AND settlement are explicitly forbidden by its
    // store. These expired runs cannot issue a late reward after restart.
    if(moduleTable('antguard_','antguard_runs')){
      result.antguard_runs=0;
      for(const row of db.prepare('SELECT status,expires_at FROM antguard_runs').all()){
        if(!['running','over','win','settled','abandoned','expired','scope-left'].includes(row.status))invalid('antguard_runs','unknown status');
        if(['running','over','win'].includes(row.status)&&timestamp(row.expires_at,'antguard_runs')>time)result.antguard_runs++;
      }
    }
    if(moduleTable('bhcatch_','bhcatch_rooms')){
      result.bhcatch_rooms=0;
      for(const row of db.prepare('SELECT data FROM bhcatch_rooms').all()){
        const room=object(row.data,'bhcatch_rooms');if(!['lobby','play','over'].includes(room.phase))invalid('bhcatch_rooms','unknown phase');
        if(room.phase!=='play')continue;
        const start=timestamp(room.startedAt,'bhcatch_rooms'),end=timestamp(room.endsAt,'bhcatch_rooms'),tick=timestamp(room.lastTick,'bhcatch_rooms');
        if(end<=start||tick<start||tick>end||!Array.isArray(room.players)||!room.players.some(p=>p?.active===true))invalid('bhcatch_rooms','inconsistent active round');
        // endsAt/heartbeat expiry is not a committed capture/material receipt.
        result.bhcatch_rooms++;
      }
    }
    if(moduleTable('world_battle_','world_battle_rooms')){
      result.world_battle_bosses=0;result.world_battle_saolei=0;
      for(const row of db.prepare('SELECT kind,data FROM world_battle_rooms').all()){
        const room=object(row.data,'world_battle_rooms');
        if(row.kind==='boss'){
          if(!['warning','live','escaped','defeated'].includes(room.state))invalid('world_battle_rooms','unknown boss state');
          if(['warning','live'].includes(room.state)){
            if(timestamp(room.endsAt,'world_battle_rooms')<=timestamp(room.liveAt,'world_battle_rooms'))invalid('world_battle_rooms','inconsistent boss deadline');
            result.world_battle_bosses++;
          }
        }else if(row.kind==='saolei'){
          if(!['waiting','active','rest'].includes(room.phase))invalid('world_battle_rooms','unknown bubble phase');
          if(room.phase==='active'){
            if(timestamp(room.fuseAt,'world_battle_rooms')<=timestamp(room.startedAt,'world_battle_rooms')||!Array.isArray(room.members)||!room.members.some(m=>m?.account===room.holder))invalid('world_battle_rooms','inconsistent active bubble');
            // Only the live authoritative sweep may commit blast/travel/pay.
            result.world_battle_saolei++;
          }
        }else invalid('world_battle_rooms','unknown room kind');
      }
    }
    if(moduleTable('team_combat_','team_combat_locks')){
      if(!has('team_combat_wars')||!has('team_combat_bosses'))invalid('team_combat_locks','partial combat schema');
      const wars=new Map();
      for(const row of db.prepare('SELECT id,status,data FROM team_combat_wars').all()){
        if(!['waiting','registration','completed','expired'].includes(row.status))invalid('team_combat_wars','unknown status');
        const data=object(row.data,'team_combat_wars');
        if(row.status==='waiting')timestamp(data.acceptUntil,'team_combat_wars');
        if(row.status==='registration')timestamp(data.signupUntil,'team_combat_wars');
        wars.set(row.id,{...row,data});
      }
      result.team_combat_war_locks=0;result.team_combat_boss_locks=0;
      for(const lock of db.prepare('SELECT account,kind,object_id,expires_at FROM team_combat_locks').all()){
        const until=timestamp(lock.expires_at,'team_combat_locks');
        if(lock.kind==='war'){
          const war=wars.get(lock.object_id);
          if(!war||war.status!=='registration'||until!==war.data.signupUntil)invalid('team_combat_locks','orphan or inconsistent war lock');
          // A real frozen fighter lock remains busy after signupUntil until
          // the server's transactional sweep settles the war and removes it.
          result.team_combat_war_locks++;
        }else if(lock.kind==='boss'){
          const row=db.prepare('SELECT data FROM team_combat_bosses WHERE event_id=?').get(lock.object_id);
          if(!row)invalid('team_combat_locks','orphan Boss lock');
          const boss=object(row.data,'team_combat_bosses'),participant=boss.participants&&Object.hasOwn(boss.participants,lock.account)?boss.participants[lock.account]:null;
          if(!participant||!Number.isSafeInteger(boss.hp)||boss.hp<=0||boss.defeatedAt!=null||timestamp(participant.lastAt,'team_combat_bosses')>=until)invalid('team_combat_locks','inconsistent Boss input lock');
          // Boss is click combat: only its real short cooldown blocks, not
          // the persistent daily HP, old participants or historical hits.
          if(until>time)result.team_combat_boss_locks++;
        }else invalid('team_combat_locks','unknown lock kind');
      }
    }
    if(moduleTable('gomoku_room','gomoku_rooms')){
      if(!has('gomoku_room_members'))invalid('gomoku_rooms','partial room schema');
      const columns=(table,expected)=>{
        const actual=new Map(db.prepare(`PRAGMA table_info(${table})`).all().map(row=>[row.name,row.type.toUpperCase()]));
        if(Object.entries(expected).some(([name,type])=>actual.get(name)!==type))invalid(table,'unexpected room schema');
      };
      columns('gomoku_rooms',{id:'TEXT',server:'INTEGER',owner:'TEXT',revision:'INTEGER',round:'INTEGER',status:'TEXT',state:'TEXT',created_at:'INTEGER',updated_at:'INTEGER',activity_at:'INTEGER'});
      columns('gomoku_room_members',{room_id:'TEXT',color:'INTEGER',account:'TEXT',name:'TEXT',ready:'INTEGER',active:'INTEGER',last_seen_at:'INTEGER',joined_at:'INTEGER'});
      if(db.prepare('SELECT 1 FROM gomoku_room_members m LEFT JOIN gomoku_rooms r ON r.id=m.room_id WHERE r.id IS NULL LIMIT 1').get())invalid('gomoku_room_members','orphan member');
      result.gomoku_rooms_playing=0;result.gomoku_rooms_waiting=0;
      const activeAccounts=new Set(),members=db.prepare('SELECT color,account,ready,active,last_seen_at,joined_at FROM gomoku_room_members WHERE room_id=?');
      // Same expiry as gomoku-rooms.mjs: absent only after90s; a waiting room
      // also closes at15min activity age. Never invoke its lazy cleanup here.
      const disconnectMs=90000,waitingMs=15*60*1000;
      for(const row of db.prepare('SELECT id,server,owner,revision,round,status,state,created_at,updated_at,activity_at FROM gomoku_rooms').all()){
        if(!['waiting','playing','over','closed'].includes(row.status))invalid('gomoku_rooms','unknown status');
        if(typeof row.id!=='string'||!row.id||!Number.isInteger(row.server)||row.server<1||row.server>120||typeof row.owner!=='string'||!/^[1-9]\d{6}$/.test(row.owner)||!Number.isSafeInteger(row.revision)||row.revision<0||!Number.isSafeInteger(row.round)||row.round<1)invalid('gomoku_rooms','invalid room identity');
        for(const value of [row.created_at,row.updated_at,row.activity_at])timestamp(value,'gomoku_rooms');
        const state=object(row.state,'gomoku_rooms');
        if(!Array.isArray(state.board)||state.board.length!==15||!state.board.every(line=>Array.isArray(line)&&line.length===15&&line.every(cell=>cell===0||cell===1||cell===2))||!Array.isArray(state.history)||state.history.length>225||![1,2].includes(state.turn))invalid('gomoku_rooms','invalid board state');
        const seats=members.all(row.id),colors=new Set(),accounts=new Set();
        for(const seat of seats){
          if(![1,2].includes(seat.color)||colors.has(seat.color)||typeof seat.account!=='string'||!/^[1-9]\d{6}$/.test(seat.account)||accounts.has(seat.account)||![0,1].includes(seat.active)||![0,1].includes(seat.ready))invalid('gomoku_room_members','invalid seat');
          colors.add(seat.color);accounts.add(seat.account);timestamp(seat.last_seen_at,'gomoku_room_members');timestamp(seat.joined_at,'gomoku_room_members');
          if(seat.active){if(activeAccounts.has(seat.account))invalid('gomoku_room_members','multiple active memberships');activeAccounts.add(seat.account);}
        }
        const owner=seats.find(seat=>seat.color===1);
        if(!owner||owner.account!==row.owner)invalid('gomoku_rooms','missing or inconsistent owner seat');
        const fresh=seat=>seat?.active===1&&time-seat.last_seen_at<=disconnectMs;
        if(row.status==='playing'){
          if(seats.length!==2||seats.some(seat=>seat.active!==1))invalid('gomoku_rooms','inconsistent playing seats');
          // If either seat already expired, the next authoritative read will
          // end this durable board anyway. Leaving it untouched is safe.
          if(seats.every(fresh))result.gomoku_rooms_playing++;
        }else if(row.status==='waiting'){
          if(owner.active!==1)invalid('gomoku_rooms','inactive waiting owner');
          if(fresh(owner)&&time-row.activity_at<waitingMs)result.gomoku_rooms_waiting++;
        }
      }
    }
    // Alchemy brews/claims are durable and recoverable, without a live lock.
    return {...result,total:Object.values(result).reduce((sum,count)=>sum+count,0)};
  }finally{db.exec('ROLLBACK');}
}
function ownedMarker(){const current=readMarker();if(!current||current.token!==argument)throw Error('Drain marker is not owned by this deployment');return current;}
try{
  if(mode==='status'){
    const db=database();try{output({filename,busy:busy(db),drain:readMarker()});}finally{db.close();}
  }else if(mode==='drain'){
    if(!/^[a-f0-9]{32}$/.test(argument||'')||!releaseId)throw Error('Drain token/releaseId missing');
    const current=readMarker();if(current&&current.token!==argument&&current.expiresAt>Date.now())throw Error('Another deployment owns the drain marker');
    const value={schema:1,token:argument,releaseId,createdAt:current?.createdAt||Date.now(),expiresAt:Date.now()+15*60*1000};
    const temporary=marker+'.'+argument+'.tmp';writeFileSync(temporary,JSON.stringify(value)+'\n',{mode:0o600});renameSync(temporary,marker);output(value);
  }else if(mode==='clear-drain'){
    const current=readMarker();if(current&&current.token!==argument)throw Error('Refusing to clear a different deployment marker');
    if(current)unlinkSync(marker);output({cleared:true});
  }else if(mode==='backup'){
    const current=ownedMarker();if(current.expiresAt<=Date.now())throw Error('Drain marker expired');
    if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,159}\.sqlite$/.test(releaseId||'')||basename(releaseId)!==releaseId)throw Error('Invalid backup filename');
    const db=database();try{
      const matches=busy(db);if(matches.total)throw Error('Active or unsettled gameplay exists; backup/cutover deferred: '+JSON.stringify(matches));
      const directory=resolve(dirname(filename),'backups');mkdirSync(directory,{recursive:true,mode:0o700});
      const target=resolve(directory,releaseId);if(existsSync(target))throw Error('Backup already exists; never overwrite a backup');
      db.exec('VACUUM INTO '+"'"+target.replaceAll("'","''")+"'");
      const backup=new DatabaseSync(target,{readOnly:true});try{const result=backup.prepare('PRAGMA integrity_check').all();if(result.length!==1||Object.values(result[0])[0]!=='ok')throw Error('Backup integrity check failed');}finally{backup.close();}
      const hash=createHash('sha256');for await(const block of createReadStream(target))hash.update(block);
      output({path:target,sha256:hash.digest('hex'),integrity:'ok',busy:matches});
    }finally{db.close();}
  }else if(mode==='assert-idle'){
    const current=ownedMarker();if(current.expiresAt<=Date.now())throw Error('Drain marker expired');
    const db=database();try{const matches=busy(db);output({busy:matches});if(matches.total)process.exitCode=75;}finally{db.close();}
  }else throw Error('Usage: db-maintenance.mjs status | drain TOKEN RELEASE | clear-drain TOKEN | backup TOKEN FILENAME.sqlite | assert-idle TOKEN');
}catch(error){console.error(error.message);process.exitCode=1;}
