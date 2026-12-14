/* Shared cosmetic painter for the editor, profiles and battles. Existing IDs
 * stay stable; appended outfit and face variants are based on episode 1.
 * No game UI, save, equipment, battle, image loading or timers are initialized. */
(function(root){
  'use strict';
  const ranges=Object.freeze({hair:29,brow:6,eye:11,mouth:14,blush:9,deco:8});
  const colors=Object.freeze(['hairColor','skinColor','boxColor','blushColor']);
  function validate(value){
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    const avatar={};
    for(const [key,max] of Object.entries(ranges)){
      if(!Object.hasOwn(value,key)||!Number.isInteger(value[key])||value[key]<0||value[key]>=max)return null;
      avatar[key]=value[key];
    }
    for(const key of colors){
      const color=value[key];
      if(!Object.hasOwn(value,key)||typeof color!=='string'||color.length!==7||!/^#[0-9a-f]{6}$/i.test(color))return null;
      avatar[key]=color.toLowerCase();
    }
    return avatar;
  }
// Episode 1, 46:38–47:42. IDs 0–7 are persisted legacy looks. The following
// drawings share the 300×380 canvas and align to the same red spring base.
// Absolute paths are local artwork only; no path data comes from accounts.
const hairNames=Object.freeze(['猫耳长发','双马尾','刺猬头','机器人头盔','波波头','丸子头','侧分长发','素面','云朵别针','银翼机甲','一叶短发','饭团头套','小螺卷','银色发冠','高筒绒帽','双角头盔','蓝纹翎羽','圆孔面具','彩绘草面','牛仔帽','金角兜','红缨盔','闪电刺发','梅花短发','星尾双辫','红兜帽','叹号小角','猫耳卷发','别针双辫']);
const paths=new Map();
function ink(ctx,d,fill,edge='#49393e',weight=3.5){
  let path=paths.get(d);
  if(!path){
    const tokens=d.match(/[MLQCZ]|-?\d+(?:\.\d+)?/g);
    path=[];let i=0,op;
    while(i<tokens.length){
      if(/^[MLQCZ]$/.test(tokens[i]))op=tokens[i++];
      const count={M:2,L:2,Q:4,C:6,Z:0}[op];
      if(count===undefined||(!count&&tokens[i]&&!/^[MLQCZ]$/.test(tokens[i])))throw Error('Invalid local costume');
      const coords=tokens.slice(i,i+count).map(Number);
      if(coords.length!==count||!coords.every(Number.isFinite))throw Error('Incomplete local costume');
      path.push([{M:'moveTo',L:'lineTo',Q:'quadraticCurveTo',C:'bezierCurveTo',Z:'closePath'}[op],coords]);
      i+=count;
      if(op==='M')op='L';
    }
    paths.set(d,path);
  }
  ctx.beginPath();for(const [fn,coords] of path)ctx[fn](...coords);
  if(fill){ctx.fillStyle=fill;ctx.fill();}
  if(edge){ctx.lineWidth=weight;ctx.strokeStyle=edge;ctx.stroke();}
}
function oval(ctx,x,y,w,h,color,edge='',weight=3){
  ctx.beginPath();ctx.ellipse(x,y,w,h,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
  if(edge){ctx.lineWidth=weight;ctx.strokeStyle=edge;ctx.stroke();}
}
const shadow='rgba(47,26,52,.24)',shine='rgba(255,255,255,.52)',ruby='#ed2934',gold='#ffce2e',dark='#49393e';
function costume(ctx,a,front){
  const c=a.hairColor,solid=(d,b=c,l=dark,w)=>ink(ctx,d,b,l,w),
    shade=d=>solid(d,shadow,null),glint=d=>solid(d,shine,null),
    line=(d,b=dark,w=3)=>ink(ctx,d,null,b,w),
    spot=(x,y,w,h,b=c,s=dark,t)=>oval(ctx,x,y,w,h,b,s,t);
  const accent=(base)=>c==='#ffffff'?base:c;
  if(!front){
    switch(a.hair){
      case 8: // 别针云朵
        ctx.beginPath();
        for(let i=0;i<=240;i++){
          const angle=i*Math.PI/120,r=1+.018*Math.cos(32*angle);
          const x=140+113*r*Math.cos(angle),y=192+94*r*Math.sin(angle);
          if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
        }
        ctx.closePath();ctx.fillStyle=c;ctx.fill();ctx.lineWidth=4;ctx.strokeStyle=dark;ctx.stroke();
        shade('M54 136 Q29 196 123 205 Q215 227 250 182 Q253 262 171 279 Q38 310 28 206 Q23 163 54 136Z');
        glint('M72 124 Q109 82 187 116 Q119 106 72 149Z');
        return;
      case 9: solid('M79 201 Q89 148 177 159 Q232 160 232 251 L212 284 114 285 Q70 269 79 201Z');break;
      case 10: case 11: case 12: case 13: case 16: case 22: case 23: case 24: case 25: case 27: case 28:{
        if(a.hair===27){
          solid('M88 233 C22 224 49 275 49 281 Q50 295 36 286 Q40 302 54 300 L36 301 Q57 328 77 294 Q91 311 94 291 Q76 302 84 280 Q94 269 88 233Z');
          shade('M69 241 Q52 257 67 274 Q79 295 49 309 Q69 315 78 295 Q87 303 93 295 Q76 298 85 280 L91 255Z');
          glint('M57 277 Q36 241 70 239 Q50 250 57 277Z');
          spot(81,247,15,20,'#ed2c81','#a71c56');
        }
        if(a.hair===28){
          solid('M119 198 C10 163 48 292 34 309 L45 303 51 317 63 300 75 314 C64 243 91 231 123 223Z');
          shade('M38 300 Q39 176 112 197 L99 204 Q52 212 51 298 L46 294Z');
          solid('M202 177 Q266 152 262 300 L251 294 244 313 238 296 230 308 Q250 226 204 214Z');
          shade('M218 182 Q254 177 241 295 L234 303 Q249 230 214 210Z');
        }
        if(a.hair===12){
          solid('M103 213 C81 222 35 289 106 278 L129 259 248 268 Q251 240 217 214Z');
          line('M70 251 Q75 267 95 271 M79 240 Q90 257 106 261 M230 233 Q229 252 217 258');
        }
        if(a.hair===24){
          for(const sign of [1,-1]){
            ctx.save();if(sign===-1){ctx.translate(304,0);ctx.scale(-1,1);}
            solid('M111 181 L85 154 71 156 64 141 53 149 38 129 29 146 10 143 15 161 5 175 24 179 26 195 44 187 57 203 73 200 84 219Z');
            shade('M93 210 L62 198 45 182 30 193 26 174 44 179 59 166 70 185 88 191Z');
            ctx.restore();
          }
        }
        if(a.hair===25)solid('M81 196 Q77 257 62 278 L89 268 96 289 104 276 119 294 141 287 149 207Z');
        if(a.hair!==13){
          spot(150,221,84,69);
          shade('M111 161 Q74 197 109 249 Q70 242 70 207 Q52 280 152 289 L166 211Z');
          glint('M90 184 Q73 208 80 228 Q81 199 112 174Z');
        }
        if(a.hair===27)solid('M81 155 Q126 147 153 183 L110 215 Q85 197 81 155Z M191 173 Q223 142 242 144 L235 179 218 204Z','#fa5588');
        return;
      }
      case 14: solid('M78 250 L78 280 128 297 216 282 215 250Z',ruby);break;
      case 15: solid('M72 210 Q65 270 101 286 L106 264 127 288 227 282 231 214Z');break;
      case 17: solid('M91 264 L80 256 83 246 73 241 82 230 72 224 81 218 78 210 89 207 87 197 100 195 108 180 113 188 123 179 127 185 Q204 151 225 210 L217 281 144 292Z');break;
      case 18: solid('M108 176 L91 133 125 126 150 139 144 122 194 118 198 143 207 116 247 112 225 169 Q255 224 228 280 L107 305 Q73 265 108 176Z',accent('#68963b'));break;
      case 19: solid('M107 174 Q69 207 91 248 L81 256 88 260 77 273 92 269 97 281 107 276 115 293 157 286 202 208Z');break;
      case 20: case 21: solid('M88 257 Q64 157 174 166 Q243 177 233 256 L222 291 119 288Z');break;
      case 26:
        solid('M106 251 Q62 282 43 258 L49 250 21 242 29 270 35 265 Q62 301 101 278Z',ruby);
        break;
    }
    return;
  }
  switch(a.hair){
    case 8:
      solid('M60 157 Q118 91 213 136 Q246 147 245 189 L238 218 Q231 210 221 217 Q214 206 200 211 Q186 203 172 209 Q161 203 149 214 Q136 214 134 234 Q119 244 126 266 Q129 288 100 281 L61 256Z',c,null);
      shade('M35 193 Q80 220 111 210 Q106 236 141 218 Q121 250 125 272 Q114 304 56 249Z');
      line('M103 282 Q128 287 125 262 Q123 240 134 234 Q135 214 149 214 Q161 203 172 209 Q186 203 200 211 Q214 206 221 217 Q228 212 239 220');
      solid('M65 172 L92 142 C122 111 132 150 108 163 L84 186 Q47 204 65 172Z','#b4b4be','#665762',4);
      solid('M74 169 L95 147 Q105 146 104 159 L86 178Z','#fffaf6');
      spot(74,181,7,7,'#ffc7cc');break;
    case 9:
      solid('M70 215 Q70 185 94 195 Q123 131 200 160 L229 189 241 194 235 226 249 250 240 289 218 290 220 240 188 266 163 241 127 247 130 285 105 292 78 271Z');
      shade('M72 221 Q99 181 123 237 L132 249 127 268 80 255Z M101 184 L118 168 Q154 181 144 198Z M178 214 L196 251 228 225 192 237Z');
      solid('M143 161 L175 154 207 164 199 218 176 221Z');line('M145 161 L176 170 207 164 M177 171 L176 220');
      line('M182 179 L187 201 199 178',ruby,6);line('M87 219 L108 239 125 243','#13439b',7);
      solid('M103 260 L134 260 134 291 104 291Z M218 257 L241 252 240 282 218 286Z');
      solid('M111 268 L128 268 128 282 111 282Z M224 265 L235 262 234 277 224 278Z','#514e54');break;
    case 10:
      solid('M125 284 Q68 268 89 197 Q105 136 180 166 Q224 181 229 222 L202 225 195 205 189 229 156 231 148 214 144 231 124 233Z');
      shade('M116 178 Q94 231 123 267 L124 283 Q65 248 103 190Z');
      solid('M119 170 Q93 159 102 142 Q134 155 119 170Z');line('M120 169 L111 161');break;
    case 11:
      solid('M130 290 Q60 292 80 212 Q93 143 161 148 Q255 147 233 276 L227 285 222 232 193 237 187 248 177 239 177 254 162 241 157 249 148 240 130 240Z');
      solid('M123 154 Q158 142 193 154 L194 179 Q188 191 134 187Z','#372623');
      shade('M119 165 Q81 206 104 258 L129 269 129 289 Q55 293 85 199Z');
      spot(99,242,4,5,shine,null);spot(110,249,3,3,shine,null);break;
    case 12:
      solid('M129 290 Q71 280 80 206 Q83 155 128 150 Q113 122 133 122 Q147 122 144 147 Q235 144 236 224 L225 276 219 221 Q214 233 202 219 Q197 234 185 220 Q175 237 161 221 Q156 237 142 224 L133 229Z');
      shade('M97 177 Q77 235 127 253 L129 289 Q58 259 97 177Z');glint('M108 190 Q118 154 173 162 Q138 165 108 190Z');break;
    case 13:
      solid('M80 240 C56 159 125 126 199 163 L173 202 Q89 159 80 240Z');
      shade('M75 207 Q90 151 117 154 L128 184Z M137 151 L157 151 164 195Z M178 157 L186 158 174 197Z');break;
    case 14:
      line('M101 236 Q109 310 139 295 L205 295 Q232 293 225 248','#713413',12);line('M101 236 Q109 310 139 295 L205 295 Q232 293 225 248',gold,7);
      solid('M70 248 C42 196 61 109 120 105 Q132 97 140 102 Q156 93 171 106 C244 120 233 227 229 257 Q170 274 70 248Z');
      shade('M77 136 Q57 212 112 258 L76 250 Q39 223 77 136Z');break;
    case 15:
      solid('M70 223 Q65 146 152 145 Q220 142 232 221 L232 245 Q145 257 68 233Z',accent('#91684b'));
      solid('M67 213 Q132 233 236 220 L237 241 Q126 258 67 232Z','#6f4b34');
      solid('M111 164 Q46 179 46 118 Q14 207 108 195Z M190 163 Q228 145 227 112 Q260 162 218 185Z','#fff3d6');
      shade('M48 148 Q70 192 107 177 L106 196 Q33 208 48 148Z');
      solid('M130 141 L138 121 154 143 Q179 182 190 244 L168 246 Q162 182 130 141Z','#6d4e3a');
      [153,177,206,237].forEach((y,i)=>spot(146+i*11,y,4,4,'#cab89b',null));break;
    case 16:
      solid('M83 199 Q106 148 173 166 Q228 171 226 228 L231 274 221 274 215 237 131 241 125 269 119 262 111 280 96 276 96 269 87 281 79 275 Q93 241 83 199Z');
      shade('M94 222 L130 235 108 263 100 270 96 267 86 279 79 275Z M141 165 L185 194 178 173 165 166Z');
      solid('M85 196 Q116 223 226 208 L226 239 Q106 254 85 223Z','#194395');
      solid('M90 201 L103 231 115 212 132 241 145 218 161 244 177 214 193 241 208 214 224 237 Q97 250 87 223Z','#fff',null);
      solid('M111 201 Q76 171 84 118 Q114 162 117 199Z','#e1faff');line('M91 151 L112 204','#95bed9',2);spot(112,208,15,15,'#fff');break;
    case 17: // 圆孔面具
      solid('M92 219 L150 248 149 268 84 241Z','#604636');
      spot(183,239,59,59,accent('#f9eacc'));
      shade('M169 183 Q107 229 175 297 Q131 289 125 244 Q121 193 169 183Z');
      solid('M170 244 L184 243 179 254Z M188 243 L202 241 195 253Z M179 256 L194 255 187 267Z','#dc4928',null);
      for(const [x,y] of [[159,201],[173,198],[206,197],[219,202],[180,276],[186,284],[193,275],[178,291],[198,290]])spot(x,y,2.5,2.5,dark,null);
      for(const x of [151,218]){spot(x,265,15,17,'white');spot(x-8,269,5,9,'#39242b');}
      line('M89 236 L129 252','#40251b',6);break;
    case 18:
      for(let i=0;i<9;i++)line('M'+(87+i*18)+' '+(126-i)+' L'+(112+13*i)+' 174','#3d6131',4);
      for(let i=0;i<9;i++)line('M101 '+(181+i*12)+' L137 '+(188+i*12),'#4d6a25',5);
      solid('M115 184 L179 149 235 177 Q241 235 228 287 Q199 314 115 299Z','#fffef9');
      solid('M118 191 L126 178 130 182 148 162 155 169 179 146 198 163 209 160 233 181 231 197 178 159 151 189 146 179 130 204Z',gold,null);
      for(const x of [153,215]){spot(x,231,14,20,'#fff',ruby,6);spot(x+2,229,6,10,'#25181e');}
      solid('M131 250 Q183 280 230 245 Q188 321 131 250Z','#24171c',ruby,5);
      for(let i=0;i<7;i++){const y=263-Math.pow(i-3,2);ctx.save();ctx.translate(151+i*10,y);solid('M0 0 L5 9 9 0Z','#fff',null);ctx.restore();}
      solid('M184 226 L177 249 198 246Z','#ff9d68','#cf6c39',2);break;
    case 19:
      solid('M52 172 Q69 156 118 174 L190 170 C244 134 283 214 239 239 Q186 254 70 222 Q22 207 52 172Z',accent('#864725'));
      solid('M67 200 Q77 115 114 123 L161 131 Q189 116 199 154 L212 204 Q126 225 67 200Z',accent('#80421f'));
      shade('M71 193 Q83 105 122 137 L106 177 133 208Z');
      solid('M75 177 Q187 201 206 166 L214 189 Q192 226 70 198Z','#987320');
      solid('M156 239 Q80 224 53 218 Q22 202 48 171 Q70 147 106 205Z','#836449');
      line('M53 180 L58 189 M65 196 L70 204 M82 210 L90 213','#614224',2);
      shade('M87 203 Q184 239 248 214 Q225 239 143 233Z');break;
    case 20:
      solid('M98 181 Q94 132 162 138 Q219 133 226 187 L234 231 150 239 81 220Z');
      for(let side of [1,-1]){
        ctx.save();if(side===-1){ctx.translate(309,0);ctx.scale(-1,1);}
        solid('M111 220 L86 281 39 266 62 225 10 193 Q71 158 111 220Z','#f8eee3','#8f273e');
        line('M56 240 L97 254 M68 220 L103 240 M31 195 L66 193',ruby,5);
        ctx.restore();
      }
      solid('M104 210 C68 190 115 92 50 122 L78 100 C135 116 93 177 141 194 L192 196 Q222 195 207 142 Q192 101 229 88 L243 102 Q221 103 230 143 Q242 208 186 220Z',gold);
      solid('M72 209 Q124 196 236 206 L225 224 Q155 240 72 209Z','#191b2b');
      solid('M132 208 Q137 177 169 178 L166 167 151 166 148 148 182 144 183 159 174 166 178 178 Q199 175 205 205Z',gold);break;
    case 21:
      solid('M84 269 Q41 185 117 165 C196 134 240 188 231 247 L226 290 218 291 217 248 Q191 217 183 255 L182 269 163 270 161 250 Q126 214 120 254 L119 295 108 293 101 272Z');
      shade('M131 162 Q91 192 104 253 L106 283 84 269 Q41 182 131 162Z');
      line('M112 289 Q97 228 138 228 Q169 222 172 247 Q193 202 225 232 L224 281','#a39da0',4);
      solid('M91 164 Q113 97 211 111 Q185 119 181 164 Q121 148 91 164Z',ruby);
      shade('M101 162 Q111 129 147 118 L151 151Z');glint('M146 120 L165 119 157 151 150 152Z');break;
    case 22:
      solid('M126 298 L101 268 88 304 Q74 278 84 259 L49 279 64 236 28 236 65 193 31 177 88 168 65 132 Q101 134 126 150 L118 130 142 156 161 112 183 147 Q213 131 258 137 L238 171 279 164 251 189 Q278 211 287 258 L238 234 229 279 209 237 193 259 174 236 170 254 151 237Z');
      shade('M60 266 L100 199 118 188 109 205 112 223 96 213Z M77 150 L124 163 106 158 138 187Z M197 170 Q213 143 247 146Z');
      solid('M185 191 Q243 202 248 248 L240 281 Q222 214 185 191Z M174 193 Q199 207 203 229Z','#ed1d29',null);break;
    case 23:
      solid('M128 287 Q87 281 82 234 Q61 147 159 155 Q230 155 228 233 L217 238 206 226 205 237 175 239 166 226 164 241 Q139 242 136 225Z');
      shade('M96 197 Q99 238 129 243 L126 282 Q76 273 83 208Z');
      for(let i=0;i<6;i++){const t=i*Math.PI/3;spot(111+18*Math.cos(t),199+18*Math.sin(t),10,10,'#ff68b2','#d12c8c',2);}
      spot(111,199,10,10,gold);break;
    case 24:
      solid('M116 280 L99 267 92 275 C59 218 64 145 151 157 Q255 133 231 272 L220 225 203 211 195 222 175 207 178 232 163 210 141 235 144 222 122 248Z');
      shade('M85 191 Q102 224 127 205 L103 259 117 273 Q67 250 85 191Z');
      line('M164 163 L180 175 185 188',shadow);break;
    case 25:
      solid('M93 262 L70 253 Q81 209 60 174 Q149 119 219 175 L209 199 222 222 207 212 190 220 193 205 175 214 169 202 151 226 151 209 124 231 120 277Z');
      solid('M124 289 Q103 248 75 237 L61 179 52 171 Q120 108 219 168 Q100 150 124 289Z',accent('#f01e29'));
      glint('M72 170 Q116 128 184 155 Q123 141 72 170Z');break;
    case 26:
      solid('M89 266 Q74 148 165 154 Q254 151 233 261Z');
      shade('M101 198 Q102 237 124 264 L89 265 Q81 215 101 198Z');
      solid('M126 184 Q89 180 99 128 Q111 155 136 161 Q149 177 126 184Z M205 157 Q225 158 229 127 Q244 170 224 179Z',ruby);
      solid('M177 204 L194 204 190 237 181 237Z','#fff','#ac2235');
      spot(186,246,6,6,'white','#ac2235');break;
    case 27: // 猫耳卷发：耳内、卷尾和发梢分层，前发不盖眼睛。
      solid('M85 161 L106 166 124 179 106 199Z M218 165 L238 150 231 184Z','#ffc6da');
      line('M100 178 L106 173 111 180 M226 167 L232 161','#af4165',3);
      solid('M69 239 C110 210 94 152 167 150 C242 139 265 244 218 303 Q231 242 221 219 L190 223 184 207 185 225 149 229 151 208 143 230 131 231 Q118 261 132 309 L112 291 103 256 Q84 250 69 239Z');
      shade('M124 187 Q91 243 128 301 Q108 250 131 216 Q177 229 230 210 L223 220 127 232 115 261 102 254 73 238Z');
      line('M156 161 Q101 176 107 275 M192 183 Q202 195 202 222 M216 193 L221 218 M151 199 L143 228 M178 185 L185 224','#683b5da3',2.8);
      glint('M90 232 Q107 168 157 157 Q116 184 116 218 Q103 231 90 232Z M174 154 Q214 150 229 190 Q203 164 184 169Z');break;
    case 28:
      solid('M129 296 L115 263 Q103 226 86 215 C115 128 241 145 227 232 L218 281 215 218 205 212 193 228 195 212 179 253 163 229 166 242 149 232 136 213Z');
      shade('M120 183 Q96 206 125 276 L128 294 Q117 282 101 232Z');
      line('M146 204 L153 233 M163 204 L167 230 M200 188 L204 217',shadow,4);
      solid('M105 212 Q98 202 117 183 Q138 159 141 179 L122 210 Q112 223 105 212Z','#ffc2db','#8a4455',3);
      line('M113 205 L129 183','#fff',6);break;
  }
}
// The newer faces sit on a slightly turned box, lower in the frame. The
// projection is identical in the editor, public profile, bag and battle.
function beveledBox(ctx,a){
  ink(ctx,'M79 205 Q79 186 102 186 L177 185 Q212 187 222 204 L224 267 Q224 285 206 288 L137 292 Q121 292 116 289 L93 278 Q79 273 79 256Z',a.boxColor);
  ink(ctx,'M81 209 Q87 197 113 211 L126 220 126 290 91 274 81 257Z',shadow,null);
  ink(ctx,'M132 226 Q163 235 218 219 L219 233 132 242Z',shine,null);
}
function faceParts(p,ctx,a){
  const masked=a.hair===17||a.hair===18;
  if(masked)return;
  ctx.save();
  // Anchor around the sloping bottom edge; keep even the open mouth
  // six units above the spring and inside the cheeks.
  ctx.transform(.88,-.043,0,.86,41,60);
  if(![9,10,11,14,15,16,19,26].includes(a.hair))p.brow(ctx,a);
  if(a.blush!==6)p.blush(ctx,a);
  p.eye(ctx,a);
  if(a.blush===6)p.blush(ctx,a);
  else{
    ctx.translate(150,261);ctx.scale(.84,.82);ctx.translate(-150,-268);p.mouth(ctx,a);
  }
  ctx.restore();
  p.deco(ctx,a);
}
var painter = {
  OUT: '#5a3a22',

  to: function (canvas, avatar) {
    if (!canvas || typeof canvas.getContext!=='function') return false;
    var ctx = canvas.getContext('2d');
    if (!ctx) return false;
    var w = canvas.width, h = canvas.height;
    var scale = Math.min(w / 300, h / 380);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate((w - 300 * scale) / 2, (h - 380 * scale) / 2);
    ctx.scale(scale, scale);
    this.draw(ctx, avatar);
    ctx.restore();
    return true;
  },

  draw: function (ctx, a) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    this.shadow(ctx);
    this.spring(ctx);
    if(a.hair>=8){
      costume(ctx,a,false);beveledBox(ctx,a);costume(ctx,a,true);faceParts(this,ctx,a);
      return;
    }
    this.hairBack(ctx, a);
    this.box(ctx, a);
    this.hairFront(ctx, a);
    this.brow(ctx, a);
    this.eye(ctx, a);
    this.mouth(ctx, a);
    this.blush(ctx, a);
    this.deco(ctx, a);
  },

  // ---- 通用 ----
  fillStroke: function (ctx, fill, lw) {
    ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = lw === undefined ? 4 : lw;
    ctx.strokeStyle = this.OUT; ctx.stroke();
  },
  fillOnly: function (ctx, fill) {
    ctx.fillStyle = fill; ctx.fill();
  },
  dot: function (ctx, x, y, r, fill) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
  },

  // ---- 地面阴影 ----
  shadow: function (ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.10)';
    ctx.beginPath(); ctx.ellipse(150, 340, 40, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },

  // ---- 弹簧（小底座 + 细线圈） ----
  spring: function (ctx) {
    ctx.save();
    // 线圈
    ctx.beginPath();
    for (var i = 0; i <= 20; i++) {
      var t = i / 20;
      var x = 150 + Math.sin(t * Math.PI * 5) * 10;
      var y = 290 + t * 30;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineWidth = 5; ctx.strokeStyle = '#888'; ctx.stroke();
    // 底座
    ctx.beginPath(); ctx.ellipse(150, 324, 22, 7, 0, 0, Math.PI * 2);
    this.fillStroke(ctx, '#d94b3a', 3);
    ctx.restore();
  },

  // ---- 盒子 = 脸（小方块，带盖子） ----
  box: function (ctx, a) {
    var bc = a.boxColor || '#e2a13c';
    ctx.save();
    // 主体
    ctx.beginPath();
    this._roundRect(ctx, 95, 195, 110, 100, 16);
    this.fillStroke(ctx, bc, 4);
    // 盖子
    ctx.beginPath();
    this._roundRect(ctx, 88, 186, 124, 18, 8);
    this.fillStroke(ctx, bc, 3);
    // 盖顶高光
    ctx.beginPath();
    ctx.moveTo(96, 191); ctx.lineTo(204, 191);
    ctx.strokeStyle = 'rgba(255,255,255,.30)'; ctx.lineWidth = 2; ctx.stroke();
    // 左上高光
    ctx.beginPath();
    ctx.moveTo(102, 202); ctx.lineTo(145, 202); ctx.lineTo(138, 214); ctx.lineTo(102, 214);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fill();
    ctx.restore();
  },

  _roundRect: function (ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  },

  // ================================================================
  //  发型后层（在盒子后面）—— 头发主体/马尾/侧发
  // ================================================================
  hairBack: function (ctx, a) {
    if(a.hair>=8)return costume(ctx,a,false);
    var c = a.hairColor || '#ffffff';
    var self = this;
    ctx.save();
    switch (a.hair) {
      case 0: // 猫耳长发 —— 两侧长发 + 后发
        // 左侧长发
        ctx.beginPath();
        ctx.moveTo(80, 190);
        ctx.quadraticCurveTo(30, 220, 36, 300);
        ctx.quadraticCurveTo(42, 320, 56, 300);
        ctx.quadraticCurveTo(66, 240, 90, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        // 右侧长发
        ctx.beginPath();
        ctx.moveTo(220, 190);
        ctx.quadraticCurveTo(270, 220, 264, 300);
        ctx.quadraticCurveTo(258, 320, 244, 300);
        ctx.quadraticCurveTo(234, 240, 210, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 1: // 双马尾 —— 两侧巨大马尾
        // 左马尾
        ctx.beginPath();
        ctx.moveTo(82, 180);
        ctx.quadraticCurveTo(10, 160, 6, 220);
        ctx.quadraticCurveTo(2, 270, 30, 280);
        ctx.quadraticCurveTo(50, 286, 56, 260);
        ctx.quadraticCurveTo(62, 220, 90, 200);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        // 右马尾
        ctx.beginPath();
        ctx.moveTo(218, 180);
        ctx.quadraticCurveTo(290, 160, 294, 220);
        ctx.quadraticCurveTo(298, 270, 270, 280);
        ctx.quadraticCurveTo(250, 286, 244, 260);
        ctx.quadraticCurveTo(238, 220, 210, 200);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 2: // 刺猬头 —— 巨大放射状
        ctx.beginPath();
        var spikes = [
          [150, 30], [190, 36], [230, 56], [256, 90],
          [268, 130], [260, 170], [240, 200],
          [60, 200], [40, 170], [32, 130],
          [44, 90], [70, 56], [110, 36]
        ];
        ctx.moveTo(150, 30);
        for (var i = 0; i < spikes.length; i++) ctx.lineTo(spikes[i][0], spikes[i][1]);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 4: // 波波头 —— 两侧及肩发
        ctx.beginPath();
        ctx.moveTo(82, 190);
        ctx.quadraticCurveTo(50, 210, 48, 270);
        ctx.quadraticCurveTo(46, 300, 64, 300);
        ctx.quadraticCurveTo(78, 300, 80, 270);
        ctx.quadraticCurveTo(82, 230, 95, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        ctx.beginPath();
        ctx.moveTo(218, 190);
        ctx.quadraticCurveTo(250, 210, 252, 270);
        ctx.quadraticCurveTo(254, 300, 236, 300);
        ctx.quadraticCurveTo(222, 300, 220, 270);
        ctx.quadraticCurveTo(218, 230, 205, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 6: // 侧分长发 —— 右侧大马尾
        ctx.beginPath();
        ctx.moveTo(210, 190);
        ctx.quadraticCurveTo(270, 200, 276, 260);
        ctx.quadraticCurveTo(280, 310, 256, 316);
        ctx.quadraticCurveTo(236, 320, 230, 290);
        ctx.quadraticCurveTo(224, 240, 215, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 4);
        break;

      case 3: case 5: case 7: default: break;
    }
    ctx.restore();
  },

  // ================================================================
  //  发型前层（刘海/头盔/猫耳/呆毛）—— 画在盒子前面
  // ================================================================
  hairFront: function (ctx, a) {
    if(a.hair>=8)return costume(ctx,a,true);
    var c = a.hairColor || '#ffffff';
    var self = this;
    ctx.save();
    switch (a.hair) {
      case 0: // 猫耳 + 刘海
        // 刘海
        ctx.beginPath();
        ctx.moveTo(95, 210);
        ctx.quadraticCurveTo(120, 190, 150, 196);
        ctx.quadraticCurveTo(180, 190, 205, 210);
        ctx.quadraticCurveTo(150, 218, 95, 210);
        ctx.closePath();
        self.fillStroke(ctx, c, 3);
        // 左猫耳
        ctx.beginPath();
        ctx.moveTo(108, 196); ctx.lineTo(116, 148); ctx.lineTo(134, 196); ctx.closePath();
        self.fillStroke(ctx, c, 3);
        // 右猫耳
        ctx.beginPath();
        ctx.moveTo(166, 196); ctx.lineTo(184, 148); ctx.lineTo(192, 196); ctx.closePath();
        self.fillStroke(ctx, c, 3);
        // 耳内粉色
        ctx.beginPath();
        ctx.moveTo(114, 192); ctx.lineTo(119, 160); ctx.lineTo(129, 192); ctx.closePath();
        ctx.fillStyle = '#ff9aa2'; ctx.fill();
        ctx.beginPath();
        ctx.moveTo(171, 192); ctx.lineTo(181, 160); ctx.lineTo(187, 192); ctx.closePath();
        ctx.fill();
        break;

      case 1: // 双马尾 + 齐刘海
        ctx.beginPath();
        this._roundRect(ctx, 100, 192, 100, 18, 6);
        self.fillStroke(ctx, c, 3);
        break;

      case 2: // 刺猬头刘海
        ctx.beginPath();
        ctx.moveTo(95, 212);
        var fspikes = [
          [106, 186], [118, 206], [130, 180], [142, 204],
          [154, 176], [166, 204], [178, 180], [190, 206],
          [205, 212]
        ];
        for (var i = 0; i < fspikes.length; i++) ctx.lineTo(fspikes[i][0], fspikes[i][1]);
        ctx.closePath();
        self.fillStroke(ctx, c, 3);
        break;

      case 3: // 机器人头盔
        ctx.beginPath();
        ctx.moveTo(88, 200);
        ctx.quadraticCurveTo(150, 130, 212, 200);
        ctx.lineTo(212, 216); ctx.lineTo(88, 216); ctx.closePath();
        self.fillStroke(ctx, '#4488cc', 4);
        // V 字标志
        ctx.beginPath();
        ctx.moveTo(140, 160); ctx.lineTo(150, 180); ctx.lineTo(160, 160);
        ctx.strokeStyle = '#ff4444'; ctx.lineWidth = 4; ctx.stroke();
        // 天线
        ctx.beginPath();
        ctx.moveTo(150, 140); ctx.lineTo(150, 118);
        ctx.strokeStyle = '#336699'; ctx.lineWidth = 4; ctx.stroke();
        this.dot(ctx, 150, 114, 5, '#ff4444');
        break;

      case 4: // 波波头刘海
        ctx.beginPath();
        ctx.moveTo(95, 212);
        ctx.quadraticCurveTo(125, 190, 150, 196);
        ctx.quadraticCurveTo(175, 190, 205, 212);
        ctx.quadraticCurveTo(150, 220, 95, 212);
        ctx.closePath();
        self.fillStroke(ctx, c, 3);
        break;

      case 5: // 丸子头 + 呆毛
        // 丸子
        ctx.beginPath(); ctx.arc(150, 156, 20, 0, Math.PI * 2);
        self.fillStroke(ctx, c, 3);
        // 呆毛
        ctx.beginPath();
        ctx.moveTo(150, 138);
        ctx.quadraticCurveTo(164, 114, 148, 106);
        ctx.strokeStyle = c; ctx.lineWidth = 5; ctx.stroke();
        // 刘海
        ctx.beginPath();
        this._roundRect(ctx, 100, 192, 100, 16, 6);
        self.fillStroke(ctx, c, 3);
        break;

      case 6: // 侧分刘海
        ctx.beginPath();
        ctx.moveTo(95, 214);
        ctx.quadraticCurveTo(130, 188, 170, 196);
        ctx.quadraticCurveTo(200, 202, 210, 216);
        ctx.quadraticCurveTo(150, 222, 95, 214);
        ctx.closePath();
        self.fillStroke(ctx, c, 3);
        break;

      case 7: // 无（光头）
        break;
    }
    ctx.restore();
  },

  // ================================================================
  //  眉毛（brow）—— 6 种
  // ================================================================
  brow: function (ctx, a) {
    ctx.save();
    ctx.strokeStyle = this.OUT; ctx.lineWidth = 3.5;
    var L = [122, 222], R = [178, 222];
    switch (a.brow) {
      case 0: break;
      case 1: // 弯眉
        [L, R].forEach(function (p) {
          ctx.beginPath();
          ctx.moveTo(p[0] - 10, p[1] + 2);
          ctx.quadraticCurveTo(p[0], p[1] - 5, p[0] + 10, p[1] + 2);
          ctx.stroke();
        });
        break;
      case 2: // 平眉
        [L, R].forEach(function (p) {
          ctx.beginPath(); ctx.moveTo(p[0] - 10, p[1]); ctx.lineTo(p[0] + 10, p[1]); ctx.stroke();
        });
        break;
      case 3: // 挑眉
        [L, R].forEach(function (p) {
          ctx.beginPath(); ctx.moveTo(p[0] - 10, p[1] + 3); ctx.lineTo(p[0] + 10, p[1] - 3); ctx.stroke();
        });
        break;
      case 4: // 圆眉
        [L, R].forEach(function (p) {
          ctx.beginPath();
          ctx.moveTo(p[0] - 10, p[1] + 4);
          ctx.quadraticCurveTo(p[0], p[1] - 8, p[0] + 10, p[1] + 4);
          ctx.stroke();
        });
        break;
      case 5: // 对向浓眉
        ink(ctx,'M111 217 L133 225 M167 225 L189 217',null,dark,6);
        break;
    }
    ctx.restore();
  },

  // ================================================================
  //  眼睛（eye）—— 11 种
  // ================================================================
  eye: function (ctx, a) {
    ctx.save();
    var L = [122, 240], R = [178, 240], self = this, D = '#2b1a0e';
    function both(fn) { fn(L); fn(R); }
    switch (a.eye) {
      case 0: // 弯月笑眼
        ctx.strokeStyle = D; ctx.lineWidth = 4;
        both(function (p) {
          ctx.beginPath();
          ctx.moveTo(p[0] - 10, p[1]);
          ctx.quadraticCurveTo(p[0], p[1] - 10, p[0] + 10, p[1]);
          ctx.stroke();
        });
        break;
      case 1: // 大圆眼
        both(function (p) {
          self.dot(ctx, p[0], p[1], 12, '#fff');
          ctx.beginPath(); ctx.arc(p[0], p[1], 12, 0, Math.PI * 2);
          ctx.lineWidth = 2.5; ctx.strokeStyle = D; ctx.stroke();
          self.dot(ctx, p[0] + 1, p[1] + 1, 6, D);
          self.dot(ctx, p[0] + 3, p[1] - 3, 2.5, '#fff');
        });
        break;
      case 2: // 眯眼
        ctx.strokeStyle = D; ctx.lineWidth = 4;
        both(function (p) {
          ctx.beginPath();
          ctx.moveTo(p[0] - 10, p[1] - 2);
          ctx.lineTo(p[0] + 10, p[1] + 3);
          ctx.stroke();
        });
        break;
      case 3: // 星星眼
        both(function (p) {
          ctx.fillStyle = '#ffd54f';
          ctx.beginPath();
          for (var i = 0; i < 10; i++) {
            var r = i % 2 ? 5 : 12;
            var ang = -Math.PI / 2 + i * Math.PI / 5;
            var x = p[0] + Math.cos(ang) * r, y = p[1] + Math.sin(ang) * r;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.fill();
          ctx.lineWidth = 2; ctx.strokeStyle = '#b48c1f'; ctx.stroke();
        });
        break;
      case 4: // 圆点眼
        both(function (p) { self.dot(ctx, p[0], p[1], 7, D); });
        break;
      case 5: // 杏眼
        both(function (p) {
          ctx.beginPath(); ctx.ellipse(p[0], p[1], 11, 8, 0, 0, Math.PI * 2);
          ctx.fillStyle = '#fff'; ctx.fill();
          ctx.lineWidth = 2.5; ctx.strokeStyle = D; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(p[0], p[1] + 1, 6, 5, 0, 0, Math.PI * 2);
          ctx.fillStyle = D; ctx.fill();
          self.dot(ctx, p[0] + 2, p[1] - 2, 2, '#fff');
        });
        break;
      case 6: // 螺旋眼
        both(([x,y])=>{
          ctx.save();ctx.translate(x,y);oval(ctx,0,0,11,11,'#fff',D,2);
          ink(ctx,'M1 1 Q-3 3 -3 0 Q-3 -5 1 -4 Q7 -3 6 2 Q4 9 -4 7 Q-13 3 -7 -7',null,D,2);ctx.restore();
        });break;
      case 7:
        both(([x,y])=>{
          ctx.save();ctx.translate(x,y);if(x>150)ctx.scale(-1,1);
          ink(ctx,'M-14 -8 L13 1 Q2 19 -14 -8Z','#fff',D,2);
          ink(ctx,'M-9 -6 Q-5 8 6 -1Z',D,null);
          ink(ctx,'M-15 -9 L13 1',null,D,3.5);ctx.restore();
        });break;
      case 8:
        both(([x,y])=>{
          oval(ctx,x,y+2,8,9,D);self.dot(ctx,x+3,y,2.4,'#fff');
          ctx.save();ctx.translate(x,y);ink(ctx,'M-11 -7 L10 -8',null,D,4);ctx.restore();
        });break;
      case 9:
        ink(ctx,'M122 233 L122 247 M178 233 L178 247',null,D,4.5);break;
      case 10: // 亮晶晶
        both(([x,y])=>{
          oval(ctx,x,y,11,12,'#592637',D,2);oval(ctx,x,y-2,10,9,'#231321');
          oval(ctx,x+1,y+6,6,3,'#a2535d');self.dot(ctx,x-3,y-4,3.4,'#fff');self.dot(ctx,x+4,y+4,1.5,'#fff');
        });break;
    }
    ctx.restore();
  },

  // ================================================================
  //  嘴巴（mouth）—— 14 种
  // ================================================================
  mouth: function (ctx, a) {
    ctx.save();
    var x = 150, y = 268;
    ctx.strokeStyle = this.OUT;
    switch (a.mouth) {
      case 0: // 微笑
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(x - 12, y - 2);
        ctx.quadraticCurveTo(x, y + 9, x + 12, y - 2);
        ctx.stroke();
        break;
      case 1: // 圆嘴
        this.dot(ctx, x, y + 2, 6, '#8c3b2e');
        ctx.beginPath(); ctx.arc(x, y + 2, 6, 0, Math.PI * 2);
        ctx.lineWidth = 2; ctx.strokeStyle = this.OUT; ctx.stroke();
        break;
      case 2: // 波浪嘴
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - 12, y);
        ctx.quadraticCurveTo(x - 6, y + 6, x, y);
        ctx.quadraticCurveTo(x + 6, y - 6, x + 12, y);
        ctx.stroke();
        break;
      case 3: // 一字嘴
        ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.moveTo(x - 10, y + 2); ctx.lineTo(x + 10, y + 2); ctx.stroke();
        break;
      case 4: // 张嘴
        ctx.beginPath(); ctx.ellipse(x, y + 3, 10, 8, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#8c3b2e'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = this.OUT; ctx.stroke();
        break;
      case 5: oval(ctx,x,y,12,5,'#d56156',dark,2);break;
      case 6: ink(ctx,'M144 261 Q142 274 150 274 Q157 274 156 261',null,dark,2.4);break;
      case 7: oval(ctx,x,y,3,8,'#ec1046','#931b42',1.5);break;
      case 8: this.dot(ctx,x,y,2,dark);break;
      case 9: ink(ctx,'M143 264 Q142 275 150 268 Q157 275 157 264',null,'#813251',2.2);break;
      case 10:
        oval(ctx,x,y,10,8,'#d1899d',dark,2);
        oval(ctx,x-1,y-1,5,4,'white',dark,1);break;
      case 11: ink(ctx,'M144 263 Q149 261 156 264 L157 272 144 272Z','#da1439','#87152a',2);break;
      case 12:
        ink(ctx,'M136 265 Q150 271 164 265 Q161 279 150 277 Q140 277 136 265Z','#fff',dark,2);
        ink(ctx,'M145 268 L146 276 M153 269 L153 276',null,'#cf8e90',1.5);break;
      case 13: ink(ctx,'M142 267 L158 265 Q150 276 142 267Z','#db185d','#ad2552',1);break;
    }
    ctx.restore();
  },

  // ---- 腮红 ----
  blush: function (ctx, a) {
    var c = a.blushColor || '#ff9aa2';
    ctx.save(); ctx.globalAlpha = .7;
    var L = [108, 252], R = [192, 252];
    switch (a.blush) {
      case 0: break;
      case 1: // 斜线
        [L, R].forEach(function (p) {
          ctx.strokeStyle = c; ctx.lineWidth = 3;
          for (var i = -1; i <= 1; i++) {
            ctx.beginPath();
            ctx.moveTo(p[0] - 6 + i * 5, p[1] + 5);
            ctx.lineTo(p[0] + 2 + i * 5, p[1] - 5);
            ctx.stroke();
          }
        });
        break;
      case 2: // 圆点
        [L, R].forEach(function (p) {
          ctx.fillStyle = c;
          ctx.beginPath(); ctx.ellipse(p[0], p[1], 10, 5, 0, 0, Math.PI * 2); ctx.fill();
        });
        break;
      case 3: // 大片
        [L, R].forEach(function (p) {
          ctx.fillStyle = c;
          ctx.beginPath(); ctx.ellipse(p[0], p[1] + 2, 14, 9, 0, 0, Math.PI * 2); ctx.fill();
        });
        break;
      case 4: // 爱心
        [L, R].forEach(function (p) {
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.moveTo(p[0], p[1] + 7);
          ctx.bezierCurveTo(p[0] - 10, p[1] - 2, p[0] - 6, p[1] - 10, p[0], p[1] - 3);
          ctx.bezierCurveTo(p[0] + 6, p[1] - 10, p[0] + 10, p[1] - 2, p[0], p[1] + 7);
          ctx.closePath(); ctx.fill();
        });
        break;
      case 5:
        oval(ctx,150,247,10,6,gold,'#905b20',2);oval(ctx,148,245,4,2,'#fff');break;
      case 6:
        ctx.globalAlpha=1;
        ink(ctx,'M152 261 L175 294',null,'#734125',4);ink(ctx,'M152 261 L175 294',null,'#e8c896',2);
        oval(ctx,150,260,16,16,'#fff17c','#ae582e',2.5);
        ink(ctx,'M150 258 Q157 259 152 264 Q146 269 142 260 Q141 249 153 250 Q167 253 160 268 Q148 280 138 267',null,'#ff922d',3);
        break;
      case 7: ink(ctx,'M109 217 L118 226 M119 217 L109 226 M113 215 L114 228',null,dark,2.4);break;
      case 8: ink(ctx,'M110 249 L121 251 M112 252 L120 254',null,'#b83b31',2.5);break;
    }
    ctx.restore();
  },

  // ---- 装饰 ----
  deco: function (ctx, a) {
    var self = this;
    ctx.save();
    switch (a.deco) {
      case 0: break;
      case 1: // 发夹
        ctx.beginPath();
        this._roundRect(ctx, 196, 188, 28, 10, 4);
        self.fillStroke(ctx, '#ff7eb3', 2);
        break;
      case 2: // 蝴蝶结
        ctx.fillStyle = '#e8524f';
        ctx.beginPath();
        ctx.moveTo(96, 192);
        ctx.quadraticCurveTo(80, 176, 80, 194);
        ctx.quadraticCurveTo(80, 210, 96, 202);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(96, 192);
        ctx.quadraticCurveTo(112, 176, 112, 194);
        ctx.quadraticCurveTo(112, 210, 96, 202);
        ctx.closePath(); ctx.fill();
        this.dot(ctx, 96, 197, 5, '#c0392b');
        break;
      case 3: // 星星
        ctx.fillStyle = '#ffd54f';
        ctx.beginPath();
        for (var i = 0; i < 10; i++) {
          var r = i % 2 === 0 ? 14 : 6;
          var ang = -Math.PI / 2 + i * Math.PI / 5;
          var x = 200 + Math.cos(ang) * r, y = 186 + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath(); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#b48c1f'; ctx.stroke();
        break;
      case 4: // 花朵
        for (var k = 0; k < 5; k++) {
          var a2 = k * Math.PI * 2 / 5;
          self.dot(ctx, 202 + Math.cos(a2) * 9, 188 + Math.sin(a2) * 9, 6, '#fff1f5');
        }
        self.dot(ctx, 202, 188, 5, '#ffd54f');
        break;
      case 5: // 呆毛
        ctx.strokeStyle = a.hairColor || '#ffffff'; ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(150, 186);
        ctx.quadraticCurveTo(158, 156, 144, 148);
        ctx.stroke();
        break;
      case 6:
        ink(ctx,'M92 180 L107 188 116 171 125 190 140 182 134 205 99 205Z',gold,dark,2);
        self.dot(ctx,116,197,4,ruby);break;
      case 7:
        ink(ctx,'M173 185 Q200 178 203 204 M180 191 Q191 188 197 200',null,'#98f4ff',5);
        self.dot(ctx,171,185,4,'#4169b1');break;
    }
    ctx.restore();
  }
};
  // An editor receives its own table: binding an enemy renderer there cannot
  // change the public card painter in another view.
  root.BoxKuntaAppearance=Object.freeze({validate,ranges,hairNames,createPainter:()=>({...painter}),draw(canvas,value){
    const avatar=validate(value);
    return avatar?painter.to(canvas,avatar):false;
  }});
})(globalThis);
