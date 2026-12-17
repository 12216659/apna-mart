import { Component } from 'react';
import { StyleSheet, View } from 'react-native';
import { withTranslation } from 'react-i18next';

import AppText from './AppText';
import Button from './Button';
import { colors, spacing } from '../../theme';

/** Root error boundary: never a white screen. Logs only in development (no PII in release logs). */
class ErrorBoundaryBase extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    if (__DEV__) console.error('[ErrorBoundary]', error, info?.componentStack);
    // F12/F13: forward to crash reporting (e.g. Sentry) once configured.
  }

  reset = () => this.setState({ error: null });

  render() {
    const { t, children } = this.props;
    if (!this.state.error) return children;
    return (
      <View style={styles.wrap} accessibilityRole="alert">
        <AppText variant="h1" align="center">
          {t('errors.errorBoundaryTitle')}
        </AppText>
        <AppText variant="body" color={colors.textSecondary} align="center" style={styles.body}>
          {t('errors.errorBoundaryBody')}
        </AppText>
        <Button title={t('common.retry')} onPress={this.reset} fullWidth={false} style={styles.btn} />
      </View>
    );
  }
}

export default withTranslation()(ErrorBoundaryBase);

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, backgroundColor: colors.background },
  body: { marginTop: spacing.sm, marginBottom: spacing.xxl, maxWidth: 340 },
  btn: { alignSelf: 'center' },
});
