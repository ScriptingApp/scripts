import type { FindingKind, RuleHit } from "./types"

const CN_ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
const CN_ID_CHECK = "10X98765432"
const CN_PROVINCES = [
  "11", "12", "13", "14", "15", "21", "22", "23", "31", "32", "33", "34", "35", "36", "37",
  "41", "42", "43", "44", "45", "46", "50", "51", "52", "53", "54", "61", "62", "63", "64",
  "65", "71", "81", "82",
]

const COMPOUND_SURNAMES = [
  "欧阳", "太史", "端木", "上官", "司马", "东方", "独孤", "南宫", "万俟", "闻人",
  "夏侯", "诸葛", "尉迟", "公羊", "赫连", "澹台", "皇甫", "宗政", "濮阳", "公冶",
  "太叔", "申屠", "公孙", "慕容", "仲孙", "钟离", "长孙", "宇文", "司徒", "鲜于",
  "司空", "闾丘", "子车", "亓官", "司寇", "巫马", "公西", "颛孙", "壤驷", "公良",
  "漆雕", "乐正", "宰父", "谷梁", "拓跋", "夹谷", "轩辕", "令狐", "段干", "百里",
  "呼延", "东郭", "南门", "羊舌", "微生", "梁丘", "左丘", "西门", "第五", "南荣",
]

const SINGLE_SURNAMES = new Set(
  (
    "王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤" +
    "庞樊兰殷施洪翟安颜倪牛温芦季俞章鲁葛伍申尤毕聂丛焦柳乔邢路岳齐沿梅庄辛管祝左涂谷祁时舒耿牟卜詹关苗凌费纪靳盛童欧甄项曲成游阳裴席卫查屈鲍位霍翁隋植甘景薄单包司柏宁柯阮桂闵解强柴华车冉房边" +
    "辜吉饶刁瞿戚丘古米池滕晋苑邬臧畅宫来苟全褚廉简娄盖符奚木穆党燕郎邸冀谈姬屠连郜晏栾郁商蒙计喻揭窦迟宇敖糜鄢冷卓花仇艾蓝都巩稽井练仲乐虞卞封竺冼原官衣楚佟栗匡宗应台巫鞠僧桑荆谌银扬明沙伏岑习胥保和蔺" +
    "水云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳酆鲍史唐费廉岑薛雷贺倪汤滕殷罗毕郝邬安常乐于时傅皮卞齐康伍余元卜顾孟平黄和穆萧尹姚邵湛汪祁毛禹狄米贝明臧计伏成戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄危江童颜郭梅盛林刁钟徐邱骆高夏蔡田樊胡凌霍虞万支柯昝管卢莫经房裘缪干解应宗丁宣贲邓郁单杭洪包诸左石崔吉钮龚程嵇邢滑裴陆荣翁荀羊於惠甄曲家封芮羿储靳汲邴糜松井段富巫乌焦巴弓牧隗山谷车侯宓蓬全郗班仰秋仲伊宫宁仇栾暴甘钭厉戎祖武符刘景詹束龙叶幸司韶郜黎蓟薄印宿白怀蒲邰从鄂索咸籍赖卓蔺屠蒙池乔阴郁胥能苍双闻莘党翟谭贡劳逄姬申扶堵冉宰郦雍却璩桑桂濮牛寿通边扈燕冀郏浦尚农温别庄晏柴瞿阎充慕连茹习宦艾鱼容向古易慎戈廖庾终暨居衡步都耿满弘匡国文寇广禄阙东欧殳沃利蔚越夔隆师巩厍聂晁勾敖融冷訾辛阚那简饶空曾毋沙乜养鞠须丰巢关蒯相查后荆红游竺权逯盖益桓公晋楚闫法汝鄢涂钦归海岳帅缑亢况后有琴商牟佘佴伯赏墨哈谯笪年爱阳佟言福百" +
    "張劉陳楊黃趙吳孫馬胡郭何高林羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董袁潘蔣蔡杜葉程蘇魏呂任沈姚盧姜崔鍾譚陸汪範廖賈韋傅鄒孟熊秦邱薛閻段雷侯龍陶黎賀顧郝龔邵萬錢嚴武戴莫孔湯龐樊蘭殷洪顏倪溫蘆俞魯葛畢聶叢焦喬齊莊管塗時舒詹關凌費紀靳盛歐甄項遊陽衛鮑霍翁隋單寧阮閔強華車邊饒瞿晉鄔臧暢宮苟褚簡婁蓋奚穆黨燕鄔談連郜欒鬱蒙計竇遲敖鄢藍鞏練樂處封冼佟應臺荊諶銀揚習藺"
  ).split(""),
)

