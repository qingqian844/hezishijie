// Episode 1 17:36–18:28 and 19:30–20:31 show progress *and* receipts.
// Durations, unfilmed lessons, repeated material drops and the sixth kick
// are local choices. Rewatch never uses the reward endpoint.
const footballLessons=title=>Array.from({length:5},(_,index)=>({
  title:`${title} · 第${index+1}课`,caption:`学习${title}，第 ${index+1} 课`,scene:3,durationMs:8000
}));
const material=(id,name)=>({id,name,quantity:1});
const juggleClips={
  circle:['多人颠球','几个小盒子围成一圈，可以用头、肩、胸、大腿或脚接球。传给对方时要注意方向。'],
  head:['头部颠球','两脚开立，膝盖微屈，用前额轻轻迎球。眼睛看球，双臂自然张开，保持平衡。'],
  instep:['脚部颠球','脚向前上方抬，用脚背击球。注意脚踝稳定，轻触球的下部，把球控制在身体周围。'],
  ways:['各部位连续颠球','轮流用脚背、脚内侧、脚外侧、大腿、头和肩接球，保持节奏。']
};
const juggleLessons=['circle','head','instep','ways','circle','head'].map((clip,i)=>{
  const [title,tip]=juggleClips[clip];
  const item=[
    material('71000014','幼毛虫'),null,material('71000024','布料'),
    material('71000017','丫丫棍'),null,material('71000023','丝线')
  ][i];
  return {clip,title,caption:title+'：'+tip,scene:3,durationMs:8000,
    honor:[7,9,9,5,6,7][i],item};
});
const foodLessons=[
  ['hungry','没有胃口，不想吃饭。'],
  ['meal','吃饭是摄入营养、维持生命和活力的主要方式。'],
  ['energy','吃饭，身体才有活力。'],
  ['sport','吃饭，才有精力运动哦！','经常不吃饭，就容易生病。'],
  ['healthy','我要吃饭香香，身体棒棒！','做健康小盒子！']
].map(([clip,caption,then],i)=>({
  title:'为何要吃饭 · 第'+(i+1)+'课',clip,caption,then,scene:i,durationMs:8000,honor:15,
  item:[null,material('71000011','三叶草'),material('71000011','三叶草'),
        material('71000008','彩色玻璃(碎)'),material('71000030','面团')][i]
}));
const rows=[
  {id:'football-juggle',professionId:'football',title:'颠球',sourceTitle:'video',prerequisite:null,
    materials:[material('71000023','丝线'),material('71000024','布料')],lessons:juggleLessons,
    video:'01 17:36–18:28: 6 divisions, 5 successive receipts',stars:1},
  {id:'football-stop',professionId:'football',title:'停球',sourceTitle:'itemList',prerequisite:'football-juggle',materials:[material('71000025','喇叭'),material('71000026','联票')],lessons:footballLessons('停球')},
  {id:'football-pass',professionId:'football',title:'传球',sourceTitle:'itemList',prerequisite:'football-stop',materials:[material('71000026','联票')],lessons:footballLessons('传球')},
  {id:'football-free-kick',professionId:'football',title:'任意球',sourceTitle:'itemList',prerequisite:'football-pass',materials:[material('71000027','海报'),material('71000028','哨子')],lessons:footballLessons('任意球')},
  {id:'chef-food',professionId:'chef',title:'为何要吃饭',sourceTitle:'video',prerequisite:null,
    materials:[material('71000030','面团')],lessons:foodLessons,
    video:'01 19:30–20:31: 5 lessons per star, 15 honor and 27 coins at each step',stars:2}
];
export const PROFESSION_COURSES=Object.freeze(rows.map(row=>{
  const perLesson=!!row.video,stars=row.stars||1;
  const lessons=Object.freeze(row.lessons.map(lesson=>{
    if(lesson.item)Object.freeze(lesson.item);
    return Object.freeze(lesson);
  }));
  return Object.freeze({...row,entryCost:0,rewardCoins:27,stars,perLesson,total:stars*lessons.length,
    source:{title:row.sourceTitle,courseIdRecovered:false,rewardCoinsObservedByVideo:perLesson,
      rewardCoinsPreviewedByVideo:perLesson,entryFeeRecovered:false,rewardFrequencyRecovered:perLesson,video:row.video||null},
    reconstructed:{economy:true,duration:true,lessonStructure:true,rewardMapping:true,freeEntry:true},
    lessons,materials:Object.freeze(row.materials.map(Object.freeze))});
}));
export const PROFESSIONS=Object.freeze([
  {id:'football',name:'足球小将',artIndex:0,description:'从古代的“蹴鞠”说到今天的足球，想成为球场上的追风少年吗？先跟着小盒子练习颠球吧！'},
  {id:'chef',name:'妙手小厨师',artIndex:1,description:'赶快学习健康饮食，成为厨房里的行家里手吧！'},
  {id:'gamer',name:'游戏达人',artIndex:2,description:'更多本领等待开放。'},
  {id:'angel',name:'白衣小天使',artIndex:3,description:'更多本领等待开放。'}
].map(row=>Object.freeze({...row,courses:Object.freeze(PROFESSION_COURSES.filter(course=>course.professionId===row.id).map(course=>course.id)),lockedSlots:4})));
export const PROFESSION_RULES=Object.freeze({reconstructed:true,oneActiveLesson:true,maxMaterialItems:500,
  cancelKeepsCompletedLessons:true,entryFeeOncePerCourse:false,freeLearning:true,
  rewardOncePerCourse:false,rewardOncePerStep:true,replayGrantsReward:false,historicalEntryFeesRefunded:false});
export function professionCatalog(){return {professions:PROFESSIONS,courses:PROFESSION_COURSES,rules:PROFESSION_RULES};}
