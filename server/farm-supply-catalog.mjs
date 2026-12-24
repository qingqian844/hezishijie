// 01 36:16–36:22 records four 30-day backgrounds, five tools and a
// 50-coin reagent. 02 22:09–22:21 shows one bag per plant, four doses and
// the 15 minute indicator. Local IDs, artwork, indistinct labels, trial
// unlock, renewal and unobserved effects are not original server data.
const landscape=(id,name)=>({id,name,tab:'backgrounds',effect:'landscape',days:30,price:99,currency:'crystals'});
const growth=(id,name,minutes,price)=>({id,name,tab:'tools',effect:'grow',minutes,price,currency:price?'crystals':null});
const food=(id,name,bonus,price)=>({id,name,tab:'tools',effect:'feed',bonus,price,currency:price?'crystals':null});

export const FARM_SUPPLIES=Object.freeze([
  landscape('candy','糖果天堂'),landscape('park','主题乐园'),
  landscape('snow','欢乐雪地'),landscape('festival','欢喜过大年'),
  {...landscape('christmas','欢乐圣诞农场'),days:1,price:null,currency:null,exchangeOnly:true},
  growth('speed','高速生长剂',15,8),growth('speed-1h','快速超级生长剂',60,29),
  growth('speed-3h','特速超级生长剂',180,79),growth('speed-6h','极速超级生长剂',360,149),
  // 5068 guide 109839: three minutes and one fresh sow on a frozen bed.
  growth('free-speed','免费生长剂',3,null),
  {id:'free-food',name:'免费营养剂',tab:'tools',effect:'thaw',price:null,currency:null},
  food('food','天然营养剂',2,19),
  {id:'fusion',name:'元素融合剂',tab:'reagents',effect:'finishJob',price:50,currency:'coins'}
].map(item=>Object.freeze({...item,art:'/legacy/life/supplies/'+item.id+'.svg',reconstructed:true})));

export const FARM_SUPPLY_RULES=Object.freeze({
  reconstructed:true,trialLevel:5,
  trial:Object.freeze({speed:10,'free-speed':1,'free-food':1,food:1}),
  maxStock:9999,maxDays:360
});
