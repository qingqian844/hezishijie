import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {winterCarnival} from './winter-carnival.mjs';
import {yardDay} from './home-growth.mjs';

// Guide 402750 confirms a chance of a lucky star in a Kunta challenge.
// The tunnel, combat stats, first win per Beijing day and chance are local.
const fail=(code,message)=>{throw new ApiError(409,'SNOWMAN_'+code,message);};
export function snowmanTarget(){
  return {id:0,depth:0,scene:'midao',key:'event:snowman',name:'雪人呆呆',area:'元旦乐翻天',
    art:'snowman',arena:'winter',itemId:null,xp:0,grade:null,level:4,
    combat:{maxHp:44,strength:6,attackDamage:6,agility:5,guard:1,attribute:'水'}};
}

export function createSnowman({db}){
  db.exec(`CREATE TABLE IF NOT EXISTS winter_snowmen(
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    season INTEGER NOT NULL,day INTEGER NOT NULL,battle_id TEXT NOT NULL,at INTEGER NOT NULL,
    amount INTEGER NOT NULL CHECK(amount IN (0,1)),PRIMARY KEY(actor,day),UNIQUE(battle_id)) STRICT;`);
  const wins=db.prepare('SELECT day,battle_id,at,amount FROM winter_snowmen WHERE actor=? AND season=? ORDER BY day');
  const save=db.prepare('INSERT INTO winter_snowmen VALUES(?,?,?,?,?,?)');
  function read(account,time){
    const day=yardDay(time),window=winterCarnival(day);
    const rows=window?wins.all(account,window.season):[];
    const win=rows.find(r=>r.day===day);
    return {day,season:window?.season??null,stars:rows.reduce((n,r)=>n+r.amount,0),
      win:win?{battle:win.battle_id,at:win.at,day,item:'60032',amount:win.amount}:null};
  }
  function check(account,day,time){
    const current=read(account,time);
    if(!current.season||day!==current.day)fail('TIME','请在活动期当天重新确认挑战。');
    if(current.win)fail('DONE','今天已经战胜雪人呆呆啦！');
    return current;
  }
  function begin(account,b,body){
    check(account,body.day,b.startedAt);
    b.winterDay=body.day;
    b.expiresAt=Math.min(b.expiresAt,(body.day+1)*86400000-28800000);
  }
  function finish(account,b,time,present){
    if(!present||b.scene!=='midao'||b.winterDay!==yardDay(b.startedAt)||
       b.target.key!=='event:snowman'||b.status!=='won'||b.enemyHp!==0||!b.attacks||time>=b.expiresAt)
      fail('ROOM','请在密道完成这场挑战。');
    const {season,day}=check(account,b.winterDay,time);
    const amount=randomInt(2);
    save.run(account,season,day,b.id,time,amount);
    return {battle:b.id,at:time,day,item:'60032',amount};
  }
  return {read,begin,finish};
}