const NON_NAME_WORDS = new Set([
  "中国", "中华", "人民", "共和国", "居民", "公民", "身份", "号码", "证件", "性别",
  "民族", "出生", "住址", "地址", "签发", "机关", "有效", "期限", "长期", "姓名",
  "收件人", "收货人", "寄件人", "联系人", "持卡人", "乘机人", "申请人", "就诊人",
  "微信", "支付宝", "云闪付", "银行", "工商", "建设", "农业", "招商", "交通", "平安",
  "民生", "兴业", "浦发", "广发", "光大", "华夏", "邮政", "储蓄", "顺丰", "京东",
  "淘宝", "天猫", "美团", "滴滴", "高德", "百度", "腾讯", "阿里", "华为", "小米",
  "苹果", "默认", "家", "公司", "学校", "父母", "住宅", "办公", "设置", "完成",
  "取消", "确定", "确认", "返回", "详情", "全部", "更多", "编辑", "删除", "复制",
  "分享", "保存", "查看", "展开", "收起", "说明", "提示", "注意", "安全", "健康",
  "金额", "余额", "明细", "账单", "合计", "实付", "优惠", "满减", "包邮", "免费",
  "成功", "失败", "处理", "状态", "时间", "日期", "编号", "订单", "单号", "尾号",
  "周一", "周二", "周三", "周四", "周五", "周六", "周日", "今天", "昨天", "明天",
  "上午", "下午", "晚上", "先生", "女士", "小姐", "老师", "医生", "经理", "师傅",
  "北京", "上海", "天津", "重庆", "广东", "浙江", "江苏", "山东", "四川", "湖北",
  "湖南", "河南", "河北", "福建", "陕西", "辽宁", "吉林", "安徽", "江西", "广西",
  "云南", "贵州", "山西", "新疆", "西藏", "青海", "甘肃", "海南", "宁夏", "香港", "澳门", "台湾",
  "手机", "电话", "邮箱", "密码", "验证", "车牌", "个人", "账户", "账号", "客服",
  "首页", "主页", "公告", "公示", "咨询", "通知", "新闻", "动态", "指南", "简章",
  "登录", "注册", "退出", "注销", "帮助", "反馈", "关于", "导航", "菜单", "搜索",
  "考试", "报名", "成绩", "准考证", "证书", "学历", "学籍", "工作", "单位", "部门",
])

const BAD_NAME_ENDINGS = new Set(
  "的了着过吗呢吧啊呀哦哈店局院校厂司部处科室馆站路街区市省县村镇号楼层幢卡码单费款额率数值表页栏项类型队网点线面体版次条份件个位员询告示栏窗台端".split(
    "",
  ),
)

const UI_PROMPT_NOISE_RE =
  /(?:不能为空|未填写|请填写|请输入|请选择|填写|输入|不正确|不一致|错误|格式|必填|选填|认证|验证|查询|修改|管理|列表|详情|说明|如下|一致|相同|设置|号码|手机|电话|身份证|证件|首页|主页|公告|公示|咨询|通知|新闻|简章|问答|报名|成绩|准考证|考试|登录|注册|退出|指南|服务大厅|个人中心|操作|状态|类型|有效期|版权|备案)/

const TRAILING_FIELD_SPLIT_RE =
  /\s+(?:性\s*别|民\s*族|出\s*生(?:\s*日\s*期)?|住\s*址|地\s*址|电\s*话|手\s*机|身\s*份\s*证|公\s*民\s*身\s*份|证\s*件(?:\s*号\s*码)?|卡\s*号|年\s*龄|籍\s*贯|户\s*籍|签\s*发|有\s*效\s*期|邮\s*编|邮\s*箱|部\s*门|职\s*位|院\s*校|学\s*校|层\s*次|专\s*业|学\s*制|学\s*号|班\s*级)(?:[\s:：︰∶]|$).*$/

/** Matches pure date or partial ID-card birth-date text so dates are never misclassified as addresses. */
export const PURE_DATE_TEXT_RE =
  /^(?:出\s*生(?:\s*日\s*期)?\s*[:：︰∶]?\s*)?(?:\d{2,4}\s*(?:年|[-/.])\s*\d{1,2}\s*(?:月|[-/.])\s*\d{1,2}\s*日?|\d{4}\s*年(?:\s*\d{1,2}\s*月)?|\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?|\d{1,2}\s*日)$/

