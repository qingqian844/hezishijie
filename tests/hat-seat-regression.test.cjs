const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {inflateSync}=require('node:zlib');
const {createHash}=require('node:crypto');
const publicRoot=path.join(__dirname,'../public/legacy');
const read=name=>fs.readFileSync(path.join(publicRoot,name));
const source=read('local-avatar-geometry.js').toString();
const directions=JSON.parse(read('avatar-directions.json'));
const identity=[1,0,0,1,0,0];
const numbers=value=>(value.match(/[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g)||[]).map(Number);
const point=(m,[x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
function multiply(a,b){return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];}
function transform(text=''){let result=identity;for(const [,name,args] of text.matchAll(/(matrix|translate|scale)\(([^)]*)\)/g)){const v=numbers(args),next=name==='matrix'?v:name==='translate'?[1,0,0,1,v[0],v[1]||0]:[v[0],0,0,v[1]??v[0],0,0];assert.equal(next.length,6);result=multiply(result,next);}return result;}
function xml(markup){const root={children:[]},stack=[root];for(const [,close,tag,attrs,end] of markup.matchAll(/<(\/?)([\w:-]+)\b([^>]*?)(\/?)>/g)){if(close){assert.equal(stack.at(-1).tag,tag);stack.pop();continue;}const node={tag,attrs:Object.fromEntries([...attrs.matchAll(/([\w:-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]])),children:[]};stack.at(-1).children.push(node);if(!end)stack.push(node);}assert.equal(stack.length,1);return root;}
function blackOutline(node,parent){const current=multiply(parent,transform(node.attrs.transform));if(node.tag==='path'&&node.attrs.fill==='#000000'&&node.attrs['fill-opacity']===undefined)return {node,matrix:current};for(const child of node.children){const found=blackOutline(child,current);if(found)return found;}}
function contours(d,m){
  const tokens=d.match(/[MLQZ]|[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g),runs=[];let run=null,at=0,command,current=[0,0];
  function close(){if(!run)return;const end=point(m,current);if(end.some((v,i)=>Math.abs(v-run.start[i])>1e-12))run.segments.push([end,run.start]);runs.push(run);run=null;}
  while(at<tokens.length){
    if(/^[MLQZ]$/.test(tokens[at]))command=tokens[at++];
    if(command==='Z'){close();command=null;continue;}
    if(command==='M'){close();current=[Number(tokens[at++]),Number(tokens[at++])];run={start:point(m,current),segments:[]};command='L';continue;}
    assert.ok(run,'authored subpath starts with M');const start=point(m,current);
    if(command==='L'){current=[Number(tokens[at++]),Number(tokens[at++])];run.segments.push([start,point(m,current)]);continue;}
    assert.equal(command,'Q');const control=[Number(tokens[at++]),Number(tokens[at++])];current=[Number(tokens[at++]),Number(tokens[at++])];run.segments.push([start,point(m,control),point(m,current)]);
  }
  close();return runs;
}
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],subtract=(a,b)=>a.map((v,i)=>v-b[i]),midpoint=(a,b)=>a.map((v,i)=>(v+b[i])/2);
const at=(segment,t)=>segment.length===2?segment[0].map((v,i)=>v+(segment[1][i]-v)*t):segment[0].map((v,i)=>(1-t)**2*v+2*(1-t)*t*segment[1][i]+t*t*segment[2][i]);
// Integrate x dy-y dx over the original L/Q, including its implicit closure.
// No sampled polygon or runtime lookup chooses the expected body contour.
function area(run){return Math.abs(run.segments.reduce((sum,segment)=>{
  if(segment.length===2)return sum+cross(segment[0],segment[1]);
  const [p,q,r]=segment,a=p.map((v,i)=>v-2*q[i]+r[i]),b=p.map((v,i)=>2*(q[i]-v));
  return sum+cross(b,a)/3+cross(p,a)+cross(p,b);
},0)/2);}
function support(run,axis){
  const candidates=[];
  for(const segment of run.segments){candidates.push(segment[0],segment.at(-1));if(segment.length===3){const [p,q,r]=segment,denominator=dot(p,axis)-2*dot(q,axis)+dot(r,axis);if(Math.abs(denominator)>1e-12){const t=(dot(p,axis)-dot(q,axis))/denominator;if(t>0&&t<1)candidates.push(at(segment,t));}}}
  const minimum=Math.min(...candidates.map(p=>dot(p,axis))),ties=candidates.filter(p=>Math.abs(dot(p,axis)-minimum)<=1e-9);
  // Exact flat support plateaus register at the middle of the support span.
  return [0,1].map(i=>(Math.min(...ties.map(p=>p[i]))+Math.max(...ties.map(p=>p[i])))/2);
}
function roots(a,b,c){if(Math.abs(a)<1e-10)return Math.abs(b)<1e-10?(Math.abs(c)<1e-10?[0,1]:[]):[-c/b];const disc=b*b-4*a*c;if(disc<-1e-10)return [];const square=Math.sqrt(Math.max(0,disc));return [(-b-square)/(2*a),(-b+square)/(2*a)];}
function anchors(run){
  const left=support(run,[1,1]),right=support(run,[-1,1]),upper=midpoint(left,right),lower=midpoint(support(run,[1,-1]),support(run,[-1,-1])),ray=subtract(lower,upper),hits=[];
  assert.ok(dot(ray,ray)>1,'source central ray is nondegenerate');
  for(const segment of run.segments){const [p,q,r]=segment,a=r?p.map((v,i)=>v-2*q[i]+r[i]):[0,0],b=r?p.map((v,i)=>2*(q[i]-v)):subtract(q,p),c=subtract(p,upper);
    for(const t of roots(cross(a,ray),cross(b,ray),cross(c,ray)))if(t>=-1e-9&&t<=1+1e-9){const hit=at(segment,Math.max(0,Math.min(1,t))),distance=dot(subtract(hit,upper),ray)/dot(ray,ray);if(distance>=-1e-9)hits.push({hit,distance});}
  }
  assert.ok(hits.length,'central ray intersects authored contour');const base=hits.sort((a,b)=>b.distance-a.distance)[0].hit;return [left,right,base];
}
function bbox(run){const left=support(run,[1,0])[0],right=support(run,[-1,0])[0],top=support(run,[0,1])[1],bottom=support(run,[0,-1])[1];return [left,top,right-left,bottom-top];}
// The second-largest closed contour in this exact source out_mc is the inner
// box. Its larger outline also includes the opened lid. This source-specific
// selection is verified across all 8 x 18 states, not generalized to new art.
const nativePaths=directions.map((markup,direction)=>{
  const root=xml(markup).children.find(n=>n.attrs.class==='native-avatar');
  assert.equal(root.attrs['data-direction'],String(direction));
  const states=root.children.filter(n=>['native-avatar-idle','native-avatar-walk-frame'].includes(n.attrs.class));
  assert.equal(states.length,18);
  return states.map((state,index)=>{
    assert.equal(state.attrs['data-index']??'-1',String(index-1));
    const found=blackOutline(state,transform(root.attrs.transform));assert.ok(found);
    const paths=contours(found.node.attrs.d,found.matrix).sort((a,b)=>area(b)-area(a));
    assert.ok(paths.length>=2);assert.ok(area(paths[1])>500);
    return paths;
  });
});
const nativeContours=nativePaths.map(states=>states.map(paths=>paths[1]));
const nativeAnchors=nativeContours.map(states=>states.map(anchors)),nativeBounds=nativeContours.map(states=>states.map(bbox));
function affine(from,to){const [p,q,r]=from,[u,v,w]=to,a=subtract(q,p),b=subtract(r,p),c=subtract(v,u),d=subtract(w,u),det=cross(a,b);assert.ok(Math.abs(det)>1);const xx=(c[0]*b[1]-d[0]*a[1])/det,xy=(c[1]*b[1]-d[1]*a[1])/det,yx=(d[0]*a[0]-c[0]*b[0])/det,yy=(d[1]*a[0]-c[1]*b[0])/det;return [xx,xy,yx,yy,u[0]-xx*p[0]-yx*p[1],u[1]-xy*p[0]-yy*p[1]];}
function near(actual,expected,tolerance=0.004,message='independent source bounds'){assert.equal(actual.length,expected.length);actual.forEach((value,i)=>assert.ok(Math.abs(value-expected[i])<=tolerance,message+' coordinate '+i+': '+value+' vs '+expected[i]));}
class Element{
  constructor(tag='div',className=''){this.tagName=tag;this.classes=new Set(className.split(/\s+/).filter(Boolean));this.dataset={};this.style={};this.attributes={};this.children=[];this.parentNode=null;this.isConnected=true;this.handlers=new Map();this.complete=true;this.naturalWidth=232;this.classList={contains:value=>this.classes.has(value)};}
  setAttribute(name,value){this.attributes[name]=String(value);if(name==='class')this.classes=new Set(String(value).split(/\s+/));}
  get firstChild(){return this.children[0]||null;}
  get lastElementChild(){return this.children.at(-1)||null;}
  get nextSibling(){return this.parentNode?.children[this.parentNode.children.indexOf(this)+1]||null;}
  insertBefore(child,node){
    child.remove();const at=this.children.indexOf(node);assert.notEqual(at,-1);
    this.children.splice(at,0,child);child.parentNode=this;child.isConnected=true;return child;
  }
  removeAttribute(name){delete this.attributes[name];}
  getAttribute(name){return this.attributes[name]??null;}
  appendChild(child){child.remove();child.parentNode=this;child.isConnected=true;this.children.push(child);return child;}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null;this.isConnected=false;}
  addEventListener(name,fn){const set=this.handlers.get(name)||new Set();set.add(fn);this.handlers.set(name,set);}
  removeEventListener(name,fn){this.handlers.get(name)?.delete(fn);}
  querySelectorAll(selector){const result=[],parts=selector.split(/\s+/),last=parts.pop(),matches=n=>last.startsWith('.')?n.classes.has(last.slice(1)):last.startsWith('#')?n.getAttribute('id')===last.slice(1):n.tagName===last;const visit=n=>{for(const child of n.children){if(matches(child)&&(!parts.length||ancestor(child,parts[0])))result.push(child);visit(child);}};const ancestor=(n,selector)=>{for(let p=n.parentNode;p;p=p.parentNode)if(p.classes.has(selector.slice(1)))return true;return false;};visit(this);return result;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
}
function fixture(direction,id){
  let time=0,next=0;const frames=new Map();const el=new Element('div','sprite spring'),box=el.appendChild(new Element('svg','box')),body=box.appendChild(new Element('g','native-avatar')),hat=el.appendChild(new Element('div','wearBox')),fallback=hat.appendChild(new Element('img'));body.dataset.direction=String(direction);hat.dataset.localHat=id;
  const doc={readyState:'complete',hidden:false,documentElement:el,querySelector:()=>null,querySelectorAll:selector=>selector==='.sprite'?[el]:[],createElementNS:(_,tag)=>new Element(tag),addEventListener(){},removeEventListener(){}};
  const root={document:doc,performance:{now:()=>time},MutationObserver:class{constructor(fn){this.fn=fn;}observe(){}disconnect(){}},requestAnimationFrame(fn){frames.set(++next,fn);return next;},cancelAnimationFrame(id){frames.delete(id);},addEventListener(){},removeEventListener(){}};
  root.Image=class{set src(v){this.complete=true;const bytes=read(v);this.naturalWidth=bytes.readUInt32BE(16);this.naturalHeight=bytes.readUInt32BE(20);this.onload();}};
  root.fetch=url=>{
    assert.equal(url,'/legacy/UI/avatar/native/body-surfaces.json');
    let value={ok:true,json:()=>JSON.parse(read('UI/avatar/native/body-surfaces.json'))};
    const response={then(f){value=f(value);return response;},catch(){return response;},finally(f){f();return response;}};
    return response;
  };
  vm.runInNewContext(read('canvas/mall/cap-packs.js').toString(),{window:root});vm.runInNewContext(read('local-inventory.js').toString(),{window:root,document:doc,Promise,console});vm.runInNewContext(source,{window:root,Date});
  return {root,el,box,body,hat,fallback,cfg:root.BoxInventory.describeHat(id,(3-direction+8)%8),seat:()=>box.querySelector('.native-avatar-wear-layer'),image:()=>box.querySelector('image'),tick(n){time=n;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(n));},walk(){el.classes.add('walkani');root.BoxAvatarGeometry.refresh();}};
}
const pngCache=new Map();
function png(name){
  if(pngCache.has(name))return pngCache.get(name);const bytes=read(name);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');let width,height,at=8;const chunks=[];
  while(at<bytes.length){const n=bytes.readUInt32BE(at),type=bytes.toString('ascii',at+4,at+8),data=bytes.subarray(at+8,at+8+n);if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);assert.equal(data[8],8);assert.equal(data[9],6);assert.equal(data[12],0);}if(type==='IDAT')chunks.push(data);at+=n+12;}
  const raw=inflateSync(Buffer.concat(chunks)),stride=width*4,pixels=Buffer.alloc(stride*height);assert.equal(raw.length,(stride+1)*height);const paeth=(a,b,c)=>{const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);return x<=y&&x<=z?a:y<=z?b:c;};
  for(let y=0;y<height;y++){const filter=raw[y*(stride+1)];assert.ok(filter<=4);for(let x=0;x<stride;x++){const index=y*stride+x,left=x>=4?pixels[index-4]:0,up=y?pixels[index-stride]:0,diagonal=y&&x>=4?pixels[index-stride-4]:0,prediction=filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):paeth(left,up,diagonal);pixels[index]=(raw[y*(stride+1)+1+x]+prediction)&255;}}
  const alpha=(x,y)=>pixels[(y*width+x)*4+3];let left=width,top=height,right=0,bottom=0;for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(alpha(x,y)>=128){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);}const result={bytes,width,height,alpha,opaque:[left,top,right,bottom]};pngCache.set(name,result);return result;
}
function gap(image,row){const candidates=[];let from=null;for(let x=0;x<image.width;x++){if(image.alpha(x,row)<128&&from===null)from=x;else if(image.alpha(x,row)>=128&&from!==null){if(from>0&&x-from>=image.width*.08&&from<image.width*.65&&x>image.width*.35)candidates.push([from,x]);from=null;}}return candidates.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0]||null;}
const front=[{id:'10022',file:'canvas/mall/assets/wear/custom/10022/s.png',size:[232,234],arch:162,row:194,opening:[46,186],hash:'3a4450a14eeb45da73c7c6adee552689d422f3a37ec64216f14126854fbf7c80'},{id:'10118',file:'assets/wear/community/10118-v1.png',size:[1312,1199],arch:682,row:844,opening:[397,914],hash:'df0205a93dd922f7f08d7e44392460cd25538b34a56324c0546e66801bffae3e'},{id:'10050',file:'assets/wear/10050.png',size:[590,514],arch:386,row:446,opening:[162,427],hash:'a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459'}];

