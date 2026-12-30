// Check the shipped bundle without any native DecompressionStream.
const fs=require('node:fs'),assert=require('node:assert/strict')
const {deflateSync,deflateRawSync,inflateRawSync,constants}=require('node:zlib')
const code=fs.readFileSync('dist/index.html','utf8').split('<script>')[1].split('</script>')[0]
const {inflateRSC,resource}=new Function('DecompressionStream',code.slice(code.indexOf('function adler32('),code.indexOf('function skeleton('))+';return {inflateRSC,resource}')(undefined)
function compare(payload,raw){
 const actual=inflateRSC(payload,raw.length,'YDD')
 assert(Buffer.from(actual).equals(raw))
}
let state=831
const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state>>>24}
for(const size of [0,1,15,512,1024,32768,65536,131987]){
 const raw=Buffer.alloc(size)
 for(let j=0;j<size;j++)raw[j]=j%37<21?random():j%3
 for(const options of [{level:0},{strategy:constants.Z_FIXED},{level:9},{strategy:constants.Z_HUFFMAN_ONLY}]){
  const payload=deflateSync(raw,options).subarray(2)
  compare(payload,raw)
  compare(payload.subarray(0,-4),raw)
 }
}
const plain=Buffer.from('GTA V'.repeat(9000)),valid=deflateRawSync(plain)
const broken=deflateSync(plain).subarray(2)
broken[broken.length-1]^=1
assert.throws(()=>compare(broken,plain),/校验值/)
assert.throws(()=>compare(valid.subarray(0,-1),plain),/解压失败/)
assert.throws(()=>inflateRSC(valid,100,'YDD'),/解压失败/)
assert.throws(()=>compare(Buffer.concat([valid,Buffer.alloc(2)]),plain),/未知数据/)
async function run(){
 for(const file of process.argv.slice(2)){
  const f=fs.readFileSync(file),kind=file.split('.').pop().toUpperCase()
  const r=await resource(Uint8Array.from(f).buffer,kind)
  const {engine,buffer}=inflateRawSync(f.subarray(16),{info:true})
  assert(buffer.equals(Buffer.from(r.bytes)))
  console.log(kind,'decoded bytes',r.bytes.length,'trailer bytes',f.length-16-engine.bytesWritten)
 }
 console.log('Inflate tests passed')
}
run().catch(e=>{console.error(e);process.exitCode=1})
