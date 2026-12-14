// Names, IDs and levels: original play/xmls/mission/missionList_yinwei.xml.
// Mission 2's two friend challenges and mission 3's guard/Lv2 single-win
// target are visible in episode 2. Challenge settlement outcomes are local.
// Combat, receipt timing and manual completion/growth remain local rules.
export const YINWEI_MISSIONS=Object.freeze([
 {id:1,name:'捣蛋的地鼠',level:1,guardScene:'midao',wins:1,description:'先去中央车站密道找铁甲守卫吧，他会告诉你下面该怎么做。',goal:'在密道和铁甲守卫交谈，再完成一次地鼠练习。'},
 {id:2,name:'秘密基地',level:2,guardScene:'midao',wins:0,friendChallenge:true,friendChallenges:2,description:'听说有个秘密基地，专门供隐卫试炼，赶紧去找铁甲守卫问问吧！',goal:'在密道找铁甲守卫，再到道场完成2次好友挑战。'},
 {id:3,name:'勇闯使命之塔',level:3,guardScene:'midao',wins:0,towerTarget:Object.freeze({targetId:1000,floor:1,level:2,name:'小树怪',scene:'tower1F',wins:1}),description:'迎接铁甲守卫的挑战，开始使命之塔的试炼吧！',goal:'在中央车站密道找铁甲守卫，战胜1个树怪Lv2。',goalSource:'episode2-observed-guard-and-level2-single-win',progressionSource:'local-authoritative-guard-bound-tower-receipt',reward:null},
 {id:4,name:'亮丽装备',level:4,appearance:true,wins:0,goal:'打开角色编辑，修改一项形象并保存。'},
 {id:5,name:'精力充沛',level:6,wins:1,focus:true,goal:'战斗中使用一次凝神，再赢得练习。'},
 {id:6,name:'修身养性',level:8,wins:1,defends:2,goal:'同一场练习中格挡两次，再取得胜利。'},
 {id:7,name:'武器的魅力',level:9,wins:1,weapon:'bamboo',goal:'选择竹剑，使用武器攻击赢得练习。'},
 {id:8,name:'战神的考验',level:10,wins:1,goal:'战胜最后的练习守卫，完成本章试炼。'}
]);
export const YINWEI_PRACTICE_RULES=Object.freeze({version:1,provenance:'local-practice-manual-lesson-rewards',allowedScenes:['midao','meditationRoom','towerHall','tower1F'],minTurnMs:400,battleExpiryMs:1200000,maxTurns:60,playerHp:56,chapter:'第1章：新手试炼'});
export const CHAPTER_BONUS=Object.freeze({id:'60040005',name:'人参叶',quantity:5});
export function yinweiMissionCatalog(){return {chapter:YINWEI_PRACTICE_RULES.chapter,missions:YINWEI_MISSIONS.map(m=>({...m,source:'original-directory-local-goals'})),rules:{...YINWEI_PRACTICE_RULES},reward:null,sourceRewardPreview:{...CHAPTER_BONUS,available:true}};}
export const defaultMissionAvatar=()=>({hair:0,brow:1,eye:0,mouth:0,blush:1,deco:0,hairColor:'#ffffff',skinColor:'#fff4e2',boxColor:'#e2a13c',blushColor:'#ff9aa2'});