test('native shoulders and central base are independently derived from all 144 original quadratic contours',()=>{
  assert.equal(createHash('sha256').update(read('avatar-directions.json')).digest('hex'),'473c835433323795682cbca58444f117e4c46be180cf7b945bad5c8242b9ec2c');
  assert.equal(nativeAnchors.length,8);for(const states of nativeAnchors){assert.equal(states.length,18);for(const [left,right,base] of states){assert.ok([left,right,base].flat().every(Number.isFinite));assert.ok(cross(subtract(right,left),subtract(base,left))>100,'ordered, nondegenerate source triangle');assert.ok(base[1]>Math.max(left[1],right[1]),'central base is below both original shoulders');}}
  const upper=nativeAnchors[3][0],bound=nativeBounds[3][0];assert.ok(upper[0][0]>bound[0]+1&&upper[1][0]<bound[0]+bound[2]-1,'actual shoulder supports are not bbox corners');assert.doesNotMatch(source,/headDelta/);
});

test('actual SVG matrices attach all three original landmarks through native tilt instead of diagonal bbox scaling',()=>{
  let nonDiagonalFrames=0;
  for(const id of ['10022','10118','10050'])for(let dir=0;dir<8;dir++){const f=fixture(dir,id),idle=nativeAnchors[dir][0];near(numbers(f.seat().getAttribute('transform')),identity,1e-10);f.walk();for(let index=0;index<17;index++){f.tick(index*40);const matrix=numbers(f.seat().getAttribute('transform')),target=nativeAnchors[dir][index+1],expected=affine(idle,target),label='hat '+id+' direction '+dir+' frame '+index;
    for(let anchor=0;anchor<3;anchor++)near(point(matrix,idle[anchor]),target[anchor],0.006,label+' landmark '+anchor);
    near(matrix,expected,0.006,label+' full affine');if(Math.abs(expected[1])+Math.abs(expected[2])>.01){nonDiagonalFrames++;assert.ok(Math.abs(matrix[1])+Math.abs(matrix[2])>.008,label+' follows authored tilt');}
    assert.equal(f.hat.style.transform,'scale(1)');assert.equal(f.image().getAttribute('href'),f.cfg.src);assert.equal(f.body.dataset.frame,String(index));}f.root.BoxAvatarGeometry.destroy();}
  assert.ok(nonDiagonalFrames>24,'independent source contains enough tilt to reject the previous bbox approach');
});

