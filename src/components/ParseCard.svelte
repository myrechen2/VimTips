<script lang="ts">
  // 「按键解析」卡片：每段一个带含义的小块 + 一句话
  import type { KeyParse } from '../search/types';
  import { t } from '../lib/i18n.svelte';
  let { parse }: { parse: KeyParse } = $props();
</script>

<section class="parse">
  <h3>{t('search.parseTitle')}</h3>
  {#each parse.units as unit, i (i)}
    <div class="unit">
      <div class="chips">
        {#each unit.chips as chip, j (j)}
          <span class="chip {chip.kind}">
            <code>{chip.text}</code>
            <small>{chip.kind === 'unknown' ? t('search.unknown') : chip.label}</small>
          </span>
        {/each}
      </div>
      {#if unit.sentence}<p class="sentence">{unit.sentence}</p>{/if}
    </div>
  {/each}
</section>

<style>
  .parse { border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; margin: 6px 8px; background: var(--card); }
  h3 { margin: 0 0 6px; font-size: 0.8em; color: var(--muted); font-weight: 500; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { display: inline-flex; flex-direction: column; align-items: center; padding: 2px 8px; border-radius: 6px; background: var(--kbd-bg); }
  .chip code { font-family: var(--mono); }
  .chip small { color: var(--muted); font-size: 0.75em; }
  .chip.unknown { background: var(--danger-bg); }
  .chip.unknown small { color: var(--danger); }
  .sentence { margin: 6px 0 0; }
</style>
