import {P as t} from "./runtime/phaser.js";
import {M as e} from "./runtime/miniGame.js";

const assets='./assets/',hud=assets+'public/';
const byId=id=>document.getElementById(id);
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const recipe=['H','H','O'];
const palette=['#ab79f2','#65d358','#41acff','#ffb832'];
const bestKey='box-rainmaking-best';
function bestScore(){
  try{return Math.max(0,Number(localStorage.getItem(bestKey))||0);}
  catch{return 0;}
}

// Keep the old 1024 × 630 stage, score formula, car, clock and help card.
// A tap steers the car, not the score. It must reach the chosen drop before
// the nozzle can take it, even if other drops lie across its route.
new t.Game({
  type:t.AUTO,width:1024,height:630,parent:'game_rainmaking',
  backgroundColor:'#35c1fe',disableContextMenu:true,
  physics:{default:'arcade',arcade:{debug:false,gravity:{x:0,y:0}}},
  scene:[class Rain extends e{
    component={};
    resource={};
    config={
      duration:180000,ballText:['H','H','O'],ballNum:12,
      ballStokeColor:[9469123,3060292,3698171,15899910],
      ballFillColor:[11439349,8317802,5026303,16701772]
    };
    storage={
      data:{},gameState:false,score:0,startTime:0,warningState:new Set(),
      currentDropColor:[],currentElementName:[]
    };
    preload(){
      this.load.image('coverImg',assets+'help.7d3f987e.jpg');
      this.load.image('car',assets+'car.9b5f6848.png');
      this.load.image('bg',assets+'bg.68dd597c.jpg');
      this.load.svg('scoreBoard',hud+'svg/popPerson.svg',{scale:1.125274725274725});
      this.load.image('clock',hud+'clock.png');
      this.load.image('ballHighlight',assets+'ball_highlight.789eba49.png');
      this.load.atlas('processBar_bg',hud+'processBarBG.png',hud+'processBar.json');
      this.load.atlas('processBar_fill',hud+'processBarFill.png',hud+'processBar.json');
      this.load.svg('end',hud+'svg/end.svg',{scale:1.125274725274725});
      this.load.audio('waterdrop',[assets+'waterdrop.25515945.mp3']);
      this.load.audio('countdown',[assets+'countdown.9ac24259.mp3']);
    }
    createBackGround(){
      const bg=this.component.backGround.bg=this.add.sprite(512,315,'bg');
      return [bg];
    }
    createFrontGround(){
      const fg=this.component.frontGround;
      fg.ballGroup=this.add.container();
      fg.car=this.physics.add.image(512,315,'car').setCollideWorldBounds(true);
      fg.mark=this.add.circle(0,0,32).setStrokeStyle(4,0x16486a).setVisible(false);
      return [fg.ballGroup,fg.car,fg.mark];
    }
    createHUD(){
      const h=this.component.hud;
      h.bar=this.add.nineslice(330,20,'processBar_bg','processBarBG.png',55,55,0,14).setOrigin(0).setScale(.5818181818181818);
      h.bar.width=726;
      h.fill=this.add.nineslice(330,22,'processBar_fill','processBarFill.png',44,44,0,8).setOrigin(0).setScale(.5909090909090909);
      h.fill.width=710;
      h.clock=this.add.image(280,4,'clock').setScale(.5909090909090909).setOrigin(0);
      return [h.bar,h.fill,h.clock];
    }
    createRankUI(){
      const r=this.component.rankUI,style={font:'16px Arial',color:'#000000'};
      r.scoreBoard=this.add.image(5,6,'scoreBoard').setOrigin(0);
      r.bestScoreText=this.add.text(74,12,'最高分：',style);
      r.currentScoreText=this.add.text(74,46,'目前得分：',style);
      r.bestScoreNumText=this.add.text(172,14,String(bestScore()),style).setOrigin(.5,0);
      r.scoreNumText=this.add.text(172,48,'0',style).setOrigin(.5,0);
      return [r.scoreBoard,r.bestScoreText,r.currentScoreText,r.bestScoreNumText,r.scoreNumText];
    }
    createStartPanel(){
      const c=this.component.startPanel;
      c.shade=this.add.rectangle(0,0,1024,630,0).setOrigin(0).setAlpha(.5);
      c.cover=this.add.image(204,104,'coverImg').setOrigin(0).setScale(.843);
      c.border=this.add.graphics().lineStyle(8,0,1).strokeRoundedRect(200,100,600,426,10);
      return [c.shade,c.cover,c.border];
    }
    createEndPanel(){
      const c=this.component.endPanel;
      c.endPanel=this.add.image(512,315,'end').setOrigin(.5);
      c.endText=this.add.text(512,255,'',{
        font:'bold 18px Microsoft YaHei, sans-serif',color:'#094663',
        align:'center',lineSpacing:10,wordWrap:{width:364,useAdvancedWrap:true}
      }).setOrigin(.5);
      return [c.endPanel,c.endText];
    }
    prepareGame(){
      const r=this.resource;
      r.cursors=this.input.keyboard.createCursorKeys();
      r.dropSnd=this.sound.add('waterdrop');r.warningSnd=this.sound.add('countdown');
      const canvas=this.game.canvas;
      const ui=this.ui={start:byId('launch'),intro:byId('intro'),hud:byId('recipe'),
        hint:byId('hint'),slots:[...byId('slots').children],time:byId('remaining'),
        actions:byId('actions'),leave:byId('leave'),again:byId('again'),retry:byId('retry'),summary:byId('summary'),status:byId('status')};
      ui.start.onclick=ui.again.onclick=()=>this.openRound();
      ui.retry.onclick=()=>this.settle();
      ui.leave.onclick=()=>window.parent.postMessage({type:'box-world-close-game'},location.origin);
      const point=ev=>{
        if(!this.storage.gameState||ev.isPrimary===false||ev.button!==0)return;
        const rect=canvas.getBoundingClientRect();
        if(!rect.width||!rect.height)return;
        ev.preventDefault();
        this.aim((ev.clientX-rect.left)*1024/rect.width,(ev.clientY-rect.top)*630/rect.height);
      };
      const reset=()=>{this.clearAim();this.input.keyboard.resetKeys();};
      canvas.addEventListener('pointerdown',point);
      window.addEventListener('blur',reset);
      this.events.once('shutdown',()=>{
        this.closed=true;
        canvas.removeEventListener('pointerdown',point);window.removeEventListener('blur',reset);
      });
      this.component.StartPanel.setVisible(true);
      ui.start.disabled=false;
    }
    async openRound(){
      if(this.closed||this.pending||this.storage.gameState||(!this.ui.actions.hidden&&this.ui.again.disabled))return;
      this.pending=true;
      const {start,again,status,retry}=this.ui;
      start.disabled=again.disabled=retry.disabled=true;
      status.textContent='准备出发…';
      try{
        // The instructions and the result panel should not run down a ticket.
        const ticket=await window.heziCoin.begin('rainmaking');
        if(!ticket?.ticket||ticket.gameId!=='rainmaking')throw Error('missing_ticket');
        if(!this.closed)this.startGame();
      }catch(error){
        status.textContent=window.heziCoin.msg(error,'开局');
      }finally{
        this.pending=false;
        start.disabled=again.disabled=retry.disabled=false;
      }
    }
    startGame(){
      const {frontGround:fg,EndPanel,StartPanel}=this.component,s=this.storage;
      fg.ballGroup.removeAll(true);
      fg.car.setVelocity(0);fg.car.setPosition?.(512,315);fg.car.setFlipX?.(false);
      this.clearAim();
      EndPanel.setVisible(false);StartPanel.setVisible(false);
      s.gameState=true;s.score=0;s.startTime=Date.now();
      s.currentDropColor=[];s.currentElementName=[];s.warningState.clear();
      this.saved=false;
      if(this.ui){
        this.ui.intro.hidden=this.ui.actions.hidden=true;
        this.ui.hud.hidden=false;this.ui.status.textContent='';this.ui.summary.textContent='';
        this.ui.time.textContent='3:00';this.paintSlots('点水滴吸取 · 同色加分');
      }
      for(let i=0;i<this.config.ballNum;i++)this.generateDrop();
    }
    clearAim(){
      this.target=null;
      this.component.frontGround.mark?.setVisible(false);
    }
    aim(x,y){
      if(!this.storage.gameState||!Number.isFinite(x)||!Number.isFinite(y))return;
      const fg=this.component.frontGround;
      let drop=null,nearest=36;
      for(const b of fg.ballGroup.getAll()){
        if(!b.getData('ready'))continue;
        const d=Math.hypot(b.x-x,b.y-y);
        if(d<nearest){nearest=d;drop=b;}
      }
      if(drop){x=drop.x;y=drop.y;}
      // The 95 × 30 nozzle is centered 54 px below the center of the car.
      this.target={x:clamp(x,75,949),y:clamp(y-54,69,561),drop};
      fg.mark.setPosition(x,y).setVisible(true);
    }
    touches(b,car){
      const dx=Math.max(0,Math.abs(car.x-b.x)-47.5);
      const dy=Math.max(0,Math.abs(car.y+54-b.y)-15);
      return b.getData('ready')&&dx*dx+dy*dy<=625;
    }
    drive(delta){
      const {car,ballGroup}=this.component.frontGround;
      const keys=this.resource.cursors;
      let vx=0,vy=0;
      if(keys.left.isDown||keys.right.isDown||keys.up.isDown||keys.down.isDown||keys.space.isDown){
        this.clearAim();
        vx=keys.left.isDown?-300:keys.right.isDown?300:0;
        vy=keys.up.isDown?-300:keys.down.isDown?300:0;
        if(keys.space.isDown){
          for(const b of ballGroup.getAll().slice())if(this.touches(b,car))this.destroyDrop(b);
        }
      }else if(this.target){
        const {x,y,drop}=this.target;
        const dx=x-car.x,dy=y-car.y,d=Math.hypot(dx,dy);
        if(d<=8){
          this.clearAim();
          if(drop&&this.touches(drop,car))this.destroyDrop(drop);
        }else{
          const speed=Math.min(300,d*1000/clamp(delta||16,16,100));
          vx=speed*dx/d;vy=speed*dy/d;
        }
      }
      car.setVelocity(vx,vy);
      if(Math.abs(vx)>1)car.setFlipX(vx>0);
    }
    update(time,delta){
      const s=this.storage;
      if(!s.gameState)return;
      const left=this.config.duration-(Date.now()-s.startTime);
      if(left<=0){this.endGame();return;}
      const seconds=Math.ceil(left/1000);
      if(this.ui){
        const stamp=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
        if(this.ui.time.textContent!==stamp)this.ui.time.textContent=stamp;
      }
      this.component.hud.fill.width=left/this.config.duration*710;
      if(seconds<=5&&!s.warningState.has(seconds)){
        s.warningState.add(seconds);this.resource.warningSnd.play();
      }
      this.drive(delta);
      this.component.rankUI.scoreNumText.setText(String(s.score));
    }
    generateDrop(){
      const group=this.component.frontGround.ballGroup,all=group.getAll();
      // 只统计存活与正在出现的球；快速连吸时不让淡出中的球占用名额。
      const live=all.filter(b=>!b.getData('gone'));
      const free=(x,y)=>!live.some(b=>Math.abs(b.getData('x')-x)<=52&&Math.abs(b.getData('y')-y)<=52);
      let x,y;
      for(let n=0;n<32;n++){
        x=t.Math.Between(50,950);y=t.Math.Between(150,580);
        if(free(x,y))break;
      }
      if(!free(x,y)){
        // The 8 × 4 fallback has spacing > 2 × 52; 11 balls cannot cover it.
        outer:for(let a=60;a<=940;a+=125)for(let b=160;b<=565;b+=130){
          if(free(a,b)){x=a;y=b;break outer;}
        }
      }
      const choose=(list,k,max)=>{
        const choices=list.filter(i=>live.filter(b=>b.getData(k)===i).length<max);
        return choices[t.Math.Between(0,choices.length-1)];
      };
      const color=choose([0,1,2,3],'color',4),element=choose([0,1,2],'elementName',5);
      const b=this.add.container(x,y-10).setSize(50,50).setAlpha(0).setScale(.1);
      b.setData({x,y,color,elementName:element,ready:false,gone:false});
      group.add(b);
      const disk=this.add.graphics().fillStyle(this.config.ballFillColor[color],.9).fillCircle(0,0,25)
        .lineStyle(3,this.config.ballStokeColor[color],.9).strokeCircle(0,0,23);
      const letter=this.add.text(0,0,this.config.ballText[element],{font:'bold 24px Arial',color:'#ffffff'})
        .setStroke('rgba(0,0,0,.4)',4).setOrigin(.5);
      b.add([disk,this.add.image(0,0,'ballHighlight'),letter]);
      this.tweens.add({targets:b,duration:300,alpha:1,y,scale:1,onComplete:()=>b.setData('ready',true)});
    }
    destroyDrop(b){
      if(!b.getData('ready')||!this.storage.gameState)return;
      b.setData('ready',false);b.setData('gone',true);
      const sound=this.resource.dropSnd;
      if(!sound.isPlaying)sound.play();
      const s=this.storage;
      s.currentDropColor.push(b.getData('color'));
      s.currentElementName.push(this.config.ballText[b.getData('elementName')]);
      this.tweens.add({targets:b,duration:300,alpha:0,y:b.y-10,scale:.1,onComplete:()=>b.destroy()});
      this.generateDrop();this.judge();
    }
    paintSlots(message){
      if(!this.ui)return;
      const {currentElementName:names,currentDropColor:colors}=this.storage;
      this.ui.slots.forEach((slot,i)=>{
        slot.textContent=names[i]||recipe[i];
        slot.style.backgroundColor=palette[colors[i]]||'';
        slot.className=names[i]?names[i]===recipe[i]?'filled':'miss':names.length===i?'next':'';
      });
      this.ui.hint.textContent=message;
    }
    judge(){
      const s=this.storage,names=s.currentElementName;
      if(names.length<3){
        const ok=names.every((n,i)=>n===recipe[i]);
        this.paintSlots(ok?'下一个：'+recipe[names.length]+' 水滴':'顺序错了 · 集满三个重来');
        return;
      }
      const gain=recipe.every((n,i)=>n===names[i])?100*(4-new Set(s.currentDropColor).size):0;
      s.score+=gain;
      s.currentDropColor=[];s.currentElementName=[];
      this.paintSlots(gain?'降雨成功！ +'+gain+' 分':'再试一次 · H → H → O');
    }
    endGame(){
      const s=this.storage,c=this.component;
      if(!s.gameState)return;
      s.gameState=false;this.clearAim();
      const best=Math.max(bestScore(),s.score);
      try{localStorage.setItem(bestKey,String(best));}catch{}
      c.rankUI.bestScoreNumText.setText(String(best));
      c.rankUI.scoreNumText?.setText(String(s.score));
      c.frontGround.car.setVelocity(0);
      c.EndPanel.setVisible(true);
      if(this.ui){
        this.ui.hud.hidden=true;
        this.ui.actions.hidden=false;
      }
      this.settle();
    }
    async settle(){
      if(this.closed||this.pending||this.saved||this.storage.gameState||this.ui?.actions.hidden)return;
      this.pending=true;
      let canRestart=false;
      const {endText}=this.component.endPanel,score=this.storage.score;
      const result=text=>{
        endText.text=text;
        if(this.ui)this.ui.summary.textContent=text;
      };
      if(this.ui){
        this.ui.retry.hidden=true;this.ui.again.disabled=true;this.ui.leave.disabled=true;
      }
      result('本局 '+score+' 分\n正在等服务器结算…');
      try{
        const data=await window.heziCoin.claimScore(score,{gameId:'rainmaking',renew:false});
        if(this.closed)return;
        this.saved=canRestart=true;
        result('本局 '+score+' 分 · 已保存 '+data.reward.coins+' 盒币'+
          (data.sagaStage===7?'\n水淹七军 · 回车站找烦不怕领奖':'\n同色水滴能拿更高分哦！'));
      }catch(error){
        if(this.closed)return;
        const code=String(error?.code||'').toLowerCase();
        const invalid=/ticket|auth|session/.test(code);
        canRestart=invalid;
        result(code==='ticket_used'?'本局已经结算，请查看背包余额。':window.heziCoin.msg(error));
        if(this.ui)this.ui.retry.hidden=invalid;
      }finally{
        this.pending=false;
        if(this.ui){this.ui.again.disabled=!canRestart;this.ui.leave.disabled=false;}
      }
    }
  }]
});
