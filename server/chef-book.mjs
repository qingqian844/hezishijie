import {ApiError} from './auth.mjs';

// 盒报 98（2012-12-21）列出技能和勋章的对应关系。下列练习、步骤与编号为本机安排。
// 原有厨师课程按步数发材料。宝典独立记四项，既不占课时，也不以旧课进度代替实操。
const lessons=[
  ['diet','不偏食','不偏食',['rice','fish','greens']],
  ['wash','洗碗','洗碗高手',['scrape','rinse','scrub','flush','dry']],
  ['cut','切菜','小李飞刀',['1','2','3','4']],
  ['grain','五谷杂粮','五谷丰登',['rice','millet','wheat','bean','corn']]
];
export const chefMedals=lessons.map(([skill,title,name])=>({
  id:'chef-'+skill,name:name+'勋章',rule:'食神奶奶宝典 · 完成「'+title+'」。',source:'chefBook',skill
}));

export function readChefBook(db,account){
  const rows=db.prepare('SELECT skill FROM chef_book WHERE account=?').all(account);
  return {completed:lessons.map(([id])=>id).filter(id=>rows.some(row=>row.skill===id))};
}

export function chefPractice(db,account,body,time){
  const {skill,steps}=body,expected=lessons.find(([id])=>id===skill)?.[3];
  // 掌握后重做也要核对整份答案。要求每个目标恰好一次，洗碗另核先后次序。
  if(!expected||!Array.isArray(steps)||steps.length!==expected.length||
     Object.keys(steps).length!==expected.length||
     !expected.every((value,i)=>skill==='wash'?steps[i]===value:steps.includes(value)))
    throw new ApiError(400,'CHEF_PRACTICE','请按宝典提示完成这一项练习。');
  const result=db.prepare(`INSERT INTO chef_book(account,skill,learned_at) VALUES(?,?,?)
    ON CONFLICT(account,skill) DO NOTHING`).run(account,skill,time);
  const replayed=result.changes===0;
  return {replayed,message:replayed?'这项本领已经学会啦。':'本领学会啦！到荣誉墙领取勋章吧。'};
}
