import {installMemberPages} from "./member"
import {useFollowChanges} from "./memberRoute"
import {getOrg,orgLabel} from "./org"
import {PlaybackContext,useVideoSheet} from "./player"
import {loadFollowed} from "./data"
import { NavigationStack,Button,HStack,Image,Text,VStack,ScrollView,LazyVStack,useState } from "scripting"
// Mac-only APIs are present at runtime but absent from the current scripting type exports.
declare const MacMenuBarStatus: { present(content: any): Promise<unknown> }
declare const MacMenuBar: { present(content: any, options: {width: number; height: number}): Promise<unknown> }
import { useFeed,ranked } from "./feed"
import { Avatar,Header,Filters,StreamRow,filterItems } from "./panel"

installMemberPages()
function Popover(){
  const viewer=useVideoSheet()
  const {items,updated,loading,error,reload}=useFeed()
  const [filter,select]=useState(items.some(s=>s.isLive)?"直播中":"全部")
  const [,redraw]=useState(0)
  useFollowChanges(()=>redraw(v=>v+1))
  const names=loadFollowed()
  const rows=ranked(filterItems(items,filter,names),names)
  return <NavigationStack><VStack sheet={viewer.sheet} spacing={11} padding={12} background="systemGroupedBackground">
    <Header names={names} items={items} updated={updated} loading={loading} reload={()=>void reload()} compact/>
    <Filters names={names} items={items} filter={filter} select={select}/>
    {!!error && <Text foregroundStyle="secondaryLabel" font="caption">刷新失败 · 当前为上次日程</Text>}
    <ScrollView frame={{maxHeight:"infinity"}}>
      <LazyVStack spacing={7}>
        {rows.map(s=><StreamRow watch={viewer.watch} heart={names.includes(s.talent)} key={s.id} s={s} compact changed={()=>redraw(v=>v+1)}/>)}
        {!rows.length && <Text padding={30} foregroundStyle="secondaryLabel">{loading?"正在获取日程…":filter==="关注"?"点击爱心关注成员":"暂无场次，看看预告吧"}</Text>}
      </LazyVStack>
    </ScrollView>
    <Button buttonStyle="plain" title="打开 VTuber Now  ↗" action={()=>{void Safari.openURL("scripting://run_single/VTuber%20Now")}}/>
  </VStack></NavigationStack>
}
function Status(){
  const {items,error,updated}=useFeed(true)
  const live=ranked(items.filter(s=>s.isLive))
  const lead=live[0]
  return <Button buttonStyle="plain" action={()=>{void MacMenuBar.present(<PlaybackContext.Provider value={{}}><Popover/></PlaybackContext.Provider>,{width:416,height:562}).catch(console.error)}}>
    <HStack spacing={5}>
      {lead?<Avatar s={lead} size={17}/>:<Image systemName="dot.radiowaves.left.and.right" font={13}/>}
      <Text font={12} fontWeight="semibold" lineLimit={1}>{error?orgLabel(getOrg())+" · 离线":!updated?orgLabel(getOrg())+" …":lead?lead.talent.slice(0,8)+(live.length>1?" +"+(live.length-1):""):orgLabel(getOrg())+" 0"}</Text>
    </HStack>
  </Button>
}
MacMenuBarStatus.present(<Status/>).catch(console.error)
