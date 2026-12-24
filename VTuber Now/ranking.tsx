import {ProgressView,LazyVStack,ScrollView,GeometryReader,RoundedRectangle,Button,useColorScheme,HStack,VStack,Image,Text,DragGesture,Spacer,useEffect,useState,useMemo,type VirtualNode} from "scripting"
import {Trend,Switch,useReveal,revealDuration,compact,signed,iso,type Point} from "./trend"

type Ink=`#${string}`
export type Entry={id:string,name:string,color:Ink,portrait:(link?:boolean)=>VirtualNode,points:Point[],monthly?:Map<number,[number,number]>,works?:(open:boolean,date:number)=>VirtualNode}
export function timeline(entries:Entry[]){
  const dates=new Set<number>()
  const series=entries.map(e=>{
    const map=new Map(e.points)
    for(const d of map.keys())dates.add(d)
    return {e,map}
  })
  return {dates:Array.from(dates).sort((a,b)=>a-b),series}
}
function resultAt({e,map}:ReturnType<typeof timeline>["series"][number],date:number,period:number){
  const current=map.get(date)
  if(current===undefined)return
  const report=period===30?e.monthly?.get(date):undefined
  const before=map.get(date-period)
  return {value:report?.[0]??current,delta:report?.[1]??(before===undefined?undefined:current-before)}
}
export function standings(data:ReturnType<typeof timeline>,date:number,growth:boolean,period=30){
  return data.series.flatMap(item=>{
    const result=resultAt(item,date,period)
    if(!result||growth&&result.delta===undefined)return []
    return [{e:item.e,...result,score:growth?result.delta!:result.value}]
  }).sort((a,b)=>b.score-a.score||a.e.id.localeCompare(b.e.id))
}
type Props={
  scope:string,title:string,labels:string[],source:string,accent:Ink,entries:Entry[],metric:number,select:(i:number)=>void,
  weekly?:boolean,busy:boolean,error?:string
}
const frames=30, motion=.52
export const frameDelay=850
// Keep real observation dates. Skip unusually sparse intermediate snapshots
// during autoplay only. All snapshots remain available by swiping.
export function racePlan(data:ReturnType<typeof timeline>,dates:number[],growth:boolean,period=30){
  const samples=dates.length<=frames+1?dates:Array.from({length:frames+1},(_,i)=>dates[Math.round(i*(dates.length-1)/frames)])
  const counts=samples.map(d=>data.series.reduce((n,item)=>n+Number(growth?resultAt(item,d,period)?.delta!==undefined:item.map.has(d)),0))
  const coverage=Math.max(0,...counts)*.6
  const selected=samples.filter((_,i)=>counts[i]>=coverage||(!growth&&i===samples.length-1))
  const days=!growth&&selected.length<2?samples:selected
  let max=1
  for(const d of days)for(const item of data.series){
    const result=resultAt(item,d,period)
    max=Math.max(max,Math.abs((growth?result?.delta:result?.value)??0))
  }
  return {days,max}
}
export function movements(rows:ReturnType<typeof standings>,prior:ReturnType<typeof standings>){
  const ids=new Set(rows.map(r=>r.e.id))
  const old=new Map(prior.filter(r=>ids.has(r.e.id)).map((r,i)=>[r.e.id,i]))
  let slot=0
  return rows.map(({e})=>old.has(e.id)?old.get(e.id)!-slot++:0)
}
const positions=new Map<string,{metric:number,growth:boolean,month:boolean,period:number,cursor?:number,open:string}>()
export const savedMetric=(scope:string)=>positions.get(scope)?.metric??1
export function Board({scope,title,labels,source,accent,entries,metric,select,weekly=false,busy,error}:Props){
  const dark=useColorScheme()==="dark"
  const saved=positions.get(scope)
  const [requested,sort]=useState(saved?.growth??weekly),[month,range]=useState(saved?.month??true)
  const [period,setPeriod]=useState(weekly?saved?.period??7:30)
  const [cursor,seek]=useState<number|undefined>(saved?.open?saved.cursor:undefined)
  const [frame,advance]=useState(saved?.open?frames:0),[open,expand]=useState(saved?.open||"")
  const data=useMemo(()=>timeline(entries),[entries,scope])
  const last=data.dates[data.dates.length-1]
  const rangeDates=useMemo(()=>data.dates.filter(d=>!month||d>last-30),[data,month,last])
  const paired=useMemo(()=>rangeDates.filter(d=>data.series.some(item=>resultAt(item,d,period)?.delta!==undefined)),[data,rangeDates,period])
  const growth=requested
  const dates=growth?paired:rangeDates
  useEffect(()=>{positions.set(scope,{metric,growth:requested,month,period,cursor,open})},[scope,metric,requested,month,period,cursor,open])
  const view=[scope,metric,month,growth,period].join(":")
  const shown=useReveal(view,dates.length>0)
  const plan=useMemo(()=>racePlan(data,dates,growth,period),[data,dates,growth,period])
  const steps=plan.days.length-1
  const running=frame<steps&&cursor===undefined&&!open
  const manual=cursor===undefined?-1:dates.indexOf(cursor)
  const date=manual>=0?dates[manual]:plan.days[Math.min(frame,steps)]
  const i=dates.indexOf(date)
  // Reuse the last frame's standings for movement arrows and re-renders.
  const ranked=useMemo(()=>{
    const cache=new Map<number,ReturnType<typeof standings>>()
    return (day:number)=>{
      let result=cache.get(day)
      if(!result){
        result=standings(data,day,growth,period)
        if(cache.size>=3)cache.delete(cache.keys().next().value!)
        cache.set(day,result)
      }
      return result
    }
  },[data,growth,period])
  const rows=ranked(date)
  const previous=manual>=0?dates[i-1]:plan.days[Math.min(frame,steps)-1]
  const prior=previous===undefined?[]:ranked(previous)
  const moves=movements(rows,prior)
  const slots=new Map(prior.map((r,i)=>[r.e.id,i]))
  const max=Math.max(plan.max,...rows.map(r=>Math.abs(r.score)))
  function step(offset:number){
    const next=dates[i+offset]
    if(next!==undefined){advance(frames);seek(next);expand("")}
  }
  function reset(){advance(0);seek(undefined);expand("")}
  useEffect(()=>{
    if(!shown||!running)return
    const timer=setTimeout(()=>advance(frame+1>=steps?frames:frame+1),frameDelay)
    return ()=>clearTimeout(timer)
  },[view,shown,running,frame,steps])
  const context={open,dark,growth,shown,max,accent,metric,date,month,labels,source,requested:requested}
  const cards=rows.map((row,rank)=><RankCard key={row.e.id} row={row} rank={rank} context={context}
    rise={(slots.get(row.e.id)??rank)-rank} movement={moves[rank]}
    toggle={()=>{advance(frames);seek(date);expand(open===row.e.id?"":row.e.id)}}/>)
  return <VStack spacing={10} frame={{maxWidth:"infinity"}}>
    <HStack spacing={3}>
      <HStack spacing={0} frame={{maxWidth:"infinity",height:38}} background="tertiarySystemFill" clipShape="capsule"
        contentShape="rect" simultaneousGesture={DragGesture({minDistance:10}).onEnded(({translation:t})=>{
          if(Math.abs(t.width)>Math.max(16,Math.abs(t.height)))step(t.width<0?1:-1)
        })}>
        {dates.length>1&&<Button buttonStyle="plain" action={()=>step(-1)} disabled={i===0} accessibilityLabel="上一期"><Image systemName="chevron.left" font={12} frame={{width:27,height:38}} contentShape="rect"/></Button>}
        <Text font={14} fontWeight="bold" lineLimit={1} minScaleFactor={.68} frame={{maxWidth:"infinity"}}>{dates.length?iso(date).replace(/-/g,"."):title}</Text>
        {weekly&&busy&&<ProgressView controlSize="mini"/>}
        {dates.length>1&&<Button buttonStyle="plain" action={()=>step(1)} disabled={i===dates.length-1} accessibilityLabel="下一期"><Image systemName="chevron.right" font={12} frame={{width:27,height:38}} contentShape="rect"/></Button>}
      </HStack>
      <VStack frame={{width:134}}>{weekly&&requested?<Switch labels={["7 天","30 天"]} index={period===7?0:1} color={accent} on={j=>{reset();setPeriod(j?30:7)}}/>:<Switch labels={["近 30 天","全部"]} index={month?0:1} color={accent} on={j=>{if(month!==!j){reset();range(!j)}}}/> }</VStack>
    </HStack>
    <HStack spacing={5}>
      <HStack spacing={12} frame={{maxWidth:"infinity",alignment:"leading"}}>
      {labels.map((label,j)=><Button key={label} buttonStyle="plain" action={()=>{if(metric!==j){reset();select(j)}}}>
        <VStack spacing={5} frame={{maxWidth:"infinity",height:38}} contentShape="rect">
          <Text font={14} fontWeight="bold" lineLimit={1} minScaleFactor={.72} foregroundStyle={metric===j?accent:"secondaryLabel"}>{label}</Text>
          <RoundedRectangle cornerRadius={2} fill={metric===j?accent:"clear"} frame={{width:22,height:3}}/>
        </VStack>
      </Button>)}
      </HStack>
      <VStack frame={{width:105}}><Switch labels={["总量","增量"]} index={+growth} color={accent} on={j=>{if(requested!==!!j){reset();sort(!!j)}}}/></VStack>
    </HStack>
    {!weekly&&!!rows.length&&<HStack foregroundStyle="secondaryLabel" padding={{horizontal:4}}>
      <Text font={11}>{"入榜 "+rows.length+" / "+entries.length}</Text><Spacer/>
      <Text font={11}>{growth?period+" 天变化 / 总量":"总量 / "+period+" 天变化"}</Text>
    </HStack>}
    {!!rows.length&&<ScrollView key={view} axes="vertical" scrollIndicator="visible"
        frame={{maxWidth:"infinity",maxHeight:"infinity"}}>
        <LazyVStack spacing={6} frame={{maxWidth:"infinity"}}
          animation={{animation:Animation.snappy({duration:motion}),value:date}}>
          {cards}
        </LazyVStack>
      </ScrollView>}
    {!rows.length&&<Text font={13} foregroundStyle="secondaryLabel">{busy?"正在读取记录…":error|| (growth&&data.dates.length?"暂无 "+period+" 天增量，可查看总量":"暂无可用记录")}</Text>}
  </VStack>
}

