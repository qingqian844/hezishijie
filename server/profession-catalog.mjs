import {PRACTICE_COURSES} from './profession-practice.mjs';

// Episode 1 17:36–18:28 and 19:30–20:31 show progress *and* receipts.
// Durations, unfilmed lessons, repeated material drops and the sixth kick
// are local choices. Rewatch never uses the reward endpoint.
// First four skills: recording + itemList.xml:63–68. Other skill names:
// 5068.com/webgame/hzsj/news/120763.html. The order after free kicks is local.
// These are our own short coaching sequences, NOT the missing historic films.
const footballPractice={
  '停球':[
    ['cushion','脚内侧停球','脚内侧停球：让脚内侧对着来球，轻轻往回收，把球留在身前的圆圈里。'],
    ['sole','脚底停球','脚底停球：看准滚来的球，用脚底轻轻压住，再把球推到身前。'],
    ['outside','向外领球','向外领球：脚外侧接球，顺着来球的力量把球领到身体外侧。'],
    ['bounce','停反弹球','停反弹球：观察落点，在球刚弹起时顺势收脚，别让它弹得太远。'],
    ['turn','停球转身','停球转身：先看下一步要去的方向，把球停到身侧，再转身追上它。']
  ],
  '传球':[
    ['ground','地滚球','地滚球：先看队友，支撑脚朝向目标。用脚内侧把球贴着草地送出去。'],
    ['return','迎球回传','迎球回传：队友把球传过来时迎上去，接稳后把球送回队友脚下。'],
    ['lead','提前量','提前量：队友正在跑动，把球传到他前面的空地，让他赶到时正好接球。'],
    ['relay','连续传递','连续传递：第一位队友接球后转向下一位，三个小盒子合作把球送到边路。'],
    ['wall','撞墙配合','撞墙配合：传完球别站着等，向前跑几步，在空当接住队友的回传。']
  ],
  '任意球':[
    ['near','近角推射','近角推射：瞄准球门近端的圆圈，用脚内侧把静止的球送到门柱旁边。'],
    ['far','远角射门','远角射门：换个角度，支撑脚指向远端，观察球进入球门的位置。'],
    ['lift','越过人墙','越过人墙：看准空当，踢球的下部。球先升高，越过人墙后再落进球门。'],
    ['curl','绕开人墙','绕开人墙：让球带着旋转绕过人墙，朝球门一侧弯过去。'],
    ['set','短传配合','短传配合：一名队员把球拨向侧面，另一名队员跟上，把球送向球门。']
  ],
  '带球':[
    ['touch','短步跟球','红鞋轻轻拨球，球每滚过一小段，小盒子就跟上去。看球和鞋之间的距离。'],
    ['weave','绕过路标','三个路标排成一行。沿亮点从路标两侧交替通过，最后把球带回中路。'],
    ['pause','走走停停','前面的伙伴正在通过，先把球停在脚边。等路线让开了，再沿原方向往前。'],
    ['cut','带球变向','观察浅色的路线：小盒子先沿边路前进，到了标志筒旁突然向中间变向。'],
    ['burst','空当加速','从两只标志筒之间穿过，前面有空当。看看球滚出的距离和追球的速度有什么变化。']
  ],
  '铲球':[
    ['read','看准球路','在盒子球场看一次拦截。认准球滚向的空位，弹簧压低，红鞋伸出，皮球改变方向。'],
    ['angle','斜线断球','皮球从斜前方滚来。小盒子沿另一条斜线靠近，在两条线交会的地方截住皮球。'],
    ['sweep','拦出边线','这次对面的球滚得很快。小盒子拦到球后，球沿斜线滚向下方的边界。'],
    ['keep','断球留下','看看这次的落点。小盒子只把皮球拨开一点，等弹簧弹回原位，球还在身边。'],
    ['outlet','断球后出球','拦下右侧滚来的球，起身看看伙伴的位置。线路空了，把球转移到左边队友的脚下。']
  ],
  '头球':[
    ['float','空中来球','观察盒子头顶和皮球相遇的时刻。影子沿着草地移动，空中的球却画出一道弧线。'],
    ['nod','顶向地面','小盒子向前点头，皮球从空中落向地面，弹起一小段，又落在圆圈里。'],
    ['layoff','头球摆渡','左边的队友送来高球。小盒子在半空中把球转给另一位队友，不让它在中途落地。'],
    ['spring','弹簧争顶','这次的球更高了。底座下沉，弹簧一跳，皮球从额头上方弹过去。注意脚下的影子。'],
    ['glance','头球破门','从边路传来的球飞到小盒子面前。方向一变，越过守门员，落进球门的远端。']
  ],
  '射门':[
    ['roll','迎球推射','球从左边滚过来。小盒子迎上来，趁球还在滚动，把它推向空出来的近角。'],
    ['cross','斜线射门','先往边路带几步，再从斜线把球送到远门柱。盯着圆圈，看看球最后落在哪里。'],
    ['chip','巧妙挑射','守门员离开了球门。皮球先升起，在最高处越过守门员，又落进身后的球网。'],
    ['volley','凌空射门','队友的传球从空中落下。小盒子等球降到红鞋旁边，趁它还没有落地就射向球门。'],
    ['follow','跟进补射','第一脚射门被守门员挡回。小盒子追上反弹的皮球，换一个方向，第二次射进空当。']
  ]
};
const footballLessons=title=>footballPractice[title].map(([drill,name,caption])=>({
  drill,title:name,caption,durationMs:8000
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
// E1 20:31 shows the locked second title, not the classes behind it.
// itemList.xml:70–73 identifies the materials by step only. The exercises
// below are local. The last menu points to the playable kitchen, not a
// second food stock: answers never change lesson progress or food balances.
const kitchenPractice=[
  ['nutrition','营养从哪里来',30,[
    ['麦田里，哪一种能磨成面粉？','小麦','苹果','鲫鱼','小麦磨成面粉，就能和面了。'],
    ['掰开黄外衣，里面弯弯软软的？','香蕉','玉米','吐司','香蕉藏在果皮里，切片就是水果配料。'],
    ['谁在水里游，能给餐桌添一道鱼菜？','鲫鱼','番茄','玉米','这条鲫鱼是鱼类，苹果和香蕉是水果。'],
    ['给沙拉加一种红色的果实吧！','番茄','香蕉','小麦','番茄切成小块，可以和玉米搭配。'],
    ['面包、水果都有了，再挑一条鱼！','鲫鱼','苹果','吐司','谷物、水果和鱼，餐盘里有三类食物了。']
  ]],
  ['season','调味罐的秘密',31,[
    ['哪一种调料是一粒粒白色的小晶体？','盐','香油','鲫鱼','把盐放进白色的小罐，别和油瓶弄混。'],
    ['想要一滴香味，拿哪个小瓶？','香油','面团','盐','金黄的香油能滴出来，盐是颗粒。'],
    ['找一种酸酸甜甜的红果，打成酱。','番茄','盐','小麦','番茄可以做成番茄酱，配上好薯条。'],
    ['小盒子要咸味面包，指指调料吧！','盐','鲫鱼','苹果','咸味来自盐，调味只需一点点。'],
    ['想给水果泥添甜味，选谁？','香蕉','香油','盐','熟香蕉本身就有甜味。']
  ]],
  ['bakery','小小面包房',31,[
    ['和好面了，案板上是哪一团？','面团','吐司','小麦','面粉和水揉在一起，变成了面团。'],
    ['面包师把面包切片了，请装盘！','吐司','面团','小麦','切成片的吐司正适合做三明治。'],
    ['要一份咸口的小卷，找出咸味调料。','盐','橙子','苹果','面团配一点盐，卷起来就是咸味小卷。'],
    ['果派缺馅啦，找红皮带果核的水果。','苹果','小麦','香油','苹果切丁，可以包进果派。'],
    ['哪一种成品把馅夹在圆面包中间？','米当老','下气可乐','上好薯条','米当老是快餐对对碰里的夹心汉堡。']
  ]],
  ['pantry','食材分分类',null,[
    ['把长着穗的粮食送进谷仓。','小麦','香蕉','香油','麦穗里的麦粒可以磨粉。'],
    ['水果篮里还缺一个橙色的果子。','橙子','玉米','面团','剥开橙皮，里面是一瓣一瓣的。'],
    ['把水产放到蓝色柜台。','鲫鱼','啃得鸭','爆爆鸡翅','鲫鱼住在淡水里，另外两样是禽类。'],
    ['两种调料里混进了一样主食，挑出来。','吐司','盐','香油','吐司放面包篮，油和盐放调料架。'],
    ['饮料柜空了，找出要放进去的罐子。','下气可乐','米当老','上好薯条','咖啡馆二楼的快餐对对碰能收集下气可乐。']
  ]],
  ['oil','芝麻香油',32,[
    ['芝麻榨出来的油装在哪儿？','香油','盐','面团','小瓶子里是芝麻香油。'],
    ['往凉菜里滴两滴，哪样能流动？','香油','玉米','盐','金黄的油滴会顺着瓶口流下来。'],
    ['小厨师说油瓶旁边少了咸味罐。','盐','香油','苹果','把盐和香油分开放，拿取更方便。'],
    ['拌面还差面条，先从哪样擀起？','面团','玉米','香油','面团擀成薄片再切条，就有面条了。'],
    ['香油面摆好了，再来一抹红色！','番茄','香蕉','小麦','金黄的面和红番茄配在一起真好看。']
  ]],
  ['salad','凉菜拼盘',32,[
    ['挑出能一粒一粒剥下来的黄棒子。','玉米','橙子','苹果','玉米粒像一颗颗小金豆。'],
    ['小盘里要铺一圈红色的蔬菜片。','番茄','吐司','小麦','番茄切片，绕着盘边摆一圈。'],
    ['盘里已经有咸味，要加香味不加盐。','香油','盐','面团','点几滴香油，凉拌菜就香了。'],
    ['想给水果拼盘加几瓣多汁的果肉。','橙子','玉米','鲫鱼','橙子可以一瓣一瓣分开摆。'],
    ['拼盘中间缺一串弯月形的水果。','香蕉','番茄','香油','香蕉切成小圆片，像一排小纽扣。']
  ]],
  ['fish','认识鲫鱼',33,[
    ['谁的身上有一片片鱼鳞？','鲫鱼','玉米','啃得鸭','鲫鱼的鳞片一层搭一层，像小瓦片。'],
    ['靠鱼鳍转弯的是哪一位？','鲫鱼','爆爆鸡翅','苹果','鲫鱼游动时，会用鱼鳍掌握方向。'],
    ['为鱼汤配一种红色的汤底。','番茄','小麦','香蕉','红番茄切块，给汤添上红色。'],
    ['认出鱼汤旁边的小小咸味罐。','盐','面团','香油','白色晶体是盐，金黄的液体是香油。'],
    ['鱼汤旁边还要配一片面包。','吐司','上好薯条','小麦','鱼汤、吐司，一汤一份主食。']
  ]],
  ['menu','小厨师开餐啦',33,[
    ['先上鱼菜，客人点的不是鸡也不是鸭。','鲫鱼','爆爆鸡翅','啃得鸭','鲫鱼上桌！学完这一步也能收到鲫鱼材料。'],
    ['四宝盘盘缺一罐饮料，去哪一格找？','下气可乐','上好薯条','米当老','到咖啡馆二楼玩快餐对对碰，收好食材。'],
    ['哪样是五宝盒盒比四宝盘盘多的食材？','爆爆鸡翅','米当老','上好薯条','五宝盒盒多了爆爆鸡翅，在农舍加工。'],
    ['装四宝盘盘，鸡翅、香油和薯条选哪个？','上好薯条','爆爆鸡翅','香油','四宝是啃得鸭、米当老、下气可乐、上好薯条。'],
    ['最后一单：把快餐里的鸭子送到窗口！','啃得鸭','爆爆鸡翅','鲫鱼','集齐食材去农舍加工，成品送到潜水客栈。']
  ]]
];
const ingredients={30:'面团',31:'盐',32:'香油',33:'鲫鱼'};
const chefCourses=kitchenPractice.map(([id,title,item,cards],i)=>({
  id:'chef-'+id,professionId:'chef',title,sourceTitle:i===0?'video':'local',
  prerequisite:i?'chef-'+kitchenPractice[i-1][0]:'chef-food',
  materials:item?[material('710000'+item,ingredients[item])]:[],
  lessons:cards.map(([title,answer,left,right,caption],k)=>{
    const choices=[left,right];
    choices.splice((i*2+[1,2,0,2,1][k])%3,0,answer);
    return {title,answer,choices:Object.freeze(choices),caption,durationMs:8000};
  })
}));
const rows=[
  {id:'football-juggle',professionId:'football',title:'颠球',sourceTitle:'video',prerequisite:null,
    materials:[material('71000023','丝线'),material('71000024','布料')],lessons:juggleLessons,
    video:'01 17:36–18:28: 6 divisions, 5 successive receipts',stars:1},
  {id:'football-stop',professionId:'football',title:'停球',sourceTitle:'itemList',prerequisite:'football-juggle',materials:[material('71000023','丝线'),material('71000024','布料'),material('71000025','喇叭'),material('71000026','联票')],lessons:footballLessons('停球')},
  {id:'football-pass',professionId:'football',title:'传球',sourceTitle:'itemList',prerequisite:'football-stop',materials:[material('71000026','联票')],lessons:footballLessons('传球')},
  {id:'football-free-kick',professionId:'football',title:'任意球',sourceTitle:'itemList',prerequisite:'football-pass',materials:[material('71000027','海报'),material('71000028','哨子')],lessons:footballLessons('任意球')},
  ...[['dribble','带球','free-kick'],['tackle','铲球','dribble'],['header','头球','tackle'],['shoot','射门','header']]
    .map(([key,title,prior])=>({id:'football-'+key,professionId:'football',title,sourceTitle:'announcement',
      prerequisite:'football-'+prior,materials:[],lessons:footballLessons(title)})),
  {id:'chef-food',professionId:'chef',title:'为何要吃饭',sourceTitle:'video',prerequisite:null,
    materials:[material('71000030','面团')],lessons:foodLessons,
    video:'01 19:30–20:31: 5 lessons per star, 15 honor and 27 coins at each step',stars:2},
  ...chefCourses,
  ...PRACTICE_COURSES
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
    reconstructed:{drills:!!row.lessons[0].drill,choices:!!row.lessons[0].choices,economy:true,duration:true,lessonStructure:true,rewardMapping:true,freeEntry:true},
    lessons,materials:Object.freeze(row.materials.map(Object.freeze))});
}));
export const PROFESSIONS=Object.freeze([
  {id:'football',name:'足球小将',artIndex:0,description:'从古代的“蹴鞠”说到今天的足球，想成为球场上的追风少年吗？先跟着小盒子练习颠球吧！'},
  {id:'chef',name:'妙手小厨师',artIndex:1,description:'赶快学习健康饮食，成为厨房里的行家里手吧！'},
  {id:'gamer',name:'游戏达人',artIndex:2,description:'本地实习 · 看棋局、推箱子、巧算 24 点。每步解开五道题，向游戏达人进发！'},
  {id:'angel',name:'白衣小天使',artIndex:3,description:'本地实习 · 认识精灵，整理小药箱，学会去四座殿堂救援米诺。实习不消耗精灵和药品。'},
  {id:'racer',name:'小赛车手',artIndex:4,description:'本地实习 · 跟着跑跑认装备，安排训练，学会拉力赛和好友赛车。不消耗车库资源。'}
].map(row=>Object.freeze({...row,courses:Object.freeze(PROFESSION_COURSES.filter(course=>course.professionId===row.id).map(course=>course.id)),lockedSlots:4})));
// Names and numbers: config.xml, 10315–10319. Course milestones, not
// historical shop prices, are local (no confirmed purchase contract).
export const PROFESSION_HATS=Object.freeze([
  {id:'10315',name:'探戈12',courseId:'football-juggle'},
  {id:'10316',name:'巴萨队服',courseId:'football-pass'},
  {id:'10317',name:'飞火流星',courseId:'football-free-kick'},
  {id:'10318',name:'小帮工',courseId:'chef-food'},
  {id:'10319',name:'小小厨师帽',courseId:'chef-menu'}
].map(Object.freeze));
export const PROFESSION_RULES=Object.freeze({reconstructed:true,oneActiveLesson:true,maxMaterialItems:500,
  vitality:Object.freeze({max:20,perLesson:1,recoveryMs:180000,dayOffsetHours:8,localRefillPrice:1}),
  hats:Object.freeze({reconstructed:true,explicitClaim:true,oncePerAccount:true,tradeable:false,free:true}),
  cancelKeepsCompletedLessons:true,entryFeeOncePerCourse:false,freeLearning:true,
  practice:Object.freeze({requiresChoice:true,autoFinish:false,firstMasteryOnly:true}),
  rewardOncePerCourse:false,rewardOncePerStep:true,replayGrantsReward:false,historicalEntryFeesRefunded:false});
export function professionCatalog(){return {professions:PROFESSIONS,courses:PROFESSION_COURSES,hats:PROFESSION_HATS,rules:PROFESSION_RULES};}
