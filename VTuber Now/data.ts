import {orgKey,getOrg,isHolo} from "./org"
import {findChannel,channelID,directory,type Channel} from "./people"
import type {Stream} from "./types"

export type IdolProfile = {
  name: string
  group: string
  bio: string
  youtube: string
  twitter: string
  illustration?: string
  color: string
}

const PROFILES: Record<string, IdolProfile> = {
  "宝鐘マリン": { name: "宝鐘マリン", group: "hololive 3rd Generation", bio: "宝鐘海賊団を率いる船長。歌、雑談、ゲームを中心に活動中。", youtube: "https://www.youtube.com/@HoushouMarine", twitter: "https://x.com/houshoumarine", color: "#F05D78" },
  "兎田ぺこら": { name: "兎田ぺこら", group: "hololive 3rd Generation", bio: "にんじん大好きな兎田ぺこら。ゲーム実況と企画で世界中を盛り上げるぺこ。", youtube: "https://www.youtube.com/@usadapekora", twitter: "https://x.com/usadapekora", color: "#61B9E8" },
  "星街すいせい": { name: "星街すいせい", group: "hololive 0th Generation", bio: "いつか武道館でライブをすることを夢見るアイドルVTuber。", youtube: "https://www.youtube.com/@HoshimachiSuisei", twitter: "https://x.com/suisei_hosimati", color: "#5A7FE8" },
  "さくらみこ": { name: "さくらみこ", group: "hololive 0th Generation", bio: "エリート巫女アイドル。ゲーム、歌、企画で毎日を楽しく彩ります。", youtube: "https://www.youtube.com/@SakuraMiko", twitter: "https://x.com/sakuramiko35", color: "#F28AA8" },
  "白銀ノエル": { name: "白銀ノエル", group: "hololive 3rd Generation", bio: "おっとり癒し系の白銀聖騎士団団長。雑談とゲームが大好き。", youtube: "https://www.youtube.com/@ShiroganeNoel", twitter: "https://x.com/shiroganenoel", color: "#C59B6C" },
  "常闇トワ": { name: "常闇トワ", group: "hololive 4th Generation", bio: "歌とゲームを愛する常闇眷属の魔界学校生。", youtube: "https://www.youtube.com/@TokoyamiTowa", twitter: "https://x.com/tokoyamitowa", color: "#8B72D8" },
  "博衣こより": { name: "博衣こより", group: "holoX", bio: "秘密結社 holoX の研究者。ゲーム、歌、配信を幅広く研究中。", youtube: "https://www.youtube.com/@HakuiKoyori", twitter: "https://x.com/hakuikoyori", color: "#F095B7" },
  "鷹嶺ルイ": { name: "鷹嶺ルイ", group: "holoX", bio: "holoX の女幹部。歌、ゲーム、トークで頼れる時間をお届けします。", youtube: "https://www.youtube.com/@TakaneLui", twitter: "https://x.com/takanelui", color: "#B66BAE" },
}

export const DEFAULT_PROFILE: IdolProfile = {
  name: "hololive talent",
  group: "hololive production",
  bio: "",
  youtube: "https://www.youtube.com/@hololive",
  twitter: "",
  color: "#2FBFE6",
}

// Localised schedule names can differ completely from the indexed channel.
export function memberChannel(name:string,list?:Channel[]){
  const direct=findChannel(name,list)
  if(direct)return direct
  if(!isHolo())return
  const handle=PROFILES[name]?.youtube?.split("@")[1]
  return handle?findChannel(handle,list):undefined
}

export function profileFor(name: string, avatar?: string,channel=memberChannel(name)): IdolProfile {
  const known = !isHolo()?undefined:Object.values(PROFILES).find(p => name.includes(p.name)||channel?.english_name?.replace(/\s+/g,"").toLowerCase()===p.youtube.split("@")[1]?.toLowerCase())
  const illustration=avatar ?? Storage.get<Record<string,string>>(orgKey("holo_images"))?.[name]
  const profile={...(known ?? DEFAULT_PROFILE),name,illustration:illustration||channel?.photo}
  if(!isHolo()){profile.group=getOrg();profile.youtube=""}
  if(channel){
    profile.youtube="https://www.youtube.com/channel/"+channel.id
    if(channel.group)profile.group=channel.group
    if(channel.twitter&&/^[\w]+$/.test(channel.twitter))profile.twitter="https://x.com/"+channel.twitter
    if(!known)profile.bio=[channel.english_name,channel.video_count!=null?channel.video_count+" 个视频":"",channel.clip_count!=null?channel.clip_count+" 个切片":""].filter(Boolean).join(" · ")||channel.name
  }
  return profile
}

