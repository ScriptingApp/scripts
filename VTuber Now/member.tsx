import {getOrg} from "./org"
import {memberTheme} from "./oshi"
import {Image,Text,Button,ScrollView,Spacer,HStack,VStack,ZStack,SVG,Widget,useColorScheme,useMemo,useState} from "scripting"
import {channelID,directory} from "./people"
import {memberChannel,profileFor,loadFollowed,saveFollowed,isFollowed,type IdolProfile} from "./data"
import {channelURL,cachedStreams} from "./feed"
import {ChannelInfo} from "./channelInfo"
import {Library,MemberLibrary} from "./library"
import {useVideoSheet} from "./player"
import {glass,usePalette} from "./mobile"
import {installProfile,type Credit} from "./memberRoute"
import type {Stream} from "./types"
const PINK="#FF6A9B"
export function StatusPill({ stream }: { stream: Stream }) {
  return (
    <HStack spacing={5} padding={{ horizontal: 9, vertical: 5 }} background={stream.isLive ? PINK : "#152B49DD"} clipShape="capsule">
      <Image systemName={stream.isLive ? "dot.radiowaves.left.and.right" : "clock.fill"} foregroundStyle="white" font={10} />
      <Text font={11} fontWeight="bold" foregroundStyle="white">{stream.isLive ? "LIVE" : stream.time}</Text>
    </HStack>
  )
}

