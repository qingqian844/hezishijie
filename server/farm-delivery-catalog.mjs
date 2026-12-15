// FarmDeliveryPanel_wp.swf is referenced by recovered mission 1006. Its
// business module and merchant order configuration have not been recovered.
// The real t17/t18 and v10/v12 recordings establish these two orders.
export const FARM_DELIVERY_PAGES=Object.freeze([
  {id:'nnxz',name:'妞妞小庄'}, {id:'suburb',name:'城郊'},
  {id:'balabu-west',name:'巴拉布城西'}, {id:'balabu-east',name:'巴拉布城东'},
  {id:'mariana',name:'马里亚纳'}
].map(Object.freeze));
export const FARM_DELIVERY_MERCHANTS=Object.freeze([
  Object.freeze({id:'nnxz_1',name:'小妞',pageId:'nnxz',source:{identityRecovered:true,identitySource:'mission/data/1043.xml',pageConfirmedByVideo:true}}),
  Object.freeze({id:'nongse_1',name:'食神奶奶',pageId:'nnxz',source:{identityRecovered:true,identitySource:'mission/data/1041.xml',pageConfirmedByVideo:true}})
]);
export const FARM_DELIVERY_ORDERS=Object.freeze([
  Object.freeze({id:'local-niuniu-cotton',merchantId:'nnxz_1',cropId:'22000001',batchQuantity:50,unitPrice:2,coinsPerBatch:100,crystalsPerBatch:4,
    source:{originalOrderIdRecovered:false,productIdRecovered:true,batchQuantityConfirmedByVideo:true,unitPriceConfirmedByVideo:true,singleBatchFavorConfirmedByVideo:true,singleBatchCrystalsConfirmedByVideo:true,video:'t17/t18 34:58-35:02'},reconstructed:true}),
  Object.freeze({id:'local-granny-strawberry',merchantId:'nongse_1',cropId:'22000002',batchQuantity:40,unitPrice:4,coinsPerBatch:160,crystalsPerBatch:6,
    source:{originalOrderIdRecovered:false,productIdRecovered:true,batchQuantityConfirmedByVideo:true,unitPriceConfirmedByVideo:true,singleBatchFavorConfirmedByVideo:true,singleBatchCrystalsConfirmedByVideo:true,video:'v10/v12 38:51-38:59'},reconstructed:true})
]);
export const FARM_DELIVERY_RULES=Object.freeze({scene:'farm',ownFarmOnly:true,maxBatches:99,maxFavor:1000000000,
  initialFavor:0,favorPerBatch:1,repeatableWithActualInventory:true,relationGifts:false,
  reconstructed:true,localRules:['initialFavor','favorPerBatchForMultipleBatches','crystalsPerBatchForMultipleBatches','repeatableWithActualInventory','maxBatches','scenePermission']});
export const farmDeliveryCatalog=()=>({pages:FARM_DELIVERY_PAGES,merchants:FARM_DELIVERY_MERCHANTS,orders:FARM_DELIVERY_ORDERS,rules:FARM_DELIVERY_RULES});
