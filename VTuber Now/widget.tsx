import {orgKey,getOrg,orgLabel} from "./org"
import { Circle, HStack, Image, Path2D, PathShape, RoundedRectangle, Spacer, Text, VStack, Widget, ZStack } from "scripting"
import type { Stream } from "./types"
import { profileFor } from "./data"

const sharedStore = globalThis as typeof globalThis & { Storage: { get<T>(key: string, options?: { shared: boolean }): T | null } }
const followed = sharedStore.Storage?.get<string[]>(orgKey("followed_idols"), { shared: true }) ?? []
const streams = sharedStore.Storage?.get<Stream[]>(orgKey("latest_streams"), { shared: true }) ?? []
const liveStreams = streams.filter(s => s.isLive)
const upcomingStreams = streams.filter(s => !s.isLive)
const followedStreams = streams.filter(item => followed.includes(item.talent))

// 根据数据情况选择展示模式
function getDisplayMode(): { type: "empty" | "live" | "upcoming" | "followed" | "summary"; stream?: Stream } {
  if (!streams.length) return { type: "empty" }
  if (followedStreams.length > 0) return { type: "followed", stream: followedStreams[0] }
  if (liveStreams.length > 0) return { type: "live", stream: liveStreams[0] }
  if (upcomingStreams.length > 0) return { type: "upcoming", stream: upcomingStreams[0] }
  return { type: "summary" }
}

// 空状态：品牌展示
function EmptyState() {
  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={{ colors: ["#E8F8FF", "#FFE8F3"], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }} />
      <VStack spacing={12} padding={18}>
        <ZStack frame={{ width: 56, height: 56 }}>
          <RoundedRectangle fill={{ colors: ["#2FBFE6", "#FF6A9B"], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }} cornerRadius={16} />
          <Image systemName="sparkles.tv.fill" font={28} foregroundStyle="white" />
        </ZStack>
        <VStack spacing={4}>
          <Text font={16} fontWeight="bold" foregroundStyle="#10243E">VTuber Now</Text>
          <Text font="caption2" foregroundStyle="#10243EAA">打开应用查看直播</Text>
        </VStack>
      </VStack>
    </ZStack>
  )
}

// LIVE 状态：强调正在直播
function LiveState({ stream }: { stream: Stream }) {
  const profile = profileFor(stream.talent, stream.avatar)
  
  return (
    <ZStack alignment="topLeading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={{ colors: ["#FF1744", "#D81B60"], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }} />
      
      {/* 动态波纹装饰 */}
      <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <Circle fill="#FFFFFF11" frame={{ width: 120, height: 120 }} offset={{ x: -30, y: -30 }} />
        <Circle fill="#FFFFFF08" frame={{ width: 80, height: 80 }} offset={{ x: 50, y: 60 }} />
      </ZStack>
      
      <VStack alignment="leading" spacing={0} padding={14} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <HStack spacing={6}>
          <HStack spacing={4} padding={{ horizontal: 8, vertical: 5 }} background="#FFFFFF22" clipShape="capsule">
            <Circle fill="white" frame={{ width: 6, height: 6 }} />
            <Text font={11} fontWeight="heavy" foregroundStyle="white">LIVE NOW</Text>
          </HStack>
          <Spacer />
          <Text font="caption2" foregroundStyle="#FFFFFFCC">{liveStreams.length} 场直播中</Text>
        </HStack>
        
        <Spacer />
        
        <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
          <ZStack frame={{ width: 48, height: 48 }}>
            <Circle fill="#FFFFFF33" frame={{ width: 48, height: 48 }} />
            <Image imageUrl={stream.avatar} resizable={true} scaleToFill={true} frame={{ width: 44, height: 44 }} clipShape="circle" widgetAccentedRenderingMode="fullColor" />
          </ZStack>
          <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity" }}>
            <Text font={16} fontWeight="bold" foregroundStyle="white" lineLimit={1}>{stream.talent}</Text>
            <Text font="caption" foregroundStyle="#FFFFFFEE" lineLimit={2}>{stream.title || "正在直播"}</Text>
          </VStack>
        </HStack>
      </VStack>
    </ZStack>
  )
}

// 预告状态：温和的蓝色调
function UpcomingState({ stream }: { stream: Stream }) {
  const profile = profileFor(stream.talent, stream.avatar)
  
  return (
    <ZStack alignment="topLeading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={{ colors: ["#1565C0", "#0D47A1"], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }} />
      
      {/* 星星装饰 */}
      <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <Image systemName="sparkle" font={20} foregroundStyle="#FFFFFF15" offset={{ x: 20, y: 15 }} />
        <Image systemName="sparkle" font={14} foregroundStyle="#FFFFFF10" offset={{ x: -25, y: -20 }} />
        <Image systemName="sparkle" font={10} foregroundStyle="#FFFFFF12" offset={{ x: 40, y: 50 }} />
      </ZStack>
      
      <VStack alignment="leading" spacing={0} padding={14} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <HStack spacing={6}>
          <HStack spacing={4} padding={{ horizontal: 8, vertical: 5 }} background="#64B5F6" clipShape="capsule">
            <Image systemName="clock.fill" font={9} foregroundStyle="white" />
            <Text font={11} fontWeight="bold" foregroundStyle="white">{stream.time}</Text>
          </HStack>
          <Spacer />
          <Text font="caption2" foregroundStyle="#FFFFFFAA">{upcomingStreams.length} 场预告</Text>
        </HStack>
        
        <Spacer />
        
        <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
          <ZStack frame={{ width: 48, height: 48 }}>
            <RoundedRectangle fill={{ colors: [profile.color as any, "#FFFFFF22"], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }} cornerRadius={24} />
            <Image imageUrl={stream.avatar} resizable={true} scaleToFill={true} frame={{ width: 44, height: 44 }} clipShape="circle" widgetAccentedRenderingMode="fullColor" />
          </ZStack>
          <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity" }}>
            <Text font={16} fontWeight="bold" foregroundStyle="white" lineLimit={1}>{stream.talent}</Text>
            <Text font="caption" foregroundStyle="#FFFFFFCC" lineLimit={2}>{stream.title || "即将开始直播"}</Text>
          </VStack>
        </HStack>
      </VStack>
    </ZStack>
  )
}

