import assert from 'node:assert/strict';
import { test } from 'node:test';
import { storeFixture } from './fixtures/account-store.ts';

const original = { signedIn: true, userId: 'creator', workspaceId: 'one' };
const workspace = { ...original, workspaceId: 'two' };
const other = { ...original, userId: 'another' };
const guest = { signedIn: false };

for (const { scenario, account, expected, clear, peerDraft, peerChange, login } of [
  { scenario: 'edit', account: original, expected: 'new' },
  { scenario: 'clear', account: original, expected: null, clear: true },
  { scenario: 'another tab saved', account: original, expected: 'peer\n\nnew', peerDraft: true },
  { scenario: 'another tab saved before clear', account: original, expected: 'peer', peerDraft: true, clear: true },
  { scenario: 'peer switched workspace', account: workspace, expected: 'old', peerChange: true },
  { scenario: 'peer switched account', account: other, expected: 'old', peerChange: true },
  { scenario: 'failed login, signed out', account: guest, expected: 'old', login: true },
  { scenario: 'failed login, different account', account: other, expected: 'old', login: true },
]) {
  test(`Home draft recovery after an account lookup fails: ${scenario}`, async t => {
    const { store, apiUrl, vite } = await storeFixture(t);
    const { startupHomePrompt } = await vite.ssrLoadModule('/src/components/home/homePrompt.ts');
    const state = store.useAppStore.getState;
    const { preferences, startupHomePrompt: startup } = state();
    const lookup = Promise.withResolvers<void>();
    const key = store.homeDraftKey(original);
    preferences.set(key, 'old');
    preferences.set(store.homeDraftKey(workspace), 'workspace');
    preferences.set(store.homeDraftKey(other), 'other');
    preferences.set(store.homeDraftKey(guest), 'local');
    t.mock.method(globalThis, 'fetch', async (url: string) => {
      if (url === apiUrl('/account/status')) {
        await lookup.promise;
        return new Response(null, { status: 503 });
      }
      if (url === apiUrl('/account/login')) return new Response(null, { status: 500 });
      if (url === apiUrl('/account/status?refresh=true')) {
        return Response.json({ account });
      }
      return Response.json({ providers: [], projects: [], agents: [], tasks: [], templates: [], models: [] });
    });
    const complete = state().bootstrap();
    await state().bootstrap('local');
    const draft = startupHomePrompt(preferences, startup);
    draft.write('new');
    if (clear) draft.write('');
    if (peerDraft) preferences.set(key, 'peer');
    lookup.resolve();
    await complete;
    assert.equal(state().accountStatus, null);
    if (login) {
      assert.equal(await state().loginOpenDesign(), false);
    } else {
      await state().syncAccountOnReturn(peerChange);
    }
    assert.equal(store.homeDraftKey(state().accountStatus), store.homeDraftKey(account));
    assert.equal(preferences.get(store.homeDraftKey(workspace)), 'workspace');
    assert.equal(preferences.get(key), expected);
    assert.equal(preferences.get(store.homeDraftKey(other)), 'other');
    assert.equal(preferences.get(store.homeDraftKey(guest)), account === guest ? 'new' : 'local');
  });
}
