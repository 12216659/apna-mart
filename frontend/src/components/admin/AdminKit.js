// Admin console building blocks (F10). Design: an operations ledger, not a card grid – dense
// divided rows, left-aligned, tabular numbers; marigold marks only what waits on a decision.
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import BottomSheet from '../common/BottomSheet';
import Button from '../common/Button';
import Chip from '../common/Chip';
import EmptyState from '../common/EmptyState';
import ErrorState from '../common/ErrorState';
import Input from '../common/Input';
import Skeleton from '../common/Skeleton';
import useResponsive from '../../hooks/useResponsive';
import { colors, radius, spacing } from '../../theme';

export const tabular = { fontVariant: ['tabular-nums'] };

/** Page frame: title row (+ actions), scrollable body capped at a readable width. */
export function AdminPage({ title, subtitle, actions, children, refreshing, onRefresh, scroll = true }) {
  const { isDesktop } = useResponsive();
  const head = (
    <View style={[styles.pageHead, !isDesktop && styles.pageHeadMobile]}>
      <View style={styles.flex}>
        {isDesktop ? (
          <AppText variant="h1" accessibilityRole="header">
            {title}
          </AppText>
        ) : null}
        {subtitle ? (
          <AppText variant="bodySm" color={colors.textSecondary} style={styles.gapXs}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {actions ? <View style={[styles.actions, !isDesktop && styles.actionsMobile]}>{actions}</View> : null}
    </View>
  );
  if (!scroll) {
    return (
      <View style={[styles.page, isDesktop && styles.pageDesktop]}>
        {head}
        {children}
      </View>
    );
  }
  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.page, isDesktop && styles.pageDesktop]}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined}
    >
      {head}
      {children}
    </ScrollView>
  );
}

/** Section heading inside a page (sentence case, no eyebrow labels). */
export function AdminSection({ title, count, right, children, style }) {
  return (
    <View style={[styles.section, style]}>
      <View style={styles.sectionHead}>
        <AppText variant="h2" style={styles.flex} accessibilityRole="header">
          {title}
          {count != null ? (
            <AppText variant="h2" color={colors.textMuted} style={tabular}>
              {`  ${count}`}
            </AppText>
          ) : null}
        </AppText>
        {right}
      </View>
      {children}
    </View>
  );
}

/** One ledger row. `meta` sits right-aligned (numbers, dates); `right` holds actions. */
export function AdminRow({ title, subtitle, meta, pill, right, onPress, waiting = false, testID }) {
  const body = (
    <View style={styles.rowInner}>
      {waiting ? <View style={styles.waitMark} accessibilityLabel="Waiting for a decision" /> : null}
      <View style={styles.flex}>
        <View style={styles.titleLine}>
          <AppText variant="bodyMedium" numberOfLines={1} style={styles.shrink}>
            {title}
          </AppText>
          {pill}
        </View>
        {subtitle ? (
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.gapXs}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {meta != null ? (
        <AppText variant="bodyMedium" style={[styles.meta, tabular]} numberOfLines={1}>
          {meta}
        </AppText>
      ) : null}
      {right}
      {onPress && !right ? <Ionicons name="chevron-forward" size={16} color={colors.textMuted} /> : null}
    </View>
  );
  if (!onPress) return <View style={styles.row} testID={testID}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {body}
    </Pressable>
  );
}

/** A list of AdminRows from an infinite query, with loading / error / empty / load more. */
export function AdminList({ query, items, renderRow, empty, testID }) {
  const { t } = useTranslation();
  if (query.isLoading) {
    return (
      <View style={styles.list}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={48} borderRadius={radius.sm} style={styles.skel} />
        ))}
      </View>
    );
  }
  if (query.error) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (!items.length) return <EmptyState icon={empty?.icon || 'checkmark-done-outline'} title={empty?.title} body={empty?.body || ''} />;
  return (
    <View style={styles.list} testID={testID}>
      {items.map((it, i) => (
        <View key={it.id} style={i > 0 && styles.divider}>
          {renderRow(it)}
        </View>
      ))}
      {query.hasNextPage ? (
        <Button
          title={t('admin.ui.loadMore')}
          variant="ghost"
          size="sm"
          fullWidth={false}
          loading={query.isFetchingNextPage}
          onPress={() => query.fetchNextPage()}
          style={styles.more}
        />
      ) : null}
    </View>
  );
}

