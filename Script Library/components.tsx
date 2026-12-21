import {
  Button,
  Divider,
  EmptyView,
  FlowLayout,
  HStack,
  Image,
  LabeledContent,
  List,
  Menu,
  NavigationStack,
  RoundedRectangle,
  Rectangle,
  ScrollView,
  Section,
  Script,
  Spacer,
  Text,
  VStack,
  ZStack,
  useMemo,
  useState,
  type Color,
  type DynamicShapeStyle,
} from "scripting";

import { openExternalUrl } from "./actions";
import { useInstallLinks } from "./useInstallLinks";
import type { InstallMethod } from "./releases";
import { capabilityInfo, permissionInfo } from "./labels";
import {
  displayName,
  displaySummary,
  iconColor,
  iconSymbol,
  type RegistryEntry,
} from "./registry";
import {
  formatDateTime,
  formatSize,
  t,
  trustTone,
  type Lang,
  type StringKey,
} from "./i18n";
import type { AppSettings, LanguagePreference } from "./settings";
import {
  BLUE_CHIP_BACKGROUND,
  ORANGE_CHIP_BACKGROUND,
  PAGE_BACKGROUND,
  primaryButtonTint,
  primaryButtonStyle,
  secondaryButtonStyle,
  glassSurface,
  roundedShape,
} from "./theme";
import { isMac } from "./platform";

const LABEL_COLOR = "secondaryLabel" as unknown as Color;
const BLUE = "systemBlue" as unknown as Color;
const ORANGE = "systemOrange" as unknown as Color;

export function TrustBadge(props: { trust: string; compact?: boolean }) {
  const tone = trustTone(props.trust);
  const color = tone.color as unknown as Color;
  const background = tone.background as unknown as DynamicShapeStyle;
  const compact = props.compact === true;
  return (
    <HStack
      spacing={compact ? 0 : 3}
      padding={compact ? 5 : { horizontal: 7, vertical: 3 }}
      background={{ style: background, shape: "capsule" }}
      accessibilityLabel={t(tone.labelKey)}
    >
      <Image
        systemName={tone.symbol}
        font={compact ? 10 : 9}
        foregroundStyle={color}
      />
      {!compact ? (
        <Text
          font="caption2"
          fontWeight="semibold"
          foregroundStyle={color}
          lineLimit={1}
        >
          {t(tone.labelKey)}
        </Text>
      ) : null}
    </HStack>
  );
}

function IconTile(props: {
  entry: RegistryEntry;
  size: number;
  radius: number;
  symbolSize: number;
}) {
  const tint = iconColor(props.entry) as unknown as Color;
  return (
    <HStack
      alignment="center"
      spacing={0}
      frame={{ width: props.size, height: props.size }}
      background={{ style: tint, shape: roundedShape(props.radius) }}
      clipShape={roundedShape(props.radius)}
    >
      <Image
        systemName={iconSymbol(props.entry)}
        font={props.symbolSize}
        foregroundStyle="white"
      />
    </HStack>
  );
}

const INSTALL_BADGES = {
  checking: { symbol: "hourglass", label: "installChecking" },
  release: { symbol: "tag.fill", label: "installRelease" },
  directory: { symbol: "folder.fill", label: "installDirectory" },
  package: { symbol: "shippingbox.fill", label: "installPackage" },
} as const;

function InstallMethodBadge({ method }: { method: InstallMethod }) {
  const { symbol, label } = INSTALL_BADGES[method];
  const release = method === "release";
  return (
    <HStack
      spacing={4}
      padding={{ horizontal: 7, vertical: 3 }}
      foregroundStyle={release ? "systemBlue" : "secondaryLabel"}
      background={{
        style: release ? BLUE_CHIP_BACKGROUND : "tertiarySystemFill",
        shape: "capsule",
      }}
    >
      <Image systemName={symbol} font={10} accessibilityHidden />
      <Text font="caption2" fontWeight="semibold">{t(label)}</Text>
    </HStack>
  );
}

