import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Button from '../common/Button';
import Chip from '../common/Chip';
import useResponsive from '../../hooks/useResponsive';
import { useLanguage } from '../../context/LanguageContext';
import { formatDateTime } from '../../utils/format';
import { colors, spacing } from '../../theme';

const STATUS_TONE = { pending: 'accent', under_review: 'info', approved: 'primary', rejected: 'danger', suspended: 'danger' };
const OPEN = ['pending', 'under_review'];

/**
 * One store or delivery-partner application (F10). Partner rows keep approve / reject in the row.
 * Store rows open the full application (`onOpen`): approving a store needs an admin-chosen username.
 * Open rows carry the marigold "waiting" mark; decided rows show the outcome instead.
 */
export default function ApplicationRow({ app, onApprove, onReject, onOpen, busy }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const { isTablet } = useResponsive();
  const isStore = app.type === 'store';
  const title = isStore ? app.store.name : app.applicant.name;
  const detail = isStore
    ? t('admin.app.storeLine', { owner: app.applicant.name, category: app.store.categoryLabel, address: app.store.address })
    : t('admin.app.partnerLine', { vehicle: t(`rider.vehicles.${app.vehicle?.type}`, { defaultValue: app.vehicle?.type ?? '' }), number: app.vehicle?.number || t('admin.app.noNumber'), phone: app.applicant.phoneMasked });
  const pending = OPEN.includes(app.status);

  const actions = isStore ? (
    <View style={[styles.actions, !isTablet && styles.actionsStacked]}>
      <Chip label={t(`admin.app.status.${app.status}`)} tone={STATUS_TONE[app.status] || 'neutral'} />
      <Button title={t('admin.app.view')} variant={pending ? 'primary' : 'outline'} size="sm" fullWidth={false} onPress={onOpen} testID={`view-${app.id}`} />
    </View>
  ) : pending ? (
    <View style={[styles.actions, !isTablet && styles.actionsStacked]}>
      <Button title={t('admin.app.reject')} variant="outline" size="sm" fullWidth={false} onPress={onReject} disabled={busy} testID={`reject-${app.id}`} />
      <Button title={t('admin.app.approve')} size="sm" fullWidth={false} onPress={onApprove} loading={busy} testID={`approve-${app.id}`} />
    </View>
  ) : (
    <Chip label={t(`admin.app.status.${app.status}`)} tone={STATUS_TONE[app.status] || 'neutral'} />
  );

  return (
    <View style={[styles.row, !isTablet && styles.rowStacked]}>
      {pending ? <View style={styles.waitMark} /> : null}
      <View style={styles.flex}>
        <View style={styles.titleLine}>
          <AppText variant="bodyMedium" numberOfLines={1} style={styles.shrink}>
            {title}
          </AppText>
          <Chip label={isStore ? t('admin.app.kind.store') : t('admin.app.kind.partner')} tone="neutral" />
          {app.isNew ? <Chip label={t('admin.app.new')} tone="highlight" /> : null}
          {app.awaitingApplicant ? <Chip label={t('admin.app.awaitingApplicant')} tone="info" /> : null}
        </View>
        <AppText variant="caption" color={colors.textSecondary} style={styles.gapXs}>
          {detail}
        </AppText>
        <AppText variant="caption" color={colors.textMuted} style={styles.gapXs}>
          {pending ? t('admin.app.submitted', { time: formatDateTime(app.submittedAt, lang) }) : app.reason ? t('admin.app.reason', { reason: app.reason }) : t('admin.app.decided', { time: formatDateTime(app.decidedAt, lang) })}
        </AppText>
      </View>
      {actions}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch' },
  waitMark: { position: 'absolute', left: 0, top: spacing.md, bottom: spacing.md, width: 4, borderTopRightRadius: 2, borderBottomRightRadius: 2, backgroundColor: colors.accent },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  gapXs: { marginTop: 2 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  actionsStacked: { justifyContent: 'flex-end' },
});
