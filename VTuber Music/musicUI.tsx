import {Picture} from "./picture"
import {ChannelArt} from "./channelArt"
import {memberTheme} from "./oshi"
import {PlayerMotion} from "./playerMotion"
import {ZoomButton,useCoverZoom,type ZoomStart,type Box} from "./zoom"
import {orgKey,getOrg,orgLabel} from "./org"
import {ChannelInfo,YouTubeIcon} from "./channelInfo"
import {Widget,Script,Device,RoundedRectangle,Button,Divider,HStack,Image,LazyHStack,LazyVStack,Menu,ProgressView,ScrollView,Slider,Spacer,Text,TextField,VStack,ZStack,useEffect,useMemo,useRef,useState} from "scripting"
import {ytWatch,openPlayer,releaseLinks} from "./catalogue"
import {channels,matchSinger,resolveTrack} from "./playback"
import {DexAccess} from "./access"
import {dexKey} from "./dexClient"
import {artistPage,type Cursor,type SongOrder,cache,homeFresh,cachedHot,cachedLatest,cachedSearch,hotSongs,cachedSequence,latest,moreChannels,moreLists,musicHome,readSequence,songSearch,warning} from "./musicData"
import {artistKinds,artistKind,type ArtistKind,originalMV,performanceCut,photo,singerOK,sharpArt,streamBadge,streamType,duration,link,playable,songURL,unique,type Discovery,type MusicGroup,type Sequence,type Singer,type SongCut} from "./musicModel"
import {type PersonalList,moveTrack,playNext,storeQueue,restoreQueue,checkpoint,lastPosition,advance,addTracks,cycle,previous,remove,select,start,toggleShuffle,upcoming,type Order} from "./order"
import {MediaStage,isMacHost,mediaTarget} from "./stage"

