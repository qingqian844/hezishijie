// 本机只接受单行歌名、短祝福。没有歌词、音频或地址字段。
export const topic=51841;
export const titleMax=18,wishMax=24;
const allowed=/^[\p{L}\p{N} ，、。？！‘’“”·!?,&'—-]+$/u;
function line(value,max){
  if(typeof value!=='string'||value.length>128||/[\p{Cc}\p{Cs}\p{Cf}\u2028\u2029]/u.test(value))return null;
  const text=value.normalize('NFC').trim().replace(/ +/g,' ');
  if(!allowed.test(text)||[...text].length>max||!/\p{L}/u.test(text))return null;
  const flat=text.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'');
  if(/https?|www|mailto|[0-9]{6}|微信|加群|手机号|企鹅号|歌词|曲谱|简谱|伴奏|音频|视频|下载|翻唱链接/iu.test(flat))return null;
  return text;
}
export const titleText=s=>line(s,titleMax);
export const wishText=s=>line(s,wishMax);
