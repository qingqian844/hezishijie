const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
// 1023 的旧场景表和 Shell 的 mos 房名以十二洞为一组。先开首组，按站台隔离。
export const denRooms=Object.freeze(Array.from({length:12},(_,i)=>'mos'+String(i+1).padStart(2,'0')));
export const inDen=scene=>denRooms.includes(scene);

// Public scripts prove the interfaces, identities, geometry and elemental
// relationship. They do not contain the original server RULE objects.
export const WORLD_BATTLE_RULES=freeze({
 version:'local-world-battles-v1',reconstructed:true,ruleLabel:'本地重建规则',
 camps:[{id:'konglong',name:'恐龙阵营',cap:'konglong',capName:'恐龙'},{id:'tuzhu',name:'土著阵营',cap:'tuzhu',capName:'土著帽'}],
 campCooldownMs:86400000,
 boss:{encounters:{scene:'ditch',hours:[15,19]},maps:['volcano','ditch','dinosaur'],hp:180,damage:15,heal:15,phaseMs:9000,phases:['norm','ice','fire','ice','norm','fire'],hitMs:600,warnMs:5000,liveMs:180000,restMs:300000,rewardCoins:15,dailyRewardCap:30,supplyPrice:10,supplyQty:10,supplyDailyLimit:10,maxAmmo:500},
 saolei:{map:'boomzone',suits:['purple','red'],minPlayers:2,passMs:700,restMs:5000,roundLimitMs:180000,rewardCoins:10,dailyRewardCap:30,fruitMs:8000,fruitDropDailyLimit:6,fxSpeed:{up:1.5,down:0.65},blastTo:'volcano',maxPlayers:16},
 sourceBoundary:{confirmed:['第三集14:37–14:40 马里亚纳冰弹200个和火球200枚','领取窗口15:00–16:00，每种每日一次','第三集14:45 土鱼沟告示15:00–16:00、19:00–20:00','公开客户端三图巨蚊兽入口','火克冰、冰克火、普通均可','5068 17581 攻略记载选弹后点巨蚊兽，选错会回血','恐龙和土著阵营及阵营帽互斥','24小时更换阵营','雷区紫红盔入队、传泡、爆炸脱服传送与队伍掉果'],unknown:['原服HP、伤害、开场时刻与奖励档','原服最少人数、引信、休息、果子数和增减速时长'],local:['土鱼沟每站每时段首个戴阵营帽且有弹药的玩家到场时自动召集一次','点击召集巨蚊兽，5秒预告后开战','180HP、每次15伤害、手选同属性恢复最多15、每600毫秒可射击','两位真实玩家且两队都有成员才开始扫雷','每场胜利15或10盒币，每项每天最多30盒币','购买10发弹药10盒币，每天最多10包','两处海边篮子和原沙漠冰弹共享同类每日次数','散落每种每天最多10枚，每10分钟刷新']}
});
export const WORLD_BATTLE_ITEMS=freeze({fireball:{id:'fireball',name:'火球'},icebomb:{id:'icebomb',name:'冰弹'},huoluoluo:{id:'huoluoluo',name:'火萝萝'},dongdongguo:{id:'dongdongguo',name:'冻冻果'}});
export const WORLD_BATTLE_PICKS=freeze({purple:{cx:62,cy:116},red:{cx:95,cy:300}});
export function worldBattlePhase(boss,time){const r=WORLD_BATTLE_RULES.boss;return r.phases[Math.max(0,Math.floor((time-boss.liveAt)/r.phaseMs))%r.phases.length];}
export function worldBattleEats(phase,weapon){return phase==='norm'||phase==='ice'&&weapon==='fireball'||phase==='fire'&&weapon==='icebomb';}

// Episode 3, 14:45: these hours are visible on the ditch placard. A
// window is not a scheduled public event: only committed rooms have ETAs.
export function ditchWindow(time){
 const {hours}=WORLD_BATTLE_RULES.boss.encounters;
 const offset=8*3600000,day=86400000,hour=3600000;
 const midnight=Math.floor((time+offset)/day)*day-offset;
 for(const h of hours){
  const start=midnight+h*hour,end=start+hour;
  if(time<end)return {start,end,open:time>=start};
 }
 const start=midnight+day+hours[0]*hour;
 return {start,end:start+hour,open:false};
}
