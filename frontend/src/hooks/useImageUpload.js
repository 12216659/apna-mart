import { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../utils/errorMessage';

/**
 * Pick (or take) a photo and upload it. `upload({ base64, contentType })` is a service function that
 * resolves to { imageUrl }; `onUploaded(url)` receives the result. aspect: crop shape [width, height].
 */
export default function useImageUpload(upload, onUploaded, { aspect = [1, 1] } = {}) {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState('');

  const pickImage = async (fromCamera = false) => {
    setImageError('');
    try {
      const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setImageError(t('shop.form.photoPermission'));
        return;
      }
      const opts = { mediaTypes: ['images'], allowsEditing: true, aspect, quality: 0.5, base64: true };
      const res = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      const dataUri = /^data:([^;]+);base64,(.*)$/.exec(a.uri || '');
      const base64 = a.base64 || dataUri?.[2];
      const contentType = a.mimeType || dataUri?.[1] || 'image/jpeg';
      if (!base64) {
        setImageError(t('shop.form.photoUnreadable'));
        return;
      }
      setUploading(true);
      const { imageUrl } = await upload({ base64, contentType });
      onUploaded(imageUrl);
    } catch (e) {
      setImageError(e?.fieldErrors?.image || errorMessage(e, t));
    } finally {
      setUploading(false);
    }
  };

  return { pickImage, uploading, imageError, setImageError };
}
