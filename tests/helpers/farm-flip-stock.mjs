import assert from 'node:assert/strict';
import {FARM_FLIP_REWARDS} from '../../server/farm-flip-catalog.mjs';

// The random-draw fixtures begin with empty seed and workshop stocks. Compare
// the exact inventory in both places against the durable reveals, including
// when multiple draws deliver the same prize. No particular roll is assumed.
export function assertFlipStock(db,store,account,count){
  const rows=db.prepare("SELECT detail FROM farm_receipts WHERE actor=? AND owner=? AND action='flip'").all(account,account);
  assert.equal(rows.length,count);
  const seeds={};let paper=0;
  for(const row of rows){
    const {reward}=JSON.parse(row.detail).result;
    assert.deepEqual(reward,FARM_FLIP_REWARDS.find(r=>r.cropId===reward.cropId&&r.materialId===reward.materialId));
    if(reward.materialId)paper+=reward.quantity;
    else seeds[reward.cropId]=(seeds[reward.cropId]??0)+reward.quantity;
  }
  const {farm,farmFlip}=store.getFarmFlip(account);
  assert.deepEqual(farm.seeds,seeds);
  assert.equal(farmFlip.paperStock,paper);
  assert.equal(store.getHome(account).home.workshop.quantities['31000001'],paper);
}
