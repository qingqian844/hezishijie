import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export const solutions=[
  ["红豆 小米 糯米","挑米 淘洗 小火煮","红枣"],
  ["红灯笼 红包 红春联","扫屋顶 擦桌子 拖地","财 祥 意","摊皮 放馅 捏紧"],
  ["红包","对折 剪花纹 展开","白菜 冬笋 萝卜","福 门"],
  ["帆 飞 泰","牛 虎 兔","竹笋","行礼 采青 谢幕"],
  ["满月","玉兔灯 鲤鱼灯 小虎灯","加水和面 包馅 煮熟","洋"]
];
export function solve(card,i,j){
  const selection=solutions[i][j].split(' ').map(piece=>card.choices.indexOf(piece));
  assert.equal(selection.length,card.need);assert.ok(selection.every(n=>n>=0));
  return {action:'finish',requestId:randomUUID(),ticket:card.ticket,selection};
}
