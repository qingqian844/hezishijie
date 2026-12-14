import {P as e} from "../rainmaking/runtime/phaser.js";
import {M as t} from "../rainmaking/runtime/miniGame.js";

const Phaser=e, MiniGame=t, gameId='assemble_no7';
const images={
  head_t:'./assets/head_top_small.9ccb8c74.png',
  leg1:'./assets/leg1_small.4636ebe8.png',
  head_b:'./assets/head_bottom_small.3e650d41.png',
  leg3:'./assets/leg3_small.30676970.png',
  leg2:'./assets/leg2_small.3e2e2fbd.png',
  pipe:'./assets/pipe_small.4d2bdcbf.png',
  head_t_large:'./assets/head_top.bb255e10.png',
  leg1_large:'./assets/leg1.fdf5af52.png',
  head_b_large:'./assets/head_bottom.264a4f31.png',
  leg3_large:'./assets/leg3.ff068f15.png',
  leg2_large:'./assets/leg2.dc2ede33.png',
  pipe_large:'./assets/pipe.4cc1e96f.png',
  panel:'./assets/panel.507c35de.png',
  cell:'./assets/cell.e9c1901e.png',
  end:'./assets/end.fd7ca599.png'
};
const parts=['12021','12022','12023','12024','12025','12026'];
const ownsShip=profile=>profile?.inventory?.caps?.some(item=>Array.isArray(item)&&['no7','10020'].includes(String(item[0])));
const message='WOW！打开背包，驾着银河7号，去矿\n场寻找宝石吧！祝你好运！';

// Episode 1 24:47. The storage cells and the silhouettes are in different orders.
// The top and bottom of the cabin overlap, so use their exposed bands for tapping.
class Assembly extends MiniGame {
  component={};
  config={
    cells:[{x:226,y:195},{x:349,y:195},{x:226,y:321},{x:349,y:321},{x:226,y:447},{x:349,y:447}],
    parts:[
      {pic:'leg1',cell:4,bigX:715,bigY:426},
      {pic:'leg2',cell:0,bigX:546,bigY:397},
      {pic:'leg3',cell:2,bigX:773,bigY:385.5},
      {pic:'pipe',cell:5,bigX:649,bigY:380.5},
      {pic:'head_b',cell:3,bigX:652,bigY:264,band:279,height:116},
      {pic:'head_t',cell:1,bigX:652,bigY:211,band:160,height:119}
    ]
  };
  storage={data:{},assembled:0};

  preload(){
    for(const [key,file] of Object.entries(images))this.load.image(key,new URL(file,import.meta.url).href);
    for(const key of ['continueBG','continueBG_active','seeText']){
      this.load.svg(key,new URL('./assets/public/svg/'+key+'.svg',import.meta.url).href,{scale:key==='seeText'?1.125274725274725:1});
    }
  }

  createBackGround(){
    const bg=this.component.backGround;
    bg.panel=this.add.image(512,309,'panel');
    bg.cells=this.config.cells.map(({x,y})=>this.add.image(x,y,'cell'));
    return [bg.panel,bg.cells];
  }

  createFrontGround(){
    const fg=this.component.frontGround;
    fg.parts=this.config.parts.map(({cell,pic})=>{
      const {x,y}=this.config.cells[cell],part=this.add.image(x,y,pic).setName(pic);
      // Narrow rods are only a few opaque pixels wide. Make the entire tile touchable.
      const rect=new Phaser.Geom.Rectangle(part.width/2-56,part.height/2-57,112,114);
      part.setInteractive(rect,Phaser.Geom.Rectangle.Contains);
      part.input.cursor='grab';
      part.on('pointerdown',()=>this.select(part));
      return part;
    });
    this.input.setDraggable(fg.parts);
    fg.bodies=this.config.parts.map(({bigX,bigY,pic})=>this.add.image(bigX,bigY,pic+'_large').setVisible(false));
    fg.zones=fg.bodies.map((body,index)=>{
      const def=this.config.parts[index];
      const zone=this.add.zone(body.x,def.band??body.y,body.width,def.height??body.height);
      zone.setRectangleDropZone(zone.width,zone.height);
      zone.on('pointerdown',()=>this.place(this.selected,zone));
      return zone;
    });
    return [fg.parts,fg.bodies,fg.zones];
  }

  createEndPanel(){
    const ui=this.component.endPanel;
    ui.completedImage=this.add.image(526,320,'end');
    ui.completedImage.preFX?.addShadow(-1,-2,undefined,1.5,5592405,2);
    ui.completedText=this.add.text(400,293,'',{fontFamily:'Microsoft YaHei, sans-serif',fontSize:'17px',color:'#211c1a',lineSpacing:4});
    ui.completedBtn=this.add.container();
    const button=ui.completedBtnBG_=this.add.image(595,413,'continueBG').setScale(.88,1).setOrigin(0).setInteractive({useHandCursor:true});
    button.on('pointerover',()=>button.setTexture('continueBG_active'));
    button.on('pointerout',()=>button.setTexture('continueBG'));
    button.on('pointerup',()=>{
      if(this.storage.saved)window.parent.postMessage({type:'box-world-close-game'},location.origin);
      else if(this.storage.retry)this.save();
    });
    ui.completedBtnText_=this.add.image(597,416,'seeText').setOrigin(0);
    ui.completedBtn.add([button,ui.completedBtnText_]);
    return [ui.completedImage,ui.completedText,ui.completedBtn];
  }

