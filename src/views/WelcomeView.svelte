<script lang="ts">
  // 首次启动：提示当前快捷键，询问一次开机自启（Y / N）
  import { app } from '../stores/app.svelte';
  import { backend } from '../lib/backend';
  import { t } from '../lib/i18n.svelte';
  import { displayAccelerator } from '../lib/hotkey';

  const hotkey = $derived(app.boot?.hotkey.active);

  async function answer(yes: boolean) {
    if (yes) await backend.setAutostart(true);
    await app.saveSettings({ autostartAsked: true });
    await backend.finishFirstRun();
    app.view = 'list';
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'y' || e.key === 'Y') answer(true);
    if (e.key === 'n' || e.key === 'N') answer(false);
  }
</script>

<svelte:window {onkeydown} />

<article class="welcome">
  <h1>{t('welcome.title')}</h1>
  <p>{hotkey ? t('welcome.hotkey', { hotkey: displayAccelerator(hotkey, app.isMac) }) : t('welcome.noHotkey')}</p>
  <p>{t('welcome.autostartQuestion')}</p>
  <div class="buttons">
    <button class="primary" onclick={() => answer(true)}>{t('welcome.yes')}</button>
    <button onclick={() => answer(false)}>{t('welcome.no')}</button>
  </div>
</article>

<style>
  .welcome { padding: 30px; flex: 1; }
  .buttons { display: flex; gap: 10px; margin-top: 16px; }
  .buttons button { border: 1px solid var(--border); border-radius: 6px; padding: 6px 14px; }
  .primary { background: var(--accent); color: var(--accent-fg); }
</style>