function InfoRow(props: {
  icon?: string;
  label: string;
  installMethod?: InstallMethod;
  value: string;
  monospaced?: boolean;
  padded?: boolean;
  valueAlignment?: "leading" | "trailing";
}) {
  if (!props.value) return null;
  const valueAlignment = props.valueAlignment ?? "trailing";
  const label = (
    <HStack spacing={8}>
      {props.icon ? (
        <Image
          systemName={props.icon}
          font={13}
          foregroundStyle={LABEL_COLOR}
          frame={{ width: 20 }}
        />
      ) : null}
      <Text foregroundStyle={LABEL_COLOR}>{props.label}</Text>
      {props.installMethod ? <InstallMethodBadge method={props.installMethod} /> : null}
    </HStack>
  );

  if (valueAlignment === "leading") {
    return (
      <VStack
        alignment="leading"
        spacing={6}
        padding={props.padded === false ? undefined : { vertical: 8 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >
        {label}
        <Text
          font={props.monospaced ? "caption" : "body"}
          monospaced={props.monospaced}
          multilineTextAlignment="leading"
          lineLimit={3}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
          textSelection
        >
          {props.value}
        </Text>
      </VStack>
    );
  }

  return (
    <LabeledContent
      label={label}
      padding={props.padded === false ? undefined : { vertical: 8 }}
    >
      <Text
        font={props.monospaced ? "caption" : "body"}
        monospaced={props.monospaced}
        multilineTextAlignment={valueAlignment}
        lineLimit={props.monospaced ? 1 : 3}
        truncationMode={props.monospaced ? "middle" : undefined}
        frame={{ maxWidth: "infinity", alignment: valueAlignment }}
        textSelection
      >
        {props.value}
      </Text>
    </LabeledContent>
  );
}

export function TagChip(props: {
  symbol: string;
  label: string;
  tone: "blue" | "orange";
}) {
  const orange = props.tone === "orange";
  const color = orange ? ORANGE : BLUE;
  const background = orange ? ORANGE_CHIP_BACKGROUND : BLUE_CHIP_BACKGROUND;
  return (
    <HStack
      spacing={4}
      padding={{ horizontal: 8, vertical: 5 }}
      background={{ style: background, shape: "capsule" }}
    >
      <Image systemName={props.symbol} font={10} foregroundStyle={color} />
      <Text font="caption2" fontWeight="medium" foregroundStyle={color}>
        {props.label}
      </Text>
    </HStack>
  );
}

function SecondaryAction(props: {
  symbol: string;
  label: string;
  tint: string;
  action: () => void;
}) {
  return (
    <Button
      title={props.label}
      systemImage={props.symbol}
      action={props.action}
      buttonStyle={secondaryButtonStyle}
      tint={props.tint as unknown as Color}
      controlSize="regular"
      frame={{ maxWidth: "infinity" }}
    />
  );
}

function DetailHero(props: {
  entry: RegistryEntry;
  lang: Lang;
  author: string;
  onInstall: () => void;
  showInstall: boolean;
}) {
  const trust = props.entry.trust || "unverified";
  return (
    <VStack
      alignment="leading"
      spacing={18}
      padding={{ horizontal: 4, vertical: 12 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
      listRowSeparator="hidden"
      listRowBackground={<EmptyView />}
    >
      <HStack spacing={16} alignment="center">
        <IconTile entry={props.entry} size={92} radius={22} symbolSize={40} />
        <VStack
          alignment="leading"
          spacing={7}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          <Text font="title2" fontWeight="bold" lineLimit={3}>
            {displayName(props.entry, props.lang)}
          </Text>
          {props.author ? (
            <Text
              font="subheadline"
              foregroundStyle={LABEL_COLOR}
              lineLimit={2}
            >
              {props.author}
            </Text>
          ) : null}
          <HStack spacing={7}>
            <TrustBadge trust={trust} />
            {props.entry.version ? (
              <Text font="caption" foregroundStyle={LABEL_COLOR}>
                {"v" + props.entry.version}
              </Text>
            ) : null}
          </HStack>
        </VStack>
        {props.showInstall ? (
          <VStack
            alignment="center"
            frame={{ width: 48, height: 48, alignment: "center" }}
            fixedSize={{ horizontal: true, vertical: true }}
            layoutPriority={2}
          >
            <DetailHeroInstallButton action={props.onInstall} />
          </VStack>
        ) : null}
      </HStack>
    </VStack>
  );
}

function DetailHeroInstallButton(props: { action: () => void }) {
  return (
    <Button
      title={t("install")}
      systemImage="icloud.and.arrow.down.fill"
      labelStyle="iconOnly"
      action={props.action}
      buttonStyle={primaryButtonStyle}
      buttonBorderShape="circle"
      tint={primaryButtonTint}
      controlSize="regular"
      padding={0}
      frame={{ width: 48, height: 48, alignment: "center" }}
      fixedSize={{ horizontal: true, vertical: true }}
      accessibilityLabel={t("install")}
    />
  );
}

function StickyInstallButton(props: { action: () => void }) {
  return (
    <Button
      title={t("install")}
      systemImage="icloud.and.arrow.down.fill"
      labelStyle="iconOnly"
      action={props.action}
      buttonStyle={primaryButtonStyle}
      buttonBorderShape="circle"
      tint={primaryButtonTint}
      controlSize="small"
      padding={0}
      frame={{ width: 40, height: 40, alignment: "center" }}
      fixedSize={{ horizontal: true, vertical: true }}
      accessibilityLabel={t("install")}
    />
  );
}

function TrustCallout(props: { entry: RegistryEntry }) {
  const tone = trustTone(props.entry.trust || "unverified");
  const color = tone.color as unknown as Color;
  return (
    <HStack
      spacing={9}
      padding={{ horizontal: 4, vertical: 5 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
    >
      <Image systemName={tone.symbol} font={15} foregroundStyle={color} />
      <Text
        font="subheadline"
        foregroundStyle={color}
        lineSpacing={1}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >
        {t(tone.noteKey)}
      </Text>
    </HStack>
  );
}

function DetailSectionHeader(props: { title: string }) {
  return (
    <Text font="title3" fontWeight="semibold" padding={{ horizontal: 20 }}>
      {props.title}
    </Text>
  );
}

function MacDetailActionLabel(props: { symbol: string; label: string }) {
  return (
    <HStack
      spacing={8}
      frame={{ maxWidth: "infinity", alignment: "center" }}
      contentShape="rect"
    >
      <Image systemName={props.symbol} font="body" foregroundStyle="systemBlue" />
      <Text font="body" foregroundStyle="systemBlue" lineLimit={1}>
        {props.label}
      </Text>
    </HStack>
  );
}

function MacDetailActionButton(props: {
  symbol: string;
  label: string;
  action: () => void;
}) {
  return (
    <Button
      action={props.action}
      buttonStyle="plain"
      frame={{ width: 220, height: 40, alignment: "center" }}
      contentShape="capsule"
      {...glassSurface(20, false)}
    >
      <MacDetailActionLabel symbol={props.symbol} label={props.label} />
    </Button>
  );
}

function IOSScriptDetail(props: {
  entry: RegistryEntry;
  lang: Lang;
}) {
  const entry = props.entry;
  const lang = props.lang;
  const name = displayName(entry, lang);
  const summary = displaySummary(entry, lang);
  const { resource, scheme, method, copied, copyScheme, copyResource, install } =
    useInstallLinks(entry);
  const source = useMemo(() => {
    if (entry.sourceUrl) return entry.sourceUrl;
    if (entry.repo) return "https://github.com/" + entry.repo;
    return null;
  }, [entry.slug]);
  const [showStickyInstall, setShowStickyInstall] = useState(false);

  const authorParts: string[] = [];
  if (entry.author?.name) authorParts.push(entry.author.name);
  if (entry.author?.github) authorParts.push("@" + entry.author.github);
  const author = authorParts.join(" · ");
  const capabilities = entry.capabilities || [];
  const permissions = entry.permissions || [];
  const size = entry.package ? formatSize(entry.package.size) : "";

  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <Rectangle
        fill={PAGE_BACKGROUND}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        ignoresSafeArea={{ regions: "container", edges: "all" }}
      />
      <List
      navigationTitle={name}
      navigationBarTitleDisplayMode="inline"
      scrollContentBackground="hidden"
      background={PAGE_BACKGROUND}
      toolbarBackground={{
        style: PAGE_BACKGROUND,
        bars: ["navigationBar"],
      }}
      toolbarBackgroundVisibility={{
        visibility: "visible",
        bars: ["navigationBar"],
      }}
      onScrollGeometryChange={{
        of: "contentOffset.y",
        onChanged: (_oldY, newY) => {
          // List content has a small native top offset even before the user
          // scrolls. Wait until the first real scroll distance before moving
          // the install action into the navigation bar.
          const next = newY > 40;
          setShowStickyInstall((previous) =>
            previous === next ? previous : next,
          );
        },
      }}
      toolbar={showStickyInstall ? {
        topBarTrailing: <StickyInstallButton action={install} />,
      } : undefined}
      listStyle="plain"
      contentMargins={{
        edges: "horizontal",
        insets: 20,
        placement: "scrollContent",
      }}
      listSectionSpacing={18}
    >
      <Section
        listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
        listRowSeparator="hidden"
        listRowBackground={<EmptyView />}
      >
        <DetailHero
          entry={entry}
          lang={lang}
          author={author}
          onInstall={install}
          showInstall={!showStickyInstall}
        />
      </Section>

      <Section
        listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
        listRowSeparator="hidden"
        listRowBackground={<EmptyView />}
      >
        <TrustCallout entry={entry} />
      </Section>

      {summary ? (
        <Section
          header={<DetailSectionHeader title={t("descriptionSection")} />}
          listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
          listRowSeparator="hidden"
          listRowBackground={<EmptyView />}
        >
          <Text
            font="body"
            foregroundStyle="label"
            lineSpacing={2}
            listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
            padding={{ horizontal: 2, vertical: 2 }}
            textSelection
          >
            {summary}
          </Text>
        </Section>
      ) : null}

      <Section
        header={<DetailSectionHeader title={t("metadataSection")} />}
        listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
        listRowSeparator="hidden"
        listRowBackground={<EmptyView />}
      >
        <VStack
          alignment="leading"
          spacing={0}
          padding={{ horizontal: 14, vertical: 4 }}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
          {...glassSurface(18)}
        >
          {author ? (
            <InfoRow icon="person.fill" label={t("author")} value={author} />
          ) : null}
          {author ? <Divider /> : null}
          <InfoRow
            icon="tag.fill"
            label={t("version")}
            value={entry.version || "—"}
          />
          <Divider />
          <InfoRow
            icon="number"
            label={t("slug")}
            value={entry.slug}
            monospaced
          />
          {entry.repo ? <Divider /> : null}
          {entry.repo ? (
            <InfoRow
              icon="chevron.left.forwardslash.chevron.right"
              label={t("repository")}
              value={entry.repo}
              monospaced
            />
          ) : null}
          {typeof entry.repoStars === "number" ? <Divider /> : null}
          {typeof entry.repoStars === "number" ? (
            <InfoRow
              icon="star.fill"
              label={t("stars")}
              value={String(entry.repoStars)}
            />
          ) : null}
          {entry.license ? <Divider /> : null}
          {entry.license ? (
            <InfoRow
              icon="doc.text.fill"
              label={t("license")}
              value={entry.license}
            />
          ) : null}
          {size ? <Divider /> : null}
          {size ? (
            <InfoRow
              icon="shippingbox.fill"
              label={t("packageSize")}
              value={size}
            />
          ) : null}
          {entry.updatedAt ? <Divider /> : null}
          {entry.updatedAt ? (
            <InfoRow
              icon="clock.fill"
              label={t("updated")}
              value={formatDateTime(entry.updatedAt)}
            />
          ) : null}
        </VStack>
      </Section>

      {capabilities.length > 0 ? (
        <Section
          header={<DetailSectionHeader title={t("capabilities")} />}
          listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
          listRowSeparator="hidden"
          listRowBackground={<EmptyView />}
        >
          <VStack
            alignment="leading"
            padding={14}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            {...glassSurface(18)}
          >
            <FlowLayout spacing={8}>
              {capabilities.map(function (capability) {
                const info = capabilityInfo(capability, lang);
                return (
                  <TagChip
                    key={capability}
                    symbol={info.symbol}
                    label={info.label}
                    tone="blue"
                  />
                );
              })}
            </FlowLayout>
          </VStack>
        </Section>
      ) : null}

      {permissions.length > 0 ? (
        <Section
          header={<DetailSectionHeader title={t("permissions")} />}
          listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
          listRowSeparator="hidden"
          listRowBackground={<EmptyView />}
        >
          <VStack
            alignment="leading"
            padding={14}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            {...glassSurface(18)}
          >
            <FlowLayout spacing={8}>
              {permissions.map(function (permission) {
                const info = permissionInfo(permission, lang);
                return (
                  <TagChip
                    key={permission}
                    symbol={info.symbol}
                    label={info.label}
                    tone="orange"
                  />
                );
              })}
            </FlowLayout>
          </VStack>
        </Section>
      ) : null}

      {scheme || source ? (
        <Section
          header={<DetailSectionHeader title={t("installInfoSection")} />}
          listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
          listRowSeparator="hidden"
          listRowBackground={<EmptyView />}
        >
          <VStack
            alignment="leading"
            spacing={10}
            padding={{ horizontal: 14, vertical: 14 }}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            {...glassSurface(18)}
          >
            <HStack spacing={10}>
              {scheme || resource ? (
                <Menu
                  title={copied ? t("copied") : t("copyLinkShort")}
                  systemImage={copied ? "checkmark" : "doc.on.doc"}
                  buttonStyle={secondaryButtonStyle}
                  buttonBorderShape="capsule"
                  tint="systemBlue"
                  controlSize="regular"
                  frame={{ maxWidth: "infinity" }}
                >
                  {resource ? (
                    <Button
                      title={t("copyInstallResource")}
                      systemImage="shippingbox"
                      action={() => {
                        void copyResource();
                      }}
                    />
                  ) : null}
                  {scheme ? (
                    <Button
                      title={t("copyInstallScheme")}
                      systemImage="link"
                      action={() => {
                        void copyScheme();
                      }}
                    />
                  ) : null}
                </Menu>
              ) : null}
              {source ? (
                <SecondaryAction
                  symbol="safari"
                  label={t("openSource")}
                  tint="systemBlue"
                  action={() => {
                    void Promise.resolve(openExternalUrl(source));
                  }}
                />
              ) : null}
            </HStack>
            {resource ? (
              <InfoRow
                icon="shippingbox"
                label={t("installResourceLabel")}
                installMethod={method}
                value={resource}
                monospaced
                valueAlignment="leading"
              />
            ) : null}
            {scheme ? (
              <InfoRow
                icon="link"
                label={t("urlSchemeLabel")}
                value={scheme}
                monospaced
                valueAlignment="leading"
              />
            ) : null}
          </VStack>
        </Section>
      ) : null}

      </List>
    </ZStack>
  );
}

function MacScriptDetail(props: {
  entry: RegistryEntry;
  lang: Lang;
  onClose?: () => void;
}) {
  const entry = props.entry;
  const name = displayName(entry, props.lang);
  const summary = displaySummary(entry, props.lang);
  const { resource, scheme, method, copied, copyScheme, copyResource, install } =
    useInstallLinks(entry);
  const source = useMemo(() => {
    if (entry.sourceUrl) return entry.sourceUrl;
    if (entry.repo) return "https://github.com/" + entry.repo;
    return null;
  }, [entry.slug]);
  const author = [
    entry.author?.name,
    entry.author?.github ? "@" + entry.author.github : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <NavigationStack
      presentationSizing="fitted"
      presentationBackground={PAGE_BACKGROUND}
      navigationContainerBackground={PAGE_BACKGROUND}
      background={PAGE_BACKGROUND}
      navigationBarVisibility="hidden"
      toolbarBackgroundVisibility={{
        visibility: "hidden",
        bars: ["navigationBar", "bottomBar"],
      }}
    >
      <ZStack frame={{ width: 540, height: 520 }}>
        <Rectangle
          fill={PAGE_BACKGROUND}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          ignoresSafeArea={{ regions: "container", edges: "all" }}
          allowsHitTesting={false}
        />
        <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <HStack
            spacing={12}
            padding={{ horizontal: 22, vertical: 16 }}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <Text font="title2" fontWeight="bold" lineLimit={1}>
              {name}
            </Text>
            <Spacer />
            {props.onClose ? (
              <Button
                label={
                  <Image
                    systemName="xmark"
                    font={17}
                    foregroundStyle="label"
                    frame={{ width: 20, height: 20 }}
                  />
                }
                action={props.onClose}
                buttonStyle={secondaryButtonStyle}
                buttonBorderShape="circle"
                controlSize="regular"
                padding={0}
                frame={{ width: 42, height: 42, alignment: "center" }}
                fixedSize={{ horizontal: true, vertical: true }}
                accessibilityLabel={t("close")}
              />
            ) : null}
          </HStack>
          <List
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            scrollContentBackground="hidden"
            background={PAGE_BACKGROUND}
            navigationBarVisibility="hidden"
            toolbarBackgroundVisibility={{
              visibility: "hidden",
              bars: ["navigationBar", "bottomBar"],
            }}
          >
            <Section
              listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
              listRowSeparator="hidden"
              listRowBackground={<EmptyView />}
            >
              <VStack
                alignment="leading"
                padding={14}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                {...glassSurface(20, false, "clear")}
              >
                <DetailHero
                  entry={entry}
                  lang={props.lang}
                  author={author}
                  onInstall={install}
                  showInstall
                />
              </VStack>
            </Section>

            {summary ? (
              <Section
                header={<DetailSectionHeader title={t("descriptionSection")} />}
                listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
                listRowSeparator="hidden"
                listRowBackground={<EmptyView />}
              >
                <VStack
                  alignment="leading"
                  padding={16}
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                  {...glassSurface(18, false, "clear")}
                >
                  <Text font="body" lineSpacing={2} textSelection>
                    {summary}
                  </Text>
                </VStack>
              </Section>
            ) : null}

            <Section
              listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
              listRowSeparator="hidden"
              listRowBackground={<EmptyView />}
            >
              <VStack
                alignment="leading"
                padding={14}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                {...glassSurface(18, false, "clear")}
              >
                <TrustCallout entry={entry} />
              </VStack>
            </Section>

            <Section
              header={<DetailSectionHeader title={t("installInfoSection")} />}
              listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
              listRowSeparator="hidden"
              listRowBackground={<EmptyView />}
            >
              <VStack
                alignment="leading"
                spacing={12}
                padding={14}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                {...glassSurface(18, false, "clear")}
              >
                <HStack spacing={10}>
                  {scheme || resource ? (
                    <Menu
                      label={
                        <MacDetailActionLabel
                          symbol={copied ? "checkmark" : "doc.on.doc"}
                          label={copied ? t("copied") : t("copyLinkShort")}
                        />
                      }
                      buttonStyle="plain"
                      frame={{ width: 220, height: 40, alignment: "center" }}
                      contentShape="capsule"
                      {...glassSurface(20, false)}
                      menuIndicator="hidden"
                    >
                      {resource ? (
                        <Button
                          title={t("copyInstallResource")}
                          systemImage="shippingbox"
                          action={() => {
                            void copyResource();
                          }}
                        />
                      ) : null}
                      {scheme ? (
                        <Button
                          title={t("copyInstallScheme")}
                          systemImage="link"
                          action={() => {
                            void copyScheme();
                          }}
                        />
                      ) : null}
                    </Menu>
                  ) : null}
                  {source ? (
                    <MacDetailActionButton
                      symbol="safari"
                      label={t("openSource")}
                      action={() => {
                        void openExternalUrl(source);
                      }}
                    />
                  ) : null}
                </HStack>
                {resource ? (
                  <InfoRow
                    icon="shippingbox"
                    label={t("installResourceLabel")}
                    installMethod={method}
                    value={resource}
                    monospaced
                    valueAlignment="leading"
                    padded={false}
                  />
                ) : null}
                {scheme ? (
                  <InfoRow
                    icon="link"
                    label={t("urlSchemeLabel")}
                    value={scheme}
                    monospaced
                    valueAlignment="leading"
                    padded={false}
                  />
                ) : null}
              </VStack>
            </Section>
            <Section
              header={<Text>{t("metadataSection")}</Text>}
              listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
              listRowSeparator="hidden"
              listRowBackground={<EmptyView />}
            >
              <VStack
                alignment="leading"
                spacing={0}
                padding={{ horizontal: 14, vertical: 6 }}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                {...glassSurface(18, false, "clear")}
              >
                {author ? (
                  <InfoRow
                    icon="person.fill"
                    label={t("author")}
                    value={author}
                    padded={false}
                  />
                ) : null}
                <InfoRow
                  icon="tag.fill"
                  label={t("version")}
                  value={entry.version || "—"}
                  padded={false}
                />
                <InfoRow
                  icon="number"
                  label={t("slug")}
                  value={entry.slug}
                  monospaced
                  padded={false}
                />
                {entry.repo ? (
                  <InfoRow
                    icon="chevron.left.forwardslash.chevron.right"
                    label={t("repository")}
                    value={entry.repo}
                    monospaced
                    padded={false}
                  />
                ) : null}
                {typeof entry.repoStars === "number" ? (
                  <InfoRow
                    icon="star.fill"
                    label={t("stars")}
                    value={String(entry.repoStars)}
                    padded={false}
                  />
                ) : null}
                {entry.license ? (
                  <InfoRow
                    icon="doc.text.fill"
                    label={t("license")}
                    value={entry.license}
                    padded={false}
                  />
                ) : null}
              </VStack>
            </Section>
          </List>
        </VStack>
      </ZStack>
    </NavigationStack>
  );
}

export function ScriptDetail(props: {
  entry: RegistryEntry;
  lang: Lang;
  onClose?: () => void;
}) {
  return isMac ? (
    <MacScriptDetail {...props} />
  ) : (
    <IOSScriptDetail entry={props.entry} lang={props.lang} />
  );
}

const LANGUAGE_OPTIONS: { id: LanguagePreference; labelKey: StringKey }[] = [
  { id: "system", labelKey: "langSystem" },
  { id: "zh", labelKey: "langZh" },
  { id: "zh-Hant", labelKey: "langZhHant" },
  { id: "en", labelKey: "langEn" },
];

export function SettingsSheet(props: {
  settings: AppSettings;
  onLanguageChange: (pref: LanguagePreference) => void;
  onClose: () => void;
}) {
  const activeLangOption =
    LANGUAGE_OPTIONS.find(function (option) {
      return option.id === props.settings.language;
    }) ?? LANGUAGE_OPTIONS[0];
  const version =
    typeof Script.metadata !== "undefined" &&
    Script.metadata &&
    Script.metadata.version
      ? String(Script.metadata.version)
      : "";
  if (isMac) {
    return (
      <NavigationStack
        presentationSizing="fitted"
        presentationBackground={PAGE_BACKGROUND}
        navigationContainerBackground={PAGE_BACKGROUND}
        background={PAGE_BACKGROUND}
        navigationBarVisibility="hidden"
        toolbarBackgroundVisibility={{
          visibility: "hidden",
          bars: ["navigationBar", "bottomBar"],
        }}
      >
        <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <Rectangle
            fill={PAGE_BACKGROUND}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            ignoresSafeArea={{ regions: "container", edges: "all" }}
            allowsHitTesting={false}
          />
          <ScrollView
            frame={{ width: 520, height: 360 }}
            background={PAGE_BACKGROUND}
            scrollContentBackground="hidden"
            navigationBarVisibility="hidden"
            toolbarBackgroundVisibility={{
              visibility: "hidden",
              bars: ["navigationBar", "bottomBar"],
            }}
          >
            <VStack
              alignment="leading"
              spacing={16}
              padding={{ horizontal: 20, vertical: 18 }}
              frame={{
                width: 520,
                minHeight: 360,
                alignment: "topLeading",
              }}
              background={PAGE_BACKGROUND}
            >
              <Text font="title2" fontWeight="bold">
                {t("settingsTitle")}
              </Text>
              <Text font="headline">{t("settingsGeneralSection")}</Text>
              <VStack
                alignment="leading"
                padding={16}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                {...glassSurface(16, false)}
              >
                <HStack spacing={12} frame={{ maxWidth: "infinity" }}>
                  <ZStack frame={{ width: 28, height: 28 }}>
                    <RoundedRectangle
                      cornerRadius={7}
                      style="continuous"
                      fill="systemBlue"
                      frame={{ width: 28, height: 28 }}
                    />
                    <Image
                      systemName="globe"
                      font="caption"
                      fontWeight="semibold"
                      foregroundStyle="white"
                    />
                  </ZStack>
                  <Text
                    font="body"
                    foregroundStyle="label"
                    frame={{ maxWidth: "infinity", alignment: "leading" }}
                  >
                    {t("settingsLanguage")}
                  </Text>
                  <Menu
                    label={
                      <HStack spacing={4} contentShape="rect">
                        <Text font="body" foregroundStyle="secondaryLabel">
                          {t(activeLangOption.labelKey)}
                        </Text>
                      </HStack>
                    }
                  >
                    {LANGUAGE_OPTIONS.map(function (option) {
                      return (
                        <Button
                          key={option.id}
                          title={t(option.labelKey)}
                          systemImage={
                            props.settings.language === option.id
                              ? "checkmark"
                              : undefined
                          }
                          action={() => props.onLanguageChange(option.id)}
                        />
                      );
                    })}
                  </Menu>
                </HStack>
              </VStack>

              <Text font="headline">{t("settingsAboutSection")}</Text>
              <VStack
                alignment="leading"
                spacing={10}
                padding={16}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                {...glassSurface(16, false)}
              >
                <LabeledContent
                  label={
                    <Text foregroundStyle="secondaryLabel">
                      {t("settingsRegistrySource")}
                    </Text>
                  }
                >
                  <Text
                    font="caption"
                    foregroundStyle="secondaryLabel"
                    multilineTextAlignment="trailing"
                    lineLimit={2}
                  >
                    {"ScriptingApp/scripts · registry.json"}
                  </Text>
                </LabeledContent>
                <Text font="caption" foregroundStyle="secondaryLabel">
                  {t("settingsAboutFooter", { version: version || "1.2.0" })}
                </Text>
              </VStack>
              <Spacer />
              <HStack
                frame={{ maxWidth: "infinity", alignment: "trailing" }}
                alignment="center"
              >
                <Button
                  title={t("done")}
                  action={props.onClose}
                  fontWeight="semibold"
                />
              </HStack>
            </VStack>
          </ScrollView>
        </ZStack>
      </NavigationStack>
    );
  }
  return (
    <NavigationStack>
      <List
        listStyle="insetGroup"
        navigationTitle={t("settingsTitle")}
        navigationBarTitleDisplayMode="inline"
        presentationDetents={["medium", "large"]}
        presentationDragIndicator="visible"
        toolbar={{
          confirmationAction: (
            <Button
              title={t("done")}
              action={props.onClose}
              fontWeight="semibold"
            />
          ),
        }}
      >
        <Section header={<Text>{t("settingsGeneralSection")}</Text>}>
          <HStack spacing={12} padding={{ vertical: 2 }}>
            <ZStack frame={{ width: 28, height: 28 }}>
              <RoundedRectangle
                cornerRadius={7}
                style="continuous"
                fill="systemBlue"
                frame={{ width: 28, height: 28 }}
              />
              <Image
                systemName="globe"
                font="caption"
                fontWeight="semibold"
                foregroundStyle="white"
              />
            </ZStack>
            <Text
              font="body"
              foregroundStyle="label"
              frame={{ maxWidth: "infinity", alignment: "leading" }}
            >
              {t("settingsLanguage")}
            </Text>
            <Menu
              label={
                <HStack spacing={4}>
                  <Text font="body" foregroundStyle="secondaryLabel">
                    {t(activeLangOption.labelKey)}
                  </Text>
                  <Image
                    systemName="chevron.up.chevron.down"
                    font="caption2"
                    foregroundStyle="tertiaryLabel"
                  />
                </HStack>
              }
            >
              {LANGUAGE_OPTIONS.map(function (option) {
                return (
                  <Button
                    key={option.id}
                    title={t(option.labelKey)}
                    systemImage={
                      props.settings.language === option.id
                        ? "checkmark"
                        : undefined
                    }
                    action={() => props.onLanguageChange(option.id)}
                  />
                );
              })}
            </Menu>
          </HStack>
        </Section>
        <Section
          header={<Text>{t("settingsAboutSection")}</Text>}
          footer={
            <Text font="caption" foregroundStyle="secondaryLabel">
              {t("settingsAboutFooter", { version: version || "1.2.0" })}
            </Text>
          }
        >
          <LabeledContent
            label={
              <Text foregroundStyle="secondaryLabel">
                {t("settingsRegistrySource")}
              </Text>
            }
          >
            <Text
              font="caption"
              foregroundStyle="secondaryLabel"
              multilineTextAlignment="trailing"
              lineLimit={2}
            >
              {"ScriptingApp/scripts · registry.json"}
            </Text>
          </LabeledContent>
        </Section>
      </List>
    </NavigationStack>
  );
}
