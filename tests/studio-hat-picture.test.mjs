import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync,crc32} from 'node:zlib';
import {cutHat,keepsake} from '../server/studio-hat-picture.mjs';

function inspect(png){
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  const parts=[];
  for(let i=8;i<png.length;){
    const size=png.readUInt32BE(i),end=i+8+size;
    assert.equal(png.readUInt32BE(end),crc32(png.subarray(i+4,end)));
    parts.push([png.toString('ascii',i+4,i+8),png.subarray(i+8,end)]);i=end+4;
  }
  assert.deepEqual(parts.map(p=>p[0]),['IHDR','IDAT','IEND']);
  const header=parts[0][1],w=header.readUInt32BE(),h=header.readUInt32BE(4);
  assert.deepEqual([w,h,...header.subarray(8)],[248,192,8,6,0,0,0]);
  const buf=inflateSync(parts[1][1]),stride=4*w+1;
  assert.equal(buf.length,h*stride);
  for(let y=0;y<h;y++)assert.equal(buf[stride*y],0);
  return (x,y)=>[...buf.subarray(stride*y+x*4+1,stride*y+x*4+5)];
}

test('自创帽 · 同一图样可以裁去不同留白，保留内部纸色、最后一笔和透明边缘',()=>{
  const draw=(x,y)=>[['#0048ff',8,x,y,x+96,y,x+96,y+96,x,y+96,x,y],
    ['#ff5020',8,x+48,y+48],['#00df11',5,x+48,y+48]];
  const lines=draw(5,5),before=structuredClone(lines);
  const a=cutHat(lines),b=cutHat(draw(618,439));
  assert.deepEqual(lines,before);assert.deepEqual(a,b);
  const pixel=inspect(a);
  assert.deepEqual(pixel(0,0),[0,0,0,0]);assert.deepEqual(pixel(247,191),[0,0,0,0]);
  assert.deepEqual(pixel(124,96),[0,223,17,255]);assert.deepEqual(pixel(80,96),[255,255,255,255]);
  assert.deepEqual(pixel(124,9),[0,72,255,255]);
});

test('自创帽 · 首尾点、逆向斜线、擦除和最大笔迹仍是有界小图，不接受任意图片',()=>{
  const f=['#04253b',19,0,0,719,539],b=['#04253b',19,719,539,0,0];
  assert.deepEqual(cutHat([f]),cutHat([b]));
  assert.notDeepEqual(cutHat([['#e5463e',7,719,539]]),keepsake);
  assert.deepEqual(cutHat([f,['#ffffff',36,0,0,719,539]]),keepsake);
  const many=['#4800bf',1,...Array.from({length:3000},()=>[0,0,719,539]).flat()];
  inspect(cutHat([many]));
  for(const bad of [['file.png',4,0,0],['#ffffff',4,0,0],['#010203',8,720,31],[...many,1,1]])
    assert.throws(()=>cutHat([bad]),{code:'PAINT_DRAWING'});
});
