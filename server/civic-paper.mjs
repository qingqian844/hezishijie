// 2012-05-08 7k7k 170469 records a test at the town hall copy machine.
// These are new questions about the local game. Only the server grades them.
// No real name, date of birth or document information belongs in the paper.
const sets=[
  [
    ['在地图上点哪里可以换站？',['盒子书屋','中央车站','包子铺'],1,'换站要到中央车站。'],
    ['在哪儿可以用元素合成成长剂？',['魔法树屋','摩根银行','包子铺'],0,'魔法树屋的合成台能配成长剂。'],
    ['刚打印的盒子身份证在哪里查看？',['好友的小屋','赛车仓库','公民背包'],2,'公民背包的普通道具页会保管证件。']
  ],[
    ['盒子身份证的签发地点是哪里？',['议事厅','湿地','咖啡馆'],0,'巴拉布城东的议事厅里有身份证复印机。'],
    ['想把盒币存起来，可以去哪里？',['魔法树屋','赛车场','摩根银行'],2,'摩根银行可以办存款和取款。'],
    ['进画室前要先到哪里？',['赛车仓库','盒子书屋','金字塔'],1,'从巴拉布城东进盒子书屋，再进画室。']
  ],[
    ['包一笼师傅在哪儿招呼客人？',['图书角','议事厅','包子铺'],2,'包一笼在包子铺等大家来接包子。'],
    ['本机角色的盒龄每过多少小时长一岁？',['一小时','十小时','一百小时'],1,'每累计十小时盒龄增长一岁。'],
    ['能参加这场考试的最低盒龄是几岁？',['十六岁','六岁','十二岁'],0,'领证看游戏中的盒龄，满十六岁就能来。']
  ]
];

const questions=attempt=>sets[(attempt-1)%sets.length];

export function civicDesk(one,account,age,hasCard){
  const row=one('SELECT attempt,picks,submitted_at FROM citizen_papers WHERE account=?',account);
  const issued=hasCard||age.issuedAt!==null;
  const number=row?.attempt||0;
  const review=row?questions(number).map(([prompt,choices,answer,note],i)=>{
    const pick=Number(row.picks[i]);
    return {prompt,chosen:choices[pick],right:pick===answer,note};
  }):[];
  const score=review.filter(q=>q.right).length;
  const passed=score===3;
  const state=issued?'issued':age.level<16?'young':passed?'passed':'ready';
  const attempt=state==='ready'?number+1:number;
  return {state,attempt,last:row?{attempt:number,at:row.submitted_at,score,review}:null,
    questions:state==='ready'?questions(attempt).map(([prompt,choices])=>({prompt,choices:[...choices]})):[]};
}

export function gradeCivicPaper(run,account,attempt,picks,at){
  const score=questions(attempt).filter((q,i)=>Number(picks[i])===q[2]).length;
  run(`INSERT INTO citizen_papers(account,attempt,picks,submitted_at) VALUES(?,?,?,?)
    ON CONFLICT(account) DO UPDATE SET attempt=excluded.attempt,
      picks=excluded.picks,submitted_at=excluded.submitted_at`,account,attempt,picks,at);
  return score;
}
