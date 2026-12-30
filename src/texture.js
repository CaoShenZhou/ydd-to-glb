function rgb565(v,out,i){
 const r=v>>11,g=(v>>5)&63,b=v&31
 out[i]=(r<<3)|(r>>2);out[i+1]=(g<<2)|(g>>4);out[i+2]=(b<<3)|(b>>2);out[i+3]=255
}
function decodeDXT({data,w,h,dxt},pixels){
 const step=dxt===1?8:16,view=new DataView(data.buffer,data.byteOffset,data.length)
 check([1,2,3,4,5].includes(dxt),'不支持的压缩贴图格式')
 check(data.length>=Math.ceil(w/4)*Math.ceil(h/4)*step,'DXT 数据不完整')
 let offset=0
 const alphas=new Uint8Array(8),cols=new Uint8Array(16)
 for(let y=0;y<h;y+=4)for(let x=0;x<w;x+=4,offset+=step){
 const c=offset+step-8,u=view.getUint16(c,true),v=view.getUint16(c+2,true)
 rgb565(u,cols,0);rgb565(v,cols,4);cols[11]=255;cols[15]=255
 if(u>v||dxt!==1){
 for(let k=0;k<3;k++){cols[8+k]=Math.floor((cols[k]*2+cols[4+k])/3);cols[12+k]=Math.floor((cols[k]+cols[4+k]*2)/3)}
 }else{for(let k=0;k<3;k++)cols[8+k]=(cols[k]+cols[4+k])>>1;cols.fill(0,12)}
 const colorBits=view.getUint32(c+4,true)
 if(dxt>=4){
 alphas[0]=data[offset];alphas[1]=data[offset+1]
 const n=alphas[0]>alphas[1]?7:5
 for(let i=1;i<n;i++)alphas[1+i]=((n-i)*alphas[0]+i*alphas[1])/n
 if(n===5){alphas[6]=0;alphas[7]=255}
 }
 for(let j=0;j<16;j++){
 const xx=x+(j&3),yy=y+(j>>2)
 if(xx>=w||yy>=h)continue
 const p=(yy*w+xx)*4,q=((colorBits>>>(2*j))&3)*4
 let alpha=cols[q+3]
 if(dxt===2||dxt===3)alpha=((data[offset+(j>>1)]>>((j&1)*4))&15)*17
 if(dxt>=4)alpha=alphas[(view.getUint16(offset+2+((3*j)>>3),true)>>((j*3)&7))&7]
 const factor=(dxt===2||dxt===4)&&alpha?255/alpha:1
 pixels[p]=Math.min(255,cols[q]*factor);pixels[p+1]=Math.min(255,cols[q+1]*factor);pixels[p+2]=Math.min(255,cols[q+2]*factor);pixels[p+3]=alpha
 }
 }
}
function readDictionary(r,root,images){
 const {ptr,list,u16,u32,str,bytes}=r
 for(const t of list(root+48)){
  const name=str(ptr(t+40,true)),w=u16(t+80),h=u16(t+82),format=u32(t+88)
  if(!name||images.has(textureKey(name)))continue
  const begin=ptr(t+112,true)
  if(begin===null)continue
  const dxt=(format&0xffffff)===0x545844?(format>>>24)-48:0
  images.set(textureKey(name),{name,w,h,format,dxt,data:bytes.subarray(begin)})
 }
}
function decodeTexture(t,role){
 const {w,h,data,format,dxt}=t
 check(w&&h&&w*h<=16777216,'贴图尺寸异常或超过 1600 万像素')
 const rgba=new Uint8Array(w*h*4)
 if(dxt)decodeDXT(t,rgba)
 else if([21,22,32,33].includes(format)){
  check(data.length>=rgba.length)
  for(let i=0;i<rgba.length;i+=4){
   rgba[i]=data[i+(format<32?2:0)];rgba[i+1]=data[i+1];rgba[i+2]=data[i+(format<32?0:2)]
   rgba[i+3]=format===21||format===32?data[i+3]:255
  }
 }else throw Error('不支持的贴图格式 '+format.toString(16))
 let transparent=0
 for(let i=0;i<rgba.length;i+=4){
  if(role==='normal'){
   // DirectX normal Y to glTF tangent space.
   rgba[i+1]=255-rgba[i+1];rgba[i+3]=255
  }else if(role==='spec'){
   // Legacy specular intensity is only a rough estimate of surface gloss.
   const gloss=(rgba[i]+rgba[i+1]+rgba[i+2])/765
   rgba[i]=255;rgba[i+1]=Math.round(255*(.9-.64*Math.sqrt(gloss)));rgba[i+2]=0;rgba[i+3]=255
  }else if(rgba[i+3]<128)transparent++
 }
 return {rgba,alpha:transparent>0&&transparent<w*h}
}