function RankCard({row,rank,context,movement,rise,toggle}:{
  row:ReturnType<typeof standings>[number],rank:number,movement:number,rise:number,toggle:()=>void,
  context:Pick<Props,"accent"|"metric"|"labels"|"source">&{open:string,dark:boolean,growth:boolean,shown:boolean,max:number,date:number,month:boolean,requested:boolean}
}){
    const {open,dark,growth,shown,max,accent,metric,date,month,labels,source,requested}=context
    const {e,value,delta,score}=row
    const numberWidth=82
    const active=open===e.id
    const difference=delta===undefined?"—":signed(delta)
    const ink=!delta?"secondaryLabel":delta>0?(dark?"#53DABC":"#087B63"):(dark?"#FFABA8":"#C83236")
    const move=movement
    const ratio=shown?Math.abs(score)/max:0
    return <VStack key={e.id} spacing={3} transition={Transition.opacity()}
      frame={{minHeight:54,maxWidth:"infinity"}}
      zIndex={rise>0?rise+1:rise<0?1:0}
      animation={{animation:Animation.snappy({duration:motion}),value:rank+":"+value+":"+score}}
      padding={{horizontal:8,vertical:5}} background="secondarySystemGroupedBackground" clipShape={{type:"rect",cornerRadius:14}}>
      <HStack spacing={6}>
        <VStack spacing={1} frame={{width:26}}>
          <Text monospacedDigit contentTransition="numericText" font={13} fontWeight={rank<3?"heavy":"medium"} foregroundStyle={rank<3?accent:"secondaryLabel"} frame={{width:26}} lineLimit={1} minScaleFactor={.8}>{String(rank+1).padStart(2,"0")}</Text>
          {!!move&&<Text font={10} fontWeight="bold" lineLimit={1} minScaleFactor={.65} foregroundStyle={move>0?(dark?"#53DABC":"#087B63"):(dark?"#FFABA8":"#C83236")}>{(move>0?"↑":"↓")+Math.abs(move)}</Text>}
        </VStack>
        {e.portrait()}
        <Button buttonStyle="plain" accessibilityLabel={e.name+" 的趋势"} action={toggle}>
          <VStack spacing={5} frame={{maxWidth:"infinity",minHeight:52}} contentShape="rect">
            <HStack spacing={4}>
              <Text font={15} fontWeight="semibold" lineLimit={1} minScaleFactor={.86} frame={{maxWidth:"infinity",alignment:"leading"}}>{e.name}</Text>
              <Text monospacedDigit contentTransition="numericText" font={17} fontWeight="bold" frame={{width:numberWidth,alignment:"trailing"}} foregroundStyle={growth?ink:"label"} lineLimit={1} minScaleFactor={.72} layoutPriority={1}>{growth?difference:compact(value)}</Text>
            </HStack>
            <HStack spacing={4}>
              <VStack frame={{maxWidth:"infinity",height:6}} background="tertiarySystemFill" clipShape="capsule">
                <GeometryReader>{g=><RoundedRectangle cornerRadius={3} fill={score<0?"#9373CE":e.color}
                  frame={{width:g.size.width,height:6}}
                  scaleEffect={{x:ratio,y:1,anchor:"leading"}} opacity={shown?1:.1}
                  animation={shown?{animation:Animation.snappy({duration:revealDuration}),value:ratio}:undefined}/>}</GeometryReader>
              </VStack>
              <Text monospacedDigit contentTransition="numericText" font={13} fontWeight="medium" lineLimit={1} minScaleFactor={.8} frame={{width:numberWidth,alignment:"trailing"}}
                foregroundStyle={growth?"secondaryLabel":ink}>{growth?compact(value):difference}</Text>
            </HStack>
          </VStack>
        </Button>
      </HStack>
      {(active||!requested)&&metric===1&&e.works?.(active,date)}
      {active&&<HStack frame={{maxWidth:"infinity",alignment:"trailing"}}>{e.portrait(true)}</HStack>}
      {active&&<Trend key={e.id+metric} end={date} linkedMonth={month} title={labels[metric]} series={[{label:labels[metric],source,color:e.color,points:e.points}]}/>}
    </VStack>
}
