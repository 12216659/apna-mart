// The code panel says "on WhatsApp" only when the API says the code went there.
import { render, screen } from '@testing-library/react-native';

import '../i18n';
import PhoneOtpPanel from '../components/common/PhoneOtpPanel';
import { LanguageProvider } from '../context/LanguageContext';

const otp = (channel) => ({ sent: { phoneMasked: '+91 98•••••210', channel }, code: '', wait: 20, setCode: () => {}, setError: () => {} });

it.each([
  ['whatsapp', /Sent on WhatsApp to \+91 98•••••210/],
  [null, /^Sent to \+91 98•••••210/],
])('channel %s', async (channel, text) => {
  await render(<PhoneOtpPanel otp={otp(channel)} />, { wrapper: LanguageProvider });
  expect(await screen.findByText(text)).toBeTruthy();
});
