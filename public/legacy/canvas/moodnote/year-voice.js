// The player selects an existing recording. Decode locally and retain only
// the short mono clip, never the source container or its private metadata.
(function(root){
  'use strict';
  const rate=12000,tag='#我的2012#';
  const count=n=>Number.isSafeInteger(n)&&n>=6000&&n<=120000;
  const length=n=>(n/rate).toFixed(1)+' 秒';
  function samples(data){
    let low=32767,high=-32768;
    for(let i=0;i<data.byteLength;i+=2){
      const value=data.getInt16(i,true);
      low=Math.min(low,value);high=Math.max(high,value);
    }
    if(high-low<128)throw Error('这段语音太轻，请换一段。');
  }
  function decode(clip,size){
    if(!count(size)||typeof clip!=='string'||clip.length!==4*Math.ceil(size*2/3))throw Error('语音长度不一致。');
    const raw=atob(clip);
    if(raw.length!==size*2||btoa(raw)!==clip)throw Error('语音格式有误。');
    const bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    samples(new DataView(bytes.buffer));
    return bytes;
  }
  async function prepare(file){
    const Context=root.OfflineAudioContext||root.webkitOfflineAudioContext;
    if(!Context)throw Error('当前浏览器不能读取录音，请换个浏览器。');
    if(!Number.isSafeInteger(file?.size)||file.size<=0||file.size>3*1024*1024)
      throw Error('请选择 3 MB 以内的语音文件。');
    const context=new Context(1,1,rate);
    let audio;
    try{audio=await context.decodeAudioData(await file.arrayBuffer());}
    catch{throw Error('没能读懂这段语音，可以试试 WAV 文件。');}
    if(audio.sampleRate!==rate||!count(audio.length)||audio.numberOfChannels<1||audio.numberOfChannels>2)
      throw Error('请选择半秒至十秒的单声道或立体声录音。');
    const left=audio.getChannelData(0),right=audio.numberOfChannels===2?audio.getChannelData(1):left;
    const bytes=new Uint8Array(audio.length*2),data=new DataView(bytes.buffer);
    for(let i=0;i<audio.length;i++){
      const sample=(left[i]+right[i])*.5;
      if(!Number.isFinite(sample))throw Error('这段录音无法使用。');
      data.setInt16(i*2,Math.min(32767,Math.max(-32768,Math.round(sample*32768))),true);
    }
    samples(data);
    let binary='';
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return {clip:btoa(binary),samples:audio.length};
  }
  function wave(bytes){
    const header=new Uint8Array(44),d=new DataView(header.buffer);
    const word=(i,s)=>{for(const c of s)header[i++]=c.charCodeAt(0);};
    word(0,'RIFF');d.setUint32(4,bytes.length+36,true);word(8,'WAVEfmt ');
    d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);
    d.setUint32(24,rate,true);d.setUint32(28,rate*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);
    word(36,'data');d.setUint32(40,bytes.length,true);
    return new Blob([header,bytes],{type:'audio/wav'});
  }

  function create({el,btn,group,go,confirm,request,notice,here,current}){
    let generation=0,release=null;
    function stop(){
      generation++;
      release?.();release=null;
    }
    function panel(spot,title,...kids){
      stop();
      spot.replaceChildren(el('h3',title),...kids);
    }
    function player(size,where,preview){
      const bar=el('div','','yearPlayer'),track=el('div','','yearSound'),time=el('b',length(size));
      track.setAttribute('aria-hidden','true');
      const v=current(),own=!!where?.id;
      let media=null,loading=false;
      const bars=Array.from({length:48},()=>el('i'));
      track.append(...bars);
      const playing=()=>media&&!media.paused;
      const update=()=>{
        if(!here()||!bar.isConnected){stop();return;}
        const sec=media.currentTime;
        toggle.textContent=playing()?'暂停':'播放';
        time.textContent=sec>0?(sec.toFixed(1)+' / '+length(size)):length(size);
        bars.forEach((b,i)=>b.classList.toggle('heard',i<Math.floor(sec*rate*bars.length/size)));
      };
      function drawWave(bytes){
        const data=new DataView(bytes.buffer);
        bars.forEach((b,i)=>{
          let peak=1;
          for(let j=Math.floor(size*i/bars.length);j<Math.floor(size*(i+1)/bars.length);j++)
            peak=Math.max(peak,Math.abs(data.getInt16(j*2,true)));
          b.style.height=(4+36*Math.sqrt(peak/32768)).toFixed(1)+'px';
        });
      }
      const localSamples=preview?decode(preview,size):null;
      if(localSamples)drawWave(localSamples);
      function attach(bytes){
        const audio=el('audio'),url=URL.createObjectURL(wave(bytes));
        media=audio;
        release=()=>{
          audio.ontimeupdate=audio.onplay=audio.onended=audio.onpause=audio.onerror=null;
          audio.pause();audio.removeAttribute('src');audio.load();URL.revokeObjectURL(url);
          media=null;
        };
        drawWave(bytes);
        audio.ontimeupdate=audio.onplay=audio.onpause=update;
        audio.onended=()=>{
          audio.currentTime=0;update();
          // Ask the server again on the next play in case the post was removed.
          if(!preview&&media===audio){release?.();release=null;}
        };
        audio.onerror=()=>{if(here()&&bar.isConnected)notice.textContent='这段语音无法播放。';};
        audio.preload='metadata';audio.src=url;
      }
      async function play(){
        if(loading||!bar.isConnected)return;
        if(playing()){media.pause();return;}
        const epoch=generation;
        const ready=()=>epoch===generation&&here()&&bar.isConnected&&current()===v;
        notice.textContent='';
        loading=toggle.disabled=true;
        try{
          if(!media){
            if(localSamples)attach(localSamples);
            else{
              const body={action:'listen',topic:'year',period:v.period,owner:v.account,server:v.server,...where};
              toggle.textContent='载入中';
              const data=await request('/api/tuitui/voice/action',{method:'POST',body,adoptProfile:false});
              if(!ready())return;
              const r=data?.voice;
              const allowed=['account','server','period','clip','samples',...Object.keys(where)];
              if(!r||data.profile||data.receipt||r.account!==v.account||r.server!==v.server||
                 r.period!==v.period||r.samples!==size||Object.keys(r).some(k=>!allowed.includes(k))||
                 Object.keys(where).some(k=>where[k]!==r[k])||own&&v.ownVoice?.id!==r.id)
                throw Error('语音信息不一致，请刷新本期。');
              attach(decode(r.clip,size));
            }
          }
          const audio=root.BoxAudio;
          if(Number.isFinite(audio?.volume))media.volume=Math.max(0,Math.min(1,audio.volume));
          if(audio?.muted||media.volume===0)notice.textContent='游戏已静音，可从工具栏调整音量。';
          await media.play();
          if(ready())update();
        }catch(e){
          if(!ready())return;
          notice.textContent=e.name==='NotAllowedError'?'请再按一次播放。':e.message||'暂时不能播放。';
        }finally{
          loading=toggle.disabled=false;
          if(ready())toggle.textContent=playing()?'暂停':'播放';
        }
      }
      const toggle=btn('播放',play,true);
      bar.append(toggle,track,time);
      return bar;
    }
    function open(spot){
      const v=current(),voice=v.ownVoice;
      const back=btn('返回文字稿',()=>go('post'));
      if(!voice){
        if(!v.open){
          panel(spot,'语音推推',el('p','本期已结束，这里没有保留的语音。'),group(btn('查看本期结果',()=>go('prize'),true)));
          return;
        }
        const input=el('input'),pick=btn('选择语音文件',()=>input.click(),true);
        input.type='file';input.accept='audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/ogg,audio/webm,.m4a,.aac';
        input.hidden=true;input.setAttribute('aria-label','从设备选择录音');
        input.onchange=async()=>{
          const file=input.files?.[0];
          if(!file||!here()||!spot.isConnected||v!==current())return;
          const n=generation;
          const ready=()=>generation===n&&here()&&spot.isConnected;
          pick.disabled=true;notice.textContent='正在本机读取语音…';
          try{
            const sound=await prepare(file);
            if(!ready())return;
            notice.textContent='';
            panel(spot,'先听一听，再发给自己',player(sound.samples,null,sound.clip),
              el('p','确认后语音会保存在本机存档。只有你能听，转发到年终话题需要单独确认。'),
              el('p','这一步不参评，也不会把文字草稿一起发出。'),
              group(btn('换一段',()=>go('voice')),back,btn('确认发送给自己',()=>confirm('voiceSend',{clip:sound.clip,privateOnly:true}),true)));
          }catch(e){
            if(ready())notice.textContent=e.message||'没能读懂这段语音。';
          }finally{input.value='';pick.disabled=false;}
        };
        panel(spot,'第一步 · 发一条语音推推',el('p','选一段自己的录音，讲讲 2012 年难忘的事。请别说出真实姓名、学校或联系方式。'),
          el('p','先在这里试听，确认后发给自己。再带上 '+tag+' 转发，才会送去评审。','voiceTip'),
          el('p','本机每期可留一条，0.5 至 10 秒，最多 3 MB。支持 WAV 等浏览器能读的录音。'),
          group(input,back,pick));
        return;
      }
      const forwarded=v.entries.some(e=>e.voiceId===voice.id);
      const state=forwarded?'已转发到年终话题。可以到「我的投稿」查看审核状态或撤回转发。':
        !v.open?'这一期已经截稿。原语音仍可自己收听或移除。':v.entries.length?'本期另有投稿，想改投语音可以先撤回那一篇。':
        '原语音仅自己可听。带上 '+tag+' 转发到话题后才会参评。';
      const remove=()=>panel(spot,'确定移除原语音？',
        el('p','移除后不能恢复，已转发的语音也会撤下。'),
        el('p',v.finished?'已公布的获奖结果和收据保留。':'结果公布前撤下的语音不再参评。'),
        group(btn('保留语音',()=>go('voice')),btn('确定移除',()=>confirm('voiceRemove',{id:voice.id}),true)));
      const share=()=>{
        const input=el('input');
        input.type='text';input.maxLength=24;input.autocomplete='off';
        input.setAttribute('aria-label','转发话题');input.placeholder=tag;
        const again=()=>go('voice');
        const check=()=>{
          if(input.value!==tag){notice.textContent='请完整输入 '+tag+'，前后都要有 # 号。';input.focus();return;}
          notice.textContent='';
          panel(spot,'要把这段语音转发到 '+tag+' 吗？',player(voice.samples,{id:voice.id}),
            el('p','转发后评审可以收听。通过后，其他小盒子可以在话题墙听到你的声音，也能看到本期编号和日期。'),
            el('p','声音可能让人认出你。请只分享自己的声音，确认内容适合公开。'),
            group(btn('取消转发',again),btn('同意公开并转发',()=>confirm('post',{voiceId:voice.id,tag,publish:true}),true)));
        };
        const field=el('label','','voiceTag');field.append(el('strong','转发话题'),input);
        panel(spot,'第二步 · 带上话题转发',el('p','在下面输入 '+tag+'，再预览这条转发。'),
          field,el('p','原语音仍然保留。撤回转发只会让它离开话题墙。'),
          group(btn('先不转发',again),btn('预览转发',check,true)));
        input.focus();
      };
      const actions=group(btn('移除原语音',remove),back);
      if(v.open&&!v.entries.length)actions.append(btn('转发语音',share,true));
      else if(v.entries.length)actions.append(btn('查看我的投稿',()=>go('mine'),true));
      panel(spot,'我的语音推推',player(voice.samples,{id:voice.id}),el('p',state,'voiceTip'),actions);
    }
    function mine(spot,entry){
      const v=current();
      const remove=()=>panel(spot,'撤回这条语音转发？',
        el('p','原语音仍保留在「我的语音」。'+(v.finished?'已公布的奖励保留。':'撤回后不再参评。')),
        group(btn('保留转发',()=>go('mine')),btn('确定撤回',()=>confirm('withdraw',{id:entry.id}),true)));
      spot.append(el('b',tag+' · '+(entry.state==='pending'?'待审核':'已通过审核')),
        player(entry.voiceSamples,{id:entry.voiceId}),
        el('p',entry.state==='pending'?'只有你和评审可以听到这条转发。':'话题墙可按本期编号收听这条语音。'),
        group(btn('撤回转发',remove),btn('我的语音',()=>go('voice')),btn('去话题墙',()=>go('wall'),true)));
    }
    function wall(spot,card,entry,title){
      const {number,submitted,voiceSamples}=entry;
      card.className+=' yearPrint';
      const show=()=>panel(spot,title,el('strong',tag+' · 语音转发'),player(voiceSamples,{number,submitted}),
        el('p','点播放收听。离开此页会停止播放。'),group(btn('返回话题墙',()=>go('wall'),true)));
      const listen=btn('听语音',show);
      listen.setAttribute('aria-label','听 '+number+' 号的语音');
      card.append(el('b',length(voiceSamples),'yearSeconds'),el('strong',title),listen);
    }
    return {stop,open,mine,wall};
  }
  root.BoxYearVoice={create,count};
})(window);
