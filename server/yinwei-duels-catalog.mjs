// The source confirms “道场挑战好友”, 2D movement/skills and HP outcomes.
// No original invitation protocol or combat formulas were recovered.
// Episode2 r25 proves temple and underwater battles against the same friend.
// Their original arena selection formula is unknown; allocation below is local.
export const YINWEI_DUEL_ARENAS=Object.freeze(['temple','underwater']);
export const normalizeYinweiDuelArena=value=>YINWEI_DUEL_ARENAS.includes(value)?value:'temple';
export const YINWEI_DUEL_RULES=Object.freeze({
 version:1,provenance:'local-reconstruction-real-two-account-duel-no-economic-reward',
 scene:'meditationRoom',inviteMs:30000,countdownMs:2700,battleMs:120000,
 disconnectPolicy:'abort-without-receipt',tickMs:20,inputHoldMs:250,
 arenaWidth:1024,minX:90,maxX:934,floorY:510,moveSpeed:180,
 fighterWidth:44,fighterHeight:70,gravity:1000,jumpSpeed:420,maxHp:56,attackDamage:10,attackReach:72,
 attackVerticalReach:58,attackCooldownMs:500,
 spinDamage:14,spinReach:104,spinCooldownMs:1500,
 wheelDamage:18,wheelReach:132,wheelCooldownMs:2500,
 historyLimit:10,reward:null
});
export function yinweiDuelCatalog(){return {rules:YINWEI_DUEL_RULES,
 arenas:{allowed:YINWEI_DUEL_ARENAS,legacyFallback:'temple',allocation:'local-alternation-by-prior-two-receipt-completed-duels-for-unordered-pair',assignedAt:'invite',immutable:true},
 modes:{standard:{version:1,default:true,stats:'fixed',reward:null},kunta:{version:2,requiresEnrollment:true,stats:'frozen-server-owned-kunta',kuntaRulesVersion:1,reward:null}},
 source:{goal:'youku-episode2/full/0071-coarse.png-visible-道场挑战好友',
  battle:'episode2-0167/0252/0280/0372/0384-visible-2d-hp-skills',
  arenas:'episode2-tower-paths-source-r25-palace-and-underwater-same-real-friend-original-selection-unknown',
  invitation:'local-reconstruction',physics:'local-reconstruction',
  damage:'local-reconstruction',collision:'local-reconstruction',equipment:'no-client-BoxSave-stats',
  reward:'unknown-original-reward-none-granted'},
 inputs:{horizontal:[-1,0,1],jump:'boolean',attack:'boolean',skill:[null,'spin','wheel']},
 skillNames:{spin:'急速旋转',wheel:'无敌风火轮'}};}
