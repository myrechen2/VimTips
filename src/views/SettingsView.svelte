<script lang="ts">
  // 设置页：纯键盘可用。↑↓ / j k 在设置项之间移动，←→ / h l 调整，Enter / 空格 切换或执行，Esc 返回。
  // Tab 也能在控件间移动。每一行都是一个可聚焦的元素（data-setting-row）。
  import { onMount } from 'svelte';
  import { app } from '../stores/app.svelte';
  import { t, i18n, LOCALES } from '../lib/i18n.svelte';
  import { settingKeys } from '../keyboard/settingKeys';
  import type { Settings } from '../lib/backend';
  import type { Locale } from '../content/types';
  import HotkeyRecorder from '../components/HotkeyRecorder.svelte';

  type Option<T> = { value: T; label: string };
  type Row =
    | { kind: 'choice'; id: string; label: string; options: Option<unknown>[]; value: unknown; set: (v: never) => void; hint?: string }
    | { kind: 'toggle'; id: string; label: string; value: boolean; set: (v: boolean) => void; hint?: string }
    | { kind: 'range'; id: string; label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; set: (v: number) => void; hint?: string }
    | { kind: 'action'; id: string; label: string; button: string; run: () => void; hint?: string };

  const s = $derived(app.settings);

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const sections = $derived.by<{ title: string; rows: Row[] }[]>(() => {
    if (!s) return [];
    return [
      {
        title: t('settings.section.general'),
        rows: [
          {
            kind: 'choice', id: 'language', label: t('settings.language'),
            options: LOCALES.map((l) => ({ value: l, label: t('language.name', { lng: l }) })),
            value: i18n.locale, set: (v: Locale) => app.setLocale(v),
          },
          { kind: 'toggle', id: 'autostart', label: t('settings.autostart'), value: app.boot?.autostart ?? false, set: (v) => app.setAutostart(v) },
        ],
      },
      {
        title: t('settings.section.appearance'),
        rows: [
          {
            kind: 'choice', id: 'theme', label: t('settings.theme'),
            options: [
              { value: 'system', label: t('settings.themeSystem') },
              { value: 'light', label: t('settings.themeLight') },
              { value: 'dark', label: t('settings.themeDark') },
            ],
            value: s.theme, set: (v: Settings['theme']) => app.saveSettings({ theme: v }),
          },
          { kind: 'range', id: 'fontSize', label: t('settings.fontSize'), value: s.fontSize, min: 12, max: 18, step: 1, format: (v) => `${v}`, set: (v) => app.saveSettings({ fontSize: v }) },
          {
            kind: 'choice', id: 'position', label: t('settings.position'),
            options: [
              { value: 'center', label: t('settings.positionCenter') },
              { value: 'last', label: t('settings.positionLast') },
            ],
            value: s.popupPosition, set: (v: Settings['popupPosition']) => app.saveSettings({ popupPosition: v }),
          },
          { kind: 'range', id: 'width', label: t('settings.width'), value: s.popupWidth, min: 480, max: 1600, step: 20, format: (v) => `${v} px`, set: (v) => app.saveSettings({ popupWidth: v }), hint: t('settings.sizeHint') },
          { kind: 'range', id: 'height', label: t('settings.height'), value: s.popupHeight, min: 320, max: 1200, step: 20, format: (v) => `${v} px`, set: (v) => app.saveSettings({ popupHeight: v }), hint: t('settings.sizeHint') },
          { kind: 'range', id: 'opacity', label: t('settings.opacity'), value: Math.round(s.pinnedOpacity * 100), min: 60, max: 100, step: 5, format: (v) => `${v}%`, set: (v) => app.saveSettings({ pinnedOpacity: v / 100 }) },
          { kind: 'toggle', id: 'compact', label: t('settings.compact'), value: s.compact, set: (v) => app.setCompact(v) },
          { kind: 'toggle', id: 'showAdvanced', label: t('settings.showAdvanced'), value: s.showAdvanced, set: (v) => app.saveSettings({ showAdvanced: v }) },
        ],
      },
      {
        title: t('settings.section.data'),
        rows: [
          { kind: 'toggle', id: 'recent', label: t('settings.recent'), value: s.recentEnabled, set: (v) => app.setRecentEnabled(v) },
          {
            kind: 'action', id: 'clearRecent', label: t('settings.clearRecent'), button: t('settings.run'),
            run: () => (app.clearRecent(), app.showToast(t('settings.cleared'))),
          },
          { kind: 'action', id: 'openUser', label: t('settings.openUserEntries'), button: t('settings.run'), run: () => app.openUserEntriesFile(), hint: t('settings.userEntriesHint') },
          {
            kind: 'action', id: 'reloadUser', label: t('settings.reloadUserEntries'), button: t('settings.run'),
            run: () => app.reloadUserEntries(),
          },
        ],
      },
    ];
  });

  function step(row: Row, dir: 1 | -1) {
    if (row.kind === 'choice') {
      const i = row.options.findIndex((o) => o.value === row.value);
      const next = row.options[(i + dir + row.options.length) % row.options.length];
      (row.set as (v: unknown) => void)(next.value);
    } else if (row.kind === 'toggle') {
      row.set(dir > 0);
    } else if (row.kind === 'range') {
      row.set(clamp(row.value + dir * row.step, row.min, row.max));
    }
  }

  function activate(row: Row) {
    if (row.kind === 'toggle') row.set(!row.value);
    else if (row.kind === 'choice') step(row, 1);
    else if (row.kind === 'action') row.run();
  }

  let root = $state<HTMLElement>();
  onMount(() => {
    // 打开设置页时焦点放在第一项
    requestAnimationFrame(() => root?.querySelector<HTMLElement>('[data-setting-row]:not([data-focus-inner])')?.focus());
  });
