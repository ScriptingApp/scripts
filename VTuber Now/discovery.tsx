import {Picture} from "./picture"
import type {Stream} from "./types"
import {useColorScheme,SVG,Button,HStack,Image,LazyVStack,ScrollView,Spacer,Text,VStack,ZStack,RoundedRectangle,GeometryReader,useState,useEffect,useMemo} from "scripting"
import {watchActivity,activity,aggregate,audience,dayMs,type History,type AudienceDay} from "./activity"
import {recentUploads,type Upload} from "./channelHistory"
import {type Point,plot,signed,Switch,compact,useReveal,iso,today} from "./trend"
import type {Entry} from "./ranking"
import {readable} from "./oshi"
import type {Video} from "./player"
import {getOrg} from "./org"

const blue="#057EB4" as const
type Props={entries:Entry[],play:(v:Video)=>void}
const hours=(s:number)=>s>=3600?+(s/3600).toFixed(1)+" 小时":Math.ceil(s/60)+" 分钟"
function Filters({labels,metric,sort,days,set}:{labels:string[],metric:number,sort:(i:number)=>void,days:number,set:(n:number)=>void}){
  return <HStack spacing={6}>
    <HStack spacing={8} frame={{maxWidth:"infinity",alignment:"leading"}}>
      {labels.map((label,i)=><Button key={label} buttonStyle="plain" action={()=>sort(i)}>
        <VStack spacing={4} frame={{width:44,height:44}} contentShape="rect">
          <Text font={14} fontWeight="bold" lineLimit={1} minScaleFactor={.85} foregroundStyle={i===metric?blue:"secondaryLabel"}>{label}</Text>
          <RoundedRectangle cornerRadius={2} fill={i===metric?blue:"clear"} frame={{width:19,height:3}}/>
        </VStack>
      </Button>)}
    </HStack>
    {!!days&&<VStack frame={{width:110}}><Switch labels={["7 天","30 天"]} index={days===7?0:1} color={blue} on={i=>set(i?30:7)}/></VStack>}
  </HStack>
}
export function popular(entries:Pick<Entry,"id"|"name">[],metric:number,days:number,end=today()){
  const key=(["views","likes","comments"] as const)[metric]
  const seen=new Set<string>()
  return entries.flatMap(e=>recentUploads(e.id).flatMap(v=>{
    const date=Date.parse(v.date)/dayMs,value=v[key]
    if(!Number.isInteger(date)||date<=end-days||date>end||value===undefined||seen.has(v.id))return []
    seen.add(v.id)
    return [{e,v,value}]
  })).sort((a,b)=>b.value-a.value||b.v.date.localeCompare(a.v.date))
}
const sortLabels=["播放","点赞","评论"]
export function WorkCover({video,rank}:{video:Upload,rank?:number}){
  const width=rank?112:96
  const size={width,height:width*9/16}
  return <ZStack alignment="topLeading" frame={size} background="secondarySystemFill" clipShape={{type:"rect",cornerRadius:9}}>
    <Picture imageUrl={"https://i.ytimg.com/vi/"+video.id+"/mqdefault.jpg"} resizable scaleToFill frame={size}/>
    <VStack spacing={0} frame={{width:width-8,height:size.height-8}} padding={4}>
      {!!rank&&<HStack spacing={0}>
        <Text monospacedDigit font={11} fontWeight="bold" padding={{horizontal:5,vertical:2}} foregroundStyle="white" background={rank<=3?blue:"rgba(0,0,0,0.7)"} clipShape={{type:"rect",cornerRadius:5}}>{String(rank).padStart(2,"0")}</Text>
        <Spacer/>
      </HStack>}
      <Spacer/>
      {!!video.duration&&<HStack spacing={0}><Spacer/>
        <Text monospacedDigit font={10} fontWeight="semibold" padding={{horizontal:4,vertical:2}} foregroundStyle="white" background="rgba(0,0,0,0.7)" clipShape={{type:"rect",cornerRadius:4}}>{video.duration}</Text>
      </HStack>}
    </VStack>
  </ZStack>
}
export function byAudience(streams:Stream[]){
  return [...streams].sort((a,b)=>(b.viewers??-1)-(a.viewers??-1))
}
export function WorksBoard({entries,play,busy,query=""}:{entries:Pick<Entry,"id"|"name">[],play:Props["play"],busy:boolean,query?:string}){
  const [days,range]=useState(7),[metric,sort]=useState(0)
  const all=useMemo(()=>popular(entries,metric,days),[entries,metric,days])
  const term=query.trim().normalize("NFKC").toLowerCase()
  const list=term?all.filter(({e,v})=>(e.name+" "+v.title).normalize("NFKC").toLowerCase().includes(term)):all
  return <VStack spacing={10}>
    <Filters labels={sortLabels} metric={metric} sort={sort} days={days} set={range}/>
    {list.length?<ScrollView axes="vertical" scrollIndicator="visible" frame={{maxWidth:"infinity",maxHeight:"infinity"}}>
      <LazyVStack spacing={6}>
        {list.map(({e,v,value},i)=><VStack key={v.id} spacing={0} padding={8} background="secondarySystemGroupedBackground" clipShape={{type:"rect",cornerRadius:14}}>
          <Button buttonStyle="plain" accessibilityLabel={"播放 "+v.title} action={()=>play({id:v.id,title:v.title,channel:e.id,talent:e.name,type:"video"})}>
            <HStack spacing={10} frame={{minHeight:82}} contentShape="rect">
              <WorkCover video={v} rank={i+1}/>
              <VStack spacing={4} alignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>
                <Text font={15} fontWeight="semibold" multilineTextAlignment="leading" lineLimit={2}>{v.title}</Text>
                <Text font={12} lineLimit={1} foregroundStyle="secondaryLabel">{e.name}</Text>
                <HStack spacing={4}>
                  <Text monospacedDigit font={13} fontWeight="semibold" lineLimit={1} minScaleFactor={.85} layoutPriority={1}>{compact(value)+" "+sortLabels[metric]}</Text>
                  <Spacer minLength={0}/>
                  <Text monospacedDigit font={11} lineLimit={1} foregroundStyle="secondaryLabel">{v.date.slice(5).replace("-","/")}</Text>
                </HStack>
              </VStack>
            </HStack>
          </Button>
        </VStack>)}
      </LazyVStack>
    </ScrollView>:<Text font={13}>{busy?"正在核对近期作品…":term?"没有匹配的作品":"这段时间暂无可用作品"}</Text>}
  </VStack>
}

