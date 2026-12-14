<script lang="ts">
  // 字母由来索引：所有命令里的字母由来汇总，j/k 选择，Enter 打开对应命令。
  import { tick } from 'svelte';
  import { app } from '../stores/app.svelte';
  import { originIndex } from '../stores/origins';
  import { t } from '../lib/i18n.svelte';
  import Keys from '../components/Keys.svelte';

  const items = $derived(app.bundle ? originIndex(app.bundle) : []);

  $effect(() => {
    void app.originsSelected;
    tick().then(() => document.querySelector('.origins li.selected')?.scrollIntoView({ block: 'nearest' }));
  });
</script>

<article class="origins" data-scroll>
  <p class="legend">{t('origin.legend')}</p>
  <ul>
    {#each items as o, i (`${o.key}-${o.entryId}-${i}`)}
      <li class:selected={i === app.originsSelected}>
        <button tabindex="-1" onclick={() => (app.originsSelected = i)} ondblclick={() => app.openDetail(o.entryId)}>
          <span class="key"><Keys keys={o.key} small /></span>
          <span class="kind {o.kind}">{t(`detail.${o.kind}`)}</span>
          {#if o.word}<strong class="word">{o.word}</strong>{/if}
          <span class="note">{o.note}</span>
          <span class="from">{t('origins.from')} <Keys keys={o.entryKeys} small /></span>
        </button>
      </li>
    {:else}
      <li class="muted">{t('origins.empty')}</li>
    {/each}
  </ul>
</article>

<style>
  .origins { overflow-y: auto; padding: 6px 12px 12px; flex: 1; }
  .legend { color: var(--muted); font-size: 0.85em; margin: 4px 6px 8px; }
  ul { list-style: none; margin: 0; padding: 0; }
  button { display: grid; grid-template-columns: 60px auto auto 1fr auto; gap: 8px; align-items: baseline; width: 100%; text-align: left; padding: 5px 8px; border-radius: 6px; }
  li.selected button { background: var(--selected); }
  .word { font-family: var(--mono); }
  .note { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .from { color: var(--muted); font-size: 0.8em; white-space: nowrap; }
  .kind { font-size: 0.75em; border-radius: 4px; padding: 0 6px; white-space: nowrap; }
  .kind.etymology { background: var(--ok-bg); color: var(--ok); }
  .kind.mnemonic { background: var(--warn-bg); color: var(--warn); }
  .muted { color: var(--muted); padding: 8px; }
</style>
