'use strict';
// Source-CSS cascade check only: this does not execute a browser animation.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),postcss=require('postcss');
const css=postcss.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/local-mining.css'),'utf8'));

function animationFor(target,reduced){
  const candidates=[];
  css.walkRules(rule=>{
    const media=[];for(let parent=rule.parent;parent;parent=parent.parent)if(parent.type==='atrule'&&parent.name==='media')media.push(parent.params);
    if(media.some(condition=>condition==='(prefers-reduced-motion:reduce)'&&!reduced))return;
    for(const selector of rule.selector.split(',').map(value=>value.trim())){
      // Model only the actual mining layer's sprite or probe selectors. Other
      // layer, pseudo-state and child selectors do not match these elements.
      const match=/^(#miningLayer\s+)?\.(mining-robot-sprite|mining-probe)(\[data-digging=true\])?$/.exec(selector);
      if(!match||match[2]!==target)continue;
      for(const decl of rule.nodes)if(decl.type==='decl'&&decl.prop==='animation')candidates.push({value:decl.value,important:!!decl.important,ids:match[1]?1:0,classes:1+(match[3]?1:0),order:candidates.length});
    }
  });
  candidates.sort((a,b)=>Number(a.important)-Number(b.important)||a.ids-b.ids||a.classes-b.classes||a.order-b.order);
  assert.ok(candidates.length,'matched source animation rules');return candidates.at(-1).value;
}

test('reduced-motion cascade stops both mining animations while normal source loops still play',()=>{
  assert.match(animationFor('mining-robot-sprite',false),/^mining-dig\s+1\.5s\s+steps\(14,start\)\s+infinite$/);
  assert.match(animationFor('mining-probe',false),/^mining-probe\s+2s\s+linear\s+infinite$/);
  assert.equal(animationFor('mining-robot-sprite',true),'none');
  assert.equal(animationFor('mining-probe',true),'none');
});
