// 目录不推进任务。打开指定文章时服务器在会话所在房间内取回正文。
import {ApiError} from './auth.mjs';
import {mookShelf} from './mook-shelf.mjs';
import {MOOK,MOOK_DATES} from './studio-stories.mjs';
import {CRAFT_RECIPES} from './craft-catalog.mjs';

const publications={
  hall:{scene:'townHall',title:'议事厅 · 公民小册',intro:'巴拉布市长的两封信',
    about:'本地版只需阅读，不要求提供邮箱、密码或其他个人资料。',articles:[
      {id:'rules',action:'rulesRead',title:'盒子世界公民守则',source:'议事厅 · 公民守则（本地版）',art:'townHall',
        body:'一、遇见新朋友，打个招呼再邀请。不同意组队、交换或对战，也要尊重对方的决定。\n二、在公共场景、故事泡泡机和展示墙，分享自己的作品，不公布别人的隐私。\n三、购买前先看清价格和币种，拒绝用现实中的钱或账号交换道具。\n四、不索取、不外借盒号密码。遇到麻烦先离开对话，再向可信的维护者求助。',
        note:'读完后打开任务书，回去和巴拉布市长说说话吧。'},
      {id:'protection',action:'protectionRead',title:'盒号保护与找回',source:'议事厅 · 盒号保护（本地版）',art:'townHall2',
        body:'你的盒号就是回到盒子世界的门牌号。记好自己的号码，密码只在你信任的游戏登录页输入，不写在聊天、来信或投稿里。\n如果临时借用别人的电脑，离开前记得退出登录。\n忘了密码怎么办？登录页的「找回密码」会提示联系当前服务器管理员核实身份。不要把密码发给任何人。',
        note:'原用户中心未接入。本页只记录阅读进度，不采集或绑定邮箱，也不重置密码。'}
    ]},
  help:{scene:'townHall',title:'帮助中心',action:'helpRead',articles:[
    {id:'basics',title:'盒子世界操作小帮手',art:'townHall',source:'议事厅 · 帮助中心',
      body:'丢失盒号或忘记密码，请按登录页的「找回密码」提示联系当前服务器管理员核实身份。',
      note:'不要向他人提供密码或验证码。'}
  ]},
  diy:{scene:'factory',title:'DIY 创意工厂',intro:'工作台 · 五种盒帽的材料与做法',action:'diyRead',
    about:'本地作品册：阅读不消耗任何材料。实际制作请点击工厂里的工具桌，打开公民打造。',
    articles:CRAFT_RECIPES.map(recipe=>({
      id:recipe.id,title:recipe.name,source:'公民打造 · 盒帽',art:'factory',cap:recipe.id,
      body:'每顶需要的材料：\n'+recipe.materials.map(m=>'　'+m.name+' × '+m.quantity).join('\n')+
        '\n\n制作费用：'+recipe.coins+' 盒币。\n集齐材料后，在公民打造的帽子栏选中「'+recipe.name+'」，核对库存和费用再制作。',
      note:'阅读作品册与实际打造是两个不同的任务。已拥有的盒帽不会重复出售。'
    }))},
  mook:{scene:'book',title:'MOOK · 盒子生活志',action:'mookRead',articles:MOOK,dates:MOOK_DATES,
    intro:'啾啾主编 · 录像回忆特刊',about:'根据三集游戏录像整理的本地特刊。下方为旧版期号索引，原刊正文未收录。'}
};
export function createReaderStore({db,now,markRulesRead,requireProfile,persist,getLiveActor,recordSceneStep,transaction}){
  db.exec(`CREATE TABLE IF NOT EXISTS mook_reads(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    issue INTEGER NOT NULL CHECK(issue BETWEEN 35 AND 49), first_read INTEGER NOT NULL,
    PRIMARY KEY(account,issue)
  ) STRICT;`);
  const history=db.prepare('SELECT issue FROM mook_reads WHERE account=?');
  const mark=db.prepare('INSERT INTO mook_reads VALUES(?,?,?) ON CONFLICT(account,issue) DO NOTHING');
  function shelf(account){
    const read=new Set(history.all(account).map(r=>r.issue));
    return mookShelf.map(({id,number,label,date})=>({id,number,label,date,seen:read.has(number)}));
  }
  function locate(account,key,context){
    const p=requireProfile(account),pub=typeof key==='string'&&Object.hasOwn(publications,key)&&publications[key];
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    const cafe=key==='mook'&&p.scene==='coffee2';
    if(!pub||!live||p.server!==live.server||p.scene!==live.scene||(!cafe&&pub.scene!==p.scene)||
       key==='mook'&&(p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null))
      throw new ApiError(409,'READER_SCENE','请到对应场景连接成功后再阅读。');
    return {p,pub,identity:{account,server:p.server,scene:p.scene,publication:key}};
  }
  function getReader(account,key,context){
    const {identity,pub}=locate(account,key,context);
    return {...identity,...(key==='mook'?{issues:shelf(account)}:{}),title:pub.title,intro:pub.intro,about:pub.about,dates:pub.dates,
      entries:pub.articles.map(({id,title,art,source,cap})=>({id,title,art,source,...(cap?{cap}:{})}))};
  }
  function readArticle(account,body,context){
    const guide=body?.publication==='mook'&&typeof body.id==='string'&&body.id.startsWith('mook-');
    const scoped=guide||body?.publication==='mook'&&(body.scene!==undefined||body.server!==undefined);
    const fields=scoped?['publication','id','scene','server']:['publication','id'];
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!fields.includes(k))||
      typeof body.id!=='string'||typeof body.publication!=='string'||!Object.hasOwn(publications,body.publication))
      throw new ApiError(400,'READER_FIELDS','请选择书刊和文章。');
    return transaction(()=>{
      const {identity,pub,p}=locate(account,body.publication,context);
      if((scoped||p.scene==='coffee2')&&(p.scene!==body.scene||p.server!==body.server))
        throw new ApiError(409,'READER_SCENE','阅读点或站台已改变，请重新打开书架。');
      const article=(guide?mookShelf:pub.articles).find(v=>v.id===body.id);
      if(!article)throw new ApiError(404,'READER_ITEM','未收录这篇文章。');
      if(body.publication==='hall'&&article.id==='rules')markRulesRead(account);
      // 1030 specifically requires reading with 啾啾 in the book shop.
      // The shared café can add a read mark but cannot advance that task.
      const advanced=pub.scene===p.scene&&recordSceneStep(p,article.action||pub.action,article.id);
      if(guide)mark.run(account,article.number,now());
      return {...identity,article:{...article},advanced,...(guide?{seen:true}:{}),...(advanced?{profile:persist(p)}:{})};
    });
  }
  return {getReader,readArticle};
}