const orbit=`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="146" viewBox="0 0 360 146" preserveAspectRatio="none">
<g fill="none" stroke="#C5EDFF" stroke-width="1">
<path opacity=".38" d="M120 175 Q303 87 312 -23"/><path opacity=".22" d="M138 170 Q322 94 331 -24"/>
<path opacity=".36" d="M213 165 Q309 102 393 92"/><circle cx="328" cy="27" r="57" opacity=".18"/>
</g><path fill="#AFEEFF" opacity=".20" d="M171 146Q274 98 360 22V146Z"/>
<path fill="#AEF8FF" opacity=".14" d="M208 146Q314 96 360 92V146Z"/>
<g fill="#E3FAFF"><circle cx="269" cy="26" r="2"/><circle cx="317" cy="88" r="2"/><circle cx="281" cy="114" r="1.7"/>
<path d="M306 32Q307 44 318 45Q307 46 306 58Q304 46 294 45Q304 44 306 32M338 18Q339 24 345 25Q339 26 338 32Q337 26 331 25Q337 24 338 18"/></g></svg>`
export function Portrait({p,size,live=false}:{p:IdolProfile,size:number,live?:boolean}){
  return <ZStack padding={2} background={live?"#FF365E":"#FFFFFFAA"} clipShape="circle">
    <ZStack frame={{width:size,height:size}} background={p.color as any} clipShape="circle">
      <Text font={size*.38} fontWeight="bold" foregroundStyle="white">{p.name.slice(0,1)}</Text>
      {!!p.illustration&&<Image imageUrl={p.illustration} resizable scaleToFill frame={{width:size,height:size}} clipShape="circle"/>}
    </ZStack>
  </ZStack>
}
export function MemberBanner({p,status,theme:given}:{theme?:ReturnType<typeof memberTheme>,p:IdolProfile,status:string}){
  const dark=useColorScheme()==="dark"
  const theme=given??memberTheme(getOrg(),memberChannel(p.name)?.id||"",dark,p.name)
  return <ZStack frame={{maxWidth:"infinity",height:142}} background={{colors:[theme.wash,theme.soft],startPoint:{x:0,y:0.25},endPoint:{x:1,y:1}}} clipShape={{type:"rect",cornerRadius:22,style:"continuous"}}>
    <SVG code={orbit.replace(/#[A-F0-9]{6}/g,theme.color)} resizable frame={{maxWidth:"infinity",height:142}}/>
    <HStack spacing={14} padding={{horizontal:18}}>
      <ZStack background={theme.color} clipShape="circle" padding={2}><Portrait p={{...p,color:theme.color}} size={72}/></ZStack>
      <VStack alignment="leading" spacing={5} frame={{maxWidth:"infinity",alignment:"leading"}}>
        <Text font={12} foregroundStyle={theme.ink} fontWeight="semibold" lineLimit={1}>{p.group}</Text>
        <Text font={21} fontWeight="heavy" foregroundStyle="label" lineLimit={2}>{p.name}</Text>
        <Text font={12} foregroundStyle="label" lineLimit={1}>{status}</Text>
      </VStack>
    </HStack>
  </ZStack>
}
export function IdolPage({ name, channelId, avatar, onChanged }: { name: string; channelId?:string; avatar?: string; onChanged?: () => void }) {
  const viewer=useVideoSheet()
  const explicit=channelID(channelId)
  const current=useMemo(()=>{
    const streams=cachedStreams()
    return explicit?streams.find(s=>channelID(s.channel)===explicit)||
      streams.find(s=>!channelID(s.channel)&&s.talent===name):streams.find(s=>s.talent===name)
  },[name,explicit])
  const selected=explicit||channelID(current?.channel)
  const channel=selected?directory().find(c=>c.id===selected)||{id:selected,name}:memberChannel(name)
  const id=selected||channel?.id
  const profile=useMemo(()=>profileFor(name,avatar,channel),[name,avatar,channel])
  const personal=profile.youtube.endsWith("/@hololive")?"":profile.youtube
  async function openChannel(join=false){
    const url=id?"https://www.youtube.com/channel/"+id:personal||(current?await channelURL(current):"")
    if(!url||url.includes("/results?")){await Dialog.alert("暂未找到该成员的频道");return}
    void Safari.openURL(join?url.split(/[?#]/)[0].replace(/\/$/,"")+"/join":url)
  }
  const [following,setFollowing]=useState(()=>isFollowed(loadFollowed(),name))
  function toggle() {
    const fresh=loadFollowed()
    const next = following ? fresh.filter(item => item !== name) : [...new Set([...fresh,name])]
    saveFollowed(next,name,id)
    setFollowing(!following)
    Widget.reloadAll()
    onChanged?.()
  }
  const palette=usePalette()
  const theme=memberTheme(getOrg(),id||"",useColorScheme()==="dark",name,channel?.name,profile.name)
  const [more,setMore]=useState(false)
  return <ScrollView sheet={viewer.sheet} toolbarVisibility={{visibility:"visible",bars:["navigationBar"]}} navigationTitle={name} navigationBarTitleDisplayMode="inline" background={palette.surface}>
    <VStack spacing={10} padding={{top:12,bottom:28}}>
      <VStack spacing={10} padding={{horizontal:12}}>
        <MemberBanner theme={theme} p={profile} status={current?(current.isLive?"●  正在直播":current.day+"  "+current.time+" 开播"):"本频道暂无直播安排"}/>
        <VStack animation={{animation:Animation.snappy({duration:0.2}),value:more}} spacing={12} padding={14} background={palette.card} clipShape={{type:"rect",cornerRadius:18}}>
          {!!profile.bio&&(!more||!id)&&<Text font={14} foregroundStyle="secondaryLabel" multilineTextAlignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>{profile.bio}</Text>}
          <HStack spacing={4}>
            <Button buttonStyle="plain" action={toggle}>
              <HStack animation={{animation:Animation.snappy({duration:0.22,extraBounce:0.12}),value:following}} spacing={5} frame={{width:98,height:44}} background={following?theme.soft:theme.color} clipShape="capsule">
                <Image systemName={following?"heart.fill":"heart"} contentTransition="symbolEffectReplace" scaleEffect={following?1.13:1} foregroundStyle={following?theme.ink:theme.onColor}/>
                <Text font={14} fontWeight="semibold" lineLimit={1} minScaleFactor={.85} foregroundStyle={following?theme.ink:theme.onColor}>{following?"已关注":"关注"}</Text>
              </HStack>
            </Button>
            <Spacer minLength={0}/>
            {!!(id||personal||current)&&<Button buttonStyle="plain" action={()=>void openChannel()}>
              <HStack spacing={5} frame={{width:102,height:44}} background="#7A879519" clipShape="capsule">
                <Image systemName="play.rectangle.fill" foregroundStyle="#F02040"/><Text font={13} fontWeight="semibold" lineLimit={1} minScaleFactor={.85}>YouTube</Text>
              </HStack>
            </Button>}
            <Spacer minLength={0}/>
            {!!(id||current||personal||profile.twitter)&&<Button buttonStyle="plain" accessibilityLabel="更多频道链接" action={()=>setMore(!more)}>
              <Image systemName={more?"chevron.up":"ellipsis"} frame={{width:44,height:44}} background={glass?undefined:"thinMaterial"} glassEffect={glass?"circle":false}/>
            </Button>}
          </HStack>
          {!!id&&<ChannelInfo key={id} id={id} initial={channel} showLinks={more} share/>}
          {more&&<VStack spacing={8} transition={Transition.opacity()}>
            <HStack spacing={10}>
              {!!(id||personal||current)&&<Button buttonStyle="plain" action={()=>void openChannel(true)}><Text font={14} frame={{height:44}} contentShape="rect">频道会员 ↗</Text></Button>}
              {!id&&!!profile.twitter&&<Button title="X / Twitter ↗" buttonStyle="plain" action={()=>void Safari.openURL(profile.twitter)}/>}
            </HStack>
          </VStack>}
        </VStack>
        {!!current&&<Button buttonStyle="plain" action={()=>{viewer.watch(current)}}>
          <HStack spacing={10} padding={10} background={palette.card} clipShape={{type:"rect",cornerRadius:16}}>
            <Image imageUrl={current.thumbnail} resizable frame={{width:104,height:59}} clipShape={{type:"rect",cornerRadius:9}}/>
            <VStack alignment="leading" spacing={5} frame={{maxWidth:"infinity",alignment:"leading"}}>
              <StatusPill stream={current}/><Text font={14} fontWeight="semibold" multilineTextAlignment="leading" lineLimit={2}>{current.title||name}</Text>
            </VStack>
          </HStack>
        </Button>}
      </VStack>
      <MemberLibrary name={name} channelId={id||channelId||current?.channel}/>
    </VStack>
  </ScrollView>
}


function ClipperPage({name,channelId,avatar}:Credit){
  return <ScrollView toolbarVisibility={{visibility:"visible",bars:["navigationBar"]}} navigationTitle={name} navigationBarTitleDisplayMode="inline">
    <VStack spacing={14} padding={{vertical:14}}>
      <HStack spacing={10} padding={{horizontal:18}}>
        {!!avatar&&<Image imageUrl={avatar} resizable scaleToFill frame={{width:52,height:52}} clipShape="circle"/>}
        <VStack alignment="leading" spacing={3}>
          <Text font={19} fontWeight="bold" lineLimit={2}>{name}</Text>
          <Text font={13} foregroundStyle="secondaryLabel">剪辑频道</Text>
        </VStack>
      </HStack>
      {!!channelId&&<VStack padding={{horizontal:18}}><ChannelInfo id={channelId} share/></VStack>}
      <Library kind="烤肉" member={name} channelId={channelId} uploader/>
    </VStack>
  </ScrollView>
}
export function installMemberPages(){
  installProfile(c=>c.clip?<ClipperPage {...c}/>:<IdolPage {...c}/>)
}