type Score={id:string,name:string,score:number,label:string,info:string,video:Video}
export function LiveBoard({entries,play}:Props){
  const [metric,sort]=useState(0),[days,range]=useState(7)
  const [result,set]=useState<{key:string,data:History}>(),[failed,fail]=useState(false)
  const org=getOrg(),key=org+":"+days
  const data=result?.key===key?result.data:undefined
  useEffect(()=>{
    fail(false)
    return watchActivity(org,days,h=>set({key,data:h}),()=>fail(true))
  },[org,days])
  const members=useMemo(()=>new Map(entries.map(e=>[e.id,e])),[entries])
  const totals=useMemo(()=>aggregate(data?.events||[],days,data?.at),[data,days])
  const rows=useMemo(()=>{
    const rows:Score[]=totals.flatMap(({last,count,seconds,missing})=>{
      const e=members.get(last.channel)
      if(!e||metric===1&&missing)return []
      const time=missing?"时长不完整":hours(seconds)
      return [{id:e.id,name:e.name,score:metric===0?count:seconds,label:(data?.complete?"":"≥")+(metric===0?count+" 场":time),
        info:(metric===0?time:count+" 场")+" · "+last.title,video:{id:last.id,channel:e.id,title:last.title,talent:e.name,type:"replay"}}]
    })
    return rows.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id))
  },[totals,members,metric,data])
  const shown=useReveal(metric+"-"+days,!!rows.length)
  return <VStack spacing={10}>
    <Filters labels={["场次","时长"]} metric={metric} sort={sort} days={days} set={range}/>
    {rows.length?<ScrollView axes="vertical" scrollIndicator="visible" frame={{maxWidth:"infinity",maxHeight:"infinity"}}>
      <LazyVStack spacing={6}>
        {rows.map((row,i)=><LiveRow key={row.id} row={row} i={i} e={members.get(row.id)}
          max={rows[0].score} play={play} shown={shown}/>)}
      </LazyVStack>
    </ScrollView>:<Text font={13} foregroundStyle="secondaryLabel">{failed?"回放读取失败，请检查 Holodex 连接":data?"暂无可统计的回放":"正在核对回放…"}</Text>}
  </VStack>
}