const sharedStore = globalThis as typeof globalThis & { Storage: { get<T>(key: string, options?: { shared: boolean }): T | null; set<T>(key: string, value: T, options?: { shared: boolean }): boolean } }

export function loadFollowed(): string[] {
  return [...new Set((sharedStore.Storage?.get<string[]>(orgKey("followed_idols"), { shared: true }) ?? []).map(n=>n==="宝钟マリン"?"宝鐘マリン":n==="鹰嵡ルイ"?"鷹嶺ルイ":n))]
}

const holoIDs:Record<string,string>={
  "星街すいせい":"UC5CwaMl1eIgY8h02uZw7u8A", "宝鐘マリン":"UCCzUftO8KOVkV4wQG1vkUvg",
  "兎田ぺこら":"UC1DCedRgGHBdm81E1llLhOQ", "さくらみこ":"UC-hM6YJuNYVAmUWxeIr9FeA",
  "白銀ノエル":"UCdyqAaZDKHXg4Ahi7VENThQ", "常闇トワ":"UC1uv2Oq6kNxgATlCiez59hw",
  "博衣こより":"UC6eWCld0KwmyHFbAqK3V-Rw", "鷹嶺ルイ":"UCs9_O1tRPMQTHQ-N_L6FU2g"
}
export function matchFollowed(items:Stream[],names:string[]){
  if(!names.length)return items
  const channels=directory(), byID=new Map<string,string>(), exact=new Set(names)
  const saved=Storage.get<Record<string,string>>(orgKey('follow_channel_ids'),{shared:true})||{}
  const idFor=(name:string)=>channelID(saved[name])||(isHolo()?holoIDs[name]:undefined)||memberChannel(name,channels)?.id
  for(const name of names){
    const id=idFor(name)
    if(id)byID.set(id,name)
  }
  return items.map(s=>{
    if(exact.has(s.talent))return s
    const id=channelID(s.channel)||idFor(s.talent)
    const name=id&&byID.get(id)
    return name?{...s,talent:name,aliases:[s.talent,s.aliases].join(' ')}:s
  })
}

export function saveFollowed(names: string[], changed?:string, channel?:string) {
  const key=orgKey('follow_channel_ids'), shared={shared:true}
  const saved=Storage.get<Record<string,string>>(key,shared)||{}
  const id=channelID(channel)
  if(changed&&id)saved[changed]=id
  Storage.set(key,Object.fromEntries(Object.entries(saved).filter(([name])=>names.includes(name))),shared)
  sharedStore.Storage?.set(orgKey("followed_idols"), names, { shared: true })
}

export function isFollowed(names: string[], name: string) {
  return names.includes(name)
}

export type WatchStats = {
  replaysOpened?: number
  videosOpened?: number
  streamsOpened: number
  clipsOpened: number
  lastTalent: string
  lastOpenedAt: string
}

export function loadStats(): WatchStats {
  return sharedStore.Storage?.get<WatchStats>(orgKey("watch_stats"), { shared: true }) ?? {
    streamsOpened: 0,
    clipsOpened: 0,
    lastTalent: "还没有记录",
    lastOpenedAt: "—",
  }
}

export function recordWatch(talent: string, kind: "stream" | "clip" | "replay" | "video") {
  const current = loadStats()
  const next = {
    ...current,
    replaysOpened:(current.replaysOpened||0)+Number(kind==="replay"),
    videosOpened:(current.videosOpened||0)+Number(kind==="video"),
    streamsOpened: current.streamsOpened + (kind === "stream" ? 1 : 0),
    clipsOpened: current.clipsOpened + (kind === "clip" ? 1 : 0),
    lastTalent: talent,
    lastOpenedAt: new Date().toLocaleString(),
  }
  sharedStore.Storage?.set(orgKey("watch_stats"), next, { shared: true })
}
