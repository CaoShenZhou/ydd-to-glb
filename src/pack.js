const encoder=new TextEncoder()
const crcTable=Uint32Array.from({length:256},(_,i)=>{
 for(let k=0;k<8;k++)i=(i>>>1)^((i&1)?0xedb88320:0)
 return i
})
function crc32(bytes){
 let crc=-1
 for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255]
 return (crc^-1)>>>0
}
function joinBytes(arr){
 const result=new Uint8Array(arr.reduce((n,b)=>n+b.byteLength,0))
 let i=0
 for(let b of arr){result.set(b,i);i+=b.byteLength}
 return result
}
function pngPart(type,bytes){
 const result=new Uint8Array(12+bytes.length),dv=new DataView(result.buffer)
 dv.setUint32(0,bytes.length);result.set(encoder.encode(type),4);result.set(bytes,8)
 dv.setUint32(8+bytes.length,crc32(result.subarray(4,8+bytes.length)))
 return result
}
async function makePng(w,h,rgba){
 const header=new Uint8Array(13),dv=new DataView(header.buffer)
 dv.setUint32(0,w);dv.setUint32(4,h);header.set([8,6],8)
 const stride=w*4,rows=new Uint8Array((stride+1)*h)
 for(let y=0;y<h;y++){
 const start=y*stride,i=start+y;rows[i]=1
 for(let x=0;x<stride;x++)rows[i+1+x]=rgba[start+x]-(x<4?0:rgba[start+x-4])
 }
 let payload
 if(typeof CompressionStream!=='undefined'){
 const stream=new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))
 payload=new Uint8Array(await new Response(stream).arrayBuffer())
 }else{
 const segments=[Uint8Array.of(120,1)]
 let a=1,b=0
 for(let p=0;p<rows.length;p+=65535){
 const block=rows.subarray(p,p+65535),n=block.length
 segments.push(Uint8Array.of(+(p+n===rows.length),n,n>>8,~n,(~n)>>8),block)
 for(let v of block){a=(a+v)%65521;b=(b+a)%65521}
 }
 segments.push(Uint8Array.of(b>>8,b,a>>8,a));payload=joinBytes(segments)
 }
 return joinBytes([Uint8Array.of(137,80,78,71,13,10,26,10),pngPart('IHDR',header),pngPart('IDAT',payload),pngPart('IEND',new Uint8Array())])
}
function zipFiles(entries){
 const files=[],directory=[],date=new Date(),day=((date.getFullYear()-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate()
 const time=(date.getHours()<<11)|(date.getMinutes()<<5)|(date.getSeconds()>>1)
 let offset=0,dirSize=0
 check(entries.length>0&&entries.length<65535,'无法打包此数量的文件')
 for(const {name,data} of entries){
 const label=encoder.encode(name),body=new Uint8Array(data),crc=crc32(body)
 check(label.length<65535&&body.length<0xffffffff,'文件或名称过大')
 const local=new Uint8Array(30),p=new DataView(local.buffer)
 p.setUint32(0,0x04034b50,true);p.setUint16(4,20,true);p.setUint16(6,0x800,true)
 p.setUint16(10,time,true);p.setUint16(12,day,true);p.setUint32(14,crc,true)
 p.setUint32(18,body.length,true);p.setUint32(22,body.length,true);p.setUint16(26,label.length,true)
 const central=new Uint8Array(46),q=new DataView(central.buffer)
 q.setUint32(0,0x02014b50,true);q.setUint16(4,20,true);central.set(local.subarray(4),6);q.setUint32(42,offset,true)
 files.push(local,label,body);directory.push(central,label)
 offset+=30+label.length+body.length;dirSize+=46+label.length
 check(offset+dirSize+22<0xffffffff,'ZIP 超过 4 GB，请分批导出')
 }
 const end=new Uint8Array(22),dv=new DataView(end.buffer)
 dv.setUint32(0,0x06054b50,true);dv.setUint16(8,entries.length,true);dv.setUint16(10,entries.length,true)
 dv.setUint32(12,dirSize,true);dv.setUint32(16,offset,true)
 return new Blob([...files,...directory,end],{type:'application/zip'})
}
function glbWriter(){
 const g={asset:{version:'2.0',generator:'YDD to GLB'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[]}
 const pieces=[]
 let size=0
 function write(ar,target){
 const v=g.bufferViews.push({buffer:0,byteOffset:size,byteLength:ar.byteLength,target})-1
 pieces.push(new Uint8Array(ar.buffer,ar.byteOffset,ar.byteLength))
 size+=ar.byteLength
 if(size%4){pieces.push(new Uint8Array(4-size%4));size+=4-size%4}
 return v
 }
 function attr(ar,type,options={}){
 const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[type]
 const componentType=ar instanceof Float32Array?5126:ar instanceof Uint8Array?5121:ar instanceof Uint16Array?5123:5125
 const target=type==='MAT4'?undefined:type==='SCALAR'?34963:34962
 const a={bufferView:write(ar,target),type,componentType,count:ar.length/components,...options}
 return g.accessors.push(a)-1
 }
 function finish(){
 g.buffers.push({byteLength:size})
 const json=encoder.encode(JSON.stringify(g)),len=Math.ceil(json.length/4)*4
 const out=new Uint8Array(28+len+size),view=new DataView(out.buffer)
 ;[0x46546c67,2,out.length,len,0x4e4f534a].forEach((v,i)=>view.setUint32(i*4,v,true))
 out.fill(32,20,20+len);out.set(json,20)
 view.setUint32(20+len,size,true);view.setUint32(24+len,0x004e4942,true)
 let at=28+len
 for(const piece of pieces){out.set(piece,at);at+=piece.length}
 return out.buffer
 }
 return {g,write,attr,finish}
}
