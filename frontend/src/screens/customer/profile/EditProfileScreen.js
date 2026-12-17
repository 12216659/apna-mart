// Edit profile: photo, name and username, plus links to the changes that need a code or password
// (mobile number, password, deleting the account).
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, Avatar, Button, Card, FormField, Header, InlineAlert, Screen, SectionHeader, useToast } from '../../../components/common';
import { useAuth } from '../../../context/AuthContext';
import useImageUpload from '../../../hooks/useImageUpload';
import * as userService from '../../../services/userService';
import { profileSchema } from '../../../validation/authSchemas';
import { errorMessage } from '../../../utils/errorMessage';
import { applyServerErrors } from '../../../utils/serverErrors';
import { colors, spacing } from '../../../theme';

const SERVER_FIELD_CODES = {
  USERNAME_TAKEN: { field: 'username', messageKey: 'account.usernameTaken' },
  USERNAME_CHANGE_TOO_SOON: { field: 'username', messageKey: 'account.usernameTooSoon' },
};

export default function EditProfileScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { user, updateUser } = useAuth();
  const [formError, setFormError] = useState('');
  const [removing, setRemoving] = useState(false);
  const { pickImage, uploading, imageError, setImageError } = useImageUpload(
    async (photo) => {
      const next = await userService.uploadAvatar(photo);
      updateUser(next);
      return { imageUrl: next.avatarUrl };
    },
    () => toast.show(t('account.photoSaved'), 'success')
  );
  const { control, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user?.fullName ?? '', username: user?.username ?? '' },
    mode: 'onTouched',
  });

  const removePhoto = async () => {
    setRemoving(true);
    setImageError('');
    try {
      updateUser(await userService.removeAvatar());
    } catch (e) {
      setImageError(errorMessage(e, t));
    } finally {
      setRemoving(false);
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    try {
      updateUser(await userService.updateProfile(values));
      toast.show(t('account.saved'), 'success');
      navigation.goBack();
    } catch (e) {
      if (!applyServerErrors(e, setError, t, SERVER_FIELD_CODES)) setFormError(errorMessage(e, t));
    }
  });

  return (
    <Screen scroll>
      <Header title={t('account.edit')} back large={false} />
      <Card>
        <View style={styles.photo}>
          <Avatar uri={user?.avatarUrl} name={user?.fullName} size={80} />
          <View style={styles.photoActions}>
            <Button title={t('account.changePhoto')} variant="secondary" size="sm" icon="image-outline" loading={uploading} onPress={() => pickImage(false)} testID="profile-photo" />
            {user?.avatarUrl ? <Button title={t('account.removePhoto')} variant="ghost" size="sm" loading={removing} onPress={removePhoto} testID="profile-photo-remove" /> : null}
          </View>
        </View>
        <InlineAlert message={imageError} />
        <InlineAlert message={formError} />
        <FormField control={control} name="fullName" label={t('account.fullName')} leftIcon="person-outline" autoComplete="name" maxLength={60} testID="profile-name" />
        <FormField control={control} name="username" label={t('account.username')} hint={t('account.usernameHint')} leftIcon="at-outline" autoCapitalize="none" autoCorrect={false} maxLength={20} testID="profile-username" />
        <Button title={t('common.save')} onPress={onSubmit} loading={formState.isSubmitting} disabled={!formState.isDirty} testID="profile-save" />
      </Card>

      <SectionHeader title={t('account.security')} />
      <Card>
        <AppText variant="label" color={colors.textSecondary}>
          {t('account.phone')}
        </AppText>
        <AppText variant="bodyMedium" style={styles.value}>
          {user?.phoneMasked}
        </AppText>
        <View style={styles.actions}>
          <Button title={t('account.changePhone')} variant="outline" icon="call-outline" onPress={() => navigation.navigate('ChangePhone')} testID="profile-change-phone" />
          <Button title={t(user?.hasPassword ? 'account.changePassword' : 'account.setPassword')} variant="outline" icon="lock-closed-outline" onPress={() => navigation.navigate('AccountPassword')} testID="profile-change-password" />
          <Button title={t('account.delete')} variant="ghost" icon="trash-outline" onPress={() => navigation.navigate('DeleteAccount')} testID="profile-delete" />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.lg },
  photoActions: { flex: 1, gap: spacing.sm },
  value: { marginTop: spacing.xs },
  actions: { gap: spacing.sm, marginTop: spacing.lg },
});
