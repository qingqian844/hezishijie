import {playAge} from './growth-store.mjs';

// Only indices in the two six-by-six local word lists may reach this module.
// The current choices live in a private table. Neither the public player nor
// the profile, the chat feed or a receipt contains any part of the phrase.
const orderKeys=['action','requestId','account','station','scene','companion','expectedRevision'];
const bind='setSpiritCall';
const number=n=>Number.isSafeInteger(n)&&n>=0;
const pair=v=>Array.isArray(v)&&v.length===2&&number(v[0])&&number(v[1])&&v[0]<6&&v[1]<6;
const same=(a,b)=>!!a&&!!b&&a[0]===b[0]&&a[1]===b[1];

export function createSpiritCalls({db,one,run,transaction,current,view,fail,persist,hasRing,companions,choice,personalFollower,mural}){
  db.exec(`CREATE TABLE IF NOT EXISTS personal_spirit_call(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    companion TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>0),
    nick_a INTEGER NOT NULL CHECK(nick_a BETWEEN 0 AND 5),
    nick_b INTEGER NOT NULL CHECK(nick_b BETWEEN 0 AND 5),
    word_a INTEGER NOT NULL CHECK(word_a BETWEEN 0 AND 5),
    word_b INTEGER NOT NULL CHECK(word_b BETWEEN 0 AND 5),
    PRIMARY KEY(account,companion)
  ) STRICT;`);

  function setting(account,companion){
    const r=companion&&one('SELECT * FROM personal_spirit_call WHERE account=? AND companion=?',account,companion);
    return r?{version:r.version,nick:[r.nick_a,r.nick_b],phrase:[r.word_a,r.word_b]}:
      {version:0,nick:null,phrase:null};
  }
  function panel(p){
    const companion=choice(p);
    return {companion,level:playAge(one,p.account).level,...setting(p.account,companion)};
  }
  function action(account,body,ctx){
    const {action,requestId,companion,scene,station,expectedRevision,nick,phrase}=body;
    const writing=action===bind,check=body.check===true;
    const allowed=orderKeys.concat(check?['check']:writing?['nick','phrase']:['phrase']);
    if(Array.isArray(body)||body.account!==account||!companions.includes(companion)||
       typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId)||
       !number(expectedRevision)||!Number.isInteger(station)||station<1||station>120||
       typeof scene!=='string'||!/^[-a-zA-Z0-9_]{1,80}$/.test(scene)||
       !check&&(!pair(phrase)||writing&&!pair(nick))||Object.keys(body).some(k=>!allowed.includes(k)))
      fail('CALL_FIELDS','请用个性精灵面板中的词组。',400);
    return transaction(()=>{
      const {p,live}=current(account,ctx);
      if(live.account!=null&&live.account!==account||live.sessionId!=null&&live.sessionId!==ctx.sessionId)
        fail('ROOM','请重进本人所在的场景。');
      if(mural.find(account,requestId))fail('CONFLICT','请用原来的回单。');
      const old=one('SELECT receipt FROM crystal_ball_receipts WHERE account=? AND request_id=?',account,requestId);
      const saved=setting(account,companion);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(orderKeys.some(k=>body[k]!==receipt[k])||!check&&(
           saved.version!==receipt.version||!same(saved.phrase,phrase)||writing&&!same(saved.nick,nick)))
          fail('CONFLICT','这张回单和本次操作不一致，请重新查看。');
        return view(p,{receipt,replayed:true});
      }
      if(check)fail('MISSING','没查到这次操作，请重新查看个性精灵。',404);
      if(station!==p.server||scene!==p.scene)fail('ROOM','请等场景同步好再试。');
      if(p.revision!==expectedRevision)fail('STALE','伙伴资料有变化，请重新查看。');
      if(!choice(p)||choice(p)!==companion)fail('CHOOSE','请先在魔法树屋选好当前伙伴。');
      let version=saved.version;
      if(writing){
        if(same(saved.nick,nick)&&same(saved.phrase,phrase))fail('CALL_SAME','昵称和咒语没有变化。');
        version++;
        run(`INSERT INTO personal_spirit_call(account,companion,version,nick_a,nick_b,word_a,word_b)
          VALUES(?,?,?,?,?,?,?) ON CONFLICT(account,companion) DO UPDATE SET
            version=excluded.version,nick_a=excluded.nick_a,nick_b=excluded.nick_b,
            word_a=excluded.word_a,word_b=excluded.word_b`,account,companion,version,nick[0],nick[1],phrase[0],phrase[1]);
      }else{
        if(!saved.version)fail('CALL_UNSET','请先在个性精灵面板设定咒语。');
        if(playAge(one,account).level<16)fail('CALL_AGE','本机角色盒龄满 16 岁才能用对话栏召唤。');
        if(!hasRing(p))fail('CALL_RING','背包里还没有魔戒，请到金字塔找蛇冠人像。');
        if(!same(saved.phrase,phrase))fail('CALL_WORDS','没有对上约定的咒语。');
        if(live.spiritInteraction)fail('BUSY','先完成正在进行的精灵互动吧。');
        if(personalFollower(p)===companion)fail('ACTIVE','伙伴已经在你身边了。');
        p.spirit=companion;p.spiritInstance=null;
      }
      persist(p);
      const receipt={action,account,requestId,companion,scene,station,expectedRevision,version,revision:p.revision};
      run('INSERT INTO crystal_ball_receipts VALUES(?,?,?,?)',account,requestId,p.revision,JSON.stringify(receipt));
      run('DELETE FROM crystal_ball_receipts WHERE account=? AND revision<=?',account,p.revision-32);
      return view(p,{receipt,replayed:false});
    });
  }
  return {panel,action};
}
