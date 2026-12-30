// The May 2012 guide describes three restored pictures. The images, layout
// and playable swaps are local. The only item is the existing unique ring.
const plates=[
  {id:'dawn',columns:3,rows:2,start:[4,5,0,2,3,1]},
  {id:'lotus',columns:3,rows:3,start:[3,8,7,6,1,2,4,5,0]},
  {id:'orbit',columns:4,rows:3,start:[9,7,10,2,8,11,1,4,3,6,0,5]}
];
const fields=['action','account','temple','station','plate','expectedRevision','swaps','requestId'];
function replay(plate,swaps,fail){
  if(!Array.isArray(swaps)||swaps.length<1||swaps.length>128)
    fail('SWAPS','请按画框里的图块逐次交换。',400);
  const tiles=plate.start.slice();
  for(const pair of swaps){
    if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||
       !pair.every(i=>Number.isInteger(i)&&i>=0&&i<tiles.length))
      fail('SWAPS','要交换两块不同的图。',400);
    const [a,b]=pair;
    [tiles[a],tiles[b]]=[tiles[b],tiles[a]];
  }
  if(tiles.some((value,index)=>value!==index))fail('PICTURE','这幅图还没有拼好，对照小图再看看。');
}

export function createTemplePictures({db,one,run,transaction,current,view,fail,persist,hasRing,placeRing,atPyramid}){
  // One durable receipt per picture. This is independent from the short-lived
  // star and companion receipts, so a long absence does not erase a mural.
  db.exec(`CREATE TABLE IF NOT EXISTS temple_picture_pages(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    page INTEGER NOT NULL CHECK(page BETWEEN 0 AND 2),
    request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,page), UNIQUE(account,request_id)
  ) STRICT;`);
  const entries=db.prepare('SELECT receipt FROM temple_picture_pages WHERE account=? ORDER BY page');
  const pages=account=>entries.all(account).map(row=>JSON.parse(row.receipt));
  const find=(account,id)=>one('SELECT receipt FROM temple_picture_pages WHERE account=? AND request_id=?',account,id);
  const progress=p=>p.scene==='pyramid'?{pictures:{edition:'may2012',pages:pages(p.account)}}:{};
  function submit(account,body,ctx){
    const {temple,station,plate,expectedRevision,requestId,swaps}=body;
    const page=plates.findIndex(p=>p.id===plate),check=body.check===true;
    if(Array.isArray(body)||body.account!==account||temple!=='pyramid'||page<0||
       !Number.isInteger(station)||station<1||station>120||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||
       typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId)||
       Object.keys(body).some(k=>!fields.includes(k)&&!(check&&k==='check')))
      fail('FIELDS','请用本人的木匣拼图。',400);
    replay(plates[page],swaps,fail);
    return transaction(()=>{
      const {p,live}=current(account,ctx);
      if(!atPyramid(p,live,account,ctx))fail('PYRAMID','请先回到金字塔，再点蛇冠人像。');
      const old=find(account,requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(fields.some(k=>JSON.stringify(receipt[k])!==JSON.stringify(body[k])))
          fail('CONFLICT','拼图和原来的回单不相同。');
        return view(p,{receipt,replayed:true});
      }
      if(one('SELECT 1 FROM crystal_ball_receipts WHERE account=? AND request_id=?',account,requestId))
        fail('CONFLICT','这不是木匣的回单。');
      if(check)fail('MISSING','没查到这张回单，请重新查看木匣。',404);
      if(station!==p.server)fail('PYRAMID','已换站，请重开木匣。');
      if(expectedRevision!==p.revision)fail('STALE','背包刚刚有变化，请重开木匣。');
      if(live.spiritInteraction)fail('BUSY','先完成正在进行的精灵互动吧。');
      if(pages(account).length!==page)fail('ORDER','请按木匣里的顺序逐幅拼好。');
      const last=page===plates.length-1,changed=last&&!hasRing(p);
      if(changed){placeRing(p);persist(p);}
      const receipt={...body,revision:p.revision,changed,itemId:last?'12044':null};
      run('INSERT INTO temple_picture_pages VALUES(?,?,?,?)',account,page,requestId,JSON.stringify(receipt));
      return view(p,{receipt,replayed:false});
    });
  }
  return {submit,progress,find};
}
