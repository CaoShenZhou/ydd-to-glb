// Some RSC7 exporters omit the zlib header but retain the Adler-32 trailer.
// Decode through BFINAL to locate the actual end, independent of browser APIs.
function adler32(data){
 let a=1,b=0
 for(let i=0;i<data.length;){
  const end=Math.min(data.length,i+5552)
  while(i<end){a+=data[i++];b+=a}
  a%=65521;b%=65521
 }
 return ((b<<16)|a)>>>0
}

function inflateRSC(data,size,label){
 const out=new Uint8Array(size)
 const fail=reason=>{throw Error(label+' 解压失败：'+reason)}
 let bit=0,written=0
 // DEFLATE transmits each byte least significant bit first.
 function peek(){
  const i=Math.floor(bit/8)
  return (data[i]|data[i+1]<<8|data[i+2]<<16)>>>(bit%8)
 }
 function take(n){
  if(bit+n>data.length*8)fail('压缩数据不完整')
  const value=peek()&((1<<n)-1)
  bit+=n
  return value
 }
 function table(lengths){
  const width=Math.max(...lengths),codes=new Uint16Array(1<<width)
  let code=0
  for(let len=1;len<=width;len++){
   code*=2
   for(let s=0;s<lengths.length;s++){
    if(lengths[s]!==len)continue
    if(code>=1<<len)fail('无效的编码表')
    let reverse=0
    for(let i=0;i<len;i++)reverse=(reverse<<1)|((code>>i)&1)
    for(let k=reverse;k<codes.length;k+=1<<len)codes[k]=(s<<4)|len
    code++
   }
  }
  return codes
 }
 function symbol(codes){
  const entry=codes[peek()&(codes.length-1)],length=entry&15
  if(!length||bit+length>data.length*8)fail('压缩编码无效或文件被截断')
  bit+=length
  return entry>>>4
 }
 function dynamic(){
  const literals=take(5)+257,distances=take(5)+1,n=take(4)+4
  if(literals>286)fail('无效的符号数量')
  const order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]
  const defs=new Uint8Array(19)
  for(let i=0;i<n;i++)defs[order[i]]=take(3)
  const codes=table(defs),lengths=new Uint8Array(literals+distances)
  for(let i=0;i<lengths.length;){
   const v=symbol(codes)
   if(v<16){lengths[i++]=v;continue}
   const count=v===16?take(2)+3:v===17?take(3)+3:take(7)+11
   if((v===16&&!i)||i+count>lengths.length)fail('无效的编码重复次数')
   lengths.fill(v===16?lengths[i-1]:0,i,i+count);i+=count
  }
  if(!lengths[256])fail('缺少数据块结束标记')
  return [table(lengths.subarray(0,literals)),table(lengths.subarray(literals))]
 }
 const lengths=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258]
 let fixed,last
 do{
  last=take(1)
  const mode=take(2)
  if(mode===3)fail('数据块类型不受支持')
  if(mode===0){
   bit=Math.ceil(bit/8)*8
   const n=take(16)
   if((n^take(16))!==65535||bit+8*n>data.length*8)fail('未压缩块长度异常')
   if(written+n>size)fail('数据超过资源声明长度')
   out.set(data.subarray(bit/8,bit/8+n),written)
   written+=n;bit+=8*n
   continue
  }
  if(mode===1&&!fixed){
   const defs=new Uint8Array(288).fill(8).fill(9,144,256).fill(7,256,280)
   fixed=[table(defs),table(new Uint8Array(32).fill(5))]
  }
  const [lit,dist]=mode===1?fixed:dynamic()
  while(true){
   const s=symbol(lit)
   if(s===256)break
   if(written>=size)fail('数据超过资源声明长度')
   if(s<256){out[written++]=s;continue}
   const k=s-257
   if(k>28)fail('无效的匹配长度')
   const count=lengths[k]+take(k<8||k===28?0:(k>>2)-1)
   const d=symbol(dist)
   if(d>29)fail('无效的回溯距离')
   const extra=(d>>1)-1
   const back=d<4?d+1:((2+(d&1))<<extra)+1+take(extra)
   if(back>written||written+count>size)fail('数据超出资源范围')
   for(let j=0;j<count;j++){out[written]=out[written-back];written++}
  }
 }while(!last)
 if(written!==size)fail('预期 '+size+' 字节，实际 '+written+' 字节')
 const end=Math.ceil(bit/8),remaining=data.length-end
 if(remaining===4){
  const trailer=new DataView(data.buffer,data.byteOffset+end,4).getUint32(0,false)
  if(trailer!==adler32(out))fail('尾部校验值不匹配，请重新解压原始 MOD')
 }else if(remaining!==0)fail('压缩流后有 '+remaining+' 字节未知数据')
 return out
}
