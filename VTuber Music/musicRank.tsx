import {Picture} from "./picture"
import {memberColor} from "./oshi"
import {Button,HStack,Image,Text,useEffect,useMemo,useState} from "scripting"
import {artistKey} from "./charts"
import type {Member} from "./catalogue"
import {channels} from "./playback"
import type {Singer} from "./musicModel"
import {cachedAudience,listeners,originalIndex,uniqueArtist,originals,type Plays} from "./musicTrend"
import {Board,savedMetric,type Entry} from "./ranking"
import {day,type Point} from "./trend"

type Props={org:string,roster?:Member[],visit:(m:Member)=>void,channel:(s:Singer)=>void}
const accent="#D90825"
export function MusicRank({org,roster,visit,channel}:Props){
  const holo=org==="Hololive"
  const [choice,select]=useState(savedMetric(org))
  const metric=holo?choice:1
  const [people,setPeople]=useState<Singer[]>([]),[stats,setStats]=useState(cachedAudience)
  const [plays,save]=useState<Record<string,Point[]>>({})
  const [busy,wait]=useState(true),[error,fail]=useState("")
  useEffect(()=>{
    if(holo)return
    let active=true
    channels().then(v=>{if(active){setPeople(v);if(!v.length){fail("暂无艺人记录");wait(false)}}}).catch(()=>{if(active){fail("无法读取艺人，请检查数据源设置");wait(false)}})
    return ()=>{active=false}
  },[org])
  const artists=useMemo(()=>holo?(roster||[]).map(m=>({id:m.url,name:m.name,alias:m.alias,photo:m.avatar,go:()=>visit(m)})):
    people.map(m=>({...m,go:()=>channel(m)})),[roster,people,holo,visit,channel])
  // Keep requests independent of the music player's progress renders.
  const identity=JSON.stringify(artists.map(a=>[a.id,a.name,a.alias]))
  useEffect(()=>{
    let active=true
    wait(true);fail("")
    if(!holo&&!artists.length)return
    async function fill(){
      if(!metric){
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
      let updated=0
      for(let i=0;i<queue.length&&active;i+=2){
        await Promise.all(queue.slice(i,i+2).map(a=>originals([a.name,a.alias],p=>{values[a.id]=p.points}).catch(()=>{})))
        if(active&&(i+2>=queue.length||Date.now()-updated>=900)){
          updated=Date.now()
          save({...values})
        }
      }
      if(active&&!Object.keys(values).length)fail("暂无可核实的原创曲播放记录")
    }
    fill().catch(()=>{if(active)fail("数据源暂不可用")}).finally(()=>{if(active)wait(false)})
    return ()=>{active=false}
  },[identity,metric,holo])
  const entries:Entry[]=useMemo(()=>artists.map(a=>{
    const item=holo&&stats&&(stats.items[artistKey(a.alias)]||stats.items[artistKey(a.name)])
    const name=a.alias||a.name
    const color=memberColor(org,a.id,a.name,a.alias)
    return {id:a.id,name,color,points:metric?plays[a.id]||[]:item&&stats?.series[item.id]||[],
      portrait:(link=false)=> <Button buttonStyle="plain" action={a.go} accessibilityLabel={name+" 的主页"}>
        {link?<HStack spacing={4} padding={{horizontal:6}} frame={{height:40}} foregroundStyle={accent}><Text font={14} fontWeight="semibold">艺人主页</Text><Image systemName="chevron.right" font={11}/></HStack>:a.photo?<Picture imageUrl={a.photo} resizable scaleToFill frame={{width:40,height:40}} clipShape="circle"/>:
          <Text frame={{width:40,height:40}} background="secondarySystemFill" clipShape="circle">{name.slice(0,1)}</Text>}
      </Button>}
  }),[org,artists,stats,plays,metric])
  return <Board scope={org} title="音乐排行" labels={[holo?"每月听众":"","原创曲播放数"]} source={metric?"Chart Log · 含合作":"Spotify"}
    accent={accent} metric={metric} select={select} busy={busy} entries={entries} error={error}/>
}
