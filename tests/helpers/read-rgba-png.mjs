import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';

// Decode actual RGBA pixels, including all PNG filters. Declared provenance
// values do not determine alpha, face-opening or source-region assertions.
export function readRgbaPng(bytes){
 assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 let width,height;const chunks=[];
 for(let offset=8;offset<bytes.length;){const size=bytes.readUInt32BE(offset),type=bytes.toString('ascii',offset+4,offset+8),data=bytes.subarray(offset+8,offset+8+size);if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);assert.equal(data[8],8);assert.equal(data[9],6);assert.equal(data[12],0);}if(type==='IDAT')chunks.push(data);offset+=size+12;}
 const raw=inflateSync(Buffer.concat(chunks)),stride=width*4,pixels=Buffer.alloc(stride*height);assert.equal(raw.length,(stride+1)*height);
 const paeth=(a,b,c)=>{const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);return da<=db&&da<=dc?a:db<=dc?b:c;};
 for(let y=0;y<height;y++){const filter=raw[y*(stride+1)];assert.ok(filter<=4);for(let x=0;x<stride;x++){const at=y*stride+x,left=x>=4?pixels[at-4]:0,up=y?pixels[at-stride]:0,upperLeft=y&&x>=4?pixels[at-stride-4]:0,predictor=filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):paeth(left,up,upperLeft);pixels[at]=(raw[y*(stride+1)+1+x]+predictor)&255;}}
 const alphaAt=(x,y)=>pixels[(y*width+x)*4+3];let transparent=0,opaque=0;for(let at=3;at<pixels.length;at+=4){if(pixels[at]===0)transparent++;if(pixels[at]>=240)opaque++;}
 return {width,height,transparent,opaque,pixels,alphaAt,corners:[[0,0],[width-1,0],[0,height-1],[width-1,height-1]].map(([x,y])=>alphaAt(x,y))};
}
