function safeName(name){
 return name.normalize('NFC').trim().replace(/\.glb$/i,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^\.+|[ .]+$/g,'').slice(0,120)||'model'
}
function classify(file,path=file.webkitRelativePath||file.name){
 const match=/^(.*)\.(ydd|ytd|yft)$/i.exec(file.name)
 if(!match||file.name.startsWith('.'))return null
 return {file,dir:path.slice(0,path.length-file.name.length).replace(/\/$/,'').normalize('NFC'),base:match[1].normalize('NFC'),type:match[2].toLowerCase()}
}
function pairFiles(items){
 const groups=new Map(),jobs=[],seen=new Set(),unmatched=[]
 for(const item of items){
  if(!groups.has(item.dir))groups.set(item.dir,{ydd:[],ytd:[],yft:[]})
  groups.get(item.dir)[item.type].push(item)
 }
 for(const [dir,{ydd,ytd,yft}] of groups){
  const used=new Set()
  for(const d of ydd){
   const same=x=>x.base.toLowerCase()===d.base.toLowerCase()
   let blocked=ydd.filter(same).length>1
   function match(group){
    const candidates=group.filter(same)
    if(candidates.length>1||(!candidates.length&&group.length>1))blocked=true
    const item=candidates[0]||(group.length===1?group[0]:null)
    if(item)used.add(item)
    return item
   }
   const t=match(ytd),f=match(yft)
   const base=safeName(d.base)
   let name=base,num=1
   while(seen.has(name.toLowerCase()))name=base+'_'+(++num)
   seen.add(name.toLowerCase())
   jobs.push({d,t,f,dir,name:name+'.glb',blocked})
  }
  unmatched.push(...[...ytd,...yft].filter(t=>!used.has(t)))
 }
 return {jobs,unmatched}
}
async function dropped(transfer){
 const queue=Array.from(transfer.items||[],i=>({entry:i.webkitGetAsEntry?.(),file:i.getAsFile()}))
 const output=[]
 async function visit(entry,parent){
 const path=parent+entry.name
 if(entry.isFile){
 if(/\.(ytd|ydd|yft)$/i.test(path))output.push(classify(await new Promise((ok,no)=>entry.file(ok,no)),path))
 }else if(entry.isDirectory){
 const reader=entry.createReader()
 while(true){
 const batch=await new Promise((ok,no)=>reader.readEntries(ok,no))
 if(!batch.length)break
 for(const child of batch)await visit(child,path+'/')
 }
 }
 }
 if(!queue.length)return Array.from(transfer.files,f=>classify(f)).filter(Boolean)
 for(const {entry,file} of queue){
 if(entry)await visit(entry,'')
 else if(file)output.push(classify(file))
 }
 return output.filter(Boolean)
}
