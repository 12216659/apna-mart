import { Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import Input from './Input';

/**
 * react-hook-form + Input. Zod messages are i18n keys ("validation.*"); server field errors
 * arrive as already-translated text from the backend – both are rendered through t() safely.
 */
export default function FormField({ control, name, transform, ...inputProps }) {
  const { t } = useTranslation();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { onChange, onBlur, value, ref }, fieldState: { error } }) => (
        <Input
          ref={ref}
          value={value ?? ''}
          onChangeText={(text) => onChange(transform ? transform(text) : text)}
          onBlur={onBlur}
          error={error?.message ? t(error.message, { defaultValue: error.message }) : undefined}
          {...inputProps}
        />
      )}
    />
  );
}
