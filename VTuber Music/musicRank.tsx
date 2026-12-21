import {Button,Image,VStack,Text,useEffect,useMemo,useState} from "scripting"
import {artistKey} from "./charts"
import type {Member} from "./catalogue"
import {channels} from "./playback"
import type {Singer} from "./musicModel"
import {cachedAudience,listeners,originalIndex,uniqueArtist,originals,type Plays} from "./musicTrend"
import {Board,RankEntry,savedMetric,type Entry} from "./ranking"
import {day,type Point} from "./trend"

type Props={org:string,roster?:Member[],visit:(m:Member)=>void,channel:(s:Singer)=>void}
const accent="#D90825"
const expanded=new Set<string>()
const themes:Record<string,`#${string}`>={hoshimachisuisei:"#5A7FE8",sakuramiko:"#F28AA8",tokoyamitowa:"#8B72D8",gawrgura:"#40A6FF",houshoumarine:"#F04768",hakuikoyori:"#F095B7"}
const colors=["#E36593","#8F79ED","#38AEDF","#DD8055","#04B8A0","#D76ECC"] as const
export function MusicRank(props:Props){
  const [open,toggle]=useState(expanded.has(props.org))
  return <VStack spacing={8}>
    <RankEntry title="音乐动态排行" accent={accent} open={open} toggle={()=>{
      if(open)expanded.delete(props.org);else expanded.add(props.org)
      toggle(!open)
    }}/>
    {open&&<Artists {...props}/>}
  </VStack>
}
function Artists({org,roster,visit,channel}:Props){
  const holo=org==="Hololive"
  const [metric,select]=useState(holo?savedMetric(org):1)
  const [people,setPeople]=useState<Singer[]>([]),[stats,setStats]=useState(cachedAudience)
  const [plays,save]=useState<Record<string,Point[]>>({})
  const [busy,wait]=useState(true),[error,fail]=useState(""),[size,load]=useState(10),[more,next]=useState(false)
  useEffect(()=>{
    if(holo)return
    let active=true
    channels().then(v=>{if(active)setPeople(v)}).catch(()=>{if(active)fail("无法读取艺人，请检查数据源设置")})
    return ()=>{active=false}
  },[org])
  const artists=useMemo(()=>holo?(roster||[]).map(m=>({id:m.url,name:m.name,alias:m.alias,photo:m.avatar,go:()=>visit(m)})):
    people.map(m=>({...m,go:()=>channel(m)})),[roster,people,holo,visit,channel])
  // Keep requests independent of the music player's progress renders.
  const identity=JSON.stringify(artists.map(a=>[a.id,a.name,a.alias]))
  useEffect(()=>{
    let active=true
    wait(true);fail("");next(false)
    async function fill(){
      if(!metric){
        if(!holo){fail("该团体暂无月听众来源");return}
        const data=await listeners()
        if(active)setStats(data)
        return
      }
      if(!artists.length)return
      const index=await originalIndex()
      if(!active)return
      const values:Record<string,Point[]>={}
      const queue=artists.filter(a=>{
        const slug=uniqueArtist(index,[a.name,a.alias])
        if(!slug)return false
        const old=Storage.get<Plays>("music_original_"+slug)
        if(old)values[a.id]=old.points
        return !old||Date.now()-old.at>=day/2
      })
      save({...values})
      next(queue.length>size)
      for(let i=0;i<Math.min(size,queue.length)&&active;i+=2){
        await Promise.all(queue.slice(i,i+2).map(a=>originals([a.name,a.alias],p=>{values[a.id]=p.points}).catch(()=>{})))
        if(active)save({...values})
      }
    }
    fill().catch(()=>{if(active)fail("数据源暂不可用")}).finally(()=>{if(active)wait(false)})
    return ()=>{active=false}
  },[identity,metric,size,holo])
  const entries:Entry[]=useMemo(()=>artists.map(a=>{
    const item=holo&&stats&&(stats.items[artistKey(a.alias)]||stats.items[artistKey(a.name)])
    const name=a.alias||a.name
    const color=themes[artistKey(a.name)]||themes[artistKey(a.alias)]||colors[Array.from(a.id).reduce((sum,c)=>sum+c.charCodeAt(0),0)%colors.length]
    return {id:a.id,name,color,points:metric?plays[a.id]||[]:item&&stats?.series[item.id]||[],
      portrait:()=> <Button buttonStyle="plain" action={a.go} accessibilityLabel={name+" 的主页"}>
        {a.photo?<Image imageUrl={a.photo} resizable scaleToFill frame={{width:38,height:38}} clipShape="circle"/>:
          <Text frame={{width:38,height:38}} background="secondarySystemFill" clipShape="circle">{name.slice(0,1)}</Text>}
      </Button>}
  }),[identity,stats,plays,metric,visit,channel])
  return <Board scope={org} title="音乐排行" labels={["每月听众","原创曲播放数"]} source={metric?"Chart Log · 含合作":"Spotify"}
    accent={accent} metric={metric} select={select} busy={busy} entries={entries} error={error} more={metric&&more?()=>load(size+10):undefined}/>
}
