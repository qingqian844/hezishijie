import {parts,lamps,faces} from './outline.mjs?v=video-622';
import {lantern} from './lantern.mjs?v=video-622';
import {trace} from './trace.mjs?v=video-622';
import {verify} from './verify.mjs?v=video-622';

function draw({source,body,el,button,list,nav,send,note,go,refresh}){
  const {pumpkin:v,replayed}=source;
  const latest=v.shelf.reduce((m,x)=>!m||m.finished<x.finished?x:m,null);
  let face=v.face||latest?.face||1,light=1;
  const shelf=()=>v.shelf.find(row=>row.face===face);
  const desk=el('div',null,'desk'),panel=el('aside');
  list.append(desk,panel);
  const add=(label,fn,style='')=>button(nav,label,fn,style);
  const row=(cls='row')=>{const r=el('div',null,cls);panel.append(r);return r;};
  function title(s,caption){
    panel.append(el('h2',s),el('p',caption));
  }
  function show(done,color=0,cutting=false){
    const picture=lantern(face,done,color);
    const table=el(cutting?'button':'div',null,cutting?'surface cutting':'surface');
    if(cutting)table.type='button';
    table.append(picture);
    desk.replaceChildren(table);
    return {board:table,svg:picture};
  }
  const args=(action,extra={})=>({action,owner:v.account,server:v.server,revision:v.revision,face,confirmed:true,...extra});
  function reset(){
    panel.replaceChildren();nav.replaceChildren();
  }
  function tools(party=false){
    if(party)add('去城东参加派对',()=>go('party','pumpkin',true),'journey');
    add('刷新',refresh,'quiet');add('回到广场',()=>go(),'quiet');
  }
  function menu(message){
    reset();
    const saved=shelf();
    show(3,saved?.lamp||0);
    title('地瓜的刻灯摊','幽灵派对就要开始啦！帮我刻一盏有表情的南瓜灯吧。');
    const strip=row('faces');
    faces.forEach((name,i)=>{
      const index=i+1,item=v.shelf.find(x=>x.face===index);
      const b=button(strip,name,()=>{face=index;menu();});
      b.setAttribute('aria-label',name);
      b.setAttribute('aria-pressed',String(face===index));
      const icon=lantern(index,3,item?.lamp||0,true);
      icon.setAttribute('aria-hidden','true');b.prepend(icon);
    });
    const counter=row('shelf');
    counter.append(el('b','我的灯架　'+v.shelf.length+' / 3'),el('span',saved?lamps[saved.lamp-1]+' · 已点亮':'还没有这一款'));
    const choice=row();
    button(choice,saved?'再刻一盏'+faces[face-1]:'开始雕刻',()=>send(args('start')),'main');
    tools(true);
    note(message||(saved?'同款只留一盏，新灯点亮前会保留旧灯。':'地瓜备好了练习南瓜，不用从农场带来。选一个喜欢的表情吧。'));
  }
  function discard(){
    reset();show(v.done);
    title('放下这只南瓜？','已经刻完 '+v.done+' 处。确认后会清掉这只南瓜的进度，灯架上的成品会保留。');
    const r=row();button(r,'接着做',()=>current(),'main');button(r,'确认放下',()=>send(args('discard')),'warn');
    note('回到广场会保留已经刻好的部位。');
    add('回到广场',()=>go(),'quiet');
  }
  function carve(message){
    reset();
    const part=v.done,steps=parts.map((name,i)=>i<part?'✓ '+name:name);
    title(faces[face-1]+'南瓜','按亮点编号依次点按，或沿虚线滑动。描完一圈后点落刀。');
    const list=row('steps');
    steps.forEach((s,i)=>list.append(el('span',s,i===part?'now':i<part?'done':'')));
    const label=el('strong',null,'count');label.setAttribute('aria-live','polite');panel.append(label);
    const controls=row();
    const undo=button(controls,'退一点',()=>pen.undo(),'back');
    const commit=button(controls,'落刀',()=>{
      const points=pen.result();
      if(points)send(args('cut',{part,points}));
    },'main');
    const pen=trace({...show(part,0,true),face,part,label,undo,commit});
    add('放下南瓜',discard,'warn');tools();
    note(message||'每落一刀会保存一处。也可用 Tab 选中南瓜，按空格或回车逐点描线。');
  }
  function tryLight(confirm=false,message){
    reset();show(3,light);
    const name=faces[face-1]+'南瓜';
    if(confirm){
      const previous=shelf();
      title('挂上灯架吗？',name+'配'+lamps[light-1]+'。'+(previous?'这会替换灯架上原来的'+lamps[previous.lamp-1]+name+'灯。':'点亮后，会保存在自己的灯架上。'));
      const controls=row();
      button(controls,'再挑挑',()=>tryLight(),'back');
      button(controls,'确认点亮',()=>send(args('light',{lamp:light})),'main');
      note('每款留一盏。这是本机重温的纪念灯，不抵食材捐献天数。');
      add('回到广场',()=>go(),'quiet');
      return;
    }
    title('试试灯光','眼睛和嘴巴都刻好了！选一种灯光，看看'+name+'亮起来的样子。');
    const colors=row('colors');
    lamps.forEach((name,i)=>{
      const b=button(colors,name,()=>{light=i+1;tryLight();},'tint'+i);
      b.setAttribute('aria-pressed',String(light===i+1));
    });
    const controls=row();
    button(controls,'挂上灯架',()=>tryLight(true),'main');
    add('放下南瓜',discard,'warn');tools();
    note(message||'这里先试光。确认点亮后，才会把灯交给地瓜。');
  }
  function current(message){
    if(!v.face)return menu(message);
    if(v.done===3)return tryLight(false,message);
    carve(message);
  }
  if(replayed)current('已按原收据核对，显示工作台的最新进度。');
  else if(body?.action==='light'){
    face=body.face;menu('地瓜收下了'+faces[face-1]+'南瓜灯！下次再来，还能在这里看见它。');
  }else if(body?.action==='discard')current('这只已经放下，可以选个新表情。');
  else if(body?.action==='cut')current(parts[body.part]+'刻好啦，进度已经保存。');
  else current();
}
window.BoxCounter({path:'/api/ghost-party/carve',draw,verify,watch:()=>null,changes:()=>false});
