// 2011-10-18, 5068 /webgame/hzsj/zl/64427.html. Accept first on the
// same day. Mapping of the two finds follows the guide's exchange tip.
// The exact quantities, daily limits and hand-in flow are local choices.
export const tracks=Object.freeze({
  konglong:{piece:'12086',name:'霸王龙',material:'12096',need:'12094',lamp:'12083',token:'12080'},
  tuzhu:{piece:'12087',name:'猛犸象',material:'12094',need:'12096',lamp:'12097',token:'12079'}
});
export const finds=Object.freeze({
  12079:'土贝',12080:'龙牙',12083:'六角铃铛',12094:'海葵',12096:'海星',12097:'黑闪闪灯'
});
export const lootDay=t=>new Date(t+28800000).toISOString().slice(0,10);
export const prizeAction=b=>b?.action==='claimSpoils'||b?.action==='checkSpoils';
