import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {THEATER_OBSERVED_SOURCE,THEATER_OBSERVED_OPENING} from '../server/theater-observed-v4.mjs';
import {THEATER_STORIES} from '../server/theater-catalog.mjs';
import {sharedTheaterTimeline,THEATER_SHARED_RULES} from '../server/theater-shared-store.mjs';

// Read the independently frozen source ledger, rather than reconstructing an
// expected timeline from the runtime constants under test.
// Public checkout: keep the measured windows and original frame hashes, not
// the recorder's desktop, user details or unrelated evidence folders.
const sourceBytes=readFileSync(new URL('./fixtures/episode2-theater-observation-core.json',import.meta.url));
const observed=JSON.parse(sourceBytes);
const privateLedger=process.env.HEZI_THEATER_LEDGER;
const sha256=value=>createHash('sha256').update(value).digest('hex');
const story=THEATER_STORIES.find(row=>row.id==='red-riding-hood');
const timeline=sharedTheaterTimeline(story,4),first=timeline.filter(cue=>cue.act===0);
const semantic=text=>text.replace(/[\p{P}\p{S}\s]/gu,'');
const observationId=cue=>cue.textSource.split('#').at(-1);
const line=id=>observed.lineTranscriptions.find(row=>row.id===id);
const cue=id=>first.find(row=>observationId(row)===id&&row.text!==null);
const sourceTime=row=>THEATER_OBSERVED_SOURCE.localStartSourceSeconds+row.offsetMs/1000;
function inWindow(value,bounds,label){
  assert.equal(bounds.length,2);
  assert.ok(value>=bounds[0]&&value<=bounds[1],`${label}: ${value} outside source exposure envelope ${bounds}`);
}

test('v4 names the actual frozen ledger and uses the first saved source sample without claiming exact timings',()=>{
  assert.equal(sha256(sourceBytes),'c03a5fa96cc0c134c3fccbc1a77184f9905c48f91573082e3c86fba5a31ed5fa');
  assert.equal(observed.ledgerSha256,'7431b2c253abf35c7909b6787bf5ab128dc242ca9d4b47eabb8988f982aaf075');
  assert.equal(THEATER_OBSERVED_SOURCE.sha256,observed.ledgerSha256);
  if(privateLedger)assert.equal(sha256(readFileSync(privateLedger)),observed.ledgerSha256);
  assert.equal(THEATER_OBSERVED_SOURCE.sourceUrl,observed.sourceUrl);
  assert.equal(THEATER_OBSERVED_SOURCE.localStartSourceSeconds,observed.coverage.sourceFirstSeconds);
  assert.equal(THEATER_OBSERVED_SOURCE.exactTimingsRecovered,false);
  assert.equal(THEATER_SHARED_RULES.scriptRecovered,false);
});

