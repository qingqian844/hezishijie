import {createHash} from 'node:crypto';

// The XML and Shell prove sending a letter. These bounds and the HTTP/storage
// protocol are versioned local reconstruction, not recovered original rules.
export const POSTAL_VERSION='local-postal-letter-v1';
export const POSTAL_RULES=Object.freeze({maxTextLength:500,perMinute:5,perDay:100,maxPageSize:20,minuteWindowMs:60000,dayOffsetMinutes:480,dayTimeZone:'Asia/Shanghai',reconstructed:true,attachments:false});
export const POSTAL_TASK_POLICY=Object.freeze({missionId:'1027',stepIndex:1,scene:'mail',event:'postPack_1'});
export const postalContentHash=text=>createHash('sha256').update(text,'utf8').digest('hex');
