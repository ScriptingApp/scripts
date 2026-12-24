import {LazyVStack,ScrollView,GeometryReader,RoundedRectangle,Button,useColorScheme,HStack,VStack,Image,Text,DragGesture,Spacer,useEffect,useState,useMemo,type VirtualNode} from "scripting"
import {Trend,Switch,useReveal,revealDuration,compact,signed,iso,type Point} from "./trend"

type Ink=`#${string}`
export type Entry={id:string,name:string,color:Ink,portrait:(link?:boolean)=>VirtualNode,points:Point[]}
export function timeline(entries:Entry[]){
  const dates=new Set<number>()
  const series=entries.map(e=>{
    const map=new Map(e.points)
    for(const d of map.keys())dates.add(d)
    return {e,map}
  })
  return {dates:Array.from(dates).sort((a,b)=>a-b),series}
}
export function standings(data:ReturnType<typeof timeline>,date:number,growth:boolean,latestOriginals=false){
  return data.series.flatMap(({e,map})=>{
    // Use only yesterday's observed total during a staggered refresh. Never impute growth.
    const pending=latestOriginals&&!growth&&date===data.dates.at(-1)&&!map.has(date)&&map.has(date-1)
    const value=map.get(pending?date-1:date),before=pending?undefined:map.get(date-30)
    if(value===undefined||growth&&before===undefined)return []
    const delta=before===undefined?undefined:value-before
    return [{e,value,delta,pending,score:growth?delta!:value}]
  }).sort((a,b)=>b.score-a.score||a.e.id.localeCompare(b.e.id))
}
type Props={
  scope:string,title:string,labels:string[],source:string,accent:Ink,entries:Entry[],metric:number,select:(i:number)=>void,
  busy:boolean,error?:string
}
const frames=30, motion=.52
export const frameDelay=850
// Keep real observation dates. Skip unusually sparse intermediate snapshots
// during autoplay only. All snapshots remain available by swiping.
export function racePlan(data:ReturnType<typeof timeline>,dates:number[],growth:boolean){
  const samples=dates.length<=frames+1?dates:Array.from({length:frames+1},(_,i)=>dates[Math.round(i*(dates.length-1)/frames)])
  const counts=samples.map(d=>data.series.reduce((n,{map})=>n+Number(map.has(d)&&(!growth||map.has(d-30))),0))
  const coverage=Math.min(8,Math.max(0,...counts))*.6
  const selected=samples.filter((_,i)=>i===samples.length-1||counts[i]>=coverage)
  const days=selected.length>1?selected:samples
  let max=1
  for(const d of days)for(const {map} of data.series){
    const n=map.get(d),base=growth?map.get(d-30):0
    if(n!==undefined&&base!==undefined)max=Math.max(max,Math.abs(n-base))
  }
  return {days,max}
}
export function movements(rows:ReturnType<typeof standings>,prior:ReturnType<typeof standings>){
  const ids=new Set(rows.map(r=>r.e.id))
  const old=new Map(prior.filter(r=>ids.has(r.e.id)).map((r,i)=>[r.e.id,i]))
  let slot=0
  return rows.map(({e})=>old.has(e.id)?old.get(e.id)!-slot++:0)
}
const positions=new Map<string,{metric:number,growth:boolean,month:boolean,cursor?:number,open:string}>()
export const savedMetric=(scope:string)=>positions.get(scope)?.metric??0
export function Board({scope,title,labels,source,accent,entries,metric,select,busy,error}:Props){
  const dark=useColorScheme()==="dark"
  const saved=positions.get(scope)
  const [growth,sort]=useState(saved?.growth??false),[month,range]=useState(saved?.month??true)
  const [cursor,seek]=useState<number|undefined>(saved?.open?saved.cursor:undefined)
  const [frame,advance]=useState(saved?.open?frames:0),[open,expand]=useState(saved?.open||"")
  useEffect(()=>{positions.set(scope,{metric,growth,month,cursor,open})},[scope,metric,growth,month,cursor,open])
  const data=useMemo(()=>timeline(entries),[entries])
  const last=data.dates[data.dates.length-1]
  const dates=useMemo(()=>data.dates.filter(d=>(!month||d>last-30)&&
    (!growth||data.series.some(({map})=>map.has(d)&&map.has(d-30)))),[data,month,growth])
  const view=[scope,metric,month,growth].join(":")
  const shown=useReveal(view,dates.length>0)
  const plan=useMemo(()=>racePlan(data,dates,growth),[data,dates,growth])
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
        result=standings(data,day,growth,metric===1)
        if(cache.size>=3)cache.delete(cache.keys().next().value!)
        cache.set(day,result)
      }
      return result
    }
  },[data,growth,metric])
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
    if(!shown||!running||busy&&rows.length<Math.min(8,entries.length))return
    const timer=setTimeout(()=>advance(frame+1>=steps?frames:frame+1),frameDelay)
    return ()=>clearTimeout(timer)
  },[view,shown,running,frame,steps,busy,rows.length,entries.length])
  const context={open,dark,growth,shown,max,accent,metric,date,month,labels,source,requested:growth}
  const cards=rows.map((row,rank)=><RankCard key={row.e.id} row={row} rank={rank} context={context}
    rise={(slots.get(row.e.id)??rank)-rank} movement={moves[rank]}
    toggle={()=>{advance(frames);seek(date);expand(open===row.e.id?"":row.e.id)}}/>)
  return <VStack spacing={8} frame={{maxWidth:"infinity"}}>
    <HStack spacing={3}>
      <HStack spacing={0} frame={{maxWidth:"infinity",height:38}} background="clear" clipShape="capsule"
        contentShape="rect" simultaneousGesture={DragGesture({minDistance:10}).onEnded(({translation:t})=>{
          if(Math.abs(t.width)>Math.max(16,Math.abs(t.height)))step(t.width<0?1:-1)
        })}>
        {dates.length>1&&<Button buttonStyle="plain" action={()=>step(-1)} disabled={i===0} accessibilityLabel="上一期"><Image systemName="chevron.left" font={12} frame={{width:27,height:38}} contentShape="rect"/></Button>}
        <Text monospacedDigit font={15} fontWeight="bold" lineLimit={1} minScaleFactor={.78} frame={{maxWidth:"infinity"}}>{dates.length?iso(date).replace(/-/g,"."):title}</Text>
        {dates.length>1&&<Button buttonStyle="plain" action={()=>step(1)} disabled={i===dates.length-1} accessibilityLabel="下一期"><Image systemName="chevron.right" font={12} frame={{width:27,height:38}} contentShape="rect"/></Button>}
      </HStack>
      <VStack frame={{width:134}}><Switch neutral labels={["近 30 天","全部"]} index={month?0:1} color={accent} on={j=>{if(month!==!j){reset();range(!j)}}}/></VStack>
    </HStack>
    <HStack spacing={5}>
      <HStack spacing={12} frame={{maxWidth:"infinity",alignment:"leading"}}>
      {labels.map((label,j)=>!label?null:<Button key={label} buttonStyle="plain" action={()=>{if(metric!==j){reset();select(j)}}}>
        <VStack spacing={5} frame={{maxWidth:"infinity",height:38}} contentShape="rect">
          <Text font={14} fontWeight="bold" lineLimit={1} minScaleFactor={.72} foregroundStyle={metric===j?accent:"secondaryLabel"}>{label}</Text>
          <RoundedRectangle cornerRadius={2} fill={metric===j?accent:"clear"} frame={{width:22,height:3}}/>
        </VStack>
      </Button>)}
      </HStack>
      <VStack frame={{width:105}}><Switch labels={["总量","增量"]} index={+growth} color={accent} on={j=>{if(growth!==!!j){reset();sort(!!j)}}}/></VStack>
    </HStack>
    {!!rows.length&&<ScrollView key={view} axes="vertical" scrollIndicator="visible"
      accessibilityLabel={"入榜 "+rows.length+" / "+entries.length} frame={{maxWidth:"infinity",maxHeight:"infinity"}}>
      <LazyVStack spacing={4} frame={{maxWidth:"infinity"}} animation={{animation:Animation.snappy({duration:motion}),value:date}}>
        {cards}
      </LazyVStack>
    </ScrollView>}
    {!rows.length&&<Text font={13} foregroundStyle="secondaryLabel">{busy?"正在读取记录…":error|| (growth&&data.dates.length?"缺少相隔 30 天的记录":"暂无可用记录")}</Text>}
  </VStack>
}

