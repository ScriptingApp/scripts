import { entryKey, type Order } from "../catalog";
import { ActivityLine } from "../CatalogView";
import {
  Button,
  HStack,
  Image,
  LazyHStack,
  ScrollView,
  Spacer,
  Text,
  VStack,
  type Color,
} from "scripting";

import { t, type Lang } from "../i18n";
import { isMac } from "../platform";
import {
  displayName as registryDisplayName,
  displaySummary as registryDisplaySummary,
  iconColor as registryIconColor,
  iconSymbol as registryIconSymbol,
  type RegistryEntry,
} from "../registry";
import { TrustBadge } from "../components";
import { gridPadding, homeRowContentHeight, rowVerticalPadding } from "./gridWindow";
import {
  featuredTintGradient,
  glassSurface,
  roundedShape,
  scriptTintGradient,
} from "../theme";

const rowSurface = isMac && glassSurface(16, false, "clear");
const summarySurface = isMac && glassSurface(18, false, "clear");
const featureSurface = isMac && glassSurface(22, false, "clear");

type MacCardProps = {
  entry: RegistryEntry;
  lang: Lang;
  onOpen: (entry: RegistryEntry) => void;
};

const featureFrame = { width: 360, height: 292, alignment: "leading" } as const;
const homeRowLayout = {
  textFrame: {
    maxWidth: "infinity",
    minHeight: homeRowContentHeight,
    maxHeight: homeRowContentHeight,
    alignment: "topLeading",
  },
  summaryLines: { max: 2, reservesSpace: true },
  badgeFrame: { width: 28, height: homeRowContentHeight },
} as const;
const standaloneRowLayout = {
  textFrame: { maxWidth: "infinity", alignment: "leading" },
  summaryLines: 2,
  badgeFrame: { width: 28, height: 58 },
} as const;

function MacIconTile(props: { entry: RegistryEntry; size: number }) {
  const radius = Math.round(props.size * 0.26);
  return (
    <Image
      systemName={registryIconSymbol(props.entry)}
      font={Math.round(props.size * 0.42)}
      foregroundStyle="white"
      frame={{ width: props.size, height: props.size }}
      background={{
        style: registryIconColor(props.entry) as Color,
        shape: roundedShape(radius),
      }}
    />
  );
}

export function MacOverviewCard(props: {
  total: number;
  official: number;
  community: number;
}) {
  const metrics = [
    [t("statsAll"), props.total],
    [t("statsOfficial"), props.official],
    [t("statsThirdParty"), props.community],
  ] as const;
  return (
    <VStack
      alignment="leading"
      spacing={16}
      padding={22}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      {...featureSurface}
    >
      <VStack alignment="leading" spacing={5}>
        <Text font="title2" fontWeight="bold">
          {t("heroHeadline")}
        </Text>
        <Text font="subheadline" foregroundStyle="secondaryLabel">
          {t("heroSubtitle", { count: props.total })}
        </Text>
      </VStack>
      <HStack spacing={0}>
        {metrics.map(([label, value]) => (
          <VStack
            key={label}
            alignment="leading"
            spacing={3}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <Text font="caption" foregroundStyle="secondaryLabel">
              {label}
            </Text>
            <Text font="title2" fontWeight="bold">
              {String(value)}
            </Text>
          </VStack>
        ))}
      </HStack>
    </VStack>
  );
}

export function MacSummaryCard(props: {
  title: string;
  subtitle: string;
  count: number;
  symbol: string;
  tint: string;
}) {
  return (
    <VStack
      alignment="leading"
      spacing={12}
      padding={18}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      {...summarySurface}
    >
      <HStack spacing={10} alignment="top">
        <Image
          systemName={props.symbol}
          font={20}
          foregroundStyle={props.tint as unknown as Color}
        />
        <VStack
          alignment="leading"
          spacing={4}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          <Text
            font="title3"
            fontWeight="bold"
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            multilineTextAlignment="leading"
          >
            {props.title}
          </Text>
          <Text
            font="subheadline"
            foregroundStyle="secondaryLabel"
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            multilineTextAlignment="leading"
          >
            {props.subtitle}
          </Text>
        </VStack>
        <Text
          font="caption"
          fontWeight="semibold"
          foregroundStyle={props.tint as unknown as Color}
          padding={{ horizontal: 8, vertical: 4 }}
          background={{
            style: "rgba(255,255,255,0.12)" as unknown as Color,
            shape: "capsule",
          }}
        >
          {String(props.count)}
        </Text>
      </HStack>
    </VStack>
  );
}

