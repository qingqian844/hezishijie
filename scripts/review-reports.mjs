// Local operator only. Listing does not print any player text or identity.
import {DatabaseSync} from 'node:sqlite';
import {statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

function printable(value){
  return JSON.stringify(value).replace(/[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}

export function reviewReport(filename,command,id,...extra){
  if(!filename||extra.length||!['list','show','close'].includes(command)||
     (command==='list'?id!==undefined:typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))||!statSync(filename).isFile())
    throw Error('用法：node scripts/review-reports.mjs 数据库路径 list | show 编号 | close 编号');
  const db=new DatabaseSync(filename,{readOnly:command!=='close'});
  try{
    if(command==='list'){
      const rows=db.prepare('SELECT id,created_at,evidence IS NOT NULL AS chat FROM player_reports WHERE reviewed_at IS NULL ORDER BY created_at,id LIMIT 100').all();
      return rows.map(r=>[r.id,new Date(r.created_at).toISOString(),r.chat?'聊天记录':'名片'].join(' ')).join('\n')||'暂无待处理举报。';
    }
    const missing='这份举报不存在或已处理。';
    if(command==='close'){
      if(!db.prepare('UPDATE player_reports SET reviewed_at=?,description=NULL,evidence=NULL WHERE id=? AND reviewed_at IS NULL').run(Date.now(),id).changes)
        throw Error(missing);
      return '已处理，已清除说明和附带消息；未自动处罚。';
    }
    const row=db.prepare('SELECT r.*,json_extract(u.profile,\'$.name\') AS name FROM player_reports r JOIN users u ON u.account=r.target WHERE r.id=? AND r.reviewed_at IS NULL').get(id);
    if(!row)throw Error(missing);
    return ['时间：'+new Date(row.created_at).toISOString(),'举报人：'+printable(row.reporter),'对象：'+printable(row.target)+' '+printable(row.name),
      '玩家说明（未经核实）：'+printable(row.description),'服务器投递记录：'+(row.evidence?printable(JSON.parse(row.evidence)):'无')].join('\n');
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(reviewReport(...process.argv.slice(2)));}catch(error){console.error(error.message);process.exitCode=1;}
}
