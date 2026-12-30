import { homeOwnerUnknown } from '../../store/draftScope';
import { agentDraftScope, homeDraftKey, useAppStore } from '../../store/useAppStore';

// The locally stored identity owns the draft until the account status arrives.
export function useHomeDraftScope() {
  const account = useAppStore(s => s.accountStatus);
  const drafts = useAppStore(s => s.preferences);
  const scope = useAppStore(s => s.startupDraftScope);
  const startup = useAppStore(s => s.startupHomePrompt);
  if (account || !scope) {
    // Text typed before a locked keychain or expired session was reported stays in the composer without an owner.
    const unowned = homeOwnerUnknown(account) && (!account || Boolean(startup.save));
    return {
      drafts, scope: agentDraftScope(account),
      storageKey: unowned ? undefined : homeDraftKey(account), startup: unowned ? startup : undefined,
    };
  }
  return { drafts, scope, storageKey: scope === 'local' ? 'homeDraft' : 'homeDraft.' + scope };
}