  async prepareGame(){
    const fg=this.component.frontGround;
    for(const part of fg.parts)part.disableInteractive().setVisible(false);
    const label=this.add.text(180,162,'正在读取背包…',{fontFamily:'Microsoft YaHei, sans-serif',fontSize:'17px',color:'#3e2b1b',wordWrap:{width:216,useAdvancedWrap:true}});
    try{
      const profile=await window.heziCoin.ready;
      this.actor=profile?.account;
      const data=await window.BoxAPI.request('/api/galaxy',{adoptProfile:false});
      if(!this.actor||data.profile?.account!==this.actor)throw Error('请重新登录后再组装。');
      if(data.galaxy?.assembled||ownsShip(data.profile)){label.setText('你已经拥有银河七号，\n请在背包里装备。');return;}
      if(!data.galaxy?.canAssemble||!parts.every(id=>data.galaxy.parts?.some(row=>row.id===id&&row.owned===1))){
        label.setText('请先在梦乡收集\n六件银河七号部件。');return;
      }
      const ticket=await window.heziCoin.begin(gameId);
      if(!ticket?.ticket||ticket.gameId!==gameId)throw Error('未取得组装凭证。');
      this.readyAt=ticket.startedLocallyAt+ticket.minDurationMs;
      label.destroy();
      for(const part of fg.parts){part.setVisible(true);part.input.enabled=true;}
      this.startGame();
    }catch(error){label.setText(error.message||'部件读取失败，请关闭后重试。');}
  }

  select(part){
    if(!this.started||part?.localAssembled||this.storage.completed)return;
    this.selected?.clearTint?.();
    this.selected=part;
    part?.setTint?.(0xffed95);
  }

  startGame(){
    if(this.started)return;
    this.started=true;
    const {frontGround:fg,FrontGround:layer}=this.component;
    this.input.on('dragstart',(_,part)=>{
      const i=fg.parts.indexOf(part);if(i<0||part.localAssembled)return;
      this.select(part);layer.bringToTop(fg.zones[i]);layer.bringToTop(part);
    });
    this.input.on('drag',(_,part,x,y)=>{
      if(fg.parts.includes(part)&&!part.localAssembled)part.setPosition(x,y);
    });
    this.input.on('drop',(_,part,zone)=>this.place(part,zone));
    this.input.on('dragend',(pointer,part)=>{
      const i=fg.parts.indexOf(part);if(i<0||part.localAssembled)return;
      const def=this.config.parts[i],home=this.config.cells[def.cell],zone=fg.zones[i];
      // If the finger covered another hit area, use the dragged piece's centre too.
      const near=(x,y)=>Math.abs(x-zone.x)<=zone.width/2+8&&Math.abs(y-zone.y)<=zone.height/2+8;
      if(near(part.x,part.y)||near(pointer?.x,pointer?.y))this.place(part,zone);
      else part.setPosition(home.x,home.y);
    });
  }

  place(part,zone){
    const fg=this.component.frontGround,index=fg.parts.indexOf(part);
    if(!this.started||this.storage.completed||index<0||part.localAssembled||fg.zones[index]!==zone)return;
    if(this.selected===part)this.select(null);
    part.localAssembled=true;
    part.disableInteractive().setVisible(false);
    zone.disableInteractive().setVisible(false);
    const body=fg.bodies[index].setVisible(true);
    const last=++this.storage.assembled===this.config.parts.length;
    this.tweens.chain({targets:body,tweens:[
      {scale:.5,duration:100},{scale:1.1,duration:300},
      {scale:1,duration:100,onComplete:()=>{if(last)this.endGame();}}
    ]});
  }

  endGame(){
    if(this.storage.completed)return;
    this.storage.completed=true;
    this.component.EndPanel.setPosition(0,-326).setVisible(true);
    this.component.endPanel.completedText.setText('组装完成，正在核对背包…');
    this.add.tween({targets:this.component.EndPanel,y:0,ease:'bounce.out',duration:1200}).play();
    const wait=this.readyAt-Date.now();
    if(wait>0)this.time.delayedCall(wait,()=>this.save());
    else this.save();
  }

  async save(){
    const ui=this.component.endPanel,state=this.storage;
    if(state.saved||state.saving)return;
    state.saving=true;state.retry=false;
    ui.completedImage?.disableInteractive();
    ui.completedText.setText('正在保存银河7号…');
    try{
      const data=await window.heziCoin.claimScore(6,{gameId,renew:false});
      if(!this.actor||data.profile?.account!==this.actor||!ownsShip(data.profile)||
          !(data.reward?.assemblyReceiptId||data.reward?.alreadyOwned))throw Error('等待核对背包');
      state.saved=true;
    }catch{
      // The claim may have committed before its reply was lost. Read first, never mint a replacement.
      try{
        const check=await window.BoxAPI.request('/api/galaxy',{adoptProfile:false});
        if(this.actor&&check.profile?.account===this.actor&&check.galaxy?.assembled&&ownsShip(check.profile)){
          window.BoxAPI.adopt(check.profile);state.saved=true;
        }
      }catch{}
    }finally{state.saving=false;}
    if(state.saved){ui.completedText.setText(message);return;}
    state.retry=true;
    ui.completedText.setText('银河7号未保存，请检查连接。\n点击图案或下方按钮重试。');
    ui.completedImage?.off?.('pointerup');
    ui.completedImage?.setInteractive().once('pointerup',()=>this.save());
  }
}

new Phaser.Game({type:Phaser.AUTO,width:1024,height:630,parent:'game_assemble_no7',
  transparent:true,disableContextMenu:true,scene:Assembly});
