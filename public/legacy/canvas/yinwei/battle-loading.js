/* 第二集 01:49、03:58、07:15。只报告已完成的准备项，不制造等待、不触发游戏操作。 */
(function(root){
  'use strict';
  const make=(tag,name)=>{
    const node=document.createElement(tag);
    node.className=name;
    return node;
  };
  function open(total,cancel){
    const layer=make('div','kb-loading'),track=make('div','kb-track');
    const fill=make('i','kb-fill'),percent=make('span','kb-percent');
    const pose=make('div','kb-pose');
    pose.setAttribute('aria-hidden','true');
    track.setAttribute('role','progressbar');
    track.setAttribute('aria-label','正在准备战斗');
    track.setAttribute('aria-valuemin','0');
    track.setAttribute('aria-valuemax','100');
    percent.setAttribute('aria-hidden','true');
    track.append(fill);
    layer.append(pose,track,percent);
    let done=0,closed=false;
    function paint(){
      const value=Math.round(100*done/total);
      percent.textContent=value+'%';
      fill.style.width=value+'%';
      track.setAttribute('aria-valuenow',String(value));
    }
    if(cancel){
      const back=make('button','kb-cancel');
      back.type='button';
      back.setAttribute('aria-label','退出战斗加载');
      back.addEventListener('click',()=>{if(!closed)cancel();});
      layer.append(back);
    }
    paint();
    // 命中缓存时直接进场，不闪蓝屏，也不延后服务器倒计时。
    const show=setTimeout(()=>{if(!closed)document.body.append(layer);},120);
    const slow=setTimeout(()=>{
      if(closed)return;
      const note=make('p','kb-note');
      note.textContent='等待战斗资料，请稍候…';
      layer.append(note);
    },4500);
    return {
      advance(value){
        if(!closed&&done<total){done++;paint();}
        return value;
      },
      close(){
        if(closed)return;
        closed=true;
        clearTimeout(show);
        clearTimeout(slow);
        layer.remove();
      }
    };
  }

  // 塔战和切磋：公共图与请求并行。收到已核对的结果才知道最终场地。
  // 素材失败不能把已受理的操作当成失败重发，也不能让回执被遮住。
  function arena(){
    const meter=open(4),pending=new Set();
    let closed=false,timer;
    function image(path){
      return new Promise(resolve=>{
        if(closed)return resolve();
        let img;
        function finish(ok){
          if(!pending.delete(finish))return;
          if(img)img.onload=img.onerror=null;
          if(ok)meter.advance();
          resolve();
        }
        pending.add(finish);
        try{
          img=new root.Image();
          img.onload=()=>finish(img.naturalWidth>0&&img.naturalHeight>0);
          img.onerror=()=>finish(false);
          img.src='assets/episode2/'+path;
        }catch{finish(false);}
      });
    }
    function close(){
      closed=true;
      clearTimeout(timer);
      for(const finish of pending)finish(false);
      meter.close();
    }
    const common=[image('battle-hud-v1.png'),image('duel-result-r27/panel-v1.png')];
    return {close,async ready(art){
      if(closed||document.hidden||!['underwater','temple','classroom','fortress'].includes(art))return close();
      meter.advance();
      timer=setTimeout(close,3500);
      await Promise.all([...common,image('arena-'+art+'-v1.png')]);
      close();
    }};
  }
  root.BoxBattleLoading=Object.freeze({open,arena});
})(window);