function MacFeatureCard(props: MacCardProps) {
  const name = registryDisplayName(props.entry, props.lang);
  const summary = registryDisplaySummary(props.entry, props.lang);
  const capabilities = props.entry.capabilities || [];
  const permissions = props.entry.permissions || [];
  return (
    <Button
      action={() => props.onOpen(props.entry)}
      buttonStyle="plain"
      frame={featureFrame}
      fixedSize={{ horizontal: true, vertical: false }}
      contentShape="rect"
      accessibilityLabel={name}
    >
      <VStack
        alignment="leading"
        spacing={11}
        padding={18}
        frame={featureFrame}
        {...featureSurface}
        background={{
          style: featuredTintGradient(registryIconColor(props.entry), 0.82),
          shape: roundedShape(22),
        }}
        clipShape={roundedShape(22)}
      >
        <HStack spacing={12} alignment="top">
          <MacIconTile entry={props.entry} size={64} />
          <VStack
            alignment="leading"
            spacing={4}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <Text font="title3" fontWeight="bold" lineLimit={2}>
              {name}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {props.entry.author?.name ?? t("communityFallback")}
            </Text>
          </VStack>
          <TrustBadge trust={props.entry.trust || "unverified"} compact />
        </HStack>
        {summary ? (
          <Text
            font="body"
            foregroundStyle="secondaryLabel"
            lineLimit={4}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            {summary}
          </Text>
        ) : null}
        {capabilities.length > 0 ? (
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
            {t("capabilities") + " · " + capabilities.join(" · ")}
          </Text>
        ) : null}
        {permissions.length > 0 ? (
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
            {t("permissions") + " · " + permissions.join(" · ")}
          </Text>
        ) : null}
        <Spacer />
        <HStack spacing={10} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          {props.entry.version && props.entry.versionSource !== "fallback" ? (
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {"v" + props.entry.version}
            </Text>
          ) : null}
          {typeof props.entry.repoStars === "number" ? (
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {"★ " + String(props.entry.repoStars)}
            </Text>
          ) : null}
          <Text font="caption" foregroundStyle="label" fontWeight="semibold">
            {t("details")}
          </Text>
        </HStack>
      </VStack>
    </Button>
  );
}

export function MacScriptRow(props: MacCardProps & { homeTab: boolean; order: Order }) {
  const layout = props.homeTab ? homeRowLayout : standaloneRowLayout;
  const name = registryDisplayName(props.entry, props.lang);
  const summary = registryDisplaySummary(props.entry, props.lang);
  return (
    <Button
      action={() => props.onOpen(props.entry)}
      buttonStyle="plain"
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      contentShape="rect"
      {...rowSurface}
      background={{
        style: scriptTintGradient(registryIconColor(props.entry), 0.78),
        shape: roundedShape(16),
      }}
      clipShape={roundedShape(16)}
      accessibilityLabel={name}
    >
      <HStack
        spacing={12}
        padding={{ horizontal: 14, vertical: rowVerticalPadding }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        contentShape="rect"
      >
        <MacIconTile entry={props.entry} size={52} />
        <VStack alignment="leading" spacing={4} frame={layout.textFrame}>
          <Text font="body" fontWeight="semibold" lineLimit={1}>
            {name}
          </Text>
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={layout.summaryLines}>
            {summary || props.entry.author?.name || t("communityFallback")}
          </Text>
          <ActivityLine entry={props.entry} order={props.order} />
        </VStack>
        <VStack alignment="trailing" spacing={8} frame={layout.badgeFrame}>
          <TrustBadge trust={props.entry.trust || "unverified"} compact />
          <Spacer />
          <Image systemName="chevron.right" font={12} foregroundStyle="tertiaryLabel" />
        </VStack>
      </HStack>
    </Button>
  );
}

export function MacFeaturedScroller(props: {
  entries: RegistryEntry[];
  lang: Lang;
  onOpen: (entry: RegistryEntry) => void;
}) {
  // Keep the first and last cards inset while scrolling across the full width.
  return (
    <ScrollView
      axes="horizontal"
      scrollIndicator="hidden"
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      padding={{ horizontal: -gridPadding }}
    >
      <LazyHStack spacing={14} padding={{ horizontal: gridPadding + 2 }}>
        {props.entries.map((entry) => (
          <MacFeatureCard
            key={entryKey(entry)}
            entry={entry}
            lang={props.lang}
            onOpen={props.onOpen}
          />
        ))}
      </LazyHStack>
    </ScrollView>
  );
}
