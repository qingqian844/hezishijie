const test=require('node:test');
const assert=require('node:assert/strict');
const {post,editor,row,peer,stream,mine,receipt,open}=require('./helpers/theme-stream-client.cjs');

test('推荐推推页 · 列表、原文和主题号展示转发者，读者不能替人申请，回列表保留推荐分类',async()=>{
 const {reply,click,peek,find,sees}=open();
 await reply(stream());click('featured');assert.equal(peek().tab,'featured');
 const r=peer({forward:{target:'guide',state:'featured'}});
 await reply(stream({tab:'featured',rows:[r]}));sees('辅导员转发');click('row-0');
 await reply(stream({entry:r}));sees('辅导员转发');assert.ok(!find('forward'));click('return');
 assert.equal(peek().tab,'featured');await reply(stream({tab:'featured'}));sees('还没有入选');
});

test('推荐推推页 · 作者选择转发对象后再确认，断线用同一单复核，已经申请的文章不能重复申请',async()=>{
 const {reply,peek,click,sees,find,lost,jobs}=open('mine');
 await reply(mine({rows:[row()]}));click('row-0');await reply(stream({entry:row()}));
 click('forward','ask-guide');sees('请 @辅导员');click('choose','ask-official');sees('请 @盒子世界');
 assert.equal(jobs.length,0);click('confirm');const q=peek();
 assert.equal(q.post,post);assert.equal(q.target,'official');assert.equal(q.action,'forward');assert.ok(!q.text);
 await lost();click('retry');assert.deepEqual(peek(),q);
 const entry=row({forward:{target:'official',state:'requested'}});
 const done={...editor,revision:1,today:1};
 await reply(mine({editor:done,rows:[entry]}),{replayed:true,receipt:receipt(q,{target:'official',state:'requested'})});
 sees('已请求盒子世界推荐');click('row-0');await reply(stream({entry,editor:done}));assert.ok(!find('forward'));
 click('return');const missed=row({forward:{target:'official',state:'declined'}});
 await reply(mine({rows:[missed]}));sees('未选用');click('row-0');await reply(stream({entry:missed}));
 assert.ok(!find('forward'));assert.ok(find('withdraw'));
});

test('推荐推推页 · 待审稿不能请求推荐，未入选或别人的申请不允许进入推荐区',async()=>{
 const hold=row({state:'waiting'}),a=open('mine');await a.reply(mine({rows:[hold]}));a.click('row-0');
 await a.reply(stream({entry:hold}));assert.ok(!a.find('forward'));
 for(const r of [peer(),peer({forward:{state:'requested',target:'guide'}}),row({forward:{state:'declined',target:'guide'}}),
    row({forward:{state:'featured',target:'other'}}),hold]){
  const b=open('featured');await b.reply(stream({tab:'featured',rows:[r]}));b.sees('核对推推');assert.ok(!b.find('row-0'));
 }
});

test('推荐推推页 · 错转发对象不算成功，核对后才显示自己的请求，切站前的应答不再接管页面',async()=>{
 const {reply,click,peek,sees,find,move}=open();
 await reply(stream({rows:[row()]}));click('row-0');await reply(stream({entry:row()}));
 click('forward','ask-guide','confirm');const q=peek();
 const entry=row({forward:{state:'requested',target:'guide'}}),out=mine({editor:{...editor,revision:1},rows:[entry]});
 await reply(out,{replayed:false,receipt:receipt(q,{state:'requested',target:'official'})});sees('核对原单');
 click('retry');await reply(out,{replayed:false,receipt:receipt(q,{state:'requested',target:'guide'})});sees('已向辅导员请求推荐');
 click('featured');move();await reply(stream({tab:'featured',rows:[row({forward:{target:'guide',state:'featured'}})]}));
 assert.ok(!find('row-0'));
});