/** Pure or colon-suffixed name field label (used for cross-box pairing). */
export const NAME_LABEL_ONLY_RE =
  /^(?:校\s*[（(]?\s*院\s*[)）]?\s*长\s*姓\s*名|真实姓名|真實姓名|客户姓名|客戶姓名|用户姓名|用戶姓名|持卡人(?:姓名)?|收\s*件\s*人|收\s*货\s*人|收\s*貨\s*人|寄\s*件\s*人|发\s*件\s*人|發\s*件\s*人|联\s*系\s*人|聯\s*絡\s*人|乘\s*机\s*人|乘\s*车\s*人|乘\s*客(?:姓名)?|入\s*住\s*人|预\s*订\s*人|就\s*诊\s*人|患\s*者(?:姓名)?|借\s*款\s*人|贷\s*款\s*人|申\s*请\s*人|被保险人|投\s*保\s*人|受\s*益\s*人|法定代表人|法\s*人(?:代表)?|车\s*主(?:姓名)?|机\s*主(?:姓名)?|开\s*户\s*人|付\s*款\s*人|收\s*款\s*人|签\s*收\s*人|姓\s*名|户\s*名|Full\s+Name|Real\s+Name|Recipient|Cardholder|Passenger|Applicant|Name)\s*[:：︰∶;；|丨]?$/i

/** Pure or colon-suffixed birth-date field label (used for cross-box pairing; excludes 入学/毕业/更新日期). */
export const BIRTH_LABEL_ONLY_RE =
  /^(?:出\s*生\s*日\s*期|出\s*生\s*年\s*月(?:\s*日)?|生\s*日|出\s*生|Date\s+of\s+Birth|Birth\s*Date|DOB)\s*[:：︰∶;；|丨]?$/i

/** Matches a calendar date value that can pair with a birth-date label. */
export const BIRTH_DATE_VALUE_RE =
  /((?:19|20)\d{2}\s*(?:年|[-/.])\s*\d{1,2}\s*(?:月|[-/.])\s*\d{1,2}\s*日?|(?:19|20)\d{2}\s*(?:年|[-/.])\s*\d{1,2}\s*月?|(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])|\d{1,2}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*(?:19|20)\d{2}|\d{1,2}\s+[A-Za-z]{3,9}\s+(?:19|20)\d{2}|[A-Za-z]{3,9}\s+\d{1,2},?\s+(?:19|20)\d{2})/

/** Pure or colon-suffixed address field label (used for cross-box pairing). */
export const ADDRESS_LABEL_ONLY_RE =
  /^(?:收\s*货\s*地\s*址|收\s*貨\s*地\s*址|详\s*细\s*地\s*址|詳\s*細\s*地\s*址|家\s*庭\s*住\s*址|居\s*住\s*地\s*址|联\s*系\s*地\s*址|聯\s*絡\s*地\s*址|通\s*讯\s*地\s*址|通\s*訊\s*地\s*址|通\s*信\s*地\s*址|户\s*籍\s*地\s*址|现\s*住\s*址|注\s*册\s*地\s*址|办\s*公\s*地\s*址|配\s*送\s*地\s*址|门\s*牌\s*号|住\s*址|地\s*址|Address)\s*[:：︰∶;；|丨]?$/i

function startsWithChineseSurname(compact: string): boolean {
  if (compact.length < 2) return false
  for (const cs of COMPOUND_SURNAMES) {
    if (compact.startsWith(cs) && compact.length >= 3 && compact.length <= 4) return true
  }
  return SINGLE_SURNAMES.has(compact[0])
}

/** Validates an unlabeled standalone Chinese personal name candidate. */
export function isPlausibleChineseName(raw: string): boolean {
  const cleaned = raw.replace(/\s+/g, "").trim()
  if (cleaned.length < 2 || cleaned.length > 15) return false
  if (NON_NAME_WORDS.has(cleaned)) return false
  if (UI_PROMPT_NOISE_RE.test(cleaned)) return false

  // Ethnic minority middle-dot name, e.g. 买买提·吐尔逊 / 迪丽热巴·迪力木拉提
  if (/^[\u4e00-\u9fa5]{2,7}[·•‧・][\u4e00-\u9fa5]{2,7}$/.test(cleaned)) {
    return true
  }

  // Unlabeled 4-char Han names without a real compound surname (e.g. "公示公告", "常见问答") are almost always UI phrases
  if (cleaned.length === 4) {
    if (!COMPOUND_SURNAMES.some(cs => cleaned.startsWith(cs))) return false
  } else if (cleaned.length < 2 || cleaned.length > 3) {
    return false
  }

  if (!/^[\u4e00-\u9fa5]{2,4}$/.test(cleaned)) return false
  if (!startsWithChineseSurname(cleaned)) return false
  const last = cleaned[cleaned.length - 1]
  if (BAD_NAME_ENDINGS.has(last)) return false
  // Reject reduplicated common words like 谢谢 / 看看 / 刚刚
  if (cleaned.length === 2 && cleaned[0] === cleaned[1]) return false
  return true
}

