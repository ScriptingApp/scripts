import {Button,HStack,Image,List,Navigation,NavigationStack,Rectangle,Section,Spacer,Text,VStack,useState,useRef} from 'scripting'
import {Icon} from './settingsView'
import {DATA_ROOT} from './session'
import {DEBIAN,ALPINE,packName} from './distro'
import {RAM_OPTIONS,validNativeSize} from './resources'
import {freeMiB} from './diskSpace'
import {t} from './i18n'
import {pendingSetup,SETUP_VERSION,type Snapshot,type Draft,setupSnapshot,checkDraft,text as tr} from './setupState'
import {applySetup,recoverSetup} from './setupApply'

const minor={light:'#556176',dark:'#B1BBC9'} as const
const accent={light:'#007266',dark:'#6CE9C7'} as const
const warning={light:'#934800',dark:'#FFBC77'} as const
const distroInfo=tr('每个系统有独立的数据盘和快照，共用 /workspace。','Each distro has separate disks and snapshots. Both share /workspace.')
const fields=['pack','ramMiB','nativeGiB','workspace'] as const
type Field=typeof fields[number]
const titles={pack:t('uiDistro'),ramMiB:t('ramLabel'),nativeGiB:t('dataDisk'),workspace:tr('工作区','Workspace')}
const memory=(n:number,legacy:boolean)=>!n?legacy?tr('自动 · 2.5 GiB','Auto · 2.5 GiB'):t('ramAuto'):n>=1024?`${n/1024} GiB`:`${n} MiB`
const disk=(n:number)=>n?t('nativeDisk',{size:n}).replace(/ (GiB)$/,' $1'):t('diskAuto')
const location=(k:Draft['workspace'])=>k==='opfs'?'OPFS':k==='app'?'App Group':'iCloud'
function show(k:Field,d:Draft,b:Snapshot){return k==='pack'?packName(d.pack):k==='ramMiB'?memory(d.ramMiB,b.legacy):k==='nativeGiB'?disk(d.nativeGiB):location(d.workspace)}
async function pick<T>(k:Field,values:readonly T[],label:(v:T)=>string,message:string){
 const i=await Dialog.actionSheet({title:titles[k],message,actions:values.map(v=>({label:label(v)}))})
 return i==null?undefined:values[i]
}
async function edit(k:Field,b:Snapshot,d:Draft):Promise<Draft>{
 const next={...d}
 if(k==='pack')next.pack=await pick(k,[DEBIAN,ALPINE],packName,distroInfo)??d.pack
 else if(k==='ramMiB')next.ramMiB=await pick(k,RAM_OPTIONS,n=>n===3072?t('ramExperimental'):memory(n,b.legacy),t('ramNote'))??d.ramMiB
 else if(k==='nativeGiB'){
  const sizes=[...new Set([0,b.floor,8,16,32,64,128].filter(n=>!n||n>=b.floor)),-1]
  let size=await pick(k,sizes,n=>n<0?t('diskCustom'):disk(n),t('diskNote'))
  if(size===-1){
   const input=await Dialog.prompt({title:titles[k],message:t('diskRange'),keyboardType:'asciiCapableNumberPad',defaultValue:String(d.nativeGiB||b.floor||8),selectAll:true,cancelLabel:t('resourceCancel'),confirmLabel:t('done')})
   if(input==null)return d
   size=Number(input.trim());if(!/^\d+$/.test(input.trim())||!validNativeSize(size))throw Error(t('diskRange'))
  }
  next.nativeGiB=size??d.nativeGiB
 }else{
  if(b.draft.workspace!=='opfs')return d
  next.workspace=await pick(k,['opfs','app','icloud'] as const,location,tr('OPFS 在本机保存，支持快照。App Group 和 iCloud 直接读写文件，使用冷启动。iCloud 仅限单台设备写入。','OPFS supports snapshots. App Group and iCloud use direct files and cold boot. Only one device may write to iCloud.'))??d.workspace
 }
 checkDraft(b,next);return next
}
export function SetupView({before:b,space,initial,reviewing=false,apply}:{before:Snapshot;space:number;initial?:Draft;reviewing?:boolean;apply:(d:Draft,progress:(s:string)=>void)=>Promise<boolean>}){
 const dismiss=Navigation.useDismiss(),lock=useRef(false)
 const [d,setDraft]=useState<Draft>(initial||b.draft),[review,setReview]=useState(reviewing),[busy,setBusy]=useState('')
 const changed=fields.filter(k=>b.draft[k]!==d[k]),same=b.upgrade&&!changed.length
 const title=review?tr('确认配置','Review'):b.upgrade?tr('升级设置','Upgrade'):tr('设置 Linux','Set up Linux')
 const hint=review?tr('保存后进入设置页，不会自动启动 Linux。','Saving opens Settings without starting Linux.'):b.upgrade?tr('已填入原配置。可以直接保留，或点按下方选项修改。','Keep your existing settings or tap an option to change it.'):tr('先选择运行环境。打开终端时才会下载系统并准备磁盘。','Choose your environment. Downloads and disk setup wait until you open Terminal.')
 const cta=review?same?tr('保留原配置','Keep settings'):tr('保存配置','Save settings'):tr('核对配置','Review settings')
 const run=async(k?:Field)=>{
  if(lock.current)return
  lock.current=true
  try{
   if(k){setDraft(await edit(k,b,d));return}
   if(!review){setReview(true);return}
   setBusy(tr('正在保存','Saving'))
   if(await apply(d,setBusy))dismiss(true)
  }catch(e){await Dialog.alert({title:tr('未完成设置','Setup incomplete'),message:String(e),buttonLabel:t('done')});if(!k)dismiss(false)}
  finally{setBusy('');lock.current=false}
 }
 const row=(k:Field,name:string,tone:'teal'|'blue'|'indigo'|'ochre')=>{
  const value=show(k,d,b),different=b.upgrade&&changed.includes(k),fixed=k==='workspace'&&b.draft.workspace!=='opfs'
  const inset={top:5,bottom:5,leading:14,trailing:14}
  const content=<HStack spacing={10} frame={{minHeight:46,maxWidth:'infinity'}} contentShape="rect">
    <Icon name={name} tone={tone}/><Text foregroundStyle="label" font="body" minScaleFactor={0.9}>{titles[k]}</Text>
    <Spacer minLength={0}/>
    <VStack alignment="trailing" spacing={2}>
     <Text font="subheadline" fontWeight="semibold" foregroundStyle={different?accent:'label'} multilineTextAlignment="trailing">{value}</Text>
     {different?<Text font="caption" foregroundStyle={minor} multilineTextAlignment="trailing" minScaleFactor={0.8}>{tr('原为 ','Was ')+(k==='nativeGiB'&&b.draft.nativeGiB&&d.nativeGiB?b.draft.nativeGiB+' GiB':show(k,b.draft,b))}</Text>:null}
    </VStack>
    {!review&&!fixed?<Image systemName="chevron.up.chevron.down" font={12} foregroundStyle={minor} accessibilityHidden/>:null}
   </HStack>
  if(review||fixed)return <VStack key={k} listRowInsets={inset}>{content}</VStack>
  return <Button key={k} disabled={!!busy} buttonStyle="plain" action={()=>void run(k)} accessibilityLabel={titles[k]} accessibilityValue={value} listRowInsets={inset}>{content}</Button>
 }
 const info=(s:string,warn=false)=><Text font="footnote" foregroundStyle={warn?warning:minor} multilineTextAlignment="leading">{s}</Text>
 return <NavigationStack><List navigationTitle={'Microterm · '+SETUP_VERSION} navigationBarTitleDisplayMode="inline" listSectionSpacing={16} contentMargins={{edges:'top',insets:12,placement:'scrollContent'}} interactiveDismissDisabled={!!busy}
   toolbar={{cancellationAction:<Button title={review?tr('返回','Back'):t('resourceCancel')} disabled={!!busy} action={()=>{if(!lock.current)review?setReview(false):dismiss(false)}}/>}}>
   <Section><VStack alignment="leading" spacing={12} padding={17} listRowInsets={0} listRowSeparator="hidden" listRowBackground={<Rectangle fill={{gradient:[{color:'#102338',location:0},{color:'#134B49',location:1}],startPoint:{x:0,y:0},endPoint:{x:1,y:1}}}/> }>
    <HStack spacing={10}>
     <Image systemName={review?'checkmark.circle':'terminal'} font={21} fontWeight="semibold" foregroundStyle="#79F3CA" frame={{width:40,height:40}} background={{style:'rgba(116,243,203,0.12)',shape:{type:'rect',cornerRadius:12}}} accessibilityHidden/>
     <Text font="title3" fontWeight="bold" foregroundStyle="white" minScaleFactor={0.75} lineLimit={1}>{title}</Text><Spacer minLength={0}/>
     <Text font="caption" fontDesign="monospaced" fontWeight="semibold" foregroundStyle="#98F4D9">{review?'02 / 02':'01 / 02'}</Text>
    </HStack>
    <Text font="subheadline" foregroundStyle="#D6E8EE" multilineTextAlignment="leading">{hint}</Text>
   </VStack></Section>
   <Section footer={<VStack spacing={6} alignment="leading">
    {info(space<0?tr('无法读取本机可用空间','Available space unknown'):tr('本机可用 ','Device free: ')+(space/1024).toFixed(1)+' GiB',space<2048)}
    {b.damaged?info(tr('有原生盘的容量记录无法读取。请勿切换到该盘。','A native disk has unreadable capacity records. Do not switch to that disk.'),true):null}
    {b.draft.workspace!=='opfs'?info(tr('保留现有工作区。交接或切回请在设置页操作。','Existing workspace kept. Use Settings to hand off or switch back.')):null}
    {d.workspace!=='opfs'?info(d.workspace==='app'?tr('本机直接读写文件，Linux 使用冷启动。','Local file access. Linux uses cold boot.'):tr('iCloud 仅同步工作区。交接为实验功能，限单设备写入，使用冷启动。','Only workspace files sync. Experimental handoff, one writer, cold boot.'),d.workspace==='icloud'):null}
    {d.nativeGiB||changed.includes('nativeGiB')?info(tr('原生盘按需占用空间，只增不缩。切换数据盘不会迁移系统文件。','Sparse native disks only grow. Switching disks does not migrate system files.'),true):null}
    {d.ramMiB===3072?info(t('ramWarning'),true):null}
    {review&&b.upgrade&&changed.includes('pack')?info(distroInfo):null}
   </VStack>}>
    {row('pack','square.stack.3d.up.fill','indigo')}{row('ramMiB','memorychip','blue')}{row('nativeGiB','internaldrive.fill','ochre')}{row('workspace',d.workspace==='icloud'?'icloud.fill':'folder.fill','teal')}
   </Section>
   <Section><Button action={()=>void run()} disabled={!!busy} buttonStyle="plain" listRowInsets={0}>
    <HStack spacing={8} padding={{horizontal:10,vertical:12}} frame={{maxWidth:'infinity',minHeight:48}} foregroundStyle="#082F2D" background="#78EAC9">
     <Text font="headline">{busy||cta}</Text><Image systemName={busy?'hourglass':review?'checkmark':'arrow.right'} font={15} fontWeight="bold" accessibilityHidden/>
    </HStack>
   </Button></Section>
  </List></NavigationStack>
}
export async function presentSetup(){
 if(!await recoverSetup())return false
 const before=setupSnapshot(DATA_ROOT),space=await freeMiB(),prior=pendingSetup()
 let initial=before.draft
 if(prior){
  await Dialog.alert({message:tr('上次保存中断。请对照当前配置，重新确认未完成的选项。','Saving was interrupted. Review remaining changes against your current settings.'),buttonLabel:t('done')})
  try{checkDraft(before,prior.draft);initial=prior.draft}catch{/* Keep the observed configuration. */}
 }
 return (await Navigation.present<boolean|undefined>({newWindow:false,isModalInPresentation:true,element:<SetupView before={before} initial={initial} space={space} apply={(d,progress)=>applySetup(before,d,progress)}/>}))===true
}
