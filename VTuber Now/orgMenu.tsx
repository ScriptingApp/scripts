import {Menu,Button,HStack,Text,Image} from "scripting"
import {getOrg,orgs,orgLabel,chooseOrg} from "./org"
export function OrgMenu({onChange}:{onChange?:(s:string)=>void}){
  const selected=getOrg()
  return <Menu buttonStyle="plain" label={<HStack spacing={4} frame={{height:44}} contentShape="rect">
    <Text font={15} fontWeight="semibold" lineLimit={1} minScaleFactor={.75}>{orgLabel(selected)}</Text>
    <Image systemName="chevron.down" font={11} foregroundStyle="secondaryLabel"/>
  </HStack>}>
    {orgs.map(o=><Button key={o} title={o==="Nijisanji"?"彩虹社 · Nijisanji":orgLabel(o)} systemImage={selected===o?"checkmark":"person.2"} action={()=>{if(o!==selected){chooseOrg(o);onChange?.(o)}}}/>)}
  </Menu>
}
