// Aug 1, 16:00–16:10, small basket at the central station (7k7k 504590).
// 10044 is the unique 五角星帽 in config.xml. Only a new cap changes the bag.
import {createStationWindow} from './station-window.mjs';

export function createStationBasket(options){
  const {get,write}=createStationWindow(options,{
    event:'station-basket',month:8,date:1,taken:'你已在小篮筐领过五角星帽了。',
    grant({profile},fail){
      const id='10044',name='五角星帽',caps=profile.inventory.caps;
      if(options.reserved(profile.account,id))fail('TRADE','请先收回市场上的五角星帽。');
      const changed=!caps.some(row=>String(row[0])===id);
      if(changed){
        if(caps.length>=10000)fail('FULL','请先在背包里留一个盒帽位置。');
        caps.push([id,name,0,'Infinity','basket-v1']);
        options.persist(profile);
      }
      return {itemId:id,name,changed};
    }
  });
  return {getStationBasket:get,stationBasketAction:write};
}