export function calendar(events:History["events"],end:number){
  const days=Array.from({length:30},(_,i)=>{
    const d=new Date(end)
    d.setDate(d.getDate()-29+i)
    return {label:(d.getMonth()+1)+"/"+d.getDate(),count:0}
  })
  const bins=Array<number>(6).fill(0)
  for(const e of events){
    const d=new Date(e.start)
    const slot=days.find(v=>v.label===(d.getMonth()+1)+"/"+d.getDate())
    if(!slot||e.start>end||end-e.start>31*dayMs)continue
    slot.count++
    bins[Math.floor(d.getHours()/4)]++
  }
  return {days,bins}
}
export function dailyViews(points:Point[],end=today()):Point[]{
  const byDay=new Map(points)
  const rows:Point[]=[]
  for(let d=end-29;d<=end;d++){
    const v=byDay.get(d),prev=byDay.get(d-1)
    if(v!==undefined&&prev!==undefined)rows.push([d,v-prev])
  }
  return rows
}

export function MemberActivity({id,color,views}:{id:string,views:Point[],color:`#${string}`}){
  const [data,set]=useState<History>(),[ccv,update]=useState<AudienceDay[]>([])
  const dark=useColorScheme()==="dark"
  const ink=readable(color,dark)
  const [selected,pick]=useState(-1)
  useEffect(()=>{
    let active=true
    activity(getOrg(),30,id).then(h=>{if(active)set(h)}).catch(()=>{})
    audience(id).then(a=>{if(active)update(a)}).catch(()=>{})
    return ()=>{active=false}
  },[id])
  const daily=dailyViews(views),last=daily[daily.length-1]
  const shown=useReveal(id+"-day",!!last)
  if(!data?.events.length&&!ccv.length&&!last)return null
  const {days,bins}=calendar(data?.events||[],data?.at||Date.now())
  const count=days.reduce((n,d)=>n+d.count,0)
  const peak=bins.indexOf(Math.max(...bins))*4
  const latest=ccv[0]
  return <VStack spacing={14} padding={10} background="ultraThinMaterial" clipShape={{type:"rect",cornerRadius:18}}>
    {!!last&&<VStack spacing={5}>
      <HStack><Text font={15} fontWeight="bold">每日播放增减</Text><Spacer/>
        <Text monospacedDigit font={14} fontWeight="bold" foregroundStyle={last[1]<0?"#8872D9":ink}>{signed(last[1])}</Text></HStack>
      <VStack frame={{height:76,maxWidth:"infinity"}}><GeometryReader>{g=>
        <SVG code={plot(daily,daily.length-1,color)} resizable frame={{width:g.size.width,height:76}}
          opacity={shown?1:.3} animation={{animation:Animation.snappy({duration:.42}),value:shown}}/>
      }</GeometryReader></VStack>
      <HStack><Text font={11} foregroundStyle="secondaryLabel">{iso(daily[0][0]).slice(5)}</Text><Spacer/>
        {daily.length>1&&<Text font={11} foregroundStyle="secondaryLabel">{iso(last[0]).slice(5)}</Text>}</HStack>
    </VStack>}
    {!!count&&<VStack spacing={7}>
      <HStack><Text font={15} fontWeight="bold">开播日历</Text><Spacer/><Text font={12} foregroundStyle="secondaryLabel">{(data?.complete?"":"≥")+count+" 场 · 近 30 日"}</Text></HStack>
      {[0,10,20].map(start=><HStack key={start} spacing={3}>
        {days.slice(start,start+10).map((d,i)=><Button key={d.label} accessibilityLabel={d.label+" 开播 "+d.count+" 场"} buttonStyle="plain" action={()=>pick(start+i)}>
          <ZStack frame={{height:30,maxWidth:"infinity"}} contentShape="rect">
            <RoundedRectangle cornerRadius={6} fill={selected===start+i?ink:d.count?color:"secondarySystemFill"} opacity={selected===start+i?1:d.count?Math.min(.46,.12+d.count*.11):.55}/>
            <Text monospacedDigit font={12} foregroundStyle={selected===start+i?(dark?"black":"white"):"label"} fontWeight={selected===start+i?"heavy":"medium"}>{d.label.split("/")[1]}</Text>
          </ZStack>
        </Button>)}
      </HStack>)}
      <HStack><Text font={11} foregroundStyle="secondaryLabel">{selected>=0?days[selected].label+" · "+days[selected].count+" 场":days[0].label+" – "+days[29].label}</Text><Spacer/>
        <Text font={11} fontWeight="semibold">{"常开播 "+peak+":00–"+(peak+4)+":00"}</Text></HStack>
    </VStack>}
    {!!latest&&<VStack spacing={8}>
      <HStack spacing={6}>
        <Text font={15} fontWeight="bold" frame={{maxWidth:"infinity",alignment:"leading"}}>直播同接</Text>
        {["平均","峰值"].map(label=><Text key={label} font={12} foregroundStyle="secondaryLabel" frame={{width:74,alignment:"trailing"}}>{label}</Text>)}
      </HStack>
      {ccv.slice(0,3).map(r=><HStack key={r.date} spacing={6}>
        <Text monospacedDigit font={13} foregroundStyle="secondaryLabel" frame={{maxWidth:"infinity",alignment:"leading"}}>{r.date.slice(5).replace("-","/")}</Text>
        <Text monospacedDigit font={14} frame={{width:74,alignment:"trailing"}}>{compact(r.avg)}</Text>
        <Text monospacedDigit font={14} fontWeight="bold" foregroundStyle={ink} frame={{width:74,alignment:"trailing"}}>{compact(r.peak)}</Text>
      </HStack>)}
    </VStack>}
  </VStack>
}

