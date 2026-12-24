import {readable} from "./oshi"
import {useColorScheme,GeometryReader,Button,HStack,VStack,Text,DragGesture,Spacer,SVG,useEffect,useState} from "scripting"

export type Point=[number,number]
export type Series={label:string,source:string,points:Point[],color:`#${string}`,pending?:boolean}
export const day=86400000
export const today=()=>Math.floor(Date.now()/day)
export const iso=(d:number)=>new Date(d*day).toISOString().slice(0,10)
export function interval(points:Point[],month:boolean){
  return month?points.filter(p=>p[0]>today()-30):points
}
export function compact(n:number){
  const unit=n>=1e8?1e8:n>=1e4?1e4:1
  return unit===1?n.toLocaleString("en-US"):(n/unit).toFixed(2)+(unit===1e8?" 亿":" 万")
}
export const signed=(n:number)=> (n>0?"+":n<0?"−":"")+compact(Math.abs(n))
// Match the exact bucket geometry used to paint the bars.
export function sampleIndex(rows:Point[],fraction:number){
  if(!rows.length)return -1
  const first=rows[0][0],span=rows[rows.length-1][0]-first+1
  const slots=Math.min(36,span),target=Math.min(slots-1,Math.max(0,Math.floor(fraction*slots)))
  let best=0,distance=Infinity
  rows.forEach(([d],i)=>{
    const gap=Math.abs(Math.floor((d-first)*slots/span)-target)
    if(gap<=distance){distance=gap;best=i}
  })
  return best
}
export function plot(rows:Point[],index:number,color:string,change=false){
  if(!rows.length)return ""
  // Keep actual samples, including the cursor, when several dates share a pixel bucket.
  const start=rows[0][0],span=rows[rows.length-1][0]-start+1
  const slots=Math.min(36,span),step=300/slots,w=Math.min(18,step*.68)
  const bars=new Map<number,number>()
  rows.forEach(([date],i)=>{
    const slot=Math.floor((date-start)*slots/span)
    if(bars.get(slot)!==index)bars.set(slot,i)
  })
  const base=change?rows[0][1]:0
  let high=0,low=0
  for(const [,v] of rows){high=Math.max(high,v-base);low=Math.min(low,v-base)}
  const scale=78/(high-low||1),zero=4+(high||low?high*scale:39)
  const shapes=Array.from(bars,([slot,i])=>{
    const v=rows[i][1]-base,h=Math.max(2,Math.abs(v)*scale)
    const y=v>0?zero-h:v<0?zero:zero-1
    return '<rect x="'+(step*(slot+.5)-w/2)+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+Math.min(h/2,w/2,6)+'" fill="'+(v<0?"#8872D9":color)+'" fill-opacity="'+(i===index?1:i>index?.23:.54)+'"/>'
  })
  const baseline=low<0?'<line x1="0" x2="300" y1="'+zero+'" y2="'+zero+'" stroke="#8E8E93" stroke-opacity=".4" stroke-width=".8"/>':""
  return '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="86" viewBox="0 0 300 86" preserveAspectRatio="none">'+baseline+shapes.join("")+'</svg>'
}
// Let the initial layout commit before animating. No per-frame JS or data refetch.
export const revealDuration=.48
export function useReveal(key:string,available:boolean){
  const [visible,setVisible]=useState("")
  useEffect(()=>{
    if(!available){setVisible("");return}
    const timer=setTimeout(()=>setVisible(key),60)
    return ()=>clearTimeout(timer)
  },[key,available])
  return available&&visible===key
}
export function Switch({labels,index,on,color,neutral=false}:{neutral?:boolean,labels:string[],index:number,on:(i:number)=>void,color:`#${string}`}){
  return <VStack frame={{maxWidth:"infinity",height:38}}><GeometryReader>{g=><HStack spacing={0} padding={3} background="tertiarySystemFill" clipShape="capsule">
    {labels.map((s,i)=><Button key={s} buttonStyle="plain" action={()=>on(i)}>
      <Text font={13} fontWeight="semibold" lineLimit={1} minScaleFactor={.72} foregroundStyle={index===i?(neutral?"#18181B":"white"):"secondaryLabel"}
        frame={{width:Math.max(1,Math.floor((g.size.width-6)/labels.length)),height:32}} background={index===i?(neutral?"white":color):"clear"} clipShape="capsule" contentShape="rect">{s}</Text>
    </Button>)}
  </HStack>}</GeometryReader></VStack>
}
const totalMs=1650,changeMs=2350
export function Trend({series,title,end=today(),linkedMonth}:{series:Series[],title:string,end?:number,linkedMonth?:boolean}){
  const [choice,select]=useState(-1),[localMonth,range]=useState(true),[cursor,seek]=useState(-1)
  const month=linkedMonth??localMonth
  const dark=useColorScheme()==="dark"
  const sample=(s:Series)=>s.points.filter(([d])=>d<=end&&(!month||d>=end-30))
  const selected=choice>=0?choice:Math.max(0,series.findIndex(s=>sample(s).length>0))
  const current=series[selected],rows=sample(current)
  const i=cursor<0?rows.length-1:Math.min(cursor,rows.length-1),p=rows[i]
  const diff=p?p[1]-rows[0][1]:0
  const ink=readable(current.color,dark)
  const key=[title,selected,month,end,rows.length>1].join(":")
  const [mode,display]=useState({key:"",change:false,manual:false})
  const change=mode.key===key&&mode.change
  const manual=mode.key===key&&mode.manual
  useEffect(()=>{
    if(manual||rows.length<2)return
    const timer=setTimeout(()=>display({key,change:!change,manual:change}),change?changeMs:totalMs)
    return ()=>clearTimeout(timer)
  },[key,manual,change])
  const shown=useReveal(key+":"+change,!!p)
  const chooseMode=(next:boolean)=>display({key,change:next,manual:true})
  const restart=()=>{seek(-1);display({key:"",change:false,manual:false})}
  // Grow gains and losses away from the same zero baseline used by plot().
  const base=change&&rows.length?rows[0][1]:0
  let high=0,low=0
  for(const [,v] of rows){high=Math.max(high,v-base);low=Math.min(low,v-base)}
  const axis=high===low?.5:(4+78*high/(high-low))/86
  return <VStack spacing={9} padding={10} background="ultraThinMaterial" clipShape={{type:"rect",cornerRadius:18}}>
    {linkedMonth===undefined&&<HStack spacing={6}><Text font={15} fontWeight="bold" lineLimit={1} minScaleFactor={.76}>{title}</Text><Spacer/>
      <VStack frame={{width:135}}><Switch labels={["近 30 天","全部"]} index={month?0:1} color={readable(current.color,false)} on={v=>{if(month!==!v){range(!v);restart()}}}/></VStack>
    </HStack>}
    {series.length>1&&<HStack spacing={6}>{series.map((s,j)=>{
      const list=sample(s),last=list[list.length-1]
      return <Button key={s.label} buttonStyle="plain" action={()=>{if(j!==selected){select(j);restart()}}}>
        <VStack alignment="leading" spacing={3} padding={9} frame={{maxWidth:"infinity",alignment:"leading"}} background={selected===j?"secondarySystemFill":"clear"} clipShape={{type:"rect",cornerRadius:13}} contentShape="rect">
          <Text foregroundStyle={selected===j?ink:"secondaryLabel"} font={13} lineLimit={1}>{s.label}</Text>
          <Text monospacedDigit font={20} fontWeight="bold" lineLimit={1} minScaleFactor={.65}>{last?compact(last[1]):s.pending?"…":"—"}</Text>
        </VStack>
      </Button>
    })}</HStack>}
    <Button buttonStyle="plain" accessibilityLabel={change?"查看总量":"查看增减"} action={()=>{if(rows.length>1)chooseMode(!change)}}>
    <HStack spacing={6} contentShape="rect">
      <VStack alignment="leading" spacing={3} frame={{maxWidth:"infinity",alignment:"leading"}}>
        <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>{p?iso(p[0]):"—"}</Text>
        <Text monospacedDigit font={23} fontWeight="bold" lineLimit={1} minScaleFactor={.68} foregroundStyle={change?(diff<0?"#8872D9":ink):"label"}>
          {!p?"—":change?signed(diff):p[1].toLocaleString("en-US")}
        </Text>
      </VStack>
      <Text font={13} fontWeight="semibold" foregroundStyle={ink} lineLimit={1} minScaleFactor={.75}>{(linkedMonth===undefined?"":title+" · ")+(change?"增减":"总量")}</Text>
    </HStack>
    </Button>
    {p?<VStack spacing={5}>
      {rows.length>1&&<HStack spacing={4}>
        <Text font={12} foregroundStyle="secondaryLabel">{"较 "+iso(rows[0][0])}</Text>
        {!change&&<Text font={12} fontWeight="semibold" foregroundStyle={diff<0?"#8872D9":ink}>{signed(diff)}</Text>}
        <Spacer/>
        {change&&<Text font={12} lineLimit={1} minScaleFactor={.75}>{"总量 "+compact(p[1])}</Text>}
      </HStack>}
      <VStack frame={{height:100}}>
        <GeometryReader>{g=>{
          const choose=(x:number)=>{if(!manual)chooseMode(change);seek(sampleIndex(rows,x/Math.max(1,g.size.width)))}
          return <SVG code={plot(rows,i,current.color,change)} resizable frame={{width:g.size.width,height:96}}
            scaleEffect={{x:1,y:shown?1:.02,anchor:{x:.5,y:axis}}} opacity={shown?1:.12}
            animation={shown?{animation:Animation.snappy({duration:revealDuration}),value:shown}:undefined}
            contentShape="rect" accessibilityLabel={"查看记录 "+iso(p[0])}
            onTapGesture={{coordinateSpace:"local",perform:point=>choose(point.x)}}
            simultaneousGesture={DragGesture({minDistance:5,coordinateSpace:"local"}).onChanged(({location,translation})=>{
              if(Math.abs(translation.width)>Math.abs(translation.height))choose(location.x)
            })}/>
        }}</GeometryReader>
      </VStack>
      <HStack spacing={4} foregroundStyle="secondaryLabel">
        <Text monospacedDigit font={12} foregroundStyle="secondaryLabel">{iso(rows[0][0]).slice(month?5:0)}</Text>
        {rows.length>1&&<Spacer/>}
        {rows.length>1&&<Text monospacedDigit font={12} foregroundStyle="secondaryLabel">{iso(rows[rows.length-1][0]).slice(month?5:0)}</Text>}
      </HStack>
    </VStack>:<Text font={13} foregroundStyle="secondaryLabel">{current.pending?"正在获取记录…":current.points.length?"近 30 天无记录，切换全部查看":"暂无数据"}</Text>}
  </VStack>
}
