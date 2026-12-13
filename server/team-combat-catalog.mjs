import {TEAM_RELICS} from './team-growth-catalog.mjs';
export const TEAM_COMBAT_RULES=Object.freeze({version:'local-team-combat-v1',timezone:'Asia/Shanghai',hornMax:24,hornEveryMs:3600000,perDay:1,levelGap:40,acceptMs:14400000,windowMs:1200000,teamMax:8,stakeMax:400,loseProtect:10,truceCoins:5000,bossStartHour:19,bossEndHour:21,bossCooldownMs:600,bossBaseHp:200,bossHpPerLevel:100,bossRewardCoins:120,bossDailyRewardLimit:1,maxBalance:1_000_000_000,maxRounds:256,
  provenance:'Public hall help defaults, original public relic formulas, and explicit local Kunta combat adaptation',
  reconstructed:['战书等待4小时应战，应战后20分钟报名，每方最多8人','报名时锁定装备及属性；按敏捷先后行动，同敏捷由本场抽签决定先后','每位报名者在整个擂台首次上场触发一次堂器，胜者保留体力与剩余增益，换对手不重复开场技能','年兽每日体力为200+堂级乘100，普通攻击伤害取当前昆塔攻击值，每600毫秒最多一次','年兽击败后，本轮造成过伤害且仍同堂的成员每人领取120盒币，每账号每天最多一次，没有道具奖励','战胜只搬对手实际堂金币，最多400；平局或任一方无人参战均不搬币']});
const raw={
 wuxing:[{name:'五行相克',type:'dmg',mul:1.5,extra:lv=>Math.round(lv*1.5)},{name:'五行相生',type:'buff',stat:'atk',turns:3,gain:lv=>Math.round(5+lv*.4)}],
 whisk:[{name:'炙火缠身',type:'dmg',mul:1.6,extra:lv=>Math.round(lv*1.5)},{name:'烈火燎原',type:'dmg',mul:2.1,extra:lv=>Math.round(lv*2)}],
 sword:[{name:'苍龙出海',type:'dmg',mul:1.8,extra:lv=>Math.round(lv*1.5)},{name:'七星连珠',type:'dmg',mul:1.4,extra:lv=>Math.round(lv*2.5)}],
 staff:[{name:'神龙吐珠',type:'dmg',mul:1.7,extra:lv=>Math.round(lv*2)},{name:'战龙在野',type:'dmg',mul:2.2,extra:()=>0}],
 ring:[{name:'梦幻蝶影',type:'buff',stat:'agility',turns:3,pts:lv=>1+Math.floor(lv/5)},{name:'花飞蝶舞',type:'heal',pct:lv=>Math.round(12+lv*.4)}],
 fan:[{name:'风卷残云',type:'dmg',mul:1.9,extra:lv=>Math.round(lv*1.5)},{name:'清风拂面',type:'buff',stat:'strength',turns:3,pts:lv=>1+Math.floor(lv/4)}]
};
export function teamRelicMoves(kind,level){if(!Number.isSafeInteger(level)||level<1||level>30||!raw[kind])throw new TypeError('Invalid authoritative relic');return raw[kind].map(m=>({name:m.name,type:m.type,...(m.type==='dmg'?{mul:m.mul,extraPct:m.extra(level)}:m.type==='heal'?{pct:m.pct(level)}:{stat:m.stat,turns:m.turns,...(m.gain?{gainPct:m.gain(level)}:{pts:m.pts(level)})})}));}
export function teamRelicDefinition(kind,level){const relic=TEAM_RELICS.find(r=>r.id===kind);if(!relic)throw new TypeError('Unknown authoritative relic');return {...relic,level,attackPct:Math.round(level*.6),hpPct:Math.round(level*.5),moves:teamRelicMoves(kind,level)};}
export const TEAM_RELIC_ART=Object.freeze({wuxing:'wuxing_jinlun.png',whisk:'lieyan_fochen.png',sword:'qixing_longyuanjian.png',staff:'shenlong_chuanyunzhang.png',ring:'youyou_dieyinghuan.png',fan:'dali_bajiaoshan.png'});
