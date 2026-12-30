// Column-major GLTF transforms
const vsub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0)
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>{let l=Math.hypot(...a)||1;return a.map(x=>x/l)}
const ident=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
function mul(a,b){
 let c=Array(16).fill(0)
 for(let i=0;i<16;i++)for(let k=0;k<4;k++)c[i]+=a[i%4+4*k]*b[i-i%4+k]
 return c
}
function trs({matrix,translation:[u,v,w]=[0,0,0],rotation:[x,y,z,t]=[0,0,0,1],scale:[a,b,c]=[1,1,1]}){
 return matrix||[(1-2*y*y-2*z*z)*a,2*(x*y+z*t)*a,2*(x*z-y*t)*a,0,2*(x*y-z*t)*b,(1-2*x*x-2*z*z)*b,2*(y*z+x*t)*b,0,2*(x*z+y*t)*c,2*(y*z-x*t)*c,(1-2*x*x-2*y*y)*c,0,u,v,w,1]
}
function normals(p,idx){
 let out=new Float32Array(p.length)
 for(let i=0;i<idx.length;i+=3){
 let a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
 let x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2],u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
 for(let j of [a,b,c]){out[j]+=y*w-z*v;out[j+1]+=z*u-x*w;out[j+2]+=x*v-y*u}
 }
 for(let i=0;i<p.length;i+=3){let l=Math.hypot(out[i],out[i+1],out[i+2])||1;for(let j=0;j<3;j++)out[i+j]/=l}
 return out
}
function bounds(parts){
 const low=[Infinity,Infinity,Infinity],high=low.map(x=>-x)
 for(let {p,m} of parts)for(let i=0;i<p.length;i+=3)for(let j=0;j<3;j++){
 let t=m[j]*p[i]+m[j+4]*p[i+1]+m[j+8]*p[i+2]+m[j+12]
 if(t<low[j])low[j]=t
 if(t>high[j])high[j]=t
 }
 const dim=vsub(high,low),center=high.map((x,j)=>(x+low[j])/2),size=Math.max(...dim)
 if(!Number.isFinite(size)||size<=0)throw Error('模型中没有可见的几何体')
 return {dim,center,size}
}
function readGLB(data){
 const dv=new DataView(data)
 if(data.byteLength<20||dv.getUint32(0,true)!==0x46546c67||dv.getUint32(4,true)!==2)throw Error('请选择有效的 GLB 2.0 文件')
 if(dv.getUint32(8,true)!==data.byteLength)throw Error('文件长度不匹配，请检查文件是否完整')
 let json,bin,binSize
 for(let pos=12;pos<data.byteLength;){
 const n=dv.getUint32(pos,true),t=dv.getUint32(pos+4,true)
 if(pos+8+n>data.byteLength)throw Error('GLB 数据块不完整')
 if(t===0x4e4f534a)json=JSON.parse(new TextDecoder().decode(new Uint8Array(data,pos+8,n)).replace(/\0+$/,''))
 if(t===0x004e4942){bin=pos+8;binSize=n}
 pos+=8+n
 }
 if(!json||!bin)throw Error('未找到内嵌的模型数据')
 const g=json,cache=new Map(),parts=[],nodes=g.nodes||[],roots=g.scenes?.[g.scene||0]?.nodes||nodes.map((n,i)=>i).filter(i=>!nodes.some(n=>n.children?.includes(i)))
 for(const e of g.extensionsRequired||[])if(/draco|meshopt|basisu/i.test(e))throw Error('暂不支持 '+e+'，请使用未压缩版本')
 function block(i){
 const b=g.bufferViews[i]
 if(b.buffer!==0||(b.byteOffset||0)+b.byteLength>binSize)throw Error('缺少内嵌数据或引用了外部文件')
 return b
 }
 const types={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}
 function raw(id,type,count,channels,offset=0,norm=false){
 const b=block(id),T=types[type],sz=T.BYTES_PER_ELEMENT,stride=(b.byteStride||sz*channels)/sz
 const len=(count-1)*stride+channels
 if(offset+len*sz>b.byteLength||stride<channels||count<1)throw Error('模型缓冲区大小异常')
 const src=new T(data,bin+(b.byteOffset||0)+offset,len)
 if(stride===channels&&!norm)return src
 const dest=norm?new Float32Array(count*channels):new T(count*channels)
 const div=norm?({5120:127,5121:255,5122:32767,5123:65535}[type]||1):1
 for(let i=0;i<count;i++)for(let j=0;j<channels;j++){
 const v=src[i*stride+j];dest[i*channels+j]=norm?Math.max(-1,v/div):v
 }
 return dest
 }
 function acc(i){
 if(i==null)return null
 if(cache.has(i))return cache.get(i)
 const a=g.accessors[i],k={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type]
 if(!k||a.count*k>1e8)throw Error('数据格式或大小异常')
 let ar=a.bufferView!=null?raw(a.bufferView,a.componentType,a.count,k,a.byteOffset,a.normalized):new Float32Array(a.count*k)
 if(a.sparse){
 let {indices:s,values:v,count:c}=a.sparse,ii=raw(s.bufferView,s.componentType,c,1,s.byteOffset),vv=raw(v.bufferView,a.componentType,c,k,v.byteOffset,a.normalized)
 ar=ar.slice()
 for(let j=0;j<c;j++)ar.set(vv.subarray(j*k,j*k+k),ii[j]*k)
 }
 cache.set(i,ar);return ar
 }
 const order=[],seen=new Set()
 function walk(id,parent){
 if(seen.has(id))throw Error('场景节点关系异常')
 seen.add(id);const node=nodes[id]
 order.push({id,parent,base:node})
 if(node.mesh!=null){
 const mesh=g.meshes[node.mesh]
 for(const prim of mesh.primitives){
 const A=prim.attributes,p=acc(A.POSITION)
 if(!p)continue
 const mode=prim.mode??4,idx=acc(prim.indices)||Uint32Array.from({length:p.length/3},(_,j)=>j),mat=g.materials?.[prim.material]||{},mr=mat.pbrMetallicRoughness||{}
 let n=acc(A.NORMAL)||(mode===4?normals(p,idx):null)
 const part={id,p,idx,n,mode,uv:acc(A.TEXCOORD_0),uv1:acc(A.TEXCOORD_1),col:acc(A.COLOR_0),mat,mr,mesh:node.mesh}
 if(prim.targets?.length)part.morph={targets:prim.targets.map(t=>[acc(t.POSITION),acc(t.NORMAL)]),weights:node.weights||mesh.weights||[]}
 if(node.skin!=null&&A.WEIGHTS_0!=null){
 const s=g.skins[node.skin],ib=acc(s.inverseBindMatrices)
 part.skin={bones:s.joints.map((id,i)=>[id,ib?ib.subarray(i*16,i*16+16):ident()]),weights:acc(A.WEIGHTS_0),joints:acc(A.JOINTS_0)}
 }
 if(part.skin||part.morph){part.src=p;part.sn=n;part.p=new Float32Array(p.length);part.n=new Float32Array(p.length)}
 parts.push(part)
 }
 }
 for(let c of node.children||[])walk(c,id)
 }
 roots.forEach(i=>walk(i,-1))
 const clips=(g.animations||[]).map((a,i)=>{
 let duration=0
 let tracks=a.channels.filter(c=>seen.has(c.target.node)).map(c=>{
 const s=a.samplers[c.sampler],times=acc(s.input),values=acc(s.output),cubic=s.interpolation==='CUBICSPLINE',stride=values.length/times.length,k=stride/(cubic?3:1)
 duration=Math.max(duration,times[times.length-1])
 return (t,pose)=>{
 let lo=0,hi=times.length
 while(lo+1<hi){let j=(lo+hi)>>1;if(times[j]<=t)lo=j;else hi=j}
 hi=Math.min(hi,times.length-1)
 const dt=times[hi]-times[lo],f=!dt||s.interpolation==='STEP'?0:Math.max(0,(t-times[lo])/dt)
 const x=lo*stride+(cubic?k:0),y=hi*stride+(cubic?k:0),rot=c.target.path==='rotation'
 const sign=rot&&!cubic&&dot(values.subarray(x,x+k),values.subarray(y,y+k))<0?-1:1
 let arr=Array.from({length:k},(_,j)=>cubic?(1-3*f*f+2*f*f*f)*values[x+j]+(3-2*f)*f*f*values[y+j]+dt*f*(1-f)*((1-f)*values[x+k+j]-f*values[y-k+j]):values[x+j]*(1-f)+sign*values[y+j]*f)
 pose[c.target.node][c.target.path]=rot?unit(arr):arr
 }
 })
 return {name:a.name||'动画 '+(i+1),duration,tracks}
 })
 function update(clip,t=0){
 let pose={},world={}
 for(let o of order)pose[o.id]={...o.base}
 if(clip)for(let track of clip.tracks)track(t,pose)
 for(let {id,parent} of order)world[id]=mul(world[parent]||ident(),trs(pose[id]))
 for(let q of parts){
 q.m=world[q.id]
 if(!q.src)continue
 q.p.set(q.src);if(q.sn)q.n.set(q.sn)
 if(q.morph)q.morph.targets.forEach(([p,n],j)=>{
 let w=(pose[q.id].weights||q.morph.weights)[j]
 if(w)for(let i=0;i<q.p.length;i++){if(p)q.p[i]+=p[i]*w;if(n)q.n[i]+=n[i]*w}
 })
 if(q.skin){
 const {bones,joints,weights}=q.skin,mats=bones.map(([id,ib])=>mul(world[id]||ident(),ib))
 q.m=ident()
 for(let i=0,j=0;i<q.p.length;i+=3,j+=4){
 const x=q.p[i],y=q.p[i+1],z=q.p[i+2],a=q.n[i],b=q.n[i+1],c=q.n[i+2]
 q.p.fill(0,i,i+3);q.n.fill(0,i,i+3)
 for(let k=j;k<j+4;k++)if(weights[k]){
 let m=mats[joints[k]],w=weights[k]
 for(let d=0;d<3;d++){q.p[i+d]+=w*(x*m[d]+y*m[d+4]+z*m[d+8]+m[d+12]);q.n[i+d]+=w*(a*m[d]+b*m[d+4]+c*m[d+8])}
 }
 }
 }
 }
 }
 update()
 const texture=i=>{
 const tex=g.textures[i],img=g.images[tex.extensions?.EXT_texture_webp?.source??tex.source]
 if(img.uri){if(!/^data:image\/(png|jpeg|webp|avif);base64,/i.test(img.uri))throw Error('仅支持内嵌贴图');return img.uri}
 const b=block(img.bufferView)
 return new Blob([new Uint8Array(data,bin+(b.byteOffset||0),b.byteLength)],{type:img.mimeType})
 }
 return {parts,clips,update,texture,box:bounds(parts),g,bytes:data.byteLength}
}