// 关注状态：紫色优雅调
function FollowedState({ stream }: { stream: Stream }) {
  const profile = profileFor(stream.talent, stream.avatar)
  
  return (
    <ZStack alignment="topLeading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={{ colors: ["#6A1B9A", "#4A148C"], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }} />
      
      {/* 心形装饰暗示 */}
      <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <Image systemName="heart.fill" font={40} foregroundStyle="#FFFFFF08" offset={{ x: -15, y: -10 }} />
        <Image systemName="heart.fill" font={24} foregroundStyle="#FFFFFF06" offset={{ x: 35, y: 45 }} />
      </ZStack>
      
      <VStack alignment="leading" spacing={0} padding={14} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <HStack spacing={6}>
          <HStack spacing={4} padding={{ horizontal: 8, vertical: 5 }} background={stream.isLive ? "#FF6A9B" : "#BA68C8"} clipShape="capsule">
            <Image systemName={stream.isLive ? "dot.radiowaves.left.and.right" : "heart.fill"} font={9} foregroundStyle="white" />
            <Text font={11} fontWeight="bold" foregroundStyle="white">{stream.isLive ? "LIVE" : "关注"}</Text>
          </HStack>
          <Spacer />
          <Text font="caption2" foregroundStyle="#FFFFFFAA">{followed.length} 位成员</Text>
        </HStack>
        
        <Spacer />
        
        <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
          <ZStack frame={{ width: 48, height: 48 }}>
            <RoundedRectangle fill={{ colors: [profile.color as any, "#FFFFFF22"], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }} cornerRadius={24} />
            <Image imageUrl={stream.avatar} resizable={true} scaleToFill={true} frame={{ width: 44, height: 44 }} clipShape="circle" widgetAccentedRenderingMode="fullColor" />
          </ZStack>
          <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity" }}>
            <Text font={16} fontWeight="bold" foregroundStyle="white" lineLimit={1}>{stream.talent}</Text>
            <Text font="caption" foregroundStyle="#FFFFFFCC" lineLimit={2}>{stream.title || (stream.isLive ? "正在直播" : stream.time)}</Text>
          </VStack>
        </HStack>
      </VStack>
    </ZStack>
  )
}

// 概览状态：多彩统计
function SummaryState() {
  return (
    <ZStack alignment="topLeading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={{ colors: ["#00897B", "#00695C"], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }} />
      
      <VStack alignment="leading" spacing={10} padding={14} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <HStack spacing={6}>
          <ZStack frame={{ width: 28, height: 28 }}>
            <RoundedRectangle fill="#FFFFFF22" cornerRadius={8} />
            <Image systemName="chart.bar.fill" font={14} foregroundStyle="white" />
          </ZStack>
          <Text font={14} fontWeight="bold" foregroundStyle="white">{orgLabel(getOrg())+" 今日"}</Text>
        </HStack>
        
        <Spacer />
        
        <VStack alignment="leading" spacing={8} frame={{ maxWidth: "infinity" }}>
          <HStack spacing={8}>
            <ZStack frame={{ width: 32, height: 32 }}>
              <Circle fill="#FF6A9B" frame={{ width: 32, height: 32 }} />
              <Text font={15} fontWeight="bold" foregroundStyle="white">{liveStreams.length}</Text>
            </ZStack>
            <VStack alignment="leading" spacing={1}>
              <Text font={13} fontWeight="semibold" foregroundStyle="white">直播中</Text>
              <Text font="caption2" foregroundStyle="#FFFFFFAA">Live Now</Text>
            </VStack>
          </HStack>
          
          <HStack spacing={8}>
            <ZStack frame={{ width: 32, height: 32 }}>
              <Circle fill="#64B5F6" frame={{ width: 32, height: 32 }} />
              <Text font={15} fontWeight="bold" foregroundStyle="white">{upcomingStreams.length}</Text>
            </ZStack>
            <VStack alignment="leading" spacing={1}>
              <Text font={13} fontWeight="semibold" foregroundStyle="white">即将开始</Text>
              <Text font="caption2" foregroundStyle="#FFFFFFAA">Upcoming</Text>
            </VStack>
          </HStack>
        </VStack>
      </VStack>
    </ZStack>
  )
}

function WidgetContent() {
  const mode = getDisplayMode()
  
  switch (mode.type) {
    case "empty": return <EmptyState />
    case "live": return <LiveState stream={mode.stream!} />
    case "upcoming": return <UpcomingState stream={mode.stream!} />
    case "followed": return <FollowedState stream={mode.stream!} />
    case "summary": return <SummaryState />
    default: return <EmptyState />
  }
}

Widget.present(<WidgetContent />, { reloadPolicy: { type: "after", date: new Date(Date.now() + 15 * 60 * 1000) } as any })