// Keep durations and controls readable while long titles use the available lines.
const titleFit={lineLimit:2,minScaleFactor:.9,multilineTextAlignment:"leading" as const,fixedSize:{horizontal:false,vertical:true}}
export const segmentWidth=(width:number,count=3)=>Math.floor((width-36-8)/count)
export const dockWidth=(width:number)=>Math.floor((Math.min(480,width-24)-8)/4)*4+8
const oneLine={lineLimit:1,minScaleFactor:.85,allowsTightening:true}
export const playerBase="#FFFFFF"
export const musicRed="#D90825"
const groups={live:"最近更新",get mix(){return orgLabel(getOrg())+" 播放列表"},get radio(){return orgLabel(getOrg())+" 电台"},community:"社区播放列表"}
type Group=keyof typeof groups
type Credit={artist:string,performer?:string,channel?:string,video?:string,start?:number}
type PageState={term?:string,mode?:"全部"|"歌回"|"MV",tab?:number,current?:SongOrder,returnPlayer?:boolean}
type Screen={kind:"credit",credit:Credit}|{kind:"match",title:string,artist:string,alias?:string,alt?:string}|{kind:"personal",id:string}|{kind:"access"|"channels"|"queue"}|{kind:"library",recent?:boolean}|{kind:"lookup",seed?:string,mode?:"MV"|"歌回"|"全部",singer?:Singer}|{kind:"detail",list:Sequence}|{kind:"channel",singer:Singer}|{kind:"all",section:MusicGroup}
// Each route owns its transient filters. Popping it releases the snapshot.
const snapshots=new WeakMap<Screen,PageState>()
function stateFor(route:Screen){
  let state=snapshots.get(route)
  if(!state){state={};snapshots.set(route,state)}
  return state
}
function useTerm(state:PageState,seed=""){
  const [term,set]=useState(state.term??seed)
  return [term,(value:string)=>{state.term=value;set(value)}] as const
}
type Options={findRelease?:(artist:string,titles:string[])=>Promise<[string,string][]>,width:number,height:number,enabled:boolean,top?:number,bottom?:number}
type Actions={
  zoom:ZoomStart,
  findRelease:Options["findRelease"],
  continueSong:{current?:(revision:number)=>boolean},
  top:number,bottom:number,
  pick:(song:SongCut)=>void,current?:string,notice:string,push:(screen:Screen)=>void,personal:ReturnType<typeof usePersonalLists>,play:(list:Sequence,index:number,replace?:boolean)=>void,add:(list:Sequence,first?:boolean)=>void,
  toggle:(cut:SongCut)=>void,saved:Set<string>,accent:typeof musicRed,w:number
}
function songNames(song:SongCut){
  const artist=song.original?.trim()||song.performer||song.artist.split(/\s+(?:Ch\.?|Channel)\b/i)[0]
  const titles=song.title.normalize("NFKC").split(/\s+\/\s+/).map(n=>n.replace(/\s*\[(?:(?:3D )?Live|MV|Cover|Karaoke)\]$/i,"").trim()).filter(Boolean)
  return {artist,titles}
}
function songTarget(song:SongCut){
  return {url:ytWatch(song.video,song.start),version:song.mv?"MV":"歌回 "+duration(song.start)}
}
async function openYouTubeMusic(url?:string){
  if(!url||!await openPlayer(url,target=>Safari.openURL(target)))await Dialog.alert("未能打开 YouTube Music")
}
function MusicIcon(){
  return <Image systemName="play.circle" font={22} foregroundStyle="white" frame={{width:30,height:30}}
    background="#FF0033" clipShape="circle" accessibilityHidden/>
}
export function PlatformRow({links,width,title,open}:{links:ReturnType<typeof releaseLinks>,width:number,title:string,open?:(url:string)=>void}){
  if(!links.length)return null
  const gap=6,cell=Math.floor((width-(links.length-1)*gap)/links.length)
  async function launch(url:string,label:string){
    if(open){open(url);return}
    if(!await openPlayer(url,target=>Safari.openURL(target)))await Dialog.alert("未能打开 "+label)
  }
  return <HStack spacing={gap} frame={{width}}>
    {links.map(({label,icon,url})=><Button key={label} buttonStyle="plain"
      accessibilityLabel={"在 "+label+" 打开 "+title} action={()=>void launch(url,label)}>
      <ZStack alignment="topTrailing" frame={{width:cell,height:62}} background="rgba(0,0,0,0.05)" clipShape={rect(15)} contentShape="rect">
        <VStack spacing={4} frame={{width:cell,height:62}}>
          {label==="YouTube Music"?<MusicIcon/>:<Image filePath={Script.directory+"/"+icon} resizable scaleToFit frame={{width:30,height:30}}/>}
          <Text font={12} fontWeight="medium" lineLimit={1} minScaleFactor={.76} foregroundStyle="label" frame={{width:cell-6}}>{label}</Text>
        </VStack>
        <Image systemName="arrow.up.right" font={10} foregroundStyle="rgba(0,0,0,0.55)" padding={7}/>
      </ZStack>
    </Button>)}
  </HStack>
}
const timeOf=(t:SongCut)=>t.end?duration(t.end-t.start):""
const iconStyle="rgba(128,128,128,0.12)"
const rect=(cornerRadius:number)=>({type:"rect" as const,cornerRadius,style:"continuous" as const})
const join=(...s:(string|undefined)[])=>s.filter(Boolean).join(" · ")
const idOf=(t:SongCut)=>t.video+"@"+t.start
function keyFor(page:Screen){
  switch(page.kind){
    case "lookup":return "lookup:"+JSON.stringify([page.singer?.id,page.seed,page.mode])
    case "match":return "match:"+JSON.stringify([page.artist,page.title,page.alias,page.alt])
    case "library":return "library:"+!!page.recent
    case "credit":return "credit:"+JSON.stringify([page.credit.channel,page.credit.video,page.credit.start,page.credit.artist,page.credit.performer])
    case "personal":return "personal:"+page.id
    case "detail":return "detail:"+JSON.stringify([page.list.id,page.list.name,page.list.video])
    case "channel":return "channel:"+page.singer.id
    case "all":return "all:"+page.section
    default:return page.kind
  }
}
const labels={credit:"艺人",match:"匹配演出",queue:"播放队列",personal:"我的歌单",library:"我的音乐",channels:"探索频道",access:"数据源设置",lookup:"搜索音乐",detail:"播放列表",channel:"艺人",all:"更多"}
export function Artwork({url,w,h=w,priority=false}:{url:string,w:number,h?:number,priority?:boolean}){
  const [failed,mark]=useState("")
  const id=w>=100?url.match(/^https:\/\/holodex\.net\/statics\/channelImg\/(UC[\w-]{22})\/200\.png$/)?.[1]:undefined
  const [portrait,setPortrait]=useState<Singer>()
  useEffect(()=>{
    if(!id)return
    let active=true
    channels().then(rows=>{if(active)setPortrait(rows.find(row=>row.id===id))}).catch(()=>{})
    return ()=>{active=false}
  },[id])
  const hd=id&&portrait?.id===id?portrait.photo:sharpArt(url,w)
  const src=failed===hd?url:hd
  return <Picture priority={priority||w>=240} key={src} imageUrl={src} resizable aspectRatio={{value:null,contentMode:"fill"}}
    scaleEffect={w===h&&w>=240&&src.endsWith("/hqdefault.jpg")?1.35:1}
    placeholder={(id||w>=240)&&src!==url?<Picture priority={w>=240} imageUrl={url} resizable aspectRatio={{value:null,contentMode:"fill"}} scaleEffect={w===h&&url.endsWith("/hqdefault.jpg")?1.34:1} frame={{width:w,height:h}} clipped/>:undefined}
    frame={{width:w,height:h}} clipped onError={()=>{if(src!==url)mark(src)}}/>
}
function Cover({url,w,h=w,round=false,icon="music.note",priority=false}:{url:string,w:number,h?:number,round?:boolean,icon?:string,priority?:boolean}){
  return <ZStack background={iconStyle} frame={{width:w,height:h}} clipShape={rect(round?w/2:Math.min(15,w*.13))}>
    <Image systemName={icon} font={Math.min(28,w*.42)} foregroundStyle="secondaryLabel"/>
    {!!url&&<Artwork priority={priority} url={url} w={w} h={h}/>}
  </ZStack>
}
function Tool({symbol,label,tap,active=false}:{symbol:string,label:string,tap:()=>void,active?:boolean}){
  return <Button buttonStyle="plain" action={tap} accessibilityLabel={label}>
    <Image systemName={symbol} font={17} fontWeight="semibold" foregroundStyle={active?musicRed:"label"} frame={{width:44,height:44}} background={iconStyle} clipShape="circle" contentShape="rect"/>
  </Button>
}
function Line({title,more,small=false}:{title:string,more?:()=>void,small?:boolean}){
  const heading=<HStack spacing={5} frame={{maxWidth:"infinity",minHeight:32,alignment:"leading"}} contentShape="rect">
    <Text font={small?17:20} fontWeight="bold" {...oneLine}>{title}</Text>
    {!!more&&<Image systemName="chevron.right" font={14} fontWeight="bold" foregroundStyle="secondaryLabel"/>}<Spacer/>
  </HStack>
  return more?<Button buttonStyle="plain" action={more} accessibilityLabel={"查看"+title}>{heading}</Button>:heading
}
function singerOf(t:Credit):Singer|undefined{
  if(!singerOK(t.channel))return
  return {id:t.channel,name:t.artist||t.performer||"演唱频道",alias:t.performer||"",photo:photo(t.channel)}
}
function visitArtist(a:Actions,t:Credit){
  const singer=singerOf(t)
  a.push(singer?{kind:"channel",singer}:{kind:"credit",credit:t})
}
function ArtistLink({a,t,size=13,meta}:{a:Actions,t:Credit,size?:number,meta?:string}){
  const name=t.artist||t.performer||"演唱频道"
  return <Button buttonStyle="plain" accessibilityLabel={"查看艺人 "+name} action={()=>visitArtist(a,t)}>
    <HStack spacing={4} frame={{maxWidth:"infinity",minHeight:size>=16?34:size===12?24:28,alignment:"leading"}} contentShape="rect" foregroundStyle="secondaryLabel">
      <Text font={size} {...oneLine}>{name}</Text>
      <Image systemName="chevron.right" font={size-3} layoutPriority={1}/>
      {!!meta&&<Text font={12} {...oneLine}>{meta}</Text>}
    </HStack>
  </Button>
}
async function resolveCredit(t:Credit){
  if(t.video){
    try{
      const rows=(await latest({video:t.video})).tracks.filter(x=>x.video===t.video&&singerOK(x.channel))
      const exact=rows.filter(x=>x.start===t.start)
      const candidates=exact.length?exact:rows
      if(new Set(candidates.map(x=>x.channel)).size===1)return singerOf(candidates[0])
    }catch{/* Older playlists may only have channel names. */}
  }
  if(t.artist||t.performer)return matchSinger(await channels(),[t.artist,t.performer||""])
}
function CreditPage({a,t}:{a:Actions,t:Credit}){
  const [singer,set]=useState<Singer>(),[message,fail]=useState(""),[round,retry]=useState(0)
  useEffect(()=>{
    let active=true
    fail("")
    resolveCredit(t).then(result=>{
      if(!active)return
      if(result)set(result)
      else fail("未能确认唯一的艺人频道")
    }).catch(e=>{if(active)fail(warning(e))})
    return ()=>{active=false}
  },[t,round])
  if(singer)return <Channel a={a} singer={singer}/>
  return message?<VStack spacing={12}><Text>{t.artist}</Text><Trouble message={message} retry={()=>retry(n=>n+1)}/>
    <Button title="浏览艺人" action={()=>a.push({kind:"channels"})}/></VStack>:<ProgressView/>
}
function BarTitle({a,t,title,expand,status,animated=false}:{animated?:boolean,a:Actions,t:SongCut,title:string,expand:()=>void,status?:string}){
  const source=useRef<Box>()
  function open(){if(!animated)a.zoom("song",source.current);expand()}
  return <HStack spacing={6} frame={{maxWidth:"infinity",height:50}}>
    <ZoomButton source={source} start={animated?()=>{}:a.zoom} layer="song" label={"展开播放器"} tap={expand}>
      <HStack frame={{width:44,height:48}} contentShape="rect"><Cover url={t.art} w={36}/></HStack>
    </ZoomButton>
    <VStack spacing={0} alignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>
      <Button buttonStyle="plain" accessibilityLabel={"展开播放器 "+t.title} action={open}>
        <Text font={14} fontWeight="semibold" {...oneLine} frame={{maxWidth:"infinity",height:24,alignment:"leading"}} contentShape="rect">{title}</Text>
      </Button>
      {status?<Button buttonStyle="plain" action={open}><Text font={12} {...oneLine} frame={{height:24}}>{status}</Text></Button>:<ArtistLink a={a} t={t} size={12}/>}
    </VStack>
  </HStack>
}
function TrackCell({a,t,tap,compact=false,queued=false}:{a:Actions,t:SongCut,tap:()=>void,compact?:boolean,queued?:boolean}){
  const date=t.date?.replace(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/, "$1.$2.$3")
  const meta=queued?date:join(t.mv?"MV":"歌回",date)
  const split=!compact&&!queued&&!!t.date&&a.w<470
  const label=(queued?"切换到 ":"播放 ")+t.title
  const source=useRef<Box>()
  function open(){if(!queued)a.zoom("song",source.current);tap()}
  return <HStack spacing={10} frame={{maxWidth:"infinity",minHeight:compact?56:64}}>
    <ZoomButton source={source} start={queued?()=>{}:a.zoom} layer="song" label={label} tap={tap}><HStack frame={{minWidth:44,minHeight:52}} contentShape="rect"><Cover priority={queued} url={t.art} w={compact?38:queued?44:48}/></HStack>
    </ZoomButton>
    <VStack spacing={0} alignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>
      <Button buttonStyle="plain" accessibilityLabel={label+" "+t.artist} action={open}>
        <Text foregroundStyle={a.current===idOf(t)?musicRed:"label"} font={compact?15:16} fontWeight="medium" {...(compact?oneLine:titleFit)}
          frame={{maxWidth:"infinity",minHeight:29,alignment:"leading"}} contentShape="rect">{t.title}</Text>
      </Button>
      <ArtistLink a={a} t={t} meta={compact||split?undefined:meta}/>
      {split&&<Text font={12} {...oneLine} foregroundStyle="secondaryLabel">{meta}</Text>}
    </VStack>
    {!compact&&!!t.end&&<Button buttonStyle="plain" action={open}><Text font={12} {...oneLine} layoutPriority={1} foregroundStyle="secondaryLabel" frame={{minHeight:44}} contentShape="rect">{timeOf(t)}</Text></Button>}
  </HStack>
}
function Row({t,a,tap,compact=false,edit}:{edit?:{p:PersonalList,i:number},t:SongCut,a:Actions,tap:()=>void,compact?:boolean}){
  function move(to:number){
    if(edit)a.personal.update(edit.p.id,p=>({...p,tracks:moveTrack(p.tracks,edit.i,to)}))
  }
  const target=songTarget(t)
  const liked=a.saved.has(idOf(t))
  return <HStack spacing={3} frame={{maxWidth:"infinity",minHeight:compact?54:64}}>
    <TrackCell a={a} t={t} tap={tap} compact={compact}/>
    {compact&&<Button buttonStyle="plain" accessibilityLabel={(liked?"取消收藏 ":"收藏 ")+t.title} action={()=>a.toggle(t)}>
      <Image systemName={liked?"heart.fill":"heart"} foregroundStyle={liked?a.accent:"secondaryLabel"} font={16} frame={{width:44,height:46}} contentShape="rect"/>
    </Button>}
    <Menu buttonStyle="plain" accessibilityLabel={t.title+" 更多"} label={<Image systemName={!compact&&liked?"star.fill":"ellipsis"} foregroundStyle={compact||liked?a.accent:"secondaryLabel"} frame={{width:44,height:46}} contentShape="rect"/>}>
      <Button title="添加到歌单" systemImage="music.note.list" action={()=>void a.personal.collect([t])}/>
      {edit&&edit.i>1&&<Button title="移到顶部" action={()=>move(0)}/>}
      {edit&&edit.i>0&&<Button title="上移" action={()=>move(edit.i-1)}/>}
      {edit&&edit.i<edit.p.tracks.length-1&&<Button title="下移" action={()=>move(edit.i+1)}/>}
      {edit&&<Button title="从歌单移除" action={()=>a.personal.update(edit.p.id,p=>({...p,tracks:p.tracks.filter(s=>idOf(s)!==idOf(t))}))}/>}
      <Button title={"YouTube Music · "+target.version} systemImage="arrow.up.right" action={()=>void openYouTubeMusic(target.url)}/>
      <Button title="下一首播放" systemImage="text.insert" action={()=>a.add(playable(t.title,[t]),true)}/>
      <Button title="加入队列" systemImage="text.badge.plus" action={()=>a.add(playable(t.title,[t]))}/>
      <Button title={liked?"取消收藏":"收藏歌曲"} systemImage={liked?"star.slash":"star"} action={()=>a.toggle(t)}/>
      <Button title="查看演唱者" systemImage="person" action={()=>visitArtist(a,t)}/>
      <Button title="查看原片歌单" systemImage="music.note.list" action={()=>a.push({kind:"detail",list:{id:":video[id="+t.video+"]",video:t.video,name:t.artist||t.title,kind:"live",caption:t.date,art:t.art,tracks:[]}})}/>
      <Button title="分享曲目" systemImage="square.and.arrow.up" action={()=>void ShareSheet.present([songURL(t)])}/>
    </Menu>
  </HStack>
}
function Rows({a,list,cap=40}:{a:Actions,list:Sequence,cap?:number}){
  const [extra,show]=useState(0)
  const limit=cap+extra
  return <LazyVStack spacing={1}>
    {list.tracks.slice(0,limit).map((t,i)=><Row key={t.id+":"+i} a={a} t={t} tap={()=>a.play(list,i)}/>)}
    {limit<list.tracks.length&&<Button title="显示更多曲目" buttonStyle="plain" padding={12} action={()=>show(n=>n+40)}/>}
  </LazyVStack>
}
const glassBar=typeof Device!=="undefined"&&parseInt(Device.systemVersion,10)>=26
function DiscoveryRail({a,items,group}:{a:Actions,items:Sequence[],group:Group}){
  const hero=group==="live"
  const w=Math.round(hero?Math.min(520,a.w*.845):Math.min(210,a.w*.41))
  const h=hero?Math.round(w*2/3):w
  return <VStack alignment="leading" spacing={6}>
    {!hero&&<HStack padding={{horizontal:18}}><Line title={groups[group]} more={()=>a.push({kind:"all",section:group})}/></HStack>}
    <ScrollView axes="horizontal" scrollIndicator="hidden">
      <LazyHStack spacing={10} padding={{horizontal:18}} alignment="top">
        {items.slice(0,16).map(s=><VStack key={s.id} spacing={0} alignment="leading" frame={{width:w}}>
          {hero&&<Button buttonStyle="plain" action={()=>a.push({kind:"detail",list:s})} accessibilityLabel={"打开歌单 "+s.name+" "+s.caption}>
            <VStack alignment="leading" spacing={2} frame={{width:w,alignment:"leading"}} contentShape="rect">
              <Text font={11} fontWeight="semibold" foregroundStyle="secondaryLabel" lineLimit={1}>{streamType(s)+" 更新"}</Text>
              <Text font={17} fontWeight="semibold" lineLimit={1}>{s.name}</Text>
            </VStack>
          </Button>}
          {hero&&s.tracks[0]&&<ArtistLink a={a} t={s.tracks[0]} size={16}/>}
          <ZoomButton start={a.zoom} layer="list" label={"打开歌单 "+s.name} tap={()=>a.push({kind:"detail",list:s})}>
          <VStack spacing={5} alignment="leading">
            <ZStack alignment="bottomLeading" frame={{width:w,height:h}} background={iconStyle} clipShape={rect(hero?12:7)}>
              <Image systemName="music.note" foregroundStyle="secondaryLabel" frame={{width:w,height:h}}/>
              {!!s.art&&<Artwork url={s.art} w={w} h={h}/>}
              {hero&&<Text font={12} fontWeight="medium" lineLimit={1} foregroundStyle="white" padding={{horizontal:12,bottom:10}}
                frame={{width:w,height:62,alignment:"bottomLeading"}} background={{colors:["rgba(0,0,0,0)","rgba(0,0,0,0.72)"],startPoint:"top",endPoint:"bottom"}}>
                {[s.date||s.tracks[0]?.date,streamBadge(s).slice(streamType(s).length).trim()].filter(Boolean).join("  ·  ")}
              </Text>}
            </ZStack>
            {!hero&&<VStack alignment="leading" spacing={1} frame={{width:w,alignment:"leading"}}>
              <Text font={13} fontWeight="medium" lineLimit={1}>{s.name}</Text>
              <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>{s.caption}</Text>
            </VStack>}
          </VStack>
        </ZoomButton></VStack>)}
      </LazyHStack>
    </ScrollView>
  </VStack>
}
function Gallery({a,items,group,singer}:{a:Actions,items:Sequence[],group:Group,singer?:Singer}){
  if(!items.length)return <VStack/>
  if(!singer)return <DiscoveryRail a={a} items={items} group={group}/>
  const live=group==="live",side=Math.max(124,Math.min(a.w*.397,174))
  const w=live?Math.max(205,Math.min(a.w*.68,302)):Math.round(side),h=live?Math.round(w*9/16):w
  return <VStack alignment="leading" spacing={9}>
    <HStack spacing={7} padding={{horizontal:18}}>
      <Line title={groups[group]} more={group==="live"?()=>a.push({kind:"lookup",singer}):singer?undefined:()=>a.push({kind:"all",section:group})}/>
      {live&&(["歌回","MV"] as const).map(mode=><Button key={mode} buttonStyle="plain" accessibilityLabel={"查看"+mode} action={()=>a.push({kind:"lookup",mode,singer})}>
        <Text font={14} fontWeight="semibold" foregroundStyle={musicRed} frame={{width:55,height:36}} background={iconStyle} clipShape="capsule" contentShape="rect">{mode}</Text>
      </Button>)}
    </HStack>
    <ScrollView axes="horizontal" scrollIndicator="hidden">
      <LazyHStack spacing={13} padding={{horizontal:18}} alignment="top">
        {items.slice(0,16).map(s=><Button key={s.id} buttonStyle="plain" action={()=>a.push({kind:"detail",list:s})} accessibilityLabel={"打开歌单 "+s.name+" "+s.caption}>
          <VStack spacing={7} alignment="leading" frame={{width:w,alignment:"leading"}} contentShape="rect">
            <ZStack alignment="bottomTrailing" frame={{width:w,height:h}}>
              <Cover url={s.art} w={w} h={h} icon={group==="radio"?"dot.radiowaves.left.and.right":"music.note.list"}/>
              <HStack spacing={4} padding={{vertical:5,horizontal:8}} background="rgba(10,10,10,0.6)" clipShape="capsule" offset={{x:-8,y:-8}}>
                <Image systemName={live?"play.fill":group==="radio"?"dot.radiowaves.left.and.right":"music.note.list"} font={12} foregroundStyle="white"/>
                {live&&<Text font={12} fontWeight="semibold" foregroundStyle="white">{streamBadge(s)}</Text>}
              </HStack>
            </ZStack>
            <VStack spacing={3} alignment="leading">
              <Text font={15} fontWeight="semibold" {...titleFit} frame={{width:w,alignment:"leading"}}>{s.name}</Text>
              <HStack spacing={5} frame={{width:w,alignment:"leading"}}>
                {!!s.caption&&<Text font={13} foregroundStyle="secondaryLabel" {...oneLine}>{s.caption}</Text>}
                {live&&<Spacer/>}
                {live&&!!(s.date||s.tracks[0]?.date)&&<Text layoutPriority={1} font={12} foregroundStyle="secondaryLabel" lineLimit={1}>{s.date||s.tracks[0]?.date}</Text>}
              </HStack>
            </VStack>
          </VStack>
        </Button>)}
      </LazyHStack>
    </ScrollView>
  </VStack>
}
function ChannelRail({a,items}:{a:Actions,items:Singer[]}){
  return <VStack spacing={10} alignment="leading">
    <HStack padding={{horizontal:18}}><Line title="探索频道" more={()=>a.push({kind:"channels"})}/></HStack>
    <ScrollView axes="horizontal" scrollIndicator="hidden">
      <LazyHStack spacing={14} padding={{horizontal:18}}>
        {items.slice(0,10).map(t=><Button key={t.id} buttonStyle="plain" accessibilityLabel={"查看 "+t.name} action={()=>a.push({kind:"channel",singer:t})}>
          <VStack spacing={7} frame={{width:92}} contentShape="rect">
            <Cover url={t.photo} w={84} round icon="person.fill"/>
            <Text font={13} fontWeight="medium" lineLimit={1}>{t.name}</Text>
          </VStack>
        </Button>)}
      </LazyHStack>
    </ScrollView>
  </VStack>
}
const artistPageSize=3,scanLimit=3
function ArtistRows({a,singer,kind,hot}:{a:Actions,singer:Singer,kind:ArtistKind,hot?:SongCut[]}){
  const [tracks,set]=useState<SongCut[]>([])
  const [page,turn]=useState(0),[round,retry]=useState(0)
  const [busy,wait]=useState(true),[error,fail]=useState("")
  const cursor=useRef<Cursor|undefined>({offset:0})
  const start=page*artistPageSize
  useEffect(()=>{
    let alive=true
    async function scan(){
      let rows=tracks
      fail("")
      if((!error&&rows.length>=start+artistPageSize)||!cursor.current){wait(false);return}
      if(error&&cursor.current.offset===0&&!cursor.current.edge)rows=[]
      wait(true)
      try{
        for(let n=0;n<scanLimit&&cursor.current&&rows.length<start+artistPageSize;n++){
          const result=await artistPage(singer,kind,cursor.current)
          if(!alive)return
          const hits=result.tracks.filter(t=>t.channel===singer.id&&(kind==="全部"||artistKind(t,singer)===kind))
          rows=unique(rows.concat(hits.map(t=>t.artist||t.performer?t:{...t,artist:singer.name,performer:singer.alias})))
          cursor.current=result.more?result.next:undefined
          if(hits.length&&cursor.current&&rows.length<start+artistPageSize)set(rows)
        }
      }catch(e){
        if(!alive)return
        if(!rows.length&&kind==="全部")rows=(cachedLatest(singer.id)?.tracks||[]).filter(t=>t.channel===singer.id)
        fail(warning(e))
      }finally{if(alive){set(rows);wait(false)}}
    }
    void scan()
    return ()=>{alive=false}
  },[page,round,singer.id,kind])
  const shown=tracks.slice(start,start+artistPageSize)
  const next=start+artistPageSize<tracks.length
  const more=!!cursor.current
  return <VStack spacing={0} alignment="leading" padding={{horizontal:18}}>
    <HStack spacing={4} frame={{height:42}}>
      <Text font={14} foregroundStyle="secondaryLabel">最新发布</Text>
      <Spacer/>
      {!!hot?.length&&<Button buttonStyle="plain" action={()=>a.push({kind:"detail",list:playable(singer.name+" · 热门",hot)})}>
        <HStack spacing={4} frame={{height:42}} contentShape="rect"><Text font={14} fontWeight="semibold" foregroundStyle={musicRed}>热门歌曲</Text><Image systemName="chevron.right" font={11} foregroundStyle="secondaryLabel"/></HStack>
      </Button>}
      {busy&&<ProgressView controlSize="mini"/>}
      <Button buttonStyle="plain" disabled={!page||busy} accessibilityLabel="上一页" action={()=>turn(page-1)}><Image systemName="chevron.left" font={14} frame={{width:40,height:42}} contentShape="rect"/></Button>
      <Text font={13} monospacedDigit>{page+1}</Text>
      <Button buttonStyle="plain" disabled={busy||(!next&&!more)} accessibilityLabel="下一页" action={()=>next?turn(page+1):shown.length<artistPageSize?retry(n=>n+1):turn(page+1)}><Image systemName="chevron.right" font={14} frame={{width:40,height:42}} contentShape="rect"/></Button>
    </HStack>
    {shown.map(t=><VStack key={idOf(t)} spacing={0}><Divider/><Row compact a={a} t={t} tap={()=>a.pick(t)}/></VStack>)}
    {!!error?<Trouble message={error} retry={()=>retry(n=>n+1)}/>:!busy&&!shown.length&&<Text font={14} padding={10} foregroundStyle="secondaryLabel">{more?"本批暂无匹配，点右箭头继续":page?"已到末尾":"暂无匹配曲目"}</Text>}
  </VStack>
}
function ArtistTracks({a,singer,hot}:{a:Actions,singer:Singer,hot?:SongCut[]}){
  const [kind,select]=useState<ArtistKind>("全部")
  return <VStack spacing={2}>
    <HStack spacing={0} padding={4} background={iconStyle} clipShape="capsule">
      {artistKinds.map(k=><Button key={k} buttonStyle="plain" action={()=>select(k)}>
        <Text font={14} fontWeight="semibold" lineLimit={1} frame={{width:segmentWidth(a.w,4),height:36}}
          foregroundStyle={kind===k?musicRed:"secondaryLabel"} background={kind===k?"systemBackground":"clear"} clipShape="capsule" contentShape="rect">{k}</Text>
      </Button>)}
    </HStack>
    <ArtistRows key={singer.id+kind} a={a} singer={singer} kind={kind} hot={hot}/>
  </VStack>
}
function ArtistLibrary({a,singer}:{a:Actions,singer:Singer}){
  const [songs,set]=useState(()=>cachedHot(singer.id))
  useEffect(()=>{
    let alive=true
    hotSongs(singer.id).then(rows=>{if(alive)set(rows)}).catch(()=>{})
    return ()=>{alive=false}
  },[singer.id])
  return <ArtistTracks a={a} singer={singer} hot={songs}/>
}
function Shelves({a,data,singer}:{a:Actions,data:Discovery,singer?:Singer}){
  return <VStack alignment="leading" spacing={singer?20:26}>
    {(["live","mix","radio","community"] as Group[]).filter(g=>data[g].length).map(g=><Gallery key={g} a={a} group={g} items={data[g]} singer={singer}/>)}
    {!singer&&!!data.hot.length&&<VStack padding={{horizontal:18}} alignment="leading" spacing={3}>
      <HStack>
        <Line title="人气歌曲" more={()=>a.push({kind:"detail",list:playable("人气歌曲",data.hot)})}/>
        <Tool symbol="text.badge.plus" label="全部加入队列" tap={()=>a.add(playable("人气歌曲",data.hot))}/>
      </HStack>
      {data.hot.slice(0,4).map((t,i)=><Row key={t.id} a={a} t={t} compact tap={()=>a.play(playable("人气歌曲",data.hot),i)}/>)}
    </VStack>}
    {!!data.artists.length&&<ChannelRail a={a} items={data.artists}/>}
  </VStack>
}
function Trouble({message,retry}:{message:string,retry:()=>void}){
  return <VStack spacing={10} padding={14} frame={{maxWidth:"infinity"}}>
    <Text foregroundStyle="secondaryLabel">{message}</Text>
    <Button title="重新加载" action={retry}/>
  </VStack>
}
function Detail({a,initial,state}:{state:PageState,a:Actions,initial:Sequence}){
  const [list,set]=useState(()=>cachedSequence(initial)||initial)
  const [round,reload]=useState(0)
  const [error,fail]=useState("")
  const [busy,wait]=useState(!list.tracks.length)
  const [term,find]=useTerm(state)
  useEffect(()=>{
    if(!round&&initial.tracks.length)return
    let active=true
    wait(!!round||!list.tracks.length);fail("")
    readSequence(initial,!!round).then(s=>{if(active)set(s)}).catch(e=>{if(active)fail(warning(e))}).finally(()=>{if(active)wait(false)})
    return ()=>{active=false}
  },[round])
  const linked=list.kind==="live"&&list.tracks[0]
  const info=join(linked?undefined:list.caption,list.date,list.tracks.length?list.tracks.length+" 首":"")
  const q=term.trim().toLowerCase()
  const filtered=q?{...list,tracks:list.tracks.filter(t=>[t.title,t.artist,t.original].join(" ").toLowerCase().includes(q))}:list
  const w=Math.min(142,Math.floor(a.w*(a.w<360?.28:.33)))
  const buttonWidth=list.kind==="radio"?Math.min(340,a.w-36):Math.min(230,Math.floor((a.w-45)/2))
  return <VStack spacing={15} padding={{horizontal:18}} alignment="leading">
    <HStack spacing={14} alignment="center">
      <Cover url={list.art} w={w} icon="music.note.list"/>
      <VStack spacing={7} alignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>
        <Text font={a.w<360?19:21} fontWeight="heavy" {...titleFit} lineLimit={3}>{list.name}</Text>
        {linked&&<ArtistLink a={a} t={linked}/>}
        <Text font={13} lineLimit={2} foregroundStyle="secondaryLabel">{info}</Text>
        <HStack>
          {!!list.tracks.length&&<Tool symbol="plus" label="添加到歌单" tap={()=>void a.personal.collect(list.tracks,list.name)}/>}
          {!!list.id&&<Tool symbol="square.and.arrow.up" label="分享歌单" tap={()=>void ShareSheet.present([link(list)])}/>}
          {list.kind==="radio"&&<Tool symbol="arrow.clockwise" label="换一批" tap={()=>reload(i=>i+1)}/>}
        </HStack>
      </VStack>
    </HStack>
    {busy&&!list.tracks.length&&<ProgressView/>}
    {!!error&&<Trouble message={error} retry={()=>reload(i=>i+1)}/>}
    {!!list.tracks.length&&<HStack spacing={9}>
      <Button buttonStyle="plain" action={()=>a.play(list,0)}>
        <HStack spacing={8} frame={{width:buttonWidth,height:46}} background={a.accent} foregroundStyle="white" clipShape="capsule" contentShape="rect">
          <Image systemName="play.fill" font={15}/><Text font={16} {...oneLine} fontWeight="semibold">播放</Text>
        </HStack>
      </Button>
      {list.kind!=="radio"&&<Button buttonStyle="plain" action={()=>a.add(list)}>
        <HStack spacing={8} frame={{width:buttonWidth,height:46}} foregroundStyle={a.accent} background={iconStyle} clipShape="capsule" contentShape="rect">
          <Image systemName="text.badge.plus"/><Text font={16} {...oneLine} fontWeight="semibold">加入队列</Text>
        </HStack>
      </Button>}
    </HStack>}
    {list.tracks.length>8&&<TextField title="在歌单内查找" textFieldStyle="plain" value={term} onChanged={find} padding={12} background={iconStyle} clipShape="capsule"/>}
    <Rows key={q} a={a} list={filtered}/>
  </VStack>
}
function More({a,group,state={}}:{state?:PageState,a:Actions,group:MusicGroup|"channels"}){
  const [offset,next]=useState(0),[more,has]=useState(false)
  const [items,set]=useState<(Sequence|Singer)[]>([]),[following,setFollowing]=useState(0)
  const [error,fail]=useState(""),[busy,wait]=useState(true),[round,retry]=useState(0)
  const [term,find]=useTerm(state)
  useEffect(()=>{
    let active=true
    wait(true);fail("")
    const req:Promise<{list:(Sequence|Singer)[],more:boolean,next:number}>=group==="channels"?moreChannels(offset):moreLists(group,offset)
    req.then(({list,more,next})=>{
      if(!active)return
      set(old=>[...new Map<string,Sequence|Singer>([...old,...list].map(s=>[s.id,s])).values()])
      setFollowing(next);has(more)
    }).catch(e=>{if(active)fail(warning(e))}).finally(()=>{if(active)wait(false)})
    return ()=>{active=false}
  },[offset,round])
  const q=term.trim().toLowerCase()
  const visible=items.filter(t=>(t.name+" "+("kind" in t?t.caption:t.alias)).toLowerCase().includes(q))
  return <LazyVStack padding={{horizontal:18}} spacing={6}>
    <Text font={13} foregroundStyle="secondaryLabel">{q?"已匹配 "+visible.length+" 项":"已加载 "+items.length+" 项"}</Text>
    <TextField title="筛选当前列表" value={term} onChanged={find} textFieldStyle="plain" padding={12} background={iconStyle} clipShape="capsule"/>
    {visible.map(t=><Button key={t.id} buttonStyle="plain" action={()=>a.push("kind" in t?{kind:"detail",list:t}:{kind:"channel",singer:t})}>
      <HStack spacing={12} frame={{maxWidth:"infinity",minHeight:66}} contentShape="rect">
        <Cover url={"kind" in t?t.art:t.photo} w={55} round={!("kind" in t)}/>
        <VStack spacing={3} alignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>
          <Text font={16} fontWeight="semibold" {...titleFit}>{t.name}</Text>
          <Text font={13} foregroundStyle="secondaryLabel" lineLimit={1}>{"kind" in t?t.caption:t.alias}</Text>
        </VStack>
        <Image systemName="chevron.right" font={13} foregroundStyle="secondaryLabel"/>
      </HStack>
    </Button>)}
    {busy?<ProgressView/>:error?<Trouble message={error} retry={()=>retry(n=>n+1)}/>:more?<Button title="加载更多" action={()=>next(following)}/>:!visible.length?<Text padding={18}>暂无结果</Text>:null}
  </LazyVStack>
}
function SearchRows({a,text,channel,preference,mode="全部"}:{preference?:{current?:SongOrder},a:Actions,text:string,channel?:string,mode?:"MV"|"歌回"|"全部"}){
  const [cursor,move]=useState<Cursor>({offset:0}),[following,offer]=useState<Cursor>()
  const [order,sort]=useState<SongOrder>(preference?.current&&(text||preference.current!=="相关度")?preference.current:text?"相关度":"最新发布")
  const [total,count]=useState<number>()
  const {offset,edge}=cursor
  const choices:SongOrder[]=text?["相关度","最新发布","最早发布"]:["最新发布","最早发布"]
  const [tracks,set]=useState<SongCut[]>([]),[busy,wait]=useState(true),[error,fail]=useState(""),[round,retry]=useState(0)
  useEffect(()=>{
    let active=true
    wait(true);fail("")
    const search=!!text||mode!=="全部"||order==="最早发布"
    const saved=!search&&!offset&&!edge?cachedLatest(channel):undefined
    if(saved){set(saved.tracks);count(saved.total);offer(saved.more?saved.next:undefined)}
    const cached=search?cachedSearch(text,offset,mode,channel,order,edge):undefined
    const run=()=>{
      const req=cached?Promise.resolve(cached):search?songSearch(text,offset,mode,channel,order,edge):latest({channel,offset})
      req.then(res=>{
        if(!active)return
        set(old=>unique(!offset&&!edge?res.tracks:old.concat(res.tracks)))
        if(!edge)count(res.total)
        offer(res.more?res.next:undefined)
      }).catch(e=>{if(active)fail(warning(e))}).finally(()=>{if(active)wait(false)})
    }
    const job=!cached&&text&&!offset&&!edge&&!round?setTimeout(run,240):undefined
    if(job===undefined)run()
    return ()=>{active=false;if(job!==undefined)clearTimeout(job)}
  },[cursor,order,round,text,mode,channel])
  const name=text||(mode==="全部"?"全部曲目":mode)
  const capped=following&&following.offset>9970&&(!!text||mode!=="全部"||order==="最早发布")
  return <VStack spacing={7} alignment="leading">
    <HStack>
      <Menu buttonStyle="plain" label={<HStack spacing={5} padding={{vertical:9}} contentShape="rect">
        <Text fontWeight="semibold" font={14}>{order}</Text><Image systemName="chevron.down" font={11}/>
      </HStack>}>
        {choices.map(k=><Button key={k} title={k} action={()=>{
          if(k===order)return
          if(preference)preference.current=k
          sort(k);move({offset:0});offer(undefined);count(undefined);set([]);wait(true);fail("")
        }}/>)}
      </Menu><Spacer/>
      <Text font={12} foregroundStyle="secondaryLabel">{total!=null?"共 "+total+" 首":"已加载 "+tracks.length+" 首"}</Text>
    </HStack>
    {!!tracks.length&&<Rows key={order} a={a} list={playable(name,tracks)} cap={tracks.length}/>}
    {busy?<ProgressView/>:error?<Trouble message={error} retry={()=>retry(n=>n+1)}/>:capped?<Text foregroundStyle="secondaryLabel">已到检索上限，请缩小范围或更换排序</Text>:following?<Button title={order==="相关度"?"更多歌曲":order==="最早发布"?"加载更新的歌曲":"加载更早的歌曲"} padding={8} action={()=>move(following)}/>:!tracks.length?<Text font={14} foregroundStyle="secondaryLabel">没有找到歌曲</Text>:null}
  </VStack>
}
function Search({a,seed="",initial="全部",singer,state}:{state:PageState,a:Actions,seed?:string,initial?:"全部"|"歌回"|"MV",singer?:Singer}){
  const preference=state
  const [query,edit]=useTerm(state,seed),[mode,select]=useState<"全部"|"歌回"|"MV">(state.mode??initial)
  const text=query.trim()
  return <VStack spacing={14} padding={{horizontal:18}} alignment="leading">
    <HStack padding={11} background={iconStyle} clipShape="capsule">
      <Image systemName="magnifyingglass"/><TextField title={singer?"在这位艺人的作品中查找":"曲名、演唱者或原唱"} value={query} onChanged={edit} textFieldStyle="plain"/>
      {!!query&&<Button buttonStyle="plain" action={()=>edit("")}><Image systemName="xmark.circle.fill"/></Button>}
    </HStack>
    <HStack spacing={0} padding={4} background={iconStyle} clipShape="capsule">
      {(["全部","歌回","MV"] as const).map(k=><Button key={k} buttonStyle="plain" action={()=>{state.mode=k;select(k)}}>
        <Text frame={{width:segmentWidth(a.w),height:36}} font={14} fontWeight="semibold" background={mode===k?"systemBackground":undefined} clipShape="capsule" contentShape="rect">{k}</Text>
      </Button>)}
    </HStack>

    <SearchRows preference={preference} a={a} text={text} key={text+":"+mode+":"+(singer?.id||"")} mode={mode} channel={singer?.id}/>
  </VStack>
}
function Channel({a,singer}:{a:Actions,singer:Singer}){
  const [data,set]=useState(()=>cache<Discovery>(singer.id)?.value),[error,fail]=useState(""),[round,retry]=useState(0)
  useEffect(()=>{
    let active=true
    fail("")
    musicHome(round>0,singer.id,first=>{if(active)set(first)}).then(v=>{if(active)set(v)}).catch(e=>{if(active)fail(warning(e))})
    return ()=>{active=false}
  },[round,singer.id])
  const theme=memberTheme(getOrg(),singer.id,false,singer.name,singer.alias)
  return <VStack spacing={18}>
    <VStack spacing={12} padding={{horizontal:18,top:12}}>
      <ChannelArt key={singer.id} id={singer.id}/>
      <ZStack padding={3} background={theme.color} clipShape="circle"><Cover url={singer.photo} w={94} round icon="person.fill"/></ZStack>
      <ChannelInfo key={singer.id} id={singer.id} heading={singer} share/>
    </VStack>
    <ArtistTracks key={singer.id} a={a} singer={singer} hot={data?.hot}/>
    {data?<Shelves data={data} a={a} singer={singer}/>:error?<Trouble message={error} retry={()=>retry(n=>n+1)}/>:<ProgressView/>}
    <VStack padding={{horizontal:18}} spacing={8} alignment="leading">
      <Line title="搜索艺人曲目" more={()=>a.push({kind:"lookup",singer})}/>
    </VStack>
  </VStack>
}
function Upcoming({a,q,change,open,waiting=false}:{a:Actions,q:Order,change:(v:Order)=>void,open?:()=>void,waiting?:boolean}){
  const t=q.song,list=upcoming(q),radio=q.source.kind==="radio"
  return <VStack spacing={10}>
    <Text font={13} lineLimit={1} foregroundStyle="secondaryLabel" frame={{maxWidth:"infinity",alignment:"leading"}}>{q.source.name}</Text>
    <HStack><Line title="即将播放"/><Text font={13} layoutPriority={1} {...oneLine} foregroundStyle="secondaryLabel">{list.length+" 首"}</Text>
      <Menu buttonStyle="plain" disabled={waiting} accessibilityLabel="播放队列选项" label={<Image systemName="ellipsis.circle" font={21} frame={{width:44,height:44}} contentShape="rect"/>}>
        <Button title="存为歌单" action={()=>void a.personal.nameList([t,...list])}/>
        {!!a.personal.lists.length&&<Button title="添加到已有歌单" action={()=>void a.personal.collect([t,...list])}/>}
        {!!list.length&&<Button title="清空待播" action={()=>change({...q,manual:[],next:[],repeat:"none",source:playable(t.title,[t])})}/>}
      </Menu>
    </HStack>
    {!list.length&&<Text foregroundStyle="secondaryLabel">{radio?"下一批将在播完后加载":q.finished?"播放完毕":"队列中没有更多歌曲"}</Text>}
    <LazyVStack spacing={4} disabled={waiting}>
      {list.map((s,i)=><HStack spacing={8} key={s.id+":"+i}>
        <TrackCell a={a} t={s} queued tap={()=>{change(select(q,i));open?.()}}/>
        <Menu buttonStyle="plain" accessibilityLabel={s.title+" 待播选项"} label={<Image systemName="ellipsis" frame={{width:44,height:44}} contentShape="rect"/>}>
          {i>0&&<Button title="下一首播放" action={()=>change(playNext(q,i))}/>}
          <Button title="添加到歌单" action={()=>void a.personal.collect([s])}/>
          <Button title="移出队列" action={()=>change(remove(q,i))}/>
        </Menu>
      </HStack>)}
    </LazyVStack>
  </VStack>
}

