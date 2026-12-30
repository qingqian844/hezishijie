/* 推推模板 · 盒报 78 与 111。配色、边框与拼花编辑为本机设计。 */
(function(root){
'use strict';
const tones=['海盐蓝','葡萄紫','草木绿','蜜桃红','栗子橙'];
const edges=['星点','绸带','格纹'];
const marks=['留白','星星','小花','菱形','圆点'];
const empty='0000000000000000';
const uuid=s=>typeof s==='string'&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(s);
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const chosen=c=>!!c&&c.state==='chosen';
function card(c){
  return c&&uuid(c.id)&&whole(c.number)&&c.number>0&&['waiting','chosen'].includes(c.state)&&
    whole(c.tone)&&c.tone<tones.length&&whole(c.edge)&&c.edge<edges.length&&
    typeof c.print==='string'&&c.print.length===16&&/^[0-4]+$/.test(c.print)&&c.print!==empty;
}
function tint(el,c){
  if(c){
    el.dataset.weaveTone=String(c.tone);
    el.dataset.weaveEdge=String(c.edge);
  }else{
    delete el.dataset.weaveTone;delete el.dataset.weaveEdge;
  }
}
function flower(index){
  const m=document.createElement('i');m.className='weaveIcon mark'+index;
  m.setAttribute('aria-hidden','true');
  return m;
}
function stamp(c){
  const grid=document.createElement('span');grid.className='weaveStamp';
  grid.setAttribute('aria-hidden','true');
  for(const index of c.print)grid.append(flower(index));
  return grid;
}
function paint(dialog,c){
  const active=card(c)&&chosen(c)?c:null;
  tint(dialog,active);
  for(const tile of dialog.querySelectorAll('.ttGrid .ttTile')){
    tile.querySelector('.weaveStamp')?.remove();
    if(active)tile.append(stamp(active));
  }
}
function create({page,notice,request,make,button,profile,valid,nonce,back,apply}){
  const {account,server,scene}=profile();
  const draft={tone:0,edge:0,print:'0110100112210330'};
  let alive=true,desk=null,serial=0,pen=1,touched=false,history=[];
  const live=()=>alive&&valid();
  const close=()=>{alive=false;};
  const label=c=>'第 '+c.number+' 号';
  const act=(label,fn,css='')=>button(label,()=>{if(live())fn();},css);
  const primary=(label,fn)=>act(label,fn,'primary');
  const note=s=>make('p','weaveHint',s);
  function box(title){
    page.replaceChildren();notice.textContent='';
    const body=make('section','weaveBody');
    const top=make('div','weaveTop');
    top.append(make('h3','',title),act('回勋章册',back));
    body.append(top);page.append(body);
    page.parentElement.scrollTop=0;
    return body;
  }
  function swatch(c,heading){
    const sample=make('div','weaveSample');tint(sample,c);
    const print=stamp(c);
    const paper=make('div','weavePaper');
    paper.append(print,make('strong','',heading),make('span','',tones[c.tone]+' · '+edges[c.edge]));
    sample.append(paper);
    return sample;
  }
  function screen(data,q){
    const d=data?.templates,p=profile();
    if(!p||p.account!==account||p.server!==server||p.scene!==scene||d?.account!==account||d.server!==server||
        d.scene!==scene||!whole(d.version)||d.page!==q.page||!whole(d.total)||!Array.isArray(d.rows)||
        d.rows.length!==Math.min(4,Math.max(0,d.total-(q.page-1)*4))||
        !d.rows.every(c=>card(c)&&chosen(c))||d.mine!==null&&!card(d.mine)||
        d.active!==null&&(!card(d.active)||!chosen(d.active)))return false;
    if(q.action==='read')return true;
    const r=data.receipt;
    return !!r&&typeof data.replayed==='boolean'&&r.requestId===q.requestId&&r.action===q.action&&
      r.server===server&&r.scene===scene&&r.version===q.version+1&&d.version>=r.version&&
      (q.action==='submit'?uuid(r.id)&&d.mine?.id===r.id&&d.mine.tone===q.tone&&d.mine.edge===q.edge&&d.mine.print===q.print:r.id===q.id);
  }
  async function send(q){
    if(!live())return;
    const n=++serial;
    page.replaceChildren(make('p','ttWaiting','正在核对模板…'));notice.textContent='';
    try{
      const data=await request('/api/tuitui/templates/action',{method:'POST',body:q});
      if(!live()||n!==serial)return;
      if(!screen(data,q))throw Error('没有读到完整的模板记录。');
      desk=data.templates;apply(desk.active);
      if(q.action==='submit'){touched=false;history=[];}
      if(q.action==='wear'&&desk.active?.id===q.id||q.action==='reset'&&!desk.active){
        back();return;
      }
      index();
      if(data.replayed)notice.textContent='原单已核对，以当前展架为准。';
      else if(q.action==='submit')notice.textContent='已送选，请稍后再来看结果。';
      else if(q.action==='withdraw')notice.textContent='已撤稿，拼花已清除。';
    }catch(e){
      if(!live()||n!==serial)return;
      const retry=q.action!=='read'&&(!e.status||e.status>=500);
      const body=box(retry?'先查这一次的结果':'请再看一次展架');
      const row=make('div','weaveActions');
      if(retry)row.append(primary('重查原单',()=>send(q)));
      row.append(act('刷新展架',()=>read(q.page)));
      body.append(note(e.message||'暂时没有读到记录。'),row);
    }
  }
  const order=(action,page)=>({owner:account,server,scene,page,action});
  const read=page=>send(order('read',page));
  function write(action,c){
    let requestId;
    try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
    const extras=action==='submit'?{tone:c.tone,edge:c.edge,print:c.print,publish:true}:{id:c.id};
    send({...order(action,action==='submit'||action==='withdraw'?1:desk.page),
      version:desk.version,requestId,confirmed:true,...extras});
  }
  function confirm(action,c){
    const [title,explain,ok]={
      submit:['投稿前再看一眼','只提交配色、边框和拼花。入选后，其他玩家都能看到编号并使用这套模板。你可以随时撤稿。','同意公开并送选'],
      wear:['试穿入选模板','只改变你的推推外观。作者撤稿后会恢复默认。','使用这套'],
      reset:['换回默认外观','保留你的参赛作品和勋章记录。','恢复默认'],
      withdraw:['要撤下自己的设计吗？','拼花会被清除，正在使用它的玩家也会恢复默认。撤稿后可以重新投稿。','确认撤稿']
    }[action];
    const body=box(title),row=make('div','weavePreview'),text=make('div','weaveExplain'),buttons=make('div','weaveActions');
    row.append(swatch(c,action==='submit'?'我的推推':label(c)),text);
    buttons.append(act(action==='submit'?'继续设计':'取消',action==='submit'?editor:index),primary(ok,()=>write(action,c)));
    text.append(note(explain),buttons);body.append(row);
  }
  function index(){
    if(!live()||!desk)return;
    const {mine,active,page:at,total,rows}=desk;
    const body=box('推推模板设计大赛'),bar=make('div','weaveActions');
    if(mine){
      bar.append(make('strong','',label(mine)+(chosen(mine)?' · 已入选':' · 等待评选')),
        act('看我的作品',()=>mineView(mine)));
    }else bar.append(primary(touched?'接着设计':'设计模板',editor));
    bar.append(act('刷新展架',()=>read(at)));
    if(active)bar.append(act('还原 '+label(active),()=>confirm('reset',active)));
    body.append(bar);
    if(!total){
      const emptyShelf=make('div','weaveEmpty');
      emptyShelf.append(swatch(mine||draft,mine?'我的投稿':'拼花示例'),note('还没有入选作品。'+
        (mine?'目前只有你和本机评选员能看到你的设计。':'试试配色和拼花，入选后大家都能用。')));
      body.append(emptyShelf);return;
    }
    const list=make('div','weaveWall');
    for(const c of rows){
      const own=c.id===mine?.id,current=c.id===active?.id;
      const item=act('',()=>confirm('wear',c),'weaveChoice');
      item.append(swatch(c,label(c)),make('span','',(own?'我的 · ':'')+(current?'正在使用':'试穿')));
      item.disabled=current;item.setAttribute('aria-label',(current?'正在使用':'试穿')+label(c));list.append(item);
    }
    const nav=make('div','weaveActions'),max=Math.ceil(total/4);
    const prev=act('上一页',()=>read(Math.min(max,at-1))),next=act('下一页',()=>read(at+1));
    prev.disabled=at===1;next.disabled=at>=max;
    nav.append(prev,make('strong','',rows.length?'入选模板  '+at+' / '+max:'这页已空，请往前翻'),next);
    body.append(list,nav);
  }
  function mineView(c){
    const body=box(chosen(c)?'我的模板已入选':'我的模板正在评选'),row=make('div','weavePreview');
    const buttons=make('div','weaveActions');buttons.append(act('回展架',index),act('撤下作品',()=>confirm('withdraw',c)));
    if(chosen(c)&&desk.active?.id!==c.id)buttons.append(primary('试穿我的',()=>confirm('wear',c)));
    row.append(swatch(c,label(c)),buttons);body.append(row);
  }
  function editor(){
    const body=box('我的推推 · 拼花纸'),sheet=make('div','weaveSheet');
    const tools=make('div','weaveTools'),grid=make('div','weaveLoom'),show=make('div','weaveExample');
    const inputs=[],cells=[];
    function controls(title,choices,get,set,kind){
      const row=make('div','weaveActions');
      row.append(make('strong','',title));
      choices.forEach((word,i)=>{
        const b=act(kind==='mark'?'':word,()=>{set(i);refresh();},'weavePick');
        b.setAttribute('aria-label',kind==='mark'&&i===0?'擦除':word);b.title=b.getAttribute('aria-label');
        if(kind==='mark'){
          if(i)b.append(flower(i));else b.textContent='擦';
        }else if(kind==='tone')b.dataset.weaveTone=String(i);
        row.append(b);inputs.push(()=>b.setAttribute('aria-pressed',String(get()===i)));
      });
      tools.append(row);
    }
    function change(key,value){
      if(draft[key]===value)return;
      history.push({...draft});if(history.length>48)history.shift();
      draft[key]=value;touched=true;
    }
    function refresh(){
      tint(sheet,draft);
      inputs.forEach(update=>update());
      cells.forEach((b,i)=>{
        const s=draft.print[i];
        b.replaceChildren(flower(s));
        b.setAttribute('aria-label','第'+(1+Math.floor(i/4))+'行第'+(1+i%4)+'格 · '+marks[s]);
      });
      show.replaceChildren(swatch(draft,'我的推推'));
      undo.disabled=!history.length;clear.disabled=draft.print===empty;
      offer.disabled=!touched||draft.print===empty;
    }
    for(let i=0;i<16;i++){
      const b=act('',()=>{
        change('print',draft.print.slice(0,i)+pen+draft.print.slice(i+1));refresh();
      },'weaveCell');
      grid.append(b);cells.push(b);
    }
    controls('图案',marks,()=>pen,i=>{pen=i;},'mark');
    controls('纸色',tones,()=>draft.tone,i=>change('tone',i),'tone');
    controls('边框',edges,()=>draft.edge,i=>change('edge',i),'edge');
    const row=make('div','weaveActions'),undo=act('撤一步',()=>{
      if(history.length)Object.assign(draft,history.pop());
      touched=history.length>0;refresh();
    });
    const clear=act('清空',()=>{change('print',empty);refresh();});
    const offer=primary('预览投稿',()=>confirm('submit',draft));
    row.append(undo,clear,act('回展架',index),offer);
    tools.append(row);
    sheet.append(grid,tools,show);body.append(sheet,note('选好图案再点方格。改动示例后可投稿，离开模板页不保存草稿。'));
    refresh();
  }
  return {open:()=>read(1),close};
}
root.BoxWeave={paint,create};
})(window);
