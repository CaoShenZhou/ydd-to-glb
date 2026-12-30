let items=[],jobs=[],unmatched=[],selected=null,running=false,viewer=null,revision=0
const inputs=type=>items.filter(x=>x.type===type)
const mb=bytes=>(bytes/1048576).toFixed(2)+' MB'
const sleepFrame=()=>new Promise(r=>setTimeout(r,16))
function notify(text){el('message').textContent=text;el('message').hidden=!text}
function working(text){el('progress').hidden=!text;el('progressText').textContent=text}
function resetView(){
 revision++;selected=null;working('')
 viewer?.clear()
 el('empty').hidden=false;el('emptyTitle').textContent='等待模型转换';el('emptyTip').textContent='转换完成后，可在这里查看 3D 模型'
 el('stageHint').hidden=true;el('resultName').textContent='转换结果';el('stats').textContent='暂无可下载的文件'
 el('download').disabled=true
 for(const b of all('nav button'))b.disabled=true
}
function update(){
 for(const type of ['ydd','ytd','yft']){
 const group=inputs(type),has=group.length>0,box=el(type+'Box')
 box.classList.toggle('loaded',has)
 box.querySelector('.remove').hidden=!has
 const text=!has?({ydd:'拖入 .ydd，或一次选中整组文件',ytd:'可选 · 拖入 .ytd 载入材质',yft:'可选 · 优先使用 YDD 内置骨架'})[type]:group.length===1?group[0].file.name+' · '+mb(group[0].file.size):group.length+' 个文件 · '+mb(group.reduce((n,f)=>n+f.file.size,0))
 el(type+'Text').textContent=text;el(type).title=text
 }
 for(const id of ['folder','ydd','ytd','yft','detail','keep','convert'])el(id).disabled=running
 for(const b of all('.remove'))b.disabled=running
 el('reset').disabled=running||!items.length
 el('filename').disabled=running||jobs.length!==1
 el('filename').placeholder=jobs.length>1?'按目录与文件名生成':'自动命名'
 el('convert').innerHTML=icon('transform')+(running?'正在转换…':jobs.length>1?'批量转换 ('+jobs.length+')':'开始转换')
 queue()
}
function queue(){
 const rows=el('rows'),ok=jobs.filter(j=>j.result).length
 el('queue').hidden=jobs.length<2
 el('count').textContent=ok+' / '+jobs.length
 el('zip').disabled=running||!ok
 rows.replaceChildren()
 if(jobs.length<2)return
 for(let job of jobs){
 const row=document.createElement('div'),path=document.createElement('button'),b=document.createElement('b'),sub=document.createElement('small'),status=document.createElement('span'),dl=document.createElement('button')
 row.className='job flex'+(selected===job?' active':'')
 path.className='path';path.disabled=!job.result||running;path.onclick=()=>show(job)
 b.textContent=job.name
 sub.textContent=job.error||job.result?.warnings.join('、')||((job.dir?job.dir+'/':'')+job.d.file.name+' + '+(job.t?.file.name||'未提供 YTD')+(job.f?' + '+job.f.file.name:''))
 sub.title=sub.textContent;path.append(b,sub)
 const warn=job.result?.warnings.length
 status.className='tag '+(job.error||job.blocked?'bad':warn||(!job.t&&!job.result)?'warn':job.result?'done':'')
 status.textContent=job.error?'失败':job.blocked?'配对冲突':job.active?'转换中':warn?'有提示':job.result?mb(job.result.data.byteLength):job.t?'待转换':'无 YTD'
 dl.innerHTML=icon('download');dl.title='下载 '+job.name;dl.disabled=!job.result;dl.onclick=()=>saveGLB(job)
 row.append(path,status,dl);rows.append(row)
 }
}
function refresh(){
 resetView()
 ;({jobs,unmatched}=pairFiles(items))
 el('filename').value=jobs.length===1?jobs[0].name.slice(0,-4):''
 update()
 const messages=[]
 if(jobs.some(j=>j.blocked))messages.push('存在重名或多个候选文件，请把每组文件放入独立目录，再导入父文件夹。')
 if(unmatched.length)messages.push('有 '+unmatched.length+' 个辅助文件尚未匹配，请添加同目录的 YDD。')
 if(jobs.some(j=>!j.t&&!j.blocked))messages.push('未配对 YTD 的模型仅使用内置贴图。')
 notify(messages.join(' '))
}
function importItems(list){
 if(running)return
 if(!list.length){notify('没有找到 YDD、YTD 或 YFT 文件，请先解压模型压缩包。');return}
 const single=!list.some(x=>x.dir)&&new Set(list.map(x=>x.type)).size===list.length
 if(single&&jobs[0]?.result&&list.some(x=>x.type==='ydd'))items=[]
 if(single&&!items.some(x=>x.dir)&&items.length===new Set(items.map(x=>x.type)).size){
 items=items.filter(x=>!list.some(i=>i.type===x.type)).concat(list)
 }else items=list
 refresh()
}
for(const type of ['ydd','ytd','yft']){
 el(type).onclick=()=>{el('files').accept='.ydd,.ytd,.yft';el('files').click()}
 el(type+'Box').querySelector('.remove').onclick=()=>{items=items.filter(x=>x.type!==type);refresh()}
}
el('folder').onclick=()=>el('folders').click()
for(let i of ['files','folders'])el(i).onchange=e=>{
 const list=Array.from(e.target.files,f=>classify(f)).filter(Boolean)
 e.target.value='';importItems(list)
}
el('help').onclick=()=>el('guide').showModal()
el('close').onclick=()=>el('guide').close()
el('reset').onclick=()=>{items=[];refresh()}
let dragTimer
window.ondragover=e=>{
 e.preventDefault();if(running)return
 el('drag').hidden=false;clearTimeout(dragTimer);dragTimer=setTimeout(()=>el('drag').hidden=true,400)
}
window.ondrop=async e=>{
 e.preventDefault();el('drag').hidden=true;if(running)return
 try{importItems(await dropped(e.dataTransfer))}catch{notify('无法读取拖入的目录，请使用「导入文件夹」。')}
}
function save(data,name,type){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}))
 a.download=name;document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function saveGLB(job){
 const name=jobs.length===1&&el('filename').value.trim()?safeName(el('filename').value)+'.glb':job.name
 save(job.result.data,name,'model/gltf-binary')
}
el('filename').oninput=()=>{if(selected)el('resultName').textContent=el('filename').value.trim()?safeName(el('filename').value)+'.glb':selected.name}
el('download').onclick=()=>{if(selected)saveGLB(selected)}
el('zip').onclick=()=>{try{save(zipFiles(jobs.filter(j=>j.result).map(j=>j.result)),'MeshShift.zip')}catch(e){notify(e.message)}}
async function show(job){
 const id=++revision,r=job.result
 selected=job;queue()
 el('download').disabled=false;el('resultName').textContent=job.name
 const stats=[mb(r.data.byteLength),r.triangles.toLocaleString()+' 面',r.textures+' 贴图',r.joints+' 骨骼'].join(' · ')
 el('stats').textContent=stats;el('stats').title=stats
 if(jobs.length===1)notify(r.warnings.join('、'))
 working('载入 3D 预览')
 try{
 viewer??=createPreview()
 await viewer.show(r)
 if(id!==revision)return
 el('empty').hidden=true;el('stageHint').hidden=false
 for(const b of all('nav button'))b.disabled=false
 }catch(e){
 if(id!==revision)return
 console.warn(e);viewer?.clear();$('canvas').hidden=true;el('empty').hidden=false
 el('emptyTitle').textContent='转换完成，可下载 GLB'
 el('emptyTip').textContent='预览不可用，请在支持 WebGL 2 的浏览器中打开'
 el('stageHint').hidden=true;for(const b of all('nav button'))b.disabled=true
 }finally{if(id===revision)working('')}
}
el('detail').onchange=el('keep').onchange=()=>{
 if(jobs.some(j=>j.result)){for(const job of jobs)delete job.result;resetView();update();notify('导出设置已修改，请重新转换。')}
}
el('convert').onclick=async()=>{
 if(running)return
 if(!jobs.length){el('ydd').click();return}
 if(jobs.every(j=>j.blocked)){notify('无法确定文件配对，请按子文件夹导入。');return}
 if(jobs.length===1){
 let name=safeName(el('filename').value.trim()||jobs[0].name)
 el('filename').value=name;jobs[0].name=name+'.glb'
 }
 running=true;resetView();notify('')
 for(let j of jobs){j.error='';j.result=null}
 update()
 let total=0
 try{
 for(let i=0;i<jobs.length;i++){
 const job=jobs[i]
 if(job.blocked)continue
 const report=msg=>working((jobs.length>1?(i+1)+' / '+jobs.length+'　':'')+msg)
 job.active=true;queue();report('读取源文件');await sleepFrame()
 try{
 check(total<768*1024*1024,'本次结果已超过 768 MB，请分批转换')
 const [ydd,ytd,yft]=await Promise.all([job.d.file.arrayBuffer(),job.t?.file.arrayBuffer(),job.f?.file.arrayBuffer()])
 job.result=await convert(ydd,ytd,job.name,report,el('keep').checked,yft,el('detail').checked)
 total+=job.result.data.byteLength
 }catch(e){job.error=e.message||'转换失败'}
 job.active=false
 }
 }finally{running=false;working('');update()}
 const done=jobs.filter(j=>j.result)
 if(done.length)await show(done[0])
 if(!done.length)notify(jobs[0].error||'转换失败，请检查下方队列。')
 else if(done.length<jobs.length)notify('已转换 '+done.length+' 组，其他文件请查看队列提示。ZIP 仅包含成功的结果。')
}
update()
