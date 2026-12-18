const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const counter=require('./helpers/scene-counter.cjs');
function booth(scene='4'){
  const game={playDestination:key=>({id:key==='capmatching'?'4':'baozipu',name:'试点',art:'4.jpg'})};
  return counter('playhouse',scene,'',{BoxGame:game});
}
test('玩乐汇 · 四组游戏只读，选票只发一次，切页后旧按钮失效',()=>{
  const ui=booth(),panel=ui.byId('list'),list=panel.children[2],buttons=panel.children[1].children;
  assert.equal(buttons.length,4);
  const keys=new Set();
  for(const tab of buttons){
    tab.click();assert.equal(list.children.length,6);
    for(const item of list.children){
      keys.add(item.children[1].textContent);
      const picture=item.children[0].children[1];
      const icon=picture.src||picture.children[0].src;
      assert.ok(fs.existsSync('public/legacy/'+icon.slice(6)),icon);
      item.onpointerenter();assert.ok(panel.children[3].textContent.length>=8);
    }
  }
  assert.equal(keys.size,24);
  const old=list.children[0];buttons[0].click();old.click();
  assert.deepEqual(ui.requests,[]);assert.deepEqual(ui.messages,[]);
  const play=ui.btn('盒子连连看 · 试点');
  play.click();play.click();ui.btn('回城东').click();
  assert.deepEqual(JSON.parse(JSON.stringify(ui.messages)),[{type:'box-world:journey-go',rule:'playhouse',destination:'capmatching',target:{account:ui.owner.account,server:1,scene:'4'}}]);
  assert.equal(Object.keys(ui.events).length,0);
});
test('玩乐汇 · 键盘翻页，上下移动，Esc 不开局；换号、换服、离场使选票过期',()=>{
  for(const kind of ['escape','account','server','scene','logout','pagehide']){
    const ui=booth(),panel=ui.byId('list'),nav=panel.children[1],list=panel.children[2];
    const key=(target,key)=>panel.onkeydown({target,key,preventDefault(){}});
    key(nav.children[0],'ArrowRight');assert.equal(nav.children[1].attrs['aria-pressed'],'true');
    key(nav.children[1],'ArrowDown');assert.ok(list.children[0].focused);
    key(list.children[0],'ArrowDown');assert.ok(list.children[3].focused);
    const button=list.children[3];
    if(kind==='escape')key(button,'Escape');
    else if(kind==='logout')ui.events['box:logout']();
    else if(kind==='pagehide')ui.events.pagehide();
    else {ui.owner[kind]='other';ui.events['box:profile']();}
    button.click();
    assert.deepEqual(ui.messages.map(m=>m.type),kind==='pagehide'?[]:['box-world-close-game']);
    assert.equal(Object.keys(ui.events).length,0);
  }
  assert.equal(booth('coffee').byId('list').children.length,0);
});