function LiveRow({row,i,e,max,play,shown}:{row:Score,i:number,e?:Entry,max:number,play:Props["play"],shown:boolean}){
  const {name,score,label,info,video}=row
  return <HStack spacing={6} frame={{minHeight:74}} padding={{horizontal:8}} background="secondarySystemGroupedBackground" clipShape={{type:"rect",cornerRadius:14}}>
    <Text monospacedDigit font={13} fontWeight="bold" frame={{width:26}} lineLimit={1} minScaleFactor={.78} foregroundStyle={i<3?blue:"secondaryLabel"}>{String(i+1).padStart(2,"0")}</Text>
    {e?.portrait()}
    <Button buttonStyle="plain" action={()=>play(video)} accessibilityLabel={"播放 "+video.title}>
      <VStack spacing={5} frame={{maxWidth:"infinity"}} contentShape="rect">
        <HStack spacing={4}><Text lineLimit={1} font={15} fontWeight="semibold" frame={{maxWidth:"infinity",alignment:"leading"}}>{name}</Text><Text monospacedDigit layoutPriority={1} font={16} lineLimit={1} minScaleFactor={.8} fontWeight="bold">{label}</Text></HStack>
        <VStack frame={{height:6,maxWidth:"infinity"}} background="tertiarySystemFill" clipShape="capsule">
          <GeometryReader>{g=><RoundedRectangle cornerRadius={3} fill={e?.color||blue} frame={{height:6,width:g.size.width*score/max}} scaleEffect={{x:shown?1:.01,y:1,anchor:"leading"}} animation={{animation:Animation.snappy({duration:.45}),value:shown}}/>}</GeometryReader>
        </VStack>
        <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1} frame={{maxWidth:"infinity",alignment:"leading"}}>{info}</Text>
      </VStack>
    </Button>
  </HStack>
}