/** Cleans trailing field labels and guilloche punctuation noise when multiple fields share one OCR line. */
export function cleanLabeledNameValue(raw: string): string {
  let v = raw.replace(TRAILING_FIELD_SPLIT_RE, "").trim()
  // Trim leading/trailing guilloche background noise or sentence punctuation
  v = v.replace(/^[.,，。:：;；!！?？、~～\-—_'"`|/\\(\[（【<《]+/, "")
  v = v.replace(/[.,，。:：;；!！?？、~～\-—_'"`|/\\)\]）】>》]+$/, "").trim()
  return v
}

/** Validates a value that explicitly follows a name label (`姓名：xxx`, `姓名 张  三`, etc.). */
export function isPlausibleLabeledName(raw: string, hasExplicitSep: boolean, hasColon = false): boolean {
  const v = cleanLabeledNameValue(raw)
  if (v.length === 0) return false
  if (UI_PROMPT_NOISE_RE.test(v)) return false

  const compact = v.replace(/\s+/g, "")
  if (NON_NAME_WORDS.has(compact)) return false
  if (/^(?:暂无|未知|无|空|未填|无此项|-+|\/+)$/.test(compact)) return false

  if (hasColon) {
    // Explicit colon (`姓   名： xxx`): accept any concise personal/placeholder value without embedded colons
    if (/[:：︰∶]/.test(v)) return false
    return compact.length >= 1 && compact.length <= 24
  }

  if (hasExplicitSep) {
    // CJK name without explicit colon (e.g. `姓名 张  三` or cross-box): must pass Chinese name check or masked `*` pattern
    if (/^[\u4e00-\u9fa5·•‧・*]{1,15}(?:\s+[\u4e00-\u9fa5·•‧・*]{1,10}){0,2}$/.test(v)) {
      if (v.includes("*")) return compact.length >= 2 && compact.length <= 10
      return isPlausibleChineseName(compact)
    }
    // Latin / Pinyin / English name (e.g. "John Smith", "Alex") — ignore generic UI labels
    if (
      /^[A-Z][a-z]{1,14}(?:\s+[A-Z][a-z.]{1,14}){1,2}$/.test(v) ||
      (/^[A-Za-z][A-Za-z0-9_.'\-\s]{0,28}[A-Za-z0-9.]$/.test(v) && !/^(?:Status|Action|Type|Date|Time|Home|Menu|More|Search)$/i.test(v))
    ) {
      return true
    }
    // Mixed masked or CJK+tag like "张三(本人)"
    if (/^[\u4e00-\u9fa5]{2,4}\s*[（(][^）)]{1,6}[)）]$/.test(v)) {
      return isPlausibleChineseName(v.replace(/[（(][^）)]*[)）]/g, ""))
    }
    return false
  }

  // Glued without colon or space (e.g. "姓名张三"): require stricter Chinese name check
  return isPlausibleChineseName(compact)
}

export function isPlausibleAddressValue(raw: string): boolean {
  const v = raw.trim()
  if (v.length < 3) return false
  if (PURE_DATE_TEXT_RE.test(v)) return false
  if (UI_PROMPT_NOISE_RE.test(v) && v.length < 10) return false
  if (/^(?:管理|列表|详情|选择|新增|编辑|默认|暂无|未知)$/.test(v)) return false
  return true
}

/** Checks whether a line directly below an address looks like a wrapped 2nd/3rd address line. */
export function isAddressContinuation(raw: string): boolean {
  const t = raw.trim()
  if (t.length < 2 || t.length > 44) return false
  if (PURE_DATE_TEXT_RE.test(t)) return false
  if (
    /^(?:姓名|性别|民族|出生|住址|地址|公民身份号码|身份证|签发机关|有效期限|电话|手机|联系|收件人|寄件人|订单|编号|实付|合计|备注|邮编)/.test(
      t,
    )
  ) {
    return false
  }
  if (/^(?:\+?86[-\s]?)?1[3-9]\d{9}$/.test(t.replace(/\s+/g, ""))) return false
  return (
    /(?:号楼|栋|幢|单元|室|层|楼|座|号|弄|巷|胡同|路|街|大道|大街|道|村|镇|乡|街道|组|队|屯|社|区|县|旗|小区|花园|公寓|大厦|广场|中心|家园|新村|苑|园|城|湾|府|庭|院|馆|港|附\d)/.test(
      t,
    ) || /^(?:[A-Za-z]-?)?\d{2,5}(?:[-\s]\d{1,4})?[室号层]?$/.test(t)
  )
}

/** GB 11643-1999 checksum + province prefix + a plausible birth date. */
export function cnIdOk(raw: string): boolean {
  const s = raw.toUpperCase().replace(/[^0-9X]/g, "")
  if (s.length !== 18) return false
  if (!/^\d{17}[\dX]$/.test(s)) return false
  if (CN_PROVINCES.indexOf(s.slice(0, 2)) < 0) return false
  const year = Number(s.slice(6, 10))
  const month = Number(s.slice(10, 12))
  const day = Number(s.slice(12, 14))
  if (!(year >= 1900 && year <= 2035) || !(month >= 1 && month <= 12) || !(day >= 1 && day <= 31)) return false
  let sum = 0
  for (let i = 0; i < 17; i++) sum += Number(s[i]) * CN_ID_WEIGHTS[i]
  return s[17] === CN_ID_CHECK[sum % 11]
}

/** Luhn over 16–19 digits (spaces and dashes allowed). */
function luhnOk(raw: string): boolean {
  const digits: number[] = []
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i)
    if (c >= 48 && c <= 57) digits.push(c - 48)
  }
  if (digits.length < 16 || digits.length > 19) return false
  let sum = 0
  let odd = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits[i]
    if (odd) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    odd = !odd
  }
  return sum % 10 === 0
}

interface ScanOptions {
  group?: number
  priority: number
  validate?: (value: string, fullMatch: string) => boolean
  transform?: (value: string) => string
}

function addHits(
  out: RuleHit[],
  line: string,
  re: RegExp,
  kind: FindingKind,
  label: string,
  options: ScanOptions,
) {
  const group = options.group ?? 0
  re.lastIndex = 0
  let guard = 0
  while (guard++ < 200) {
    const m = re.exec(line)
    if (m == null) break
    const rawValue = m[group]
    if (rawValue == null || rawValue.length === 0) {
      if (re.lastIndex === m.index) re.lastIndex++
      continue
    }
    const value = options.transform != null ? options.transform(rawValue) : rawValue
    if (value.length === 0) continue
    if (options.validate != null && !options.validate(value, m[0])) continue
    const local = m[0].indexOf(value)
    const start = m.index + (local < 0 ? 0 : local)
    out.push({ kind, label, start, end: start + value.length, text: value, priority: options.priority })
  }
}

export const NUMBER_LABEL_RE =
  /(?:卡号|银行卡|订单号|运单号|单号|账号|帐号|账户|用户ID|\b(?:account|order|tracking|card)(?:\s*(?:no\.?|number|id))?)\s*[:：#]?\s*$/i

/** Spaced year selectors and chart ticks can accidentally pass Luhn, even in one OCR box. */
export function isYearSequence(value: string): boolean {
  const groups = value.split(/\s+/)
  if (groups.length < 2) return false
  const full = groups.every(g => /^(?:19|20)\d{2}$/.test(g))
  // On small charts Vision sometimes reads the leading apostrophe as a 1.
  if (!full && !(groups.length >= 3 && groups.every(g => /^['’‘1]?\d{2}$/.test(g)))) return false
  const years = groups.map(g => Number(full ? g : g.slice(-2)))
  const direction = Math.sign(years[1] - years[0])
  return years.slice(1).every((year, i) => {
    const step = (year - years[i]) * direction
    return step === 1 || (years.length >= 3 && step === 2)
  })
}

/**
 * Deterministic rules over a single OCR line. Offsets are UTF-16 into the raw line,
 * so mapping back to a box uses native Vision range geometry or proportional glyph widths.
 */
export function matchRules(line: string): RuleHit[] {
  const hits: RuleHit[] = []
  const text = line
  if (text.length < 2) return hits

  // 1. 身份证：18 位（校验通过，或前面明确带有「公民身份号码/身份证号」标签以容忍反光导致的单字识别误差）
  addHits(hits, text, /(?<!\d)\d{6}[-\s]?\d{8}[-\s]?\d{3}[\dXx](?!\d)/g, "idCard", "身份证", {
    priority: 95,
    validate: value => cnIdOk(value),
  })
  addHits(
    hits,
    text,
    /(?:公民身份号码|身份证号码|身份证号)\s*[:：]?\s*(\d{6}[-\s]?\d{8}[-\s]?\d{3}[\dXx])(?!\d)/g,
    "idCard",
    "身份证",
    {
      group: 1,
      priority: 94,
    },
  )

  // 2. 银行卡：16–19 位、允许空格/短横分隔，Luhn 通过
  addHits(hits, text, /(?<!\d)\d(?:[ -]?\d){15,18}(?!\d)/g, "bankCard", "银行卡", {
    priority: 90,
    validate: value => luhnOk(value),
  })

  // 3. 邮箱 / 网址 / IPv4
  addHits(hits, text, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "email", "邮箱", { priority: 92 })
  addHits(hits, text, /https?:\/\/[^\s\u3000-\u9fff]+/g, "url", "网址", { priority: 85 })
  addHits(hits, text, /(?<!\d)(?:\d{1,3}\.){3}\d{1,3}(?!\d)/g, "ip", "IP 地址", {
    priority: 82,
    validate: value => value.split(".").every(part => Number(part) <= 255),
  })

  // 4. 手机号（含中间脱敏 138****5678）与座机
  addHits(
    hits,
    text,
    /(?<!\d)(?:\+?86[-\s]?)?1[3-9]\d(?:[-\s]?\d{4}|[-\s]?[*•]{4})[-\s]?\d{4}(?![\dXx])/g,
    "phone",
    "手机号",
    { priority: 86 },
  )
  addHits(hits, text, /(?<!\d)0\d{2,3}[-\s]?\d{7,8}(?:[-\s]?\d{1,4})?(?!\d)/g, "phone", "电话", {
    priority: 78,
  })

  // 5. 车牌（含新能源 6 位）
  addHits(
    hits,
    text,
    /[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼][A-Z][·•-\s]?[A-Z0-9]{5,6}/g,
    "plate",
    "车牌",
    { priority: 70 },
  )

  // 6. 验证码 / 在线验证码 / 密码（密码要求明确冒号或英文标签，防止普通短词或水印误判）
  addHits(hits, text, /(?:验证码|校验码|动态码|确认码|\botp\b)[^\d]{0,8}(\d{4,8})(?!\d)/gi, "otp", "验证码", {
    group: 1,
    priority: 88,
  })
  addHits(
    hits,
    text,
    /(?:在线验证码|验证编码)\s*[:：︰∶]?\s*([A-Za-z0-9]{4}(?:[\s-]?[A-Za-z0-9]{4}){1,4})/g,
    "otp",
    "验证码",
    {
      group: 1,
      priority: 89,
    },
  )
  addHits(
    hits,
    text,
    /(?:登录密码|交易密码|支付密码|初始密码|动态密码|Wi-?Fi密码|无线密码|密\s*码|口\s*令|\b(?:password|passwd|pwd)\b)\s*[:：︰∶]\s*([A-Za-z0-9!@#$%^&*_+\-=.~?]{4,32})/gi,
    "secret",
    "密码",
    {
      group: 1,
      priority: 93,
      validate: v => !/^(?:CHSI|HTTP|HTTPS|HTML|JSON|NULL|TRUE|FALSE|NONE)$/i.test(v),
    },
  )

  // 6b. 出生日期（覆盖身份证「出生 1994 年 12 月 10 日」与备案表/简历/护照多种日期格式，不误伤入学/毕业/更新日期）
  addHits(
    hits,
    text,
    /(?:出[\s\u3000]*生[\s\u3000]*日[\s\u3000]*期|出[\s\u3000]*生[\s\u3000]*年[\s\u3000]*月(?:\s*日)?|生[\s\u3000]*日|出[\s\u3000]*生|\b(?:Date\s+of\s+Birth|Birth\s*Date|DOB)\b)[\s\u3000]*[:：︰∶;；|丨]?[\s\u3000]*((?:19|20)\d{2}\s*(?:年|[-/.])\s*\d{1,2}\s*(?:月|[-/.])\s*\d{1,2}\s*日?|(?:19|20)\d{2}\s*(?:年|[-/.])\s*\d{1,2}\s*月|(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])|\d{1,2}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*(?:19|20)\d{2}|\d{1,2}\s+[A-Za-z]{3,9}\s+(?:19|20)\d{2}|[A-Za-z]{3,9}\s+\d{1,2},?\s+(?:19|20)\d{2})/gi,
    "birthDate",
    "出生日期",
    {
      group: 1,
      priority: 85,
      transform: v => v.trim(),
    },
  )

  // 7. 带标签姓名（支持宽字距「姓   名： xxx」、无冒号「姓名 张  三」、粘连「姓名张三」、繁简与英文）
  const NAME_LABELS_PATTERN =
    "(?:校\\s*[（(]?\\s*院\\s*[)）]?\\s*长\\s*姓\\s*名|真实姓名|真實姓名|客户姓名|客戶姓名|用户姓名|用戶姓名|持卡人(?:姓名)?|收\\s*件\\s*人|收\\s*货\\s*人|收\\s*貨\\s*人|寄\\s*件\\s*人|发\\s*件\\s*人|發\\s*件\\s*人|联\\s*系\\s*人|聯\\s*絡\\s*人|乘\\s*机\\s*人|乘\\s*车\\s*人|乘\\s*客(?:姓名)?|入\\s*住\\s*人|预\\s*订\\s*人|就\\s*诊\\s*人|患\\s*者(?:姓名)?|借\\s*款\\s*人|贷\\s*款\\s*人|申\\s*请\\s*人|被保险人|投\\s*保\\s*人|受\\s*益\\s*人|法定代表人|法\\s*人(?:代表)?|车\\s*主(?:姓名)?|机\\s*主(?:姓名)?|开\\s*户\\s*人|付\\s*款\\s*人|收\\s*款\\s*人|签\\s*收\\s*人|姓[\\s\\u3000]*名|户[\\s\\u3000]*名)"

  addHits(
    hits,
    text,
    new RegExp(`${NAME_LABELS_PATTERN}[\\s\\u3000]*[:：︰∶;；|丨][\\s\\u3000]*([^\\n]{1,36})`, "g"),
    "name",
    "姓名",
    {
      group: 1,
      priority: 85,
      transform: cleanLabeledNameValue,
      validate: value => isPlausibleLabeledName(value, true, true),
    },
  )

  addHits(
    hits,
    text,
    new RegExp(`${NAME_LABELS_PATTERN}[ \\t\\u3000]+([^\\n:：︰∶]{2,28})`, "g"),
    "name",
    "姓名",
    {
      group: 1,
      priority: 83,
      transform: cleanLabeledNameValue,
      validate: value => isPlausibleLabeledName(value, true, false),
    },
  )

  addHits(hits, text, /姓[\s\u3000]*名([\u4e00-\u9fa5·•‧・]{2,12})/g, "name", "姓名", {
    group: 1,
    priority: 81,
    validate: value => isPlausibleLabeledName(value, false, false),
  })

  addHits(
    hits,
    text,
    /\b(?:Full\s+Name|Real\s+Name|Cardholder|Recipient|Passenger|Applicant|Patient\s+Name|Name)\s*[:：︰∶]\s*([^\n,;]{1,32})/gi,
    "name",
    "姓名",
    {
      group: 1,
      priority: 84,
      transform: v => v.trim(),
      validate: value => isPlausibleLabeledName(value, true, true),
    },
  )

  // 8. 无「姓名」标签的常见上下文人名：
  // 8a) 快递/外卖/通讯录「张三 13812345678」或「138****5678 李四」
  addHits(
    hits,
    text,
    /(^|[\s,，;；(（【])([\u4e00-\u9fa5·•]{2,4}(?:\s+[\u4e00-\u9fa5]{1,2})?)\s+(?:\+?86[-\s]?)?1[3-9]\d(?:[-\s]?\d{4}|[-\s]?[*•]{4})[-\s]?\d{4}/g,
    "name",
    "姓名",
    {
      group: 2,
      priority: 80,
      validate: value => isPlausibleChineseName(value),
    },
  )
  addHits(
    hits,
    text,
    /(?:\+?86[-\s]?)?1[3-9]\d(?:[-\s]?\d{4}|[-\s]?[*•]{4})[-\s]?\d{4}\s*[（(]?\s*([\u4e00-\u9fa5·•]{2,4})\s*[)）]?/g,
    "name",
    "姓名",
    {
      group: 1,
      priority: 80,
      validate: value => isPlausibleChineseName(value),
    },
  )

  // 8b) 称谓后缀 / 问候语 / 转账与审批动作上下文（无「姓名」二字）
  addHits(
    hits,
    text,
    /([\u4e00-\u9fa5]{2,8})\s*(?:先生|女士|小姐|老师|医生|医师|教授|经理|总监|主任|律师|师傅|同学|同志)/g,
    "name",
    "姓名",
    {
      group: 1,
      priority: 77,
      transform: raw => {
        const s = raw.trim()
        // Peel trailing 4 (compound surname), 3, or 2 chars starting with a valid Chinese surname
        for (const len of [4, 3, 2]) {
          if (s.length >= len) {
            const sub = s.slice(s.length - len)
            if (len === 4 && !COMPOUND_SURNAMES.some(cs => sub.startsWith(cs))) continue
            if (isPlausibleChineseName(sub)) return sub
          }
        }
        return ""
      },
      validate: value => isPlausibleChineseName(value),
    },
  )
  addHits(
    hits,
    text,
    /(?:尊敬的|亲爱的|转账给|付款给|转给|发给|抄送给?|审批人|发起人|处理人|经办人|负责人|派送员|配送员|骑手)\s*[:：]?\s*([\u4e00-\u9fa5·•]{2,4})/g,
    "name",
    "姓名",
    {
      group: 1,
      priority: 77,
      validate: value => isPlausibleChineseName(value),
    },
  )
  // 支付/银行半脱敏实名，如「向 *建国 转账」「（张*丰）」
  addHits(
    hits,
    text,
    /(?:[（(]|向\s*|给\s*)(\*[\u4e00-\u9fa5]{1,3}|[\u4e00-\u9fa5]\*[\u4e00-\u9fa5]{0,2})(?:[)）]|\s*转账)/g,
    "name",
    "姓名",
    {
      group: 1,
      priority: 79,
    },
  )

  // 9. 带标签地址（支持宽字距「住   址： ...」、身份证无冒号「住址 北京市...」、粘连「住址北京市...」）
  const ADDR_LABELS_PATTERN =
    "(?:收\\s*货\\s*地\\s*址|详\\s*细\\s*地\\s*址|家\\s*庭\\s*住\\s*址|居\\s*住\\s*地\\s*址|联\\s*系\\s*地\\s*址|通\\s*讯\\s*地\\s*址|通\\s*信\\s*地\\s*址|户\\s*籍\\s*地\\s*址|现\\s*住\\s*址|注\\s*册\\s*地\\s*址|办\\s*公\\s*地\\s*址|配\\s*送\\s*地\\s*址|门\\s*牌\\s*号|住[\\s\\u3000]*址|地[\\s\\u3000]*址|\\bAddress\\b)"

  addHits(
    hits,
    text,
    new RegExp(`${ADDR_LABELS_PATTERN}[\\s\\u3000]*[:：︰∶;；|丨][\\s\\u3000]*([^\\n]{3,64})`, "gi"),
    "address",
    "地址",
    {
      group: 1,
      priority: 82,
      transform: v => v.trim(),
      validate: value => isPlausibleAddressValue(value),
    },
  )

  addHits(
    hits,
    text,
    new RegExp(`${ADDR_LABELS_PATTERN}[ \\t\\u3000]+([^\\n:：︰∶]{4,64})`, "gi"),
    "address",
    "地址",
    {
      group: 1,
      priority: 81,
      transform: v => v.trim(),
      validate: value => isPlausibleAddressValue(value),
    },
  )

  addHits(
    hits,
    text,
    /住\s*址([\u4e00-\u9fa5]{2,10}(?:省|自治区|市|自治州|区|县|旗|镇|乡|街道|路|街|村)[^\n]{1,50})/g,
    "address",
    "地址",
    {
      group: 1,
      priority: 81,
    },
  )

  // 10. 无标签独立地址（省市区 + 路街巷小区门牌 / 道路门牌室号 / 小区楼栋单元室）
  addHits(
    hits,
    text,
    /[\u4e00-\u9fa5]{2,8}(?:省|自治区|特别行政区|市|自治州|地区|区|县|旗)[\u4e00-\u9fa50-9A-Za-z\s\-·]{1,22}(?:路|街|大道|大街|道|巷|弄|胡同|镇|乡|村|街道|小区|花园|公寓|大厦|广场|中心|家园|新村|苑|园|号楼|栋|幢|单元|号|室)[\u4e00-\u9fa50-9A-Za-z\s\-·#号楼栋幢单元层室座]{0,26}/g,
    "address",
    "地址",
    {
      priority: 75,
      transform: v => v.trim(),
    },
  )

  addHits(
    hits,
    text,
    /[\u4e00-\u9fa5]{2,12}(?:路|街|大道|大街|巷|弄|胡同)\s*\d{1,5}\s*号[\u4e00-\u9fa50-9A-Za-z\s\-·#号楼栋幢单元层室座]{0,24}/g,
    "address",
    "地址",
    {
      priority: 74,
      transform: v => v.trim(),
    },
  )

  addHits(
    hits,
    text,
    /[\u4e00-\u9fa5]{2,14}(?:小区|花园|公寓|大厦|广场|中心|家园|新村|雅苑|景园|名苑|世纪城|国际|华府|首府|湾|院)\s*[A-Za-z0-9一二三四五六七八九十]{1,5}\s*(?:号楼|栋|幢|座|单元|期)[\u4e00-\u9fa50-9A-Za-z\s\-·#号楼栋幢单元层室座]{0,20}/g,
    "address",
    "地址",
    {
      priority: 74,
      transform: v => v.trim(),
    },
  )

  // 11. 兜底：连续 8 位以上的数字（订单号、单号、卡号的一部分……）
  addHits(hits, text, /(?<!\d)\d(?:[ -]?\d){7,}(?!\d)/g, "code", "长数字", {
    priority: 20,
    validate: value => !/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(value),
  })

  return resolveOverlaps(hits.filter(hit => {
    if (hit.kind !== "code" && hit.kind !== "bankCard") return true
    if (!hit.text.includes(" ")) return true
    const prefix = text.slice(0, hit.start)
    if (NUMBER_LABEL_RE.test(prefix)) return true
    if (isYearSequence(hit.text)) return false
    // Do not join the cents of a price or a quoted chart tick to its neighbours.
    return !(/^\d{1,2} /.test(hit.text) && /(?:\d[.．]|['’‘])$/.test(prefix))
  }))
}

/** Higher priority wins; equal priority keeps the earlier, longer hit. */
function resolveOverlaps(hits: RuleHit[]): RuleHit[] {
  const sorted = hits.slice().sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority
    if (a.start !== b.start) return a.start - b.start
    return b.end - b.start - (a.end - a.start)
  })
  const kept: RuleHit[] = []
  for (const hit of sorted) {
    let clash = false
    for (const other of kept) {
      if (hit.start < other.end && other.start < hit.end) {
        clash = true
        break
      }
    }
    if (!clash) kept.push(hit)
  }
  kept.sort((a, b) => a.start - b.start)
  return kept
}
