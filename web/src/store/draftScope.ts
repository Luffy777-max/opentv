import type { StoreApi } from 'zustand';
import type { AppState } from './useAppStore';
import type { AccountStatus } from '../../../shared/types.ts';

// A re-authorization restores the same person's draft, but never resumes the send.
export function agentDraftScope(account: AccountStatus | null) {
  if (!account?.signedIn) return 'local';
  return JSON.stringify([account.userId || account.email || account.accountScope, account.workspaceId]);
}

// The hosted shell stores these logical draft slots in one session-only record.
export function homeDraftKey(account: AccountStatus | null) {
  if (!account) return;
  if (!account.signedIn) return 'homeDraft';
  return account.userId || account.email ? 'homeDraft.' + agentDraftScope(account) : undefined;
}

export function agentDraftKey(projectId?: string | null, canvasId?: string, sessionId?: string) {
  return JSON.stringify([projectId, canvasId, sessionId]);
}

// Until the peer account resolves, new keystrokes have no verified owner unless a workspace is confirmed.
export function beginPeerHomeChange(store: StoreApi<AppState>) {
  const { accountStatus, startupDraftScope, startupHomePrompt } = store.getState();
  if (accountStatus || startupDraftScope) return;
  // Text already stored for an owner stays there. Other text waits in place for the result.
  if (startupHomePrompt.resolved) store.setState({ startupHomePrompt: { peerChange: true } });
  else startupHomePrompt.peerChange = true;
}
