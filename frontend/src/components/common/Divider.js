import { View } from 'react-native';

import { colors, spacing } from '../../theme';

export default function Divider({ spacing: gap = spacing.md, style }) {
  return <View style={[{ height: 1, backgroundColor: colors.border, marginVertical: gap }, style]} />;
}
