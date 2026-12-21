import {Button,useColorScheme,HStack,VStack,Image,Text,DragGesture,Spacer,ProgressView,useEffect,useState,useMemo,type VirtualNode} from "scripting"
import {Trend,Switch,useReveal,revealDuration,compact,signed,iso,type Point} from "./trend"

type Ink=`#${string}`
export type Entry={id:string,name:string,color:Ink,portrait:()=>VirtualNode,points:Point[]}
export function timeline(entries:Entry[]){
  const dates=new Set<number>()
  const series=entries.map(e=>{
    const map=new Map(e.points)
    for(const d of map.keys())dates.add(d)
    return {e,map}
  })
  return {dates:Array.from(dates).sort((a,b)=>a-b),series}
}
export function standings(data:ReturnType<typeof timeline>,date:number,growth:boolean){
  return data.series.flatMap(({e,map})=>{
    const value=map.get(date),before=map.get(date-30)
    if(value===undefined||growth&&before===undefined)return []
    const delta=before===undefined?undefined:value-before
    return [{e,value,delta,score:growth?delta!:value}]
  }).sort((a,b)=>b.score-a.score||a.e.id.localeCompare(b.e.id))
}
type Props={
  scope:string,title:string,labels:string[],source:string,accent:Ink,entries:Entry[],metric:number,select:(i:number)=>void,
  busy:boolean,more?:()=>void,error?:string
}
const frames=9, frameDelay=380
const positions=new Map<string,{metric:number,growth:boolean,month:boolean,cursor?:number,limit:number,open:string}>()
export const savedMetric=(scope:string)=>positions.get(scope)?.metric??0
export function Board({scope,title,labels,source,accent,entries,metric,select,busy,more,error}:Props){
  const dark=useColorScheme()==="dark"
  const saved=positions.get(scope)
  const [growth,sort]=useState(saved?.growth??false),[month,range]=useState(saved?.month??true),[limit,show]=useState(saved?.limit??8)
  const [cursor,seek]=useState<number|undefined>(saved?.open?saved.cursor:undefined)
  const [frame,advance]=useState(saved?.open?frames:0),[open,expand]=useState(saved?.open||"")
  useEffect(()=>{positions.set(scope,{metric,growth,month,cursor,limit,open})},[scope,metric,growth,month,cursor,limit,open])
  const data=useMemo(()=>timeline(entries),[entries])
  const last=data.dates[data.dates.length-1]
  const dates=useMemo(()=>data.dates.filter(d=>(!month||d>last-30)&&
    (!growth||data.series.some(({map})=>map.has(d)&&map.has(d-30)))),[data,month,growth])
  const view=[scope,metric,month,growth].join(":")
  const shown=useReveal(view,dates.length>0)
  const steps=Math.min(frames,Math.max(0,dates.length-1))
  const running=frame<steps&&cursor===undefined&&!open
  const manual=cursor===undefined?-1:dates.indexOf(cursor)
  const i=manual>=0?manual:running?Math.round(frame*(dates.length-1)/steps):dates.length-1
  const date=dates[i]
  const rows=standings(data,date,growth)
  const max=Math.max(1,...rows.map(r=>Math.abs(r.score)))
  function step(offset:number){
    const next=dates[i+offset]
    if(next!==undefined){advance(frames);seek(next);expand("")}
  }
  function reset(){advance(0);seek(undefined);expand("");show(8)}
  useEffect(()=>{
    if(!shown||!running)return
    const timer=setTimeout(()=>advance(frame+1>=steps?frames:frame+1),frameDelay)
    return ()=>clearTimeout(timer)
  },[view,shown,running,frame,steps])
  return <VStack spacing={11} padding={10} frame={{maxWidth:"infinity"}} background={{colors:dark?["#18273B","#242138"]:accent==="#057EB4"?["#DCF4FF","#F6FAFF","#E4F3FF"]:["#E8F4FF","#FFF5FB","#F4EAFF"],startPoint:"topLeading",endPoint:"bottomTrailing"}} clipShape={{type:"rect",cornerRadius:22}}>
    <HStack spacing={3}>
      <HStack spacing={0} frame={{maxWidth:"infinity",height:38}} background={dark?"rgba(255,255,255,0.08)":"rgba(255,255,255,0.75)"} clipShape="capsule"
        contentShape="rect" simultaneousGesture={DragGesture({minDistance:10}).onEnded(({translation:t})=>{
          if(Math.abs(t.width)>Math.max(16,Math.abs(t.height)))step(t.width<0?1:-1)
        })}>
        {dates.length>1&&<Button buttonStyle="plain" action={()=>step(-1)} disabled={i===0} accessibilityLabel="上一期"><Image systemName="chevron.left" font={12} frame={{width:27,height:38}} contentShape="rect"/></Button>}
        <Text font={14} fontWeight="bold" lineLimit={1} minScaleFactor={.68} frame={{maxWidth:"infinity"}}>{dates.length?iso(date).replace(/-/g,"."):title}</Text>
        {dates.length>1&&<Button buttonStyle="plain" action={()=>step(1)} disabled={i===dates.length-1} accessibilityLabel="下一期"><Image systemName="chevron.right" font={12} frame={{width:27,height:38}} contentShape="rect"/></Button>}
      </HStack>
      <VStack frame={{width:134}}><Switch labels={["近 30 天","全部"]} index={month?0:1} color={accent} on={j=>{if(month!==!j){reset();range(!j)}}}/></VStack>
    </HStack>
    <HStack spacing={5}><Switch labels={labels} index={metric} color={accent} on={j=>{if(metric!==j){reset();select(j)}}}/>
      <VStack frame={{width:105}}><Switch labels={["总量","增量"]} index={+growth} color={accent} on={j=>{if(growth!==!!j){reset();sort(!!j)}}}/></VStack>
    </HStack>
    <HStack><Text font={11}>{"已收录 "+rows.length+" / "+entries.length}</Text><Spacer/><Text font={11}>{"总量   /   30 天变化"}</Text></HStack>
    <VStack key={view} spacing={5} animation={{animation:Animation.snappy({duration:.32}),value:rows.slice(0,limit).map(r=>r.e.id).join("|")+":"+date+":"+growth}}>
      {rows.slice(0,limit).map(({e,value,delta,score},rank)=><VStack key={e.id} spacing={4} padding={{horizontal:6,vertical:2}} background={dark?"rgba(255,255,255,0.07)":"rgba(255,255,255,0.72)"} clipShape={{type:"rect",cornerRadius:16}}>
        <HStack spacing={6}>
          <Text key={"place-"+rank} font={12} foregroundStyle="secondaryLabel" frame={{width:23}} minScaleFactor={.65}>{String(rank+1).padStart(2,"0")}</Text>
          {e.portrait()}
          <Button buttonStyle="plain" accessibilityLabel={e.name+" 的趋势"} action={()=>{advance(frames);seek(date);expand(open===e.id?"":e.id)}}>
            <VStack spacing={5} frame={{maxWidth:"infinity",minHeight:52}} contentShape="rect">
              <HStack spacing={4}><Text font={14} fontWeight="semibold" lineLimit={1} frame={{maxWidth:"infinity",alignment:"leading"}}>{e.name}</Text>
                <Text font={13} fontWeight="bold" lineLimit={1} minScaleFactor={.65}>{compact(value)}</Text>
              </HStack>
              <HStack spacing={5}>
                <ProgressView value={Math.abs(score)/max}
                  scaleEffect={{x:shown?1:.01,y:1,anchor:"leading"}} opacity={shown?1:.1}
                  animation={shown?{animation:Animation.snappy({duration:revealDuration}),value:shown}:undefined} tint={score<0?"#9373CE":e.color}/>
                <Text font={12} fontWeight="semibold" lineLimit={1} minScaleFactor={.65} frame={{width:68,alignment:"trailing"}}
                  foregroundStyle={!delta?"secondaryLabel":delta>0?"#029675":"#E4486E"}>{delta===undefined?"—":signed(delta)}</Text>
              </HStack>
            </VStack>
          </Button>
        </HStack>
        {open===e.id&&<Trend key={e.id+metric} end={date} title={labels[metric]} series={[{label:labels[metric],source,color:accent,points:e.points}]}/>}
      </VStack>)}
    </VStack>
    {!rows.length&&<Text font={13} foregroundStyle="secondaryLabel">{busy?"正在读取记录…":error|| (growth&&data.dates.length?"缺少相隔 30 天的记录":"暂无可用记录")}</Text>}
    {rows.length>limit&&<Button title="显示更多成员" action={()=>show(limit+12)}/>}
    <HStack spacing={6}>{busy&&<ProgressView/>}<Text font={11} lineLimit={2} foregroundStyle="secondaryLabel">{source}</Text><Spacer/>
      {!busy&&more&&<Button title="继续补充记录" action={more}/>}
    </HStack>
  </VStack>
}
export function RankEntry({title,open,toggle,accent}:{title:string,open:boolean,toggle:()=>void,accent:Ink}){
  return <Button buttonStyle="plain" action={toggle}><HStack spacing={9} padding={{horizontal:14}} frame={{maxWidth:"infinity",height:46}}
    background={accent==="#057EB4"?"rgba(59,173,239,0.12)":"rgba(244,103,164,0.11)"} clipShape="capsule" contentShape="rect">
    <Image systemName="chart.bar.fill" foregroundStyle={accent}/><Text font={16} fontWeight="bold">{title}</Text><Spacer/>
    <Image systemName={open?"chevron.up":"chevron.down"} font={13} foregroundStyle={accent}/>
  </HStack></Button>
}
