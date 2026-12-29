// Portable project metadata is exported while the VM is stopped. Never copy raw command records.
export type WorkspaceSidecar={metadata:string;links:string;modes:string}
const reserved=new Set(['.microterm-sbx','.microterm-sbx-alpine','.workspace-meta','.tinyarm-9p-meta'])
function ensure(ok:unknown):asserts ok{if(!ok)throw Error('Invalid workspace metadata')}
function allow(p:string,local:boolean){
 ensure(typeof p==='string'&&p.length<=2048&&p.trim()===p&&!/[\0\r\n\\]/.test(p))
 if(p==='')return true
 const a=p.split('/');ensure(a.length<=64&&a.every(n=>n&&n!=='.'&&n!=='..'&&n.trim()===n&&!/\.icloud$/i.test(n)))
 if(local&&reserved.has(a[0]))return false
 ensure(!a.some(n=>reserved.has(n.normalize('NFC').toLowerCase())||n.startsWith('.mt-write-')))
 return true
}
function entries(s:string){
 ensure(typeof s==='string'&&s.length<=33554432)
 const o=JSON.parse(s);ensure(o&&typeof o==='object'&&!Array.isArray(o))
 return Object.entries(o).sort(([a],[b])=>a<b?-1:a>b?1:0)
}
function resolve(p:string,target:string){
 ensure(typeof target==='string'&&target.length>0&&target.length<=2048&&target.trim()===target&&!/[\0\r\n\\]/.test(target))
 const abs=target.startsWith('/');if(abs)ensure(target==='/workspace'||target.startsWith('/workspace/'))
 const stack=abs?[]:p.split('/').slice(0,-1)
 for(const n of (abs?target.slice(10):target).split('/')){
  if(n===''||n==='.')continue
  if(n==='..'){ensure(stack.length);stack.pop()}else stack.push(n)
 }
 const result=stack.join('/');ensure(allow(result,false));return result
}
export function portableSidecar(input:WorkspaceSidecar,fromDevice:boolean):WorkspaceSidecar{
 const meta:Record<string,unknown>=Object.create(null),links:Record<string,string>=Object.create(null),modes:string[]=[],names=new Map<string,string>()
 function keep(p:string){if(!allow(p,fromDevice))return false;const key=p.normalize('NFC').toLowerCase(),prior=names.get(key);ensure(prior===undefined||prior===p);names.set(key,p);return true}
 for(const [p,obj] of entries(input.metadata)){
  if(!keep(p))continue
  ensure(obj&&typeof obj==='object'&&!Array.isArray(obj));const x=obj as Record<string,any>
  const {uid,gid,mode,createdNs,atimeNs,mtimeNs,ctimeNs}=x
  ensure([uid,gid].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=4294967295)&&Number.isSafeInteger(mode)&&mode>=0&&mode<=4095)
  ensure([createdNs,atimeNs,mtimeNs,ctimeNs].every(n=>typeof n==='string'&&/^[0-9]{1,20}$/.test(n)&&BigInt(n)<=18446744073709551615n))
  meta[p]={uid,gid,mode,createdNs,atimeNs,mtimeNs,ctimeNs}
 }
 for(const [p,target] of entries(input.links)){
  if(!keep(p))continue
  ensure(p&&typeof target==='string');resolve(p,target);links[p]=target
 }
 for(const p of Object.keys(links)){
  let t=resolve(p,links[p]);const seen=new Set([p])
  for(;;){const parts=t.split('/');let hit=false
   for(let i=1;i<=parts.length;i++){const k=parts.slice(0,i).join('/');if(!Object.prototype.hasOwnProperty.call(links,k))continue
    ensure(!seen.has(k)&&seen.size<40);seen.add(k);t=[resolve(k,links[k]),...parts.slice(i)].filter(Boolean).join('/');ensure(allow(t,false));hit=true;break}
   if(!hit)break
  }
 }
 ensure(typeof input.modes==='string'&&input.modes.length<=33554432)
 const lines=input.modes.split('\n');if(lines[lines.length-1]==='')lines.pop()
 for(const line of lines){const m=/^([0-7]{1,4}) (.+)$/.exec(line);ensure(m);if(!keep(m[2]))continue;modes.push(line)}
 return {metadata:JSON.stringify(meta),links:JSON.stringify(links),modes:modes.length?modes.join('\n')+'\n':''}
}
export function workspaceSlot(id:string,epoch:number){
 ensure(/^[a-f0-9]{32}$/.test(id)&&Number.isSafeInteger(epoch)&&epoch>=0&&epoch<=4095);return 'mtws-'+id+'-'+epoch
}
