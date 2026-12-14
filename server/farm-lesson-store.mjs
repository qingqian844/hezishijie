import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {addLessonSupply} from './farm-supply-store.mjs';
import {FARM_SUPPLY_RULES} from './farm-supply-catalog.mjs';

// Episode 1, 32:03, 32:41, 33:15 and the two real drawers at 35:55 / 36:07.
// Only these grants are real. Teaching coins, plots, XP and orders never enter
// the ordinary sale, planting or delivery pipelines.
const courses=new Map([
  ['sow',{steps:['market','buy','plant','finish'],seedId:'22000016',seeds:6,tool:'speed',count:3}],
  ['harvest',{steps:['harvest','produce','sell','finish'],seedId:'22000017',seeds:6,tool:'speed',count:3}],
  ['delivery',{steps:['truck','merchant','sell','finish'],seedId:'22000026',seeds:5,tool:'food',count:1}]
]);
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const badRecord=()=>fail(409,'FARM_LESSON_RECORD','农场教程记录暂时无法核对');
const where="action='lessonStep'";

export function createFarmLessons({db,run,addSeeds}){
  // A completed step is its own idempotency key. A lost reply or double tap
  // after restart must return the same receipt even if the player used the jar.
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_lesson_step_v1
    ON farm_receipts(actor,json_extract(detail,'$.courseId'),json_extract(detail,'$.step')) WHERE ${where}`);
  const lookup=db.prepare(`SELECT id,owner,detail FROM farm_receipts WHERE actor=? AND ${where}`);
  function history(account){
    const records=new Map();
    for(const row of lookup.all(account)){
      const detail=JSON.parse(row.detail),rule=courses.get(detail?.courseId);
      if(row.owner!==account||!rule?.steps.includes(detail.step))badRecord();
      records.set(detail.courseId+':'+detail.step,{receiptId:row.id,lesson:detail});
    }
    for(const [id,rule]of courses){
      let gap=false;
      for(const step of rule.steps){
        if(!records.has(id+':'+step))gap=true;
        else if(gap)badRecord();
      }
    }
    return records;
  }
  // The old level-five trial already included these tools. Treat the course
  // doses as early access to that allotment, regardless of claim order. Never
  // infer past grants from current stock (it may have been spent or bought).
  function trialLeft(account){
    const left={...FARM_SUPPLY_RULES.trial},records=history(account);
    for(const [id,rule]of courses){
      const done=records.get(id+':finish');if(!done)continue;
      const given=done.lesson.toolCount;
      if(![0,rule.count].includes(given)||given>left[rule.tool])badRecord();
      left[rule.tool]-=given;
      if(!left[rule.tool])delete left[rule.tool];
    }
    return left;
  }
  function view(account){
    const records=history(account);
    return Object.fromEntries([...courses].map(([id,rule])=>{
      const receipt=records.get(id+':finish');
      return [id,{next:rule.steps.find(step=>!records.has(id+':'+step))??null,
        completed:!!receipt,toolCount:receipt?.lesson.toolCount??0,receiptId:receipt?.receiptId??null}];
    }));
  }
  function advance(profile,data,{courseId,step},time){
    const {account}=profile;
    if(profile.scene!=='farm'||profile.visitOwner&&profile.visitOwner!==account)
      fail(403,'FARM_LESSON_SCENE','请回到自己的农场学习');
    const rule=courses.get(courseId),index=rule?.steps.indexOf(step)??-1;
    if(index<0)fail(400,'FARM_LESSON_ACTION','请选择有效的农场教程步骤');
    const records=history(account),prior=records.get(courseId+':'+step);
    if(prior)return {...prior,replayed:true};
    if(index>0&&!records.has(courseId+':'+rule.steps[index-1]))
      fail(409,'FARM_LESSON_ORDER','请按灰灰的提示完成上一项操作');
    const lesson={courseId,step};
    if(step==='finish'){
      addSeeds(data,{id:rule.seedId,quantity:rule.seeds});
      const toolCount=addLessonSupply(data,rule.tool,rule.count);
      Object.assign(lesson,{seedId:rule.seedId,seedCount:rule.seeds,toolId:rule.tool,toolCount});
    }
    const receiptId=randomUUID();
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,'lessonStep',0,JSON.stringify(lesson),time);
    return {receiptId,lesson,replayed:false};
  }
  return {advance,view,trialLeft};
}
