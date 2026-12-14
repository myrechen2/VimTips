<script lang="ts">
  // 面板外壳：顶部搜索框（或返回按钮 + 当前页标题）、搜索下拉、视图切换、底部快捷键提示。
  // 顶部栏可以拖动窗口（输入框和按钮除外）；底栏最左边是收起 / 展开主区域的按钮。
  import { onMount } from 'svelte';
  import { app } from './stores/app.svelte';
  import { backend, onWindowMoved } from './lib/backend';
  import SuggestList from './components/SuggestList.svelte';
  import { t, i18n } from './lib/i18n.svelte';
  import { onKeydown } from './keyboard/dispatch';
  import { trackComposition } from './keyboard/ime';
  import ListView from './views/ListView.svelte';
  import DetailView from './views/DetailView.svelte';
  import OriginView from './views/OriginView.svelte';
  import OriginsIndexView from './views/OriginsIndexView.svelte';
  import GrammarView from './views/GrammarView.svelte';
  import KeymapView from './views/KeymapView.svelte';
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
      case 'keymap':
        return t('keymap.title');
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
        if (app.suggestOpen) return [t('status.move'), t('status.open'), t('status.copy', { mod }), t('status.clear'), t('status.help')];
        if (app.collapsed) return [t('status.typeToSearch'), t('status.help')];
        return [t('status.move'), t('status.open'), t('status.copy', { mod }), t('status.category'), t('status.help')];
      case 'detail':
        return [t('status.back'), t('status.scroll'), t('status.nextPrev'), t('status.origin'), t('status.related'), t('status.yank')];
      case 'origin':
        return [t('status.back'), t('status.scroll'), t('status.originsAll')];
      case 'origins':
        return [t('status.back'), t('status.select'), t('status.open')];
      case 'formula':
        return [t('status.back'), t('status.gridMove'), t('status.gridOpen'), t('status.search')];
      case 'keymap':
        return [t('status.back'), t('status.keymapMove'), t('status.keymapOpen'), t('status.keymapType')];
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
    const unlisten = onWindowMoved(onMoved);
    return () => {
      window.removeEventListener('vimtips:focus-search', f);
      unlisten.then((u) => u());
    };
  });

  // ---------- 拖动窗口 ----------
  // 顶部栏带 data-tauri-drag-region="deep"：按住空白处（输入框、按钮除外）即可拖动，由 Tauri 处理。
  // 弹出状态下拖动过，下次就在拖到的位置弹出（设置里的「弹出位置」改为「上次位置」，可以改回去）。
  let dragArmedAt = 0;
  function onHeaderMousedown(e: MouseEvent) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('input, button')) return;
    dragArmedAt = Date.now();
  }
  function onMoved() {
    if (!dragArmedAt || Date.now() - dragArmedAt > 10_000) return;
    dragArmedAt = 0;
    if (!app.pinned && app.settings && app.settings.popupPosition !== 'last') app.saveSettings({ popupPosition: 'last' });
  }

  // ---------- 收起时窗口高度跟着内容走 ----------
  let panel = $state<HTMLElement>();
  /** 收起且在列表视图：窗口高度 = 搜索框 + 下拉 + 底栏；其他视图（详情等）用正常高度 */
  const autoHeight = $derived(app.ready && app.collapsed && app.view === 'list');
  let lastFit: number | null | undefined;
  function fit(h: number | null) {
    if (h === lastFit) return;
    lastFit = h;
    backend.fitHeight(h);
  }
  $effect(() => {
    if (!app.ready) return;
    const el = panel;
    if (!autoHeight || !el) {
      fit(null);
      return;
    }
    const ro = new ResizeObserver(() => fit(Math.ceil(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  });

  /** 点了下拉以外的主区域：先收起下拉 */
  function onMainMousedown(e: MouseEvent) {
    if (app.suggestOpen && !(e.target as HTMLElement).closest('[data-suggest]')) app.suggestDismissed = true;
  }

  $effect(() => {
    // 回到列表时焦点回到搜索框；离开列表时让出焦点，字母键用作导航
    if (app.view === 'list') requestAnimationFrame(() => input?.focus());
    else if (app.view !== 'settings' && app.view !== 'welcome') requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur?.());
  });
</script>

<svelte:window onkeydown={onKeydown} />

<div
  bind:this={panel}
  class="panel"
  class:mac={app.isMac}
  class:compact={app.compact}
  class:auto-height={autoHeight}
  data-theme={theme}
  style:font-size="{app.settings?.fontSize ?? 14}px"
  style:opacity={app.pinned ? (app.settings?.pinnedOpacity ?? 1) : 1}
>
  {#if app.ready}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <header data-tauri-drag-region="deep" title={t('ui.dragTip')} onmousedown={onHeaderMousedown}>
      <span class="grip" aria-hidden="true"></span>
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
          onmousedown={() => (app.suggestDismissed = false)}
          placeholder={t('search.placeholder')}
          title=""
          spellcheck="false"
          autocomplete="off"
          autocapitalize="off"
          role="combobox"
          aria-controls="vimtips-suggest"
          aria-expanded={app.suggestOpen}
        />
      {:else}
        <button class="back" tabindex="-1" title={t('ui.backTip')} onclick={() => app.back()}>
          <span aria-hidden="true">←</span> {t('ui.back')}
        </button>
        <span class="crumb">{crumb}</span>
      {/if}
      <span class="right">
        <button
          class="pin"
          class:on={app.pinned}
          tabindex="-1"
          aria-pressed={app.pinned}
          title={t(app.pinned ? 'ui.pinnedTip' : 'ui.pinTip', { mod })}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => app.togglePinned()}
        >
          <!-- 图钉图标：钉住时实心 + 强调色，未钉住时空心 + 斜放 -->
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
            <path
              d="M9 3h6l-1 6 3 3v2h-4v6l-1 1-1-1v-6H7v-2l3-3z"
              fill={app.pinned ? 'currentColor' : 'none'}
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button class="lang" tabindex="-1" title={t('ui.langSwitch', { mod })} onclick={() => app.toggleLocale()}>{t('ui.langShort')}</button>
      </span>
    </header>

    {#if autoHeight}
      {#if app.suggestOpen}<SuggestList />{/if}
    {:else}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <main onmousedown={onMainMousedown}>
        {#if app.view === 'list'}<ListView />{#if app.suggestOpen}<SuggestList overlay />{/if}
        {:else if app.view === 'detail'}<DetailView />
        {:else if app.view === 'origin'}<OriginView />
        {:else if app.view === 'origins'}<OriginsIndexView />
        {:else if app.view === 'formula'}<GrammarView />
        {:else if app.view === 'keymap'}<KeymapView />
        {:else if app.view === 'settings'}<SettingsView />
        {:else if app.view === 'help'}<HelpView />
        {:else if app.view === 'welcome'}<WelcomeView />
        {/if}
      </main>
    {/if}

    <footer lang={i18n.locale}>
      {#if app.view === 'list'}
        <button
          class="collapse"
          tabindex="-1"
          title={t(app.collapsed ? 'ui.expandTip' : 'ui.collapseTip', { mod })}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => app.toggleCollapsed()}
        >
          <span aria-hidden="true">{app.collapsed ? '▾' : '▴'}</span> {t(app.collapsed ? 'ui.expand' : 'ui.collapse')}
        </button>
      {/if}
      {#if app.toast}<span class="toast {app.toast.tone}">{app.toast.text}</span>
      {:else}
        {#each hints as h (h)}<span>{h}</span>{/each}
      {/if}
    </footer>
  {/if}
</div>

<style>
  .panel { display: flex; flex-direction: column; height: 100vh; background: var(--bg); color: var(--fg); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
  /* 收起时高度由内容决定，窗口跟着它变 */
  .panel.auto-height { height: auto; }
  header { position: relative; display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--border); min-height: 44px; cursor: grab; user-select: none; -webkit-user-select: none; }
  header:active { cursor: grabbing; }
  /* 顶部正中的小横条：提示这里可以拖动 */
  .grip { position: absolute; top: 3px; left: 50%; width: 36px; height: 4px; margin-left: -18px; border-radius: 2px; background: var(--border); pointer-events: none; opacity: 0.7; }
  header:hover .grip { background: var(--muted); }
  header input { flex: 1; min-width: 0; font-size: 1.1em; padding: 6px 8px; border: none; outline: none; background: transparent; color: inherit; cursor: text; user-select: text; -webkit-user-select: text; }
  header button { cursor: pointer; }
  .back { display: inline-flex; align-items: center; gap: 4px; font-size: 0.85em; border: 1px solid var(--border); border-radius: 6px; padding: 2px 8px; white-space: nowrap; }
  .back:hover, .collapse:hover, .lang:hover, .pin:hover { background: var(--selected); }
  .pin { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 22px; border: 1px solid var(--border); border-radius: 4px; color: var(--muted); }
  .pin svg { transform: rotate(35deg); transition: transform 0.12s; }
  .pin.on { color: var(--accent-fg); background: var(--accent); border-color: var(--accent); }
  .pin.on:hover { background: var(--accent); filter: brightness(1.08); }
  .pin.on svg { transform: none; }
  .mode { font-size: 0.75em; color: var(--accent); border: 1px solid var(--accent); border-radius: 4px; padding: 1px 6px; white-space: nowrap; }
  .mode.locked { background: var(--accent); color: var(--accent-fg); }
  .crumb { flex: 1; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 6px 0; }
  .right { display: flex; align-items: center; gap: 6px; }
  .lang { font-size: 0.8em; border: 1px solid var(--border); border-radius: 4px; padding: 0 6px; }
  main { position: relative; flex: 1; min-height: 0; display: flex; }
  footer { display: flex; align-items: center; gap: 14px; padding: 4px 10px; font-size: 0.78em; color: var(--muted); border-top: 1px solid var(--border); white-space: nowrap; overflow: hidden; flex-shrink: 0; }
  .collapse span { font-size: 1.15em; line-height: 1; }
  .collapse { color: var(--fg); border: 1px solid var(--border); border-radius: 4px; padding: 0 6px; margin-left: -4px; flex-shrink: 0; }
  .toast.ok { color: var(--ok); }
  .toast.warn { color: var(--warn); }
  .toast.error { color: var(--danger); }
</style>
