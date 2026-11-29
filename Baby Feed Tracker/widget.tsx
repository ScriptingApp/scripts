import { Widget } from "scripting"
import { emptyData, loadFeedingData } from "./src/store"
import { FeedingWidget } from "./src/widget/WidgetView"
import { buildWidgetModel, buildWidgetModelFromSnapshot } from "./src/widget/model"
import { buildWidgetSnapshot, readWidgetSnapshot, writeWidgetSnapshot, type WidgetSnapshot } from "./src/widget/snapshot"

/** 让系统在 5 分钟后再跑一次（实际间隔仍由 WidgetKit 决定）。 */
const RELOAD_AFTER_MS = 5 * 60 * 1000
/** 等云端的最长时间：超时就先用快照渲染，不让小组件空着。 */
const CLOUD_WAIT_MS = 4000
/** 首次（没有快照）允许等久一点。 */
const FIRST_LOAD_WAIT_MS = 10000

function present(node: any) {
  Widget.present(node, {
    reloadPolicy: { policy: "after", date: new Date(Date.now() + RELOAD_AFTER_MS) },
  })
}

/** 给异步任务加超时，失败/超时都返回 null，调用方回退到快照。 */
function withTimeout(task: Promise<any>, ms: number): Promise<any | null> {
  return new Promise(resolve => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve(null)
    }, ms)
    task
      .then(value => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      })
      .catch(error => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        console.error("小组件读取云端失败", error)
        resolve(null)
      })
  })
}

/**
 * 已经渲染了快照，再核对一次云端：只有内容指纹变了才落盘并重载，
 * 避免「每次保存时间戳都变」导致无意义的 reloadAll 把刷新配额耗光。
 */
async function verifyCloud(snapshot: WidgetSnapshot) {
  const data = await withTimeout(loadFeedingData({ force: true, strict: true }), CLOUD_WAIT_MS)
  if (!data) return
  const next = buildWidgetSnapshot(data)
  if (next.signature === snapshot.signature) {
    // 内容一致，只把保存时间推新，下次刷新就不必再等网络
    writeWidgetSnapshot(data)
    return
  }
  writeWidgetSnapshot(data)
  try {
    Widget.reloadAll()
  } catch (error) {
    console.error("重载小组件失败", error)
  }
}

async function run() {
  const snapshot = readWidgetSnapshot()

  // 有（当天的）快照：先毫秒级渲染，再核对云端，保证看到的是最新数据。
  if (snapshot) {
    present(<FeedingWidget model={buildWidgetModelFromSnapshot(snapshot)} />)
    await verifyCloud(snapshot)
    return
  }

  // 无快照 / 跨天失效：等云端，拿到再渲染。
  const data = await withTimeout(loadFeedingData({ force: true, strict: true }), FIRST_LOAD_WAIT_MS)
  if (data) {
    writeWidgetSnapshot(data)
    present(<FeedingWidget model={buildWidgetModel(data)} />)
    return
  }

  present(<FeedingWidget model={buildWidgetModel(emptyData(), Date.now(), "sync-error")} />)
}

run()