test('all six spoken extracts match independently recorded source cores, preserving the uncertain red prefix and wave bytes',()=>{
  const spoken=first.filter(row=>row.text!==null);
  assert.equal(spoken.length,observed.lineTranscriptions.length);
  for(const row of spoken){
    const source=line(observationId(row));assert.ok(source,`missing independent source for ${row.id}`);
    const supportedText=source.id==='red-entry'?source.confirmedCore:source.normalizedReadableText;
    assert.equal(semantic(row.text),semantic(supportedText),row.id);
    assert.match(row.textSource,/episode2-theater-continuous-source-20261009\/observations\.json#/);
    assert.match(row.timingSource,/local fit/);
    assert.ok(source.frameHashes.length>0);
    for(const hash of source.frameHashes)assert.match(hash,/^[0-9a-f]{64}$/);
    if(privateLedger){
      const full=readFileSync(privateLedger);
      assert.equal(sha256(full),observed.ledgerSha256);
      const original=JSON.parse(full).lineTranscriptions.find(value=>value.id===source.id);
      assert.deepEqual(original.evidence.map(frame=>sha256(readFileSync(new URL(frame.filename,pathToFileURL(privateLedger))))),source.frameHashes);
    }
  }
  assert.ok(line('red-entry').candidatePrefix);
  assert.equal(cue('red-entry').text.includes(line('red-entry').candidatePrefix),false);
  assert.equal(line('red-entry').onsetBoundary,null);
  assert.equal(line('wolf-first').onsetBoundary,null);
  assert.equal(cue('tree-second').text.startsWith(line('tree-second').confirmedCore),true);
});

test('role transitions fit independent source color envelopes rather than the previous coarse screenshot schedule',()=>{
  const changes=first.filter((row,index)=>!index||row.roleId!==first[index-1].roleId);
  assert.deepEqual(changes.map(row=>story.roles.find(role=>role.id===row.roleId).name),observed.roleStateSequence.visibleOrder);
  const boundaries=['treeToWolf','wolfToRed','redToWolf'];
  for(const [index,key] of boundaries.entries())inWindow(sourceTime(changes[index+1]),observed.roleStateSequence[key].outerSeconds,key);
});

test('bounded line onset and disappearance choices stay inside actual screenshot windows; obscured onsets remain unknown',()=>{
  for(const id of ['tree-first','red-flower','wolf-second'])inWindow(sourceTime(cue(id)),line(id).onsetBoundary.outerSeconds,id);
  const redWalk=first.find(row=>row.id==='1022-red-walk-v4');
  inWindow(sourceTime(redWalk),line('red-entry').disappearanceBoundary.outerSeconds,'red-entry disappearance');
  const wolfSilence=first.find(row=>row.id==='1022-wolf-silence-v4');
  inWindow(sourceTime(wolfSilence),line('wolf-second').disappearanceBoundary.outerSeconds,'wolf-second disappearance');
  // The second tree sentence has no exact onset envelope: only a gap between
  // the final first-sentence sample and the earliest second-sentence sample.
  inWindow(sourceTime(cue('tree-second')),[line('tree-first').lastObservedAtSeconds,line('tree-second').firstObservedAtSeconds],'tree-second sampling gap');
  assert.equal(line('red-entry').onsetBoundary,null);
});

test('null portrait and imagination phases reference the corresponding source visuals and fit their onset envelopes',()=>{
  const presentations=first.filter(row=>row.presentation);
  assert.deepEqual(presentations.map(row=>row.presentation),['opening-curtain','wolf-portrait','wolf-imagination']);
  for(const row of presentations){
    const source=observed.visualActions.find(value=>value.id===observationId(row));assert.ok(source,row.id);
    assert.equal(row.text,null);assert.equal(row.presentationSource,row.textSource);
    if(source.onsetBoundary)inWindow(sourceTime(row),source.onsetBoundary.outerSeconds,row.presentation);
    else assert.equal(sourceTime(row),source.firstObservedAtSeconds);
  }
  assert.match(observed.visualActions.find(row=>row.id==='wolf-imagination').fact,/continues over the home scene after exit/);
  assert.equal(first.find(row=>row.id==='1022-wolf-tail-v4').text,null);
  assert.equal(first.find(row=>row.id==='1022-wolf-tail-v4').presentation,null);
});

test('source-backed first act leaves the ten later local cues unchanged and the 203-second duration remains a local choice',()=>{
  assert.equal(THEATER_OBSERVED_OPENING.length,12);assert.equal(timeline.length,22);
  assert.equal(new Set(timeline.map(row=>row.id)).size,timeline.length);
  for(const [index,row] of timeline.entries()){
    assert.ok(Number.isSafeInteger(row.durationMs)&&row.durationMs>0);
    assert.equal(row.offsetMs,index?timeline[index-1].offsetMs+timeline[index-1].durationMs:0);
  }
  const project=rows=>rows.map(({id,roleId,text,act,sceneId,durationMs,offsetMs})=>({id,roleId,text,act,sceneId,durationMs,offsetMs}));
  assert.deepEqual(project(timeline.filter(row=>row.act>0)),project(sharedTheaterTimeline(story,3).filter(row=>row.act>0)));
  assert.equal(timeline.at(-1).offsetMs+timeline.at(-1).durationMs,201000);
  assert.equal(timeline.at(-1).offsetMs+timeline.at(-1).durationMs+THEATER_SHARED_RULES.curtainMs,203000);
  assert.ok(observed.remainingSourceGaps.some(text=>text.includes('203-second local sequence')));
  assert.equal(story.source.scriptRecovered,false);
});
