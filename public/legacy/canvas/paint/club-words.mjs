// 《昆塔：盒子总动员》观影团，盒报 375 只证实有投稿与优秀影评欣赏。
// 三个写作角度、字数、匿名选登和本机私稿规则均为本地安排。
export const angles=Object.freeze({
  feeling:['感受','看完后，什么心情停留得最久？试着说说原因。'],
  pace:['节奏','哪一段让你觉得快，哪一段让你慢下来？这种变化有什么用？'],
  idea:['想法','你原来怎么看这件事？现在有什么不同的想法？']
});
export const states=Object.freeze({
  pending:'待审核',approved:'待选登',selected:'已选登',rejected:'已退回',withdrawn:'已撤回'
});
export const topic='film-club';
export const uuid=s=>typeof s==='string'&&s.length===36&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
export const orderKey=v=>'club-'+v;
export const isOrder=s=>typeof s==='string'&&s.startsWith('club-')&&uuid(s.slice(5));
export const clean=s=>s.replace(/\r\n?/g,'\n').trim().normalize('NFC');
export const letters=s=>[...s.replace(/\s/gu,'')].length;
export const same=(a,b)=>a?.angle===b?.angle&&a?.title===b?.title&&a?.text===b?.text;
export function manuscript(value,submit=false){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3||
     typeof value.angle!=='string'||!Object.hasOwn(angles,value.angle)||
     typeof value.title!=='string'||typeof value.text!=='string')return null;
  const angle=value.angle,title=clean(value.title),text=clean(value.text);
  if(!title&&!text||title.includes('\n')||[...title].length>24||[...text].length>320)return null;
  for(const s of [title,text]){
    if(/[<>@\p{Cf}\p{Cs}\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]|(?:https?:\/\/|www\.)|[0-9]{7}/iu.test(s.normalize('NFKC')))return null;
    if(submit&&!/[\p{L}\p{N}]/u.test(s))return null;
  }
  if(submit&&letters(text)<12)return null;
  return {angle,title,text};
}
