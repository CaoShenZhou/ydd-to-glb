// Preview is optional. A missing WebGL context must not prevent export.
function createPreview(){
/*RENDER*/
state.bg=[.932,.939,.98];state.gradient=false
function drawAxes(){}
let seq=0
function fit(){
 if(!scene)return
 pan=[0,0,0];az=0;alt=.04;camera()
 const {dim,size}=scene.box,aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight)
 dist=.1
 for(let i=0;i<8;i++){
 const p=dim.map((v,j)=>v*((i&(1<<j))?1:-1)*.5/size)
 const lens=Math.max(Math.abs(dot(p,basis.slice(0,3)))/aspect/.83,Math.abs(dot(p,basis.slice(3,6)))/.82)
 dist=Math.max(dist,dot(p,basis.slice(6))+lens/fov)
 }
 dirty=true
}
function zoom(f){dist=Math.max(.025,Math.min(90,dist*f));dirty=true}
const pointers=new Map()
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onwheel=e=>{e.preventDefault();if(scene)zoom(Math.exp(Math.min(1,Math.max(-1,e.deltaY*(e.deltaMode?.04:.0013)))))}
canvas.ondblclick=fit
canvas.onpointerdown=e=>{if(scene){canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY])}}
canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>pointers.delete(e.pointerId)
canvas.onpointermove=e=>{
 const a=pointers.get(e.pointerId);if(!a||!scene)return
 const b=[e.clientX,e.clientY],dx=b[0]-a[0],dy=b[1]-a[1]
 pointers.set(e.pointerId,b)
 if(pointers.size===2||e.buttons!==1||e.shiftKey){
 const second=[...pointers.values()].find(v=>v!==b)
 if(second)zoom((Math.hypot(...vsub(a,second))||1)/(Math.hypot(...vsub(b,second))||1))
 const k=dist*fov*(second?1:2)/canvas.clientHeight
 pan=pan.map((v,i)=>v+k*(dy*basis[3+i]-dx*basis[i]))
 }else{
 az-=dx*.008;alt=Math.min(Math.PI/2,Math.max(-Math.PI/2,alt+dy*.008))
 }
 dirty=true
}
function toggle(id,pressed){el(id).setAttribute('aria-pressed',String(pressed));dirty=true}
el('fit').onclick=fit
el('wire').onclick=()=>{state.mode=state.mode?0:2;toggle('wire',state.mode===2)}
el('spin').onclick=()=>{state.spin=!state.spin;toggle('spin',state.spin)}
function enlarge(big){
 el('preview').classList.toggle('big',big)
 el('full').title=big?'退出全屏':'全屏预览'
 document.body.style.overflow=big?'hidden':''
 fit()
}
el('full').onclick=()=>enlarge(!el('preview').classList.contains('big'))
document.addEventListener('keydown',e=>{if(e.key==='Escape')enlarge(false)})
new ResizeObserver(fit).observe(canvas)
let last=0
function frame(now){
 if(scene){
 if(state.spin&&!pointers.size){az+=Math.min(.1,(now-last)/1000)*.55;dirty=true}
 if(dirty)render()
 }
 last=now;requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
return {
 clear(){
 seq++;release(scene);scene=null;canvas.hidden=true;state.mode=0;state.spin=false
 toggle('wire',false);toggle('spin',false)
 },
 async show(result){
 const ticket=++seq,prepared=await prepare(readGLB(result.data))
 if(ticket!==seq){release(prepared);return}
 release(scene);scene=prepared;canvas.hidden=false;fit();render()
 }
}
}