/** Filter tabs as a quiet segmented row (keeps the ledger look). */
export function AdminTabs({ tabs, value, onChange }) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const on = tab.key === value;
        return (
          <Pressable key={tab.key} onPress={() => onChange(tab.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.tab, on && styles.tabOn]}>
            <AppText variant="label" color={on ? colors.primaryDark : colors.textSecondary}>
              {tab.label}
            </AppText>
            {tab.badge ? (
              <View style={styles.tabBadge}>
                <AppText variant="micro" color={colors.dark} style={tabular}>
                  {tab.badge}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Ask for a reason before a consequential action (reject, deactivate, suspend, cancel).
 * `presets` are i18n keys under admin.reasons.*.
 */
export function ReasonSheet({ visible, title, body, confirmLabel, presets = [], busy, onConfirm, onClose, testID = 'reason' }) {
  const { t } = useTranslation();
  const [key, setKey] = useState(null);
  const [text, setText] = useState('');
  const reason = key === 'other' || !presets.length ? text.trim() : key ? t(`admin.reasons.${key}`) : '';
  const close = () => {
    setKey(null);
    setText('');
    onClose();
  };
  return (
    <BottomSheet
      visible={visible}
      onClose={close}
      title={title}
      footer={<Button title={confirmLabel} variant="danger" disabled={reason.length < 3} loading={busy} onPress={() => onConfirm(reason)} testID={`${testID}-confirm`} />}
    >
      {body ? (
        <AppText variant="bodySm" color={colors.textSecondary}>
          {body}
        </AppText>
      ) : null}
      {presets.length ? (
        <View style={styles.presets}>
          {[...presets, 'other'].map((k) => (
            <Chip key={k} label={t(`admin.reasons.${k}`)} selected={key === k} onPress={() => setKey(k)} testID={`${testID}-${k}`} />
          ))}
        </View>
      ) : null}
      {key === 'other' || !presets.length ? <Input value={text} onChangeText={setText} placeholder={t('admin.ui.reasonPlaceholder')} maxLength={300} multiline testID={`${testID}-text`} /> : null}
    </BottomSheet>
  );
}

/**
 * The dashboard's signature element: one segmented bar showing how many open orders sit at each
 * stage, so a pile-up is visible at a glance. Segment widths are proportional; labels below.
 */
export function PipelineBar({ stages }) {
  const { t } = useTranslation();
  const total = stages.reduce((n, s) => n + s.count, 0);
  const shades = [colors.accent, colors.primarySoft, colors.primary, colors.headerBottom];
  return (
    <View accessible accessibilityLabel={stages.map((s) => `${t(`admin.pipeline.${s.key}`)}: ${s.count}`).join(', ')}>
      <View style={styles.bar}>
        {total === 0 ? (
          <View style={[styles.seg, styles.segEmpty]} />
        ) : (
          stages.map((s, i) =>
            s.count > 0 ? <View key={s.key} style={[styles.seg, { flex: s.count, backgroundColor: shades[i % shades.length] }]} /> : null
          )
        )}
      </View>
      <View style={styles.legend}>
        {stages.map((s, i) => (
          <View key={s.key} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: shades[i % shades.length] }]} />
            <View>
              <AppText variant="h2" style={tabular}>
                {s.count}
              </AppText>
              <AppText variant="caption" color={colors.textSecondary}>
                {t(`admin.pipeline.${s.key}`)}
              </AppText>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Small loading spinner row. */
export function Busy() {
  return <ActivityIndicator color={colors.primary} style={styles.busy} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  gapXs: { marginTop: 2 },
  page: { padding: spacing.screen, paddingBottom: spacing.xxxl, width: '100%', maxWidth: 1120 },
  pageDesktop: { paddingHorizontal: 40, paddingTop: 32 },
  pageHead: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, marginBottom: spacing.lg },
  pageHeadMobile: { marginBottom: spacing.sm, flexWrap: 'wrap' },
  actionsMobile: { width: '100%' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  section: { marginTop: spacing.xl },
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm, gap: spacing.md },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  pressed: { backgroundColor: colors.surfaceMuted },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  waitMark: { width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colors.accent, marginLeft: -spacing.sm },
  meta: { textAlign: 'right', minWidth: 64 },
  skel: { margin: spacing.md },
  more: { alignSelf: 'center', marginVertical: spacing.sm },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: colors.primary },
  tabBadge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.lg },
  bar: { flexDirection: 'row', height: 28, borderRadius: radius.sm, overflow: 'hidden', gap: 2, backgroundColor: colors.surface },
  seg: { height: '100%' },
  segEmpty: { flex: 1, backgroundColor: colors.surfaceMuted },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xl, marginTop: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, minWidth: 120 },
  swatch: { width: 10, height: 10, borderRadius: 2, marginTop: 7 },
  busy: { marginVertical: spacing.lg },
});
