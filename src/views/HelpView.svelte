<script lang="ts">
  // 快捷键帮助（F1）：按视图分组列出所有快捷键，文字全部来自翻译文件。
  import { app } from '../stores/app.svelte';
  import { t } from '../lib/i18n.svelte';

  const mod = $derived(app.isMac ? '⌘' : 'Ctrl');
  const groups = $derived<{ title: string; rows: [string, string][] }[]>([
    {
      title: t('help.list'),
      rows: [
        ['abc  dG  :%s', 'search'],
        ['↑ ↓  Ctrl+P / Ctrl+N  Ctrl+K / Ctrl+J', 'move'],
        ['PageUp / PageDown', 'page'],
        ['Enter', 'open'],
        [`${mod}+Enter`, 'copy'],
        ['Tab / Shift+Tab', 'category'],
        [`${mod}+0 … ${mod}+9`, 'jumpCategory'],
        [`${mod}+M`, 'modeLock'],
        [`${mod}+E`, 'collapse'],
      ],
    },
    {
      title: t('help.detail'),
      rows: [
        ['j / k  ↑ ↓  Space  g / G', 'scroll'],
        ['Esc  h  Backspace', 'back'],
        ['n / p', 'nextPrev'],
        ['Tab / Shift+Tab, Enter', 'related'],
        [`y  ${mod}+C`, 'yank'],
        ['o', 'origin'],
        ['/', 'toSearch'],
      ],
    },
    {
      title: t('help.origin'),
      rows: [
        ['a', 'allOrigins'],
        ['Esc  h  Backspace', 'back'],
      ],
    },
    {
      title: t('help.formula'),
      rows: [
        ['h j k l  ← ↓ ↑ →  0 / $  g / G', 'gridMove'],
        ['Enter', 'gridOpen'],
        ['/', 'toSearch'],
      ],
    },
    {
      title: t('help.keymap'),
      rows: [
        ['← → ↑ ↓  Tab', 'keymapMove'],
        ['Enter  Space', 'keymapOpen'],
        ['a  D  $  :  …', 'keymapType'],
        ['Esc', 'keymapClose'],
      ],
    },
    {
      title: t('help.global'),
      rows: [
        [`${mod}+D`, 'favorite'],
        [`${mod}+G`, 'formula'],
        [`${mod}+O`, 'origins'],
        [`${mod}+B`, 'keymap'],
        [`${mod}+T`, 'pin'],
        [`${mod}+L`, 'lang'],
        [`${mod}+,`, 'settings'],
        ['F1', 'help'],
        ['Esc', 'escape'],
      ],
    },
  ]);
</script>

<article class="help" data-scroll>
  <div class="groups">
    {#each groups as g (g.title)}
      <section>
        <h3>{g.title}</h3>
        <table>
          <tbody>
            {#each g.rows as [keys, action] (keys + action)}<tr><td><code>{keys}</code></td><td>{t(`help.action.${action}`)}</td></tr>{/each}
          </tbody>
        </table>
      </section>
    {/each}
  </div>
  <h3>{t('help.about')}</h3>
  <p>VimTips · {t('help.version', { version: app.boot?.version ?? '' })}</p>
  <p class="muted">{t('help.dataDir', { dir: app.boot?.dataDir ?? '' })}</p>
</article>

<style>
  .help { overflow-y: auto; padding: 6px 18px 18px; flex: 1; }
  .groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(440px, 1fr)); gap: 0 28px; }
  h3 { font-size: 0.85em; color: var(--muted); font-weight: 600; margin: 12px 0 4px; }
  table { border-collapse: collapse; width: 100%; }
  td { padding: 2px 12px 2px 0; vertical-align: top; }
  td:first-child { width: 46%; }
  code { font-family: var(--mono); font-size: 0.9em; }
  .muted { color: var(--muted); }
</style>
