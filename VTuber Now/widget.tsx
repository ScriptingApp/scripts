import {HStack,Image,Link,Script,Spacer,Text,VStack,Widget,ZStack} from "scripting"
import {getOrg,orgKey,orgLabel} from "./org"
import {matchFollowed,loadFollowed} from "./data"
import {updateWidgetFeed} from "./feed"
import type {Stream} from "./types"

const accent="#0071AF", tint="#DDF3FF", symbol="play.tv.fill"
const shared={shared:true}
async function refreshTimeline(){
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    await Promise.race([updateWidgetFeed(),new Promise<void>(done=>{timer=setTimeout(done,10000)})])
  }catch{/* Keep the last successful snapshot on a failed refresh. */}
  finally{if(timer!==undefined)clearTimeout(timer)}
}
function presentTimeline(){
const stamp=Storage.get<number>(orgKey("holo_updated"),shared)||0
const time=Date.now()
const fresh=stamp>0 && stamp<=time && time-stamp<30*60000
const names=loadFollowed()
const saved=Storage.get<Stream[]>(orgKey("latest_streams"),shared)||[]
const rows=matchFollowed(Array.isArray(saved)?saved.filter(s=>s&&typeof s.talent==="string"&&/^[\w-]{11}$/.test(s.id)):[],names)
  .filter(s=>s.id && (s.isLive?fresh:!s.start||s.start>time))
  .sort((a,b)=>Number(b.isLive)-Number(a.isLive)||Number(names.includes(b.talent))-Number(names.includes(a.talent))||
    (a.isLive?(b.viewers||0)-(a.viewers||0):(a.start||0)-(b.start||0)))
  .slice(0,5).map(s=>({
    title:s.talent,subtitle:s.title,art:s.avatar||s.thumbnail,
    badge:s.isLive?"直播中":s.start&&new Date(s.start).toDateString()!==new Date(time).toDateString()?
      (new Date(s.start).getMonth()+1)+"/"+new Date(s.start).getDate()+" "+s.time:s.time||"预告",
    url:Script.createRunURLScheme(Script.name,{widgetStream:s.id,org:getOrg()})
  }))
const label=orgLabel(getOrg())
const hint=stamp?"打开更新日程":"打开查看直播"
const brand="VTuber Now"
const small=Widget.family==="systemSmall"
const count=small?1:Widget.family==="systemMedium"?2:5
const top=rows[0]
const sparse=rows.length<count
const artSize=count===2?(sparse?64:36):rows.length<3?76:42
const ink="#192036",muted="#60687B"
const fallback=<Image systemName={symbol} foregroundStyle={accent} font={21}/>
function artwork(row:typeof top,size:number){
  return <ZStack frame={{width:size,height:size}} background="white" clipShape={{type:"rect",cornerRadius:size/2,style:"continuous"}} clipped>
    {row.art?<Image imageUrl={row.art} widgetAccentedRenderingMode="fullColor" placeholder={fallback} resizable scaleToFill frame={{width:size,height:size}}/>:fallback}
  </ZStack>
}
function badge(text:string){
  return <Text font={11} fontWeight="bold" foregroundStyle={accent} lineLimit={1} minScaleFactor={.78}
    padding={{horizontal:7,vertical:4}} background={tint} clipShape="capsule">{text}</Text>
}
function Content(){
  return <VStack spacing={6} alignment="leading" frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"topLeading"}}
    widgetBackground={{colors:[tint,"#FFFFFF","#F6F7FB"],startPoint:"topLeading",endPoint:"bottomTrailing"}}
    widgetURL={top?.url||Script.createRunURLScheme(Script.name)}>
    <HStack spacing={5} foregroundStyle={accent}>
      <Image systemName={symbol} font={13}/>
      <Text font={13} fontWeight="heavy" lineLimit={1} minScaleFactor={.8}>{brand}</Text>
      <Spacer minLength={0}/>
      {!small&&top&&<Text font={12} fontWeight="semibold" lineLimit={1}>{label}</Text>}
    </HStack>
    {!top?<VStack spacing={8} frame={{maxWidth:"infinity",maxHeight:"infinity"}}>
      {fallback}
      <Text font={13} fontWeight="semibold" foregroundStyle={ink}>{hint}</Text>
    </VStack>:small?<VStack alignment="leading" spacing={3} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"leading"}}>
      <HStack spacing={5}>{artwork(top,48)}<Spacer minLength={0}/>{badge(top.badge)}</HStack>
      <Text font={15} fontWeight="bold" lineLimit={1} foregroundStyle={ink}>{top.title}</Text>
      <Text font={12} lineLimit={1} foregroundStyle={muted}>{top.subtitle}</Text>
    </VStack>:rows.slice(0,count).map(row=><Link key={row.url} url={row.url}>
      <HStack spacing={9} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"leading"}}
        padding={{horizontal:7}} background="rgba(255,255,255,0.78)" clipShape={{type:"rect",cornerRadius:14,style:"continuous"}}>
        {artwork(row,artSize)}
        <VStack alignment="leading" spacing={2} frame={{maxWidth:"infinity",alignment:"leading"}}>
          <Text font={sparse?16:14} fontWeight="bold" foregroundStyle={ink} lineLimit={sparse?2:1}>{row.title}</Text>
          <Text font={12} foregroundStyle={muted} lineLimit={sparse?2:1}>{row.subtitle}</Text>
        </VStack>
        {badge(row.badge)}
      </HStack>
    </Link>)}
  </VStack>
}
Widget.present(<Content/>,{policy:"after",date:new Date(time+15*60000)})
}
void refreshTimeline().then(presentTimeline)
