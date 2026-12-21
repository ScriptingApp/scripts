import {GeometryReader,Button,HStack,VStack,Text,DragGesture,Spacer,SVG,useEffect,useState} from "scripting"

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
  return unit===1?String(n):+(n/unit).toFixed(2)+(unit===1e8?" 亿":" 万")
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
  const slots=Math.min(36,span),step=300/slots,w=Math.min(24,step*.73)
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
    return '<rect x="'+(step*(slot+.5)-w/2)+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+Math.min(h/2,w/2,6)+'" fill="'+(v<0?"#8872D9":color)+'" fill-opacity="'+(i===index?1:.39)+'"/>'
  })
  return '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="86" viewBox="0 0 300 86" preserveAspectRatio="none">'+shapes.join("")+'</svg>'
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
export function Switch({labels,index,on,color}:{labels:string[],index:number,on:(i:number)=>void,color:`#${string}`}){
  return <VStack frame={{maxWidth:"infinity",height:38}}><GeometryReader>{g=><HStack spacing={0} padding={3} background="rgba(128,128,128,0.10)" clipShape="capsule">
    {labels.map((s,i)=><Button key={s} buttonStyle="plain" action={()=>on(i)}>
      <Text font={13} fontWeight="semibold" lineLimit={1} minScaleFactor={.72} foregroundStyle={index===i?"white":"label"}
        frame={{width:Math.max(1,Math.floor((g.size.width-6)/labels.length)),height:32}} background={index===i?color:"clear"} clipShape="capsule" contentShape="rect">{s}</Text>
    </Button>)}
  </HStack>}</GeometryReader></VStack>
}
export function Trend({series,title,end=today()}:{series:Series[],title:string,end?:number}){
  const [choice,select]=useState(-1),[month,range]=useState(true),[cursor,seek]=useState(-1),[change,toggle]=useState(false)
  const sample=(s:Series)=>s.points.filter(([d])=>d<=end&&(!month||d>end-30))
  const selected=choice>=0?choice:Math.max(0,series.findIndex(s=>sample(s).length>0))
  const current=series[selected],rows=sample(current)
  const i=cursor<0?rows.length-1:Math.min(cursor,rows.length-1),p=rows[i]
  const shown=useReveal([title,selected,month,change].join(":"),!!p)
  // Grow gains and losses away from the same zero baseline used by plot().
  const base=change&&rows.length?rows[0][1]:0
  let high=0,low=0
  for(const [,v] of rows){high=Math.max(high,v-base);low=Math.min(low,v-base)}
  const axis=high===low?.5:(4+78*high/(high-low))/86
  return <VStack spacing={9} padding={10} background="ultraThinMaterial" clipShape={{type:"rect",cornerRadius:18}}>
    <HStack spacing={6}><Text font={15} fontWeight="bold" lineLimit={1} minScaleFactor={.76}>{title}</Text><Spacer/>
      <VStack frame={{width:135}}><Switch labels={["近 30 天","全部"]} index={month?0:1} color={current.color} on={v=>{range(!v);seek(-1)}}/></VStack>
    </HStack>
    {series.length>1&&<HStack spacing={6}>{series.map((s,j)=>{
      const list=sample(s),last=list[list.length-1]
      return <Button key={s.label} buttonStyle="plain" action={()=>{select(j);seek(-1)}}>
        <VStack alignment="leading" spacing={3} padding={9} frame={{maxWidth:"infinity",alignment:"leading"}} background={selected===j?"secondarySystemFill":"clear"} clipShape={{type:"rect",cornerRadius:13}} contentShape="rect">
          <Text foregroundStyle={selected===j?s.color:"secondaryLabel"} font={13} lineLimit={1}>{s.label}</Text>
          <Text font={20} fontWeight="bold" lineLimit={1} minScaleFactor={.65}>{last?compact(last[1]):s.pending?"…":"—"}</Text>
        </VStack>
      </Button>
    })}</HStack>}
    <HStack spacing={4}><VStack alignment="leading" spacing={2}>
      <Text font={11} foregroundStyle="secondaryLabel">{p?iso(p[0]):"—"}</Text>
      <Text font={18} fontWeight="bold" lineLimit={1} minScaleFactor={.6}>{p?p[1].toLocaleString("en-US"):"—"}</Text>
    </VStack><Spacer/><VStack frame={{width:112}}><Switch labels={["总量","增减"]} index={+change} color={current.color} on={v=>toggle(!!v)}/></VStack></HStack>
    {p?<VStack spacing={4}>
      {change&&<HStack><Text font={12}>{"较 "+iso(rows[0][0])}</Text><Spacer/><Text font={14} fontWeight="bold">{signed(p[1]-rows[0][1])}</Text></HStack>}
      <VStack frame={{height:92}}>
        <GeometryReader>{g=>{
          const choose=(x:number)=>seek(sampleIndex(rows,x/Math.max(1,g.size.width)))
          return <SVG code={plot(rows,i,current.color,change)} resizable frame={{width:g.size.width,height:86}}
            scaleEffect={{x:1,y:shown?1:.02,anchor:{x:.5,y:axis}}} opacity={shown?1:.12}
            animation={shown?{animation:Animation.snappy({duration:revealDuration}),value:shown}:undefined}
            contentShape="rect" accessibilityLabel={"查看记录 "+iso(p[0])}
            onTapGesture={{coordinateSpace:"local",perform:point=>choose(point.x)}}
            simultaneousGesture={DragGesture({minDistance:5,coordinateSpace:"local"}).onChanged(({location,translation})=>{
              if(Math.abs(translation.width)>Math.abs(translation.height))choose(location.x)
            })}/>
        }}</GeometryReader>
      </VStack>
      <HStack><Text font={11}>{iso(rows[0][0])}</Text><Spacer/><Text font={11}>{rows.length===1?"仅一条记录":iso(rows[rows.length-1][0])}</Text></HStack>
      <Text font={11} foregroundStyle="secondaryLabel">{current.source}</Text>
    </VStack>:<Text font={13} foregroundStyle="secondaryLabel">{current.pending?"正在获取记录…":current.points.length?"近 30 天无记录，切换全部查看":current.source+" 暂无数据"}</Text>}
  </VStack>
}
