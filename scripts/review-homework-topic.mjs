import {pathToFileURL} from 'node:url';
import {reviewWriting} from './review-writing.mjs';

export function reviewHomework(...args){return reviewWriting('homework',...args);}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length>6)throw Error('参数过多。');
  console.log(reviewHomework(...process.argv.slice(2)));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