function playerTitle(title:string){
  // Put the translation or version on its own line without changing track metadata.
  const split=title.match(/^(.+?)\s+\/\s+(.+)$/)||title.match(/^(.+?)\s+(\([^()]*\bver\.?\))$/i)
  if(!split)return {name:title}
  return {name:split[1],variant:split[2]}
}
function playerLayout(width:number,height:number,platforms:boolean){
  const compact=height<660
  const inset=width<360?14:18
  const reserve=(compact?416:442)-(platforms?0:69)
  const side=Math.round(Math.max(110,Math.min(430,width-inset*2,height-reserve)))
  const gap=Math.min(20,Math.max(7,Math.floor((height-side-reserve+49)/7)))
  return {side,gap,inset,compact}
}
function Player({barBottom,queueVisible,reveal,mini,expand,stop,videoMode,setVideo,q,change,done,a,remember,height,resume}:{barBottom:number,queueVisible:boolean,reveal:(v:boolean)=>void,mini:boolean,expand:()=>void,stop:()=>void,videoMode:boolean,setVideo:(v:boolean)=>void,q:Order,resume:{current?:{revision:number,seconds:number}},change:(v:Order)=>void,done:()=>void,a:Actions,remember:(t:SongCut)=>void,height:number}){
  const t=q.song,radio=q.source.kind==="radio"
  // Snapshot the time only on mounting or switching songs. Updating position
  // during playback must not reload the visible player.
  const position=useMemo(()=>{
    const p=resume.current
    return p?.revision===q.revision&&p.seconds>=t.start&&(!t.end||p.seconds<t.end-2)?p.seconds:t.start
  },[q.revision])
  const [waiting,busy]=useState(false),[failure,fail]=useState("")
  const active=useRef(true),running=useRef(false),recorded=useRef(-1)
  useEffect(()=>()=>{active.current=false},[])
  const control=useRef<(play:boolean|number|"restoreSound")=>void>()
  const [progress,setProgress]=useState({revision:q.revision,seconds:position})
  const drag=useRef<number>()
  useEffect(()=>{drag.current=undefined},[q.revision])
  const length=Math.max(0,(t.end??t.start)-t.start)
  const elapsed=Math.max(0,Math.min(length,(progress.revision===q.revision?progress.seconds:position)-t.start))
  function seek(){
    if(drag.current===undefined)return
    const target=drag.current
    drag.current=undefined
    control.current?.(target)
  }
  const [started,mark]=useState(-1)
  const [ready,loaded]=useState(-1)
  const audible=started===q.revision&&!q.finished
  const video=videoMode
  const {name,variant}=playerTitle(t.title)
  const retry=useRef<()=>void>()
  const [buffer,setBuffer]=useState("")
  const [issue,reportIssue]=useState("")
  const platforms=useMemo(()=>originalMV(t),[t])
  const [resolved,resolve]=useState<{song:SongCut,links:[string,string][]}>()
  useEffect(()=>{
    if(mini||!platforms||!a.findRelease||resolved?.song===t||t.platforms?.some(([n])=>n==="Apple Music"||n==="Spotify"))return
    let active=true
    const {artist,titles}=songNames(t)
    const timer=setTimeout(()=>{
      if(active)void a.findRelease?.(artist,titles).then(links=>{
        if(active)resolve({song:t,links})
      }).catch(()=>{})
    },350)
    return ()=>{active=false;clearTimeout(timer)}
  },[t,mini,platforms])
  const links=resolved?.song===t?[...resolved.links,...(t.platforms||[])]:t.platforms||[]
  const target=songTarget(t)
  const fullHeight=height+a.top+a.bottom
  const {side,gap,inset,compact}=playerLayout(a.w,height-(issue&&!video?52:0),platforms)
  // Keep one media viewport across mode changes, even while the cover is visible.
  const screen=Math.max(202,Math.min(a.w*9/16,height*.54))
  const segment=Math.max(44,Math.min(78,(a.w-232)/2))
  const swap=useMemo(()=>Animation.spring({duration:.28,bounce:.025}),[])
  const modeMotion={animation:swap,value:queueVisible?"queue":video?"video":"song"}
  function togglePlayback(){
    if(q.finished){change({...q,revision:q.revision+1,finished:false});return}
    control.current?.(!audible)
  }
  const [resumeOnReturn,setResumeOnReturn]=useState(()=>!isMacHost&&Storage.get<boolean>("dex_resume_on_return")!==false)
  const showStage=!mini&&video&&!queueVisible
  async function openVideo(){
    const dest=mediaTarget(t.video,t.start+elapsed,t.end)
    if(!dest||!await Safari.openURL(dest.url).catch(()=>false))await Dialog.alert("未能打开 YouTube")
  }
  const pending=(ready!==q.revision||!!buffer&&!audible)&&!issue&&!q.finished
  const canSkip=!!(radio||q.manual.length||q.next.length||q.repeat==="all")
  const retryable=issue.includes("重新加载")||issue.includes("重试")
  // A second tap should resume the live frame, not restart the whole queue.
  useEffect(()=>{
    a.continueSong.current=revision=>{
      if(q.revision!==revision||q.finished||retryable||issue&&!issue.startsWith("自动播放受限"))return false
      if(!audible&&!pending){
        if(!control.current)return false
        control.current(true)
      }
      return true
    }
    return ()=>{a.continueSong.current=undefined}
  },[q.revision,q.finished,retryable,issue,audible,pending])
  const subtitle=issue.startsWith("自动播放受限")?"点播放键继续":issue?issue.split("，")[0]:failure?"电台加载失败，点此查看":waiting?"正在加载下一首…":buffer||pending?buffer||"正在缓冲…":q.finished?"播放完毕":a.notice||t.artist
  const diameter=compact?58:66
  const trackWidth=a.w-2*inset
  const played=(trackWidth-8)*elapsed/Math.max(length,1)
  const jump=(offset:number)=>{
    drag.current=t.start+Math.max(0,Math.min(length-1,Math.floor(elapsed+offset)))
    setProgress({revision:q.revision,seconds:drag.current})
    seek()
  }
  const transport=(label:string,icon:string,tap:()=>void,main=false,disabled=false)=>{
    const size=main?diameter:compact?46:52
    return <Button disabled={disabled} buttonStyle="plain" accessibilityLabel={label} action={tap}>
      <Image systemName={icon} font={mini?18:main?26:22} foregroundStyle={disabled?"secondaryLabel":!mini&&main?"white":"label"}
        frame={{width:mini?44:size,height:mini?48:size}} background={!mini&&main?musicRed:"clear"} clipShape="capsule" contentShape="rect"/>
    </Button>
  }
  const playButton=retryable?transport("重试播放","arrow.clockwise",()=>retry.current?.(),true):pending?<Button buttonStyle="plain" accessibilityLabel="重新加载播放" action={()=>retry.current?.()}>
    <ProgressView frame={{width:mini?44:diameter,height:mini?48:diameter}} background={mini?"clear":iconStyle} clipShape="capsule" contentShape="rect"/>
  </Button>:transport(audible?"暂停":"播放",audible?"pause.fill":"play.fill",togglePlayback,true)
  async function skip(byHand:boolean){
    if(running.current||(byHand&&!canSkip))return
    const v=advance(q,byHand)
    if(!v.finished||!radio){if(v.finished&&byHand)control.current?.(false);change(v);return}
    running.current=true;busy(true);fail("")
    try{
      const batch=await readSequence(q.source,true)
      if(active.current)change({...start(batch,0,q),history:[q.song,...q.history].slice(0,100)})
    }catch(e){if(active.current)fail(warning(e))}
    finally{running.current=false;if(active.current)busy(false)}
  }
  const barWidth=dockWidth(a.w), progressWidth=Math.max(0,barWidth-196)
  const motionTap=useRef<()=>void>()
  const toggleSheet=()=>motionTap.current?.()
  return <PlayerMotion mini={mini} video={showStage} showQueue={reveal} bottom={barBottom} width={a.w} height={height} barWidth={barWidth}
    side={side} gap={gap} cover={size=><Cover url={t.art} w={size}/>} art={t.art} title={t.title} artist={t.artist} revision={q.revision}
    fraction={elapsed/Math.max(1,length)} playing={audible} pending={pending} accent={musicRed}
    queue={queueVisible} expand={expand} collapse={done} trigger={motionTap}>
  <ZStack alignment="top" frame={{width:mini?barWidth:a.w,height:mini?54:height}} clipShape={mini?rect(27):undefined}>
    <VStack spacing={0} frame={{width:mini?barWidth:a.w,height:mini?undefined:height}} foregroundStyle="label"
    glassEffect={mini&&glassBar} clipShape={mini?rect(27):undefined} background={mini?(glassBar?"rgba(255,255,255,0.72)":"regularMaterial"):<ZStack offset={{x:0,y:(a.bottom-a.top)/2}} allowsHitTesting={false} accessibilityHidden>
      <ZStack frame={{width:a.w,height:fullHeight}} clipped>
      <RoundedRectangle cornerRadius={0} fill={playerBase}/>
      {!!t.art&&<Picture priority key={t.art} imageUrl={t.art} resizable scaleToFill frame={{width:a.w,height:fullHeight*1.55}} blur={48} opacity={.85}/>}
      <RoundedRectangle cornerRadius={0} fill={{colors:["rgba(255,255,255,0.70)","rgba(255,255,255,0.86)",playerBase],startPoint:"top",endPoint:"bottom"}}/>
      </ZStack>
    </ZStack>}>
    <HStack spacing={6} padding={{horizontal:12}} frame={{height:mini?0:52}} clipped opacity={mini?0:1} accessibilityHidden={mini} allowsHitTesting={!mini}>
      <HStack frame={{width:94,alignment:"leading"}}><Tool label={queueVisible?"返回播放":"收起播放器"} symbol={queueVisible?"chevron.left":"chevron.down"} tap={toggleSheet}/></HStack>
      <Spacer minLength={0}/>
      <ZStack alignment="leading" padding={4} background={iconStyle} clipShape="capsule">
        <RoundedRectangle cornerRadius={18} fill={musicRed} frame={{width:segment,height:36}}
          offset={{x:video?segment:0,y:0}} animation={{animation:swap,value:video}} allowsHitTesting={false}/>
        <HStack spacing={0}>
          {[false,true].map(v=><Button key={String(v)} buttonStyle="plain" accessibilityLabel={v?(t.mv?"观看 MV":"观看歌回"):"歌曲模式"} action={()=>{if(queueVisible)reveal(false);if(v!==video)setVideo(v)}}>
            <Text font={14} fontWeight="semibold" frame={{width:segment,height:36}} foregroundStyle={video===v?"white":"label"} contentShape="rect">{v?(t.mv?"MV":"歌回"):"歌曲"}</Text>
          </Button>)}
        </HStack>
      </ZStack>
      <Spacer minLength={0}/>
      <Button buttonStyle="plain" accessibilityLabel="在 YouTube 打开" action={()=>void openVideo()}>
        <VStack frame={{width:44,height:44}} contentShape="rect"><YouTubeIcon/></VStack>
      </Button>
      <Menu buttonStyle="plain" accessibilityLabel="更多操作" label={<Image systemName="ellipsis" font={18} frame={{width:44,height:44}} contentShape="rect"/>}>
        {!isMacHost&&<Button title={resumeOnReturn?"关闭返回续播":"开启返回续播"} systemImage="play.circle" action={()=>{
          Storage.set("dex_resume_on_return",!resumeOnReturn)
          setResumeOnReturn(!resumeOnReturn)
        }}/>}
        <Button title="恢复播放器声音" systemImage="speaker.wave.3.fill" action={()=>control.current?.("restoreSound")}/>
        <Button title="后退十秒" disabled={length<=1} systemImage="gobackward.10" action={()=>jump(-10)}/>
        <Button title="前进十秒" disabled={length<=1} systemImage="goforward.10" action={()=>jump(10)}/>
        <Button title="查看演唱者" systemImage="person" action={()=>visitArtist(a,t)}/>
        {!!t.original&&<Text>{"原唱 · "+t.original}</Text>}
      </Menu>
    </HStack>
    <RoundedRectangle cornerRadius={0} fill="clear" animation={modeMotion} frame={{height:showStage?screen+(issue?78:0):0}} allowsHitTesting={false}/>

    {mini?<VStack spacing={0}>
      <HStack spacing={0} padding={{horizontal:9}} frame={{height:54}}>
      <VStack spacing={0} frame={{maxWidth:"infinity"}}>
        <BarTitle animated a={a} t={t} title={t.title} expand={toggleSheet} status={subtitle===t.artist?undefined:subtitle}/>
        <HStack spacing={0} frame={{width:progressWidth,height:2}} background="rgba(128,128,128,0.18)" allowsHitTesting={false}>
          <RoundedRectangle cornerRadius={1} fill={musicRed} frame={{width:length?progressWidth*(q.finished?1:Math.min(1,elapsed/length)):0,height:2}}/>
          <Spacer minLength={0}/>
        </HStack>
      </VStack>
      {playButton}
      {transport("下一首","forward.end.fill",()=>void skip(true),false,!canSkip||waiting)}
      <Button buttonStyle="plain" accessibilityLabel="收起并停止" action={stop}>
        <Image systemName="xmark" font={14} foregroundStyle="secondaryLabel" frame={{width:44,height:48}} contentShape="rect"/>
      </Button>
      </HStack>
    </VStack>:
    <ScrollView frame={{maxHeight:"infinity"}} scrollIndicator="hidden">
      <VStack spacing={gap} padding={{top:gap,horizontal:inset,bottom:12}} frame={{width:a.w}}>
        <ZStack animation={modeMotion} frame={{height:queueVisible?Math.max(side,180):video?0:side}} clipped>
        {queueVisible?<VStack spacing={8} transition={Transition.opacity().combined(Transition.offset({x:0,y:64}))}>
          <ScrollView frame={{height:Math.max(side,180)-9}}>
          <Upcoming a={a} q={q} change={change} waiting={waiting} open={()=>reveal(false)}/>
          </ScrollView>
          <Divider/>
        </VStack>:!video&&<VStack transition={Transition.opacity().combined(Transition.offset({x:0,y:-24}))}><Cover url={t.art} w={side} priority/></VStack>}
        </ZStack>
        <HStack spacing={10}>
          <VStack alignment="leading" spacing={5} frame={{maxWidth:"infinity",alignment:"leading"}}>
            {variant?<VStack alignment="leading" spacing={2} accessibilityLabel={t.title}>
              <Text font={compact?18:21} fontWeight="bold" lineLimit={1} minScaleFactor={.76}>{name}</Text>
              <Text font={15} fontWeight="medium" foregroundStyle="rgba(0,0,0,0.70)" {...oneLine}>{variant}</Text>
            </VStack>:<Text font={compact?18:21} fontWeight="bold" {...titleFit}>{name}</Text>}
            <ArtistLink a={a} t={t} size={16}/>
          </VStack>
          {!platforms&&<Button buttonStyle="plain" accessibilityLabel={"在 YouTube Music "+target.version+" "+t.title} action={()=>void openYouTubeMusic(target.url)}>
            <ZStack frame={{width:44,height:44}} contentShape="rect">
              <MusicIcon/>
            </ZStack>
          </Button>}
          <Button buttonStyle="plain" accessibilityLabel="收藏歌曲" action={()=>a.toggle(t)}>
            <Image systemName={a.saved.has(idOf(t))?"heart.fill":"heart"} font={19} foregroundStyle={a.saved.has(idOf(t))?musicRed:"label"} frame={{width:44,height:44}} contentShape="rect"/>
          </Button>
        </HStack>
        {platforms&&<PlatformRow width={trackWidth} title={t.title} links={releaseLinks(links,t)}/>}
        {!!issue&&!showStage&&<HStack>
          <Text font={13} foregroundStyle="secondaryLabel" lineLimit={2}>{issue}</Text>
          <Spacer/>
          <Button buttonStyle="plain" action={()=>{reveal(false);setVideo(true)}}><Text font={14} foregroundStyle={musicRed} frame={{width:68,height:44}}>更多选项</Text></Button>
        </HStack>}
        <HStack spacing={6} disabled={waiting}>
          {[
            {label:"切换即将播放",title:queueVisible?"返回播放":"即将播放",icon:"list.bullet",tap:()=>reveal(!queueVisible)},
            {label:"添加到歌单",title:"歌单",icon:"text.badge.plus",tap:()=>void a.personal.collect([t])},
            {label:"分享曲目",title:"分享",icon:"square.and.arrow.up",tap:()=>void ShareSheet.present([songURL(t)])}
          ].map(item=><Button key={item.label} buttonStyle="plain" accessibilityLabel={item.label} action={item.tap}>
            <HStack spacing={4} frame={{width:Math.floor((trackWidth-12)/3),height:44}} background={iconStyle} clipShape="capsule" contentShape="rect">
              <Image systemName={item.icon} font={a.w<350?13:15}/><Text font={13} fontWeight="medium" {...oneLine}>{item.title}</Text>
            </HStack>
          </Button>)}
        </HStack>
        {length>1&&<VStack spacing={0}>
          <ZStack frame={{height:44}}>
            <ZStack frame={{width:trackWidth,height:44}} allowsHitTesting={false} accessibilityHidden>
              <RoundedRectangle cornerRadius={2} fill="rgba(0,0,0,0.14)" frame={{width:trackWidth,height:3}}/>
              <HStack spacing={0}>
                <RoundedRectangle cornerRadius={2} fill={musicRed} frame={{width:played,height:3}}/>
                <RoundedRectangle cornerRadius={4} fill={musicRed} frame={{width:8,height:8}}/>
                <Spacer minLength={0}/>
              </HStack>
            </ZStack>
            <Slider min={0} max={length} step={1} tint="white" opacity={.011} frame={{height:44}} accessibilityLabel="播放进度" value={elapsed} onChanged={value=>{
              const seconds=t.start+Math.min(length-1,Math.max(0,Math.floor(value)))
              drag.current=seconds
              setProgress({revision:q.revision,seconds})
            }} onEditingChanged={editing=>{if(!editing)seek()}}/>
          </ZStack>
          <HStack>
            <Text font={12} foregroundStyle="rgba(0,0,0,0.65)">{duration(elapsed)}</Text><Spacer/>
            {!!buffer&&<Text font={12} {...oneLine}>{buffer}</Text>}
            <Spacer/><Text font={12} foregroundStyle="rgba(0,0,0,0.65)">{duration(length)}</Text>
          </HStack>
        </VStack>}
        <HStack spacing={0} frame={{maxWidth:370}} disabled={waiting}>
          {radio?<Spacer minLength={46}/>:<Button buttonStyle="plain" accessibilityLabel="随机播放" action={()=>change(toggleShuffle(q))}>
            <Image systemName="shuffle" font={19} foregroundStyle={q.shuffle?musicRed:"secondaryLabel"} frame={{width:46,height:46}} contentShape="rect"/>
          </Button>}
          <Spacer minLength={0}/>
          {transport("上一首","backward.end.fill",()=>change(previous(q)))}
          <Spacer minLength={0}/>
          {playButton}
          <Spacer minLength={0}/>
          {transport("下一首","forward.end.fill",()=>void skip(true),false,!canSkip||waiting)}
          <Spacer minLength={0}/>
          <Button buttonStyle="plain" accessibilityLabel="循环模式" action={()=>change(cycle(q))}>
            <Image systemName={q.repeat==="one"?"repeat.1":"repeat"} font={19} foregroundStyle={q.repeat!=="none"?musicRed:"secondaryLabel"} frame={{width:46,height:46}} contentShape="rect"/>
          </Button>
        </HStack>
          {waiting&&<ProgressView/>}
          {!!failure&&<Trouble message={failure} retry={()=>void skip(true)}/>}

      </VStack>
    </ScrollView>}
  </VStack>
    <RoundedRectangle cornerRadius={27} fill="#FFFFFF" frame={{width:barWidth,height:54}} opacity={mini?1:0} zIndex={-0.5} allowsHitTesting={false}/>
    <VStack key="media" offset={{x:0,y:showStage?52:0}} frame={{width:mini?barWidth:a.w,height:mini?54:screen+(showStage&&issue?78:0)}} clipped zIndex={showStage?1:-1} accessibilityHidden={!showStage} allowsHitTesting={showStage}>
      <MediaStage resumeOnReturn={resumeOnReturn} retry={retry} clipStart={t.start} onBuffer={setBuffer} onMessage={reportIssue} height={screen} control={control} revision={q.revision} id={t.video} start={position} end={t.end} auto
        onPosition={seconds=>{if(drag.current!==undefined||resume.current?.revision===q.revision&&resume.current.seconds===seconds&&progress.seconds===seconds)return;setProgress({revision:q.revision,seconds});resume.current={revision:q.revision,seconds};checkpoint(q,seconds)}}
        onPause={()=>{loaded(q.revision);mark(-1)}}
        onStart={()=>{loaded(q.revision);mark(q.revision);if(recorded.current!==q.revision){recorded.current=q.revision;remember(t)}}}
        onEnd={()=>{mark(-1);void skip(false)}}/>
    </VStack>
  </ZStack>
  </PlayerMotion>
}
const listKey="dex_personal_lists_v1"
function usePersonalLists(){
  const [lists,set]=useState(()=>(Storage.get<PersonalList[]>(listKey)||[]).map(p=>({...p,tracks:p.tracks.map(performanceCut)})))
  const current=useRef(lists)
  function commit(next:PersonalList[]){
    if(Storage.set(listKey,next)===false){
      void Dialog.alert("未能保存歌单，请检查本机存储空间")
      return false
    }
    current.current=next
    set(next)
    return true
  }
  function update(id:string,edit:(list:PersonalList)=>PersonalList){
    return commit(current.current.map(item=>item.id===id?edit(item):item))
  }
  async function nameList(tracks:SongCut[],existing?:PersonalList,suggestion=""){
    const name=(await Dialog.prompt({title:existing?"重命名歌单":"新建歌单",placeholder:"歌单名称",
      defaultValue:existing?.name||suggestion,selectAll:true,confirmLabel:"保存",cancelLabel:"取消"}))?.trim()
    if(!name)return
    if(current.current.some(p=>p.id!==existing?.id&&p.name.toLowerCase()===name.toLowerCase())){
      await Dialog.alert("已有同名歌单，请换一个名称")
      return
    }
    if(existing)return update(existing.id,p=>({...p,name}))
    return commit([{id:String(Date.now()),name,tracks:unique(tracks)},...current.current])
  }
  async function collect(tracks:SongCut[],suggestion=""){
    const choices=current.current
    if(!choices.length)return nameList(tracks,undefined,suggestion)
    const index=await Dialog.actionSheet({title:"添加到歌单",actions:[{label:"新建歌单"},...choices.map(p=>({label:p.name+" · "+p.tracks.length+" 首"}))]})
    if(index==null)return
    if(index===0)return nameList(tracks,undefined,suggestion)
    const target=choices[index-1]
    if(!target)return
    const next=unique(target.tracks.concat(tracks))
    if(next.length===target.tracks.length){await Dialog.alert("所选曲目已在歌单中");return}
    return update(target.id,p=>({...p,tracks:unique(p.tracks.concat(tracks))}))
  }
  async function erase(p:PersonalList){
    if(await Dialog.confirm({title:"删除歌单",message:"确定删除「"+p.name+"」？当前播放和收藏会保留。"}))
      return commit(current.current.filter(item=>item.id!==p.id))
    return false
  }
  return {lists,update,nameList,collect,erase}
}

