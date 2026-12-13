import {existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {emitKeypressEvents} from 'node:readline';
import {createStore} from './store.mjs';
import {hashPassword,requireAccount,requirePassword} from './auth.mjs';

const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const usage='用法：node server/reset-password.mjs --account 数字账号 [--data-file 数据库路径]\n密码仅通过隐藏终端提示或标准输入的一行读取，不接受命令参数或环境变量。\n';
export function readHidden(prompt,input=process.stdin,output=process.stderr){
  return new Promise((resolve,reject)=>{
    let value='';const wasRaw=Boolean(input.isRaw);emitKeypressEvents(input);output.write(prompt);input.setRawMode(true);input.resume();
    function finish(error){input.off('keypress',key);input.setRawMode(wasRaw);input.pause();output.write('\n');error?reject(error):resolve(value);}
    function key(text,event={}){
      if(event.ctrl&&(event.name==='c'||event.name==='d'))return finish(Error('已取消密码重置'));
      if(event.name==='return'||event.name==='enter')return finish();
      if(event.name==='backspace'){value=Array.from(value).slice(0,-1).join('');return;}
      if(!event.ctrl&&!event.meta&&text&&!/[\u0000-\u001f\u007f]/.test(text)){if(Array.from(value+text).length>1024)return finish(Error('密码输入过长'));value+=text;}
    }
    input.on('keypress',key);
  });
}
async function readStdin(input){
  const chunks=[];let length=0;
  for await(const chunk of input){length+=Buffer.byteLength(chunk);if(length>1024)throw Error('密码输入过长');chunks.push(Buffer.from(chunk));}
  const password=Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/,'');
  if(/[\r\n]/.test(password))throw Error('标准输入必须只包含一行密码');return password;
}
export async function resetPasswordCli(args=process.argv.slice(2),{input=process.stdin,output=process.stdout,errorOutput=process.stderr}={}){
  let account,filename=process.env.DATA_FILE||resolve(project,'data/world.sqlite');
  for(let i=0;i<args.length;i++){
    if(args[i]==='--account'&&account===undefined&&args[i+1])account=args[++i];
    else if(args[i]==='--data-file'&&args[i+1])filename=args[++i];
    else if(args.length===1&&['--help','-h'].includes(args[i])){output.write(usage);return;}
    else throw Error(usage.trim());
  }
  requireAccount(account);if(!existsSync(filename))throw Error('数据库文件不存在，请检查 DATA_FILE 或 --data-file');
  const store=createStore({filename});
  try{
    if(!store.getProfile(account))throw Error('账号不存在，未修改数据库');
    let password;
    if(input.isTTY&&typeof input.setRawMode==='function'){
      password=await readHidden('新密码（隐藏输入）：',input,errorOutput);requirePassword(password);
      const confirmation=await readHidden('再次输入新密码：',input,errorOutput);if(password!==confirmation)throw Error('两次输入的密码不一致，未修改数据库');
    }else password=await readStdin(input);
    requirePassword(password);const result=store.resetPassword(account,await hashPassword(password));password=undefined;
    output.write(`账号 ${result.account} 密码已重置，已撤销 ${result.revokedSessions} 个会话。\n`);
    return result;
  }finally{store.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))resetPasswordCli().catch(error=>{process.stderr.write(error.message+'\n');process.exitCode=1;});