function RankCard({row,rank,context,movement,rise,toggle}:{
  row:ReturnType<typeof standings>[number],rank:number,movement:number,rise:number,toggle:()=>void,
  context:Pick<Props,"accent"|"metric"|"labels"|"source">&{open:string,dark:boolean,growth:boolean,shown:boolean,max:number,date:number,month:boolean,requested:boolean}
}){
    const {open,dark,growth,shown,max,accent,metric,date,month,labels,source,requested}=context
    const {e,value,delta,score,pending}=row
    const numberWidth=82
    const active=open===e.id
    const difference=pending?iso(date-1).slice(5).replace("-","/")+" 记录":delta===undefined?"—":signed(delta)
    const ink=!delta?"secondaryLabel":delta>0?(dark?"#53DABC":"#087B63"):(dark?"#FFABA8":"#C83236")
    const move=pending?0:movement
    const ratio=shown?Math.abs(score)/max:0
    return <VStack key={e.id} spacing={3} transition={Transition.opacity()}
      frame={{minHeight:54,maxWidth:"infinity"}}
      zIndex={rise>0?rise+1:rise<0?1:0}
      animation={{animation:Animation.snappy({duration:motion}),value:rank+":"+value+":"+score}}
      padding={{horizontal:8,vertical:5}} background={active?"tertiarySystemFill":"clear"} clipShape={{type:"rect",cornerRadius:14}}>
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
      {active&&<HStack frame={{maxWidth:"infinity",alignment:"trailing"}}>{e.portrait(true)}</HStack>}
      {active&&<Trend key={e.id+metric} end={pending?date-1:date} linkedMonth={month} title={labels[metric]} series={[{label:labels[metric],source,color:e.color,points:e.points}]}/>}
    </VStack>
}