function Personal({a,id,back}:{a:Actions,id:string,back:()=>void}){
  const [limit,show]=useState(40)
  const p=a.personal.lists.find(item=>item.id===id)
  if(!p)return null
  const list=playable(p.name,p.tracks)
  return <VStack padding={{horizontal:18}} spacing={14}>
    <HStack spacing={14}>
      <Cover url={list.art} w={92} icon="music.note.list"/>
      <VStack alignment="leading" spacing={6} frame={{maxWidth:"infinity",alignment:"leading"}}>
        <Text font={a.w<360?19:21} fontWeight="bold" {...titleFit} lineLimit={3}>{p.name}</Text>
        <Text foregroundStyle="secondaryLabel">{p.tracks.length+" 首"}</Text>
      </VStack>
      <Menu buttonStyle="plain" label={<Image systemName="ellipsis" frame={{width:42,height:44}} contentShape="rect"/>}>
        <Button title="重命名" action={()=>void a.personal.nameList([],p)}/>
        <Button title="删除歌单" action={()=>void a.personal.erase(p).then(ok=>{if(ok)back()})}/>
      </Menu>
    </HStack>
    {!!p.tracks.length&&<HStack spacing={10}>
      <Button buttonStyle="plain" action={()=>a.play(list,0,true)}>
        <Text font={16} {...oneLine} fontWeight="semibold" foregroundStyle="white" frame={{width:Math.floor((a.w-46)/2),height:46}} background={musicRed} clipShape="capsule" contentShape="rect">播放全部</Text>
      </Button>
      <Button buttonStyle="plain" action={()=>a.add(list)}>
        <Text font={16} {...oneLine} fontWeight="semibold" foregroundStyle={musicRed} frame={{width:Math.floor((a.w-46)/2),height:46}} background={iconStyle} clipShape="capsule" contentShape="rect">加入队列</Text>
      </Button>
    </HStack>}
    <Button title="搜索歌曲" systemImage="magnifyingglass" buttonStyle="plain" action={()=>a.push({kind:"lookup"})}/>
    {!p.tracks.length&&<Text foregroundStyle="secondaryLabel">点歌曲旁的「…」添加到歌单</Text>}
    <LazyVStack spacing={1}>
      {p.tracks.slice(0,limit).map((t,i)=><Row key={idOf(t)} a={a} t={t} edit={{p,i}} tap={()=>a.play(list,i,true)}/>)}
      {p.tracks.length>limit&&<Button title="显示更多曲目" action={()=>show(n=>n+40)}/>}
    </LazyVStack>
  </VStack>
}

