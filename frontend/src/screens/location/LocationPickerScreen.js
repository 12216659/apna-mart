// Map picker: search a place, use GPS, or drag the map under the centre pin. The bottom card
// shows the reverse-geocoded address and the BACKEND's serviceability result.
// params.mode: 'select' (set shopping location) | 'address' (continue to the address form)
//   | 'pin' (shopkeeper registration: drop the store's location and go back; no serviceability check).
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Chip, IconButton, SearchBar, useToast } from '../../components/common';
import AppMap from '../../components/map/AppMap';
import CenterPin from '../../components/map/CenterPin';
import { useLocation } from '../../context/LocationContext';
import { useDeviceLocation, usePlaceSearch, useReverseGeocode, useServiceability } from '../../hooks/useLocationData';
import { shortLabel } from '../../utils/address';
import { colors, radius, shadows, spacing } from '../../theme';
import { goToShopping } from './LocationSetupScreen';

const INDIA = { latitude: 20.5937, longitude: 78.9629 };

function ServiceabilityLine({ query }) {
  const { t } = useTranslation();
  if (query.isLoading || query.isFetching) {
    return <Chip label={t('location.checking')} icon="time-outline" />;
  }
  if (query.isError) return <Chip label={t('location.serviceabilityError')} tone="danger" icon="alert-circle-outline" />;
  const s = query.data;
  if (!s) return null;
  return s.serviceable ? (
    <Chip label={t('location.serviceable', { count: s.storeCount })} tone="primary" icon="storefront-outline" />
  ) : (
    <Chip label={t('location.notServiceable')} tone="accent" icon="information-circle-outline" />
  );
}

