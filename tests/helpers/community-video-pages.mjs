// Transcribed page order; kept independent from the live catalog and art generators.
// A trailing J means 盒晶. X = sold out, M = membership, P = preview-only.
const pages = [
  '10366 吉祥格格 199J|10358 摩羯座 199J|10037 小龙人 X|10032 牛仔帽 X|10141 粽子帽 199J|10055 奥特曼 159J|10179 天蓬元帅 199J|10254 超人勇士帽 299J|10121 盒花开 313',
  '10120 向日葵假面 313|10118 大白菜 100|10117 嫩绿小芽 313|10116 胖燕子 313|10115 大眼蛙 313|10114 春天花环 313|10106 智慧花盆 100|10195 蝴蝶飞 299J|10271 女巫套装 399J',
  '10355 爱神之子 499J|10365 水瓶座 199J|10356 雪儿公主 99J|10353 爱心烛焰 100|10354 射手座 199J|10268 天蝎座 199J|10270 大灰狼帽 99J|10265 蝙蝠侠 239JP|10264 天秤座 199J',
  '10259 处女座 199J|10162 荷叶伞 199J|10252 狮子座 199J|10161 冰凉西瓜 199J|10160 冰凉企鹅 199J|ice 冰冰凉 179J|10246 巨蟹座 159J|10245 酷酷王子 199J|10244 贝贝公主 199J',
  '10243 双子座 199J|10241 可爱小红帽 99J|10240 金牛座 159J|10163 长鼻子大象 179J|10238 白羊座 199J|10237 小绿树 312|10236 双鱼座 199J|10034 猫头鹰面罩 X|10075 龙帽 1000M',
  '10017 红仔仔 199J|10016 黑妞妞 199J|10076 龙王帽 199J|10031 雪糕飞行器 X|10105 融融雪地靴 199J|10081 乐茸茸 99J|10224 圣诞老人 1000M|10083 响铛铛 99J|10082 麋鹿小小 99J',
  '10086 急速滑板 X|10085 风火轮 X|10038 面包移动城堡 X|10030 图坦卡门N世面罩 X|10123 诞生帽 X|10029 尼罗魔毯 X|10023 地狱男爵 X|10147 骷髅发套 X|10206 清凉一夏 100',
  'paopaotun 泡泡豚 1000M|10196 微笑斑马 1800M|10192 疯狂的兔子 2011M|10191 甜蜜的兔子 2011M|10168 铅笔帽 100|beegift 蜜蜂礼包 100|10119 七彩热气球 100|10053 忍者 100|10051 鲜虾鱼板面 800',
  '10050 棒棒糖 400|10045 蜗牛帽 100|10022 雪绒兔 100'
];
export const communityRows=pages.flatMap((page,index)=>page.split('|').map((card,communityOrder)=>{
  const [id,name,amount]=card.split(' ');
  const previewReason=({X:'sold-out',M:'membership-unavailable',P:'wear-source-unavailable'})[amount.at(-1)];
  return {id,name,price:amount==='X'?null:parseInt(amount,10),
    currency:/J|X/.test(amount)?'crystals':'coins',purchasable:!previewReason,
    communityPage:index+1,communityOrder,previewReason};
}));