</script>

{#if s}
  <article class="settings" data-scroll bind:this={root}>
    <h2>{t('settings.section.general')}</h2>
    <div class="row hotkey" data-setting-row data-focus-inner>
      <span class="label">{t('settings.hotkey.label')}</span>
      <div class="control">
        <HotkeyRecorder />
        {#if !app.isMac}<p class="hint">{t('settings.hotkeyHint')}</p>{/if}
      </div>
    </div>

    {#each sections as sec, si (si)}
      {#if si > 0}<h2>{sec.title}</h2>{/if}
      {#each sec.rows as row (row.id)}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
          class="row"
          data-setting-row
          tabindex="0"
          role="group"
          aria-label={row.label}
          use:settingKeys={{ left: () => step(row, -1), right: () => step(row, 1), activate: () => activate(row) }}
        >
          <span class="label">{row.label}</span>
          <div class="control">
            {#if row.kind === 'choice'}
              <span class="seg">
                {#each row.options as o (o.value)}
                  <button tabindex="-1" class:on={o.value === row.value} onclick={() => (row.set as (v: unknown) => void)(o.value)}>{o.label}</button>
                {/each}
              </span>
            {:else if row.kind === 'toggle'}
              <button tabindex="-1" class="switch" class:on={row.value} role="switch" aria-checked={row.value} aria-label={row.label} onclick={() => row.set(!row.value)}>
                <span class="knob"></span>
              </button>
              <span class="state">{row.value ? t('settings.on') : t('settings.off')}</span>
            {:else if row.kind === 'range'}
              <button tabindex="-1" class="arrow" onclick={() => step(row, -1)} disabled={row.value <= row.min}>◀</button>
              <span class="bar"><span class="fill" style:width="{((row.value - row.min) / (row.max - row.min)) * 100}%"></span></span>
              <button tabindex="-1" class="arrow" onclick={() => step(row, 1)} disabled={row.value >= row.max}>▶</button>
              <span class="value">{row.format(row.value)}</span>
            {:else if row.kind === 'action'}
              <button tabindex="-1" class="action" onclick={row.run}>{row.button} ⏎</button>
            {/if}
            {#if row.hint}<p class="hint">{row.hint}</p>{/if}
          </div>
        </div>
        {#if row.id === 'reloadUser'}
          <div class="user-status">
            {#if app.userPath}<p class="hint">{t('settings.userEntriesPath', { path: app.userPath })}</p>{/if}
            {#if app.userResult.errors.length}
              <p class="error">{t('settings.userEntriesErrors', { count: app.userResult.errors.length })}</p>
              <ul class="errors">
                {#each app.userResult.errors as err, i (i)}<li>{t('settings.userEntriesError', { line: err.line, message: err.message })}</li>{/each}
              </ul>
            {/if}
            <p class="hint">
              {app.userResult.entries.length ? t('settings.userEntriesLoaded', { count: app.userResult.entries.length }) : t('settings.userEntriesNone')}
            </p>
          </div>
        {/if}
      {/each}
    {/each}
  </article>
{/if}

<style>
  .settings { overflow-y: auto; padding: 4px 18px 18px; flex: 1; }
  h2 { font-size: 0.8em; color: var(--muted); font-weight: 600; margin: 14px 0 4px; text-transform: uppercase; letter-spacing: 0.04em; }
  .row { display: grid; grid-template-columns: 180px 1fr; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 6px; outline: none; }
  .row:focus, .row:focus-within { background: var(--selected); }
  .row.hotkey { align-items: start; }
  .label { padding-top: 2px; }
  .control { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
  .hint { flex-basis: 100%; margin: 2px 0 0; font-size: 0.8em; color: var(--muted); }
  .seg { display: inline-flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }
  .seg button { padding: 2px 10px; border-right: 1px solid var(--border); }
  .seg button:last-child { border-right: none; }
  .seg button.on { background: var(--accent); color: var(--accent-fg); }
  .switch { width: 36px; height: 20px; border-radius: 10px; background: var(--border); position: relative; padding: 0; }
  .switch .knob { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--bg); transition: left 0.12s; }
  .switch.on { background: var(--accent); }
  .switch.on .knob { left: 18px; }
  .state { font-size: 0.85em; color: var(--muted); }
  .arrow { font-size: 0.7em; padding: 2px 4px; color: var(--muted); }
  .arrow:disabled { opacity: 0.3; }
  .bar { width: 120px; height: 6px; border-radius: 3px; background: var(--border); overflow: hidden; }
  .fill { display: block; height: 100%; background: var(--accent); }
  .value { font-family: var(--mono); font-size: 0.9em; min-width: 60px; }
  .action { border: 1px solid var(--border); border-radius: 6px; padding: 2px 10px; }
  .user-status { padding: 0 8px 0 198px; }
  .error { color: var(--danger); margin: 4px 0 2px; font-size: 0.85em; }
  .errors { margin: 0; padding-left: 18px; font-size: 0.85em; color: var(--danger); font-family: var(--mono); }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
</style>
