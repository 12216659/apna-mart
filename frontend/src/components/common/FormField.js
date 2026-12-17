import { Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import Input from './Input';

/**
 * react-hook-form + Input. Zod messages are i18n keys ("validation.*"); server field errors
 * arrive as already-translated text from the backend – both are rendered through t() safely.
 * `onceTouched` holds an error back until the box was used or the form sent (rows added later start clean).
 */
export default function FormField({ control, name, transform, onceTouched = false, ...inputProps }) {
  const { t } = useTranslation();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { onChange, onBlur, value, ref }, fieldState: { error, isTouched }, formState: { submitCount } }) => (
        <Input
          ref={ref}
          value={value ?? ''}
          onChangeText={(text) => onChange(transform ? transform(text) : text)}
          onBlur={onBlur}
          error={error?.message && (!onceTouched || isTouched || submitCount > 0) ? t(error.message, { defaultValue: error.message }) : undefined}
          {...inputProps}
        />
      )}
    />
  );
}
