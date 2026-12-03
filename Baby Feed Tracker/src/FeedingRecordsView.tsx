import {
  ScrollView,
  ScrollViewReader,
  ZStack,
  VStack,
  HStack,
  Text,
  Spacer,
  Divider,
  Grid,
  GridRow,
  Rectangle,
  Image,
  Button,
  NavigationStack,
  useState,
  useEffect,
  type ScrollViewProxy,
} from "scripting"
import type { BabyInfo, FeedEvent } from "./types"

import { useFeedingData } from "./hooks/useFeedingData"
import { SectionCard } from "./components/SectionCard"
import { StatCard } from "./components/StatCard"
import { SegmentedControl } from "./components/SegmentedControl"
import { DayBarButton } from "./components/DayBarButton"
import { EventRow } from "./components/EventRow"
import { EmptyState } from "./components/EmptyState"
import { BottomActionBar } from "./components/BottomActionBar"
import { GlassIconButton } from "./components/GlassActionButton"
import { FeedingConfigView, type EditTarget } from "./FeedingConfigView"
import { isStaleDataError } from "./store"
import { activeDayIndex } from "./daySelection"
import { bowelCount, shortDate, totalDirectMinutes, totalMl, totalSleepMinutes, totalWaterMl, urinationCount, weekday } from "./format"
import { brand, C, R, S, f } from "./theme"
import { getI18n } from "./i18n"

const i18n = getI18n()

type Tab = "overview" | "detail"

function InfoRow(props: { label: string; value: string; caption?: string }) {
  return (
    <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <HStack>
        <Text font={f(14)} foregroundStyle={C.mutedText}>{props.label}</Text>
        <Spacer />
        <Text font={f(14)} bold monospacedDigit foregroundStyle={C.primaryText}>{props.value}</Text>
      </HStack>
      {props.caption ? <Text font={f(10)} foregroundStyle={C.faintText}>{props.caption}</Text> : null}
    </VStack>
  )
}

function SummaryChip(props: { text: string; background: any }) {
  return (
    <Text
      font={f(11)}
      bold
      lineLimit={1}
      multilineTextAlignment="center"
      foregroundStyle={C.secondaryText}
      padding={{ vertical: 6 }}
      frame={{ maxWidth: "infinity" }}
      background={{ style: props.background, shape: { type: "rect", cornerRadius: R.chip } }}
    >
      {props.text}
    </Text>
  )
}

function BabyCard(props: { baby: BabyInfo }) {
  const [expanded, setExpanded] = useState(false)
  const baby = props.baby
  const measurement = (value: number | undefined, unit: string) => value != null && Number.isFinite(value) && value > 0 ? `${value} ${unit}` : i18n.common.notRecorded
  const measuredOn = (date: string | undefined) => date ? i18n.home.measuredOn(date) : undefined

  return (
    <SectionCard spacing={10}>
      <VStack spacing={10} frame={{ maxWidth: "infinity", alignment: "leading" }} contentShape="rect" onTapGesture={() => setExpanded(!expanded)}>
        <HStack>
          <Text font={f(17)} bold foregroundStyle={C.primaryText}>{i18n.home.babyInfo}</Text>
          <Spacer />
          <Text font={f(12)} foregroundStyle={C.mutedText}>{expanded ? i18n.common.collapse : i18n.common.expand}</Text>
          <Image systemName={expanded ? "chevron.up" : "chevron.down"} font={f(12)} foregroundStyle={C.faintText} />
        </HStack>
        <HStack spacing={8}>
          <MiniFact label={i18n.home.birth} value={baby.birthDate} />
          <MiniFact label={i18n.home.length} value={measurement(baby.currentLengthCm, i18n.units.cm)} />
          <MiniFact label={i18n.home.weight} value={measurement(baby.currentWeightKg, i18n.units.kg)} />
        </HStack>
      </VStack>

      {expanded ? (
        <VStack alignment="leading" spacing={10} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <Divider />
          <InfoRow label={i18n.home.birthLength} value={`${baby.birthLengthCm} ${i18n.units.cm}`} />
          <InfoRow label={i18n.home.birthWeight} value={i18n.home.birthWeightValue(baby.birthWeightJin, baby.birthWeightKg)} />
          <InfoRow label={i18n.home.latestLength} value={measurement(baby.currentLengthCm, i18n.units.cm)} caption={measuredOn(baby.currentLengthMeasuredAt)} />
          <InfoRow label={i18n.home.latestWeight} value={measurement(baby.currentWeightKg, i18n.units.kg)} caption={measuredOn(baby.currentWeightMeasuredAt)} />
          <InfoRow label={i18n.home.head} value={measurement(baby.currentHeadCm, i18n.units.cm)} caption={measuredOn(baby.currentHeadMeasuredAt)} />
        </VStack>
      ) : null}
    </SectionCard>
  )
}

