export const LOCAL_NETWORK_PATCH='local-nat-v1'
// Match only the VM's socket delegate, not WebSocket itself. Missing page bridge
// must stop boot, never silently fall back to the upstream service.
export function patchNetworkMain(input:string){
  if(!input.includes('/tinyarm/microterm-worker.js'))return input
  const local="new URLSearchParams(location.search).get('mt_nat')==='1'"
  const large="new URLSearchParams(location.search).get('mt_ram')==='2560'"
  let s=input
  function once(pattern:RegExp,fn:(...args:string[])=>string){
    if(s.match(pattern)?.length!==1)throw Error('Unexpected local network frontend: '+pattern.source)
    s=s.replace(pattern,fn)
  }
  once(/this\.netDelegate=([\w$]+)\(([\w$]+),/g,(_,fn,buf)=>`this.netDelegate=${local}?window.__mtLocalWire(${buf}):(()=>{throw Error('Guest network disabled')})(${buf},`)
  once(/networkDisabled:([\w$]+\([\w$]+\.netDisabled,!1\))/g,()=>`networkDisabled:!(${local})`)
  once(/enableNet:this\.options\.enableNet,jitEnabled:/g,match=>`mtLocal:${local},mtRamMiB:${large}?2560:0,snapshotsEnabled:!new URLSearchParams(location.search).has('mt_nosnap'),${match}`)
  return s
}
export function patchNetworkWorker(input:string){
  const anchor='    enableNet: !!message.enableNet,'
  const check='snapMeta.enableNet === snapshotMetaTemplate.enableNet &&'
  if(input.split(anchor).length!==2||input.split(check).length!==2)throw Error('Unexpected network identity')
  return input.replace(anchor,anchor+`\n    netBackend: message.enableNet && message.mtLocal ? '${LOCAL_NETWORK_PATCH}' : '',`)
    .replace(check,check+`\n      (snapMeta.netBackend ?? '') === snapshotMetaTemplate.netBackend &&`)
}
