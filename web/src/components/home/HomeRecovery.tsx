import { useState } from 'react';
import { Button } from 'open-design-ui/button';
import { recoveryKey } from '../../store/homeRecovery';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../store/useI18n';

export function HomeRecovery() {
  const key = useAppStore(s => s.standalone ? recoveryKey(s.accountStatus) : undefined);
  return key ? <RecoveredText key={key} storageKey={key} /> : null;
}

function RecoveredText({ storageKey }: { storageKey: string }) {
  const t = useI18n().home;
  const preferences = useAppStore(s => s.preferences);
  const [text, setText] = useState(() => {
    try { return preferences.get(storageKey); }
    catch { // fail-open: Unavailable storage must not block the composer.
      return null;
    }
  });
  if (!text) return null;
  function dismiss() {
    if (recoveryKey(useAppStore.getState().accountStatus) !== storageKey) return;
    try {
      const latest = preferences.get(storageKey);
      if (latest !== text) return setText(latest);
      preferences.set(storageKey, '');
      setText(null);
    } catch {
      // fail-open: Keep the recovered text visible if storage is unavailable.
      return;
    }
  }
  return (
    <details className="otv-card otv-card-pad">
      <summary>{t.recoveredWriting}</summary>
      <textarea readOnly aria-label={t.recoveredWriting} value={text} data-testid="home-recovered-draft" />
      <Button type="button" size="sm" variant="secondary" onClick={dismiss} data-testid="home-dismiss-recovery">
        {t.removeRecovery}
      </Button>
    </details>
  );
}