function MiniFact(props: { label: string; value: string }) {
  return (
    <VStack alignment="leading" spacing={2} padding={{ horizontal: 10, vertical: 8 }} frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{ style: C.cardAlt, shape: { type: "rect", cornerRadius: R.chip } }}>
      <Text font={f(10)} foregroundStyle={C.faintText}>{props.label}</Text>
      <Text font={f(13)} bold lineLimit={1} foregroundStyle={C.primaryText}>{props.value}</Text>
    </VStack>
  )
}

function Overview(props: {
  data: NonNullable<ReturnType<typeof useFeedingData>["data"]>
  stats: ReturnType<typeof useFeedingData>["stats"]
  todayStats: ReturnType<typeof useFeedingData>["todayStats"]
  records: ReturnType<typeof useFeedingData>["records"]
  totals: number[]
  maxTotal: number
  selectedIndex: number
  onSelect: (index: number) => void
}) {
  return (
    <VStack alignment="leading" spacing={S.gap}>
      <Grid horizontalSpacing={10} verticalSpacing={10} frame={{ maxWidth: "infinity" }}>
        <GridRow>
          <StatCard title={i18n.home.todayMilk} value={props.todayStats.totalMl} unit={i18n.units.ml} caption={i18n.home.captionMilk} color={brand.blue} />
          <StatCard title={i18n.home.todayDirect} value={props.todayStats.directMinutes} unit={i18n.units.minuteFull} caption={i18n.home.captionDirect} color={brand.purple} />
        </GridRow>
        <GridRow>
          <StatCard title={i18n.home.todayBowel} value={props.todayStats.bowel} unit={i18n.units.timesUnit} caption={i18n.home.captionBowel} color={brand.brown} />
          <StatCard title={i18n.home.todayUrine} value={props.todayStats.urination} unit={i18n.units.timesUnit} caption={i18n.home.captionUrine} color={brand.sky} />
        </GridRow>
        <GridRow>
          <StatCard title={i18n.home.totalMilk} value={props.stats.totalAmount} unit={i18n.units.ml} caption={i18n.units.events(props.stats.eventCount)} color={brand.blue} />
          <StatCard title={i18n.home.recordDays} value={props.stats.days} unit={i18n.units.daysUnit} caption={i18n.home.captionDays} color={brand.teal} />
        </GridRow>
      </Grid>

      <BabyCard baby={props.data.baby} />

      <SectionCard title={i18n.home.trendTitle} subtitle={i18n.home.trendSubtitle}>
        <ScrollView axes="horizontal">
          <HStack alignment="bottom" spacing={4} padding={{ bottom: 2 }}>
            {props.records.map((day, index) => (
              <DayBarButton
                key={day.date}
                day={day}
                total={props.totals[index] ?? 0}
                maxTotal={props.maxTotal}
                selected={index === props.selectedIndex}
                onTap={() => props.onSelect(index)}
              />
            ))}
          </HStack>
        </ScrollView>
        <Divider />
        <Text font={f(11)} foregroundStyle={C.faintText}>{i18n.home.trendTotal(props.records.length)}</Text>
      </SectionCard>
    </VStack>
  )
}

