<script lang="ts">
  // 按键显示：<C-v> <Esc> 这类记号显示成一个按键块，其余原样等宽显示
  import { tokenizeKeys } from '../search/normalize';
  let { keys, small = false }: { keys: string; small?: boolean } = $props();
  const parts = $derived(
    tokenizeKeys(keys).reduce<{ text: string; special: boolean }[]>((acc, tok) => {
      const special = tok.length > 1 && tok.startsWith('<');
      const last = acc[acc.length - 1];
      if (!special && last && !last.special) last.text += tok;
      else acc.push({ text: special ? tok.slice(1, -1).replace(/^C-/, 'Ctrl+') : tok, special });
      return acc;
    }, []),
  );
</script>

<span class="keys" class:small>
  {#each parts as p, i (i)}<kbd class:special={p.special}>{p.text}</kbd>{/each}
</span>

<style>
  .keys { display: inline-flex; gap: 2px; flex-wrap: wrap; }
  kbd {
    font-family: var(--mono);
    font-size: 0.95em;
    padding: 1px 6px;
    border-radius: 5px;
    border: 1px solid var(--border);
    border-bottom-width: 2px;
    background: var(--kbd-bg);
    white-space: pre;
  }
  kbd.special { color: var(--accent); }
  .small kbd { font-size: 0.85em; padding: 0 4px; }
</style>
