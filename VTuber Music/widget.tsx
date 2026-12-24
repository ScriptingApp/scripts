import {HStack,Image,Link,Script,Spacer,Text,VStack,Widget,ZStack} from "scripting"
import {validCut,performanceCut,type SongCut} from "./musicModel"

const accent="#CE1032", tint="#FFE3EB", symbol="music.note"
function savedTracks(key:string){
  const rows=Storage.get<SongCut[]>(key)
  return Array.isArray(rows)?rows.filter(validCut):[]
}
const history=savedTracks("dex_history_v1")
const source=history.length?"history":"stars"
const tracks=history.length?history:savedTracks("dex_stars_v1")
const rows=tracks.slice(0,5).map(performanceCut).map(t=>({
  title:t.title,subtitle:t.artist,art:t.art,badge:t.mv?"MV":"歌回",
  url:Script.createRunURLScheme(Script.name,{widgetSong:t.video+"@"+t.start,source})
}))
const label=history.length?"最近播放":"我的收藏"
const hint="打开探索音乐"
const brand="VTuber Music"
const small=Widget.family==="systemSmall"
const count=small?1:Widget.family==="systemMedium"?2:5
const top=rows[0]
const sparse=rows.length<count
const artSize=count===2?(sparse?64:36):rows.length<3?76:42
const ink="#192036",muted="#60687B"
const fallback=<Image systemName={symbol} foregroundStyle={accent} font={21}/>
function artwork(row:typeof top,size:number){
  return <ZStack frame={{width:size,height:size}} background="white" clipShape={{type:"rect",cornerRadius:size*.22,style:"continuous"}} clipped>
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
Widget.present(<Content/>,{policy:"atEnd"})
