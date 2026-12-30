import type { StoreApi } from 'zustand';
import type { AppState } from './useAppStore';
import type { AccountStatus } from '../../../shared/types.ts';
import type { StartupHomePrompt } from '../components/home/homePrompt';
import type { Preferences } from './preferences';
import { agentDraftScope } from './draftScope';

export function recoveryKey(account: AccountStatus | null) {
  if (!account?.signedIn || !account.userId || !account.workspaceId || !account.accountScope ||
      account.activeWorkspace?.workspaceId !== account.workspaceId || account.workspaceConfirmationRequired ||
      account.billingWorkspaceUnresolved || account.credentialError || account.reauthRequired ||
      account.loginPending || account.error) return;
  return 'homeDraft.recovery.' + agentDraftScope(account);
}

export function saveHomeRecovery(preferences: Preferences, startup: StartupHomePrompt, account: AccountStatus) {
  const key = recoveryKey(account);
  if (!key || !startup.value || startup.resolved || startup.peerChange ||
      startup.recoveryScope !== account.accountScope) return;
  try {
    const previous = preferences.get(key);
    if (previous !== startup.value) preferences.set(key, previous ? previous + '\n\n' + startup.value : startup.value);
  } catch {
    // fail-open: Storage failure must not prevent the account refresh or write to a different draft.
    return;
  }
}

// Until the peer account resolves, new keystrokes have no verified owner unless a workspace is confirmed.
export function beginPeerHomeChange(store: StoreApi<AppState>) {
  const { accountStatus, startupDraftScope, startupHomePrompt } = store.getState();
  if (accountStatus || startupDraftScope) return;
  // Text already stored for an owner stays there. Other text waits in place for the result.
  if (startupHomePrompt.resolved) store.setState({ startupHomePrompt: { peerChange: true } });
  else startupHomePrompt.peerChange = true;
}
