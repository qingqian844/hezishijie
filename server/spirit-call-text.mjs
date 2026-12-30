// Treat the whole line as private even if the phrase is empty, mistyped,
// quoted or interrupted by spaces. Never include its contents in an error.
export function privateSpiritLine(value){
  if(typeof value!=='string')return false;
  const line=value.normalize('NFKC').replace(/[\s\p{Cc}\p{Cf}\uFE00-\uFE0F]/gu,'');
  return /精[灵靈][:∶꞉;]/u.test(line)||/^(?:精[灵靈])?(?:晚风|萤火|星砂|月光|雨滴|清泉)(?:带路|闪闪|敲门|出发|开花|转圈)$/u.test(line);
}

export function privateSpiritPost(path,body){
  if(!['/api/mood-bread/action','/api/private-chats/send','/api/teams/chat/send'].includes(path)&&
     !path.startsWith('/api/tuitui/'))return false;
  const values=[body];
  while(values.length){
    const value=values.pop();
    if(privateSpiritLine(value))return true;
    if(value&&typeof value==='object')for(const child of Object.values(value))values.push(child);
  }
  return false;
}
