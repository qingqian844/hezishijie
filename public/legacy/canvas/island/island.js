import {play,WIDTH,HEIGHT} from './board.mjs';

(function(root){
  'use strict';
  const places={beach:'海滩',dinosaur:'恐龙岛',tribe:'土著部落',forest:'恐龙丛林',stonehenge:'巨石阵',mouth:'龙嘴',termitarium:'白蚁窝',bank:'盒子银行'};
  const art={bird:'../../UI/item/12082.svg',nest:'fly.svg',glue:'glue.svg',fruit:'fruit.svg'};
  const scenePages={termitarium:'shop',bank:'bank',dinosaur:'glue',tribe:'fruit',stonehenge:'score'};
  const rules='本地重建规则 · 每场胜利得一枚龙牙或土贝 · 选择阵营后胜利还为本服阵营加 1 分';
  let page=location.hash.slice(1),lastRound='',moves=[];
  const sameBody=(body,receipt)=>!body||Object.keys(body).every(k=>JSON.stringify(body[k])===JSON.stringify(receipt?.[k]));
  root.BoxCounter({path:'/api/island',
    watch:p=>[p.coins,p.inventory?.items],
    changes:(d,b)=>d.receipt.changed&&!d.replayed,
    verify:(d,b,same)=>same(d.island)&&d.island.rule==='local-island-v1'&&
      ['games','items','supplies','tokens','camps'].every(k=>Array.isArray(d.island[k]))&&
      sameBody(b,d.receipt)&&(!b||typeof d.receipt.changed==='boolean'),
    draw(ctx){
      const {$,source,scene,body,list,nav,el,note,check,send,button,go,refresh}=ctx;
      const {island:v,receipt:r,profile:p}=source;
      const item=id=>v.items.find(i=>i.id===id);
      const game=key=>v.games.find(a=>a.key===key);
      const camp=id=>v.camps.find(c=>c.id===id)?.name||'未加入阵营';
      const image=(src,cls='icon')=>{const img=el('img',null,cls);img.src=src;img.alt='';return img;};
      const tab=(name,key,box=nav)=>button(box,name,()=>show(key),'quiet');
      const bar=()=>{
        if(page!=='guide')tab('探险罗盘','guide');
        if(page!=='score')tab('龙牙 VS 土贝','score');
        if(page!=='bag')tab('行囊','bag');
        if(page==='guide'||page==='score')button(nav,'刷新',refresh,'quiet');
        button(nav,'返回场景',()=>go(),'quiet');
      };
      function show(next){
        page=next;list.replaceChildren();nav.replaceChildren();
        $('rules').textContent=rules;
        list.className='';list.scrollTop=0;
        if(next==='score')return scores();
        if(next==='shop'||next==='bank')return counter(next==='shop');
        if(next==='bag')return bag();
        if(game(next))return challenge(game(next));
        return guide();
      }
      function card(src,name,detail,box=list){
        const row=el('div',null,'ticket'),text=el('div');
        text.append(el('b',name),el('small',detail));
        row.append(image(src),text);box.append(row);return row;
      }
      function guide(){
        page='guide';$('title').textContent='恐龙岛 · 探险罗盘';
        list.className='tickets';
        const games=[...v.games].sort((a,b)=>Number(b.room===scene)-Number(a.room===scene));
        for(const a of games){
          const here=a.room===scene;
          const row=card(art[a.key],a.name,places[a.room]+' · 胜 '+a.wins+' 场');
          button(row,a.saved?'续上局':here?'挑战':'玩法',()=>show(a.key),here?'accept':'quiet');
        }
        for(const [key,room,title,src] of [['shop','termitarium','蚂蚁商城','12074'],['bank','bank','兑换盒币','12080']]){
          const here=room===scene;
          const row=card(item(src).icon,title,places[room]+(here?' · 在这里':''));
          button(row,here?'办理':'查看',()=>show(key),here?'accept':'quiet');
        }
        note(({beach:'海滩向上到巨石阵选阵营，右上角进入恐龙岛。',dinosaur:'西边回海滩，中间的西瓜船去土著部落，右上通往恐龙丛林。',
          tribe:'部落的果摊可以搬运果实。下方西瓜船返回恐龙岛。',forest:'点击树枝捕鸟、鸟巢下的牌子救蛋。想去龙嘴？试试左下角的大花。',
          mouth:'从龙嘴返回恐龙丛林，再往左可回恐龙岛。',stonehenge:'点击左下方「巨石阵的秘密」加入阵营，原来的阵营帽仍可使用。',
          termitarium:'蚂蚁商城供应四种帮手；没有道具也能参加全部挑战。',bank:'在这里可以用龙牙、土贝兑换随身盒币。'})[scene]||
          '去码头乘哒哒号到海滩。由海滩到巨石阵选阵营，或去恐龙岛探险。');
        bar();
      }
      function scores(){
        $('title').textContent='龙牙 VS 土贝 · 同服战报';
        list.className='ranks';
        for(const c of v.camps){
          const coin=item(c.id==='konglong'?'12080':'12079');
          const side=el('div',null,'banner '+c.id);
          side.append(image(coin.icon),el('strong',c.name+' · '+coin.name),
            el('b',c.points+' 分'),el('span',v.camp===c.id?'我的阵营':'巨石阵'));
          list.append(side);
        }
        note('我的阵营：'+camp(v.camp)+'。以开局时的阵营与服务器计分。\n没有加入也能玩；兑换或交易不会改变积分。');
        bar();
      }
      function bag(){
        $('title').textContent='探险行囊 · 随身 '+p.coins+' 盒币';
        list.className='packs';
        for(const i of v.items){
          const row=card(i.icon,i.name+' × '+i.quantity,i.note);
          const a=v.games.find(g=>g.tool===i.id||g.extra===i.id);
          if(v.tokens.includes(i.id))tab('银行','bank',row);
          else if(a)tab('玩法',a.key,row);
        }
        note('在公民背包里点击岛上物品，也能随时打开罗盘。');
        bar();
      }
      function counter(shop){
        const room=shop?'termitarium':'bank',here=scene===room;
        $('title').textContent=(shop?'蚂蚁商城':'龙牙土贝兑换')+' · '+p.coins+' 盒币';
        list.className='packs counter';
        for(const id of (shop?v.supplies:v.tokens)){
          const i=item(id);
          const row=card(i.icon,i.name+' × '+i.quantity+'　每件 '+i.price+' 盒币',i.note);
          if(!here)continue;
          for(const n of (shop?[1]:[...new Set([1,Math.max(1,Math.min(99,i.quantity))])])){
            const cost=n*i.price;
            const copy=shop?'花 '+cost+' 盒币购买 1 件'+i.name+'？':'用 '+n+' 枚'+i.name+'兑换 '+cost+' 盒币？';
            button(row,(shop?'买 ':'兑 ')+n,()=>check(copy,{action:shop?'buy':'exchange',item:id,quantity:n},
              shop?'购买后放入背包，选择道具开局才会使用。':'兑入随身钱包，不影响阵营积分。'),'',shop?p.coins<cost:i.quantity<n);
          }
        }
        note(!here?'这里只能查看。请到'+places[room]+'点击'+(shop?'蚂蚁商城。':'龙牙土贝兑换。'):
          shop?'免费挑战不需要购买道具。道具局每局使用 1 件。':'每次最多兑换 99 枚。加入阵营前后获得的都可以换。');
        bar();
      }
      function challenge(a){
        $('title').textContent=a.name+' · '+places[a.room];
        const tool=item(a.tool),here=a.room===scene;
        if(!a.saved||!here){
          const intro=el('section',null,'intro');
          const token=v.camp==='konglong'?'12080':v.camp==='tuzhu'?'12079':a.token;
          intro.append(image(art[a.key]),el('h2',a.guide),el('p','胜利收获：'+item(token).name+(a.extra?'、'+item(a.extra).name:'')),
            el('p',tool.name+' × '+tool.quantity+'　'+tool.note));
          if(here){
            button(intro,'免费开始',()=>send({action:'start',game:a.key,boost:false}),'accept');
            button(intro,'用'+tool.name,()=>check('使用 1 件'+tool.name+'开始挑战？',{action:'start',game:a.key,boost:true}),'',!tool.quantity);
          }
          list.append(intro);note(here?'每局独立出题。中途离开后可重试同一题，不重复扣除道具。':'请先到'+places[a.room]+'，点击「'+a.name+'」。');
          bar();return;
        }
        const {id,board}=a.saved;
        if(lastRound!==id){lastRound=id;moves=[];}
        const state=play(board,moves),{won,over,last,next,goal,hits,max,turn}=state;
        const prev=moves[turn-1],hints={bird:'鸟',nest:'飞虫',fruit:'果实',glue:'鼻涕龙'};
        list.className='play';
        const grid=el('div',null,'field '+a.key);
        for(let i=0;i<HEIGHT*WIDTH;i++){
          const row=Math.floor(i/WIDTH)+1,col=1+i%WIDTH;
          const marked=state.left?.includes(i)||next?.[0]===i;
          const focus=prev===i,fruit=a.key==='fruit';
          const allowed=!over&&(!fruit||!turn||Math.abs(col-1-prev%WIDTH)+Math.abs(row-1-Math.floor(prev/WIDTH))===1);
          const pos='第'+row+'行第'+col+'列';
          const cell=button(grid,'',()=>{moves.push(i);show(a.key);},
            'cell'+(focus?' picked':'')+(fruit&&turn&&allowed?' reach':''),!allowed);
          cell.setAttribute('aria-label',pos+(marked?' '+hints[a.key]:''));
          if(marked)cell.append(image(art[a.key]));
          if(focus&&!marked)cell.append(el('b',last?(last.hit?'✓':'×'):String(turn)));
        }
        const tips=el('aside',null,'tips');
        const cue=next?'第 '+(1+Math.floor(next[0]/WIDTH))+' 排　'+(next[1]<0?'← 左移 ':'右移 → ')+Math.abs(next[1])+' 格':
          won?'全数完成！':over?'再试一次吧':a.key==='fruit'?'走到亮起的格子':a.key==='nest'?'驱赶飞虫':'撒谷招鸟';
        tips.append(el('b',cue),el('p',a.guide),el('strong','进度 '+hits+' / '+goal+'　剩余 '+(max-turn)+' 步'),
          el('small',board.boost?'已用 '+tool.name+' · '+tool.note:'免费挑战'));
        if(last)tips.append(el('small',last.hit?'刚才粘住了！':'上次落在第 '+(last.target%WIDTH+1)+' 列。'));
        list.append(grid,tips);
        note(won?'点击领取奖励，结算后道具才会放进公民背包。':over?'这一局可以重试原题，或结束后另开新题。':'离开只保留本局题面与已用道具；同一题只结算一次。');
        if(over)button(nav,won?'领取奖励':'结束本局',()=>send({action:'finish',game:a.key,round:id,moves:[...moves]}),'accept');
        button(nav,'重试原题',()=>{moves=[];show(a.key);},'quiet',!turn);
        tab('探险罗盘','guide');button(nav,'返回场景',()=>go(),'quiet');
      }
      if(body?.action==='start')page=body.game;
      if(body?.action==='finish'){page='guide';moves=[];lastRound='';}
      if(item(page))page='bag';
      show(page||scenePages[scene]||'guide');
      if(body?.action==='finish')note(r.won?'挑战成功！已放入背包：'+r.rewards.map(id=>item(id).name+' × 1').join('、')+'。':'本局已结束，可以再次挑战！');
      if(body?.action==='exchange'||body?.action==='buy')note(item(body.item).name+(body.action==='buy'?' +':' −')+body.quantity+'　盒币 '+(r.coins>0?'+':'')+r.coins+'　随身 '+p.coins+' 盒币');
    }
  });
})(window);
