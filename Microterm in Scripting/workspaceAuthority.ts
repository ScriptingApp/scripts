// Cooperative, explicit handoff between trusted installations. No clock-based takeover.
export interface WorkspaceFence {local:string; cloud:string; id:string; epoch:number; digest:string; pin:string}
// Python.run has no host-level timeout. Stop accepting requests after an ambiguous result.
let unavailable=false
export async function guardedPython(source:string,q:any){
 if(unavailable)throw Error('WorkspaceUnavailable')
 const ms=q.until-Date.now()
 if(!Number.isSafeInteger(ms)||ms<=0)throw Error('TimeoutError')
 let timer:any
 try{
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{unavailable=true;reject(Error('WorkspaceUnknown'))},ms+500)})
  const r=await Promise.race([Python.run(source,{queryParameters:q}),deadline])
  if(r.exitCode!==0||r.cancelled||r.timedOut)throw Error('WorkspaceUnknown')
  return JSON.parse(r.output)
 }catch(e){unavailable=true;throw Error('WorkspaceUnknown')}
 finally{clearTimeout(timer)}
}
export const authorityCore=String.raw`
import os,json,time,stat,fcntl,hashlib,re,unicodedata
from contextlib import ExitStack
class Gate(Exception):pass
def ensure(v,code='WorkspaceConflict'):
 if not v:raise Gate(code)
def ident(v):return type(v)==str and re.fullmatch('[a-f0-9]{32}',v)
def hashok(v):return type(v)==str and re.fullmatch('[a-f0-9]{64}',v)
def pack(v):return json.dumps(v,sort_keys=True,ensure_ascii=True,separators=(',',':')).encode()
def digest(v):return hashlib.sha256(v).hexdigest()
def pinof(s):return '%d:%d:%s'%(s.st_dev,s.st_ino,getattr(s,'st_birthtime_ns',s.st_birthtime))
RO=os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK|os.O_CLOEXEC
DIR=RO|os.O_DIRECTORY
def clock():ensure(time.time()*1000<until,'TimeoutError')
def keep(fd):stack.callback(os.close,fd);return fd
def child(d,n,create=False):
 ensure(n and n not in ('.','..') and '/' not in n)
 if create:
  try:os.mkdir(n,0o700,dir_fd=d)
  except FileExistsError:pass
 return keep(os.open(n,DIR,dir_fd=d))
def trusted(p,create=False):
 base,sep,tail=p.partition('/Documents/');ensure(sep and tail and p.startswith('/private/var/mobile/') and os.path.normpath(p)==p)
 base+='/Documents';ensure(os.path.realpath(base)==base)
 d=keep(os.open(base,DIR))
 for n in tail.split('/'):d=child(d,n,create)
 return d
def text(d,n):
 fd=os.open(n,RO,dir_fd=d)
 try:
  s=os.fstat(fd);ensure(stat.S_ISREG(s.st_mode) and s.st_nlink==1 and s.st_size<=4096)
  b=os.read(fd,4097);ensure(len(b)==s.st_size);return b
 finally:os.close(fd)
def maybe(d,n):
 try:return text(d,n)
 except FileNotFoundError:return None
def once(d,n,b):
 clock();ensure(len(b)<=4096);tmp='.stage-'+os.urandom(16).hex()
 fd=os.open(tmp,os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_WRONLY,0o600,dir_fd=d)
 try:ensure(os.write(fd,b)==len(b));os.fsync(fd)
 finally:os.close(fd)
 ensure(text(d,tmp)==b and maybe(d,n) is None);clock()
 os.rename(tmp,n,src_dir_fd=d,dst_dir_fd=d)
 ensure(text(d,n)==b)
 try:os.fsync(d)
 except OSError as err:
  if err.errno not in (22,45):raise
def device(d):
 who=text(d,'station').decode();ensure(ident(who));return who
def lock(d):
 f=keep(os.open('station',RO,dir_fd=d));fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB);return device(d)
def mark(k):return '%010d.json'%k
def head(j):
 names=sorted(n for n in os.listdir(j) if not re.fullmatch('[.]stage-[a-f0-9]{32}',n));ensure(0<len(names)<=4096 and names==[mark(i) for i in range(len(names))],'IncompleteHistory')
 k=len(names)-1;b=text(j,names[-1]);g=json.loads(b)
 ensure(g['version']==1 and g['epoch']==k and ident(g['to']) and g['id']==wid and hashok(g['tree']) and hashok(g['prev']) and pack(g)==b)
 return g,digest(b)
def anchors(v,j,k):
 for name in os.listdir(v):
  if re.fullmatch('[.]stage-[a-f0-9]{32}',name):continue
  ensure(re.fullmatch('(sent|own)-[0-9]{10}[.]json',name),'CorruptLocalHistory')
  idx=int(name.split('-')[1][:-5]);ensure(idx<=k,'StaleHistory');prior=text(v,name)
  if name.startswith('own-'):ensure(digest(text(j,mark(idx)))==json.loads(prior)[0],'HistoryFork')
  elif idx<k:ensure(text(j,mark(idx+1))==prior,'HistoryFork')
def openSet(x):
 global wid
 wid=x['id'];ensure(ident(wid));local=trusted(x['local']);who=lock(local);vault=child(local,wid,True)
 project=child(trusted(x['cloud']),wid);ensure(set(os.listdir(project))=={'files','history','portable'},'WorkspaceNotReady')
 files=child(project,'files');journal=child(project,'history');meta=child(project,'portable')
 return who,vault,files,journal,meta
def witness(x):
 global stack,until
 stack=ExitStack();until=x['until'];clock()
 try:
  f=x['fence'];who,vault,files,journal,meta=openSet(f);g,h=head(journal)
  ensure(x['root'] in (f['cloud']+'/'+wid+'/files',f['cloud']+'/'+wid+'/portable') and pinof(os.fstat(files))==f['pin'],'RootChanged')
  ensure(g['to']==who and g['epoch']==f['epoch'] and h==f['digest'],'WorkspaceTransferred')
  anchors(vault,journal,g['epoch'])
  ensure(maybe(vault,'sent-'+mark(g['epoch'])) is None,'WorkspaceTransferred')
  ensure(text(vault,'own-'+mark(g['epoch']))==pack([h,f['pin']]),'WorkspaceNotAccepted')
  return stack
 except BaseException:stack.close();raise
`
const program=authorityCore+String.raw`
def snapshot(files,meta):
 def scan():
  out=hashlib.sha256();counts=[0,0,0];rootDev=os.fstat(files).st_dev
  def visit(d,base,depth):
   clock();ensure(depth<=64);stamp=os.fstat(d).st_mtime_ns;names=sorted(os.listdir(d));seen=set()
   for n in names:
    clock();key=unicodedata.normalize('NFC',n).casefold();p=base+'/'+n
    ensure(key not in seen and n==n.strip() and '\\' not in n and len(p.encode())<=2100 and not key.endswith('.icloud'),'WorkspaceNotReady');seen.add(key)
    ensure(key not in ('.microterm-sbx','.microterm-sbx-alpine','.workspace-meta','.tinyarm-9p-meta') and not key.startswith('.mt-write-'),'ReservedName')
    if base=='portable':ensure(n in ('metadata.json','symlinks.json','workspace-mode-v1.txt'),'UnexpectedMetadata')
    pre=os.stat(n,dir_fd=d,follow_symlinks=False);ensure(pre.st_dev==rootDev)
    folder=stat.S_ISDIR(pre.st_mode);ensure(folder and base!='portable' or stat.S_ISREG(pre.st_mode) and pre.st_nlink==1,'UnsafeEntry')
    fd=os.open(n,DIR if folder else RO,dir_fd=d)
    try:
     st=os.fstat(fd);ensure(pinof(pre)==pinof(st));counts[0]+=1;ensure(counts[0]<=200000,'WorkspaceTooLarge')
     if folder:
      counts[1]+=1;out.update(pack(['d',p]));visit(fd,p,depth+1)
     else:
      h=hashlib.sha256();size=0
      while True:
       clock();b=os.read(fd,262144)
       if not b:break
       h.update(b);size+=len(b)
      counts[2]+=size;ensure(size==st.st_size);out.update(pack(['f',p,size,h.hexdigest()]))
     after=os.stat(n,dir_fd=d,follow_symlinks=False);ensure(pinof(st)==pinof(after) and st.st_mtime_ns==after.st_mtime_ns and st.st_ctime_ns==after.st_ctime_ns)
    finally:os.close(fd)
   ensure(stamp==os.fstat(d).st_mtime_ns and names==sorted(os.listdir(d)))
  visit(files,'files',0);visit(meta,'portable',0);return out.hexdigest(),counts
 first=scan();ensure(first==scan(),'WorkspaceChanged');return first
def result(g,h,pin):return dict(id=wid,epoch=g['epoch'],digest=h,pin=pin,counts=g['counts'])
def verifyChain(j,k):
 prev='0'*64
 for i in range(k+1):
  clock();raw=text(j,mark(i));m=json.loads(raw);ensure(m['version']==1 and m['id']==wid and m['epoch']==i and m['prev']==prev and ident(m['to']) and hashok(m['tree']) and raw==pack(m),'IncompleteHistory');prev=digest(raw)
 return prev
def main(x):
 global until,wid
 until=x['until'];clock();op=x['op'];wid=x.get('id','');base=trusted(x['local'],op=='station')
 if op=='station':
  if maybe(base,'station') is None:once(base,'station',os.urandom(16).hex().encode())
  return dict(station=device(base))
 if op=='create':
  who=lock(base);wid=os.urandom(16).hex();cloud=trusted(x['cloud'],True);os.mkdir(wid,0o700,dir_fd=cloud);pr=child(cloud,wid)
  os.mkdir(wid,0o700,dir_fd=base);v=child(base,wid);files=child(pr,'files',True);meta=child(pr,'portable',True);j=child(pr,'history',True)
  tree,counts=snapshot(files,meta);g=dict(version=1,id=wid,epoch=0,prev='0'*64,to=who,tree=tree,counts=counts);b=pack(g);h=digest(b);pin=pinof(os.fstat(files))
  once(j,mark(0),b);once(v,'own-'+mark(0),pack([h,pin]));return result(g,h,pin)
 who,v,files,j,meta=openSet(x);g,h=head(j);k=g['epoch'];pin=pinof(os.fstat(files));ensure(verifyChain(j,k)==h)
 anchors(v,j,k)
 if op=='inspect':return dict(id=wid,epoch=k,digest=h,forMe=g['to']==who,counts=g['counts'],pending=maybe(v,'sent-'+mark(k)) is not None,accepted=maybe(v,'own-'+mark(k)) is not None)
 if op=='resume' and k>x['epoch']:
  i=x['epoch'];prior=maybe(v,'sent-'+mark(i));ensure(prior and text(j,mark(i+1))==prior,'HistoryFork');sentTo=json.loads(prior)
  ensure(sentTo['to']==x['to'] and sentTo['prev']==x['digest'],'WrongRecipient')
  return result(sentTo,digest(prior),pin)
 ensure(k==x['epoch'] and h==x['digest'] and g['to']==who,'WrongRecipient')
 own='own-'+mark(k);sent='sent-'+mark(k);proof=pack([h,pin]);pending=maybe(v,sent)
 if op=='recoverImport':
  ensure(pending is None and k>0 and maybe(v,own)==proof,'WrongRecipient')
  tree,counts=snapshot(files,meta);ensure(g['tree']==tree and g['counts']==counts and head(j)[1]==h,'WorkspaceNotReady')
  return result(g,h,pin)
 if op=='accept':
  ensure(pending is None and maybe(v,own) is None,'AlreadyHandled')
  ensure(not any(int(n.split('-')[1].split('.')[0])>=k for n in os.listdir(v) if n.startswith(('sent-','own-'))),'StaleHistory')
  tree,counts=snapshot(files,meta);ensure(g['tree']==tree and g['counts']==counts,'WorkspaceNotReady');ensure(head(j)[1]==h)
  once(v,own,proof);return result(g,h,pin)
 ensure(text(v,own)==proof and pin==x['pin'],'RootChanged')
 if op=='resume':
  ensure(pending is not None);g2=json.loads(pending);ensure(g2['prev']==h and g2['epoch']==k+1 and g2['id']==wid and g2['to']==x['to'])
  ensure(snapshot(files,meta)[0]==g2['tree'],'WorkspaceChanged');once(j,mark(k+1),pending);return result(g2,digest(pending),pin)
 ensure(op=='send' and pending is None and ident(x['to']) and x['to']!=who and k<4095,'BadTransfer')
 tree,counts=snapshot(files,meta);ensure(head(j)[1]==h);new=dict(version=1,id=wid,epoch=k+1,prev=h,to=x['to'],tree=tree,counts=counts);b=pack(new)
 # First fence the sender durably. Failure after this point is pending, never automatic reacquisition.
 once(v,sent,b);once(j,mark(k+1),b);return result(new,digest(b),pin)
try:
 with ExitStack() as stack:ans=main(json.loads(os.environ['SCRIPTING_QUERY_PARAMETERS']))
except Gate as e:ans=dict(error=str(e))
except BlockingIOError:ans=dict(error='WorkspaceBusy')
except FileNotFoundError:ans=dict(error='WorkspaceNotReady')
except Exception:ans=dict(error='WorkspaceConflict')
print(json.dumps(ans,separators=(',',':')))
`
export function workspaceAuthority(local:string,cloud:string){
 const canonical=(s:string)=>(s.startsWith('/var/')?'/private'+s:s).replace(/\/{2,}/g,'/').replace(/\/$/,'')
 local=canonical(local);cloud=canonical(cloud)
 if(!local.startsWith(canonical(FileManager.appGroupDocumentsDirectory)+'/')||!FileManager.isiCloudEnabled||!cloud.startsWith(canonical(FileManager.iCloudDocumentsDirectory)+'/'))throw Error('WorkspaceLocation')
 async function invoke(op:string,data:any={}){
  const v=await guardedPython(program,{...data,op,local,cloud,until:Date.now()+90000});if(v.error)throw Error(v.error);return v
 }
 const bind=(v:any):WorkspaceFence=>({local,cloud,id:v.id,epoch:v.epoch,digest:v.digest,pin:v.pin})
 return {station:async()=>String((await invoke('station')).station),create:async()=>bind(await invoke('create')),inspect:(id:string)=>invoke('inspect',{id}),
  send:(f:WorkspaceFence,to:string)=>invoke('send',{...f,to}),resume:(f:WorkspaceFence,to:string)=>invoke('resume',{...f,to}),
  recoverImport:async(id:string,epoch:number,digest:string)=>bind(await invoke('recoverImport',{id,epoch,digest})),
  accept:async(id:string,epoch:number,digest:string)=>bind(await invoke('accept',{id,epoch,digest}))}
}
