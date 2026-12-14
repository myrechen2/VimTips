<script lang="ts">
  // 面板外壳：顶部搜索框、视图切换、底部状态栏。
  import { onMount } from 'svelte';
  import { app } from './stores/app.svelte';
  import { t, i18n } from './lib/i18n.svelte';
  import { onKeydown } from './keyboard/dispatch';
  import { trackComposition } from './keyboard/ime';
  import ListView from './views/ListView.svelte';
  import DetailView from './views/DetailView.svelte';
  import GrammarView from './views/GrammarView.svelte';
  import SettingsView from './views/SettingsView.svelte';
  import HelpView from './views/HelpView.svelte';
  import WelcomeView from './views/WelcomeView.svelte';

  let input = $state<HTMLInputElement>();
  const mod = $derived(app.isMac ? '⌘' : 'Ctrl');
  const theme = $derived(app.settings?.theme ?? 'system');
  const modeLabel = $derived(
    app.output.mode === 'keys' ? t('search.modeKeys') : app.output.mode === 'both' ? t('search.modeBoth') : t('search.modeKeyword'),
  );

  function focusSearch() {
    if (app.view !== 'list') return;
    input?.focus();
    input?.select();
  }

  onMount(() => {
    app.init().then(() => requestAnimationFrame(focusSearch));
    const f = () => focusSearch();
    window.addEventListener('vimtips:focus-search', f);
    return () => window.removeEventListener('vimtips:focus-search', f);
  });

  $effect(() => {
    // 回到列表时焦点回到搜索框
    if (app.view === 'list') requestAnimationFrame(() => input?.focus());
  });
</script>

<svelte:window onkeydown={onKeydown} />

<div
  class="panel"
  class:mac={app.isMac}
  data-theme={theme}
  style:font-size="{app.settings?.fontSize ?? 14}px"
  style:opacity={app.pinned ? (app.settings?.pinnedOpacity ?? 1) : 1}
>
  {#if app.ready}
    <header data-tauri-drag-region={app.pinned ? '' : undefined}>
      {#if app.view === 'list'}
        <span class="mode" title={app.forcedMode ? t('search.forced') : ''}>{modeLabel}{app.forcedMode ? ' 🔒' : ''}</span>
        <input
          bind:this={input}
          use:trackComposition
          value={app.query}
          oninput={(e) => app.setQuery(e.currentTarget.value)}
          placeholder={t('search.placeholder')}
          spellcheck="false"
          autocomplete="off"
        />
      {:else}
        <span class="crumb">{app.view === 'detail' ? app.entry(app.detailId)?.title : ''}</span>
      {/if}
      <span class="right">
        {#if app.pinned}<span class="pin" title={t('status.pinned')}>📌</span>{/if}
        <button class="lang" tabindex="-1" onclick={() => app.toggleLocale()}>{i18n.locale === 'zh-CN' ? '中' : 'EN'}</button>
      </span>
    </header>

    <main>
      {#if app.view === 'list'}<ListView />
      {:else if app.view === 'detail'}<DetailView />
      {:else if app.view === 'formula'}<GrammarView />
      {:else if app.view === 'settings'}<SettingsView />
      {:else if app.view === 'help'}<HelpView />
      {:else if app.view === 'welcome'}<WelcomeView />
      {/if}
    </main>

    <footer>
      {#if app.toast}<span class="toast">{app.toast}</span>
      {:else if app.view === 'list'}
        <span>{t('status.move')}</span><span>{t('status.open')}</span><span>{t('status.copy', { mod })}</span><span>{t('status.category')}</span><span>{t('status.help')}</span>
      {:else if app.view === 'detail'}
        <span>{t('status.back')}</span><span>{t('status.scroll')}</span><span>{t('status.nextPrev')}</span><span>{t('status.yank')}</span>
      {:else}
        <span>{t('status.back')}</span>
      {/if}
    </footer>
  {/if}
</div>

<style>
  .panel { display: flex; flex-direction: column; height: 100vh; background: var(--bg); color: var(--fg); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
  header { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--border); }
  header input { flex: 1; font-size: 1.1em; padding: 6px 8px; border: none; outline: none; background: transparent; color: inherit; }
  .mode { font-size: 0.75em; color: var(--accent); border: 1px solid var(--accent); border-radius: 4px; padding: 1px 6px; white-space: nowrap; }
  .crumb { flex: 1; font-weight: 600; }
  .right { display: flex; align-items: center; gap: 6px; }
  .lang { font-size: 0.8em; border: 1px solid var(--border); border-radius: 4px; padding: 0 6px; }
  main { flex: 1; min-height: 0; display: flex; }
  footer { display: flex; gap: 14px; padding: 4px 10px; font-size: 0.78em; color: var(--muted); border-top: 1px solid var(--border); white-space: nowrap; overflow: hidden; }
  .toast { color: var(--ok); }
</style>
