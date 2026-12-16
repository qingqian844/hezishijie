// 目录不推进任务。打开指定文章时服务器在会话所在房间内取回正文。
import {ApiError} from './auth.mjs';
import {MOOK,MOOK_DATES} from './studio-stories.mjs';

const publications={
  mook:{scene:'book',title:'MOOK · 盒子生活志',action:'mookRead',articles:MOOK,dates:MOOK_DATES,
    intro:'啾啾主编 · 录像回忆特刊',about:'根据三集游戏录像整理的本地特刊。下方为旧版期号索引，原刊正文未收录。'}
};
export function createReaderStore({requireProfile,persist,getLiveActor,recordSceneStep,transaction}){
  function locate(account,key,context){
    const p=requireProfile(account),pub=typeof key==='string'&&Object.hasOwn(publications,key)&&publications[key];
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!pub||!live||p.server!==live.server||p.scene!==live.scene||pub.scene!==p.scene)
      throw new ApiError(409,'READER_SCENE','请到对应场景连接成功后再阅读。');
    return {p,pub,identity:{account,server:p.server,scene:p.scene,publication:key}};
  }
  function getReader(account,key,context){
    const {identity,pub}=locate(account,key,context);
    return {...identity,title:pub.title,intro:pub.intro,about:pub.about,dates:pub.dates,
      entries:pub.articles.map(({id,title,art,source})=>({id,title,art,source}))};
  }
  function readArticle(account,body,context){
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['publication','id'].includes(k))||
      typeof body.id!=='string'||typeof body.publication!=='string'||!Object.hasOwn(publications,body.publication))
      throw new ApiError(400,'READER_FIELDS','请选择书刊和文章。');
    return transaction(()=>{
      const {identity,pub,p}=locate(account,body.publication,context);
      const article=pub.articles.find(v=>v.id===body.id);
      if(!article)throw new ApiError(404,'READER_ITEM','未收录这篇文章。');
      const advanced=recordSceneStep(p,pub.action,article.id);
      return {...identity,article,advanced,...(advanced?{profile:persist(p)}:{})};
    });
  }
  return {getReader,readArticle};
}