function DayScroller(props: { records: ReturnType<typeof useFeedingData>["records"]; totals: number[]; maxTotal: number; selectedIndex: number; onSelect: (index: number) => void }) {
  const targetId = props.records[props.selectedIndex]?.date
  return (
    <ScrollView axes="horizontal">
      <ScrollViewReader>
        {(proxy: ScrollViewProxy) => (
          <DayScrollerContent
            proxy={proxy}
            records={props.records}
            totals={props.totals}
            maxTotal={props.maxTotal}
            selectedIndex={props.selectedIndex}
            onSelect={props.onSelect}
            targetId={targetId}
          />
        )}
      </ScrollViewReader>
    </ScrollView>
  )
}

function DayScrollerContent(props: {
  proxy: ScrollViewProxy
  records: ReturnType<typeof useFeedingData>["records"]
  totals: number[]
  maxTotal: number
  selectedIndex: number
  onSelect: (index: number) => void
  targetId?: string
}) {
  useEffect(() => {
    if (props.targetId) props.proxy.scrollTo(props.targetId, "center")
  }, [props.proxy, props.targetId])

  return (
    <HStack alignment="bottom" spacing={4}>
      {props.records.map((day, index) => (
        <DayBarButton
          key={day.date}
          day={day}
          total={props.totals[index] ?? 0}
          maxTotal={props.maxTotal}
          selected={index === props.selectedIndex}
          onTap={() => props.onSelect(index)}
        />
      ))}
    </HStack>
  )
}

function Detail(props: {
  records: ReturnType<typeof useFeedingData>["records"]
  totals: number[]
  maxTotal: number
  selectedIndex: number
  onSelect: (index: number) => void
  onDelete?: (date: string, id: string) => void
  onEdit?: (date: string, id: string, event: FeedEvent) => void
  deletingId?: string | null
}) {
  const day = props.records[props.selectedIndex]
  if (!day) {
    return <EmptyState systemImage="calendar" title={i18n.detail.emptyTitle} caption={i18n.detail.emptyCaption} />
  }

  return (
    <VStack alignment="leading" spacing={S.gap}>
      <SectionCard padding={8} spacing={0}>
        <DayScroller
          records={props.records}
          totals={props.totals}
          maxTotal={props.maxTotal}
          selectedIndex={props.selectedIndex}
          onSelect={props.onSelect}
        />
      </SectionCard>

      <SectionCard spacing={12}>
        <HStack alignment="top">
          <VStack alignment="leading" spacing={3}>
            <Text font={f(22)} bold foregroundStyle={C.primaryText}>{shortDate(day.date)} {weekday(day.date)}</Text>
            <Text font={f(13)} foregroundStyle={C.mutedText}>{i18n.home.ageDays(day.babyAgeDays)}</Text>
          </VStack>
          <Spacer />
          <VStack alignment="trailing" spacing={3}>
            <Text font={f(20)} bold monospacedDigit foregroundStyle={brand.blue as any}>{totalMl(day)} {i18n.units.ml}</Text>
            <Text font={f(12)} foregroundStyle={C.mutedText}>{i18n.units.records(day.events.length)}</Text>
          </VStack>
        </HStack>

        <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
          <SummaryChip text={i18n.home.summaryMilk(totalMl(day))} background={C.blueChip} />
          <SummaryChip text={i18n.home.summaryDirect(totalDirectMinutes(day))} background={C.purpleChip} />
          <SummaryChip text={i18n.home.summaryPee(urinationCount(day))} background={C.skyChip} />
          <SummaryChip text={i18n.home.summaryPoop(bowelCount(day))} background={C.orangeChip} />
        </HStack>

        {totalSleepMinutes(day) > 0 || totalWaterMl(day) > 0 ? (
          <HStack spacing={6} frame={{ maxWidth: "infinity" }}>
            {totalSleepMinutes(day) > 0 ? <SummaryChip text={i18n.home.summarySleep(totalSleepMinutes(day))} background={C.purpleChip} /> : null}
            {totalWaterMl(day) > 0 ? <SummaryChip text={i18n.home.summaryWater(totalWaterMl(day))} background={C.skyChip} /> : null}
          </HStack>
        ) : null}

        {day.note ? (
          <Text font={f(13)} foregroundStyle="#F97316" padding={10} frame={{ maxWidth: "infinity", alignment: "leading" }}
            background={{ style: C.orangeChip, shape: { type: "rect", cornerRadius: R.chip } }}>
            {day.note}
          </Text>
        ) : null}

        <Divider />

        {day.events.length === 0 ? (
          <EmptyState systemImage="drop" title={i18n.detail.noRecordTitle} caption={i18n.detail.noRecordCaption} />
        ) : (
          <VStack alignment="leading" spacing={4}>
            {day.events.map((event, index) => (
              <EventRow
                key={event.id ?? `${day.date}-${index}`}
                event={event}
                onTap={props.onEdit ? () => props.onEdit?.(day.date, event.id ?? "", event) : undefined}
                onDelete={props.onDelete ? () => props.onDelete?.(day.date, event.id ?? "") : undefined}
                deleting={props.deletingId != null && props.deletingId === event.id}
              />
            ))}
          </VStack>
        )}
      </SectionCard>
    </VStack>
  )
}

