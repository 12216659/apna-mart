import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Chip from '../common/Chip';
import InlineAlert from '../common/InlineAlert';
import { useLanguage } from '../../context/LanguageContext';
import { formatDate, formatTime } from '../../utils/format';
import { colors, spacing } from '../../theme';

const dayStart = (d) => new Date(d).setHours(0, 0, 0, 0);

/** "Today", "Tomorrow" or "Fri, 18 Dec" for the day a slot falls on. */
export function slotDay(slot, t, lang, now = new Date()) {
  const days = Math.round((dayStart(slot.startsAt) - dayStart(now)) / 86400000);
  if (days === 0) return t('pickup.today');
  if (days === 1) return t('pickup.tomorrow');
  return formatDate(slot.startsAt, lang, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "5:30 pm" today, otherwise with its day ("Tomorrow, 9:00 am"). */
export function slotLabel(slot, t, lang, now = new Date()) {
  if (!slot) return '';
  const time = formatTime(slot.startsAt, lang);
  return dayStart(slot.startsAt) === dayStart(now) ? time : `${slotDay(slot, t, lang, now)}, ${time}`;
}

/** Pickup times offered by the backend (from the shop's hours). `value` is a slot's `startsAt`. */
export default function PickupSlots({ slots = [], value, onChange }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  if (!slots.length) return <InlineAlert tone="warning" message={t('pickup.noSlots')} />;
  return (
    <View>
      <AppText variant="label" color={colors.textSecondary}>
        {slotDay(slots[0], t, lang)}
      </AppText>
      <View style={styles.slots} accessibilityRole="radiogroup">
        {slots.map((s) => (
          <Chip key={s.startsAt} label={formatTime(s.startsAt, lang)} selected={s.startsAt === value} onPress={() => onChange(s.startsAt)} testID={`pickup-slot-${s.startsAt}`} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ slots: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm } });
