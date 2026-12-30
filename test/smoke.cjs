const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {deflateRawSync,inflateRawSync}=require('node:zlib')
const lib=['glb','inflate','rage','texture','pack','convert','pair'].map(name=>fs.readFileSync('src/'+name+'.js','utf8')).join('\n')
const {convert,readGLB,resource,classify,pairFiles,decodeTexture,zipFiles}=new Function(lib+'\nreturn {convert,readGLB,resource,classify,pairFiles,decodeTexture,zipFiles}')()
const buf=bytes=>Uint8Array.from(bytes).buffer
function pair(...names){return pairFiles(names.map(s=>classify({name:path.basename(s)},s)).filter(Boolean)).jobs}
function validate(result){
 const {parts,g,box}=readGLB(result.data)
 assert(parts.length>0&&box.size>0)
 assert.equal(g.images?.length||0,result.textures)
 assert.equal((g.skins||[]).reduce((n,s)=>n+s.joints.length,0),result.joints)
 for(const part of parts){
  const {idx,p,n,skin,src}=part
  assert(p.every(Number.isFinite)&&n.every(Number.isFinite))
  assert(idx.every(i=>i<p.length/3))
  if(!skin)continue
  assert(p.every((x,i)=>Math.abs(x-src[i])<1e-4))
  const {weights,joints,bones}=skin
  assert(joints.every(i=>i<bones.length))
  for(let j=0;j<weights.length;j+=4){
   const sum=weights.subarray(j,j+4).reduce((a,b)=>a+b,0)
   assert(Math.abs(sum-1)<1e-5)
  }
 }
}
async function run(){
 const [a,b]=pair('a/test.ydd','a/test.yft','a/test.ytd','a/test.ymt','b/Test.YDD','b/other.ytd')
 assert(a.t&&a.f&&!a.blocked&&b.t&&!b.f&&b.name==='Test_2.glb')
 assert(pair('m.ydd','a.ytd','b.ytd')[0].blocked)
 assert.equal(pair('a.ymt').length,0)
 await assert.rejects(()=>resource(new ArrayBuffer(4),'YDD'),/RSC7/)
 const red=decodeTexture({dxt:1,w:4,h:4,data:Uint8Array.of(0,248,0,0,0,0,0,0)},'diffuse')
 assert.deepEqual([...red.rgba.subarray(0,4)],[255,0,0,255])
 for(const file of process.argv.slice(2)){
  const stem=file.replace(/\.ydd$/i,'')
  const read=ext=>fs.existsSync(stem+'.'+ext)?buf(fs.readFileSync(stem+'.'+ext)):null
  const d=read('ydd'),t=read('ytd'),f=read('yft')
  assert(d,'请传入 .ydd 路径')
  const full=await convert(d,t,'model.glb',undefined,true,f)
  validate(full)
  const plain=await convert(d,null,'static.glb',undefined,false)
  validate(plain)
  assert(!plain.joints&&plain.triangles===full.triangles)
  assert(zipFiles([full,plain]).size>full.data.byteLength+plain.data.byteLength)
  if(f&&full.joints){
   // Test YFT fallback on a copy with the drawables' skeleton pointers removed.
   const r=await resource(d,'YDD'),payload=inflateRawSync(new Uint8Array(d,16))
   for(const a of r.list(48))payload.fill(0,a+24,a+32)
   const stripped=buf(Buffer.concat([Buffer.from(d,0,16),deflateRawSync(payload)]))
   const fallback=await convert(stripped,null,'fallback.glb',undefined,true,f)
   validate(fallback);assert(fallback.joints>0)
  }
  console.log(file,full.vertices,full.triangles,full.textures,full.joints,full.warnings)
 }
 console.log('Tests passed')
}
run().catch(e=>{console.error(e);process.exitCode=1})
