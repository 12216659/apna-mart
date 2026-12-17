// A signal from the backend refreshes what is on screen; several at once count as one; it stops on leaving.
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { LiveUpdates } from '../hooks/useLiveUpdates';
import * as live from '../services/liveService';

const mockRefresh = jest.fn();
let mockUser = { id: 'usr_1', role: 'customer' };
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../context/NotificationContext', () => ({ useNotifications: () => ({ refresh: mockRefresh }) }));
jest.mock('../services/liveService', () => ({ getLiveAddress: jest.fn(), listen: jest.fn() }));

const ADDRESS = { url: 'https://x.supabase.co', key: 'k', topic: 't' };
const open = async () => {
  const qc = new QueryClient();
  const invalidate = jest.spyOn(qc, 'invalidateQueries');
  const view = await render(<QueryClientProvider client={qc}><LiveUpdates /></QueryClientProvider>);
  return { view, invalidate };
};
beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: 'usr_1', role: 'customer' };
});

it('refreshes once for a burst of signals and stops when signed out', async () => {
  const stop = jest.fn();
  live.getLiveAddress.mockResolvedValue(ADDRESS);
  live.listen.mockReturnValue(stop);
  const { view, invalidate } = await open();
  await waitFor(() => expect(live.listen).toHaveBeenCalledWith(ADDRESS, expect.any(Function)));
  const signal = live.listen.mock.calls[0][1];
  await act(async () => [1, 2, 3].forEach(signal));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['order'] });
  await view.unmount();
  expect(stop).toHaveBeenCalledTimes(1);
});

it('stays on polling when live updates are unavailable, and for admins', async () => {
  live.getLiveAddress.mockResolvedValue({ topic: null });
  await open();
  await waitFor(() => expect(live.getLiveAddress).toHaveBeenCalledTimes(1));
  mockUser = { id: 'usr_2', role: 'admin' };
  await open();
  expect(live.getLiveAddress).toHaveBeenCalledTimes(1);
  expect(live.listen).not.toHaveBeenCalled();
});