test('three preserved front PNG openings and opaque lower edges are measured from decoded pixels',()=>{
  for(const row of front){const image=png(row.file);assert.deepEqual([image.width,image.height],row.size);assert.equal(createHash('sha256').update(image.bytes).digest('hex'),row.hash);assert.deepEqual(gap(image,row.row),row.opening);let arch;for(let y=Math.floor(image.height*.4);y<image.height;y++)if(gap(image,y)){arch=y;break;}assert.equal(arch,row.arch);assert.ok(image.opaque[3]>row.row);assert.equal(image.alpha(Math.floor((row.opening[0]+row.opening[1])/2),row.row)<128,true);}
  const back=png('canvas/mall/assets/wear/custom/10022/n.png');assert.equal(gap(back,Math.floor(back.height*.8)),null,'source rear view is closed, not a missing front aperture');
});

test('front hats seat their real opening and opaque lower rim around the body throughout all native frames',()=>{
  for(const row of front){const image=png(row.file),f=fixture(3,row.id),cfg=f.cfg,idle=nativeBounds[3][0],scale=cfg.width/image.width,left=cfg.left+row.opening[0]*scale,right=cfg.left+row.opening[1]*scale,rim=cfg.top+image.opaque[3]*scale,arch=cfg.top+row.arch*scale;
    assert.ok(Math.abs((left+right)/2-(idle[0]+idle[2]/2))<3,row.id+' aperture centre seats on main body');assert.ok(right-left>idle[2]*.9&&right-left<idle[2]*1.2,row.id+' aperture covers the real box width');assert.ok(Math.abs(rim-(idle[1]+idle[3]))<6,row.id+' opaque rim ends near body bottom');assert.ok(arch>idle[1]-2&&arch<idle[1]+idle[3]*.65,row.id+' visible face opening is within body');
    f.walk();for(let index=0;index<17;index++){f.tick(index*40);const matrix=numbers(f.seat().getAttribute('transform')),expected=affine(nativeAnchors[3][0],nativeAnchors[3][index+1]);for(const registered of [[left,cfg.top+row.row*scale],[right,cfg.top+row.row*scale],[(left+right)/2,rim],[(left+right)/2,arch]])near(point(matrix,registered),point(expected,registered),0.009,row.id+' opening/rim tracks actual three-point body frame '+index);}
    f.root.BoxAvatarGeometry.destroy();
  }
});

test('closed rear rabbit and cabbage hoods overlap the real box while exposing its lower body in every native frame',()=>{
  for(const id of ['10022','10118'])for(const wear of [3,4,5]){
    const dir=(3-wear+8)%8,f=fixture(dir,id),cfg=f.cfg,image=png(cfg.src),body=nativeBounds[dir][0],idle=nativeAnchors[dir][0],scale=cfg.width/image.width;
    assert.equal(cfg.seatModel,'pixel-contact-native-frame-v3');assert.equal(cfg.seatStrategy,'hood');assert.equal(cfg.headAttachment.fit,'affine');
    const opaqueWidth=(image.opaque[2]-image.opaque[0])*scale,rim=cfg.top+image.opaque[3]*scale,visible=body[1]+body[3]-rim;
    assert.ok(rim>body[1]&&rim<body[1]+body[3],id+' rear '+wear+' lower hood sits inside native body');
    assert.ok(visible>=9&&visible<=body[3]*.6,id+' rear '+wear+' exposes '+visible+'px of authentic box body');
    assert.ok(opaqueWidth>=body[2]*.9&&opaqueWidth<=body[2]*1.3,id+' rear '+wear+' opaque width fits the original box');
    const centre=cfg.left+(image.opaque[0]+image.opaque[2])/2*scale;
    assert.ok(Math.abs(centre-(body[0]+body[2]/2))<3,id+' rear '+wear+' remains centred on actual box');
    const upper=midpoint(idle[0],idle[1]),probe=upper.map((v,i)=>v+.9*(idle[2][i]-v)),rimPoint=[centre,rim];
    const alphaAt=p=>{let x=(p[0]-cfg.left)/cfg.width*image.width;const y=(p[1]-cfg.top)/cfg.height*image.height;if(cfg.mirror)x=image.width-x;return x<0||x>=image.width||y<0||y>=image.height?0:image.alpha(Math.floor(x),Math.floor(y));};
    assert.ok(alphaAt(probe)<128,id+' original rear PNG leaves the lower native body visible');
    f.walk();for(let index=0;index<17;index++){
      f.tick(index*40);const matrix=numbers(f.seat().getAttribute('transform')),expected=affine(idle,nativeAnchors[dir][index+1]);
      near(point(matrix,rimPoint),point(expected,rimPoint),0.009,id+' rear '+wear+' rim is seated during source frame '+index);
      near(point(matrix,probe),point(expected,probe),0.009,id+' rear '+wear+' exposed body follows source frame '+index);
      assert.equal(f.image().getAttribute('href'),cfg.src);
    }
    f.root.BoxAvatarGeometry.destroy();
  }
});

test('mirrored SVG images reflect within their fitted image rectangle and retain true PNG proportions',()=>{
  for(const id of ['10022','10118','10050'])for(let dir=0;dir<8;dir++){const f=fixture(dir,id),cfg=f.cfg,bytes=read(cfg.src),pixelWidth=bytes.readUInt32BE(16),pixelHeight=bytes.readUInt32BE(20);assert.equal(cfg.height,Number((cfg.width*pixelHeight/pixelWidth).toFixed(5)));const actual=transform(f.image().parentNode.getAttribute('transform')||''),a=point(actual,[cfg.left,cfg.top]),b=point(actual,[cfg.left+cfg.width,cfg.top]);near(cfg.mirror?[b[0],a[0]]:[a[0],b[0]],[cfg.left,cfg.left+cfg.width],1e-10);assert.equal(f.image().getAttribute('height'),String(cfg.height));f.root.BoxAvatarGeometry.destroy();}
});

const preservedViews={"10022":[{"src":"canvas/mall/assets/wear/custom/10022/s.png","mirror":false,"sha256":"3a4450a14eeb45da73c7c6adee552689d422f3a37ec64216f14126854fbf7c80"},{"src":"canvas/mall/assets/wear/custom/10022/se.png","mirror":true,"sha256":"2ef2b4b36730d9d5120014365607c9c540a96b4ab8a3662bc66d261ac95d5ad3"},{"src":"canvas/mall/assets/wear/custom/10022/e.png","mirror":true,"sha256":"589ce612b25ce7682fec9e9a32cfb4e1716870683b58eaec630de41aee13bde0"},{"src":"canvas/mall/assets/wear/custom/10022/ne.png","mirror":true,"sha256":"880db2edbd9536d8097b16528419310bba727e66ea964e359e2475eb44406967"},{"src":"canvas/mall/assets/wear/custom/10022/n.png","mirror":false,"sha256":"a3079e54dc8ba4e4c0185135c59ede5cf7cee3d3430a7d53094fb426b8553938"},{"src":"canvas/mall/assets/wear/custom/10022/nw.png","mirror":false,"sha256":"880db2edbd9536d8097b16528419310bba727e66ea964e359e2475eb44406967"},{"src":"canvas/mall/assets/wear/custom/10022/w.png","mirror":false,"sha256":"589ce612b25ce7682fec9e9a32cfb4e1716870683b58eaec630de41aee13bde0"},{"src":"canvas/mall/assets/wear/custom/10022/sw.png","mirror":false,"sha256":"2ef2b4b36730d9d5120014365607c9c540a96b4ab8a3662bc66d261ac95d5ad3"}],"10118":[{"src":"assets/wear/community/10118-v1.png","mirror":false,"sha256":"df0205a93dd922f7f08d7e44392460cd25538b34a56324c0546e66801bffae3e"},{"src":"assets/wear/community/directions/10118/se-v1.png","mirror":false,"sha256":"55ed0291f6b27abd12375167cd05cd81d31aa125aea76da7f5e505746318cdc1"},{"src":"assets/wear/community/directions/10118/e-v1.png","mirror":false,"sha256":"de3d6be2e5c3f65b2f15edb2e5d5a2288c039e65fa20b80d01f61d0c99c84665"},{"src":"assets/wear/community/directions/10118/ne-v1.png","mirror":false,"sha256":"1ae6abed09db828a41d30965650318883b79b79c34deacabf9737a67ed747b60"},{"src":"assets/wear/community/directions/10118/n-v1.png","mirror":false,"sha256":"bf90311291be2bbe4bbec99184b6f0affcfd8e20e823e88084d66600f9ba1229"},{"src":"assets/wear/community/directions/10118/nw-v1.png","mirror":false,"sha256":"c441a1222e8e0bc2863d687186685c802d7acc1da135de69f4b1e36d790d70bc"},{"src":"assets/wear/community/directions/10118/w-v1.png","mirror":false,"sha256":"0902d745c28cbb423f0c8aaccd34b1311b407641277abeea41488448b0f490e9"},{"src":"assets/wear/community/directions/10118/sw-v1.png","mirror":false,"sha256":"47395428d11e3f122813cdd3172542537ccf313077b870d60c95fd6d0a134cf3"}],"10050":[{"src":"assets/wear/10050.png","mirror":false,"sha256":"a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459"},{"src":"assets/wear/10050.png","mirror":false,"sha256":"a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459"},{"src":"assets/wear/10050.png","mirror":false,"sha256":"a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459"},{"src":"assets/wear/10050.png","mirror":false,"sha256":"a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459"},{"src":"assets/wear/10050.png","mirror":false,"sha256":"a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459"},{"src":"assets/wear/10050.png","mirror":false,"sha256":"a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459"},{"src":"assets/wear/10050.png","mirror":false,"sha256":"a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459"},{"src":"assets/wear/10050.png","mirror":false,"sha256":"a78c0af4ce7f0dfd97ba5c39697d174775305c2b38ded45fb33f980a33779459"}]};

