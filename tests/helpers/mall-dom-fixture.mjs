import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {CATALOG} from '../../server/catalog.mjs';
const source=fs.readFileSync(new URL('../../public/legacy/canvas/mall/mall.js',import.meta.url),'utf8');
const storeSource=fs.readFileSync(new URL('../../public/legacy/canvas/mall/local-mall-store.js',import.meta.url),'utf8');
const htmlSource=fs.readFileSync(new URL('../../public/legacy/canvas/mall/mall.html',import.meta.url),'utf8');
export const settle=()=>new Promise(resolve=>setImmediate(resolve));
export async function createMallFixture({catalogReady,hash='',gearParent,envoy}={}){
 const delegates=[],purchases=[],dialogs=[];let profile={account:'100001',server:1,scene:'1',revision:1,coins:200000,skin:'lightblue',inventory:{caps:[],transports:[],items:[]}};
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 const simple=(node,selector)=>selector.startsWith('#')?node.id===selector.slice(1):selector.startsWith('.')?node.className.split(/\s+/).includes(selector.slice(1)):node.tagName===selector;
 function matches(node,selector){const tokens=selector.trim().split(/\s+/);if(!simple(node,tokens.pop()))return false;let ancestor=node.parentNode;while(tokens.length){const token=tokens.pop();while(ancestor&&!simple(ancestor,token))ancestor=ancestor.parentNode;if(!ancestor)return false;ancestor=ancestor.parentNode;}return true;}
 function addEventListener(type,fn){((this.events??={})[type]??=[]).push(fn);}
 class Element{
  addEventListener(type,fn){addEventListener.call(this,type,fn);}
  contains(node){return node===this||descendants(this).includes(node);}
  constructor(tag){this.tagName=tag;this.id='';this.className='';this.children=[];this.parentNode=null;this.dataset={};this.style={};this.attributes={};this.disabled=false;this.value='';this.events={};this._text='';this.htmlValue='';}
  get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this.replaceChildren();this._text=String(value);}
  get isConnected(){return this===document.body||Boolean(this.parentNode?.isConnected);}
  append(...nodes){for(const node of nodes){if(node.parentNode)node.remove();node.parentNode=this;this.children.push(node);}}
  replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}
  setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
  querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(value=>matches(node,value)));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  fire(type){const event={target:this,preventDefault(){},stopPropagation(){}};for(const fn of this.events[type]||[])fn.call(this,event);for(const delegate of delegates){if(delegate.type!==type)continue;for(let node=this;node&&node!==document.body;node=node.parentNode)if(delegate.selector.split(',').some(value=>matches(node,value))){delegate.fn.call(node,event);break;}}}
  click(){if(!this.disabled)this.fire('click');}
 }
 const document={addEventListener,createElement:tag=>new Element(tag),querySelector:selector=>document.body.querySelector(selector),querySelectorAll:selector=>document.body.querySelectorAll(selector)};document.body=new Element('body');
 function element(tag,id,className,parent=document.body){const node=new Element(tag);node.id=id||'';node.className=className||'';parent.append(node);return node;}
 for(const id of ['coin','mallPointsBalance','atmWrap','atmFrame','atmHot','pvName','pvItem','mallList','mallRecent','pageList'])element('div',id);
 // Read actual production control IDs, labels, disabled state and image URLs.
 // This VM helper proves handlers and markup only; it does not simulate CSS paint.
 const readAttributes=(node,attributes)=>{for(const match of attributes.matchAll(/([\w-]+)='([^']*)'/g)){if(match[1]==='class')node.className=match[2];else node.setAttribute(match[1],match[2]);}node.disabled=/(?:^|\s)disabled(?:\s|$)/.test(attributes);};
 for(const match of htmlSource.matchAll(/<div class='([^']*\bmallTab\b[^']*)' id='(tab(?:Rec|Sq|Jt|Dj))'([^>]*)>([\s\S]*?)<\/div>/g)){
  const node=element('div',match[2],match[1]);readAttributes(node,match[3]);
  for(const imageMarkup of match[4].matchAll(/<img([^>]*)\/>/g)){const image=element('img','', '',node);readAttributes(image,imageMarkup[1]);image.src=image.getAttribute('src');}
 }
 assert.equal(document.querySelectorAll('.mallTab').length,4,'actual HTML supplies all four tabs');
 const rec=htmlSource.match(/<div id="mallRecommendations"[^>]*>([\s\S]*?)<\/div>/);
 const group=element('div','mallRecommendations');
 for(const match of rec[1].matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)){
  const attrs=match[1],node=element('button',attrs.match(/\bid="([^"]+)"/)?.[1],'',group);
  node.dataset.page=attrs.match(/data-page="([^"]+)"/)[1];
  node.textContent=match[2];node.hidden=/\bhidden\b/.test(attrs);
 }
 if(rec[1].includes('id="mallZodiacNote"'))element('span','mallZodiacNote','',group).hidden=true;
 const categoryMarkup=htmlSource.match(/<div id='mallCommunityCategories'([^>]*)>([\s\S]*?)<\/div>/);
 assert.ok(categoryMarkup,'actual HTML supplies community subcategories');
 const categories=element('div','mallCommunityCategories');readAttributes(categories,categoryMarkup[1]);
 for(const match of categoryMarkup[2].matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)){
  const attributes=match[1],id=attributes.match(/\bid='([^']+)'/)?.[1];assert.ok(id);const node=element('button',id,'',categories);readAttributes(node,attributes);node.textContent=match[2].replace(/<[^>]*>/g,'');
 }
 const avatar=element('div','pvAvatar'),box=element('div','pvBox','box',avatar);element('div','','spriteFace',box);element('div','','spriteMouth',box);element('div','','foot',avatar);element('div','pvWear','wearBox',avatar);
 for(const match of htmlSource.matchAll(/<path id='(pvWall)'/g))element('path',match[1],'',avatar);
 class Query{
  constructor(nodes){this.nodes=nodes;}
  html(value){for(const node of this.nodes){node.htmlValue=String(value);if(node.id==='pvName')node.textContent=value;if(node.id==='pvWear'){node.replaceChildren();const match=String(value).match(/src='([^']+)'/);if(match){const image=new Element('img');image.src=match[1];node.append(image);}}}return this;}
  text(value){for(const node of this.nodes)node.textContent=value;return this;}
  css(key,value){for(const node of this.nodes)typeof key==='string'?node.style[key]=value:Object.assign(node.style,key);return this;}
  hide(){return this.css('display','none');}show(){return this.css('display','block');}
  empty(){for(const node of this.nodes)node.replaceChildren();return this;}
  append(value){for(const node of this.nodes){if(typeof value==='string'){const match=value.match(/<div id='([^']+)' class='([^']+)'>([^<]+)<\/div>/);assert.ok(match,'Only the module page controls use HTML append');const page=new Element('div');page.id=match[1];page.className=match[2];page.textContent=match[3];node.append(page);}else node.append(value);}return this;}
  remove(){for(const node of this.nodes)node.remove();return this;}
  attr(key,value){for(const node of this.nodes){node.setAttribute(key,value);if(key==='src')node.src=value;}return this;}
  click(fn){for(const node of this.nodes)(node.events.click??=[]).push(fn);return this;}
  on(type,selector,fn){delegates.push({type,selector,fn});return this;}
  removeClass(name){for(const node of this.nodes)node.className=node.className.split(/\s+/).filter(value=>value!==name).join(' ');return this;}
  addClass(name){for(const node of this.nodes)node.className=[...new Set([...node.className.split(/\s+/),name])].join(' ');return this;}
  closest(selector){const found=[];for(const original of this.nodes)for(let node=original;node;node=node.parentNode)if(matches(node,selector)){found.push(node);break;}return new Query(found);}
  data(key){const value=this.nodes[0]?.dataset[key];return /^\d+$/.test(String(value))?Number(value):value;}
  each(fn){this.nodes.forEach(node=>fn.call(node));return this;}
 }
 const $=selector=>{if(typeof selector==='function'){selector();return new Query([]);}if(selector===document)return new Query([document]);return new Query(selector instanceof Element?[selector]:document.querySelectorAll(selector));};
 const context={window:null,document,addEventListener,$,Promise,console,parseInt,item:[],mallStorage:{getItem(key){return key==='coin'?String(profile.coins):key==='skin'?profile.skin:JSON.stringify(profile.inventory[{bpCapList:'caps',bpTransList:'transports',bpItemList:'items'}[key]]||[]);}},swal(...args){dialogs.push(args);return Promise.resolve(typeof args[0]==='object'?true:undefined);},heziCoin:{paint(value){document.querySelector('#coin').textContent=String(value);},msg:()=> '购买未完成'},BoxMallStore:{ready:catalogReady||Promise.resolve({items:JSON.parse(JSON.stringify(CATALOG))}),read:()=>profile,purchase(itemId){return new Promise((resolve,reject)=>purchases.push({itemId,resolve(value){profile=value.profile;document.querySelector('#coin').textContent=String(profile.coins);resolve(value);},reject}));}}};context.window=context;context.parent=context;context.location={hash,origin:'http://local.test'};
 if(gearParent){
  assert.match(htmlSource,/<nav id='mallTravelGear' hidden/);
  element('nav','mallTravelGear').hidden=true;context.parent=gearParent;
 }
 // Run the production mall compatibility store, including its catalog view.
 // Only authenticated transport replies are stubbed; catalog order stays real.
 const purchase=context.BoxMallStore.purchase,errorMessage=context.heziCoin.msg;
 context.BoxAPI={getProfile:()=>profile,requireSession:async()=>profile,adopt:value=>{profile=value;},refresh:async()=>profile,
  request(path,options){if(path==='/api/session')return Promise.resolve({profile});if(path==='/api/catalog')return catalogReady||Promise.resolve({items:JSON.parse(JSON.stringify(CATALOG))});if(path==='/api/shop/purchase')return purchase(options.body.itemId);throw Error('Unexpected mall request '+path);}};
 if(envoy){
  profile=envoy.profile;
  const request=context.BoxAPI.request;
  context.BoxAPI.request=(path,options)=>path.startsWith('/api/envoy')?envoy.request(path,options):request(path,options);
  context.BoxOnline={ready:true};context.crypto=envoy.crypto;
  context.performance=envoy.performance;context.setTimeout=envoy.setTimeout;
 }
 vm.runInNewContext(storeSource,context,{filename:'local-mall-store.js'});
 // Keep the existing fixture's deterministic error text for receipt tests.
 context.heziCoin.msg=errorMessage;
 vm.runInNewContext(fs.readFileSync(new URL('../../public/legacy/canvas/mall/cap-packs.js',import.meta.url),'utf8'),context,{filename:'cap-packs.js'});
 vm.runInNewContext(fs.readFileSync(new URL('../../public/legacy/local-crystal-wearables.js',import.meta.url),'utf8'),context,{filename:'local-crystal-wearables.js'});
 vm.runInNewContext(fs.readFileSync(new URL('../../public/legacy/local-inventory.js',import.meta.url),'utf8'),context,{filename:'local-inventory.js'});
 vm.runInNewContext(source,context,{filename:'mall.js'});await settle();
 return {context,document,purchases,dialogs,get:selector=>document.querySelector(selector),all:selector=>document.querySelectorAll(selector),card:id=>document.querySelectorAll('.mallItem').find(node=>node.dataset.itemId===id),get profile(){return profile;},openTransportSource(){document.querySelector('#tabJt').click();document.querySelector('#p1').click();}};
}

