// The 2012 central station notices give different times and hats.
// Keep their receipts separate, even when a replay overlaps a live date.
import {createStationWindow} from './station-window.mjs';

export function createStationBasket(options){
  function gift(event,month,date,id,name,mark,ids=[id],timing={}){
    return createStationWindow(options,{
      event,month,date,...timing,taken:'你已在小篮筐领过'+name+'了。',
      summary:()=>({event}),
      grant({profile},fail){
        const caps=profile.inventory.caps;
        if(ids.some(key=>options.reserved(profile.account,key)))fail('TRADE','请先收回市场上的'+name+'。');
        const owned=caps.find(row=>ids.includes(String(row[0])));
        if(!owned){
          if(caps.length>=10000)fail('FULL','请先在背包里留一个盒帽位置。');
          caps.push([id,name,0,'Infinity',mark]);
          options.persist(profile);
        }
        return {itemId:owned?String(owned[0]):id,name,changed:!owned};
      }
    });
  }
  // The archive's 10213 uses the happy_game views in the handoff.
  const june=gift('station-game-hat',6,2,'10213','欢乐游戏帽','game-hat-v1',['10213','happy_game']);
  const august=gift('station-basket',8,1,'10044','五角星帽','basket-v1');
  // 5068 news/115581 records Oct 13 and 14. The two full Beijing days
  // and 48-hour replay are local boundaries. This is not the island camp hat.
  const dino=gift('station-dino',10,13,'10266','恐龙宝宝','dino-baby-v1',['10266'],{hour:0,span:2*86400000});
  return {getStationDino:dino.get,stationDinoAction:dino.write,
    getStationBasket:august.get,stationBasketAction:august.write,
    getStationGameHat:june.get,stationGameHatAction:june.write};
}
