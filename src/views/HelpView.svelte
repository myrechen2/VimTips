<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t } from '../lib/i18n.svelte';
  const mod = $derived(app.isMac ? '⌘' : 'Ctrl');
  const rows = $derived([
    ['↑ ↓ / Ctrl+P Ctrl+N / Ctrl+K Ctrl+J', 'status.move'],
    ['Enter', 'status.open'],
    [`${mod}+Enter`, 'status.copy'],
    ['Tab / Shift+Tab', 'status.category'],
    [`${mod}+0 … ${mod}+9`, 'category.all'],
    [`${mod}+G`, 'category.formula'],
    [`${mod}+M`, 'search.modeKeys'],
    [`${mod}+D`, 'category.favorites'],
    [`${mod}+T`, 'tray.pin'],
    [`${mod}+L`, 'tray.language'],
    [`${mod}+,`, 'settings.title'],
    ['Esc', 'status.back'],
  ]);
</script>

<article class="help">
  <h1>{t('help.title')}</h1>
  <table>
    <tbody>
      {#each rows as [keys, label] (keys)}<tr><td><code>{keys}</code></td><td>{t(label, { mod })}</td></tr>{/each}
    </tbody>
  </table>
  <h3>{t('help.about')}</h3>
  <p>VimTips · {t('help.version', { version: app.boot?.version ?? '' })}</p>
  <p class="muted">{t('help.dataDir', { dir: app.boot?.dataDir ?? '' })}</p>
</article>

<style>
  .help { overflow-y: auto; padding: 10px 18px; flex: 1; }
  h1 { font-size: 1.15em; }
  td { padding: 3px 12px 3px 0; }
  code { font-family: var(--mono); }
  .muted { color: var(--muted); }
</style>
