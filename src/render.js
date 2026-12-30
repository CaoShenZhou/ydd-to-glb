const canvas=$('canvas'),gl=canvas.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true})
if(!gl)throw Error('WebGL 2 unavailable')
const vs=`#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in vec4 color;
layout(location=4) in vec2 uv1;
uniform mat4 model;
uniform vec3 center,eye;
uniform mat3 basis;
uniform float size,aspect,fov;
out vec3 P,N;
out vec2 UV,UV1;
out vec4 C;
void main(){
 P=((model*vec4(pos,1.)).xyz-center)/size;
 N=transpose(inverse(mat3(model)))*normal;
 C=color;UV=uv;UV1=uv1;
 vec3 v=(P-eye)*basis;
 float d=-v.z;
 gl_Position=vec4(v.x/(fov*aspect),v.y/fov,1.000004*d-.002,d);
 gl_PointSize=2.;
}`
const fs=`#version 300 es
precision highp float;
in vec3 P,N;
in vec2 UV,UV1;
in vec4 C;
out vec4 frag;
uniform vec3 eye,emission,tint;
uniform mat3 basis;
uniform vec4 base;
uniform float rough,metal,power,cutoff;
uniform int mode,flags,uvMask,lighting,sampleType;
uniform sampler2D tex,orm,normalMap,emitMap,aoMap;
vec2 coord(int bit){return (uvMask&bit)!=0?UV1:UV;}
float sq(float x){return x*x;}
void main(){
 vec4 b=base*C;
 if((flags&1)!=0){vec4 t=texture(tex,coord(1));b*=vec4(pow(t.rgb,vec3(2.2)),t.a);}
 if(mode==0&&b.a<cutoff)discard;
 if(mode==2){frag=vec4(tint,1.);return;}
 vec3 n=normalize(N);
 if(length(N)<.001)n=normalize(cross(dFdx(P),dFdy(P)));
 vec3 V=normalize(eye-P);
 if(dot(n,V)<0.)n=-n;
 float r=rough,m=metal,ao=1.;
 vec3 e=emission;
 if((flags&2)!=0){vec3 mr=texture(orm,coord(2)).rgb;r*=mr.g;m*=mr.b;}
 if((flags&4)!=0){
 vec2 uv=coord(4),dx=dFdx(uv),dy=dFdy(uv);
 vec3 u=dFdx(P),v=dFdy(P);
 vec3 T=cross(v,n)*dx.x+cross(n,u)*dy.x,B=cross(v,n)*dx.y+cross(n,u)*dy.y;
 float l=inversesqrt(max(1.e-16,max(dot(T,T),dot(B,B))));
 vec3 map=texture(normalMap,uv).rgb*2.-1.;
 n=normalize(mat3(T*l,B*l,n)*map);
 }
 if((flags&8)!=0)e*=pow(texture(emitMap,coord(8)).rgb,vec3(2.2));
 if((flags&16)!=0)ao=texture(aoMap,coord(16)).r;
 if(mode==1){b=vec4(.55,.575,.63,1.);r=.65;m=.08;e=vec3(0);ao=1.;}
 r=clamp(r,.06,1.);
 vec3 L=normalize(basis*vec3(lighting==1?.8:-.65,1.,.64));
 vec3 R=reflect(-V,n),rv=R*basis;
 float nl=max(0.,dot(n,L)),nv=clamp(dot(n,V),0.,1.);
 float fres=pow(1.-nv,4.);
 vec3 sky=mix(vec3(.15,.16,.205),vec3(.68,.72,.81),smoothstep(-1.,1.,n.y));
 vec3 key=vec3(1.04,1.,.949);
 if(lighting==1){sky*=1.22;key=vec3(.89,.95,1.);}
 if(lighting==2){sky*=vec3(1.12,.86,.66);key=vec3(1.25,.84,.55);}
 if(lighting==3){sky*=vec3(.62,.87,1.16);key=vec3(.63,.84,1.27);}
 float spec=pow(max(dot(R,L),0.),mix(200.,3.,sqrt(r)));
 float softbox=smoothstep(.69-r*.3,.71+r*.29,rv.y+.27*rv.x)*smoothstep(-.92,-.64,rv.z);
 float edge=smoothstep(.63,.96,rv.x)*smoothstep(-.6,.8,rv.y);
 float rim=pow(max(dot(n,normalize(basis*vec3(.8,.65,-.7))),0.),3.);
 vec3 F0=mix(vec3(.04),b.rgb,m);
 vec3 diffuse=b.rgb*(sky*.79+key*(.85*nl+.12)+rim*.44)*(1.-.43*m);
 vec3 refl=F0*(key*spec*(3.-2.5*r)+(softbox*1.7+edge)*sq(1.-r)+m*(.23+.34*R.y));
 vec3 light=diffuse+refl+(fres*(.075+.32*rim)+rim*.082)*vec3(.76,.86,1.);
 if(sampleType==1&&mode==0){
 float stripe=smoothstep(.45,.49,rv.y+.29*rv.x)*(1.-smoothstep(.72,.77,rv.y+.29*rv.x))*smoothstep(-.3,.6,-rv.x);
 light=vec3(.002,.005,.012)+vec3(.4,.62,1.)*(.025*max(0.,rv.y)+.08*stripe+.05*softbox+.072*edge+.25*fres);
 }
 if(sampleType==2&&mode==0)e*=.9+.1*sin(2.85*gl_FragCoord.y);
 if((flags&32)!=0&&mode==0)light=b.rgb;
 else light*=power*ao;
 vec3 mapped=light/(1.+.23*light)*1.12+e;
 frag=vec4(pow(max(mapped,vec3(0)),vec3(1./2.2)),cutoff<0.?b.a:1.);
}`
const groundVS=`#version 300 es
out vec2 screen;
void main(){screen=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(screen,0.,1.);}`
const groundFS=`#version 300 es
precision highp float;
in vec2 screen;
uniform vec3 eye,bg;
uniform mat3 basis;
uniform float fov,aspect,ground,spread;
uniform int flags;
out vec4 frag;
void main(){
 vec2 st=vec2(screen.x*aspect,screen.y);
 vec3 D=basis*vec3(st*fov,-1.);
 vec3 c=bg;
 if((flags&4)!=0)c=mix(vec3(.104,.108,.135),vec3(.246,.254,.304),exp(-.79*dot(st,st)));
 float d=(ground-eye.y)/D.y;
 vec2 p=eye.xz+D.xz*d;
 vec2 coord=p*8.;
 vec2 aa=max(fwidth(coord),vec2(.0001));
 vec2 line=abs(fract(coord-.5)-.5)/aa;
 float grid=1.-min(min(line.x,line.y),1.);
 if(d>0.&&eye.y>ground){
 float opacity=exp(-.24*dot(p,p))*smoothstep(0.,.12,-D.y)*.15;
 if((flags&1)!=0)c=mix(c,vec3(dot(c,vec3(.333))>.51?0.:1.),opacity*grid);
 if((flags&2)!=0){
 vec2 v=p/max(.12,spread);v.y*=1.34;
 c*=1.-.52*exp(-dot(v,v)*5.)-.3*exp(-dot(v,v)*17.);
 }
 }
 frag=vec4(c,1.);
}`
function program(v,f){
 const p=gl.createProgram()
 for(const [type,code] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
 const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s)
 if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
 gl.attachShader(p,s);gl.deleteShader(s)
 }
 gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
 let u={}
 for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){let n=gl.getActiveUniform(p,i).name;u[n]=gl.getUniformLocation(p,n)}
 return {p,u}
}
const object=program(vs,fs),floor=program(groundVS,groundFS)
const white=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,white)
gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));gl.generateMipmap(gl.TEXTURE_2D)
function release(o){for(let fn of o?.clean||[])fn();if(o)o.clean=[]}
function buffer(o,target,ar){
 let b=gl.createBuffer();o.clean.push(()=>gl.deleteBuffer(b));gl.bindBuffer(target,b);gl.bufferData(target,ar,gl.STATIC_DRAW);return b
}
async function prepare(o){
 o.clean=[];o.textures=new Map()
 try{
 let ids=new Set()
 for(let q of o.parts){
 let {mat,mr}=q
 q.maps=[mr.baseColorTexture,mr.metallicRoughnessTexture,mat.normalTexture,mat.emissiveTexture,mat.occlusionTexture]
 q.maps.forEach(t=>{if(t)ids.add(t.index)})
 }
 for(let i of ids){
 let src=o.texture(i),url=typeof src==='string'?src:URL.createObjectURL(src)
 let img=new Image()
 try{img.src=url;await img.decode()}catch{throw Error('贴图解码失败，请使用内嵌 PNG 或 JPEG 贴图')}finally{if(typeof src!=='string')URL.revokeObjectURL(url)}
 const tex=gl.createTexture();o.clean.push(()=>gl.deleteTexture(tex));o.textures.set(i,tex)
 gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img)
 const sampler=o.g.samplers?.[o.g.textures[i].sampler]
 for(let [p,v] of [[gl.TEXTURE_WRAP_S,sampler?.wrapS],[gl.TEXTURE_WRAP_T,sampler?.wrapT],[gl.TEXTURE_MIN_FILTER,sampler?.minFilter],[gl.TEXTURE_MAG_FILTER,sampler?.magFilter]])if(v)gl.texParameteri(gl.TEXTURE_2D,p,v)
 gl.generateMipmap(gl.TEXTURE_2D)
 }
 for(let q of o.parts){
 q.vao=gl.createVertexArray();o.clean.push(()=>gl.deleteVertexArray(q.vao));gl.bindVertexArray(q.vao)
 q.attrs=[q.p,q.n,q.uv,q.col,q.uv1].map((ar,i)=>{
 if(!ar)return null
 const b=buffer(o,gl.ARRAY_BUFFER,ar instanceof Float32Array?ar:new Float32Array(ar))
 gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,ar.length/(q.p.length/3),gl.FLOAT,false,0,0)
 return b
 })
 q.original=buffer(o,gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(q.idx))
 }
 gl.bindVertexArray(null)
 o.parts.sort((a,b)=>(a.mat.alphaMode==='BLEND')-(b.mat.alphaMode==='BLEND'))
 return o
 }catch(e){release(o);throw e}
}
function wireIndices(q){
 const a=q.idx,n=q.mode===4?Math.floor(a.length/3):a.length-2,out=new Uint32Array(n*6)
 for(let i=0;i<n;i++){let j=q.mode===4?3*i:i,x=q.mode===6?a[0]:a[j],y=a[j+1],z=a[j+2];out.set([x,y,y,z,z,x],6*i)}
 return out
}
const state={mode:0,bg:[0,0,0],gradient:true,grid:true,shadow:true,spin:false,studio:0,power:1}
let scene,az=0,alt=0,dist=2.4,pan=[0,0,0],basis,dirty=true
const fov=.32
function camera(){
 const x=[Math.cos(az),0,-Math.sin(az)],z=[Math.sin(az)*Math.cos(alt),Math.sin(alt),Math.cos(az)*Math.cos(alt)]
 basis=[...x,...cross(z,x),...z]
 return z.map((v,i)=>v*dist+pan[i])
}
function render(animated=false){
 const scale=Math.min(2,devicePixelRatio||1)
 let w=Math.max(1,Math.round(canvas.clientWidth*scale)),h=Math.max(1,Math.round(canvas.clientHeight*scale))
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 gl.viewport(0,0,w,h)
 const eye=camera(),{size,center,dim}=scene.box
 function start({p,u}){
 gl.useProgram(p);gl.uniform3fv(u.eye,eye);gl.uniformMatrix3fv(u.basis,false,basis);gl.uniform1f(u.fov,fov);gl.uniform1f(u.aspect,w/h);return u
 }
 gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.clear(gl.DEPTH_BUFFER_BIT)
 let g=start(floor)
 gl.uniform3fv(g.bg,state.bg);gl.uniform1f(g.ground,-.5*dim[1]/size-.001);gl.uniform1f(g.spread,Math.max(dim[0],dim[2])/size)
 gl.uniform1i(g.flags,+state.grid+2*state.shadow+4*state.gradient);gl.drawArrays(gl.TRIANGLES,0,3)
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL)
 let u=start(object)
 gl.uniform3fv(u.center,center);gl.uniform1f(u.size,size);gl.uniform1i(u.mode,state.mode);gl.uniform1i(u.lighting,state.studio);gl.uniform1f(u.power,state.power)
 gl.uniform3fv(u.tint,[.25,.19,.65])
 ;['tex','orm','normalMap','emitMap','aoMap'].forEach((name,i)=>gl.uniform1i(u[name],i))
 gl.vertexAttrib4f(3,1,1,1,1)
 for(let q of scene.parts){
 let {mat,mr}=q
 gl.bindVertexArray(q.vao)
 if(animated&&q.src)for(let i=0;i<2;i++){gl.bindBuffer(gl.ARRAY_BUFFER,q.attrs[i]);gl.bufferSubData(gl.ARRAY_BUFFER,0,i?q.n:q.p)}
 let blend=mat.alphaMode==='BLEND'&&state.mode===0
 if(blend){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false)}
 gl.uniformMatrix4fv(u.model,false,q.m)
 gl.uniform4fv(u.base,mr.baseColorFactor||[1,1,1,1]);gl.uniform1f(u.rough,mr.roughnessFactor??1);gl.uniform1f(u.metal,mr.metallicFactor??1)
 gl.uniform1f(u.cutoff,blend?-1:mat.alphaMode==='MASK'?(mat.alphaCutoff??.5):0)
 gl.uniform3fv(u.emission,mat.emissiveFactor||[0,0,0]);gl.uniform1i(u.sampleType,scene.example?(mat.name==='glass'?1:mat.name==='led'?2:0):0)
 let flags=mat.extensions?.KHR_materials_unlit?32:0,uvMask=0
 q.maps.forEach((m,i)=>{
 gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,m?scene.textures.get(m.index):white)
 if(m){flags|=1<<i;if(m.texCoord===1)uvMask|=1<<i}
 })
 gl.uniform1i(u.flags,flags);gl.uniform1i(u.uvMask,uvMask)
 let wire=state.mode===2&&q.mode>=4
 if(wire&&!q.wire){let lines=wireIndices(q);q.wire=buffer(scene,gl.ELEMENT_ARRAY_BUFFER,lines);q.lineCount=lines.length}
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,wire?q.wire:q.original)
 gl.drawElements(wire?gl.LINES:q.mode,wire?q.lineCount:q.idx.length,gl.UNSIGNED_INT,0)
 }
 gl.bindVertexArray(null);gl.depthMask(true);gl.disable(gl.BLEND)
 drawAxes();dirty=false
}
