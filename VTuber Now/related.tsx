import {CreditLink} from "./memberRoute"
import {getOrg,isHolo} from "./org"
import {dexKey,reason} from "./dexClient"
import {orderedLinks,type LinkedVideo} from "./relations"
import {cachedRelations,readRelations,useVideoSheet} from "./player"
import {ZStack,Button, HStack, Image, NavigationLink, ScrollView, Spacer, Text, VStack, fetch, useEffect, useRef, useState} from "scripting"
import {parseMedia,yt} from "./media"
import {feedEntries,readDescription,refsFrom,reverse,type Entry} from "./relations"
import {recordWatch} from "./data"
import type {Content,Stream} from "./types"

type Item=LinkedVideo
const pairs=new Map<string,Item[]>()
function linkBoth(current:Item,rows:Item[]){
  const keep=(id:string,list:Item[])=>{
    pairs.delete(id)
    pairs.set(id,list)
    while(pairs.size>128)pairs.delete(pairs.keys().next().value!)
  }
  keep(current.id,rows)
  for(const v of rows){
    const old=pairs.get(v.id)||[]
    if(old.some(t=>t.id===current.id))continue
    keep(v.id,[{...current,seconds:undefined},...old])
  }
}
const key="holo_clip_graph_v1"
const index=new Map<string,Entry>()
let ready=false
function restoreIndex(){
  if(ready)return
  ready=true
  for(const entry of Storage.get<Entry[]>(key)||[])index.set(entry.id,entry)
}
let writing=false
const feeds=[["飛鼠工坊","UCQQZwDRzuDZwe9q0Tldtx6Q"],["單推的DD","UCX6fKN_3fpg5aq_G9WinaBg"]]
const url=(id:string)=>yt+"/watch?v="+id
const thumb=(id:string)=>"https://i.ytimg.com/vi/"+id+"/mqdefault.jpg"
const headers={"User-Agent":"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"}
async function textAt(address:string){
  const res=await fetch(address,{headers,timeout:12})
  if(!res.ok)throw Error("HTTP "+res.status)
  return res.text()
}
function save(entries:Entry[]){
  if(!entries.length)return
  for(const e of entries){index.delete(e.id);index.set(e.id,e)}
  while(index.size>220)index.delete(index.keys().next().value!)
  if(writing)return
  writing=true
  setTimeout(()=>{writing=false;Storage.set(key,[...index.values()])},200)
}
let syncing:Promise<boolean>|undefined
async function updateIndex(force:boolean){
  if(!isHolo())return false
  if(!force&&index.size&&Date.now()-(Storage.get<number>(key+"_at")||0)<900000)return true
  if(syncing)return syncing
  syncing=Promise.allSettled(feeds.map(async ([author,id])=>{
    const entries=feedEntries(await textAt(yt+"/feeds/videos.xml?channel_id="+id),author)
    if(!entries.length)throw Error("empty")
    return entries
  })).then(results=>{
    save(results.flatMap(r=>r.status==="fulfilled"?r.value:[]))
    const ok=results.every(r=>r.status==="fulfilled")
    if(ok)Storage.set(key+"_at",Date.now())
    return ok
  }).finally(()=>{syncing=undefined})
  return syncing
}
function asItem(v:Content|Stream):Item{
  return {id:v.id,channel:v.channel,avatar:v.avatar,title:v.title||v.talent,author:v.talent,kind:!("type" in v)||v.type==="live"||v.type==="upcoming"?"stream":v.type,clip:"type" in v&&v.type==="clip"}
}
async function inspectClip(item:Item,force=false){
  const old=index.get(item.id)
  if(old&&!force&&Date.now()-old.at<86400000)return old
  const desc=readDescription(await textAt(url(item.id)),item.id)
  const entry={id:item.id,title:item.title,author:item.author,refs:refsFrom(desc,item.id),at:Date.now()}
  save([entry])
  return entry
}
function related(item:Item):Item[]{
  const linked=cachedRelations(item)?.rows
  if(linked?.length)return linked
  const previous=linked??pairs.get(item.id)
  if(previous?.length)return previous
  if(item.clip)return (index.get(item.id)?.refs||[]).map(r=>({
    id:r.id,title:r.title||"YouTube · "+r.id,author:"",
    seconds:r.seconds,clip:false,uncertain:!r.explicit
  }))
  return reverse([...index.values()],item.id).map(e=>({id:e.id,title:e.title,author:e.author,clip:true}))
}
const search=(id:string)=>yt+"/results?search_query="+encodeURIComponent('"'+id+'" '+getOrg()+' 中文')
async function expand(id:string,stillActive:()=>boolean,progress:()=>void){
  const address=search(id)
  const html=await textAt(address)
  if(!stillActive())return false
  const candidates=parseMedia(html,"烤肉",address).filter(c=>c.id!==id&&!index.has(c.id)).slice(0,6)
  let failures=0
  async function next(){
    while(stillActive()&&candidates.length){
      const c=candidates.shift()
      if(c)try{const e=await inspectClip(asItem(c));if(stillActive()&&e.refs.some(r=>r.id===id&&r.explicit))progress()}catch{failures++}
    }
  }
  await Promise.all([next(),next()])
  return failures===0
}
function timeText(s:number){
  return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")
}
function RelatedPage({initial}:{initial:Item}){
  const viewer=useVideoSheet()
  function play(item:Item){
    recordWatch(item.author||item.title,item.kind||(item.clip?"clip":"video"))
    viewer.play(item)
  }
  restoreIndex()
  const [history,setHistory]=useState<Item[]>([initial])
  const current=history[history.length-1]
  const [rows,setRows]=useState<Item[]>(()=>related(current))
  const [busy,setBusy]=useState(false)
  const [oldest,sort]=useState(false),[limit,show]=useState(24)
  const [language,languageSet]=useState("")
  const [origin,setOrigin]=useState("")
  const [note,setNote]=useState("")
  const version=useRef(0)
  function change(next:Item[]){
    version.current++
    show(24);languageSet("");setOrigin("");setNote("");setRows(related(next[next.length-1]));setHistory(next)
  }
  function focus(item:Item){
    const i=history.findIndex(v=>v.id===item.id)
    change(i<0?[...history,item]:history.slice(0,i+1))
  }
  async function load(more=false){
    const ticket=++version.current
    const active=()=>version.current===ticket
    setBusy(more||!cachedRelations(current)?.rows.length);setNote("")
    try{
      let complete=true
      if(dexKey()){
        try{
          const links=await readRelations(current,more)
          if(!active())return
          if(links.length){
            if(pairs.get(current.id)!==links)linkBoth(current,links)
            setOrigin("Holodex")
            return
          }
          pairs.delete(current.id)
          if(!more){
            if(!related(current).length)setNote(current.clip?"暂时没有片源标注。":"暂时没有已收录的切片。")
            return
          }
        }catch(error){
          if(!active())return
          if(!more||pairs.get(current.id)?.length){
            setNote(reason(error)+(related(current).length?"，已保留缓存":"，可点右侧重新查找"))
            return
          }
        }
      }
      setOrigin("简介")
      if(current.clip){
        if(!more&&!index.has(current.id)&&feeds.some(([name])=>current.author.includes(name))){
          await updateIndex(false)
          if(!active())return
        }
        try{await inspectClip(current,more)}
        catch(error){
          const previous=index.get(current.id)
          await updateIndex(more)
          if(index.get(current.id)===previous)throw error
        }
      }else{
        complete=await updateIndex(more)
        if(!active())return
        setRows(related(current))
        if(more||!related(current).length)complete=(await expand(current.id,active,()=>setRows(related(current))))&&complete
      }
      if(active()&&!complete)setNote("部分简介暂时无法读取，已保留可核对的关联。")
    }catch{
      if(active())setNote("未能读取最新简介，请稍后重试。")
    }finally{
      if(active()){setRows(related(current));setBusy(false)}
    }
  }
  useEffect(()=>{void load();return ()=>{version.current++}},[current.id])
  const langs:Record<string,string>={zh:"中文",ja:"日语",en:"英语",ko:"韩语",es:"西语",id:"印尼语",all:"全部"}
  const available=[...new Set(rows.map(r=>r.lang).filter((l):l is string=>!!l))]
  const lang=language||(available.includes("zh")?"zh":"all")
  const verified=orderedLinks(rows.filter(r=>!r.uncertain&&(current.clip||lang==="all"||r.lang===lang)),oldest)
  const maybe=rows.filter(r=>r.uncertain)
  function row(r:Item){
    return <HStack key={r.id} spacing={4} padding={{leading:10,trailing:4,vertical:10}} background="secondarySystemGroupedBackground" clipShape={{type:"rect",cornerRadius:16}}>
      <Button buttonStyle="plain" accessibilityLabel={"播放 "+r.title} action={()=>play(r)}>

          <Image imageUrl={thumb(r.id)} resizable scaleToFill frame={{width:96,height:54}} clipped clipShape={{type:"rect",cornerRadius:8}}/>
      </Button>
          <VStack alignment="leading" spacing={1} frame={{maxWidth:"infinity",alignment:"leading"}}>
            <Button buttonStyle="plain" action={()=>play(r)}><Text frame={{maxWidth:"infinity",minHeight:30,alignment:"leading"}} contentShape="rect" font={14} fontWeight="semibold" lineLimit={2} multilineTextAlignment="leading">{r.title}</Text></Button>
            {!r.uncertain&&r.author?<CreditLink credit={{name:r.author,video:r.id,channelId:r.channel,avatar:r.avatar,clip:r.clip}} meta={r.seconds?timeText(r.seconds):r.date?.slice(0,10)}/>:<Text font={12} lineLimit={1} foregroundStyle="secondaryLabel">{r.author||r.date||(r.uncertain?"简介中的链接":"简介标明的片源")}</Text>}
          </VStack>
      {!r.uncertain&&<Button buttonStyle="plain" accessibilityLabel={r.clip?"查看片源":"同源切片"} action={()=>focus(r)}>
        <Image systemName="rectangle.stack.play" foregroundStyle="#3482FF" frame={{width:44,height:44}} contentShape="rect"/>
      </Button>}
    </HStack>
  }
  return <ScrollView sheet={viewer.sheet} navigationTitle={current.clip?"切片片源":"关联烤肉"} navigationBarTitleDisplayMode="inline" background="systemGroupedBackground">
    <VStack spacing={12} padding={{horizontal:18,vertical:12}}>
      {history.length>1 && <Button buttonStyle="plain" title="‹ 返回上一条关联" action={()=>change(history.slice(0,-1))}/>}
      <ZStack animation={{animation:Animation.snappy({duration:0.19}),value:current.id}}>
      <Button key={current.id} transition={Transition.opacity().combined(Transition.offset({x:10,y:0}))} buttonStyle="plain" action={()=>play(current)}>
        <HStack spacing={10} padding={12} background={{colors:["#134CA4","#147AAF"],startPoint:{x:0,y:0},endPoint:{x:1,y:1}}} clipShape={{type:"rect",cornerRadius:16}}>
          <Image imageUrl={thumb(current.id)} resizable frame={{width:90,height:51}} clipShape={{type:"rect",cornerRadius:8}}/>
          <VStack alignment="leading" spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}>
            <Text font={11} foregroundStyle="#A3E8FF">{current.clip?"当前切片":"当前原片"}</Text>
            <Text font={15} fontWeight="semibold" foregroundStyle="white" lineLimit={2} minScaleFactor={.88} multilineTextAlignment="leading">{current.title}</Text>
          </VStack>
          <Image systemName="play.fill" foregroundStyle="white"/>
        </HStack>
      </Button>
      </ZStack>
      {!!current.author&&!current.uncertain&&<CreditLink credit={{name:current.author,video:current.id,channelId:current.channel,avatar:current.avatar,clip:current.clip}}/>}
      <HStack>
        <Text contentTransition="numericText" animation={{animation:Animation.snappy({duration:0.16}),value:verified.length}} font={17} fontWeight="bold" lineLimit={1} minScaleFactor={.82}>{(current.clip?"原直播与视频":"关联切片")+" · "+verified.length}</Text>
        <Spacer/>
        {busy?<Text font="caption" foregroundStyle="secondaryLabel">正在查找关联…</Text>:<Button buttonStyle="plain" action={()=>void load(true)}><Text font={13} foregroundStyle="#3482FF" frame={{minWidth:52,height:44}} contentShape="rect">{origin==="Holodex"?"刷新":current.clip?"重新核对":"查找更多"}</Text></Button>}
      </HStack>
      {!current.clip&&available.length>0&&<ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={7}>{["all",...available].map(l=><Button key={l} buttonStyle="plain" action={()=>{show(24);languageSet(l)}}>
          <Text font={13} fontWeight="semibold" padding={{horizontal:13,vertical:9}} foregroundStyle={l===lang?"white":"label"} background={l===lang?"#2976ED":"secondarySystemGroupedBackground"} clipShape="capsule">{langs[l]||l.toUpperCase()}</Text>
        </Button>)}</HStack>
      </ScrollView>}
      {!!note && <Text font="caption" foregroundStyle="secondaryLabel">{note}</Text>}
      {!busy&&!note&&!verified.length && <Text font="subheadline" foregroundStyle="secondaryLabel" padding={12}>{current.clip?"简介中暂未找到明确的原片标注。":"暂未找到引用这条视频的中文切片。直播结束后可再查找。"}</Text>}
      {verified.filter(r=>r.date).length>1&&<HStack>
        <Button buttonStyle="plain" action={()=>{sort(v=>!v);show(24)}}>
          <Text font={14} fontWeight="semibold" padding={10}>{oldest?"↑ 最早发布":"↓ 最新发布"}</Text>
        </Button><Spacer/>
      </HStack>}
      {verified.slice(0,limit).map(row)}
      {verified.length>limit&&<Button title="显示更多" action={()=>show(n=>n+24)}/>}
      {!!maybe.length && <Text font="caption" foregroundStyle="secondaryLabel">待确认 · 简介未明确标注片源</Text>}
      {maybe.map(row)}
      {!current.clip && !verified.length && !busy && <Button title="在 YouTube 搜索原片 ID" buttonStyle="plain" action={()=>{void Safari.openURL(search(current.id))}}/>}
    </VStack>
  </ScrollView>
}
export function RelatedLink({video,inline=false}:{video:Content|Stream,inline?:boolean}){
  const item=asItem(video)
  if(inline)return <NavigationLink destination={<RelatedPage initial={item}/>} buttonStyle="plain" accessibilityLabel={item.clip?"查看原直播 / 视频":"关联烤肉切片"}>
    <HStack spacing={4} frame={{height:36}}>
      <Image systemName={item.clip?"link":"captions.bubble"} font={17} foregroundStyle="label"/>
      <Text font={12} fontWeight="semibold">{item.clip?"原片":"烤肉"}</Text>
    </HStack>
  </NavigationLink>
  return <NavigationLink destination={<RelatedPage initial={item}/>} buttonStyle="plain">
    <HStack spacing={6} padding={{horizontal:12,vertical:9}} frame={{maxWidth:"infinity"}} background="#3482FF13" clipShape={{type:"rect",cornerRadius:11}}>
      <Image systemName={item.clip?"link":"captions.bubble.fill"} font={13} foregroundStyle="#3482FF"/>
      <Text font={13} fontWeight="semibold" foregroundStyle="#3482FF">{item.clip?"查看原直播 / 视频":"关联烤肉切片"}</Text>
      <Spacer/>
      <Image systemName="chevron.right" font={11} foregroundStyle="#3482FF"/>
    </HStack>
  </NavigationLink>
}
