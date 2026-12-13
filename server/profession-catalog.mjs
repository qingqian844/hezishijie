// The four cards and food-course title come from the historical recording.
// Material identities/skill names come from itemList.xml:63-73. No historical
// profession backend, course IDs, duration or economy was recovered.
const footballLessons=title=>Array.from({length:5},(_,index)=>({title:`${title} · 第${index+1}课`,caption:`学习${title}，第 ${index+1} 课`,scene:3,durationMs:8000}));
const foodLessons=[
  ['没有胃口，不想吃饭。',0],['吃饭是维持生命和活力的主要方式。',1],['吃饭，身体才能有活力。',2],['吃饭，才有精力运动哦。',3],['经常不吃饭，就容易生病。',4]
].map(([caption,scene],index)=>({title:`为何要吃饭 · 第${index+1}课`,caption,scene,durationMs:8000}));
const material=(id,name)=>({id,name,quantity:1});
const rows=[
  {id:'football-juggle',professionId:'football',title:'颠球',sourceTitle:'video',prerequisite:null,materials:[material('71000023','丝线'),material('71000024','布料')],lessons:footballLessons('颠球')},
  {id:'football-stop',professionId:'football',title:'停球',sourceTitle:'itemList',prerequisite:'football-juggle',materials:[material('71000025','喇叭'),material('71000026','联票')],lessons:footballLessons('停球')},
  {id:'football-pass',professionId:'football',title:'传球',sourceTitle:'itemList',prerequisite:'football-stop',materials:[material('71000026','联票')],lessons:footballLessons('传球')},
  {id:'football-free-kick',professionId:'football',title:'任意球',sourceTitle:'itemList',prerequisite:'football-pass',materials:[material('71000027','海报'),material('71000028','哨子')],lessons:footballLessons('任意球')},
  {id:'chef-food',professionId:'chef',title:'为何要吃饭',sourceTitle:'video',prerequisite:null,materials:[material('71000030','面团')],lessons:foodLessons}
];
export const PROFESSION_COURSES=Object.freeze(rows.map(row=>Object.freeze({...row,entryCost:0,rewardCoins:27,source:{title:row.sourceTitle,courseIdRecovered:false,rewardCoinsObservedByVideo:row.id==='football-juggle',rewardCoinsPreviewedByVideo:['football-juggle','chef-food'].includes(row.id),entryFeeRecovered:false,rewardFrequencyRecovered:false,video:['football-juggle','chef-food'].includes(row.id)?'1055-l10 learning reward 18+9; 1085-l17 coins+27; 1231-m07 chef reward preview':null},reconstructed:{economy:true,duration:true,lessonStructure:true,rewardMapping:true,freeEntry:true},lessons:Object.freeze(row.lessons.map(Object.freeze)),materials:Object.freeze(row.materials.map(Object.freeze))})));
export const PROFESSIONS=Object.freeze([
  {id:'football',name:'足球小将',artIndex:0,description:'学习足球技能，练习球场上的本领。'},
  {id:'chef',name:'妙手小厨师',artIndex:1,description:'从为何要吃饭开始，学习厨房里的本领。'},
  {id:'gamer',name:'游戏达人',artIndex:2,description:'更多本领等待开放。'},
  {id:'angel',name:'白衣小天使',artIndex:3,description:'更多本领等待开放。'}
].map(row=>Object.freeze({...row,courses:PROFESSION_COURSES.filter(course=>course.professionId===row.id).map(course=>course.id),lockedSlots:4})));
export const PROFESSION_RULES=Object.freeze({reconstructed:true,lessonsPerCourse:5,oneActiveLesson:true,maxMaterialItems:500,cancelKeepsCompletedLessons:true,entryFeeOncePerCourse:false,freeLearning:true,rewardOncePerCourse:true,replayGrantsReward:false,historicalEntryFeesRefunded:false});
export function professionCatalog(){return {professions:PROFESSIONS,courses:PROFESSION_COURSES,rules:PROFESSION_RULES};}
