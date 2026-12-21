import { HStack,VStack,Image,Text,Button,Spacer,ZStack,Widget,useState,NavigationLink } from "scripting"
import {MemberRoute} from "./memberRoute"
import { channelURL } from "./feed"
import { loadFollowed,saveFollowed } from "./data"
import { alertsEnabled,setAlerts } from "./notifications"
import { clock,day } from "./schedule"
import type { Stream } from "./types"

const coral="#F04E72", sea="#138BC2"
export function Avatar({s,size}:{s:Stream,size:number}){
  return <ZStack frame={{width:size,height:size}} background="#247DB4" clipShape="circle">
    <Text font={size*0.44} foregroundStyle="white" fontWeight="bold">{s.talent.slice(0,1)}</Text>
    {!!s.avatar && <Image imageUrl={s.avatar} resizable scaleToFill frame={{width:size,height:size}} clipShape="circle"/>}
  </ZStack>
}
function timing(s:Stream) {
  if(!s.start) return s.time
  if(!s.isLive) return (s.day===day(Date.now())?"今天":s.day)+" "+s.time
  const minutes=Math.max(0,Math.floor((Date.now()-s.start)/60000))
  return minutes<60 ? minutes+" 分钟" : Math.floor(minutes/60)+" 小时 "+minutes%60+" 分"
}
export function StreamRow({watch,s,detail,changed,compact=false,heart}:{watch:(s:Stream)=>void,heart:boolean,s:Stream,detail?:any,changed:()=>void,compact?:boolean}){
  function toggle(){
    const old=loadFollowed()
    saveFollowed(old.includes(s.talent)?old.filter(n=>n!==s.talent):[...old,s.talent],s.talent,s.channel)
    Widget.reloadAll()
    changed()
  }
  return <HStack spacing={compact?9:14} padding={compact?10:13} background="secondarySystemGroupedBackground" clipShape={{type:"rect",cornerRadius:15}}>
    {!compact && <Button buttonStyle="plain" action={()=>watch(s)}>
      <ZStack alignment="bottomLeading" frame={{width:132,height:74}} clipShape={{type:"rect",cornerRadius:10}}>
        <Image imageUrl={s.thumbnail} resizable scaleToFill frame={{width:132,height:74}}/>
        <Image systemName="play.circle.fill" foregroundStyle="white" font={20} padding={6}/>
      </ZStack>
    </Button>}
    <NavigationLink buttonStyle="plain" destination={<MemberRoute name={s.talent} channelId={s.channel} avatar={s.avatar} onChanged={changed}/>} accessibilityLabel={s.talent+" 的频道"}>
      <Avatar s={s} size={compact?38:44}/>
    </NavigationLink>
    <VStack alignment="leading" spacing={5} frame={{maxWidth:"infinity",alignment:"leading"}}>
      <HStack spacing={6}>
        <NavigationLink buttonStyle="plain" destination={<MemberRoute name={s.talent} channelId={s.channel} avatar={s.avatar} onChanged={changed}/>}><Text font={14} fontWeight="bold" lineLimit={1} frame={{minHeight:28}} contentShape="rect">{s.talent}</Text></NavigationLink>
        {s.isLive && <Text font={9} fontWeight="bold" foregroundStyle="white" padding={{horizontal:5,vertical:2}} background={coral} clipShape="capsule">LIVE</Text>}
        <Spacer/>
        <Text font={11} foregroundStyle="secondaryLabel" lineLimit={1}>{timing(s)}</Text>
      </HStack>
      <Button buttonStyle="plain" action={()=>watch(s)}>
        <Text font={12} lineLimit={compact?1:2} foregroundStyle="secondaryLabel" multilineTextAlignment="leading">{s.title || (s.isLive?"进入直播间":"查看直播预告")}</Text>
      </Button>
      <HStack spacing={13}>
        <Button buttonStyle="plain" action={()=>watch(s)}><Text font={12} fontWeight="semibold" foregroundStyle={sea}>{s.isLive?"▶ 观看":"▶ 待机室"}</Text></Button>
        <Button buttonStyle="plain" action={()=>{void channelURL(s).then(url=>Safari.openURL(url))}}><Text font={12} foregroundStyle="secondaryLabel">频道 ↗</Text></Button>
        {!!detail && <NavigationLink destination={detail} buttonStyle="plain"><Text font={12} foregroundStyle="secondaryLabel">详情与切片</Text></NavigationLink>}
        <Spacer/>
        <Button buttonStyle="plain" action={toggle} accessibilityLabel={(heart?"取消关注":"关注")+s.talent}>
          <Image systemName={heart?"heart.fill":"heart"} font={15} foregroundStyle={heart?coral:"secondaryLabel"}/>
        </Button>
      </HStack>
    </VStack>
  </HStack>
}
export function Header({items,updated,loading,reload,compact=false,names}:{names:string[],items:Stream[],updated:number,loading:boolean,reload:()=>void,compact?:boolean}){
  const [on,setOn]=useState(()=>alertsEnabled())
  const live=items.filter(s=>s.isLive)
  const count=live.filter(s=>names.includes(s.talent)).length
  return <VStack alignment="leading" spacing={12} padding={compact?14:18} background={{colors:["#12315D","#20559C","#008B9F"],startPoint:{x:0,y:0},endPoint:{x:1,y:1}}} clipShape={{type:"rect",cornerRadius:18}}>
    <HStack spacing={8}>
      <Image systemName="dot.radiowaves.left.and.right" foregroundStyle="#81F8FF" font={20}/>
      <Text font={18} fontWeight="bold" foregroundStyle="white">VTuber Now</Text>
      <Spacer/>
      <Button buttonStyle="plain" action={()=>{setAlerts(!on);setOn(!on)}} accessibilityLabel={on?"关闭关注开播和预告提醒":"开启关注开播和预告提醒"}>
        <Image systemName={on?"bell.fill":"bell.slash"} foregroundStyle="white" font={15}/>
      </Button>
      <Button buttonStyle="plain" action={reload} accessibilityLabel="刷新日程">
        <Image systemName="arrow.clockwise" foregroundStyle="white" font={15} padding={{leading:8}}/>
      </Button>
    </HStack>
    <HStack spacing={9}>
      <Text font={compact?26:32} fontWeight="bold" foregroundStyle="white">{live.length}</Text>
      <Text font={13} foregroundStyle="white">直播中</Text>
      <Text font={12} foregroundStyle="#90F6FF">{count+" 位已关注"}</Text>
      <Spacer/>
      <Text font={11} foregroundStyle="#D3EEFF">{loading?"刷新中…":updated?clock(updated)+" 更新":"等待日程"}</Text>
    </HStack>
    <Text font={11} foregroundStyle="#D3EEFF">{!on?"已关闭开播和预告提醒":Storage.get("holo_alert_failed")?"提醒发送失败，请检查通知权限":(Device as typeof Device & { isMac: boolean }).isMac?"菜单栏运行时提醒关注成员开播和新预告":"提醒关注成员开播和新预告"}</Text>
  </VStack>
}
export function Filters({filter,select,items,names}:{names:string[],filter:string,select:(s:string)=>void,items:Stream[]}){
  return <HStack spacing={5}>
    {["全部","直播中","预告","关注"].map(k=><Button key={k} buttonStyle="plain" action={()=>select(k)}>
      <Text font={12} fontWeight="semibold" foregroundStyle={filter===k?"label":"secondaryLabel"} padding={{horizontal:10,vertical:7}} background={filter===k?"#3482FF20":undefined} clipShape="capsule" glassEffect={filter===k&&parseInt(Device.systemVersion,10)>=26}>{k+" "+filterItems(items,k,names).length}</Text>
    </Button>)}
  </HStack>
}
export function filterItems(items:Stream[],filter:string,names:string[]=filter==="关注"?loadFollowed():[]){
  return items.filter(s=>filter==="全部"||(filter==="直播中"&&s.isLive)||(filter==="预告"&&!s.isLive)||(filter==="关注"&&names.includes(s.talent)))
}
