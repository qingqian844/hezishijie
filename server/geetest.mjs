import {createHmac} from 'node:crypto';
import {ApiError} from './auth.mjs';

const MAX_AGE_MS=10*60*1000,FUTURE_SKEW_MS=60*1000;
const fields=['lot_number','captcha_output','pass_token','gen_time'];
const idPattern=/^[a-f0-9]{32}$/i;
export const captchaRequired=()=>new ApiError(403,'CAPTCHA_REQUIRED','请先完成安全验证');
export const captchaInvalid=()=>new ApiError(403,'CAPTCHA_INVALID','安全验证已失效，请重新验证');
export const captchaUnavailable=()=>new ApiError(503,'CAPTCHA_UNAVAILABLE','安全验证暂时不可用，请稍后重试');

export function requireCaptchaProof(input,now=Date.now()){
  if(input===undefined||input===null)throw captchaRequired();
  if(typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==4||Object.keys(input).some(key=>!fields.includes(key)))throw captchaInvalid();
  const limits={lot_number:32,captcha_output:4096,pass_token:2048,gen_time:10};
  for(const name of fields)if(typeof input[name]!=='string'||!input[name].length||input[name].length>limits[name]||/[\u0000-\u0020\u007f]/.test(input[name]))throw captchaInvalid();
  if(!idPattern.test(input.lot_number)||!/^\d{10}$/.test(input.gen_time))throw captchaInvalid();
  const generated=Number(input.gen_time)*1000;
  if(!Number.isSafeInteger(now)||!Number.isSafeInteger(generated)||generated>now+FUTURE_SKEW_MS||now-generated>MAX_AGE_MS)throw captchaInvalid();
  return Object.fromEntries(fields.map(name=>[name,input[name]]));
}

export const unavailableCaptchaVerifier=Object.freeze({getPublicConfig(){throw captchaUnavailable();},async verify(){throw captchaUnavailable();},close(){}});

export function createGeetestVerifier({captchaId,captchaKey,fetchImpl=globalThis.fetch,now=Date.now,timeoutMs=5000,maxConcurrent=8,maxEntries=10000,maxResponseBytes=16384}={}){
  for(const [name,value,max]of [['timeoutMs',timeoutMs,30000],['maxConcurrent',maxConcurrent,32],['maxEntries',maxEntries,10000],['maxResponseBytes',maxResponseBytes,65536]])if(!Number.isSafeInteger(value)||value<1||value>max)throw new TypeError('Invalid captcha limit: '+name);
  const configured=typeof captchaId==='string'&&idPattern.test(captchaId)&&typeof captchaKey==='string'&&captchaKey.length>=1&&captchaKey.length<=256&&!/[\u0000-\u0020\u007f]/.test(captchaKey)&&typeof fetchImpl==='function';
  const lots=new Map(),controllers=new Set();let active=0,closed=false;
  function getPublicConfig(){if(!configured||closed)throw captchaUnavailable();return {provider:'geetest-v4',captchaId,required:true};}
  async function readResponse(response,signal){
    if(!response||response.status!==200||!response.body||typeof response.body.getReader!=='function')throw captchaUnavailable();
    const declared=response.headers?.get('content-length');
    if(declared!==null&&declared!==undefined&&(!/^\d+$/.test(declared)||Number(declared)>maxResponseBytes))throw captchaUnavailable();
    const reader=response.body.getReader(),chunks=[];let length=0;
    const cancel=()=>{void reader.cancel().catch(()=>{});};signal.addEventListener('abort',cancel,{once:true});
    try{
      while(true){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>maxResponseBytes){cancel();throw captchaUnavailable();}chunks.push(Buffer.from(part.value));}
    }finally{signal.removeEventListener('abort',cancel);reader.releaseLock();}
    let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw captchaUnavailable();}
    if(!value||typeof value!=='object'||Array.isArray(value)||value.status!=='success')throw captchaUnavailable();
    if(value.result==='fail')throw captchaInvalid();
    if(value.result!=='success')throw captchaUnavailable();
    return value;
  }
  async function verify(input,{signal}={}){
    const proof=requireCaptchaProof(input,now());getPublicConfig();
    if(signal?.aborted)throw captchaUnavailable();
    const time=now();for(const [lot,row]of lots)if(row.state==='used'&&row.until<time)lots.delete(lot);
    const lotKey=proof.lot_number.toLowerCase();
    if(lots.has(lotKey))throw captchaInvalid();
    if(active>=maxConcurrent||lots.size>=maxEntries)throw captchaUnavailable();
    lots.set(lotKey,{state:'pending'});active++;
    const controller=new AbortController();controllers.add(controller);let accepted=false,timer;
    const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});
    let rejectAbort;const aborted=new Promise((_,reject)=>{rejectAbort=()=>reject(captchaUnavailable());controller.signal.addEventListener('abort',rejectAbort,{once:true});});
    timer=setTimeout(abort,timeoutMs);timer.unref?.();
    try{
      const url=new URL('https://gcaptcha4.geetest.com/validate');url.searchParams.set('captcha_id',captchaId);
      const body=new URLSearchParams({...proof,sign_token:createHmac('sha256',captchaKey).update(proof.lot_number).digest('hex')}).toString();
      const work=(async()=>{
        const response=await fetchImpl(url,{method:'POST',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
        const result=await readResponse(response,controller.signal);
        if(result.captcha_args?.lot_number!==undefined&&result.captcha_args.lot_number!==proof.lot_number)throw captchaInvalid();
        return true;
      })();
      await Promise.race([work,aborted]);if(controller.signal.aborted)throw captchaUnavailable();
      lots.set(lotKey,{state:'used',until:Number(proof.gen_time)*1000+MAX_AGE_MS});accepted=true;return true;
    }catch(error){if(error instanceof ApiError&&['CAPTCHA_INVALID','CAPTCHA_UNAVAILABLE'].includes(error.code))throw error;throw captchaUnavailable();}
    finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',rejectAbort);controller.abort();controllers.delete(controller);active--;if(!accepted)lots.delete(lotKey);}
  }
  return {getPublicConfig,verify,close(){closed=true;for(const controller of controllers)controller.abort();lots.clear();}};
}
