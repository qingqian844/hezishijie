import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// Scene 137 and the book announcement in issue 46 are attested. The
// puzzles and personal journal are new. There is no prize/claim interface.
const paths=[
  ['S..#.','##.#.','.L.#.','.....','##.#G'],
  ['S#...','.##.#','..L#.','.#...','...#G'],
  ['S....','##.#.','#..#.','.L###','....G']
];
const chapters=['lens','chimes','letter','gate'];
const fail=(code,message,status=409)=>{throw new ApiError(status,'LIGHTYEAR_'+code,message);};
const hash=(...fields)=>createHash('sha256').update(JSON.stringify(fields)).digest('hex');

function puzzle(account){
  const bytes=Buffer.from(hash('book-of-stars-1',account),'hex');
  // Sun, moon and star, with one or two rings. Only 5 is a double-ring star.
  const lens=Array.from({length:16},(_,i)=>i<3?5:(i+bytes[0])%5);
  for(let i=15;i>0;i--){
    const k=bytes[i]%(i+1);
    [lens[i],lens[k]]=[lens[k],lens[i]];
  }
  const chimes=[];
  for(const n of bytes.subarray(16,21)){
    const value=n%4;chimes.push(value===chimes.at(-1)?(value+1)%4:value);
  }
  const map=paths[bytes[21]%paths.length];
  const letter=map.map(row=>bytes[22]%2?[...row].reverse().join(''):row);
  if(bytes[23]%2)letter.reverse();
  return {lens,chimes,letter:letter.join('')};
}

function trail(tiles,answer){
  let at=tiles.indexOf('S');
  const visited=new Set([at]);
  for(const next of answer){
    if(tiles[next]==='#'||visited.has(next)||tiles[at]==='G'||
      Math.abs(at%5-next%5)+Math.abs(Math.floor(at/5)-Math.floor(next/5))!==1)return false;
    visited.add(next);at=next;
  }
  return tiles[at]==='G'&&visited.has(tiles.indexOf('L'));
}

function matches({lens,chimes,letter,journal},chapter,answer){
  if(chapter==='lens')return answer.every(i=>lens[i]===5)&&new Set(answer).size===3;
  if(chapter==='chimes')return answer.every((v,i)=>chimes[i]===v);
  if(chapter==='letter')return trail(letter,answer);
  return answer.every((v,i)=>journal[i]===chapters[v]);
}
function validate(body){
  const {chapter,answer,ticket}=body||{};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==3||
    !chapters.includes(chapter)||!Array.isArray(answer)||typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket))
    fail('FIELDS','请先翻开自己的星页。',400);
  const [min,max,limit]={lens:[3,3,16],chimes:[5,5,4],letter:[1,24,25],gate:[3,3,3]}[chapter];
  if(answer.length<min||answer.length>max||
    !Array.from(answer).every(v=>Number.isSafeInteger(v)&&v>=0&&v<limit))
    fail('CHOICE','这页还没有填好。',400);
  return {chapter,answer,ticket};
}

export function createLightyearStore({db,run,transaction,requireProfile,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS lightyear_pages(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    chapter TEXT NOT NULL CHECK(chapter IN ('lens','chimes','letter','gate')),
    place INTEGER NOT NULL CHECK(place BETWEEN 1 AND 4),
    PRIMARY KEY (account,chapter), UNIQUE (account,place),
    CHECK((place=4)=(chapter='gate'))
  )`);
  const saved=db.prepare('SELECT chapter FROM lightyear_pages WHERE account=? ORDER BY place');
  function getLightyear(account,ctx){
    const p=requireProfile(account),sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||p.scene!=='lightyear'||live.scene!==p.scene||live.server!==p.server||
      p.visitOwner||live.owner||p.visitTeamId||live.teamId)
      fail('ROOM','请先从地图或书屋进入不死光年。');
    const {server,scene}=p;
    return {account,server,scene,ticket:hash('lightyear-1',account,sessionId,server,scene).slice(0,32),
      ...puzzle(account),journal:saved.all(account).map(r=>r.chapter)};
  }
  function solveLightyear(account,body,ctx){
    const {chapter,answer,ticket}=validate(body);
    return transaction(()=>{
      const page=getLightyear(account,ctx);
      if(page.ticket!==ticket)fail('STALE','已换站或重新登录，请重开这一页。');
      if(chapter==='gate'&&page.journal.length<3)fail('LOCK','先找齐三枚星印，再来点亮星门。');
      if(!matches(page,chapter,answer))return {...page,correct:false};
      if(page.journal.includes(chapter))return {...page,correct:true,replayed:true};
      if(isDeploymentDraining?.())fail('PAUSE','服务器更新中，请稍后再记这一页。',503);
      run('INSERT INTO lightyear_pages(account,chapter,place) VALUES(?,?,?)',account,chapter,page.journal.length+1);
      page.journal.push(chapter);
      return {...page,correct:true,replayed:false};
    });
  }
  return {getLightyear,solveLightyear};
}
