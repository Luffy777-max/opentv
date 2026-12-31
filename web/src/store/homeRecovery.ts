import type { StoreApi } from 'zustand';
import type { AppState } from './useAppStore';
import type { AccountStatus } from '../../../shared/types.ts';
import type { StartupHomePrompt } from '../components/home/homePrompt';
import type { Preferences } from './preferences';
import { agentDraftScope, homeOwnerUnknown, unassignedHomeDraft } from './draftScope';

/** Startup text whose workspace was never confirmed. Kept in memory for the person who typed it. */
export interface RecoveredHome {
  user?: string;
  text: string;
}

// Text typed while a locked keychain or an expired session hides its owner.
export const UNASSIGNED_KEY = unassignedHomeDraft;

export function recoveryKey(account: AccountStatus | null) {
  if (!account?.signedIn || !account.userId || !account.workspaceId || !account.accountScope ||
      account.activeWorkspace?.workspaceId !== account.workspaceId || account.workspaceConfirmationRequired ||
      account.billingWorkspaceUnresolved || account.credentialError || account.reauthRequired ||
      account.loginPending || account.error) return;
  return 'homeDraft.recovery.' + agentDraftScope(account);
}

// Unassigned text can belong to anyone who uses this device, so a signed-in account never sees it.
export function savedRecoveryKey(account: AccountStatus | null) {
  if (!account) return;
  return account.signedIn ? recoveryKey(account) : UNASSIGNED_KEY;
}

export function recoveryUser(account: AccountStatus | null) {
  return account?.signedIn ? account.userId || account.email || account.accountScope : undefined;
}

export function saveHomeRecovery(preferences: Preferences, startup: StartupHomePrompt, account: AccountStatus) {
  const key = recoveryKey(account);
  if (!key || !startup.save || !startup.value || startup.resolved || startup.peerChange ||
      startup.recoveryScope !== account.accountScope) return;
  try {
    const previous = preferences.get(key);
    if (previous !== startup.value) preferences.set(key, previous ? previous + '\n\n' + startup.value : startup.value);
  } catch {
    // fail-open: Storage failure must not prevent the account refresh or write to a different draft.
    return;
  }
  releaseStartup(startup);
}

function releaseStartup(startup: StartupHomePrompt) {
  startup.save = undefined;
  startup.keep?.('');
  startup.keep = undefined;
}

export function withoutText(saved: string, text: string) {
  const padded = '\n\n' + saved + '\n\n';
  const at = text ? padded.lastIndexOf('\n\n' + text + '\n\n') : -1;
  if (at < 0) return saved;
  return [padded.slice(2, at), padded.slice(at + text.length + 4, -2)].filter(Boolean).join('\n\n');
}

// Replace only this session's text. Earlier sessions and other tabs keep theirs.
export function replaceUnassigned(preferences: Preferences, previous: string, next: string) {
  if (previous === next) return;
  try {
    const rest = withoutText(preferences.get(UNASSIGNED_KEY) ?? '', previous);
    preferences.set(UNASSIGNED_KEY, [rest, next].filter(Boolean).join('\n\n'));
  } catch {
    // fail-open: The composer still holds the text when storage is unavailable.
    return;
  }
}

function keepUnassigned(preferences: Preferences, startup: StartupHomePrompt) {
  if (!startup.save || startup.keep) return;
  let kept = '';
  startup.keep = value => {
    replaceUnassigned(preferences, kept, value);
    kept = value;
  };
  startup.keep(startup.value ?? '');
}

// Startup text goes to a draft only once its owner is confirmed. Every account update passes through here.
export function settleHomeOwner(store: StoreApi<AppState>, state: AppState, previous: AppState) {
  if (!homeOwnerUnknown(previous.accountStatus)) return;
  const { accountStatus: next, startupDraftScope, preferences } = state;
  const startup = previous.startupHomePrompt;
  if (homeOwnerUnknown(next)) {
    if (startupDraftScope && !previous.startupDraftScope) state.startupHomePrompt.save?.(startupDraftScope);
    if (next && next !== previous.accountStatus) {
      if (startup !== state.startupHomePrompt) startup.save?.(next);
      else keepUnassigned(preferences, startup);
    }
    return;
  }
  // Any first signed-out result takes the text. A signed-in one must not replace that account's draft.
  if (next && !next.signedIn) startup.save?.(next);
  const text = startup.save ? startup.value : undefined;
  store.setState({
    startupHomePrompt: {},
    ...(text ? { recoveredHome: { user: recoveryUser(next), text } } : {}),
  });
}

// The first project list can still confirm the owner. Nothing else may claim the text before it answers.
export function startupOwnerLookup(store: StoreApi<AppState>) {
  const { bootstrapped, projectsLoaded, startupHomePrompt } = store.getState();
  if (bootstrapped || projectsLoaded || !startupHomePrompt.save) return;
  return new Promise<void>(resolve => {
    const stop = store.subscribe(state => {
      if (!state.projectsLoaded && !state.bootstrapped) return;
      stop();
      resolve();
    });
  });
}

// A failed sign-in may still leave a confirmed guest session. Do not hold up the failure notice while the
// owner lookup is pending.
export async function recheckHomeOwner(store: StoreApi<AppState>, isCurrent: () => boolean) {
  const recheck = async () => {
    const { accountStatus, startupHomePrompt, refreshAccount } = store.getState();
    if (!isCurrent() || !homeOwnerUnknown(accountStatus) || !startupHomePrompt.save) return;
    await refreshAccount(true, { skipModels: true, failedLogin: true });
  };
  const lookup = startupOwnerLookup(store);
  if (lookup) void lookup.then(recheck);
  else await recheck();
}

// Until the peer account resolves, new keystrokes have no verified owner unless a workspace is confirmed.
export function beginPeerHomeChange(store: StoreApi<AppState>) {
  const { accountStatus, startupDraftScope, startupHomePrompt } = store.getState();
  if (!homeOwnerUnknown(accountStatus) || startupDraftScope) return;
  // Text already stored for an owner stays there. Other text waits in place for the result.
  if (startupHomePrompt.resolved) store.setState({ startupHomePrompt: { peerChange: true } });
  else startupHomePrompt.peerChange = true;
}
