<script lang="ts">
  // 单条命令的「字母由来与记忆法」：平时不展示，在详情页按 o 跳过来看。
  // 「词源」和「记忆法」用不同标签，避免把联想说成事实。
  import { app } from '../stores/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import Keys from '../components/Keys.svelte';

  const e = $derived(app.detail);
</script>

{#if e}
  <article class="origin" data-scroll>
    <header>
      <Keys keys={e.keys.join('  ')} />
      <h1>{e.title}</h1>
    </header>
    <p class="legend">{t('origin.legend')}</p>
    {#each e.origin as o, i (i)}
      <section class="item">
        <div class="key"><Keys keys={o.key} /></div>
        <div class="body">
          <p class="head">
            <span class="kind {o.kind}">{t(`detail.${o.kind}`)}</span>
            {#if o.word}<strong class="word">{o.word}</strong>{/if}
          </p>
          <p>{o.note}</p>
        </div>
      </section>
    {:else}
      <p class="muted">{t('origin.none')}</p>
    {/each}
    <p class="muted hint">{t('origin.indexHint')}</p>
  </article>
{/if}

<style>
  .origin { overflow-y: auto; padding: 10px 18px 18px; flex: 1; }
  header { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  h1 { font-size: 1.15em; margin: 0; }
  .legend { color: var(--muted); font-size: 0.85em; }
  .item { display: grid; grid-template-columns: 70px 1fr; gap: 12px; padding: 10px 0; border-top: 1px solid var(--border); }
  .key { font-size: 1.3em; }
  .body p { margin: 0 0 4px; }
  .head { display: flex; align-items: center; gap: 8px; }
  .word { font-family: var(--mono); font-size: 1.05em; }
  .kind { font-size: 0.75em; border-radius: 4px; padding: 0 6px; }
  .kind.etymology { background: var(--ok-bg); color: var(--ok); }
  .kind.mnemonic { background: var(--warn-bg); color: var(--warn); }
  .muted { color: var(--muted); }
  .hint { margin-top: 16px; font-size: 0.85em; }
</style>