function Saved({a,songs,history,queue,showRecent,state}:{state:PageState,showRecent?:boolean,queue?:Order,a:Actions,songs:SongCut[],history:SongCut[]}){
  const [tab,toggle]=useState(state.tab??(showRecent?2:0)),recent=tab===2
  const list=recent?history:songs
  return <VStack padding={{horizontal:18}} spacing={12}>
    <HStack spacing={0} padding={4} background={iconStyle} clipShape="capsule">
      {["我的歌单","收藏歌曲","最近播放"].map((s,i)=><Button buttonStyle="plain" key={s} action={()=>{state.tab=i;toggle(i)}}>
        <Text font={a.w<360?14:15} {...oneLine} fontWeight="semibold" frame={{width:segmentWidth(a.w),height:36}} background={tab===i?"systemBackground":undefined} clipShape="capsule" contentShape="rect">{s}</Text>
      </Button>)}
    </HStack>
    {tab===0&&queue&&<Button buttonStyle="plain" accessibilityLabel="管理播放队列" action={()=>a.push({kind:"queue"})}>
      <HStack spacing={10} frame={{maxWidth:"infinity",height:60}} contentShape="rect">
        <Cover url={queue.song.art} w={46}/>
        <VStack alignment="leading" spacing={3} frame={{maxWidth:"infinity",alignment:"leading"}}>
          <Text font={15} fontWeight="semibold">播放队列</Text>
          <Text font={13} foregroundStyle="secondaryLabel" {...oneLine}>{queue.song.title}</Text>
        </VStack>
        <Image systemName="list.bullet" foregroundStyle={musicRed}/>
      </HStack>
    </Button>}
    {tab===0?<LazyVStack spacing={6}>
      <Button buttonStyle="plain" action={()=>void a.personal.nameList([])}>
        <HStack spacing={12} frame={{maxWidth:"infinity",minHeight:60}} contentShape="rect" foregroundStyle={musicRed}>
          <Image systemName="plus" font={21} frame={{width:50,height:50}} background={iconStyle} clipShape={rect(11)}/>
          <Text fontWeight="semibold">新建歌单</Text><Spacer/>
        </HStack>
      </Button>
      {a.personal.lists.map(p=><Button key={p.id} buttonStyle="plain" accessibilityLabel={"打开歌单 "+p.name} action={()=>a.push({kind:"personal",id:p.id})}>
        <HStack spacing={12} frame={{maxWidth:"infinity",minHeight:64}} contentShape="rect">
          <Cover url={p.tracks[0]?.art||""} w={50} icon="music.note.list"/>
          <VStack alignment="leading" spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}>
            <Text font={16} fontWeight="semibold" {...titleFit}>{p.name}</Text>
            <Text font={13} foregroundStyle="secondaryLabel">{p.tracks.length+" 首"}</Text>
          </VStack><Image systemName="chevron.right" foregroundStyle="secondaryLabel"/>
        </HStack>
      </Button>)}
    </LazyVStack>:list.length?<Rows key={String(recent)} a={a} list={playable(recent?"最近播放":"收藏歌曲",list)}/>:<Text padding={24} foregroundStyle="secondaryLabel">{recent?"播放过的歌曲会在这里显示":"从歌曲菜单添加收藏"}</Text>}
  </VStack>
}