export default function FeedingRecordsView(props: { refreshKey?: number; onAdd?: () => void; onChanged?: () => void; initialTab?: Tab } = {}) {
  const { data, loadError, isSyncing, records, totals, maxTotal, stats, todayStats, defaultIndex, refresh, removeEvent } = useFeedingData(props.refreshKey ?? 0)
  const [tab, setTab] = useState<Tab>(props.initialTab ?? "detail")
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null)
  // 弹层里的表单不会被系统重建：每次打开换 key，避免复用上一次的时间与数据快照
  const [editSeq, setEditSeq] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const activeIndex = activeDayIndex(records, selectedDate, defaultIndex)
  const selectDay = (index: number) => setSelectedDate(records[index]?.date ?? null)
  const canMutate = !loadError && !isSyncing

  function handleEditSaved(date?: string) {
    if (date) setSelectedDate(date)
    setEditTarget(null)
    props.onChanged?.()
  }

  async function handleDeleteEvent(date: string, id: string) {
    if (!id) return
    // 同时只允许一个删除在途：两个删除都基于同一份快照，先后写入会互相覆盖
    if (deletingId != null) return
    const confirmed = await Dialog.confirm({
      title: i18n.common.deleteTitle,
      message: i18n.common.deleteMessage,
      confirmLabel: i18n.common.delete,
      cancelLabel: i18n.common.cancel,
    })
    if (!confirmed) return
    setDeletingId(id)
    try {
      const day = records.find(item => item.date === date)
      const deleted = await removeEvent(date, id)
      if (deleted && day?.events.length === 1 && !day.note?.trim()) {
        setSelectedDate(current => current === date ? null : current)
      }
    } catch (error) {
      console.error("删除记录失败", error)
      if (isStaleDataError(error)) {
        setToast(i18n.common.refreshNeeded)
        await refresh()
      } else {
        setToast(i18n.common.saveFailed)
      }
    } finally {
      setDeletingId(null)
    }
  }

  const addButton = (
    <BottomActionBar>
      <GlassIconButton
        systemImage="plus"
        label={i18n.app.addRecord}
        tint={brand.accent}
        size={64}
        action={() => props.onAdd?.()}
      />
    </BottomActionBar>
  )

  const tabBar = (
    <VStack
      spacing={0}
      padding={{ horizontal: S.page, top: 8, bottom: 8 }}
      frame={{ maxWidth: "infinity" }}
      background={{ style: "barMaterial" } as any}
    >
      <SegmentedControl
        items={[
          { id: "overview", title: i18n.tabs.overview },
          { id: "detail", title: i18n.tabs.detail },
        ]}
        selected={tab}
        onSelected={id => setTab(id === "overview" ? "overview" : "detail")}
      />
    </VStack>
  )

  if (!data) {
    return (
      <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={C.page}>
        <Rectangle fill={C.page} ignoresSafeArea />
        <ScrollView
          background={C.page}
          scrollContentBackground="hidden"
          navigationContainerBackground={C.page}
          safeAreaInset={{ bottom: { spacing: 0, content: addButton } }}
        >
          <VStack padding={S.page} frame={{ maxWidth: "infinity", minHeight: 480 }} background={C.page}>
            {loadError && !isSyncing ? (
              <VStack spacing={8}>
                <EmptyState systemImage="icloud.slash" title={i18n.app.syncFailed} caption={i18n.app.syncingHint} />
                <Button title={i18n.common.retry} action={refresh} />
              </VStack>
            ) : <EmptyState systemImage="icloud.fill" title={i18n.app.syncing} caption={i18n.app.syncingHint} />}
          </VStack>
        </ScrollView>
      </ZStack>
    )
  }

  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={C.page}>
      <Rectangle fill={C.page} ignoresSafeArea />
      <ScrollView
        background={C.page}
        scrollContentBackground="hidden"
        navigationContainerBackground={C.page}
        safeAreaInset={{ top: { spacing: 0, content: tabBar }, bottom: { spacing: 0, content: addButton } }}
        refreshable={refresh}
        toast={{
          isPresented: toast != null,
          onChanged: value => { if (!value) setToast(null) },
          message: toast ?? "",
          position: "top",
          duration: 2,
        }}
        sheet={[
          {
            isPresented: editTarget != null,
            onChanged: presented => { if (!presented) setEditTarget(null) },
            content: editTarget ? (
              <NavigationStack interactiveDismissDisabled>
                <VStack
                  frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
                  navigationTitle={i18n.edit.title}
                  navigationBarTitleDisplayMode="inline"
                >
                  <FeedingConfigView
                    key={`${editTarget.date}-${editTarget.id}-${editSeq}`}
                    editing={editTarget}
                    onSaved={date => handleEditSaved(date)}
                    onCancel={() => setEditTarget(null)}
                  />
                </VStack>
              </NavigationStack>
            ) : <VStack />,
          },
        ]}
      >
        <VStack alignment="leading" spacing={S.gap} padding={S.page} background={C.page} frame={{ maxWidth: "infinity", alignment: "topLeading" }}>
        {loadError ? (
          <SectionCard><Text font={f(13)} foregroundStyle={C.primaryText}>{i18n.app.showingCached}</Text>
            <Button title={i18n.common.retry} action={refresh} disabled={isSyncing} />
          </SectionCard>
        ) : null}
        {tab === "overview" ? (
          <Overview
            data={data}
            stats={stats}
            todayStats={todayStats}
            records={records}
            totals={totals}
            maxTotal={maxTotal}
            selectedIndex={activeIndex}
            onSelect={index => { selectDay(index); setTab("detail") }}
          />
        ) : (
          <Detail
            records={records}
            totals={totals}
            maxTotal={maxTotal}
            selectedIndex={activeIndex}
            onSelect={selectDay}
            onDelete={canMutate ? handleDeleteEvent : undefined}
            onEdit={canMutate ? (date, id, event) => { if (id) { setEditSeq(seq => seq + 1); setEditTarget({ date, id, event }) } } : undefined}
            deletingId={deletingId}
          />
        )}

      </VStack>
      </ScrollView>
    </ZStack>
  )
}