export default function LocationPickerScreen({ navigation, route }) {
  const mode = ['address', 'pin'].includes(route.params?.mode) ? route.params.mode : 'select';
  const { t } = useTranslation();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { draftPick, selected, setDraftPick, setLocation } = useLocation();
  const { locate, locating } = useDeviceLocation();
  const map = useRef(null);

  const start = draftPick || selected || null;
  const [center, setCenter] = useState(start ? { latitude: start.latitude, longitude: start.longitude } : null);
  const [dragging, setDragging] = useState(false);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const reverse = useReverseGeocode(center);
  const serviceability = useServiceability(mode === 'pin' ? null : center);
  const results = usePlaceSearch(query, center);
  const place = reverse.data || (center && draftPick?.place && draftPick.latitude === center.latitude ? draftPick.place : null);

  const moveTo = (point, zoom = 17) => {
    setCenter({ latitude: point.latitude, longitude: point.longitude });
    map.current?.flyTo({ ...point, zoom });
  };

  const onPickResult = (p) => {
    Keyboard.dismiss();
    setQuery('');
    setSearchFocused(false);
    moveTo(p);
  };

  const onLocate = async () => {
    try {
      moveTo(await locate());
    } catch (e) {
      toast.show(e.permission ? t('location.permissionDenied') : t('location.timeout'), 'info', 4000);
    }
  };

  const confirm = async () => {
    if (!center) return;
    if (mode === 'pin') {
      setDraftPick({ ...center, place });
      navigation.goBack();
      return;
    }
    if (mode === 'address') {
      setDraftPick({ ...center, place });
      const routes = navigation.getState().routes;
      if (routes[routes.length - 2]?.name === 'AddressForm') navigation.goBack();
      else navigation.replace('AddressForm');
      return;
    }
    await setLocation({ ...center, label: shortLabel(place) || t('location.unnamedPlace') });
    setDraftPick(null);
    goToShopping(navigation);
  };

  const showResults = searchFocused && query.trim().length > 0;

  return (
    <View style={styles.root}>
      <View style={styles.mapArea}>
        <AppMap
          ref={map}
          initialCenter={center || INDIA}
          initialZoom={center ? 17 : 4.5}
          onMoveStart={() => setDragging(true)}
          onCenterChange={(c, byUser) => {
            setDragging(false);
            if (byUser) setCenter(c); // programmatic moves (initial load, flyTo) never pick a point
          }}
        />
        <CenterPin lifted={dragging} />
      </View>

      {/* Top: back + search */}
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.searchRow}>
          <IconButton icon="chevron-back" onPress={() => navigation.goBack()} accessibilityLabel={t('common.back')} />
          <View style={[styles.flex, shadows.soft, styles.searchShell]}>
            <SearchBar
              value={query}
              onChangeText={(v) => {
                setQuery(v);
                setSearchFocused(true);
              }}
              placeholder={t('location.searchPlaceholder')}
              autoFocus={!start}
              testID="picker-search"
            />
          </View>
        </View>
        {showResults ? (
          <View style={[styles.results, shadows.raised]}>
            {query.trim().length < 3 ? null : results.isLoading ? (
              <ActivityIndicator color={colors.primary} style={styles.resultsMsg} />
            ) : results.isError ? (
              <AppText variant="bodySm" color={colors.danger} style={styles.resultsMsg}>
                {t('location.searchError')}
              </AppText>
            ) : !results.data?.length ? (
              <AppText variant="bodySm" color={colors.textSecondary} style={styles.resultsMsg}>
                {t('location.noResults')}
              </AppText>
            ) : (
              <FlatList
                data={results.data}
                keyExtractor={(p) => p.id}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <Pressable onPress={() => onPickResult(item)} accessibilityRole="button" accessibilityLabel={item.label} style={({ pressed }) => [styles.result, pressed && styles.pressed]}>
                    <Ionicons name="location-outline" size={18} color={colors.textSecondary} />
                    <View style={styles.flex}>
                      <AppText variant="bodyMedium" numberOfLines={1}>
                        {item.name}
                      </AppText>
                      <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
                        {item.label}
                      </AppText>
                    </View>
                  </Pressable>
                )}
              />
            )}
          </View>
        ) : null}
      </View>

      {/* Bottom: locate + address card */}
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]} pointerEvents="box-none">
        <IconButton icon="locate" onPress={onLocate} disabled={locating} accessibilityLabel={t('location.useCurrent')} style={styles.locate} testID="picker-locate" />
        <View style={[styles.card, shadows.raised]}>
          {center ? (
            <>
              <View style={styles.placeRow}>
                <Ionicons name="location" size={22} color={colors.primary} />
                <View style={styles.flex}>
                  <AppText variant="h3" numberOfLines={1}>
                    {reverse.isFetching && !place ? t('location.findingAddress') : place?.name || t('location.unnamedPlace')}
                  </AppText>
                  <AppText variant="caption" color={colors.textSecondary} numberOfLines={2}>
                    {place?.label || (reverse.isFetching ? ' ' : t('location.addressUnavailable'))}
                  </AppText>
                </View>
              </View>
              {mode !== 'pin' ? (
                <View style={styles.serviceRow}>
                  <ServiceabilityLine query={serviceability} />
                </View>
              ) : null}
              <AppText variant="caption" color={colors.textSecondary} style={styles.hint}>
                {t('location.moveMap')}
              </AppText>
            </>
          ) : (
            <AppText variant="body" color={colors.textSecondary} style={styles.hint}>
              {t('location.searchPlaceholder')}
            </AppText>
          )}
          <Button
            title={mode === 'address' ? t('location.continueDetails') : mode === 'pin' ? t('shop.reg.usePin') : t('location.confirm')}
            onPress={confirm}
            disabled={!center || dragging}
            testID="picker-confirm"
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceMuted },
  // Explicit fill: StyleSheet.absoluteFillObject no longer exists in React Native 0.88, and
  // spreading it silently collapsed the map to zero height on phones.
  mapArea: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  top: { position: 'absolute', left: spacing.lg, right: spacing.lg, top: 0 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  searchShell: { borderRadius: radius.pill },
  flex: { flex: 1 },
  results: { marginTop: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.lg, maxHeight: 320, overflow: 'hidden' },
  resultsMsg: { padding: spacing.lg },
  result: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  pressed: { backgroundColor: colors.surfaceMuted },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.lg },
  locate: { alignSelf: 'flex-end', marginBottom: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  placeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  serviceRow: { flexDirection: 'row', marginTop: spacing.md },
  hint: { marginTop: spacing.sm, marginBottom: spacing.md },
});
