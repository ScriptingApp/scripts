// One short interpreter turn per operation. Untrusted text is data, never source.
// Root and identity are supplied by the host, not by the Worker.
import {authorityCore,guardedPython,type WorkspaceFence} from './workspaceAuthority'
const program=String.raw`
import os,stat,json,base64,errno,time,unicodedata
class Fault(Exception):pass
def need(ok,reason='NotAllowedError'):
 if not ok:raise Fault(reason)
def part(n):
 need(type(n)==str and n not in ('','.','..') and len(n.encode())<=255)
 need(not any(c in n for c in ('/','\\','\0')) and n==n.strip())
 key=unicodedata.normalize('NFC',n).casefold()
 need(key not in ('.microterm-sbx','.microterm-sbx-alpine','.workspace-meta','.tinyarm-9p-meta') and not key.endswith('.icloud'))
 return key
def path(p):
 need(type(p)==str and len(p.encode())<=2048)
 a=p.split('/') if p else [];need(len(a)<=64)
 for n in a:part(n)
 return a
def tag(s):return '%d:%d:%s'%(s.st_dev,s.st_ino,getattr(s,'st_birthtime_ns',s.st_birthtime))
def check(s):
 if stat.S_ISDIR(s.st_mode):return 'directory'
 need(stat.S_ISREG(s.st_mode) and s.st_nlink==1);return 'file'
def info(s):return dict(kind=check(s),id=tag(s),size=s.st_size,mtime=str(s.st_mtime_ns))
def run(env):
 q=env['request'];op=q['op'];p=path(q['path']);root=env['root'];fds=[]
 need(time.time()*1000<env['until'],'TimeoutError')
 need(root.startswith('/private/var/mobile/') and os.path.normpath(root)==root)
 flags=os.O_NOFOLLOW|os.O_CLOEXEC|os.O_NONBLOCK
 def hold(fd):fds.append(fd);return fd
 def entry(d,n):
  try:s=os.stat(n,dir_fd=d,follow_symlinks=False)
  except FileNotFoundError:return None
  check(s);need(s.st_dev==device and n in os.listdir(d));return s
 def walk(a):
  d=top
  for n in a:
   s=entry(d,n);need(s is not None,'NotFoundError');need(check(s)=='directory','TypeMismatchError')
   d=hold(os.open(n,flags|os.O_DIRECTORY,dir_fd=d));need(tag(os.fstat(d))==tag(s),'InvalidStateError')
  return d
 def absent(d,n):
  key=part(n);need(not any(unicodedata.normalize('NFC',x).casefold()==key for x in os.listdir(d)),'InvalidModificationError')
 def live(d):
  # Recheck identity and parent links before mutation. Never follow a guest link.
  need(tag(os.stat(root,follow_symlinks=False))==rootID,'InvalidStateError')
  need(tag(os.fstat(walk(p[:-1])))==tag(os.fstat(d)),'InvalidStateError')
  if s:
   now=os.stat(n,dir_fd=d,follow_symlinks=False);need(tag(now)==tag(s) and check(now)==check(s),'InvalidStateError')
   if 'expectedMtime' in q:need(q['expectedMtime']==str(now.st_mtime_ns),'InvalidStateError')
  timely()
 def timely():need(time.time()*1000<env['until'],'TimeoutError')
 def number(x,limit):need(type(x)==int and 0<=x<=limit);return x
 try:
  base,sep,tail=root.partition('/Documents/')
  need(sep and tail and os.path.realpath(base+'/Documents')==base+'/Documents')
  top=hold(os.open(base+'/Documents',flags|os.O_DIRECTORY))
  for n in tail.split('/'):
   top=hold(os.open(n,flags|os.O_DIRECTORY,dir_fd=top))
  s=os.fstat(top);device=s.st_dev;rootID=tag(s)
  if not env['pin']:
   need(op=='stat' and not p);return info(s)
  need(rootID==env['pin'],'InvalidStateError')
  if op=='list':
   d=walk(p);names=sorted(os.listdir(d));need(len(names)<=50000,'QuotaExceededError')
   start=number(q.get('start',0),len(names));stamp=str(os.fstat(d).st_mtime_ns)
   if start:need(q.get('stamp')==stamp,'InvalidStateError')
   page=[];seen=set()
   for n in names:
    key=part(n);need(key not in seen,'InvalidStateError');seen.add(key)
   for n in names[start:start+32]:
    st=os.stat(n,dir_fd=d,follow_symlinks=False);need(st.st_dev==device);page.append([n,info(st)])
   need(str(os.fstat(d).st_mtime_ns)==stamp,'InvalidStateError')
   return dict(entries=page,stamp=stamp,more=start+len(page)<len(names))
  if not p:need(op=='stat');return info(s)
  d=walk(p[:-1]);n=p[-1];s=entry(d,n)
  if op in ('file','directory'):
   if s is not None and q.get('exclusive'):raise Fault('InvalidModificationError')
   if s is None:
    need(q.get('create') is True,'NotFoundError');absent(d,n);live(d)
    if op=='directory':os.mkdir(n,0o700,dir_fd=d);s=entry(d,n)
    else:s=os.fstat(hold(os.open(n,flags|os.O_RDWR|os.O_CREAT|os.O_EXCL,0o600,dir_fd=d)))
   need(s and check(s)==op,'TypeMismatchError');return info(s)
  need(s is not None,'NotFoundError')
  if op=='stat' and 'id' not in q:return info(s)
  need(tag(s)==q.get('id'),'InvalidStateError')
  if 'expectedMtime' in q:need(q['expectedMtime']==str(s.st_mtime_ns),'InvalidStateError')
  if op=='stat':return info(s)
  if op=='rename':
   to=path(q['to']);need(to and to[:len(p)]!=p);dst=walk(to[:-1]);dest=entry(dst,to[-1]);live(d)
   if dest is None:absent(dst,to[-1]);need(q.get('target') is None,'InvalidStateError')
   else:need(check(dest)==check(s) and tag(dest)==q.get('target') and str(dest.st_mtime_ns)==q.get('version'),'InvalidStateError')
   need(tag(os.fstat(walk(to[:-1])))==tag(os.fstat(dst)),'InvalidStateError')
   current=entry(dst,to[-1]);need((not current and not dest) or (current and dest and tag(current)==tag(dest) and current.st_mtime_ns==dest.st_mtime_ns),'InvalidStateError')
   live(d);timely();os.rename(n,to[-1],src_dir_fd=d,dst_dir_fd=dst);return info(s)
  if op=='remove':
   live(d);(os.rmdir if check(s)=='directory' else os.unlink)(n,dir_fd=d);return {}
  need(check(s)=='file','TypeMismatchError');need(op in ('read','write','truncate','flush'))
  fd=hold(os.open(n,flags|(os.O_RDONLY if op=='read' else os.O_RDWR),dir_fd=d))
  st=os.fstat(fd);need(check(st)=='file' and tag(st)==tag(s),'InvalidStateError')
  if 'expectedMtime' in q:need(q['expectedMtime']==str(st.st_mtime_ns),'InvalidStateError')
  at=number(q.get('at',0),2**40);size=number(q.get('size',0),32768);need(at+size<=2**40)
  if op=='read':
   data=os.pread(fd,size,at);need(len(data)==min(size,max(0,st.st_size-at)),'InvalidStateError')
   return dict(data=base64.b64encode(data).decode(),size=len(data))
  live(d)
  if op=='write':
   data=base64.b64decode(q['data'],validate=True);need(0<len(data)==size);offset=0
   while offset<size:
    timely();count=os.pwrite(fd,data[offset:],at+offset);need(count>0,'IOError');offset+=count
  elif op=='truncate':os.ftruncate(fd,at)
  else:os.fsync(fd)
  return info(os.fstat(fd))
 finally:
  for fd in reversed(fds):os.close(fd)
try:
 x=json.loads(os.environ['SCRIPTING_QUERY_PARAMETERS'])
 if x.get('fence'):
  with witness(x):result=run(x)
 else:result=run(x)
except Gate as e:result={'error':'InvalidStateError'}
except Fault as e:result={'error':str(e)}
except OSError as e:result={'error':{errno.ENOENT:'NotFoundError',errno.EEXIST:'InvalidModificationError',errno.ENOTEMPTY:'InvalidModificationError',errno.ENOSPC:'QuotaExceededError',errno.ELOOP:'NotAllowedError',errno.ENOTDIR:'TypeMismatchError',errno.EPERM:'NotAllowedError',errno.EACCES:'NotAllowedError'}.get(e.errno,'IOError')}
except Exception:result={'error':'NotAllowedError'}
print(json.dumps(result,separators=(',',':')))
`
export async function sharedIO(f:WorkspaceFence){
 return nativeIO(f.cloud+'/'+f.id+'/files',f.pin,{...f})
}
export async function portableIO(f:WorkspaceFence){
 return nativeIO(f.cloud+'/'+f.id+'/portable',undefined,{...f})
}
export async function nativeIO(root:string,expected?:string,fence?:WorkspaceFence){
  if(root.startsWith('/var/'))root='/private'+root
  if(!fence&&root.includes('/Mobile Documents/'))throw Error('WorkspaceNotAccepted')
  let pin=expected||'',busy=false,closed=false
  async function call(request:any){
    if(closed||busy||!request||JSON.stringify(request).length>52000)throw Error('InvalidStateError')
    busy=true
    try{
      const until=Math.min(request.until??Infinity,Date.now()+12000)
      if(!Number.isSafeInteger(until)||until<=Date.now())throw Error('TimeoutError')
      const r=await guardedPython((fence?authorityCore:'class Gate(Exception):pass\n')+program,{request,root,pin,until,fence:fence??null})
      if(closed)throw Error('InvalidStateError')
      if(r.error)throw Error(String(r.error))
      return r
    }finally{busy=false}
  }
  const first=await call({op:'stat',path:''})
  if(!first.id||first.kind!=='directory'||(expected&&expected!==first.id))throw Error('InvalidStateError')
  pin=first.id
  return {pin,call,close(){closed=true},get busy(){return busy}}
}