export function useMusicBrowser(options:Options){
  const org=getOrg(),previousOrg=useRef(org)
  const {width:w,height:h,enabled}=options
  const zoom=useCoverZoom(w,h,options.top||0)
  const accent=musicRed
  const [access,connect]=useState(()=>!!dexKey())
  const [data,set]=useState(()=>access?cache<Discovery>(orgKey("home"))?.value:undefined)
  const [loading,wait]=useState(false),[error,fail]=useState("")
  const [stack,go]=useState<Screen[]>([]),[order,setOrder]=useState<Order|undefined>(restoreQueue)
  const [dismissed,dismissBar]=useState(false)
  // Switching between mini and expanded must never unmount the media host.
  const [display,present]=useState<"idle"|"mini"|"expanded">("idle")
  const mini=display==="mini",playing=display==="expanded"
  const [queueVisible,reveal]=useState(false)
  const [videoMode,setVideo]=useState(false)
  const [songs,save]=useState(()=>(Storage.get<SongCut[]>("dex_stars_v1")||[]).map(performanceCut))
  const [history,log]=useState(()=>(Storage.get<SongCut[]>("dex_history_v1")||[]).map(performanceCut))
  useEffect(()=>{
    const {widgetSong,source}=Script.queryParameters||{}
    if(!widgetSong)return
    const list=source==="stars"?songs:history
    const index=list.findIndex(t=>idOf(t)===widgetSong)
    if(index>=0)play(playable(source==="stars"?"我的收藏":"最近播放",list),index)
  },[])
  const saved=useMemo(()=>new Set(songs.map(idOf)),[songs])
  const [notice,tell]=useState("")
  const timer=useRef<number>(),version=useRef(0)
  const personal=usePersonalLists()
  const [initialPosition]=useState(()=>lastPosition(order))
  const continueSong=useRef<(revision:number)=>boolean>()
  const resume=useRef<{revision:number,seconds:number}|undefined>(initialPosition)
  function change(next?:Order){
    if(storeQueue(next)===false)void Dialog.alert("未能保存播放队列")
    setOrder(next)
  }
  const page=stack[stack.length-1]
  const bg=playerBase
  const active=playing||!!page
  const [matchError,report]=useState(""),[attempt,again]=useState(0)
  useEffect(()=>{
    if(page?.kind!=="match"||playing)return
    let current=true
    report("")
    void resolveTrack(page.title,page.artist,page.alias,page.alt).then(rows=>{
      if(!current)return
      if(!rows.length){report("暂未找到这位艺人的同名演出");return}
      const list=playable(page.title,rows)
      if(rows.length===1){
        back()
        play(list,0)
      }else{
        list.caption=rows[0].mv?"选择演出版本":"歌回版本"
        go(stack=>[...stack.slice(0,-1),{kind:"detail",list}])
      }
    }).catch(e=>{if(current)report(warning(e))})
    return ()=>{current=false}
  },[page,playing,attempt])
  async function refresh(force=true){
    if(!dexKey()){connect(false);return}
    const seq=++version.current
    wait(true);fail("")
    try{
      const next=await musicHome(force,undefined,first=>{if(version.current===seq)set(first)})
      if(version.current===seq)set(next)
    }catch(e){if(version.current===seq)fail(warning(e))}
    finally{if(version.current===seq)wait(false)}
  }
  useEffect(()=>{
    const switched=previousOrg.current!==org
    if(switched){
      previousOrg.current=org
      set(access?cache<Discovery>(orgKey("home"))?.value:undefined)
      wait(false);fail("")
    }
    if(enabled&&access&&(!homeFresh()||(!switched&&!data)))void refresh(false)
    return ()=>{version.current++}
  },[enabled,access,org])
  useEffect(()=>()=>{clearTimeout(timer.current)},[])
  function push(v:Screen){
    const artist=v.kind==="credit"||v.kind==="channel"
    if(artist&&playing){
      present("mini")
      // The same artist can already be underneath the expanded player.
      if(page&&keyFor(page)===keyFor(v))return
      stateFor(v).returnPlayer=true
    }
    go(s=>{
      const top=s[s.length-1]
      return top&&keyFor(top)===keyFor(v)?s:s.concat(v)
    })
  }
  function back(){
    if(playing){
      if(queueVisible)reveal(false)
      else present("mini")
      return
    }
    if(!page)return
    if(stateFor(page).returnPlayer&&mini&&order&&!order.finished)present("expanded")
    go(s=>s[s.length-1]===page?s.slice(0,-1):s)
  }
  const historyRef=useRef(history)
  function remember(t:SongCut){
    const list=unique([t,...historyRef.current]).slice(0,100)
    historyRef.current=list
    log(list)
    try{if(Storage.set("dex_history_v1",list)===false)return}catch{return}
    try{Widget.reloadAll()}catch{}
  }
  function toggle(t:SongCut){
    const list=saved.has(idOf(t))?songs.filter(s=>idOf(s)!==idOf(t)):[t,...songs]
    try{
      if(Storage.set("dex_stars_v1",list)===false)throw Error()
    }catch{void Dialog.alert("未能保存收藏，请检查本机存储空间");return}
    save(list)
    try{Widget.reloadAll()}catch{}
  }
  function reuse(song:SongCut|undefined){
    if(!song||!order||order.finished||!(mini||playing)||idOf(song)!==idOf(order.song)||song.end!==order.song.end)return false
    // An attaching or failed player still owns this song. Expose its controls
    // immediately instead of destroying its queue and starting a second load.
    continueSong.current?.(order.revision)
    return true
  }
  function play(s:Sequence,index:number,replace=false,mv=false){
    if(!s.tracks[index])return
    if(!replace&&reuse(s.tracks[index])){
      reveal(false);setVideo(mv);present("expanded")
      return
    }
    reveal(false)
    setVideo(mv)
    resume.current=undefined
    change(start(s,index,replace&&order?{...order,manual:[],shuffle:false,repeat:"none"}:order));present("expanded")
  }
  function add(s:Sequence,first=false){
    if(!s.tracks.length)return
    dismissBar(false)
    if(!order||order.finished)resume.current=undefined
    const priority=first&&order&&!order.finished
    change(priority?{...order,manual:[...s.tracks,...order.manual]}:addTracks(order,s))
    tell(priority?"已设为下一首":"已加入 "+s.tracks.length+" 首")
    clearTimeout(timer.current);timer.current=setTimeout(()=>tell(""),1900)
  }
  function pick(song:SongCut){
    if(reuse(song)){reveal(false);setVideo(false);present("expanded");return}
    const prior=order&&!order.finished?order:undefined
    resume.current=undefined
    change(prior?{...prior,song,revision:prior.revision+1,history:idOf(song)===idOf(prior.song)?prior.history:[prior.song,...prior.history].slice(0,100)}:start(playable(song.title,[song])))
    reveal(false);setVideo(false);present("expanded")
  }
  const a:Actions={zoom:zoom.start,findRelease:options.findRelease,continueSong,top:options.top||0,bottom:options.bottom||0,personal,push,toggle,add,play,saved,accent,w,pick,current:order&&(mini||playing)?idOf(order.song):undefined,notice}
  const library=()=>push({kind:"library"})
  const setup=()=>push({kind:"access"})
  const configuration=<DexAccess accent={accent} changed={()=>{
    version.current++
    const ok=!!dexKey()
    connect(ok)
    if(ok){
      if(access)void refresh()
      go([])
    }else{set(undefined);fail("");go([])}
  }}/>
  function feed(){
    if(!access)return <HStack padding={{horizontal:18}}><Button buttonStyle="plain" action={setup}>
      <HStack spacing={10} padding={{horizontal:14}} frame={{maxWidth:"infinity",height:54}} background={iconStyle} clipShape={rect(16)} contentShape="rect">
        <Image systemName="waveform" foregroundStyle={accent}/><Text font={15} fontWeight="semibold">连接 Musicdex</Text><Spacer/><Image systemName="chevron.right" foregroundStyle="secondaryLabel"/>
      </HStack>
    </Button></HStack>
    return <VStack spacing={12} alignment="leading">
      {loading&&!data&&<ProgressView padding={12}/>}
      {!!error&&<Trouble message={error} retry={()=>void refresh()}/>}
      {previousOrg.current===org&&data&&<Shelves a={a} data={data}/>}
    </VStack>
  }
  function lookup(text:string,mode:"全部"|"歌回"|"MV"="全部"){
    const query=text.trim()
    return access&&(query||mode!=="全部")?<SearchRows key={mode+":"+query} a={a} text={query} mode={mode}/>:null
  }
  function recentlyPlayed(){
    if(!history.length)return null
    const side=Math.min(170,Math.round(w*.38))
    const list=playable("最近播放",history)
    return <VStack spacing={8} alignment="leading">
      <HStack padding={{horizontal:18}}><Line title="最近播放" more={()=>push({kind:"library",recent:true})}/></HStack>
      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <LazyHStack alignment="top" spacing={12} padding={{horizontal:18}}>
          {history.slice(0,10).map((t,i)=><VStack key={idOf(t)} spacing={0} frame={{width:side}}><ZoomButton start={a.zoom} layer="song" label={"查看歌曲 "+t.title+" · "+t.artist} tap={()=>play(list,i)}>
            <VStack spacing={4} alignment="leading" frame={{width:side,alignment:"leading"}} contentShape="rect">
              <Cover url={t.art} w={side}/>
              <Text font={15} fontWeight="semibold" {...oneLine}>{t.title}</Text>
            </VStack>
          </ZoomButton><ArtistLink a={a} t={t}/></VStack>)}
        </LazyHStack>
      </ScrollView>
    </VStack>
  }
  function presentPlayer(expanded:boolean){
    if(!order)return
    if(order.finished){
      resume.current=undefined
      change({...order,revision:order.revision+1,finished:false})
    }
    present(expanded?"expanded":"mini")
  }
  const openPlayer=()=>presentPlayer(true)
  const resumeSong=()=>presentPlayer(false)
  function folder(){
    if(!page)return null
    if(page.kind==="match")return <VStack spacing={16} padding={20}>
      <Text font={21} fontWeight="bold" lineLimit={3}>{page.title}</Text>
      <Button buttonStyle="plain" title={page.artist+" ›"} action={()=>visitArtist(a,{artist:page.artist,performer:page.alias})}/>
      {matchError?<VStack spacing={10}>
        <Text foregroundStyle="secondaryLabel">{matchError}</Text>
        <Button title="重试" action={()=>again(i=>i+1)}/>
        <Button title="手动搜索其他版本" buttonStyle="plain" action={()=>go(s=>[...s.slice(0,-1),{kind:"lookup",seed:page.title}])}/>
      </VStack>:<ProgressView/>}
    </VStack>
    if(page.kind==="queue")return order?<VStack padding={{horizontal:18}} spacing={14}>
      <Row a={a} t={order.song} tap={openPlayer}/>
      <Button title={order.finished?"重新播放":mini?"返回播放器":"继续播放"} buttonStyle="plain" systemImage={mini&&!order.finished?"waveform":"play.fill"} foregroundStyle={musicRed} action={openPlayer}/>
      <Divider/>
      <Upcoming a={a} q={order} change={change} open={openPlayer}/>
      {!mini&&<Button buttonStyle="plain" title="清除播放队列" action={()=>{resume.current=undefined;change(undefined);back()}}/>}
    </VStack>:<Text foregroundStyle="secondaryLabel">播放队列为空</Text>
    if(page.kind==="personal")return <Personal a={a} id={page.id} back={back}/>
    if(page.kind==="access")return <VStack padding={16}>{configuration}</VStack>
    if(page.kind==="credit")return <CreditPage key={keyFor(page)} t={page.credit} a={a}/>
    if(page.kind==="channel")return <Channel key={page.singer.id} singer={page.singer} a={a}/>
    if(page.kind==="detail")return <Detail state={stateFor(page)} key={page.list.id} initial={page.list} a={a}/>
    if(page.kind==="channels")return <More state={stateFor(page)} group="channels" a={a}/>
    if(page.kind==="all")return <More state={stateFor(page)} group={page.section} a={a}/>
    if(page.kind==="library")return <Saved state={stateFor(page)} a={a} showRecent={page.recent} queue={order} history={history} songs={songs}/>
    if(page.kind==="lookup")return <Search state={stateFor(page)} a={a} seed={page.seed} initial={page.mode} singer={page.singer}/>
    return null
  }
  const queuePage=page?.kind==="queue"
  const hasBar=!queuePage&&!!order&&!playing&&!mini&&!dismissed&&page?.kind!=="match"
  function stop(){reveal(false);dismissBar(true);present("idle")}
  function bar(){
    if(!order||!hasBar)return null
    return <HStack spacing={2} padding={{horizontal:9}} frame={{height:54}} background={glassBar?"rgba(255,255,255,0.82)":"regularMaterial"} glassEffect={glassBar} clipShape="capsule">
      <BarTitle a={a} t={order.song} title={notice||order.song.title} expand={openPlayer}/>
      <Button buttonStyle="plain" accessibilityLabel="继续播放" action={resumeSong}><Image systemName="play.fill" foregroundStyle="label" frame={{width:42,height:44}} contentShape="rect"/></Button>
      {page?.kind!=="queue"&&<Button buttonStyle="plain" accessibilityLabel="管理播放队列" action={()=>push({kind:"queue"})}><Image systemName="list.bullet" frame={{width:42,height:44}} contentShape="rect"/></Button>}
      <Button buttonStyle="plain" accessibilityLabel="隐藏播放条" action={stop}><Image systemName="xmark" frame={{width:38,height:44}} contentShape="rect"/></Button>
    </HStack>
  }
  // Keep the media host outside conditional page and navigation subtrees.
  function playerLayer(){
    return (playing||mini)&&order&&<VStack key="player" {...zoom.style("song")} zIndex={mini&&queuePage?-1:0} allowsHitTesting={!mini||!queuePage} accessibilityHidden={mini&&queuePage} padding={{bottom:mini?(page?11:72):0}} frame={{width:w,height:playing?h:undefined,alignment:"bottom"}}>
        <Player key="music-player" mini={mini} barBottom={page?11:72} expand={openPlayer} stop={stop} videoMode={videoMode} setVideo={setVideo} q={order} resume={resume} change={change} queueVisible={queueVisible} reveal={reveal} done={back} a={a} remember={remember} height={h}/>
      </VStack>
  }
  function overlay(){
    if(!page)return null
    return <ZStack key="music-overlay" {...zoom.style("list")} alignment="bottom" frame={{width:w,height:active?h:undefined}} background={active?bg:"clear"}>
      {!!page&&<VStack spacing={0} frame={{width:w,height:h}} allowsHitTesting={!playing} accessibilityHidden={playing}>
        <HStack spacing={8} padding={{horizontal:14}} frame={{height:58}}>
          <Tool label="返回" symbol="chevron.left" tap={back}/>
          <Text font={20} fontWeight="heavy" {...oneLine}>{page.kind==="lookup"&&page.singer?page.singer.name:page.kind==="all"?groups[page.section]:page.kind==="detail"?(page.list.kind==="live"?streamType(page.list):page.list.kind==="radio"?"电台":page.list.caption==="歌回版本"||page.list.caption==="选择演出版本"?"演出版本":"播放列表"):labels[page.kind]}</Text>
          <Spacer/>
          {stack.length>1&&<Tool label="关闭所有详情" symbol="xmark" tap={()=>go([])}/>}
        </HStack>
        <ScrollView key={keyFor(page)} frame={{maxWidth:"infinity",maxHeight:"infinity"}}>
          <VStack spacing={0} padding={{top:8,bottom:!queuePage&&(mini||hasBar)?86:28}} frame={{width:w}}>{folder()}</VStack>
        </ScrollView>
      </VStack>}
      {!!order&&!playing&&<VStack padding={{horizontal:13,bottom:11}}>{bar()}</VStack>}
    </ZStack>
  }
  const artistTracks=(singer:Singer)=><ArtistLibrary key={singer.id} singer={singer} a={a}/>
  const artists=()=>access?<More key={org} a={a} group="channels"/>:feed()
  return {zoom,back,artists,artistTracks,active,playing,feed,recentlyPlayed,overlay,playerLayer,refresh,library,lookup,bar,mini,hasBar,access,setup,push,play}
}

