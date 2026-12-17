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
import IconButton from '../common/IconButton';
import ImageWithFallback from '../common/ImageWithFallback';
import Input from '../common/Input';
import SearchBar from '../common/SearchBar';
import Skeleton from '../common/Skeleton';
import useResponsive from '../../hooks/useResponsive';
import { colors, radius, spacing } from '../../theme';

export const tabular = { fontVariant: ['tabular-nums'] };

/** Page frame: title row (+ actions), scrollable body capped at a readable width. */
/** `detail`: a page about one thing. On phones the top bar only says "Details", so its name is shown here too. */
export function AdminPage({ title, subtitle, actions, detail = false, children, refreshing, onRefresh, scroll = true }) {
  const { isDesktop } = useResponsive();
  const head = (
    <View style={[styles.pageHead, !isDesktop && styles.pageHeadMobile]}>
      <View style={styles.headText}>
        {isDesktop || detail ? (
          <AppText variant={isDesktop ? 'h1' : 'h2'} accessibilityRole="header">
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

/**
 * One ledger row. `left` is a picture, `meta` sits right-aligned (numbers, dates), `right` holds actions.
 * On phones the meta moves under the subtitle and the actions get their own line, so names stay readable.
 */
export function AdminRow({ title, subtitle, meta, pill, left, right, onPress, waiting = false, testID }) {
  const { isTablet } = useResponsive();
  const main = (
    <View style={[styles.rowInner, styles.flex]}>
      {waiting ? <View style={styles.waitMark} accessibilityLabel="Waiting for a decision" /> : null}
      {left}
      <View style={styles.flex}>
        <View style={styles.titleLine}>
          <AppText variant="bodyMedium" numberOfLines={isTablet ? 1 : 2} style={styles.shrink}>
            {title}
          </AppText>
          {pill}
        </View>
        {subtitle ? (
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.gapXs}>
            {subtitle}
          </AppText>
        ) : null}
        {meta != null && !isTablet ? (
          <AppText variant="caption" style={[styles.gapXs, tabular]}>
            {meta}
          </AppText>
        ) : null}
      </View>
      {meta != null && isTablet ? (
        <AppText variant="bodyMedium" style={[styles.meta, tabular]} numberOfLines={1}>
          {meta}
        </AppText>
      ) : null}
      {onPress && !right ? <Ionicons name="chevron-forward" size={16} color={colors.textMuted} /> : null}
    </View>
  );
  // The tappable part and the action buttons are siblings: a button inside a button is invalid on web.
  return (
    <View style={[styles.rowOuter, right && !isTablet && styles.rowStacked]} testID={onPress ? undefined : testID}>
      {onPress ? (
        <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={({ pressed }) => [styles.row, styles.flexAuto, pressed && styles.pressed]}>
          {main}
        </Pressable>
      ) : (
        <View style={[styles.row, styles.flexAuto]}>{main}</View>
      )}
      {right ? <View style={[styles.right, !isTablet && styles.rightStacked]}>{right}</View> : null}
    </View>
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

/** Small product / banner picture for a ledger row. */
export function Thumb({ uri, wide = false, icon = 'image-outline' }) {
  return (
    <View style={[styles.thumb, wide && styles.thumbWide]}>
      <ImageWithFallback uri={uri} style={styles.thumbImg} contentFit={wide ? 'cover' : 'contain'} fallbackIcon={icon} iconSize={18} />
    </View>
  );
}

/** Up / down buttons that change a row's place in a customer-facing list. */
export function MoveButtons({ name, first, last, busy, onMove, testID }) {
  const { t } = useTranslation();
  return (
    <View>
      <IconButton icon="chevron-up" variant="plain" size={32} disabled={first || busy} onPress={() => onMove('up')} accessibilityLabel={t('admin.cat.moveUp', { name })} testID={testID && `${testID}-up`} />
      <IconButton icon="chevron-down" variant="plain" size={32} disabled={last || busy} onPress={() => onMove('down')} accessibilityLabel={t('admin.cat.moveDown', { name })} testID={testID && `${testID}-down`} />
    </View>
  );
}

/** Choose one option from a list in a sheet. options: [{ id, name }]; `search` is optional ({ value, onChange }). */
export function PickerSheet({ visible, title, options, value, onSelect, onClose, search, loading, testID = 'pick' }) {
  const { t } = useTranslation();
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      {search ? <SearchBar value={search.value} onChangeText={search.onChange} placeholder={t('common.search')} testID={`${testID}-search`} /> : null}
      {loading ? <Busy /> : null}
      <View style={styles.options} accessibilityRole="radiogroup">
        {options.map((o) => {
          const on = (value ?? null) === (o.id ?? null);
          return (
            <Pressable key={o.id ?? 'none'} onPress={() => onSelect(o)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={({ pressed }) => [styles.option, pressed && styles.pressed]} testID={`${testID}-${o.id ?? 'none'}`}>
              <AppText variant="bodyMedium" color={on ? colors.primaryDark : colors.textPrimary} style={styles.flex}>
                {o.name}
              </AppText>
              {on ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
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
  pageHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing.md, marginBottom: spacing.lg },
  pageHeadMobile: { marginBottom: spacing.sm },
  headText: { flexGrow: 1, flexShrink: 1, flexBasis: 260 }, // long names wrap above the buttons instead of being squeezed
  actionsMobile: { width: '100%' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  section: { marginTop: spacing.xl },
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm, gap: spacing.md },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  pressed: { backgroundColor: colors.surfaceMuted },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowOuter: { flexDirection: 'row', alignItems: 'center' },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch' },
  flexAuto: { flexGrow: 1, flexShrink: 1 },
  right: { paddingRight: spacing.lg },
  rightStacked: { flexDirection: 'row', justifyContent: 'flex-end', paddingBottom: spacing.sm },
  thumb: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: colors.imageWell, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbWide: { width: 88, height: 56 },
  thumbImg: { width: '100%', height: '100%' },
  options: { marginTop: spacing.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  titleLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  waitMark: { width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colors.accent, marginLeft: -spacing.sm },
  meta: { textAlign: 'right', minWidth: 64 },
  skel: { margin: spacing.md },
  more: { alignSelf: 'center', marginVertical: spacing.sm },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: colors.primary },
  tabBadge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.lg },
  busy: { marginVertical: spacing.lg },
});
