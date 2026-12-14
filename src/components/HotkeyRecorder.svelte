<script lang="ts">
  // 快捷键录入框：聚焦后直接按组合键；至少一个修饰键；Esc 取消；Backspace 恢复默认。
  // 保存时 Rust 先注销旧组合再注册新组合，失败自动回滚（见 src-tauri/src/hotkey.rs）。
  // 注册成功后可「按一下试试」：10 秒内收到 hotkey-test-hit 即标记已验证。
  import { app } from '../stores/app.svelte';
  import { backend, on, type HotkeyError } from '../lib/backend';
  import { t } from '../lib/i18n.svelte';
  import { acceleratorFromEvent, displayAccelerator } from '../lib/hotkey';

  let recording = $state(false);
  let message = $state<{ text: string; tone: 'ok' | 'warn' | 'error' } | null>(null);
  let testLeft = $state(0);
  let timer: ReturnType<typeof setInterval> | undefined;

  const active = $derived(app.boot?.hotkey.active ?? null);
  const show = (acc: string) => displayAccelerator(acc, app.isMac);

  async function apply(acc: string | null) {
    recording = false;
    if (acc) {
      const check = await backend.checkHotkey(acc);
      if (check.error?.kind === 'already') {
        message = { text: t('settings.hotkey.inUse', { reason: check.error.message }), tone: 'error' };
        return;
      }
      if (check.knownConflict) message = { text: t('settings.hotkey.conflict', { label: check.knownConflict }), tone: 'warn' };
    }
    try {
      const status = await backend.setHotkey(acc);
      if (app.boot) app.boot.hotkey = status;
      if (!acc || !message || message.tone !== 'warn') message = { text: t('settings.hotkey.saved', { hotkey: show(status.active ?? '') }), tone: 'ok' };
    } catch (e) {
      message = { text: t('settings.hotkey.failed', { reason: (e as HotkeyError).message ?? String(e) }), tone: 'error' };
    }
  }

  function onkeydown(e: KeyboardEvent) {
    if (!recording) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        recording = true;
        message = null;
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) return void (recording = false);
    if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.metaKey) return void apply(null);
    const acc = acceleratorFromEvent(e);
    if (acc) apply(acc);
    else if (!['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) message = { text: t('settings.hotkey.needModifier'), tone: 'error' };
  }

  async function test() {
    testLeft = await backend.testHotkey();
    clearInterval(timer);
    timer = setInterval(() => {
      testLeft -= 1;
      if (testLeft <= 0) {
        clearInterval(timer);
        message = { text: t('settings.hotkey.notVerified'), tone: 'warn' };
      }
    }, 1000);
  }

  $effect(() => {
    const off = on('hotkey-test-hit', () => {
      clearInterval(timer);
      testLeft = 0;
      message = { text: t('settings.hotkey.verified'), tone: 'ok' };
    });
    return () => {
      clearInterval(timer);
      off.then((f) => f());
    };
  });
</script>

<div class="recorder">
  <button data-hotkey-recorder class:recording {onkeydown} onclick={() => ((recording = !recording), (message = null))}>
    {recording ? t('settings.hotkey.recording') : active ? show(active) : t('settings.hotkey.record')}
  </button>
  <button onclick={test} disabled={!active || testLeft > 0}>{t('settings.hotkey.test')}</button>
  <button onclick={() => apply(null)}>{t('settings.hotkey.reset')}</button>
</div>
{#if testLeft > 0}<p class="msg warn">{t('settings.hotkey.testing', { seconds: testLeft })}</p>{/if}
{#if message}<p class="msg {message.tone}">{message.text}</p>{/if}

<style>
  .recorder { display: flex; gap: 6px; flex-wrap: wrap; }
  button { border: 1px solid var(--border); border-radius: 6px; padding: 4px 10px; }
  button[data-hotkey-recorder] { min-width: 160px; font-family: var(--mono); }
  button.recording { outline: 2px solid var(--accent); }
  .msg { margin: 4px 0 0; font-size: 0.85em; }
  .msg.ok { color: var(--ok); }
  .msg.warn { color: var(--warn); }
  .msg.error { color: var(--danger); }
</style>
