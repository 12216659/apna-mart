// Help screen: support contacts (set by Apna Mart), a message form and earlier requests with replies.
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import Button from './Button';
import Card from './Card';
import Chip from './Chip';
import InlineAlert from './InlineAlert';
import Input from './Input';
import SectionHeader from './SectionHeader';
import { useToast } from './Toast';
import { useLanguage } from '../../context/LanguageContext';
import { useSupportContacts, useSupportRequests } from '../../hooks/useSupport';
import { errorMessage } from '../../utils/errorMessage';
import { formatDateTime } from '../../utils/format';
import { colors, spacing } from '../../theme';

const TOPICS = ['order', 'payment', 'account', 'feedback', 'other'];
const MIN = 10;

function Contacts() {
  const { data } = useSupportContacts();
  if (!data?.phone && !data?.email) return null;
  return (
    <Card style={styles.gap}>
      {data.phone ? <Button title={data.phone} variant="secondary" icon="call-outline" onPress={() => Linking.openURL(`tel:${data.phone.replace(/\s/g, '')}`)} testID="support-call" /> : null}
      {data.email ? <Button title={data.email} variant="secondary" icon="mail-outline" onPress={() => Linking.openURL(`mailto:${data.email}`)} style={data.phone && styles.gap} testID="support-email" /> : null}
      {data.hours ? (
        <AppText variant="caption" color={colors.textSecondary} style={styles.gap}>
          {data.hours}
        </AppText>
      ) : null}
    </Card>
  );
}

export default function SupportSection({ orderId }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const toast = useToast();
  const { requests, send } = useSupportRequests();
  const [topic, setTopic] = useState(orderId ? 'order' : null);
  const [message, setMessage] = useState('');

  const submit = async () => {
    try {
      const { reference } = await send.mutateAsync({ topic, message: message.trim(), orderId });
      setMessage('');
      toast.show(t('support.sent', { reference }), 'success', 4000);
    } catch {
      // shown above the form
    }
  };

  return (
    <>
      <SectionHeader title={t('help.contact')} />
      <Contacts />
      <Card style={styles.gap}>
        <AppText variant="label">{t('support.about')}</AppText>
        <View style={styles.topics}>
          {TOPICS.map((k) => (
            <Chip key={k} label={t(`support.topics.${k}`)} selected={topic === k} onPress={() => setTopic(k)} testID={`support-topic-${k}`} />
          ))}
        </View>
        <InlineAlert message={send.error ? errorMessage(send.error, t) : ''} />
        <Input label={t('support.message')} value={message} onChangeText={setMessage} placeholder={t('support.placeholder')} hint={t('support.hint')} multiline maxLength={1000} testID="support-message" />
        <Button title={t('support.send')} onPress={submit} loading={send.isPending} disabled={!topic || message.trim().length < MIN} testID="support-send" />
      </Card>

      {requests.length ? (
        <>
          <SectionHeader title={t('support.mine')} />
          {requests.map((r) => (
            <Card key={r.id} style={styles.gap}>
              <AppText variant="label">{`${r.reference} · ${t(`support.status.${r.status}`)}`}</AppText>
              <AppText variant="caption" color={colors.textSecondary}>
                {[t(`support.topics.${r.topic}`), r.orderNumber, formatDateTime(r.createdAt, lang)].filter(Boolean).join(' · ')}
              </AppText>
              <AppText variant="body" style={styles.gap}>
                {r.message}
              </AppText>
              {r.reply ? <InlineAlert tone="info" message={t('support.reply', { reply: r.reply })} style={styles.gap} /> : null}
            </Card>
          ))}
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: spacing.sm },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.md },
});
