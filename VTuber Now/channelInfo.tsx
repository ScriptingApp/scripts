import {MemberActivity} from "./discovery"
import {memberColor} from "./oshi"
import {getOrg} from "./org"
import {Trend} from "./trend"
import {backfill,points,record} from "./channelHistory"
import {Button,HStack,Image,Script,SVG,Text,VStack,useEffect,useState} from "scripting"
import {dex,dexKey} from "./dexClient"

type Details={id:string,name?:string,english_name?:string,group?:string,org?:string,twitter?:string,twitch?:string,description?:string,
  subscriber_count?:number,video_count?:number,clip_count?:number,view_count?:number}
type Entry={at:number,info:Details}
const policy={fresh:6*3600000,capacity:40,key:"vt_channel_details_v1"}
const valid=(id:string)=>/^UC[\w-]{22}$/.test(id)
const pending=new Map<string,Promise<Details>>()
let entries:Map<string,Entry>|undefined
function cache(){
  if(!entries){
    entries=new Map()
    try{
      for(const e of Storage.get<Entry[]>(policy.key)||[])if(e?.info&&valid(e.info.id))entries.set(e.info.id,e)
    }catch{}
  }
  return entries
}
export async function loadChannel(id:string){
  if(!valid(id))throw Error("无效频道")
  const old=cache().get(id)
  if(old&&Date.now()-old.at<policy.fresh)return old.info
  const active=pending.get(id)
  if(active)return active
  const task=dex<Details>("channels/"+id).then(c=>{
    if(c?.id!==id)throw Error("频道不匹配")
    const {name,english_name,group,org,twitter,twitch,subscriber_count,video_count,clip_count,view_count}=c
    const description=typeof c.description==="string"?c.description.replace(/<[^>]*>/g,"").trim().slice(0,1600):undefined
    const info={id,name,english_name,group,org,twitter,twitch,subscriber_count,video_count,clip_count,view_count,description}
    record([info])
    const items=cache()
    items.delete(id);items.set(id,{at:Date.now(),info})
    while(items.size>policy.capacity)items.delete(items.keys().next().value!)
    try{Storage.set(policy.key,[...items.values()])}catch{}
    return info
  }).finally(()=>pending.delete(id))
  pending.set(id,task)
  return task
}
function handle(raw:unknown){
  if(typeof raw!=="string")return
  return raw.trim().match(/^@?([a-zA-Z0-9_]{1,25})$/)?.[1]
}
export function destinations(c:Details){
  if(!valid(c.id))return []
  const links=[["Holodex","https://holodex.net/channel/"+c.id]]
  const x=handle(c.twitter),twitch=handle(c.twitch)
  if(x)links.push(["X","https://x.com/"+x])
  if(twitch)links.push(["Twitch","https://www.twitch.tv/"+twitch])
  return links
}
type Heading={name:string,alias?:string,count?:number}
const normalized=(v:string)=>v.normalize("NFKC").replace(/[\s·・._-]/g,"").toLowerCase()
export function identity(h:Heading,c:Details){
  const alias=(c.english_name||h.alias||"").trim()
  const raw=(h.name||c.name||alias).trim()
  // Remove only agency tags and a verified second spelling of the name.
  const base=raw.replace(/\s*【(?:にじさんじ|Nijisanji|ホロライブ|hololive|ななしいんく|774inc)[^】]*】$/i,"").trim()||raw
  const parts=base.split(/\s*[／/]\s*/)
  const title=parts.length===2&&alias&&normalized(parts[1])===normalized(alias)?parts[0]||base:base
  const seen=new Set([normalized(title)])
  const details=[alias,c.group||c.org,h.count!=null?h.count+" 首":""].filter((v):v is string=>{
    if(!v?.trim())return false
    const key=normalized(v)
    if(!key||seen.has(key)||normalized(title).includes(key))return false
    seen.add(key)
    return true
  })
  return {title,subtitle:details.join(" · ")}
}
const icons:Record<string,string>={
  X:'<rect width="32" height="32" rx="8" fill="#101014"/><path d="M6 6h6.6l14 20H20zm3.2 1.7 11.7 16.6h2.5L11.7 7.7z" fill="white" fill-rule="evenodd"/><path d="M6 26 14.3 16.5M17.6 13 24 6" stroke="white" stroke-width="1.8"/>',
  Twitch:'<rect width="32" height="32" rx="8" fill="#9146FF"/><path d="M8 5h19v13l-5 5h-5l-4 4h-3v-4H5V10z" fill="white"/><path d="M10 7h15v10l-4 4h-4l-3 3v-3h-4z" fill="#9146FF"/><path d="M16 10v6m5-6v6" stroke="white" stroke-width="2"/>',
}
export function YouTubeIcon(){
  return <Image systemName="play.fill" font={12} foregroundStyle="white" frame={{width:28,height:20}}
    background="#FF0033" clipShape={{type:"rect",cornerRadius:6}} accessibilityHidden/>
}
function PlatformIcon({label}:{label:string}){
  if(label==="YouTube")return <VStack frame={{width:28,height:28}}><YouTubeIcon/></VStack>
  if(icons[label])return <SVG code={'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">'+icons[label]+'</svg>'} resizable frame={{width:28,height:28}}/>
  return <Image filePath={Script.directory+"/"+label.toLowerCase()+".png"} resizable scaleToFit frame={{width:28,height:28}} clipShape={{type:"rect",cornerRadius:7}}/>
}
export function ChannelInfo({id,initial,heading,share=false,showLinks=true}:{showLinks?:boolean,id:string,initial?:Details,heading?:Heading,share?:boolean}){
  const [data,set]=useState(()=>{const old=cache().get(id);if(old)record([old.info],old.at);return old?.info})
  const [filled,mark]=useState<boolean>()
  const [pending,wait]=useState(true)
  const [expanded,expand]=useState(false)
  useEffect(()=>{
    let alive=true
    void backfill(id).then(ok=>{if(alive)mark(ok)})
    if(valid(id)&&dexKey())void loadChannel(id).then(c=>{if(alive)set(c)}).catch(()=>{}).finally(()=>{if(alive)wait(false)})
    else wait(false)
    return ()=>{alive=false}
  },[id])
  if(!valid(id)&&!heading)return null
  const fallback=initial?.id===id?initial:{id}
  const c=data?.id===id?{...fallback,...data,twitter:data.twitter||fallback.twitter,twitch:data.twitch||fallback.twitch}:fallback
  const color=memberColor(c.org||getOrg(),id,c.name||heading?.name,c.english_name||heading?.alias)
  const links=destinations(c)
  const title=heading?identity(heading,c):undefined
  async function open(url:string){
    try{if(await Safari.openURL(url))return}catch{}
    await Dialog.alert("未能打开频道链接")
  }
  return <VStack spacing={12} frame={{maxWidth:"infinity"}}>
    {title&&<VStack spacing={4}>
      <Text font={23} fontWeight="bold" lineLimit={2} minScaleFactor={.8} multilineTextAlignment="center">{title.title}</Text>
      {!!title.subtitle&&<Text font={14} lineLimit={2} multilineTextAlignment="center" foregroundStyle="secondaryLabel">{title.subtitle}</Text>}
    </VStack>}
    {valid(id)&&<Trend key={id} title="频道趋势" series={[
      {label:"订阅数",source:filled?"Holodex · DigitalCreators":"Holodex",color,pending:pending||filled===undefined,points:points(id,1)},
      {label:"视频播放数",source:filled?"Holodex · DigitalCreators":"Holodex",color,pending:pending||filled===undefined,points:points(id,2)}
    ]}/>}
    {valid(id)&&<MemberActivity views={points(id,2)} key={id+"activity"} id={id} color={color}/>}
    {showLinks&&!!links.length&&<HStack spacing={0} frame={{maxWidth:"infinity"}}>
      {links.map(([label,url])=><Button key={label} buttonStyle="plain" accessibilityLabel={"打开 "+label+" 频道"} action={()=>void open(url)}>
        <VStack spacing={5} frame={{maxWidth:"infinity",height:58}} contentShape="rect">
          <PlatformIcon label={label}/>
          <Text font={11} fontWeight="medium" lineLimit={1} minScaleFactor={.72}>{label}</Text>
        </VStack>
      </Button>)}
      {share&&<Button buttonStyle="plain" accessibilityLabel="分享频道" action={()=>void ShareSheet.present(["https://holodex.net/channel/"+id])}>
        <VStack spacing={5} frame={{maxWidth:"infinity",height:58}} contentShape="rect">
          <Image systemName="square.and.arrow.up" font={19} frame={{width:28,height:28}} background="tertiarySystemFill" clipShape="circle"/>
          <Text font={11} fontWeight="medium">分享</Text>
        </VStack>
      </Button>}
    </HStack>}
    {showLinks&&!!c.description&&<Button buttonStyle="plain" accessibilityLabel={expanded?"收起频道简介":"展开频道简介"} action={()=>expand(!expanded)}>
      <HStack spacing={8} frame={{maxWidth:"infinity",minHeight:44}} contentShape="rect">
        <Text lineLimit={expanded?undefined:2} font={14} foregroundStyle="secondaryLabel" multilineTextAlignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>{c.description}</Text>
        <Image font={11} systemName={expanded?"chevron.up":"chevron.down"}/>
      </HStack>
    </Button>}
  </VStack>
}

