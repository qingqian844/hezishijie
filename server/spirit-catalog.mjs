import {battleHours,recordedRate} from './battle-hours.mjs';
/** Species ids/art come from the original SpriteManager and existing public
 * art. Original external fight/train/evolution SWFs are unavailable. All
 * numeric growth, prices and combat formulas below are local rebuilt rules,
 * never statistics copied from the tutorial's sample seedBaby. */
// The 2015 release box shows twelve occupants across two 3x3 pages.
// Two full pages, without discarding older pets, is our local capacity.
export const SPIRIT_RULES=Object.freeze({version:1,provenance:'local-rebuilt-v1',hatchMs:5000,incubatorSlots:9,bagSlots:5,maxOwned:45,maxReleased:18,eggPrice:150,instantHatchPrice:10,trainMs:10000,trainPrice:10,changeSkillPrice:500,trainXp:20,restPrice:5,evolutionLevel:5,evolutionPrice:100,maxLevel:34,maxDailyTrialRewards:20,fightExpiryMs:900000});
const rows=[
  ['seedBaby','种子娃娃','wood','木',110,70,16,13,12,'叶片飞舞','喜欢阳光'],
  ['numbMonkey','火精灵','fire','火',100,80,19,10,14,'火焰冲击',null],
  ['dropBaby','水滴宝宝','water','水',120,80,14,14,11,'水滴冲击','喝水'],
  ['thunderMice','雷精灵','thunder','雷',95,90,18,10,18,'电光冲击',null]
];
// Episode 2 frame 0056 shows dropBaby species height 72 and weight 12,
// without units, hobby and background text. Its displayed evolution-level
// label is source text, not the local evolution stage or operation threshold.
// Instance stars, temperament and numeric growth remain server-owned.
// E1 23:13 shows a level-21 fire monkey. Linking that appearance to
// our existing evolution (not to every fire egg) is a local convention.
const COOL_MONKEY=Object.freeze({name:'酷酷猴',height:80,weight:18,hobby:'发呆',description:'不是在耍酷，就是在准备耍酷的猴子'});
export const SPIRIT_SPECIES=Object.freeze(rows.map(([id,name,element,elementName,hp,mp,attack,defense,speed,skill,hobby])=>Object.freeze({id,name,element,elementName,egg:`/legacy/UI/companions/egg-${element}-v1.png`,image:`/legacy/map/spirit/${id}.png`,hobby,height:id==='dropBaby'?72:null,weight:id==='dropBaby'?12:null,description:id==='dropBaby'?'梦想着有一天能变成一个大水球':null,sourceEvolutionLevelLabel:id==='dropBaby'?'无':null,catalogueNumber:null,evolutionForms:id==='numbMonkey'?Object.freeze([COOL_MONKEY]):null,base:Object.freeze({hp,mp,attack,defense,speed}),skills:Object.freeze([{id:'element',name:skill,mp:12,type:'damage'},{id:'heal',name:'生命恢复',mp:15,type:'heal'}].map(Object.freeze))})));
// The 2015-02-07 warehouse, release box and incubator show these as
// separate creatures, not skins for starters. Only the four in SPIRIT_SPECIES
// are sold for coins. Element and names follow the screenshots unless noted.
const oldPets=Object.freeze([
  ['teddyBear','泰迪熊熊','fire','火',108,77,18,11,14,'火焰拥抱','星火'],
  ['luckyCat','招财猫','thunder','雷',97,87,19,10,16,'金铃闪电','铜钱击'],
  ['iceCone','冰冰小甜筒','water','水',116,82,15,14,12,'冰花飞舞','冰糖弹'],
  ['moneyCat','金钱猫','thunder','雷',103,85,18,12,15,'金币雷鸣','金豆弹'],
  // Ice Beard's name and egg are documented. Its artwork, water type and stats are local.
  ['iceBeard','冰胡子','water','水',114,82,16,14,12,'冰川之息','冰珠弹'],
  // Free summer gift on 2013-07-04. Water type, skills, art and stats are local.
  ['frostDrop','冰冰小不点','water','水',108,85,16,13,14,'碎冰飞旋','冰露弹'],
  // July 2013: name and thunder element. The egg has no documented
  // hatchling stats. The reported 4.5 stars were for its final form.
  ['fireflyTorch','萤火虫手电','thunder','雷',96,91,19,10,17,'萤光闪电','小电弧'],
  // Hezi News 254 confirms the name only. Local wood element, skills and art.
  ['bookworm','小书虫','wood','木',106,82,16,13,13,'书页旋风','书签飞叶']
].map(([id,name,element,elementName,hp,mp,attack,defense,speed,skill,quick])=>Object.freeze({
  id,name,element,elementName,classic:true,quick,base:Object.freeze({hp,mp,attack,defense,speed}),
  image:'/legacy/UI/companions/classic/'+id+'.svg',egg:'/legacy/UI/companions/egg-'+element+'-v1.png',
  skills:Object.freeze([Object.freeze({id:'element',name:skill,mp:12,type:'damage'}),SPIRIT_SPECIES[0].skills[1]]),
  sourceEvolutionLevelLabel:'无',evolutionForms:null,catalogueNumber:null,
  ...(id==='bookworm'&&{hobby:'读书',description:'翻开书，就到了它最喜欢的地方。'}),
  ...(id==='iceCone'&&{hobby:'热情',height:66,weight:43,description:'它永远都是那么热情。'})
})));
// Keep the three-day boss rotation stable when adding other gift sources.
export const CLASSICS=Object.freeze(oldPets.filter(row=>['teddyBear','luckyCat','iceCone'].includes(row.id)));
// 7k7k 588810: the nursery egg can hatch and evolve. Local names for
// both looks, wood element and moves. Keep it out of the four starters,
// repeatable coin purchases, starter prizes and the three classic bosses.
const sprout=Object.freeze({
 id:'sprout',name:'小绿芽',element:'wood',elementName:'木',gift:true,
 image:'/legacy/UI/companions/evolution/sprout.svg',egg:SPIRIT_SPECIES[0].egg,
 hobby:'听雨',description:'一场阵雨过后，两片新叶舒展开来。',
 base:Object.freeze({hp:110,mp:75,attack:16,defense:12,speed:13}),
 skills:Object.freeze([Object.freeze({id:'element',name:'新叶旋风',mp:12,type:'damage'}),SPIRIT_SPECIES[0].skills[1]]),
 quick:'露珠弹',sourceEvolutionLevelLabel:null,evolutionForms:null,catalogueNumber:null
});
export const ALL_SPECIES=Object.freeze([...SPIRIT_SPECIES,...oldPets,sprout]);
export const SPIRIT_BY_ID=new Map(ALL_SPECIES.map(row=>[row.id,row]));
// E1 08:18 / 09:01: wood's light attack costs 3 MP, power 30.
// For local solo fights only, use power as a percentage on top of a
// regular attack. The original 1.65x, 12 MP strike remains the default.
// Leave base/profile skills used by public cards and pair matches untouched.
const QUICK_NAMES=Object.freeze({seedBaby:'种子飞弹',numbMonkey:'小火花',dropBaby:'水泡飞弹',thunderMice:'小闪电'});
const soloBooks=Object.freeze(ALL_SPECIES.map(row=>Object.freeze({
  id:row.id,
  element:Object.freeze({...row.skills[0],power:65}),
  quick:Object.freeze({id:'quick',name:row.quick||QUICK_NAMES[row.id],type:'damage',power:30,mp:3}),
  heal:row.skills[1]
})));
export function soloSkills(id,quick=false){
  const book=soloBooks.find(item=>item.id===id);
  return [quick?book.quick:book.element,book.heal];
}
// Render only the selected carried instance. Legacy species-only saves do
// not provide enough information to choose one of several evolved pets.
export function followedInstance(profile){
  const key=profile?.spiritInstance,rows=profile?.inventory?.spirits;
  if(!SPIRIT_BY_ID.has(profile?.spirit)||!Array.isArray(rows)||typeof key!=='string'||
     !key.trim()||key.length>80||/[\x00-\x1f\x7f]/.test(key))return null;
  const matches=rows.filter(item=>item?.instanceId===key),row=matches[0];
  return matches.length===1&&row.id===profile.spirit&&row.location==='bag'?row:null;
}
// Only a local, whitelisted image may enter a treasure round. Keep this in
// sync with the legacy client's formArt() for the same individual.
const evolvedPortraits=Object.freeze({
  sprout:'evolution/canopy',seedBaby:'evolution/bloom',numbMonkey:'episode1/cool-monkey',
  dropBaby:'evolution/tide',thunderMice:'evolution/bolt'
});
// 2013-03-13 announcement: two portraits after evolution. Appearance is
// cosmetic only, not a second combat stage. No arbitrary asset paths.
const alternatePortraits=Object.freeze({sprout:'lotus',seedBaby:'orchid',numbMonkey:'meteor',dropBaby:'aurora',thunderMice:'storm'});
export function spiritPortrait(row){
  const base=SPIRIT_BY_ID.get(row?.id);
  if(!base)return null;
  if(base.classic||row.evolution!==1)return base.image;
  const file=row.appearance===2?'evolution/'+alternatePortraits[row.id]:evolvedPortraits[row.id];
  return '/legacy/UI/companions/'+file+'.svg';
}
export function spiritForm(id,evolution){
  const base=SPIRIT_BY_ID.get(id);
  return (evolution===1&&base?.evolutionForms?.[0])||base;
}
export const xpForLevel=level=>20*(level-1)*level;
// The 2015-02-07 five-slot bag has levels 30 and 34. Extend the local
// curve only; a single screenshot cannot establish the official curve.
const levelThresholds=Object.freeze(Array.from({length:SPIRIT_RULES.maxLevel},(_,i)=>xpForLevel(i+1)));
export function trialLevelCap(origin){
  // Receipts written by the level-21 release lack the cap field.
  return origin?.levelCap===undefined?21:origin.levelCap===SPIRIT_RULES.maxLevel?SPIRIT_RULES.maxLevel:null;
}
export function spiritLevel(xp,cap=SPIRIT_RULES.maxLevel){let level=1;while(level<cap&&xp>=xpForLevel(level+1))level++;return level;}
// E1 09:47, E2 00:56. This is the observed starter's disposition,
// not a blanket change to all water species or to pre-existing saves.
export const WATER_STARTER='water-starter-e1';
export function spiritStats(species,level,evolution=0,trait=null){const base=SPIRIT_BY_ID.get(species)?.base;if(!base)throw new TypeError('Unknown spirit species');const multiplier=1+Math.min(evolution,1)*.2;const stats={maxHp:Math.floor((base.hp+(level-1)*12)*multiplier),maxMp:Math.floor((base.mp+(level-1)*6)*multiplier),attack:Math.floor((base.attack+(level-1)*3)*multiplier),defense:Math.floor((base.defense+(level-1)*2)*multiplier),speed:base.speed+(level-1)};
  if(species==='dropBaby'&&trait===WATER_STARTER){
    stats.speed=Math.round(stats.speed*1.1);stats.defense=Math.round(stats.defense*.9);
  }
  return stats;
}
export function spiritCatalog(){return {version:1,species:ALL_SPECIES,soloBooks,levelThresholds,rules:SPIRIT_RULES,ruleNotice:'成长、培养费用和战斗数值使用本地重建规则；原版完整公式尚未恢复。'};}

