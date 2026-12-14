<script lang="ts">
  // 面板外壳：顶部搜索框（或当前页标题）、视图切换、底部快捷键提示。
  import { onMount } from 'svelte';
  import { app } from './stores/app.svelte';
  import { t, i18n } from './lib/i18n.svelte';
  import { onKeydown } from './keyboard/dispatch';
  import { trackComposition } from './keyboard/ime';
  import ListView from './views/ListView.svelte';
  import DetailView from './views/DetailView.svelte';
  import OriginView from './views/OriginView.svelte';
  import OriginsIndexView from './views/OriginsIndexView.svelte';
  import GrammarView from './views/GrammarView.svelte';
  import SettingsView from './views/SettingsView.svelte';
  import HelpView from './views/HelpView.svelte';
  import WelcomeView from './views/WelcomeView.svelte';

  let input = $state<HTMLInputElement>();
  const mod = $derived(app.isMac ? '⌘' : 'Ctrl');
  const theme = $derived(app.settings?.theme ?? 'system');
  const modeLabel = $derived.by(() => {
    const m = app.forcedMode ?? app.output.mode;
    return m === 'keys' ? t('search.modeKeys') : m === 'both' ? t('search.modeBoth') : t('search.modeKeyword');
  });

  /** 非列表视图的标题 */
  const crumb = $derived.by(() => {
    switch (app.view) {
      case 'detail':
        return app.detail?.title ?? '';
      case 'origin':
        return `${app.detail?.title ?? ''} · ${t('origin.title')}`;
      case 'origins':
        return t('origins.title');
      case 'formula':
        return app.bundle?.formula.title ?? t('category.formula');
      case 'settings':
        return t('settings.title');
      case 'help':
        return t('help.title');
      default:
        return '';
    }
  });

  /** 底部状态栏：当前视图可用的 4 到 5 个快捷键 */
  const hints = $derived.by(() => {
    switch (app.view) {
      case 'list':
        return [t('status.move'), t('status.open'), t('status.copy', { mod }), t('status.category'), t('status.help')];
      case 'detail':
        return [t('status.back'), t('status.scroll'), t('status.nextPrev'), t('status.origin'), t('status.related'), t('status.yank')];
      case 'origin':
        return [t('status.back'), t('status.scroll'), t('status.originsAll')];
      case 'origins':
        return [t('status.back'), t('status.select'), t('status.open')];
      case 'formula':
        return [t('status.back'), t('status.gridMove'), t('status.gridOpen'), t('status.search')];
      case 'settings':
        return [t('status.back'), t('status.settingsMove'), t('status.settingsAdjust'), t('status.settingsToggle')];
      case 'help':
        return [t('status.back'), t('status.scroll')];
      default:
        return [];
    }
  });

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
    // 回到列表时焦点回到搜索框；离开列表时让出焦点，字母键用作导航
    if (app.view === 'list') requestAnimationFrame(() => input?.focus());
    else if (app.view !== 'settings' && app.view !== 'welcome') requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur?.());
  });
</script>

<svelte:window onkeydown={onKeydown} />

<div
  class="panel"
  class:mac={app.isMac}
  class:compact={app.compact}
  data-theme={theme}
  style:font-size="{app.settings?.fontSize ?? 14}px"
  style:opacity={app.pinned ? (app.settings?.pinnedOpacity ?? 1) : 1}
>
  {#if app.ready}
    <header data-tauri-drag-region={app.pinned ? '' : undefined}>
      {#if app.view === 'list'}
        <span class="mode" class:locked={!!app.forcedMode} title={app.forcedMode ? t('search.forced', { mod }) : ''}>
          {modeLabel}{#if app.forcedMode}<span aria-hidden="true"> 🔒</span>{/if}
        </span>
        <input
          bind:this={input}
          data-search-input
          use:trackComposition
          value={app.query}
          oninput={(e) => app.setQuery(e.currentTarget.value)}
          placeholder={t('search.placeholder')}
          spellcheck="false"
          autocomplete="off"
          autocapitalize="off"
        />
      {:else}
        <span class="crumb" data-tauri-drag-region={app.pinned ? '' : undefined}>{crumb}</span>
      {/if}
      <span class="right">
        {#if app.pinned}<span class="pin" title={t('ui.pinTip', { mod })}>📌</span>{/if}
        <button class="lang" tabindex="-1" title={t('ui.langSwitch', { mod })} onclick={() => app.toggleLocale()}>{t('ui.langShort')}</button>
      </span>
    </header>

    <main>
      {#if app.view === 'list'}<ListView />
      {:else if app.view === 'detail'}<DetailView />
      {:else if app.view === 'origin'}<OriginView />
      {:else if app.view === 'origins'}<OriginsIndexView />
      {:else if app.view === 'formula'}<GrammarView />
      {:else if app.view === 'settings'}<SettingsView />
      {:else if app.view === 'help'}<HelpView />
      {:else if app.view === 'welcome'}<WelcomeView />
      {/if}
    </main>

    <footer lang={i18n.locale}>
      {#if app.toast}<span class="toast {app.toast.tone}">{app.toast.text}</span>
      {:else}
        {#each hints as h (h)}<span>{h}</span>{/each}
      {/if}
    </footer>
  {/if}
</div>

<style>
  .panel { display: flex; flex-direction: column; height: 100vh; background: var(--bg); color: var(--fg); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
  header { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--border); min-height: 44px; }
  header input { flex: 1; min-width: 0; font-size: 1.1em; padding: 6px 8px; border: none; outline: none; background: transparent; color: inherit; }
  .mode { font-size: 0.75em; color: var(--accent); border: 1px solid var(--accent); border-radius: 4px; padding: 1px 6px; white-space: nowrap; }
  .mode.locked { background: var(--accent); color: var(--accent-fg); }
  .crumb { flex: 1; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 6px 0; }
  .right { display: flex; align-items: center; gap: 6px; }
  .lang { font-size: 0.8em; border: 1px solid var(--border); border-radius: 4px; padding: 0 6px; }
  main { flex: 1; min-height: 0; display: flex; }
  footer { display: flex; gap: 14px; padding: 4px 10px; font-size: 0.78em; color: var(--muted); border-top: 1px solid var(--border); white-space: nowrap; overflow: hidden; }
  .toast.ok { color: var(--ok); }
  .toast.warn { color: var(--warn); }
  .toast.error { color: var(--danger); }
</style>
