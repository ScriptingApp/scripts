export const videoOK=(s:unknown):s is string=>typeof s==="string"&&/^[\w-]{11}$/.test(s)
export const channelOK=(s:unknown):s is string=>typeof s==="string"&&/^UC[\w-]{22}$/.test(s)
export const duration=(sec:number)=>{
  const n=Math.max(0,Math.floor(sec)),pad=(x:number)=>String(x).padStart(2,"0")
  return (n>=3600?Math.floor(n/3600)+":"+pad(Math.floor(n/60)%60):Math.floor(n/60))+":"+pad(n%60)
}
