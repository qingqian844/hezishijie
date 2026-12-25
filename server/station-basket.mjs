// The 2012 central station notices give different times and hats.
// Keep the original August ledger and a separate June window.
import {createStationWindow} from './station-window.mjs';

export function createStationBasket(options){
  function gift(event,month,date,id,name,mark,ids=[id]){
    return createStationWindow(options,{
      event,month,date,taken:'你已在小篮筐领过'+name+'了。',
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
  return {getStationBasket:august.get,stationBasketAction:august.write,
    getStationGameHat:june.get,stationGameHatAction:june.write};
}
