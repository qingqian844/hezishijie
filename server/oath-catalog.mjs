import {KUNTA_RULES} from './kunta-catalog.mjs';
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};

export const OATH_RULES=freeze({
  scene:'ranch',members:3,waitMs:30000,protectionMonths:3,nameMaxLength:12,
  token:{id:'12129',name:'割袍断义',price:5000,currency:'coins'},
  maxItems:10000,maxTokens:99,maxQuantity:99,maxIncomingInvitations:20,
  experienceSharingAvailable:true,friendRewardsAvailable:true,
  experiencePerLevel:KUNTA_RULES.practiceXp,maxGuardLevel:KUNTA_RULES.maxLevel,
  source:{video:'ab08/09 51:22/26; ab14 51:47; ab24 52:26; ad08 55:11',
    sharing:'第1集 51:44–51:52 一人隐卫升级，三人分享经验；去牧场领取。数额及结算方式未展示。',
    tokenConfig:'config.xml items 12129 only=0 price=5000 post=0 type=1',
    mission:'1044 step oath_0, source scene 108 mapped locally to ranch',
    initialTitle:'桃园结义',renamedTitlePrefix:'结义-',originalTitleIdRecovered:false,
    protectionMonthsConfirmed:true,waitSecondsObserved:true,tokenPaymentObserved:false,
    reconstruction:['all three are mutually accepted, unblocked friends','same station and ranch at join/ready/form','any ready participant may initiate formation','deadline expires at exactly 30 seconds','UTC calendar-month protection with end-of-month clamping','any member may rename or dissolve','free manual dissolution after protection; no automatic dissolution','name and inventory limits','durable request identity, cancellation, offline notifications',
      'one practice award per member per earned guard level; claim at ranch while bonded; capped, no recursive sharing or retroactive credit']},
  reconstructed:true
});
export const oathCatalog=()=>({rules:OATH_RULES});

// Calendar months, not an assumed ninety-day duration. This boundary convention
// is a local rule because the historical date calculation was not recovered.
export function oathProtectedUntil(time){
  const date=new Date(time);if(!Number.isSafeInteger(time)||time<0||!Number.isFinite(date.getTime()))throw new RangeError('Invalid oath server time');
  const day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+OATH_RULES.protectionMonths);
  const last=new Date(date.getTime());last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);date.setUTCDate(Math.min(day,last.getUTCDate()));
  if(!Number.isSafeInteger(date.getTime())||date.getTime()<time)throw new RangeError('Oath protection date is out of range');return date.getTime();
}