test('all 24 registered views retain preserved PNG bytes and mirror identity with candy honestly using one front image',()=>{
  const packBytes=read('canvas/mall/cap-packs.js');
  assert.equal(createHash('sha256').update(packBytes).digest('hex'),'10486c5a6d68f6f88b63820d312b42f1d3eea969f6836ff96024ff6a4a254ea0');
  const evidence=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/source-caps-mining-20261019.json'))),packText=packBytes.toString(),packs=JSON.parse(packText.slice(packText.indexOf('{')).trim().replace(/;\s*$/,''));
  assert.equal(evidence.oldPackIds.length,13);for(const id of evidence.oldPackIds)assert.equal(createHash('sha256').update(JSON.stringify(packs[id])).digest('hex'),evidence.packHashes[id],id+' original registration preserved');
  for(const [id,views] of Object.entries(preservedViews))for(let wear=0;wear<8;wear++){const f=fixture((3-wear+8)%8,id),cfg=f.cfg,expected=views[wear];assert.equal(cfg.src,expected.src);assert.equal(!!cfg.mirror,expected.mirror);assert.equal(createHash('sha256').update(read(cfg.src)).digest('hex'),expected.sha256);f.root.BoxAvatarGeometry.destroy();}
  assert.equal(new Set(preservedViews['10050'].map(row=>row.src)).size,1);assert.equal(preservedViews['10050'][0].src,'assets/wear/10050.png');
});

// Exercise the real atlas as well as the original single-image fallbacks.
// No DOM screenshots, synthetic atlas cells or private artwork are required.
async function loadDirections(f) {
  const {root}=f,originalFetch=root.fetch;
  root.fetch=(url,...args)=>url==='/legacy/data/hat-directions-r28.json'?
    Promise.resolve({ok:true,json:()=>JSON.parse(read('data/hat-directions-r28.json'))}):originalFetch(url,...args);
  vm.runInNewContext(read('local-crystal-wearables.js').toString(),{window:root});
  vm.runInNewContext(read('local-hat-directions.js').toString(),{window:root,Promise});
  assert.equal(await root.BoxHatDirections.ready,true);
}

function nativeAlpha(cfg){
  const img=png(cfg.src),{width,height}=cfg.imageFrame;
  const {x=0,y=0}=cfg.frame||{};
  return (px,py)=>{
    const sx=Math.floor((px-cfg.left)*width/cfg.width);
    const sy=Math.floor((py-cfg.top)*height/cfg.height);
    if(sx<0||sy<0||sx>=width||sy>=height)return 0;
    return img.alpha(x+(cfg.mirror?width-1-sx:sx),y+sy);
  };
}

test('实装图集的正面与独立商城、首屏备用图重合，转向后仍从原图坐标落到接触点',async t=>{
  const f=fixture(3,'10050');t.after(()=>f.root.BoxAvatarGeometry.destroy());
  const {root}=f,bank=JSON.parse(read('data/hat-directions-r28.json'));
  vm.runInNewContext(read('local-crystal-wearables.js').toString(),{window:root});
  const frontRows=Object.entries(bank.hats).filter(([,row])=>row.metadata.registrationKind==='directional-brim-fit')
    .map(([id])=>[id,root.BoxInventory.describeHat(id,0)]);
  assert.ok(frontRows.length>=20);
  await loadDirections(f);
  for(const [id,base] of frontRows){
    const front=root.BoxInventory.describeHat(id,0);
    for(const key of ['src','width','height','left','top'])assert.equal(front[key],base[key],id+' '+key);
    assert.equal(front.headAttachment.fit,base.headAttachment.fit,id);
    for(let wear=0;wear<8;wear++){
      const cfg=root.BoxInventory.describeHat(id,wear),img=cfg.imageFrame;
      assert.ok(root.BoxHatDirections.isDescriptor(cfg),id+' '+wear);
      assert.equal(cfg.attachmentRole,'head');
      const [x,y]=cfg.headAnchor.source;
      assert.ok(x>=0&&x<=img.width&&y>=0&&y<=img.height);
      near([cfg.left+cfg.width*(cfg.mirror?1-x/img.width:x/img.width),cfg.top+cfg.height*y/img.height],cfg.headAnchor.target,.001,id+' '+wear);
      near(cfg.headAnchor.sheetSource,[x+(cfg.frame?.x||0),y+(cfg.frame?.y||0)],.001,id+' sheet '+wear);
      assert.ok(Math.abs(cfg.width*img.height/img.width-cfg.height)<.001);
    }
  }
});

test('侏罗森林棒棒糖：左右斜面帽口都压在脸侧，八向转身和走动不偏移、不重复挂载',async t=>{
  const f=fixture(4,'10050');t.after(()=>f.root.BoxAvatarGeometry.destroy());
  f.el.id='move';
  await loadDirections(f);
  const seen=new Set();
  for(const wear of [7,1,0,2,3,4,5,6]){
    const dir=(3-wear+8)%8,cfg=f.root.BoxInventory.describeHat('10050',wear);
    f.el.classes.delete('walkani');f.body.dataset.direction=String(dir);
    f.root.BoxAvatarGeometry.refresh();
    assert.equal(f.image().getAttribute('href'),cfg.src);
    const frame=cfg.frame;
    if(wear)assert.equal(f.image().parentNode.getAttribute('viewBox'),[frame.x,frame.y,frame.width,frame.height].join(' '));
    seen.add(cfg.src+':'+(frame?.x||0)+':'+(frame?.y||0));
    if(wear===1||wear===7){
      // Sample the real rim along the outside cheek. It must be opaque
      // one pixel inside the native contour and open towards the nose.
      const [left,,width]=nativeBounds[dir][0],alpha=nativeAlpha(cfg);
      const edge=wear===7?left+1:left+width-1,inside=wear===7?12:39;
      for(let y=26;y<=33;y++){
        assert.ok(alpha(edge,y)>=128,wear+' cheek at '+y);
        assert.ok(alpha(inside,y)<128,wear+' aperture at '+y);
      }
    }
    const start=wear*720;
    f.tick(start);f.walk();
    for(let index=0;index<17;index++){
      f.tick(start+index*40);
      const m=numbers(f.seat().getAttribute('transform'));
      for(const [i,p] of nativeAnchors[dir][0].entries())near(point(m,p),nativeAnchors[dir][index+1][i],.006,wear+' / '+index);
      assert.equal(f.box.querySelectorAll('.native-avatar-wear-layer').length,1);
    }
  }
  assert.equal(seen.size,8);
});

test('包头帽保留两眼，背面压住盒顶；天蝎座朝左和朝右的脸窗不再同向',async t=>{
  const f=fixture(3,'10050');t.after(()=>f.root.BoxAvatarGeometry.destroy());
  await loadDirections(f);
  // Centres of both pupils in the original standing SVG (host-53 space).
  const eyes={0:[[15.1,43.3],[37.9,43.3]],1:[[43.4,40.8],[26.2,43.85]],2:[[41.5,42.55],[46.2,36.05]],
    6:[[6.8,36.2],[11.55,42.75]],7:[[7.1,41.3],[24.3,44.35]]};
  for(const id of ['10050','10115','10116','10268','10355','10264','10270']){
    for(const [dir,points] of Object.entries(eyes)){
      const alpha=nativeAlpha(f.root.BoxInventory.describeHat(id,Number(dir)));
      for(const [x,y] of points)assert.ok(alpha(x,y)<128,id+' '+dir+' eye '+x);
    }
    if(['10050','10115','10116'].includes(id))for(const wear of [3,4,5]){
      const alpha=nativeAlpha(f.root.BoxInventory.describeHat(id,wear));
      const [l,r]=nativeAnchors[(3-wear+8)%8][0];
      for(const [x,y] of [l,midpoint(l,r),r])assert.ok(alpha(x,y)>=128,id+' rear '+wear+' shoulder '+x);
    }
    pngCache.clear(); // Release full-size decoded sheets before the next hat.
  }
  for(const wear of [1,7]){
    const alpha=nativeAlpha(f.root.BoxInventory.describeHat('10268',wear));
    assert.ok(alpha(wear===1?38:15,37)<128);
    assert.ok(alpha(wear===1?15:38,37)>=128);
  }
});

// The native side pupils are narrower than the frontal pair. Use the two
// lowest pupil-sized black contours rather than a fixed point on the idle head.
function pupilCentres(dir){
  const profile=dir===1||dir===5;
  return nativePaths[dir].map(paths=>{
    const eyes=paths.map(bbox).filter(([,,w,h])=>w>(profile ? .65 : 3.1)&&w<6.2&&h>2.95&&h<6.95)
      .map(([x,y,w,h])=>[x+w/2,y+h/2]).sort((a,b)=>b[1]-a[1]).slice(0,2);
    assert.equal(eyes.length,2);
    return eyes;
  });
}

test('十八款包头帽和头饰：从站立到每一步，真实 PNG 各朝向的脸窗均露出双眼中心',async t=>{
  const f=fixture(3,'10050');
  t.after(()=>{f.root.BoxAvatarGeometry.destroy();pngCache.clear();});
  await loadDirections(f);
  const poses=[0,1,2,6,7].map(wear=>{
    const dir=(3-wear+8)%8;
    return {wear,dir,frames:pupilCentres(dir)};
  });
  let start=0;
  for(const id of ['10050','10022','10118','10115','10236','10241','10264','10270','10365','10366','beegift','touzi','tuzhu','zztest','cattle','tiger','10271','10356']){
    f.hat.dataset.localHat=id;
    for(const {wear,dir,frames} of poses){
      f.el.classes.delete('walkani');f.body.dataset.direction=String(dir);
      f.root.BoxAvatarGeometry.refresh();
      const cfg=f.root.BoxInventory.describeHat(id,wear),opaque=nativeAlpha(cfg);
      assert.equal(f.image().getAttribute('href'),cfg.src);
      f.tick(start);
      for(const [i,eyes] of frames.entries()){
        if(i===1)f.walk();
        if(i)f.tick(start+(i-1)*40);
        const [a,b,c,d,tx,ty]=numbers(f.seat().getAttribute('transform')),det=a*d-b*c;
        assert.ok(det>0);
        for(const [x,y] of eyes){
          const u=((x-tx)*d-(y-ty)*c)/det,v=((y-ty)*a-(x-tx)*b)/det;
          assert.ok(opaque(u,v)<128,id+' view '+wear+' pose '+i+' pupil '+x+','+y);
        }
      }
      start+=720;
    }
    pngCache.clear();
  }
});

test('土著帽对准盒顶，朝向图集加载前后均不再套住整张脸；鱼帽正面不串到相邻格',async t=>{
  const f=fixture(3,'tuzhu');t.after(()=>{f.root.BoxAvatarGeometry.destroy();pngCache.clear();});
  vm.runInNewContext(read('local-crystal-wearables.js').toString(),{window:f.root});
  for(const ready of [false,true]){
    if(ready)await loadDirections(f);
    for(let wear=0;wear<8;wear++){
      const hat=f.root.BoxInventory.describeHat('tuzhu',wear),dir=(3-wear+8)%8;
      const [l,r]=nativeAnchors[dir][0],centre=midpoint(l,r);
      assert.equal(hat.seatStrategy,'surface');
      near(hat.headAnchor.target,centre,1);
      const sample=nativeAlpha(hat);
      assert.ok(sample(centre[0],centre[1]-2)>128,'crown '+wear);
      assert.ok(sample(centre[0],centre[1]+8)<128,'face '+wear);
    }
    const fish=f.root.BoxInventory.describeHat('10236',0),sample=nativeAlpha(fish);
    assert.equal(fish.frame.width,fish.imageFrame.width);
    for(let y=fish.top;y<fish.top+fish.height;y+=.5)assert.ok(sample(fish.left+fish.width-.5,y)<128);
  }
});

test('面罩内衬位于角色背后，与帽沿同帧；转身、摘帽、切换到普通盒帽时清除',async t=>{
  const f=fixture(3,'10310');t.after(()=>f.root.BoxAvatarGeometry.destroy());
  await loadDirections(f);
  let time=0;
  for(const [id,wear] of [['10310',2],['10310',6],['10168',7],['10115',2],['10264',1],['10264',7]]){
    f.el.classes.delete('walkani');
    f.hat.dataset.localHat=id;f.body.dataset.direction=String((3-wear+8)%8);
    f.root.BoxAvatarGeometry.refresh();
    const wall=f.box.querySelector('.native-hat-lining');
    assert.ok(wall,id+' '+wear);
    assert.equal(wall.nextSibling,f.body);
    assert.equal(f.box.lastElementChild,f.seat());
    const inner=wall.firstChild.getAttribute('transform')||'';
    if(id==='10310')assert.ok(inner.endsWith(wear===6?'scale(-1 1)':'scale(1 1)'));
    f.tick(time);f.walk();
    for(let i=0;i<17;i++){
      f.tick(time+i*40);
      assert.equal(wall.getAttribute('transform'),f.seat().getAttribute('transform'));
      assert.equal(f.box.querySelectorAll('.native-hat-lining').length,1);
    }
    time+=720;
    f.body.dataset.direction='7';f.root.BoxAvatarGeometry.refresh();
    assert.equal(wall.isConnected,false);
    assert.equal(f.box.querySelector('.native-hat-lining'),null);
  }
  for(const id of ['10050','tuzhu','default']){
    f.hat.dataset.localHat=id;f.root.BoxAvatarGeometry.refresh();
    assert.equal(f.box.querySelector('.native-hat-lining'),null);
  }
});

test('口罩留出眼睛，背后不再显示正面；蜗牛帽、分享套装和长鼻子大象不遮眼，面具不露第二张脸',async t=>{
  const f=fixture(3,'n95');
  t.after(()=>{f.root.BoxAvatarGeometry.destroy();pngCache.clear();});
  await loadDirections(f);
  const {BoxInventory:inv,BoxAvatarGeometry:geometry}=f.root;
  const open=['n95','10045','share','10163'];
  const masks=['diaochan','liubei','simayi','xiahouyuan','zhangfeii','zhenji','zhoutai','zhugeliang'];
  const faces=[0,1,2,6,7].map(wear=>{
    const dir=(3-wear+8)%8;
    return {wear,dir,eyes:pupilCentres(dir)};
  });
  let time=0;
  for(const id of [...open,...masks]){
    f.hat.dataset.localHat=id;
    for(const {wear,dir,eyes} of faces){
      f.el.classes.delete('walkani');f.body.dataset.direction=String(dir);
      geometry.refresh();
      const cfg=inv.describeHat(id,wear),sample=nativeAlpha(cfg);
      assert.equal(inv.coversBox(cfg),false);
      assert.equal(f.image().getAttribute('href'),cfg.src);
      f.tick(time);
      for(const [i,pupils] of eyes.entries()){
        if(i===1)f.walk();
        if(i)f.tick(time+(i-1)*40);
        const [a,b,c,d,e,h]=numbers(f.seat().getAttribute('transform')),det=a*d-b*c;
        for(const [x,y] of pupils){
          const opacity=sample(((x-e)*d-(y-h)*c)/det,((y-h)*a-(x-e)*b)/det);
          assert.equal(opacity<128,open.includes(id),id+' view '+wear+' frame '+i+' pupil '+x+','+y);
        }
      }
      time+=720;
    }
    pngCache.clear();
  }
  f.el.classes.delete('walkani');f.hat.dataset.localHat='n95';
  for(const wear of [0,3,4,5,7]){
    f.body.dataset.direction=String((3-wear+8)%8);geometry.refresh();
    const cfg=inv.describeHat('n95',wear);
    assert.equal(f.body.getAttribute('clip-path'),null,'a mouth covering keeps the lid');
    if(wear===4){
      assert.equal(f.seat().nextSibling,f.body);
      assert.ok(cfg.left>=10&&cfg.left+cfg.width<=43);
    }else if(wear===3||wear===5)assert.equal(nativeAlpha(cfg)(25,32),0);
    else assert.equal(f.box.lastElementChild,f.seat());
  }
  assert.ok(nativeAlpha(inv.describeHat('n95',0))(26.5,47.5)>=128,'covers the mouth, not the nose bridge');
});

test('全包式帽壳不露出方角，正背面落在同一底边；切回开脸帽立即还原轮廓',async t=>{
  const f=fixture(3,'10106');t.after(()=>{f.root.BoxAvatarGeometry.destroy();pngCache.clear();});
  await loadDirections(f);
  const {BoxInventory:inv,BoxAvatarGeometry:geometry}=f.root;
  const path=()=>f.box.querySelector('#'+f.body.getAttribute('clip-path').slice(5,-1)).firstChild.getAttribute('d');
  for(const id of ['10106','zhihuihuapen','10120','sunflower','10141','10195','sunbottle','MJ','blackmj','cpkj','cpky']){
    f.hat.dataset.localHat=id;
    for(let wear=0;wear<8;wear++){
      const dir=(3-wear+8)%8,cfg=inv.describeHat(id,wear);
      f.body.dataset.direction=String(dir);geometry.refresh();
      assert.equal(inv.coversBox(cfg),true);
      assert.equal(path(),'M0 0Z');
      assert.equal(f.box.getAttribute('clip-path'),null,'keep mounted shell and spring');
      assert.equal(cfg.showFoot,true);assert.equal(cfg.showBody,true);
      assert.equal(f.seat().getAttribute('data-local-hat'),id);
      const sample=nativeAlpha(cfg);
      for(const x of [24,27,30])for(const y of [25,29,33])assert.ok(sample(x,y)>=200,id+' '+wear+' solid core');
      if(['10106','zhihuihuapen','sunbottle'].includes(id)){
        assert.ok(Math.abs(cfg.headAnchor.target[1]-nativeAnchors[dir][0][2][1])<1.01,id+' '+wear+' base');
      }
    }
    pngCache.clear();
    f.hat.dataset.localHat='10050';geometry.refresh();
    assert.notEqual(path(),'M0 0Z');
  }
  f.hat.dataset.localHat='default';geometry.refresh();
  assert.equal(f.body.getAttribute('clip-path'),null);
});

test('长鼻子大象正面只取本格，保留耳朵、鼻子与原图集比例',async t=>{
  const f=fixture(3,'10163');t.after(()=>{f.root.BoxAvatarGeometry.destroy();pngCache.clear();});
  await loadDirections(f);
  const {frame,src}=f.root.BoxInventory.describeHat('10163',0);
  const img=png(src),right=frame.x+frame.width;
  const filled=x=>Array.from({length:frame.height},(_,i)=>img.alpha(x,frame.y+i)).some(a=>a>=128);
  assert.ok(filled(410));assert.ok(filled(439),'there is a neighbouring object');
  assert.ok(right>413&&right<434);
  for(let x=right-3;x<right;x++)assert.equal(filled(x),false);
});

// Exercise the two native direction groups without letting a fake HTML Image
// imply an SVG <image> has loaded. The real URL may be an atlas over 1 MiB.
function turnFixture(){
  const f=fixture(4,'default'),{root,el,box}=f,doc=root.document;
  el.id='move';
  const images=[],banks=JSON.parse(read('avatar-directions.json'));
  const spring=box.appendChild(new Element('g','native-avatar-foot-bank'));
  const body=()=>box.querySelector('.native-avatar'),api=root.BoxAvatarGeometry;
  class VectorImage extends Element{constructor(){super('image');images.push(this);}}
  root.SVGImageElement=VectorImage;
  const create=doc.createElementNS;
  doc.createElementNS=(ns,tag)=>{
    if(tag==='image')return new VectorImage();
    const node=create(ns,tag);
    if(tag==='svg')Object.defineProperty(node,'innerHTML',{set(markup){
      const dir=banks.indexOf(markup);
      if(dir<0)return;
      assert.ok(markup.includes('class="native-avatar-foot-bank"'));
      this.appendChild(new Element('g','native-avatar')).dataset.direction=String(dir);
      this.appendChild(new Element('g','native-avatar-foot-bank'));
    }});
    return node;
  };
  function face(wear,id){
    const dir=(3-wear+8)%8;
    if(id)f.hat.dataset.localHat=id;
    assert.equal(api.turn(box,dir,banks[dir]),true);
    api.refresh();
    assert.equal(body().dataset.direction,String(dir));
    return f.image();
  }
  return {...f,images,face,head:body,api,spring};
}

test('连续转身只切图集窗口，保留原图、步态、贴合裁剪与动作层',async t=>{
  const f=turnFixture();t.after(()=>f.api.destroy());await loadDirections(f);
  const hat=f.face(7,'10050'),seat=f.seat();
  assert.equal(f.hat.dataset.seatMounted,undefined);
  assert.equal(seat.getAttribute('visibility'),'hidden');
  hat.onload();
  const action=f.box.appendChild(new Element('svg','native-action-body-animation'));
  f.walk();
  for(const [i,wear] of [7,1,5,2,2,6,3,4,7,5,4,6].entries()){
    const old=f.head(),bank=f.box.querySelector('.native-avatar-foot-bank');
    const same=Number(old.dataset.direction)===(3-wear+8)%8;
    f.tick(i*40);
    assert.equal(f.face(wear),hat);
    assert.equal(f.seat(),seat);
    assert.equal(f.images.length,1);
    assert.equal(f.head()===old,same);
    assert.equal(f.box.querySelector('.native-avatar-foot-bank')===bank,same);
    if(!same)assert.equal(old.getAttribute('clip-path'),null);
    assert.equal(f.box.querySelectorAll('.native-avatar').length,1);
    assert.equal(f.box.querySelectorAll('.native-avatar-foot-bank').length,1);
    assert.equal(f.box.querySelectorAll('.native-head-defs').length,1);
    assert.equal(f.hat.dataset.seatMounted,'true');
    assert.equal(action.parentNode,f.box);
    assert.equal(f.head().dataset.frame,String(i));
    assert.equal(seat.getAttribute('data-head-frame'),'walk:'+i);
    const cfg=f.root.BoxInventory.describeHat('10050',wear),v=cfg.frame;
    assert.equal(hat.parentNode.getAttribute('viewBox'),[v.x,v.y,v.width,v.height].join(' '));
    assert.equal(+hat.parentNode.getAttribute('x'),cfg.left);
    assert.equal(+hat.parentNode.getAttribute('y'),cfg.top);
    assert.equal(+hat.parentNode.getAttribute('width'),cfg.width);
    assert.equal(+hat.parentNode.getAttribute('height'),cfg.height);
  }
  assert.equal(f.api.turn(f.box,0,'<g/>'),false);
  assert.equal(f.image(),hat);
  assert.equal(f.api.turn(f.box,0,undefined),false);
  assert.equal(f.face(0).getAttribute('href'),'assets/wear/10050.png');
  assert.equal(f.images.length,2);
});

test('全包帽等 SVG 真正载入才隐藏盒头，迟到、失败及摘帽不误裁',async t=>{
  const f=turnFixture();t.after(()=>f.api.destroy());await loadDirections(f);
  const path=()=>{
    const ref=f.head().getAttribute('clip-path');
    return ref&&f.box.querySelector('#'+ref.slice(5,-1)).firstChild.getAttribute('d');
  };
  const first=f.face(2,'10141'),late=first.onload;
  assert.equal(path(),null);assert.equal(f.hat.dataset.seatMounted,undefined);
  assert.equal(f.face(7),first);
  const front=f.face(0);
  assert.notEqual(front,first);
  assert.equal(first.onload,null);
  late();assert.equal(path(),null);
  front.onload();
  assert.equal(path(),'M0 0Z');
  assert.equal(f.seat().getAttribute('visibility'),null);
  const next=f.face(6);
  assert.equal(path(),null);
  assert.equal(f.hat.dataset.seatMounted,undefined);
  assert.equal(f.face(5),next);
  next.onload();
  assert.equal(path(),'M0 0Z');
  assert.equal(f.face(3),next);
  assert.equal(path(),'M0 0Z');
  const fail=f.face(4,'10195');
  fail.onerror();
  for(let i=0;i<12;i++)f.api.refresh();
  assert.equal(f.image(),fail);
  assert.equal(f.images.length,4);
  assert.equal(path(),null);
  assert.equal(f.hat.dataset.seatMounted,undefined);
  const swapped=f.face(2,'10050'),finish=swapped.onload;
  f.face(2,'default');finish();
  assert.equal(f.seat(),null);assert.equal(f.hat.dataset.seatMounted,undefined);
  assert.equal(path(),null);assert.equal(f.box.querySelector('.native-head-defs'),null);
  const last=f.face(4,'10141'),delayed=last.onload;
  f.api.destroy();delayed();
  assert.equal(last.onload,null);assert.equal(last.onerror,null);assert.equal(f.seat(),null);
  assert.equal(f.head().getAttribute('clip-path'),null);
});

test('矢量和原始分向帽换向重复使用同图，切换镜像、内衬及独立后视图',async t=>{
  const f=turnFixture();t.after(()=>f.api.destroy());await loadDirections(f);
  const mask=f.face(2,'10310');mask.onload();
  assert.equal(mask.parentNode.parentNode.getAttribute('transform'),null);
  assert.equal(f.face(6),mask);
  assert.match(mask.parentNode.parentNode.getAttribute('transform'),/scale\(-1 1\)/);
  assert.match(f.box.querySelector('.native-hat-lining').firstChild.getAttribute('transform'),/scale\(-1 1\)/);
  assert.equal(f.face(2),mask);
  assert.equal(mask.parentNode.parentNode.getAttribute('transform'),null);
  assert.equal(f.face(4),mask);
  assert.equal(f.box.querySelector('.native-hat-lining'),null);
  const nose=f.face(1,'10163');nose.onload();
  assert.equal(f.face(6),nose);
  const cover=f.face(0,'n95');cover.onload();
  const back=f.face(4);back.onload();
  assert.equal(f.seat().nextSibling,f.head());
  const cap=f.face(0,'10106');cap.onload();
  assert.notEqual(f.face(7),cap);
  assert.equal(f.hat.dataset.seatMounted,undefined);
  assert.equal(f.head().getAttribute('clip-path'),null);
  assert.equal(f.box.querySelectorAll('.native-avatar-wear-layer').length,1);
});

test('白头巾与旧编号 10028：原图五个视角组成八向，绑带从脸后穿过、镜像不重复加载',async t=>{
  const f=turnFixture();t.after(()=>{f.api.destroy();pngCache.clear();});
  await loadDirections(f);
  const api=f.root.BoxInventory,sign={
    'e.png':'85c409ddd976a2bef6937b8d9bc17daa6b3b4a4bb663e4f5beae257572f21c8c',
    'nw.png':'9cdd1e5e9ce401719880d080457f084c439956f984a4453fe548f36ed6787b9e',
    'n.png':'4b7cb01badeed963670514e0640ff34fd482d9e972a6211c2e77bb7d0ae07a1a',
    'scarfw.png':'389ebb6a399d6e5bfad6938ecd5ca97d2b3047f85f13c68ff8d92f1eb6c14acc'
  };
  const angles=['scarfw.png','sw.svg','e.png','nw.png','n.png','nw.png','e.png','sw.svg'];
  const item=wear=>api.describeHat('scarfw',wear);
  for(const [wear,filename]of angles.entries()){
    const c=item(wear),{source:[x,y],target}=c.headAnchor,img=c.imageFrame;
    assert.equal(c.attachmentRole,'head');assert.equal(c.headAttachment.fit,'rigid');
    assert.equal(c.headAttachment.lidMode,'inside');assert.equal(api.coversBox(c),false);
    assert.ok(c.showBody&&c.showFoot&&api.usesSpring(c.id));
    assert.equal(path.basename(c.src),filename);
    assert.deepEqual({...api.describeHat(10028,wear),id:'scarfw'},{...c});
    assert.equal(c.mirror,[1,3,6].includes(wear));assert.equal(c.imageFrame.view,'reconstructed-direction');
    near([c.left+c.width*(c.mirror?1-x/img.width:x/img.width),c.top+c.height*y/img.height],target,.0001);
    const bytes=read(c.src);
    if(filename==='sw.svg'){
      const embedded=data=>data.toString().match(/data:image\/png;base64,([^"]+)/)[1];
      assert.match(bytes.toString(),/width="100" height="109" viewBox="0 0 100 109"/);
      assert.equal(embedded(bytes),embedded(read('canvas/drawAndGuess/assets/wear/cap/scarfw-ld.svg')));
      assert.equal(c.rearFrom,.68);
      assert.ok(c.top+c.height*c.rearFrom<34);
    }else{
      assert.equal(createHash('sha256').update(bytes).digest('hex'),sign[filename]);
      assert.equal(img.width,bytes.readUInt32BE(16));assert.equal(img.height,bytes.readUInt32BE(20));
      assert.ok(nativeAlpha(c)(26,20)>200);
    }
  }
  const back=()=>f.box.querySelector('.native-hat-lining');
  const first=f.face(7,'scarfw');
  assert.equal(back().getAttribute('visibility'),'hidden');
  assert.equal(f.face(1),first);first.onload();f.walk();
  for(const [i,w]of [1,7,1,7].entries()){
    f.tick(i*40);assert.equal(f.face(w),first);
    const tail=back().firstChild,top=f.seat().firstChild;
    assert.equal(tail.tagName,'use');assert.equal(tail.getAttribute('href'),'#'+first.getAttribute('id'));
    assert.ok(top.getAttribute('clip-path')&&tail.getAttribute('clip-path'));
    assert.equal(back().nextSibling,f.head());assert.equal(f.seat(),f.box.lastElementChild);
    assert.equal(back().getAttribute('visibility'),null);
    assert.equal(back().getAttribute('transform'),f.seat().getAttribute('transform'));
    assert.equal(tail.getAttribute('transform'),top.getAttribute('transform'));
    assert.equal(!!tail.getAttribute('transform'),w===1);
    assert.equal(f.box.querySelectorAll('image').length,1);
  }
  const original=f.face(4);original.onload();
  assert.equal(back(),null);assert.equal(original.getAttribute('href'),item(4).src);
  f.face(0,'default');assert.equal(f.seat(),null);assert.equal(f.head().getAttribute('clip-path'),null);
});

test('小芽、盒花开、小绿树、爱心烛焰、包子和恐龙在全八向及 17 步中均有实心底座嵌在盒顶',async t=>{
  const f=fixture(3,'10117');t.after(()=>{f.root.BoxAvatarGeometry.destroy();pngCache.clear();});
  await loadDirections(f);
  let time=0;
  for(const id of ['10117','10121','10237','10353','konglong','10180']){
    f.hat.dataset.localHat=id;
    for(let w=0;w<8;w++){
      const dir=(3-w+8)%8,c=f.root.BoxInventory.describeHat(id,w),alpha=nativeAlpha(c);
      f.el.classes.delete('walkani');f.body.dataset.direction=String(dir);
      f.root.BoxAvatarGeometry.refresh();f.tick(time);
      assert.equal(c.headAttachment.lidMode,'inside');
      assert.equal(f.image().getAttribute('href'),c.src);
      for(const [i,run] of nativeContours[dir].entries()){
        if(i===1)f.walk();
        if(i)f.tick(time+(i-1)*40);
        const [a,b,u,v,tx,ty]=numbers(f.seat().getAttribute('transform')),det=a*v-b*u;
        const centre=point(affine(nativeAnchors[dir][0],nativeAnchors[dir][i]),c.headAnchor.target)[0];
        // Sample the actual upper edge, not the lid or transparent image bounds.
        const columns=new Map();
        for(const seg of run.segments)for(let k=0;k<=20;k++){
          const p=at(seg,k/20),x=Math.round(p[0]);
          if(Math.abs(x-centre)>12)continue;
          columns.set(x,Math.min(columns.get(x)??Infinity,p[1]));
        }
        let contact=0;
        for(const [x,y] of columns){
          const px=x-tx,py=y+2.5-ty;
          if(alpha((v*px-u*py)/det,(a*py-b*px)/det)>=128)contact++;
        }
        assert.ok(contact>=2,id+' / '+w+' / '+i+' 少于两个实心接触列：'+contact);
      }
      time+=720;
    }
  }
});

test('白头巾正面与侧面真实像素持续露出双眼，斜前方眼睛始终在帽沿下方',async t=>{
  const f=fixture(3,'scarfw');t.after(()=>{f.root.BoxAvatarGeometry.destroy();pngCache.clear();});
  await loadDirections(f);
  let time=0;
  for(const w of [0,1,2,6,7]){
    const dir=(3-w+8)%8,c=f.root.BoxInventory.describeHat('scarfw',w);
    const alpha=c.rearFrom?null:nativeAlpha(c);
    f.el.classes.delete('walkani');f.body.dataset.direction=String(dir);
    f.root.BoxAvatarGeometry.refresh();f.tick(time);
    for(const [i,eyes]of pupilCentres(dir).entries()){
      if(i===1)f.walk();
      if(i)f.tick(time+(i-1)*40);
      const [a,b,u,v,tx,ty]=numbers(f.seat().getAttribute('transform')),det=a*v-b*u;
      for(const [x,y] of eyes){
        const px=((x-tx)*v-(y-ty)*u)/det,py=((y-ty)*a-(x-tx)*b)/det;
        assert.ok(alpha?alpha(px,py)<128:py>c.top+c.height*c.rearFrom,'视角 '+w+' / 帧 '+i);
      }
    }
    time+=720;
  }
});

test('相片以脚为原点容纳整套服饰：高帽不截顶，大头饰不截边，常规帽不缩小',async t=>{
  const f=fixture(3,'10353');t.after(()=>f.root.BoxAvatarGeometry.destroy());
  const api=f.root.BoxInventory,style=f.el.style;
  const key='--wear-photo-scale';
  style.setProperty=(k,v)=>{style[k]=v;};
  style.getPropertyValue=k=>style[k];
  style.removeProperty=k=>{delete style[k];};
  f.hat.replaceChildren=()=>{};
  f.el.id='bpAvatar';
  const candle=api.applyHat(f.el,'10353',0);
  assert.ok(Number(style[key])>0&&Number(style[key])<1.25);
  assert.equal(Number(style[key]),api.portraitScale(candle,77,133,1.25));
  api.applyHat(f.el,'default',0);
  assert.equal(style[key],undefined,'摘帽后恢复原来的相框');
  f.el.id='move';
  api.applyHat(f.el,'10353',0);
  assert.equal(style[key],undefined,'大地图人物大小不变');
  await loadDirections(f);
  const fits=[[77,133,1.25,25,68],[79,126,1.7,25,68],[45,78,1.1,25,68],
    [33,53,.72,27.5,68],[34,72,1,26.5,64]];
  for(const id of ['10050','scarfw','10141','10237','10353','10277','10163','konglong']){
    for(const [half,above,limit,axis,base] of fits){
      const cfg=api.describeHat(id,base===64?7:0);
      assert.ok(cfg.seatFit,id);
      const scale=api.portraitScale(cfg,half,above,limit,axis,base);
      assert.ok(scale>0&&scale<=limit);
      assert.ok(scale*(base-cfg.top)<=above+.001,id+' 顶部');
      assert.ok(scale*(axis-cfg.left)<=half+.001,id+' 左沿');
      assert.ok(scale*(cfg.left+cfg.width-axis)<=half+.001,id+' 右沿');
      if(id==='10050'&&half===77)assert.equal(scale,1.25);
    }
  }
});

test('清凉一夏左右斜前走完第 17 帧后，镜框下边缘仍高于眼睛',async t=>{
  const f=fixture(3,'10206');t.after(()=>f.root.BoxAvatarGeometry.destroy());
  await loadDirections(f);
  let now=0;
  for(const w of [1,7]){
    const d=(3-w+8)%8,c=f.root.BoxInventory.describeHat('10206',w);
    assert.equal(c.frame.x,90);
    assert.equal(c.mirror,w===7);
    f.el.classes.delete('walkani');f.body.dataset.direction=String(d);
    f.root.BoxAvatarGeometry.refresh();f.tick(now);
    // 10206.svg, cell 1 including its stroke. Its lower edge stays
    // above y=80 across the two measured ranges in that cell.
    for(const [i,eyes] of pupilCentres(d).entries()){
      if(i===1)f.walk();
      if(i)f.tick(now+(i-1)*40);
      const [a,b,u,v,tx,ty]=numbers(f.seat().getAttribute('transform')),det=a*v-b*u;
      for(const [x,y]of eyes){
        const px=((x-tx)*v-(y-ty)*u)/det-c.left,py=((y-ty)*a-(x-tx)*b)/det-c.top;
        const local=c.mirror?c.width-px:px;
        assert.ok((local>=42&&local<=49)||(local>=59&&local<=65));
        assert.ok(py>80,w+' / '+i+' / '+local+','+py);
      }
    }
    now+=720;
  }
});

test('八款头套的三十个封闭脸窗只在壳内露出盒脸，步态、侧转、换帽不漏底',async t=>{
  const f=turnFixture();t.after(()=>{f.api.destroy();pngCache.clear();});
  await loadDirections(f);
  const lining=()=>f.box.querySelector('.native-hat-lining');
  const ref=node=>f.box.querySelector('#'+node.getAttribute('clip-path').slice(5,-1));
  const hoods={10264:[0,1,7],10268:[0,1,7],10270:[0],10355:[0,1,7],
    cattle:[0,1,2,6,7],tiger:[0,1,2,6,7],touzi:[0,1,2,6,7],beegift:[0,1,2,6,7]};
  function inside(edges,x,y){
    let hit=false;
    for(const [[ax,ay],[bx,by]] of edges){
      if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)hit=!hit;
    }
    return hit;
  }
  const outlines=JSON.parse(read('UI/avatar/native/body-surfaces.json')).directions;
  let time=0,total=0;
  for(const [id,views] of Object.entries(hoods)){
    for(const w of [0,1,2,6,7,5,4,3]){
      f.el.classes.delete('walkani');
      const img=f.face(w,id),wall=lining();
      if(img.onload){
        if(wall)assert.equal(wall.getAttribute('visibility'),'hidden');
        assert.equal(f.head().getAttribute('clip-path'),null);
        img.onload();
      }
      if(!views.includes(w)){
        assert.equal(wall,null,id+' open view '+w);
        assert.match(f.head().getAttribute('clip-path'),/-body\)$/);
        continue;
      }
      const d=(3-w+8)%8,ink=nativeAlpha(f.root.BoxInventory.describeHat(id,w));
      assert.equal(wall.nextSibling,f.head());
      assert.equal(wall.getAttribute('visibility'),null);
      const path=wall.firstChild.getAttribute('d'),edges=contours(path,identity)[0].segments;
      f.tick(time);
      for(const [i,eyes] of pupilCentres(d).entries()){
        if(i===1)f.walk();
        if(i)f.tick(time+(i-1)*40);
        const matrix=f.seat().getAttribute('transform'),opening=ref(f.head());
        assert.equal(wall.getAttribute('transform'),matrix);
        assert.equal(opening.firstChild.getAttribute('d'),path);
        assert.equal(opening.firstChild.getAttribute('transform'),'translate(-26.5 -56) '+matrix);
        assert.equal(ref(opening).firstChild.getAttribute('d'),outlines[d][i]);
        const [a,b,c,e,tx,ty]=numbers(matrix),det=a*e-b*c;
        for(const [x,y] of eyes){
          const u=((x-tx)*e-(y-ty)*c)/det,v=((y-ty)*a-(x-tx)*b)/det;
          assert.ok(inside(edges,u,v)&&ink(u,v)<128,id+' '+w+' '+i+' eye at '+u+','+v);
        }
        total++;
      }
      time+=720;
    }
    pngCache.clear();
  }
  assert.equal(total,540);
  f.face(7,'10158').onload();
  assert.equal(lining().firstChild.getAttribute('d'),f.root.BoxVideoWear.liningFor(f.root.BoxInventory.describeHat('beegift',7),7)[1]);
  f.face(0,'10050').onload();
  assert.equal(lining(),null);assert.match(f.head().getAttribute('clip-path'),/-body\)$/);
  f.face(0,'default');assert.equal(f.head().getAttribute('clip-path'),null);
});

test('头套加载失败及迟到时，不留下独立内衬贴在裸头上',async t=>{
  const f=turnFixture();t.after(()=>f.api.destroy());await loadDirections(f);
  const first=f.face(1,'cattle'),stale=first.onload;
  first.onerror();
  const liner=()=>f.box.querySelector('.native-hat-lining');
  assert.equal(liner().getAttribute('visibility'),'hidden');
  assert.equal(f.head().getAttribute('clip-path'),null);
  const second=f.face(7,'tiger');
  stale();
  assert.equal(liner().getAttribute('visibility'),'hidden');
  second.onload();
  assert.equal(liner().getAttribute('visibility'),null);
  f.face(0,'default');
  assert.equal(liner(),null);
  assert.equal(f.box.querySelector('.native-head-defs'),null);
});

test('职业帽、新春帽、行动帽、记忆收集器、龙虎队帽与星星礼品：十九款八面随角色转头，五视图按对应侧镜像，17 帧紧贴原生落点',async t=>{
  const f=fixture(3,'10318');t.after(()=>f.root.BoxAvatarGeometry.destroy());await loadDirections(f);
  let time=0;
  for(const id of ['10315','10316','10317','10318','10319','10359','10360','10361','10362','10363','10364','10066','10193','10194','10122','10074','10077','10092','10093']){
    const views=new Set();
    for(let wear=0;wear<8;wear++){
      const dir=(3-wear+8)%8;
      f.el.classes.delete('walkani');f.hat.dataset.localHat=id;f.body.dataset.direction=String(dir);f.root.BoxAvatarGeometry.refresh();
      const cfg=f.root.BoxInventory.describeHat(id,wear);
      assert.equal(cfg?.attachmentRole,'head');assert.equal(cfg.headAttachment.fit,'rigid');
      if(id==='10318')assert.equal(cfg.src,wear?'assets/wear/directions-r28/10318-turnaround-v1.png':'canvas/mall/assets/wear/custom/10318/s.png');
      else{
        const markup=read(cfg.src).toString(),parts=[...markup.matchAll(/<svg x="(\d+)" y="0" [^>]+>\s*(.*?)\s*<\/svg>/gs)];
        assert.equal(parts.length,5);assert.equal(new Set(parts.map(m=>m[2])).size,5);
        assert.equal(cfg.frame.x,cfg.width*Math.min(wear,8-wear));assert.equal(cfg.frame.sheetWidth,cfg.frame.width*5);
        assert.equal(cfg.mirror,wear>4);
        const [px,py]=cfg.headAnchor.source;
        near([cfg.left+(cfg.mirror?cfg.width-px:px),cfg.top+py],cfg.headAnchor.target);
      }
      views.add([cfg.src,cfg.frame?.x,cfg.frame?.y,cfg.mirror].join(':'));
      const ref=nativeAnchors[dir][0],pivot=cfg.headAnchor.target;
      f.tick(time);f.walk();
      for(let i=0;i<17;i++){
        f.tick(time+i*40);
        const matrix=numbers(f.seat().getAttribute('transform'));
        near(point(matrix,pivot),point(affine(ref,nativeAnchors[dir][i+1]),pivot),.04,id+' '+wear+' '+i);
        assert.equal(f.box.querySelectorAll('.native-avatar-wear-layer').length,1);
      }
      time+=720;
    }
    assert.equal(views.size,8);
  }
});
