const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const scenes=JSON.parse(fs.readFileSync(path.join(__dirname,'../../public/legacy/local-scenes.js'),'utf8').match(/const SCENES = (.*);/)[1]);
const member=(id,instanceId,extra={})=>({id,instanceId,location:'bag',...extra});
const water=(i='water',extra)=>member('dropBaby',i,extra),fire=(i='fire',extra)=>member('numbMonkey',i,extra);
const writes=(e,action)=>e.requests.filter(r=>r.opts?.body?.action===action).map(r=>JSON.parse(JSON.stringify(r.opts.body)));
module.exports=({setup,settle})=>{
  async function visit(t,spirits=[water(),fire()],services={},scene='mirrorWetland'){
    const e=await setup({scene,server:1,inventory:{spirits,transports:[]}},services);
    t.after(()=>{e.api.close();e.db.close();});
    e.context.BoxScenes={current:scene,scenes};
    e.open=(key='100001')=>e.api.openMirror(key,()=>{});
    e.click=async title=>{
      const el=e.label(title);
      assert.ok(el,'缺少按钮 '+title+' · '+e.errors.map(x=>x.message).join(' / '));
      assert.equal(el.disabled,false,title);
      el.click();await settle();
    };
    e.start=async(name='水滴宝宝')=>{
      await e.open();
      await e.click('选择镜像精灵 '+name+' LV1');
      await e.click('轮换挑战');await e.click('轮换出战');
    };
    e.finish=async()=>{
      for(let i=0;i<15&&e.api.state.fight?.status==='active';i++){
        const el=e.get('.fight-action-element');
        if(!el||el.disabled)await e.click('普攻');
        else{el.click();await settle();}
      }
      assert.equal(e.api.state.fight?.status,'won',e.errors.map(x=>x.message).join(' / '));
    };
    return e;
  }
  test('镜像轮换 · 首发选同种的第二只，排除没体力或未携带的精灵，确认与取消互斥',async t=>{
    const e=await visit(t,[water('one'),water('two'),fire('empty',{hp:0}),fire('stored',{location:'storage'})]);
    await e.open();
    assert.equal(e.label('轮换挑战').disabled,true);
    const slots=[...e.get('.spire-grid').querySelectorAll('button')];
    slots[1].click();await e.click('轮换挑战');
    assert.equal(e.get('.party-preview').children.length,2);
    assert.match(e.get('.party-choice').textContent,/1 号光点.*首发[\s\S]*实伤[\s\S]*本机镜像/);
    const stale=e.label('轮换出战');
    await e.click('再想想');stale.click();assert.equal(writes(e,'startFight').length,0);
    await e.click('轮换挑战');e.defer();
    const ok=e.label('轮换出战');ok.click();ok.click();
    assert.deepEqual(writes(e,'startFight'),[{action:'startFight',instanceId:'two',mode:'mirror',point:'100001',team:['two','one']}]);
    e.defer(false);e.requests.at(-1).resolve();await settle();
    assert.equal(e.api.state.fight?.party?.activeId,'two',e.errors.map(x=>x.message).join(' / '));
    assert.equal(e.api.mode,'fight');
    await e.click('更换精灵');const detached=e.label('换上第 2 只精灵 水滴宝宝');
    await e.click('收起换将');detached.click();assert.equal(writes(e,'fightTurn').length,0);
    await e.click('更换精灵');e.defer();
    const swap=e.label('换上第 2 只精灵 水滴宝宝');swap.click();swap.click();
    assert.equal(writes(e,'fightTurn').length,1);assert.equal(writes(e,'fightTurn')[0].nextId,'one');
    e.defer(false);e.requests.at(-1).resolve();await settle();
    assert.equal(e.api.state.fight.party.activeId,'one');
    await e.click('离开战斗');assert.equal(e.api.state.fight.status,'abandoned');
    assert.equal(e.label('轮换挑战').disabled,false);
  });

  test('镜像轮换 · 倒下后重进仍要换将，火克木按新主将，首次分经验留一张掉落单',async t=>{
    const e=await visit(t,[water('first',{hp:1}),fire(),water('rest')]);
    await e.start();assert.equal(e.api.state.fight.mirror.advantage,false);
    await e.click('普攻');
    for(const label of ['技能','普攻','道具','请选择接替精灵','换上第 1 只精灵 水滴宝宝'])assert.equal(e.label(label).disabled,true);
    e.api.close();await e.open('100002');await e.click('继续已有战斗');
    assert.ok(e.get('.party-tray'));await e.click('换上第 2 只精灵 火精灵');
    assert.match(e.get('.solo-history').textContent,/属性克制/);
    assert.equal(e.api.state.fight.instanceId,'first');assert.equal(e.api.state.fight.party.activeId,'fire');
    await e.finish();
    const f=e.api.state.fight,r=f.reward;
    assert.ok(r.xp>0&&r.xp<r.base);assert.equal(r.base,12);assert.equal(r.shares[0].xp,0);assert.equal(r.shares[2].xp,0);
    assert.equal(r.shares.reduce((n,s)=>n+s.damage,0),f.enemy.stats.maxHp);
    assert.equal(e.saved.inventory.spirits[1].xp,r.xp);
    const board=e.get('.field-result').textContent;
    assert.match(board,/光点 1\/33.*水滴宝宝.*倒下.*火精灵.*实际经验.*种子娃娃蛋 ×1/);
    assert.doesNotMatch(board,/盒币|undefined|勇气之翼|活力丝带/);
    assert.equal(e.api.state.eggs.filter(row=>row.mirror).length,1);
    await e.click('返回镜像光点');
    assert.match(e.get('.spire-target').textContent,new RegExp('首胜 \\+'+r.xp+' 经验'));
    assert.equal(e.label('轮换挑战'),undefined);
    await e.click('本图收获');assert.match(e.get('.field-loot').textContent,/种子娃娃蛋/);
    assert.deepEqual(e.errors,[]);
  });

  test('镜像轮换 · 六地真光点可选，旧版和单只出战、重战、再战寻蛋均不加队伍',async t=>{
    for(const [scene,point] of Object.entries({mirrorWetland:'100001',mirrorDitch:'100019',mirrorVolcano:'100013',mirrorOasis:'100007',mirrorBeach:'100025',reverseBlackHole:'100031'})){
      const env=await visit(t,undefined,{},scene);await env.open(point);
      await env.click('选择镜像精灵 火精灵 LV1');assert.equal(env.label('轮换挑战').disabled,false);
      assert.equal(env.api.openMirror('echo1037',()=>{}),false);
    }
    const season={slot:()=>2,award:()=>null};
    const e=await visit(t,undefined,{random:(_,max)=>max===100?88:0,season});
    const api=e.context.BoxAPI,request=api.request;
    api.request=async(...args)=>{
      const r=await request(...args);
      delete r.spirits.mirror.partyVersion;return r;
    };
    await e.open();await e.click('选择镜像精灵 火精灵 LV1');
    assert.equal(e.label('轮换挑战'),undefined);
    api.request=request;await e.click('挑战邪恶精灵');
    assert.equal(e.api.state.fight.party,undefined);
    await e.finish();await e.click('返回镜像光点');
    assert.equal(e.label('轮换挑战'),undefined);assert.ok(e.label('复战赢丝带'));
    await e.click('再战寻蛋');assert.equal(e.label('轮换挑战'),undefined);
    await e.click('开始寻蛋战');
    assert.equal(e.api.state.fight.mirror.hunt,true);await e.click('离开战斗');
    await e.click('返回普通光点');await e.click('复战赢丝带');
    assert.equal(e.api.state.fight.mirror.repeat,true);
    assert.equal(writes(e,'startFight').length,3);
    assert.ok(writes(e,'startFight').every(r=>!('team' in r)));assert.deepEqual(e.errors,[]);
  });

  test('镜像轮换 · 确认中跨整点先重读，五只分摊用开局倍率，药品、通图瓶与丝带仅记一笔',async t=>{
    let draws=0,awards=0;
    const season={slot:()=>4,award:(_,kind,start,end,week,amount)=>{awards++;return {kind,week,amount,itemId:'60011'};}};
    const e=await visit(t,[water(),fire('upper',{xp:400}),fire(),water('reserve1'),water('reserve2')],
      {season,random:(_,max)=>{if(max!==100)return 0;draws++;return 24;}});
    const at=time=>e.advance(time-e.context.Date.now());
    at(5*3600000-2);
    e.adopt(e.store.spiritAction(e.state.account,{action:'prefer',instanceId:'water',preferred:true,expectedRevision:e.saved.revision}).profile);
    e.db.prepare("UPDATE spirit_state SET data=json_set(data,'$.mirrorWins',json_array('100002','100003','100004','100005','100006'))").run();
    await e.open();assert.equal(e.label('选择镜像精灵 水滴宝宝 LV1').getAttribute('aria-pressed'),'true');await e.click('轮换挑战');
    const old=e.label('轮换出战');
    at(5*3600000);old.click();await settle();await settle();
    assert.equal(writes(e,'startFight').length,0);assert.match(e.get('.mirror-double').textContent,/24/);
    await e.click('轮换挑战');
    assert.equal(e.get('.party-preview').children.length,5);assert.match(e.get('.party-choice').textContent,/当前 24/);
    at(9*3600000-2);await e.click('轮换出战');await e.click('普攻');await e.click('更换精灵');
    await e.click('换上第 2 只精灵 火精灵');
    at(9*3600000+1);const draw=draws;
    await e.finish();
    const r=e.api.state.fight.reward;
    assert.equal(r.base,24);assert.equal(r.shares[1].rate,30);
    assert.ok(r.xp>0&&r.xp<r.base);assert.equal(r.shares.reduce((x,s)=>x+s.xp,0),r.xp);
    assert.equal(draws-draw,1);assert.equal(awards,1);
    assert.equal(e.api.state.mirror.entries[0].earnedXp,r.xp);
    const report=e.get('.field-result');
    assert.equal([...report.querySelectorAll('.party-result-row')].length,6);
    assert.match(report.textContent,/双倍经验.*30%.*经验基数 24.*青草露 ×1.*精灵活力瓶 ×1.*活力丝带 \+6/);
    assert.doesNotMatch(report.textContent,/勇气之翼|盒币|undefined/);
    assert.deepEqual(e.errors,[]);
  });

  test('镜像轮换 · 开局和换将丢回执只读回已完成的动作，跨站仅可暂离或逃跑',async t=>{
    const e=await visit(t),api=e.context.BoxAPI,request=api.request;
    api.request=async(url,opts)=>{
      const result=await request(url,opts);
      if(opts?.body?.action==='startFight'||opts?.body?.move==='switch')throw Error('掉线');
      return result;
    };
    await e.start();assert.equal(e.api.mode,'trial');assert.ok(e.label('继续已有战斗'));
    assert.equal(e.requests.at(-1).url,'/api/spirits');assert.equal(writes(e,'startFight').length,1);
    await e.click('继续已有战斗');await e.click('更换精灵');await e.click('换上第 2 只精灵 火精灵');
    assert.equal(e.requests.at(-1).url,'/api/spirits');assert.equal(writes(e,'fightTurn').length,1);
    const prior=e.api.state.fight;assert.equal(prior.party.activeId,'fire');assert.equal(prior.turn,1);
    const stale=e.label('普攻');e.api.close();stale.click();
    const p={...e.saved,server:2};e.db.prepare('UPDATE users SET profile=?').run(JSON.stringify(p));e.adopt(p);
    await e.open();await e.click('继续已有战斗');
    assert.equal(e.label('更换精灵'),undefined);assert.equal(e.label('普攻').disabled,true);
    assert.match(e.get('.solo-away').textContent,/1 号站台/);
    assert.equal(writes(e,'fightTurn').length,1);
    await e.click('暂离战斗');assert.equal(e.api.mode,'');
    await e.open();await e.click('继续已有战斗');await e.click('离开战斗');
    assert.equal(e.api.state.fight.status,'abandoned');assert.equal(e.api.state.mirror.won,0);
  });

  test('镜像轮换 · 错号、错份额和多算试炼盒币均不入战报，向原站只核实一次',async t=>{
    const e=await visit(t),api=e.context.BoxAPI,request=api.request;
    let bad=false;
    api.request=async(url,opts)=>{
      const result=await request(url,opts),f=result.spirits.fight;
      if(opts?.body?.move==='switch')f.mirror.key='100002';
      if(opts?.body?.action==='fightTurn'&&f?.status==='won'){
        bad=true;
        f.reward.shares[1].rate=10;f.reward.coins=5;
      }
      return result;
    };
    await e.start();await e.click('更换精灵');await e.click('换上第 2 只精灵 火精灵');
    assert.equal(e.errors.length,1);assert.equal(e.api.state.fight.mirror.key,'100001');
    assert.equal(writes(e,'fightTurn').length,1);
    await e.finish();
    assert.ok(bad);assert.equal(e.errors.length,2);
    assert.ok(e.errors.every(err=>err.message.includes('换将回执')));
    assert.equal(e.requests.at(-1).url,'/api/spirits');assert.equal(e.requests.at(-2).opts?.body?.action,'fightTurn');
    assert.equal(e.api.state.fight.reward.shares[1].rate,100);
    assert.doesNotMatch(e.get('.field-result').textContent,/盒币/);
    assert.equal(writes(e,'fightTurn').length,e.api.state.fight.turn);
  });

  test('镜像轮换 · 全队倒下无奖励，首胜仍空，恢复后可再挑战',async t=>{
    const e=await visit(t,[water('first',{hp:1}),fire('second',{hp:1})]);
    await e.start();await e.click('普攻');await e.click('换上第 2 只精灵 火精灵');await e.click('普攻');
    assert.equal(e.api.state.fight.status,'lost');assert.match(e.get('.field-result').textContent,/全队倒下/);
    assert.equal(e.api.state.mirror.won,0);assert.ok(e.saved.inventory.spirits.every(p=>!p.xp));
    await e.click('返回镜像光点');assert.equal(e.label('轮换挑战').disabled,true);
    assert.equal(e.get('.spire-rest').disabled,false);assert.deepEqual(e.errors,[]);
  });

  test('镜像轮换 · 开局响应迟到不抢新页面，最后一击失联按已落定的光点重读，不再掉第二份',async t=>{
    let draws=0;
    const e=await visit(t,undefined,{random:(_,max)=>{if(max===100)draws++;return 0;}}),api=e.context.BoxAPI,request=api.request;
    let resume;
    api.request=async(url,opts)=>{
      const result=await request(url,opts);
      if(opts?.body?.action==='startFight')await new Promise(done=>{resume=done;});
      if(opts?.body?.action==='fightTurn'&&result.spirits.fight?.status==='won')throw Error('终局掉线');
      return result;
    };
    await e.start('火精灵');
    e.api.close();await e.open('100002');resume();await settle();
    assert.equal(e.api.mode,'trial');assert.match(e.get('.spire-target').textContent,/2 号/);
    assert.equal(writes(e,'startFight').length,1);
    await e.click('继续已有战斗');await e.finish();
    assert.equal(draws,1);assert.equal(e.api.state.eggs.filter(egg=>egg.mirror).length,1);
    assert.equal(writes(e,'fightTurn').length,e.api.state.fight.turn);
    assert.equal(e.requests.at(-1).url,'/api/spirits');
    assert.match(e.get('.field-result').textContent,/种子娃娃蛋 ×1/);
    await e.click('返回镜像光点');assert.match(e.get('.spire-target').textContent,/1 号.*已经守住/);
    assert.equal(e.api.state.mirror.won,1);
  });
};
