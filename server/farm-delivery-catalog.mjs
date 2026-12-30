// FarmDeliveryPanel_wp.swf is referenced by recovered mission 1006. Its
// business module and merchant order configuration have not been recovered.
// The real t17/t18 and v10/v12 recordings establish the first two orders.
// 7k7k 504569 gives the three introductions and four product assignments
// in Niuniu. It does not supply their batch sizes or precise prices.
// Preserve older local routes and immutable receipts alongside those offers.
// Tuples: product suffix, quantity, coins per item, magic crystals per batch.
const routes=[
  ['nnxz',       'kela',     '克拉妈妈',10, [[25,10,6,3],[3,32,6,5],[23,8,79,4]]],
  ['nnxz',       'gaga',     '嘎嘎',    5, [[16,60,2,4],[22,40,11,6],[5,10,46,5]]],
  ['suburb',     'agua',     '阿瓜',    7, [[24,48,4,5],[4,10,31,5],[18,8,67,4]]],
  ['suburb',     'qidada',   '七大大',  9, [[12,10,49,4],[13,10,52,5],[14,10,55,5],[15,10,58,6]]],
  ['balabu-west','baoyilong','包一笼', 12, [[7,10,34,6],[6,32,7,5],[10,10,43,6]]],
  ['balabu-west','louis88',  '路易88', 15, [[42,25,10,6],[8,10,37,6],[11,10,46,6]]],
  ['balabu-east','jiujiu',   '啾啾',   18, [[17,32,3,5],[9,10,40,6]]],
  ['balabu-east','emeimei',  '伊妹妹', 21, [[19,8,70,5],[21,8,76,6]]],
  ['mariana',    'qiangqiang','小马枪枪',25,[[50,8,76,4],[29,8,103,6]]],
  ['mariana',    'mimi',     '咪咪美人鱼',30,[[20,8,73,5],[43,8,66,5]]]
];
const guide='https://news.7k7k.com/content/20120727/504569.html';
const stars='https://news.7k7k.com/content/20120727/504541.html';
const guideOrders=[
  ['kela',24,48,4,5],
  ['wangfu',25,10,7,3],['wangfu',16,60,3,4],['wangfu',23,8,80,4],
  ['panda',26,12,3,2]
].map(([merchantId,suffix,batchQuantity,unitPrice,crystalsPerBatch])=>Object.freeze({
  id:'guide-'+merchantId+'-'+suffix,merchantId,cropId:String(22000000+suffix),batchQuantity,unitPrice,
  coinsPerBatch:batchQuantity*unitPrice,crystalsPerBatch,reconstructed:true,
  source:Object.freeze({guide:merchantId==='panda'?stars:guide,productAssignmentConfirmed:true,originalOrderIdRecovered:false,productIdRecovered:true,
    batchQuantityConfirmedByVideo:false,unitPriceConfirmedByVideo:false})
}));
// 504541 confirms Panda's next introduction, 501628 the above-market
// special buyers. Identity, threshold, assignments and terms are local.
const guestOrders=[[33,112],[34,115]].map(([suffix,unitPrice])=>Object.freeze({
  id:'local-panda-guest-'+suffix,merchantId:'panda-guest',cropId:String(22000000+suffix),
  batchQuantity:2,unitPrice,coinsPerBatch:unitPrice*2,crystalsPerBatch:0,reconstructed:true,
  source:Object.freeze({guide:'https://www.5068.com/webgame/hzsj/gl/109842.html',productIdRecovered:true,
    productAssignmentConfirmed:false,originalOrderIdRecovered:false,batchQuantityConfirmedByVideo:false,unitPriceConfirmedByVideo:false})
}));
const localMerchants=routes.map(([pageId,id,name,requiredFavor])=>Object.freeze({
  id,name,pageId,requiredFavor,reconstructed:true,...(id==='kela'?{introducedBy:'nongse_1'}:{}),
  source:Object.freeze({pageConfirmedByVideo:false,...(id==='kela'?{guide}:{roleReconstructed:true})})
}));
const localOrders=routes.flatMap(([,merchantId,,,items])=>items.map(([suffix,batchQuantity,unitPrice,crystalsPerBatch])=>Object.freeze({
  id:'route-'+merchantId+'-'+suffix,merchantId,cropId:String(22000000+suffix),batchQuantity,unitPrice,
  coinsPerBatch:batchQuantity*unitPrice,crystalsPerBatch,reconstructed:true,
  source:Object.freeze({originalOrderIdRecovered:false,productIdRecovered:true,batchQuantityConfirmedByVideo:false,unitPriceConfirmedByVideo:false})
})));
export const FARM_DELIVERY_PAGES=Object.freeze([
  {id:'nnxz',name:'妞妞小庄'}, {id:'suburb',name:'城郊'},
  {id:'balabu-west',name:'巴拉布城西'}, {id:'balabu-east',name:'巴拉布城东'},
  {id:'mariana',name:'马里亚纳'}
].map(Object.freeze));
export const FARM_DELIVERY_MERCHANTS=Object.freeze([
  Object.freeze({id:'nnxz_1',name:'小妞',pageId:'nnxz',source:{identityRecovered:true,identitySource:'mission/data/1043.xml',pageConfirmedByVideo:true}}),
  Object.freeze({id:'nongse_1',name:'食神奶奶',pageId:'nnxz',introducedBy:'nnxz_1',requiredFavor:4,source:{guide,identityRecovered:true,identitySource:'mission/data/1041.xml',pageConfirmedByVideo:true}}),
  ...localMerchants,
  Object.freeze({id:'panda',name:'Panda神',pageId:'suburb',source:Object.freeze({guide:stars,pageConfirmedByVideo:false})}),
  Object.freeze({id:'wangfu',name:'旺福大叔',pageId:'nnxz',introducedBy:'kela',requiredFavor:18,special:true,
    source:Object.freeze({guide,pageConfirmedByVideo:false})}),
  Object.freeze({id:'panda-guest',name:'城郊特殊顾客',pageId:'suburb',introducedBy:'panda',requiredFavor:1,special:true,reconstructed:true,
    source:Object.freeze({guide:stars,specialGuide:'https://news.7k7k.com/content/20120719/501628.html',
      pageConfirmedByVideo:false,identityRecovered:false,roleReconstructed:true,thresholdReconstructed:true})})
]);
export const FARM_DELIVERY_ORDERS=Object.freeze([
  Object.freeze({id:'local-niuniu-cotton',merchantId:'nnxz_1',cropId:'22000001',batchQuantity:50,unitPrice:2,coinsPerBatch:100,crystalsPerBatch:4,
    source:{originalOrderIdRecovered:false,productIdRecovered:true,batchQuantityConfirmedByVideo:true,unitPriceConfirmedByVideo:true,singleBatchFavorConfirmedByVideo:true,singleBatchCrystalsConfirmedByVideo:true,video:'t17/t18 34:58-35:02'},reconstructed:true}),
  Object.freeze({id:'local-granny-strawberry',merchantId:'nongse_1',cropId:'22000002',batchQuantity:40,unitPrice:4,coinsPerBatch:160,crystalsPerBatch:6,
    source:{originalOrderIdRecovered:false,productIdRecovered:true,batchQuantityConfirmedByVideo:true,unitPriceConfirmedByVideo:true,singleBatchFavorConfirmedByVideo:true,singleBatchCrystalsConfirmedByVideo:true,video:'v10/v12 38:51-38:59'},reconstructed:true}),
  ...localOrders,...guideOrders,...guestOrders
]);
export const FARM_DELIVERY_RULES=Object.freeze({scene:'farm',ownFarmOnly:true,maxBatches:99,maxFavor:1000000000,
  initialFavor:0,favorPerBatch:1,repeatableWithActualInventory:true,relationGifts:false,
  reconstructed:true,localRules:['initialFavor','favorPerBatchForMultipleBatches','crystalsPerBatchForMultipleBatches','repeatableWithActualInventory','maxBatches','scenePermission','additionalMerchants','routeOrderTerms','totalFavorForLocalRoutes','guideOrderTerms','pandaInitiallyOpen','pandaGuestIdentity','pandaGuestTerms']});
export const farmDeliveryCatalog=()=>({pages:FARM_DELIVERY_PAGES,merchants:FARM_DELIVERY_MERCHANTS,orders:FARM_DELIVERY_ORDERS,rules:FARM_DELIVERY_RULES});
