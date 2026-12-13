import {start} from './server/index.mjs';
import {spawn} from 'node:child_process';
const game=await start();
if(process.argv.includes('--open')&&process.platform==='win32'){const address=game.server.address();spawn('explorer.exe',['http://127.0.0.1:'+address.port+'/legacy/login.html'],{detached:true,stdio:'ignore',windowsHide:true}).unref();}
