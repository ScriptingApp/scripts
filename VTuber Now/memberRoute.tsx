import {NavigationLink,Text,Image,HStack,VStack,Button,ProgressView,useEffect,useState,type VirtualNode} from "scripting"
import {channelID} from "./people"
import {dex,dexKey} from "./dexClient"
export type Credit={name:string,channelId?:string,avatar?:string,clip?:boolean,video?:string,onChanged?:()=>void}
// Both entry points install the same destination. The player and library never import each other through the profile.
let renderProfile:(credit:Credit)=>VirtualNode
export function installProfile(render:(credit:Credit)=>VirtualNode){renderProfile=render}
const listeners=new Set<()=>void>()
export function useFollowChanges(fn:()=>void){
  useEffect(()=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},[fn])
}
export function refreshFollows(){for(const fn of listeners)fn()}
export function MemberRoute(props:Credit){
  const id=channelID(props.channelId)
  const [result,set]=useState<Credit>(),[round,retry]=useState(0)
  const resolve=!id&&!!props.video&&!!dexKey()
  useEffect(()=>{
    if(!resolve)return
    let active=true
    void dex<{id:string,channel?:{id:string,name:string,photo?:string}}>("videos/"+props.video).then(v=>{
      if(!active)return
      const c=v.id===props.video?v.channel:undefined
      set(c&&channelID(c.id)?{...props,channelId:c.id,name:c.name||props.name,avatar:c.photo||props.avatar}:props)
    }).catch(()=>{if(active)set(props)})
    return ()=>{active=false}
  },[props.video,round,resolve])
  if(resolve&&!result)return <ProgressView toolbarVisibility={{visibility:"visible",bars:["navigationBar"]}} />
  const target=result||props
  if(target.clip&&!channelID(target.channelId))return <VStack toolbarVisibility={{visibility:"visible",bars:["navigationBar"]}} spacing={12}>
    <Text>{target.name}</Text><Text foregroundStyle="secondaryLabel">暂未获取剪辑频道资料</Text>
    {!!resolve&&<Button title="重试" action={()=>{set(undefined);retry(n=>n+1)}}/>}
  </VStack>
  return renderProfile({...target,channelId:channelID(target.channelId),onChanged:target.onChanged||refreshFollows})
}
export function CreditLink({credit,meta}:{credit:Credit,meta?:string}){
  return <NavigationLink buttonStyle="plain" accessibilityLabel={credit.name+" 的主页"} destination={<MemberRoute {...credit}/>}>
    <HStack spacing={4} frame={{maxWidth:"infinity",minHeight:30,alignment:"leading"}} contentShape="rect">
      <Text font={13} lineLimit={1} foregroundStyle="secondaryLabel">{credit.name}</Text>
      <Image systemName="chevron.right" font={10} foregroundStyle="secondaryLabel"/>
      {!!meta&&<Text font={11} lineLimit={1} foregroundStyle="secondaryLabel">{meta}</Text>}
    </HStack>
  </NavigationLink>
}
