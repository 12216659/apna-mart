// Size of a product: a dropdown of the sizes for the chosen measurement (Weight / Volume / Count).
// The form value is always the label customers see, e.g. "500 g". A saved size that isn't in the
// lists (an older product, e.g. "50 g") stays offered until it is changed.
import { useController } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { SelectField } from '../common';
import { MEASURES } from '../../config/constants';

/** `measure`: 'weight' | 'volume' | 'count' | ''. `taken`: sizes the product's other rows use. `onceTouched` as in FormField. */
export default function UnitField({ control, name, measure, taken = [], onceTouched = false, disabled = false, testID }) {
  const { t } = useTranslation();
  const {
    field: { value, onChange, onBlur },
    fieldState: { error, isTouched },
    formState: { submitCount },
  } = useController({ control, name });
  const list = MEASURES[measure] || [];
  const labels = [...(value && !list.includes(value) ? [value] : []), ...list.filter((u) => u === value || !taken.includes(u))];
  const shown = error?.message && (!onceTouched || isTouched || submitCount > 0);
  const message = shown ? (list.length ? t(error.message, { defaultValue: error.message }) : t('shop.v.measure')) : undefined; // the dropdown can't open yet

  return (
    <SelectField
      label={t('shop.form.unit')}
      value={value}
      options={labels.map((u) => ({ value: u, label: u }))}
      onSelect={onChange}
      onClose={onBlur}
      disabled={disabled || !list.length}
      placeholder={list.length ? t('shop.form.unitChoose') : t('shop.form.measureFirst')}
      searchPlaceholder={t('shop.form.unitSearch')}
      error={message}
      testID={testID}
    />
  );
}
