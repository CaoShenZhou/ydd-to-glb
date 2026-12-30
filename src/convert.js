function inverse(m){
 const a=m.slice(0,3),b=m.slice(4,7),c=m.slice(8,11),t=m.slice(12,15)
 const u=cross(b,c),v=cross(c,a),w=cross(a,b),d=dot(a,u)
 check(Math.abs(d)>1e-10,'骨骼或网格矩阵不可逆')
 return [u[0]/d,v[0]/d,w[0]/d,0,u[1]/d,v[1]/d,w[1]/d,0,u[2]/d,v[2]/d,w[2]/d,0,-dot(t,u)/d,-dot(t,v)/d,-dot(t,w)/d,1]
}
function transformGeometry(geom,m){
 const im=inverse(m),pos=geom.pos.slice(),normal=geom.norm?.slice()
 for(let i=0;i<pos.length;i+=3){
 for(let k=0;k<3;k++){
 pos[i+k]=m[k]*geom.pos[i]+m[k+4]*geom.pos[i+1]+m[k+8]*geom.pos[i+2]+m[k+12]
 if(normal)normal[i+k]=im[4*k]*geom.norm[i]+im[4*k+1]*geom.norm[i+1]+im[4*k+2]*geom.norm[i+2]
 }
 if(normal){
 const len=Math.hypot(normal[i],normal[i+1],normal[i+2])
 if(len>1e-7)for(let j=0;j<3;j++)normal[i+j]/=len
 else normal[i+1]=1
 }
 }
 return {pos,normal}
}
function meshAttributes(writer,geom,m){
 const {attr}=writer,{pos,normal}=transformGeometry(geom,m)
 const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x)
 for(let i=0;i<pos.length;i++){const k=i%3;min[k]=Math.min(min[k],pos[i]);max[k]=Math.max(max[k],pos[i])}
 const n=normal||normals(pos,geom.faces)
 const a={POSITION:attr(pos,'VEC3',{min,max}),NORMAL:attr(n,'VEC3')}
 if(geom.uv)a.TEXCOORD_0=attr(geom.uv,'VEC2')
 if(geom.color)a.COLOR_0=attr(geom.color,'VEC4',{normalized:true})
 if(geom.skin){
 a.JOINTS_0=attr(geom.skin.joints,'VEC4')
 a.WEIGHTS_0=attr(geom.skin.weights,'VEC4')
 }
 return a
}
function writeSkin(writer,bones,transform){
 const {g,attr}=writer,world=[],joints=[],inverseBind=new Float32Array(bones.length*16)
 const root=g.nodes.push({name:'Armature',matrix:transform,children:[]})-1
 g.scenes[0].nodes.push(root)
 bones.forEach(({parent,...bone},i)=>{
  const parentNode=parent<0?root:joints[parent]
  joints.push(g.nodes.push(bone)-1)
  ;(g.nodes[parentNode].children??=[]).push(joints[i])
  world.push(mul(parent<0?transform:world[parent],trs(bone)))
  inverseBind.set(inverse(world[i]),16*i)
 })
 return (g.skins??=[]).push({name:'Skeleton',skeleton:root,joints,inverseBindMatrices:attr(inverseBind,'MAT4')})-1
}
async function convert(ydd,ytd,name,report=()=>{},keep=true,yft,detail=true){
 report('读取 YDD 网格')
 const model=await resource(ydd,'YDD'),images=new Map(),warnings=new Set()
 let external=null
 if(ytd){
  report('解压 YTD 贴图')
  readDictionary(await resource(ytd,'YTD'),0,images)
 }
 if(yft&&keep&&!model.list(48).some(d=>model.ptr(d+24,true)!==null)){
  const r=await resource(yft,'YFT'),dr=r.ptr(48,true)
  if(dr!==null)external=skeleton(r,r.ptr(dr+24,true))
 }
 const parts=drawables(model,external,keep,images,warnings)
 const writer=glbWriter(),{g,write,attr}=writer,cache=new Map(),skins=new Map(),materials=new Map()
 const box=bounds(parts.map(p=>({p:p.geom.pos,m:ident()})))
 // Map Z up to Y up and -Y forward to +Z, preserving handedness.
 const transform=[1,0,0,0, 0,0,-1,0, 0,1,0,0, 0,box.dim[2]/2-box.center[2],0,1]
 let triangles=0,vertices=0,joints=0,pixelCount=0
 async function texture(label,role){
  if(!label)return null
  const key=textureKey(label),t=images.get(key),id=role+'/'+key
  if(!t){if(ytd||images.size)warnings.add('缺少贴图 '+label);return null}
  if(cache.has(id))return cache.get(id)
  report('处理贴图 · '+t.name)
  await new Promise(resolve=>setTimeout(resolve,0))
  pixelCount+=t.w*t.h
  check(pixelCount<=96*1024*1024,'贴图总像素过多，请关闭材质细节或拆分模型')
  let decoded
  try{decoded=decodeTexture(t,role)}catch(e){warnings.add(t.name+' · '+e.message);return null}
  const png=await makePng(t.w,t.h,decoded.rgba)
  const source=(g.images??=[]).push({bufferView:write(png),mimeType:'image/png',name:t.name+(role==='spec'?'_roughness':'')})-1
  const index=(g.textures??=[]).push({source})-1,hit={index,alpha:decoded.alpha}
  cache.set(id,hit)
  return hit
 }
 async function material(slots){
  const key=JSON.stringify(slots)
  if(materials.has(key))return materials.get(key)
  const mr={metallicFactor:0,roughnessFactor:.78}
  const mat={name:slots.diffuse||'Default',doubleSided:true,pbrMetallicRoughness:mr}
  const color=await texture(slots.diffuse,'diffuse')
  if(color){
   mr.baseColorTexture={index:color.index}
   if(color.alpha){mat.alphaMode='MASK';mat.alphaCutoff=.45}
  }else mr.baseColorFactor=[.56,.58,.64,1]
  if(detail){
   const normal=await texture(slots.normal,'normal'),spec=await texture(slots.spec,'spec')
   if(normal)mat.normalTexture={index:normal.index}
   if(spec){mr.metallicRoughnessTexture={index:spec.index};mr.roughnessFactor=1}
  }
  const index=g.materials.push(mat)-1
  materials.set(key,index)
  return index
 }
 for(const {geom,slots,rig,name:partName} of parts){
  const attributes=meshAttributes(writer,geom,transform)
  const primitive={attributes,indices:attr(geom.faces,'SCALAR'),material:await material(geom.uv?slots:{})}
  const node={name:partName,mesh:g.meshes.push({name:partName,primitives:[primitive]})-1}
  if(geom.skin){
   if(!skins.has(rig)){skins.set(rig,writeSkin(writer,rig,transform));joints+=rig.length}
   node.skin=skins.get(rig)
  }
  g.scenes[0].nodes.push(g.nodes.push(node)-1)
  vertices+=geom.pos.length/3;triangles+=geom.faces.length/3
 }
 if(!cache.size)warnings.add(ytd?'未匹配到贴图，请检查 YTD 是否配套':'已导出无贴图模型，可添加 YTD 后重新转换')
 report('封装 GLB')
 return {name,data:writer.finish(),warnings:[...warnings],triangles,vertices,joints,textures:cache.size}
}
