// Measurement of a product: Weight, Volume or Count (one at a time). Drives the size lists of UnitField.
// Changing it clears every size in `sizeNames` that isn't in the new list.
import { StyleSheet, View } from 'react-native';
import { useController } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AppText, Chip } from '../common';
import { MEASURES, MEASURE_KEYS } from '../../config/constants';
import { spacing } from '../../theme';

const LABEL = { weight: 'shop.form.measureWeight', volume: 'shop.form.measureVolume', count: 'shop.form.measureCount' };

/** `getValues` / `setValue` from the form; `sizeNames`: form paths of the size labels it controls. */
export default function MeasureField({ control, name = 'measure', getValues, setValue, sizeNames = [], disabled = false, testID = 'pf-measure' }) {
  const { t } = useTranslation();
  const {
    field: { value, onChange },
  } = useController({ control, name });

  const choose = (key) => {
    if (key === value) return;
    onChange(key);
    sizeNames.forEach((path) => {
      const label = getValues(path);
      if (label && !MEASURES[key].includes(label)) setValue(path, '', { shouldDirty: true });
    });
  };

  return (
    <View style={styles.wrap}>
      <AppText variant="label" style={styles.label}>
        {t('shop.form.measure')}
      </AppText>
      <View style={styles.row}>
        {MEASURE_KEYS.map((key) => (
          <Chip key={key} label={t(LABEL[key])} selected={value === key} disabled={disabled} onPress={() => choose(key)} testID={`${testID}-${key}`} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  label: { marginBottom: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
