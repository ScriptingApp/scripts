/**
 * 「添加记录」表单的上次设置。
 * 大部分记录是重复的（同类型、同奶量），所以把最后一次用的值持久化到 Storage。
 */
export type AddDraft = {
  addType: string
  breastMilkUnit: "ml" | "minutes"
  /** 记过的 ml 值，按类型分开（母乳 / 奶粉） */
  amounts: Record<string, number>
  /** 亲喂分钟数 */
  durationMinutes: number
  supplementName: string
}

const STORAGE_KEY = "feeding.addDraft.v1"

export const emptyAddDraft: AddDraft = {
  addType: "breast_milk",
  breastMilkUnit: "ml",
  amounts: {},
  durationMinutes: 20,
  supplementName: "AD",
}

export function readAddDraft(): AddDraft {
  try {
    const value = Storage.get<Partial<AddDraft>>(STORAGE_KEY)
    if (!value || typeof value !== "object") return { ...emptyAddDraft }
    return {
      addType: typeof value.addType === "string" ? value.addType : emptyAddDraft.addType,
      breastMilkUnit: value.breastMilkUnit === "minutes" ? "minutes" : "ml",
      amounts: value.amounts && typeof value.amounts === "object" ? value.amounts : {},
      durationMinutes: typeof value.durationMinutes === "number" ? value.durationMinutes : emptyAddDraft.durationMinutes,
      supplementName: typeof value.supplementName === "string" && value.supplementName.trim()
        ? value.supplementName
        : emptyAddDraft.supplementName,
    }
  } catch (error) {
    console.error("读取上次添加设置失败", error)
    return { ...emptyAddDraft }
  }
}

export function writeAddDraft(draft: AddDraft) {
  try {
    Storage.set(STORAGE_KEY, draft)
  } catch (error) {
    console.error("保存上次添加设置失败", error)
  }
}
