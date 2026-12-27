// 主持人本机评审。预览仅写入站点目录外的新 SVG，不添加后台接口或公开预览链接。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {resolve,dirname,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {summerDesignRound,designId} from '../server/summer-design.mjs';
import {previewSvg} from './review-studio.mjs';

const usage='请指定本机存档。list 查待审，preview 稿号 新文件.svg 看画，approve 稿号 通过，reject 稿号 退回。';
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const writing=cmd=>cmd==='approve'||cmd==='reject';

export function reviewSummerStore(db,cmd,args=[],clock=Date.now){
  check(['list','preview','approve','reject'].includes(cmd)&&Array.isArray(args)&&
    (cmd==='list'?args.length===0:args.length===1&&designId(args[0])),usage);
  check(!db.isTransaction,'请等本机存档完成当前操作。');
  check(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='summer_design_entries'").get(),
    '此存档还没有清凉夏天交通工具设计赛。');
  db.exec(writing(cmd)?'BEGIN IMMEDIATE':'BEGIN');
  try{
    const at=clock();
    check(Number.isSafeInteger(at)&&at>=0,'请核对本机时间。');
    let result;
    if(cmd==='list'){
      result=db.prepare(`SELECT id,period,submitted FROM summer_design_entries
        WHERE state='pending' ORDER BY period DESC,submitted,id`).all()
        .map(row=>({...row,closed:at>=summerDesignRound(row.period).end}));
    }else{
      const [id]=args;
      const row=db.prepare(`SELECT period,submitted,state,content FROM summer_design_entries
        WHERE id=? AND state IN ('pending','approved')`).get(id);
      check(row,'稿件已被撤回、退回或不存在。');
      const svg=previewSvg(JSON.parse(row.content));
      if(cmd==='preview')result=svg;
      else{
        const {period,voteAt,end}=summerDesignRound(row.period);
        check(row.state==='pending','这幅画已评过。');
        check(row.period===period&&row.submitted>=period&&row.submitted<voteAt&&at>=row.submitted,
          '请核对稿件日期及本机时钟。');
        check(at<end,'8 月 15 日已公布结果，不能再改入围名单。');
        const state=cmd==='approve'?'approved':'rejected';
        const change=db.prepare(`UPDATE summer_design_entries SET state=?,reviewed=?,content=?
          WHERE id=? AND state='pending'`).run(state,at,state==='approved'?row.content:null,id);
        check(change.changes===1,'画稿有变化，请重查。');
        result={period,id,state,at};
      }
    }
    db.exec('COMMIT');
    return result;
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }
}

export function reviewSummer(filename,cmd,args=[],clock=Date.now){
  check(filename&&statSync(filename).isFile(),usage);
  const output=args[1];
  if(cmd==='preview'){
    check(args.length===2&&typeof output==='string'&&extname(output).toLowerCase()==='.svg'&&
      !realpathSync(dirname(resolve(output))).split(/[\\/]/).some(p=>['public','dist'].includes(p.toLowerCase())),
      '请在站点目录外指定新的 .svg 文件。');
  }
  const db=new DatabaseSync(filename,{readOnly:!writing(cmd),timeout:5000});
  try{
    const value=reviewSummerStore(db,cmd,cmd==='preview'?[args[0]]:args,clock);
    if(cmd!=='preview')return value;
    writeFileSync(output,value,{flag:'wx',mode:0o600});
    return '已生成本机预览，请勿外传。请核对夏日交通工具主题，退回违规、冒名、签名或联系方式等可辨识身份的画稿。';
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [file,cmd,...args]=process.argv.slice(2);
    console.log(JSON.stringify(reviewSummer(file,cmd,args),null,2));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
