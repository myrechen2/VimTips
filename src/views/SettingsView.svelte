<script lang="ts">
  // 设置页：可纯键盘操作（Tab 在控件间移动，Enter / 空格切换，Esc 返回）。
  // TODO（前端界面模块）：自定义条目的打开 / 重新加载与错误行号显示（M4）、面板大小输入。
  import { app } from '../stores/app.svelte';
  import { recent } from '../stores/userdata.svelte';
  import { backend } from '../lib/backend';
  import { t, LOCALES } from '../lib/i18n.svelte';
  import HotkeyRecorder from '../components/HotkeyRecorder.svelte';

  let autostart = $state(app.boot?.autostart ?? false);
  const s = $derived(app.settings!);

  async function toggleAutostart() {
    autostart = await backend.setAutostart(!autostart);
  }
</script>

{#if s}
  <article class="settings">
    <h1>{t('settings.title')}</h1>
    <div class="row"><span>{t('settings.hotkey.label')}</span><div><HotkeyRecorder /></div></div>
    <label class="row"><span>{t('settings.language')}</span>
      <select value={app.bundle?.locale} onchange={(e) => app.setLocale(e.currentTarget.value as never)}>
        {#each LOCALES as l (l)}<option value={l}>{t('language.name', { lng: l })}</option>{/each}
      </select>
    </label>
    <label class="row"><span>{t('settings.autostart')}</span><input type="checkbox" checked={autostart} onchange={toggleAutostart} /></label>
    <label class="row"><span>{t('settings.position')}</span>
      <select value={s.popupPosition} onchange={(e) => app.saveSettings({ popupPosition: e.currentTarget.value as 'center' | 'last' })}>
        <option value="center">{t('settings.positionCenter')}</option>
        <option value="last">{t('settings.positionLast')}</option>
      </select>
    </label>
    <label class="row"><span>{t('settings.opacity')}</span>
      <input type="range" min="0.6" max="1" step="0.05" value={s.pinnedOpacity} onchange={(e) => app.saveSettings({ pinnedOpacity: Number(e.currentTarget.value) })} />
    </label>
    <label class="row"><span>{t('settings.theme')}</span>
      <select value={s.theme} onchange={(e) => app.saveSettings({ theme: e.currentTarget.value as 'system' | 'light' | 'dark' })}>
        <option value="system">{t('settings.themeSystem')}</option>
        <option value="light">{t('settings.themeLight')}</option>
        <option value="dark">{t('settings.themeDark')}</option>
      </select>
    </label>
    <label class="row"><span>{t('settings.fontSize')}</span>
      <input type="number" min="12" max="18" value={s.fontSize} onchange={(e) => app.saveSettings({ fontSize: Number(e.currentTarget.value) })} />
    </label>
    <label class="row"><span>{t('settings.showAdvanced')}</span><input type="checkbox" checked={s.showAdvanced} onchange={() => app.saveSettings({ showAdvanced: !s.showAdvanced })} /></label>
    <label class="row"><span>{t('settings.compact')}</span>
      <input type="checkbox" checked={s.compact} onchange={() => { app.saveSettings({ compact: !s.compact }); backend.setCompact(!s.compact); }} />
    </label>
    <div class="row"><span>{t('settings.recent')}</span>
      <div>
        <input type="checkbox" checked={s.recentEnabled} onchange={() => app.saveSettings({ recentEnabled: !s.recentEnabled })} />
        <button onclick={() => recent.clear()}>{t('settings.clearRecent')}</button>
      </div>
    </div>
  </article>
{/if}

<style>
  .settings { overflow-y: auto; padding: 10px 18px; flex: 1; }
  h1 { font-size: 1.15em; }
  .row { display: grid; grid-template-columns: 180px 1fr; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--border); }
  button { border: 1px solid var(--border); border-radius: 6px; padding: 2px 8px; margin-left: 8px; }
  :focus-visible { outline: 2px solid var(--accent); }
</style>
