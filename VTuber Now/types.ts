export type Stream = {
  start?: number
  viewers?: number
  topic?: string
  aliases?:string
  id: string
  url: string
  time: string
  talent: string
  avatar: string
  thumbnail: string
  title: string
  day: string
  isLive: boolean
  channel?: string
}

export type ContentType = "replay" | "live" | "upcoming" | "video" | "clip"

export type Content = {
  id: string
  type: ContentType
  url: string
  title: string
  talent: string
  avatar: string
  thumbnail: string
  publishedAt?: string
  publishedTime?: number
  topic?:string
  duration?: string
  sourceNames?:string[]
  sourceCredits?:{video:string,name:string,channelId?:string,avatar?:string}[]
  viewCount?: string
  channel?: string
}
