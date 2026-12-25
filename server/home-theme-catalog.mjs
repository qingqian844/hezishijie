// The recorded purchase in batch-home-k (15:43–15:50) establishes the name,
// coin price, 30-day duration and successful 1200-coin debit. Its original SKU
// was not recovered. In particular config.xml 56004 is a different 10-coin
// honor wallpaper named 蓝色星空, and must never be aliased to this item.
export const HOME_THEMES = Object.freeze([
  Object.freeze({
    id:'local-summer-starry',name:'夏日星空',category:'wallpaper',currency:'coins',price:1200,renewPrice:960,
    durationDays:30,durationMs:30*24*60*60*1000,
    image:'/legacy/life/summer-starry-thumb.png',sceneImage:'/map/restored/home-summer-starry-v1.png',
    reconstructed:true,
    source:Object.freeze({kind:'videoPurchase',batch:'batch-home-k',frames:['0946-k12.jpg','0950-k13.jpg'],originalIdRecovered:false,priceRecovered:true,durationRecovered:true,artReconstructed:true})
  }),
  // Episode 1 15:43, episode 2 18:08, episode 3 03:06–03:26.
  ...[
    ['spring','春意浓浓','coins',1000,{renewPrice:720}],
    ['ocean','蓝色海洋','coins',900,{renewPrice:720}],
    ['paradise','音乐天堂','crystals',191,{originalPrice:239,discountLabel:'8折'}],
    ['rainbow','彩虹天堂','crystals',239,{}],
    ['garden','芳芳花园','crystals',239,{}],
    ['magic','魔力森林','crystals',239,{}],
    ['orchard','欢乐蘑菇园','crystals',239,{}],
    ['forest','森林教室','crystals',239,{}],
    ['ice','冰冰凉世界','crystals',179,{}]
  ].map(([key,name,currency,price,detail])=>{
    const image='/legacy/UI/music-week/'+key+'.svg';
    return Object.freeze({
      id:'local-'+key,name,category:'wallpaper',currency,price,...detail,image,sceneImage:image,
      durationDays:30,durationMs:30*24*60*60*1000,reconstructed:true,
      source:Object.freeze({kind:'videoShop',originalIdRecovered:false,priceRecovered:true,durationRecovered:true,artReconstructed:true,
        ...(key==='spring'?{itemId:'30010023'}:{})})
    });
  }),
  // itemList.xml type_38 lists these as type 30. The guide names the
  // shop and matching set, but does not show price, lifetime or artwork.
  ...[['30010093','活力森林','grove'],['30010012','欢乐草莓园','berry']].map(([id,name,key])=>{
    const image='/legacy/life/spring/'+key+'.svg';
    return Object.freeze({id,name,category:'wallpaper',currency:'coins',price:1000,
      durationDays:30,durationMs:30*86400000,image,sceneImage:image,reconstructed:true,
      source:Object.freeze({kind:'archiveItem',itemId:id,originalIdRecovered:true,
        priceRecovered:false,durationRecovered:false,artReconstructed:true})});
  })
]);

// Purchase-time expiry, separate copies, single-room use, inventory limits and
// request deduplication are local rules; the recording does not establish them.
export const HOME_THEME_RULES = Object.freeze({
  reconstructed:true,startsAt:'purchase',maxOwned:32,maxQuantity:99,
  rooms:Object.freeze(['mushroom1','garden1','bear1','strawberry1']),
  defaultRoom:'mushroom1',defaultThemeId:null,oneRoomPerCopy:true,
  duplicatePurchases:'separateCopies',expiredEquipment:'defaultRoomArtwork'
});
