// Local paper cut-out for the winner of the 2012 Thanksgiving hat event.
// Only verified numeric paint strokes are accepted. No external images or URLs.
import {crc32,deflateSync} from 'node:zlib';
import {CANVAS,checkDrawing} from './studio-sketches.mjs';
const {width:W,height:H}=CANVAS;
const width=248,height=192;
function chunk(name,raw){
  const bytes=Buffer.alloc(12+raw.length);
  bytes.writeUInt32BE(raw.length);bytes.write(name,4,'ascii');raw.copy(bytes,8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)),bytes.length-4);
  return bytes;
}
function rgba(pixels){
  // Twice the 124 × 96 frame used by event hats in the backpack.
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);
  header[8]=8;header[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}

// Scan a round-ended stroke once per intersected row, including isolated dots.
// Work is bounded by the 720 × 540 studio and its existing point limit.
function mark(paper,ink,r,ax,ay,bx,by){
  if(ay>by)return mark(paper,ink,r,bx,by,ax,ay);
  const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy)||1,s=dy*r/len,t=dx*r/len;
  const last=Math.min(H-1,Math.floor(by+r));
  for(let y=Math.max(0,Math.ceil(ay-r));y<=last;y++){
    let l=W,right=-1;
    if(Math.abs(y-ay)<=r){
      const d=Math.sqrt(r*r-(y-ay)**2);
      l=ax-d;right=ax+d;
    }
    if(Math.abs(y-by)<=r){
      const d=Math.sqrt(r*r-(y-by)**2);
      l=Math.min(l,bx-d);right=Math.max(right,bx+d);
    }
    if(dy&&ay<=y+t&&y+t<=by){
      const x=ax+s+dx*(y+t-ay)/dy;
      right=Math.max(right,x);
    }
    if(dy&&ay<=y-t&&y-t<=by){
      const x=ax-s+dx*(y-t-ay)/dy;
      l=Math.min(l,x);
    }
    const a=Math.max(0,Math.ceil(l)),b=Math.min(W,Math.floor(right)+1);
    if(a<b)paper.fill(ink,y*W+a,y*W+b);
  }
}

function cut(lines){
  const page=new Uint32Array(W*H);
  for(const line of checkDrawing(lines)){
    const color=line[0]==='#ffffff'?0:0x1000000+parseInt(line[0].slice(1),16);
    for(let i=line.length===4?2:4;i<line.length;i+=2){
      const j=Math.max(2,i-2);
      mark(page,color,line[1]/2,line[j],line[j+1],line[i],line[i+1]);
    }
  }
  let l=W,r=-1,top=H,bottom=-1;
  for(let i=0;i<page.length;i++)if(page[i]){
    const x=i%W,y=Math.floor(i/W);
    l=Math.min(x,l);r=Math.max(x,r);top=Math.min(y,top);bottom=y;
  }
  if(r<l)return null;
  // Remove only the white paper connected to an outside edge. Closed parts of
  // the artwork keep their backing. The drawing stored by the studio is untouched.
  const q=new Uint32Array(page.length);
  let n=0;
  function outside(i){if(!page[i]){page[i]=1;q[n++]=i;}}
  for(let x=0;x<W;x++){outside(x);outside(x+W*(H-1));}
  for(let i=0;i<page.length;i+=W){outside(i);outside(i+W-1);}
  for(let k=0;k<n;k++){
    const i=q[k];
    if(i%W)outside(i-1);if((i+1)%W)outside(i+1);
    if(i>=W)outside(i-W);if(i+W<page.length)outside(i+W);
  }
  const scale=Math.max(.1,(r-l+1)/(width-14),(bottom-top+1)/(height-14));
  const x0=(r+l+1-width*scale)/2,y0=bottom+1-(height-7)*scale;
  const buf=Buffer.alloc(height*(width*4+1));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const j=y*(width*4+1)+x*4+1;
    let sumR=0,sumG=0,sumB=0,count=0;
    for(let v=0;v<4;v++){
      const sy=Math.floor(y0+(y+(v+.5)/4)*scale);
      if(sy<top||sy>bottom)continue;
      for(let u=0;u<4;u++){
        const sx=Math.floor(x0+(x+(u+.5)/4)*scale);
        if(sx<l||sx>r)continue;
        const color=page[sy*W+sx]||0xffffff;
        if(color===1)continue;
        sumR+=color>>>16&255;sumG+=color>>>8&255;sumB+=color&255;count++;
      }
    }
    if(count){
      buf[j]=Math.round(sumR/count);buf[j+1]=Math.round(sumG/count);buf[j+2]=Math.round(sumB/count);
      buf[j+3]=Math.round(255*count/16);
    }
  }
  // A narrow paper rim keeps dark ink readable against a dark room.
  const stride=4*width+1;
  for(let y=3;y<height-3;y++)for(let x=3;x<width-3;x++){
    const j=y*stride+4*x+1;
    if(buf[j+3]<96)continue;
    for(let v=-3;v<=3;v++)for(let u=-3;u<=3;u++){
      if(u*u+v*v>10)continue;
      const i=j+v*stride+4*u;
      if(!buf[i+3]){buf[i]=255;buf[i+1]=251;buf[i+2]=230;buf[i+3]=1;}
    }
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const j=y*stride+4*x+4;
    if(buf[j]===1)buf[j]=245;
  }
  return rgba(buf);
}

// A neutral, locally drawn keepsake replaces a withdrawn, hidden or fully erased design.
export const keepsake=cut([
  ['#a9412a',17,172,305,216,192,276,155,344,143,426,163,479,201,520,305,172,305],
  ['#fbad36',30,154,312,537,312,515,337,177,337,154,312],
  ['#ca483c',28,347,282,292,231,288,210,312,189,346,213,379,189,403,210,399,231,347,282],
  ['#ca483c',32,312,216,346,251,380,216],['#ffdf5b',24,199,308,494,308]
]);
export const cutHat=lines=>cut(lines)||keepsake;
