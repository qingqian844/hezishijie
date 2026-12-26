const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {tick,id,post,other,str,examples,editor,row,peer,stream,mine,receipt,open}=require('./helpers/theme-stream-client.cjs');

test('读推推 · 翻页后读关注动态，返回原页，从单个主题号打开同一篇，读者没有撤回按钮',async()=>{
 const {reply,peek,click,sees,back,find}=open('following');
 assert.equal(peek().tab,'following');
 await reply(stream({tab:'following',pages:2,rows:[peer()]}));click('next');
 const list=stream({tab:'following',pages:2,page:2,rows:[peer({day:99})]});
 await reply(list);sees('昨天');click('row-0');assert.equal(peek().post,post);
 await reply(stream({entry:peer()}));assert.ok(!find('withdraw'));click('return');
 assert.equal(peek().page,2);await reply(list);click('row-0');await reply(stream({entry:peer()}));
 click('channel');assert.equal(peek().tab,'channel');assert.equal(peek().channel,other);
 await reply(stream({tab:'channel',channel:peer(),rows:[peer()]}));sees('位盒粉');click('back');assert.equal(back(),1);
});

test('读推推 · 仅报名后可写，选示例不会自动发，改写、替换和离开都需确认',async()=>{
 const empty=open('write');await empty.reply(mine({editor:null}));empty.sees('先去报名');assert.ok(!empty.find('text'));
 const {click,reply,type,find,jobs,sees,back}=open('write');await reply(mine());assert.ok(find('preview').disabled);
 for(const value of ['','网址https://example.org','联系方式１２３４５６７','星'.repeat(201),'字\n符']){
   type(value);assert.ok(find('preview').disabled);
 }
 type('星'.repeat(199)+'🌠');sees('200 / 200');assert.equal(find('preview').disabled,false);
 type(str);click('sample-1','stay');assert.equal(find('text').value,str);
 click('sample-2','replace');assert.equal(find('text').value,examples[2]);
 click('sample-3','preview');sees('确认后公开');click('edit');type(str);click('back','stay');
 assert.equal(find('text').value,str);click('preview');sees('审阅通过后');click('back','discard');
 assert.equal(back(),1);assert.equal(jobs.length,0);
});

test('读推推 · 预览后确认发布，应答丢失只核对原单，回稿箱看今天计数及正文',async()=>{
 const {click,reply,peek,lost,find,jobs,sees}=open('write');await reply(mine());
 click('sample-0','preview');const old=find('confirm');click('confirm');old.click();assert.equal(jobs.length,1);
 const q=peek();assert.equal(q.channel,id);assert.equal(q.day,100);assert.equal(q.text,examples[0]);
 assert.ok(q.confirmed&&q.publish);await lost();click('retry');assert.deepEqual(peek(),q);
 const saved=mine({editor:{...editor,today:1,revision:1},rows:[row()]});
 await reply(saved,{receipt:receipt(q),replayed:true});sees('已核对原单');sees('今天已发布 1 条');sees(examples[0]);
 click('row-0');await reply(stream({editor:saved.editor,entry:row()}));click('withdraw','keep');
 assert.equal(peek().action,'article');await reply(stream({editor:saved.editor,entry:row()}));
 click('withdraw','confirm');const w=peek();assert.equal(w.post,post);assert.equal(w.revision,1);assert.ok(!w.text);
 await reply(mine({editor:{...editor,revision:2},rows:[row({state:'withdrawn',text:null})]}),
   {receipt:receipt(w,{state:'withdrawn'}),replayed:false});sees('正文已清除');sees('今天已发布 0 条');
});

test('读推推 · 零点或审核改变版本后仍可改自己的草稿，旧稿不能自动带到新开的主题号',async()=>{
 const {click,reply,type,find,jobs,sees,peek}=open('write');await reply(mine());type(str);click('preview','confirm');
 jobs.shift().reject({code:'THEMEPOST_DAY'});await tick();sees('已过零点');
 click('edit');await reply(mine({day:101}));assert.equal(find('text').value,str);
 click('preview','confirm');const q=peek();assert.equal(q.day,101);assert.equal(q.text,str);
 await reply(mine({day:101,editor:{...editor,revision:1},rows:[row({text:str,day:101,state:'waiting'})]}),
   {receipt:receipt(q,{state:'waiting'}),replayed:false});sees('审阅中');sees('已送审');
 click('write');await reply(mine());type(str);click('preview','confirm');
 jobs.shift().reject({code:'THEMEPOST_STALE'});await tick();click('edit');
 await reply(mine({editor:{...editor,id:other}}));sees('主题号已变更');assert.ok(!find('text'));
});

test('读推推 · 拒收他人的未公开正文、错误署名、重复稿号、跨站回复和错误回单',async()=>{
 for(const reply of [stream({rows:[peer({state:'waiting'})]}),stream({rows:[row({title:'冒名'})]}),
  stream({rows:[peer(),peer()]}),stream({scene:'book'}),stream({editor:{...editor,examples:[]}})]){
   const x=open();await x.reply(reply);x.sees('核对推推');assert.ok(!x.find('row-0'));
 }
 const {click,reply,peek,sees}=open('write');await reply(mine());click('sample-0','preview','confirm');
 const q=peek();await reply(mine({editor:{...editor,revision:1},rows:[row()]}),
   {receipt:receipt(q,{requestId:randomUUID()}),replayed:false});sees('核对原单');
 click('retry');assert.deepEqual(peek(),q);
 for(const finish of [x=>x.move(),x=>x.view.close()]){
   const x=open();finish(x);await x.reply(stream({rows:[peer()]}));assert.ok(!x.find('row-0'));
 }
});
