import {Button, Circle, HStack, Image, List, NavigationStack, Rectangle, Section, Spacer, Text, Toggle, VStack} from 'scripting'
import {t} from './i18n'

export type SettingAction='terminal'|'storage'|'files'|'distro'|'disk'|'ram'|'forward'|'export'|'restore'|'rollback'|'repair'|'install'|'remove'|'stop'
export interface SettingsViewProps {
  os:string; next:string; vm:string; running:boolean; ready:boolean; currentDisk?:string
  workspace:string; native:boolean; cold:boolean; disk?:string; memory?:string
  forwarding:string; fake:boolean; skill:string; installed:boolean; managed:boolean
  busy:string; notice:string; onSelect:(id:SettingAction)=>void; onFake:(v:boolean)=>void
  onAppear:()=>void; onClose:()=>void
}
const palette={
  teal:['#006B60','#CFF2EA','#65E5C8','#123E39'],
  blue:['#215BAB','#E0EEFF','#87BCFF','#1D3756'],
  indigo:['#5743B0','#EDE8FF','#B7ACFF','#362F56'],
  ochre:['#934800','#FFEBD5','#FFBC77','#492F1C'],
  slate:['#405569','#E5ECF3','#BECDDA','#333F4C'],
  red:['#BB293C','#FFE5E7','#FF8791','#502429'],
} as const
const minor={light:'#556176',dark:'#B1BBC9'} as const
const accent={light:'#007266',dark:'#6CE9C7'} as const
type Tone=keyof typeof palette
export function Icon({name,tone}:{name:string;tone:Tone}){
  const [light,day,dark,night]=palette[tone]
  return <Image systemName={name} symbolRenderingMode="monochrome" font={16} fontWeight="semibold"
    foregroundStyle={{light,dark}} frame={{width:32,height:32}} accessibilityHidden
    background={{style:{light:day,dark:night},shape:{type:'rect',cornerRadius:10}}}/>
}
function TerminalPanel({p}:{p:SettingsViewProps}){
  const active=p.ready, failed=p.vm===t('vmBootTimeout'), waiting=p.running&&!active
  const status=active?t('vmReady'):failed?t('uiFailed'):waiting?t('uiStarting'):t('uiIdle')
  const ink=active?'#79F3CA':failed||waiting?'#FFD492':'#D2DDE4'
  const command=active?t('uiResume'):t('openTerminal')
  return <VStack spacing={18} alignment="leading" padding={18} listRowInsets={0} listRowSeparator="hidden"
    listRowBackground={<Rectangle fill={{gradient:[{color:'#102338',location:0},{color:'#12373E',location:0.65},{color:'#134B49',location:1}],startPoint:{x:0,y:0},endPoint:{x:1,y:1}}}/> }>
    <HStack spacing={11}>
      <Image systemName="terminal" font={24} fontWeight="semibold" foregroundStyle="#79F3CA" frame={{width:46,height:46}} background={{style:'rgba(116,243,203,0.12)',shape:{type:'rect',cornerRadius:14}}} accessibilityHidden/>
      <VStack alignment="leading" spacing={4}>
        <Text font="title3" fontWeight="bold" foregroundStyle="white" multilineTextAlignment="leading" minScaleFactor={0.88}>{p.os}</Text>
        <Text font="caption" fontDesign="monospaced" fontWeight="medium" foregroundStyle="#C1D6DF" lineLimit={1} minScaleFactor={0.8}>Linux · ARM64</Text>
      </VStack>
      <Spacer minLength={0}/>
      <HStack spacing={6} padding={{horizontal:10,vertical:6}} background={{style:'rgba(255,255,255,0.09)',shape:'capsule'}}>
        <Circle fill={ink} frame={{width:7,height:7}} accessibilityHidden/>
        <Text font="caption" fontWeight="semibold" foregroundStyle={ink} fixedSize={{horizontal:true,vertical:false}}>{status}</Text>
      </HStack>
    </HStack>
    {p.running&&p.currentDisk?<Text font="footnote" foregroundStyle="#D6E8EE">{t('currentDisk')+' · '+p.currentDisk}</Text>:null}
    {p.vm!==status&&p.vm!==t('vmStarting')&&p.vm!==t('vmStoppedAfter')&&p.vm!==t('vmStopped')?<Text foregroundStyle="#D6E8EE" font="footnote">{p.vm}</Text>:null}
    <Button buttonStyle="plain" disabled={!!p.busy||(!p.disk&&!p.running)} action={()=>p.onSelect('terminal')} accessibilityLabel={command}>
      <HStack spacing={8} frame={{maxWidth:'infinity',minHeight:46}} foregroundStyle="#082F2D" background={{style:'#78EAC9',shape:{type:'rect',cornerRadius:14}}}>
        <Text font="headline">{command}</Text><Image systemName="arrow.up.right" font={14} fontWeight="bold" accessibilityHidden/>
      </HStack>
    </Button>
  </VStack>
}
const insets={top:4,bottom:4,leading:16,trailing:16}
export function SettingsView(p:SettingsViewProps){
  const blocked=!!p.busy
  const row=(id:SettingAction,name:string,tone:Tone,title:string,value?:string,note?:string)=>{
    const danger=id==='remove'||id==='stop'
    return <Button key={id} action={()=>p.onSelect(id)} disabled={blocked} buttonStyle="plain" listRowInsets={insets}
      accessibilityLabel={title} accessibilityValue={value||note}>
      <HStack spacing={10} frame={{maxWidth:'infinity',minHeight:46}} contentShape="rect">
        <Icon name={name} tone={tone}/>
        <VStack spacing={3} alignment="leading" padding={{vertical:4}}>
          <Text font="body" minScaleFactor={0.92} foregroundStyle={danger?{light:'#B92032',dark:'#FF858C'}:'label'} multilineTextAlignment="leading">{title}</Text>
          {note?<Text font="footnote" foregroundStyle={minor} multilineTextAlignment="leading">{note}</Text>:null}
        </VStack>
        <Spacer minLength={0}/>
        {value?<Text font="subheadline" foregroundStyle={minor} multilineTextAlignment="trailing">{value.replace(/(\d) (GiB|MiB)/g,'$1\u00a0$2')}</Text>:null}
        {!danger?<Image systemName="chevron.right" font={12} fontWeight="semibold" foregroundStyle={minor} accessibilityHidden/>:null}
      </HStack>
    </Button>
  }
  const heading=(key:string)=><Text textCase={null} font="subheadline" fontWeight="semibold" foregroundStyle={minor}>{t(key)}</Text>
  const hint=(text:string)=><Text font="footnote" foregroundStyle={minor}>{text}</Text>
  return <NavigationStack>
    <List navigationTitle="Microterm" navigationBarTitleDisplayMode="inline" listSectionSpacing={16} contentMargins={{edges:'top',insets:12,placement:'scrollContent'}}
      onAppear={p.onAppear} interactiveDismissDisabled={blocked}
      toolbar={{confirmationAction:<Button title={t('done')} disabled={blocked} action={p.onClose}/>}}>
      <Section><TerminalPanel p={p}/></Section>
      {p.busy||p.notice?<Section><HStack spacing={12}>
        <Image systemName={p.busy?'hourglass':'info.circle'} foregroundStyle={accent}/>
        <Text font="subheadline">{p.busy?p.busy+'…':p.notice}</Text>
      </HStack></Section>:null}
      {p.running?<Section footer={hint(t('uiRunNote'))}>{row('stop','power','red',t('stopSandbox'))}</Section>:null}
      <Section header={heading('uiWorkspace')} footer={p.cold?hint(t('uiCold')):undefined}>
        {row('files','folder.fill','teal',t('uiFiles'),p.native?t('uiReadOnly'):undefined)}
        {row('storage',p.workspace==='iCloud'?'icloud.fill':'externaldrive.fill','teal',t('uiLocation'),p.workspace)}
      </Section>
      <Section header={heading('sectionResources')}>
        {row('distro','square.stack.3d.up.fill','indigo',t('uiDistro'),p.next)}
        {p.disk?row('disk','internaldrive.fill','indigo',t('dataDisk'),p.disk):<Text>{t('resourceReadError')}</Text>}
        {p.memory?row('ram','memorychip','indigo',t('ramLabel'),p.memory):null}
      </Section>
      <Section header={heading('sectionNetwork')} footer={hint(t('uiNetworkNote'))}>
        {row('forward','arrow.left.arrow.right','blue',p.forwarding?t('forwardStop'):t('forwardTitle'),undefined,p.forwarding||undefined)}
        <HStack spacing={10} listRowInsets={insets} frame={{minHeight:46}}>
          <Icon name="network" tone="blue"/>
          <Toggle title={t('fakeIPLabel')} value={p.fake} disabled={blocked} tint={accent} onChanged={p.onFake}/>
        </HStack>
      </Section>
      <Section header={heading('backupTitle')} footer={hint(t('uiBackupNote'))}>
        {row('export','square.and.arrow.up','ochre',t('backupExport'))}
        {row('restore','square.and.arrow.down','ochre',t('backupRestore'))}
        {row('rollback','clock.arrow.circlepath','ochre',t('backupBack'))}
      </Section>
      <Section header={heading('uiTools')}>
        {row('repair','wrench.and.screwdriver.fill','slate',t('runtimeAction'))}
        {p.managed?<HStack spacing={10} listRowInsets={insets} frame={{minHeight:46}}><Icon name="sparkles" tone="slate"/><Text>{p.skill}</Text></HStack>:row('install','sparkles','slate',p.installed?t('uiUpdateSkill'):t('addSkill'),undefined,p.skill)}
        {p.installed?row('remove','trash','red',t('removeSkill')):null}
      </Section>
    </List>
  </NavigationStack>
}
