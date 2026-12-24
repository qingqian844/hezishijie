/* Always available to the backpack. Sharing the artwork must not open
 * the farm, register controls or fetch the player's plots and catalogue. */
(function(root){
  'use strict';
  const ART='/legacy/life/';
  const CROP_COLUMNS=Object.freeze({strawberry:0,cotton:1,rice:2,apple:3});
  const SOURCE_CROPS=new Set(['22000034','22000030','22000031']);
  const FIELD_ART=new Map([['22000016','dot'],['22000017','book'],['22000026','stars']]);
  const PRODUCE_ART=Object.freeze({'22000026':'market/produce-stars.svg','22000001':'episode2/produce-cotton-v1.png','22000002':'episode2/produce-strawberry-v1.png','22000016':'episode2/produce-dotgrass-v1.png'});
  // Existing reconstructed PNG jars stay in use. New entries, including
  // off-shelf stock, have individual illustrations sent with the catalogue.
  const SEED_ART=Object.freeze({"22000001":"/legacy/life/episode2/seed-ordinary-cotton-v1.png","22000003":"/legacy/life/episode2/seed-potato-v1.png","22000004":"/legacy/life/episode2/seed-ordinary-rice-v1.png","22000012":"/legacy/life/episode2/seed-ordinary-bamboo-v1.png","22000018":"/legacy/life/episode2/seed-ordinary-umbrella-v1.png","22000020":"/legacy/life/episode2/seed-ordinary-colorflower-v1.png","22000023":"/legacy/life/episode2/seed-ordinary-pumpkin-v1.png","22000024":"/legacy/life/episode2/seed-ordinary-balloongrass-v1.png","22000050":"/legacy/life/episode2/seed-ordinary-musicflower-v1.png","22000002":"/legacy/life/episode2/seed-ordinary-strawberry-v1.png","22000022":"/legacy/life/episode2/seed-ordinary-heartbubble-v1.png","22000016":"/legacy/life/episode2/seed-ordinary-dotgrass-v1.png"});
  const number=value=>Number.isFinite(Number(value))?Number(value):0;
  const make=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;};
  function cropKey(row){return row?.key||({'22000002':'strawberry','22000001':'cotton','22000004':'rice','22000005':'apple'})[String(row?.id)]||'strawberry';}
  const talentRows=new Set(['talent-star','talent-melon','talent-crown','fortune-coin','fortune-ingot','fortune-gem','christmas-cabin']);
  function talentArt(el,id,stage){
    el.dataset.talent=id;
    el.dataset.stage=String(stage);
    el.style.backgroundImage='url("'+ART+'field/'+(stage<2?'talent-shoot':id)+'.svg")';
    el.style.backgroundSize='contain';el.style.backgroundPosition='center bottom';
    return el;
  }
  function cropPicture(row,stage=2,className='farm-crop-image',sourceStage){
    const el=make('span',className);el.setAttribute('aria-hidden','true');
    const productId=String(row?.id);
    if(talentRows.has(productId))return talentArt(el,productId,stage);
    if(FIELD_ART.has(productId)&&['farm-plant','farm-detail-picture'].includes(className)){
      el.dataset.fieldArt=FIELD_ART.get(productId);el.dataset.grown=String(number(stage)===2);
      el.style.backgroundImage='url("'+ART+'field/'+el.dataset.fieldArt+(number(stage)===2?'':'-shoot')+'.svg")';
      return el;
    }
    if(number(stage)===2&&className==='farm-seed-picture'&&Object.prototype.hasOwnProperty.call(PRODUCE_ART,productId)){
      el.dataset.produce=productId;el.style.backgroundImage='url("'+ART+PRODUCE_ART[productId]+'")';return el;
    }
    // Catalogue, warehouse and field illustrations have distinct roles.
    if(number(stage)===2&&className==='farm-seed-picture'&&String(row?.id)==='22000017'){
      el.style.backgroundImage='url("'+ART+'episode2/produce-bookflower-v1.png")';el.style.backgroundSize='contain';el.style.backgroundPosition='center';el.style.width='96px';el.style.height='88px';el.style.left='24px';el.style.top='1px';return el;
    }
    if(SOURCE_CROPS.has(String(row?.id))){
      const index=sourceStage??(number(stage)===2?3:number(stage)===1?2:0);
      el.dataset.sourceStage=String(index);el.style.backgroundImage='url("'+ART+'native-reference/'+row.id+'-stages-v1.png")';
      el.style.backgroundSize='400% auto';el.style.backgroundPosition=(index*100/3)+'% 100%';return el;
    }
    if(number(stage)===2&&row&&CROP_COLUMNS[cropKey(row)]===undefined&&Number.isInteger(row.artIndex)){
      el.style.backgroundImage='url("'+ART+'extended-crops.png")';el.style.backgroundSize='800% 600%';el.style.backgroundPosition=(row.artIndex%8*100/7)+'% '+(Math.floor(row.artIndex/8)*20)+'%';return el;
    }
    const column=CROP_COLUMNS[cropKey(row)]??0;
    el.style.backgroundImage='url("'+(row?.image||ART+'crops.png')+'")';
    el.style.backgroundPosition=(column*100/3)+'% '+(Math.max(0,Math.min(2,number(stage)))*50)+'%';
    return el;
  }
  const jarArt=row=>row?.jarImage||(row?.variant==='multi'?row.image:SEED_ART[String(row?.id)]);
  function seedPicture(row){
    const el=make('span','farm-seed-picture farm-seed-jar');el.setAttribute('aria-hidden','true');
    if(talentRows.has(row?.id))return talentArt(el,row.id,2);
    const individual=jarArt(row);if(row?.jarImage)el.classList.add('farm-illustrated-jar');
    if(individual){el.style.backgroundImage='url("'+individual+'")';el.style.backgroundSize='contain';el.style.backgroundPosition='center';return el;}
    const column=CROP_COLUMNS[cropKey(row)]??((number(row?.artIndex)+1)%4);
    el.style.backgroundImage='url("'+ART+'seed-jars.png")';el.style.backgroundPosition=(column*100/3)+'% 50%';return el;
  }
  // Reuse the warehouse art even if its scene has not been visited.
  function backpackPicture(row,seed){
    const n=seed?seedPicture(row):cropPicture(row,2,'farm-seed-picture');
    if(n.dataset.produce){n.style.backgroundSize='contain';n.style.backgroundPosition='center';}
    return n;
  }
  root.BoxFarmArt=Object.freeze({ART,CROP_COLUMNS,SOURCE_CROPS,cropKey,jarArt,seedPicture,cropPicture,backpackPicture});
})(window);
