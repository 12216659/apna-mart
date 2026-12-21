// Weight / size of a product: a dropdown of the usual ones, or "Another weight or size" to type it.
// The form value is always the label customers see, e.g. "500 g".
import { useState } from 'react';
import { View } from 'react-native';
import { useController } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { Input, SelectField } from '../common';
import { UNIT_LABELS } from '../../config/constants';

const OTHER = '__other__';

/** `taken`: labels the product's other sizes already use (not offered again). `onceTouched` as in FormField. */
export default function UnitField({ control, name, taken = [], onceTouched = false, testID }) {
  const { t } = useTranslation();
  const {
    field: { value, onChange, onBlur },
    fieldState: { error, isTouched },
    formState: { submitCount },
  } = useController({ control, name });
  const [other, setOther] = useState(false);
  const typing = other || Boolean(value && !UNIT_LABELS.includes(value)); // also a saved label that isn't in the list
  const message = error?.message && (!onceTouched || isTouched || submitCount > 0) ? t(error.message, { defaultValue: error.message }) : undefined;

  const choose = (v) => {
    setOther(v === OTHER);
    if (v !== OTHER) onChange(v);
    else if (!typing) onChange('');
  };

  return (
    <View>
      <SelectField
        label={t('shop.form.unit')}
        value={typing ? OTHER : value}
        options={UNIT_LABELS.filter((u) => u === value || !taken.includes(u)).map((u) => ({ value: u, label: u }))}
        onSelect={choose}
        onClose={onBlur}
        placeholder={t('shop.form.unitChoose')}
        searchPlaceholder={t('shop.form.unitSearch')}
        footerOption={{ value: OTHER, label: t('shop.form.unitOther'), icon: 'create-outline' }}
        error={typing ? undefined : message}
        testID={testID}
      />
      {typing ? (
        <Input
          label={t('shop.form.unitOther')}
          value={value}
          onChangeText={(text) => {
            setOther(true); // stay in this box even when it is emptied or matches the list
            onChange(text);
          }}
          onBlur={onBlur}
          placeholder={t('shop.form.unitPlaceholder')}
          error={message}
          testID={testID ? `${testID}-other` : undefined}
        />
      ) : null}
    </View>
  );
}
