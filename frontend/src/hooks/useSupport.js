// Support contacts and the signed-in person's own requests.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import * as supportService from '../services/supportService';

export const useSupportContacts = () => useQuery({ queryKey: ['support'], queryFn: ({ signal }) => supportService.getSupport({ signal }) });

export function useSupportRequests() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const queryKey = ['supportRequests', user?.id];
  const list = useQuery({ queryKey, queryFn: ({ signal }) => supportService.getRequests({ signal }), enabled: Boolean(user) });
  const send = useMutation({ mutationFn: supportService.sendRequest, onSuccess: () => qc.invalidateQueries({ queryKey }) });
  return { requests: list.data?.items ?? [], send };
}
