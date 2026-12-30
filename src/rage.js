// RAGE PC Legacy resource reader. Pointers are virtual, not file offsets.
function check(ok,message='资源数据不完整或偏移越界'){if(!ok)throw Error(message)}
const textureKey=s=>s.trim().replace(/\.(dds|png|tga)$/i,'').toLowerCase()
function pageBytes(f){
 const groups=[[27,1],[26,1],[25,1],[24,1],[17,127],[11,63],[7,15],[5,3],[4,1]]
 return (512<<(f&15))*groups.reduce((n,[shift,mask],k)=>n+((f>>>shift)&mask)*2**k,0)
}
async function resource(ab,type){
 const v=new DataView(ab)
 check(ab.byteLength>16&&v.getUint32(0,true)===0x37435352,type+' 不是有效的 RSC7 文件')
 const version=v.getUint32(4,true)
 check(version===({YDD:165,YTD:13,YFT:162})[type],type+' 版本 '+version+' 暂不支持，请使用 GTA V 传统版资源')
 const sys=pageBytes(v.getUint32(8,true)),gpu=pageBytes(v.getUint32(12,true)),total=sys+gpu
 check(sys>=64&&total<=384*1024*1024,'资源大小异常或解压后超过 384 MB')
 const bytes=inflateRSC(new Uint8Array(ab,16),total,type)
 const d=new DataView(bytes.buffer)
 const range=(i,n)=>{check(i>=0&&n>=0&&i+n<=total);return i}
 const u8=i=>d.getUint8(range(i,1)),u16=i=>d.getUint16(range(i,2),true),u32=i=>d.getUint32(range(i,4),true)
 function float(i){const x=d.getFloat32(range(i,4),true);check(Number.isFinite(x)&&Math.abs(x)<1e10,'无效的浮点数');return x}
 function ptr(i,optional=false){
  const x=u32(i),s=x>>>28,a=x&0xfffffff
  if(!x&&optional)return null
  check(u32(i+4)===0&&((s===5&&a<sys)||(s===6&&a<gpu)),type+' 资源指针无效')
  return s===6?sys+a:a
 }
 function list(i){
  const count=u16(i+8)
  if(!count)return []
  check(count<=8192,'资源列表异常')
  const base=range(ptr(i),8*count)
  return Array.from({length:count},(_,j)=>ptr(base+j*8,true)).filter(x=>x!==null)
 }
 function str(i){
  if(i===null)return ''
  let end=i
  while(end<total&&end<i+512&&bytes[end])end++
  return new TextDecoder().decode(bytes.subarray(i,end))
 }
 return {bytes,u8,u16,u32,float,ptr,list,str,range}
}
function skeleton(r,sk){
 if(sk===null)return null
 const {ptr,u16,float,str,range}=r,n=u16(sk+94)
 if(!n)return null
 check(n<=2048,'骨骼数量异常')
 const base=range(ptr(sk+32),80*n)
 return Array.from({length:n},(_,i)=>{
  const b=base+80*i,parent=u16(b+50),vec=(o,k)=>Array.from({length:k},(_,j)=>float(b+o+4*j))
  check(parent===65535||parent<i,'不支持的骨骼层级')
  const rotation=vec(0,4)
  check(Math.hypot(...rotation)>1e-6,'无效的骨骼旋转')
  return {parent:parent===65535?-1:parent,name:str(ptr(b+56,true))||'Bone_'+i,extras:{boneTag:u16(b+68)},
   translation:vec(16,3),rotation:unit(rotation),scale:vec(32,3)}
 })
}
function shaderTextures(r,shader){
 const {ptr,u8,u16,u32,str}=r,slots={}
 const base=ptr(shader,true),n=u8(shader+16)
 if(base===null)return slots
 for(let j=0;j<n;j++){
  const entry=base+j*16
  if(u8(entry)!==0)continue
  const ref=ptr(entry+8,true)
  if(ref===null)continue
  const name=str(ptr(ref+40,true)),hash=u32(base+u16(shader+20)+j*4)
  if(!name)continue
  if(hash===0xf1fe2b71)slots.diffuse=name
  else if(hash===0x46b7c64f||/(_nor+r?mal|_bump|_n$)/i.test(name))slots.normal=name
  else if(hash===0x608799c6||/spec/i.test(name))slots.spec=name
  else if(!slots.diffuse&&/diff|albedo|basecolor/i.test(name))slots.diffuse=name
 }
 return slots
}
function half(x){
 const e=x>>10&31,m=x&1023
 check(e!==31,'无效的半精度数')
 return (x&32768?-1:1)*(e?1+m/1024:m/1024)*2**((e||1)-15)
}
function geometry(r,g,rig,budget){
 const {u8,u16,u32,ptr,float,range}=r
 const vb=ptr(g+24),ib=ptr(g+56),decl=ptr(vb+48),mask=u32(decl),stride=u16(vb+8)
 const n=u16(g+96)||u32(vb+24),count=u32(g+88)||u32(ib+8)
 check(n>0&&n<=65535&&count>0&&count%3===0&&count<=u32(ib+8),'网格顶点或三角形数量异常')
 budget.left-=n*80+count*2
 check(budget.left>=0,'网格数据过大，请分批转换')
 const data=range(ptr(vb+16,true)??ptr(vb+32),stride*n),indices=range(ptr(ib+16),count*2)
 const offsets=[],types=[],sizes=[2,4,4,8,8,8,12,16,4,4,4,4,4,2,2,4]
 let length=0
 for(let k=0;k<16;k++)if(mask&(1<<k)){
  offsets[k]=length
  types[k]=(u8(decl+8+(k>>1))>>((k%2)*4))&15
  length+=sizes[types[k]]
 }
 check(length===stride&&types[0]===6,'不支持的顶点布局')
 const pos=new Float32Array(n*3),norm=mask&8?new Float32Array(n*3):null,uv=mask&64?new Float32Array(n*2):null
 const faces=new Uint16Array(count)
 for(let i=0;i<count;i++){const idx=u16(indices+2*i);check(idx<n,'三角面索引越界');faces[i]=idx}
 const weighted=(mask&6)===6,skin=rig&&weighted?{joints:new Uint16Array(n*4),weights:new Float32Array(n*4)}:null
 const boneCount=u16(g+114),palette=boneCount?range(ptr(g+104),boneCount*2):null
 if(skin)check(sizes[types[1]]===4&&sizes[types[2]]===4,'不支持的蒙皮数据格式')
 if(uv)check([1,5].includes(types[6]),'不支持的 UV 格式')
 if(norm)check([6,7,10].includes(types[3]),'不支持的顶点法线格式')
 for(let i=0;i<n;i++){
  const b=data+i*stride
  for(let k=0;k<3;k++){
   pos[3*i+k]=float(b+4*k)
   if(norm)norm[3*i+k]=types[3]===10?r.bytes[b+offsets[3]+k]<<24>>24:float(b+offsets[3]+4*k)
  }
  if(uv)for(let k=0;k<2;k++)uv[2*i+k]=types[6]===1?half(u16(b+offsets[6]+2*k)):float(b+offsets[6]+4*k)
  if(skin){
   let used=0,total=0
   for(let k=0;k<4;k++){
    const w=u8(b+offsets[1]+k)
    if(!w)continue
    const j=u8(b+offsets[2]+k)
    check(!boneCount||j<boneCount,'蒙皮索引超过局部骨骼表')
    const id=boneCount?u16(palette+2*j):j
    check(id<rig.length,'蒙皮与骨架不匹配，请更换 YFT 或关闭蒙皮')
    let q=0
    while(q<used&&skin.joints[i*4+q]!==id)q++
    if(q===used)used++
    skin.joints[i*4+q]=id;skin.weights[i*4+q]+=w;total+=w
   }
   if(!total)skin.weights[i*4]=1
   else for(let k=0;k<used;k++)skin.weights[i*4+k]/=total
  }
 }
 return {pos,norm,uv,faces,skin,weighted}
}
function drawables(r,external,keep,images,warnings){
 const {ptr,list,u16}=r,draws=list(48),parts=[],budget={left:192*1024*1024}
 const rigs=new Map()
 if(keep)for(const dr of draws){
  const sk=ptr(dr+24,true)
  if(sk!==null&&!rigs.has(sk))rigs.set(sk,skeleton(r,sk))
 }
 const shared=[...rigs.values()].find(Boolean)||external
 for(const [di,dr] of draws.entries()){
  const group=ptr(dr+16,true),rig=keep?(rigs.get(ptr(dr+24,true))||shared):null
  const shaders=group===null?[]:list(group+16).map(sh=>shaderTextures(r,sh))
  const embedded=group===null?null:ptr(group+8,true)
  if(embedded!==null)readDictionary(r,embedded,images)
  let models=[]
  for(let k=0;k<4&&!models.length;k++){
   const lod=ptr(dr+80+8*k,true)
   if(lod!==null)models=list(lod)
  }
  for(const mo of models){
   const mapping=ptr(mo+32,true)
   for(const [j,g] of list(mo+8).entries()){
    const slots=shaders[mapping===null?0:u16(mapping+2*j)]||{}
    const geom=geometry(r,g,rig,budget)
    if(geom.weighted&&keep&&!rig)warnings.add('未找到骨架，已导出静态网格。可添加配套 YFT')
    const name=(slots.diffuse?.split(/_diff/i)[0]||'Part_'+(di+1))+'_'+(parts.length+1)
    parts.push({name,geom,slots,rig})
   }
  }
 }
 check(parts.length,'未找到可以转换的 YDD 网格')
 return parts
}
