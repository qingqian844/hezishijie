import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hotClub} from './helpers/tuitui-hot.mjs';
import {topics,card,allowed} from '../public/legacy/canvas/moodnote/hot-lines.mjs';
import {saved,validPacket} from '../public/legacy/canvas/moodnote/hot-check.mjs';

const owner=a=>{const {account,server,scene}=a.profile();return {account,server,scene};};
const order=({owner:account,scene,server,topic,origin,requestId,action})=>({account,scene,server,topic,origin,requestId,action});
function damaged(valid,d,fn){
  const bad=structuredClone(d);fn(bad);assert.equal(valid(bad),false);
}
test('热门话题界面 · 两道题二十四种虚构卡片，只有暑假题在三处出现',()=>{
  assert.equal(topics.summer.title,'暑假君，你别走啊');assert.equal(topics.miss.title,'说说你思念的人');
  const all=new Set();
  for(const topic of ['summer','miss']){
    for(const k of ['book','coffee2','push'])assert.equal(allowed(topic,k),topic==='summer'||k==='push');
    for(let i=0;i<4;i++)for(let j=0;j<3;j++){
      const c=card(topic,[i,j]);assert.equal(c.preset,j===0);
      assert.ok(c.voice.endsWith('盒'));all.add(c.start+c.end);
    }
    for(const parts of [[4,0],[0,3],[1,-1],[0,'1'],[1,2,3],['toString',1],null])assert.equal(card(topic,parts),null);
  }
  assert.equal(all.size,24);
  for(const file of ['moodnote','topic']){
    const html=readFileSync(new URL('../public/legacy/canvas/'+file+'/index.html',import.meta.url),'utf8');
    assert.equal((html.match(/id="summerHot"/g)||[]).length,1);
    assert.ok(html.includes('hot-postcards.mjs?v=video-776')&&html.includes('hot-postcards.css?v=video-776'));
    if(file==='moodnote')assert.ok(html.includes('id="ttScores"')&&html.includes('id="ttScope"'));
    else assert.ok(html.includes('id="message"')&&html.includes('id="refresh"'));
  }
});
test('热门话题界面 · 严格核对预览、本人档案、存稿地点、匿名墙与发表回单',t=>{
  const x=hotClub(t),a=x.writer(),b=x.writer('青山','coffee2'),me=owner(a);
  const preview=a.body('preview',{parts:[1,0]}),result=a.post(preview);
  const first=d=>validPacket(d,me,preview);assert.ok(first(result));
  for(const change of [d=>d.preview.parts[0]++,d=>d.preview.stamp='x',d=>d.hot.server++,
    d=>d.hot.scene='book',d=>d.hot.account=b.account,d=>d.hot.places=['push'],d=>d.profile={}])damaged(first,result,change);
  const body=a.body('publish',{...result.preview,anonymous:true}),stored=order(body),posted=a.post(body);
  assert.ok(saved(stored,a.account,'summer'));assert.ok(!saved({...stored,parts:[1,0]},a.account,'summer'));
  const active=d=>validPacket(d,me,body,stored);assert.ok(active(posted));
  for(const change of [d=>d.hot.entry.state='pending',d=>d.hot.posts[0].mine=false,d=>d.hot.posts[0].name='记号',
    d=>d.hot.posts[0].parts[1]=2,d=>d.receipt.requestId='x',d=>d.receipt.state='pending'])damaged(active,posted,change);
  const read={action:'read',topic:'summer',origin:'coffee2',page:1},wall=b.post(read);
  const peer=d=>validPacket(d,owner(b),read);assert.ok(peer(wall));
  for(const change of [d=>d.hot.posts[0].id='x',d=>d.hot.posts[0].mine=true,d=>d.hot.page=3,
    d=>d.hot.total=0,d=>d.hot.posts[0].parts=[3,3]])damaged(peer,wall,change);
});
test('热门话题界面 · 原单可跨地点只读核对，回单过期不能覆盖已撤下的现状',t=>{
  const {writer}=hotClub(t),a=writer();
  const save=a.body('save',{parts:[0,1]}),good=a.post(save),v=d=>validPacket(d,owner(a),save,order(save));
  assert.ok(v(good));damaged(v,good,d=>d.hot.places.push('push'));damaged(v,good,d=>d.hot.draft[0]=2);
  const b=a.order([0,1]),pending=order(b);a.post(b);
  a.visit('book');a.select('book');a.clear();
  const check={origin:'book',topic:'summer',action:'check',requestId:b.requestId};
  const checked=a.post(check),valid=d=>validPacket(d,owner(a),check,pending);
  assert.ok(valid(checked));assert.equal(checked.hot.entry,null);
  damaged(valid,checked,d=>d.receipt.scene='book');damaged(valid,checked,d=>d.replayed=false);
  damaged(valid,checked,d=>d.hot.topic='miss');
  assert.equal(saved(pending,a.account,'miss'),false);
});
test('热门话题界面 · 两条路线回执既不共享作者也不允许漏审核',t=>{
  const {writer,review}=hotClub(t),a=writer();a.select('push','miss');
  const body=a.order([2,2]),p=order(body),response=a.post(body),check=d=>validPacket(d,owner(a),body,p);
  assert.ok(check(response));damaged(check,response,d=>d.hot.entry.parts[1]=0);
  const read={action:'read',topic:'miss',origin:'push',page:1},valid=d=>validPacket(d,owner(a),read);
  const [row]=review('list');review('reject',row.token);const rejected=a.post(read);
  assert.ok(valid(rejected));damaged(valid,rejected,d=>d.hot.entry.parts=[2,2]);
  a.clear();assert.ok(valid(a.post(read)));a.send([0,0]);assert.ok(valid(a.post(read)));
});
