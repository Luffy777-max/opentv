import assert from 'node:assert/strict';
import { test } from 'node:test';
import { storeFixture } from './fixtures/account-store.ts';

const original = { signedIn: true, userId: 'creator', workspaceId: 'one' };
const workspace = { ...original, workspaceId: 'two' };
const other = { ...original, userId: 'another' };
const guest = { signedIn: false };

for (const { scenario, account, expected, clear, peerDraft, peerChange, login, confirmed, retryFailure } of [
  { scenario: 'confirmed edit', account: original, expected: 'new', confirmed: true },
  { scenario: 'confirmed clear', account: original, expected: null, clear: true, confirmed: true },
  { scenario: 'another tab saved', account: original, expected: 'peer\n\nnew', peerDraft: true, confirmed: true },
  { scenario: 'another tab saved before clear', account: original, expected: 'peer', peerDraft: true, clear: true, confirmed: true },
  { scenario: 'unconfirmed owner', account: original, expected: 'old' },
  { scenario: 'unconfirmed clear', account: original, expected: 'old', clear: true },
  { scenario: 'confirmed owner before workspace switch', account: workspace, expected: 'new', confirmed: true },
  { scenario: 'confirmed owner before account switch', account: other, expected: null, confirmed: true, clear: true },
  { scenario: 'silent workspace switch', account: workspace, expected: 'old' },
  { scenario: 'silent account switch', account: other, expected: 'old' },
  { scenario: 'silent workspace switch after clear', account: workspace, expected: 'old', clear: true },
  { scenario: 'silent account switch after clear', account: other, expected: 'old', clear: true },
  { scenario: 'peer switched workspace', account: workspace, expected: 'old', peerChange: true },
  { scenario: 'peer switched account', account: other, expected: 'old', peerChange: true },
  { scenario: 'failed login, signed out', account: guest, expected: 'old', login: true },
  { scenario: 'failed login, signed-out clear', account: guest, expected: 'old', login: true, clear: true },
  { scenario: 'failed login, status retry also fails', account: guest, expected: 'old', login: true, retryFailure: true },
  { scenario: 'failed login, different account', account: other, expected: 'old', login: true },
]) {
  test(`Home draft recovery after an account lookup fails: ${scenario}`, async t => {
    const { store, apiUrl, vite } = await storeFixture(t);
    const { startupHomePrompt } = await vite.ssrLoadModule('/src/components/home/homePrompt.ts');
    const state = store.useAppStore.getState;
    const { preferences, startupHomePrompt: startup } = state();
    const lookup = Promise.withResolvers<void>();
    const projects = Promise.withResolvers<void>();
    let refreshes = 0;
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
        if (++refreshes === 1 && retryFailure) return new Response(null, { status: 503 });
        return Response.json({ account });
      }
      if (url.startsWith(apiUrl('/projects'))) {
        await projects.promise;
        return Response.json({ projects: [], ...(confirmed && { draftScope: JSON.stringify([original.userId, original.workspaceId]) }) });
      }
      return Response.json({ providers: [], projects: [], agents: [], tasks: [], templates: [], models: [] });
    });
    const complete = state().bootstrap();
    const draft = startupHomePrompt(preferences, startup);
    draft.write('new');
    if (clear) draft.write('');
    if (peerDraft) preferences.set(key, 'peer');
    projects.resolve();
    await state().bootstrap('local');
    lookup.resolve();
    await complete;
    assert.equal(state().accountStatus, null);
    if (login) {
      assert.equal(await state().loginOpenDesign(), false);
      if (retryFailure) {
        assert.equal(state().accountStatus, null);
        assert.equal(preferences.get(store.homeDraftKey(guest)), 'local');
        await state().syncAccountOnReturn();
      }
    } else {
      await state().syncAccountOnReturn(peerChange);
    }
    assert.equal(store.homeDraftKey(state().accountStatus), store.homeDraftKey(account));
    assert.equal(preferences.get(store.homeDraftKey(workspace)), 'workspace');
    assert.equal(preferences.get(key), expected);
    assert.equal(preferences.get(store.homeDraftKey(other)), 'other');
    assert.equal(preferences.get(store.homeDraftKey(guest)), account === guest ? (clear ? '' : 'new') : 'local');
  });
}
