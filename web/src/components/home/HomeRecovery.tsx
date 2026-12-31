import { useState } from 'react';
import { Button } from 'open-design-ui/button';
import {
  recoveryUser, replaceUnassigned, savedRecoveryKey, UNASSIGNED_KEY, withoutText,
} from '../../store/homeRecovery';
import { homeOwnerUnknown } from '../../store/draftScope';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../store/useI18n';

export function HomeRecovery() {
  const key = useAppStore(s => {
    if (!s.standalone) return;
    // A locked composer already displays the unassigned draft after reopening.
    if (s.accountStatus && homeOwnerUnknown(s.accountStatus) && !s.startupHomePrompt.save) return;
    return savedRecoveryKey(s.accountStatus);
  });
  const text = useAppStore(s => {
    const user = s.standalone ? recoveryUser(s.accountStatus) : undefined;
    return user && s.recoveredHome?.user === user ? s.recoveredHome.text : undefined;
  });
  function dismiss() {
    const { preferences, recoveredHome } = useAppStore.getState();
    if (!recoveredHome || recoveredHome.text !== text) return;
    replaceUnassigned(preferences, recoveredHome.text, '');
    useAppStore.setState({ recoveredHome: undefined });
  }
  return (
    <>
      {text && <RecoveredCopy text={text} onDismiss={dismiss} />}
      {key && <SavedRecovery key={key} storageKey={key} />}
    </>
  );
}

// The composer already shows text from this session that has no owner yet.
function composerText(storageKey: string) {
  const { startupHomePrompt } = useAppStore.getState();
  return storageKey === UNASSIGNED_KEY && startupHomePrompt.save ? startupHomePrompt.value ?? '' : '';
}

function SavedRecovery({ storageKey }: { storageKey: string }) {
  const preferences = useAppStore(s => s.preferences);
  const read = () => withoutText(preferences.get(storageKey) ?? '', composerText(storageKey));
  const [text, setText] = useState(() => {
    try { return read(); }
    catch { // fail-open: Unavailable storage must not block the composer.
      return '';
    }
  });
  if (!text) return null;
  function dismiss() {
    if (savedRecoveryKey(useAppStore.getState().accountStatus) !== storageKey) return;
    try {
      const latest = read();
      if (latest !== text) return setText(latest);
      preferences.set(storageKey, composerText(storageKey));
      setText('');
    } catch {
      // fail-open: Keep the recovered text visible if storage is unavailable.
      return;
    }
  }
  return <RecoveredCopy text={text} onDismiss={dismiss} />;
}

function RecoveredCopy({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  const t = useI18n().home;
  return (
    <details className="otv-card otv-card-pad">
      <summary>{t.recoveredWriting}</summary>
      <textarea readOnly aria-label={t.recoveredWriting} value={text} data-testid="home-recovered-draft" />
      <Button type="button" size="sm" variant="secondary" onClick={onDismiss} data-testid="home-dismiss-recovery">
        {t.removeRecovery}
      </Button>
    </details>
  );
}
