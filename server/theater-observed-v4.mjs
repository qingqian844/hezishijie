// Source screenshots, not recovered simulator code. Timings are local fits to
// the bounded observations; the later acts remain the existing local script.
const source='episode2-theater-continuous-source-20261009/observations.json';
export const THEATER_OBSERVED_SOURCE=Object.freeze({
  sourceUrl:'https://v.youku.com/v_show/id_XMTMwNjQ0NjM4OA==.html',
  sha256:'7431b2c253abf35c7909b6787bf5ab128dc242ca9d4b47eabb8988f982aaf075',
  localStartSourceSeconds:803.758633,exactTimingsRecovered:false,
});
const row=(id,roleId,text,from,to,observation,presentation=null)=>Object.freeze({
  id:'1022-'+id+'-v4',roleId,text,durationMs:to-from,
  textSource:source+'#'+observation,
  timingSource:'local fit to continuous screenshot exposure bounds; start is not recovered',
  presentation,presentationSource:presentation?source+'#'+observation:null,
});
export const THEATER_OBSERVED_OPENING=Object.freeze([
  row('opening-curtain','10223',null,0,3980,'curtain-first-act','opening-curtain'),
  row('tree-forest','10223','森林里，每天都在发生着不同的故事。',3980,8500,'tree-first'),
  row('tree-opening','10223','我们的故事开始了~~',8500,19000,'tree-second'),
  row('wolf-hunger','10220','唉，7天没有吃到香喷喷的肉，肚子饿得咕噜咕噜叫~~~',19000,50500,'wolf-first'),
  // The blurred prefix remains a candidate in the source ledger. Display only
  // the confidently readable core, rather than inventing exact source text.
  row('red-entry','10219','外婆生病了，让我去看看她。',50500,60500,'red-entry'),
  row('red-walk','10219',null,60500,65400,'red-entry'),
  row('red-flower','10219','好美的花，摘一点送给外婆，也许她的病会很快好起来。',65400,70500,'red-flower'),
  row('wolf-portrait','10220',null,70500,74500,'wolf-portrait','wolf-portrait'),
  row('wolf-return','10220','嘿嘿，原来是小红帽。这块肉胖乎乎的，看起来很好吃。真想咬一口～！',74500,79500,'wolf-second'),
  row('wolf-silence','10220',null,79500,80900,'wolf-second'),
  row('wolf-imagination','10220',null,80900,90900,'wolf-imagination','wolf-imagination'),
  row('wolf-tail','10220',null,90900,101000,'unobserved-first-act-tail'),
]);