// 2012-06-21 活动稿 178336 只确认日期和双倍。按北京时间每年全天重温，
// 只覆盖本来可获双倍的普通试炼与镜像首胜。日常时段保留给倒计时，提前一天预告切换。
export function spiritHours(time){
  const daily=battleHours(time);
  const year=new Date(time+8*3600000).getUTCFullYear();
  const start=Date.UTC(year,5,21,-8),end=start+7*86400000;
  if(time<start-86400000||time>=end)return daily;
  return {...daily,active:daily.active||time>=start,june:{start,end}};
}
export function spiritEvent(time,scene){
  const normal=scene==='spiritRoom'||scene==='spriteTrial',hours=spiritHours(time);
  return {...hours,normal,active:normal&&hours.active};
}
export function spiritQuote(time,hours=spiritHours(time)){
  if(hours.active&&hours.june&&time>=hours.june.start&&time<hours.june.end)
    return {xpRate:2,xpEndsAt:hours.june.end,xpEvent:'june'};
  return {xpRate:hours.active?2:1,xpEndsAt:hours.end};
}
export function spiritRecordedRate(time,origin){
  // 没有专属标识的历史局仍走原日常时段，兼容只存倍率或当日截止时间的旧记录。
  if(origin.xpEvent===undefined)return recordedRate(time,origin.xpEndsAt);
  if(origin.xpEvent!=='june'||!Number.isSafeInteger(time))return null;
  const quote=spiritQuote(time);
  return quote.xpEvent==='june'&&origin.xpEndsAt===quote.xpEndsAt?2:null;
}
export function trialXp(origin,startedAt){
  // Pre-event starts (including saved LV21 trials) never change rates.
  if(origin?.xpRate===undefined)return origin?.xpEndsAt===undefined&&origin?.xpEvent===undefined?15:null;
  const normal=spiritEvent(startedAt,origin.context?.scene).normal;
  const activeRate=spiritRecordedRate(startedAt,origin);
  if(!activeRate||!normal&&origin.xpEvent!==undefined)return null;
  const rate=normal?activeRate:1;
  return origin.xpRate===rate?15*rate:null;
}
