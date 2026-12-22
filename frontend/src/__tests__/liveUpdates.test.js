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

const ADDRESS = { url: 'https://x.supabase.co', key: 'k', topic: 't', catalogTopic: 'c' };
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
  await waitFor(() => expect(live.listen).toHaveBeenCalledWith(ADDRESS, expect.any(Function), expect.any(Function)));
  const signal = live.listen.mock.calls[0][1];
  await act(async () => [1, 2, 3].forEach(signal));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['order'] });
  await view.unmount();
  expect(stop).toHaveBeenCalledTimes(1);
});

it('stays on polling when live updates are unavailable', async () => {
  live.getLiveAddress.mockResolvedValue({ topic: null });
  await open();
  await waitFor(() => expect(live.getLiveAddress).toHaveBeenCalledTimes(1));
  expect(live.listen).not.toHaveBeenCalled();
});

it('admins listen too, and their pages refresh on a signal', async () => {
  mockUser = { id: 'usr_2', role: 'admin' };
  live.getLiveAddress.mockResolvedValue(ADDRESS);
  live.listen.mockReturnValue(jest.fn());
  const { invalidate } = await open();
  await waitFor(() => expect(live.listen).toHaveBeenCalledTimes(1));
  await act(async () => live.listen.mock.calls[0][1]());
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['admin'] }));
});

it('a shop change refreshes the shops, products and lists people are looking at', async () => {
  live.getLiveAddress.mockResolvedValue(ADDRESS);
  live.listen.mockReturnValue(jest.fn());
  const { invalidate } = await open();
  await waitFor(() => expect(live.listen).toHaveBeenCalledTimes(1));
  const shopChanged = live.listen.mock.calls[0][2];
  await act(async () => [1, 2].forEach(shopChanged));
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['storeProducts'] }));
  const keys = invalidate.mock.calls.map(([q]) => q.queryKey[0]);
  expect(keys).toEqual(expect.arrayContaining(['home', 'stores', 'store', 'storeProduct', 'search', 'favourites', 'shop', 'admin']));
  expect(keys.filter((k) => k === 'store')).toHaveLength(1); // a burst counts once
  expect(mockRefresh).not.toHaveBeenCalled(); // not about this person's orders or notifications
});
