<script lang="ts">
  // Vim 键盘图：每个键分上下两半，上半是 Shift + 键，下半是直接按；颜色是功能分类（大小写分别着色）。
  // 点击某一半（或方向键选中后按 Enter、或直接按那个键）弹出气泡：说明、后接什么、记忆法、常用例子、相关条目。
  // 气泡跟着光标切换；点气泡外面、窗口失去焦点、Esc、右上角 × 都会关闭。
  import { tick } from 'svelte';
  import { app } from '../stores/app.svelte';
  import { t, i18n } from '../lib/i18n.svelte';
  import { search } from '../search';
  import Keys from '../components/Keys.svelte';
  import {
    KEYMAP_CATEGORIES,
    KEYMAP_FUNCS,
    KEYMAP_ROWS,
    KEYMAP_GRID,
    findKey,
    textId,
    type KeymapCategory,
    type KeymapPos,
  } from '../stores/keymap';
  import zhText from '../locales/zh-CN/keymap.json';
  import enText from '../locales/en/keymap.json';

  interface KeyText {
    label: string;
    desc: string;
    mn?: string;
    ex: Record<string, string>;
  }
  const texts = $derived((i18n.locale === 'en' ? enText : zhText) as Record<string, KeyText>);
  const text = (id: string): KeyText | undefined => {
    const f = KEYMAP_FUNCS.get(id);
    return f ? texts[textId(f)] : undefined;
  };

  /** 图例上点了某个分类：只突出这一类（再点一次取消） */
  let focusCat = $state<KeymapCategory | null>(null);

  const current = $derived(app.keymapKey);
  const func = $derived(KEYMAP_FUNCS.get(current));
  const info = $derived(text(current));

  /** 大写 / 符号键对应的下半格，用来显示「Shift + [」 */
  const shiftOf = $derived.by(() => {
    for (const row of KEYMAP_GRID) for (const k of row.keys) if (k.upper === current) return k.lower;
    return '';
  });

  /** 例子能对上的条目：用按键反查，精确或语法匹配才算 */
  const examples = $derived.by(() => {
    const b = app.bundle;
    if (!func || !info) return [];
    return func.ex.map((keys) => {
      let entryId: string | undefined;
      if (b) {
        const top = search(keys, { bundle: b, favorites: new Set(), recent: [], forcedMode: 'keys' }).results[0];
        if (top && top.score >= 70) entryId = top.entry.id;
      }
      return { keys, note: info.ex[keys] ?? '', entryId };
    });
  });

  /** 相关条目：去掉例子里已经能点开的 */
  const related = $derived.by(() => {
    const linked = new Set(examples.map((x) => x.entryId));
    return (func?.entries ?? []).filter((id) => !linked.has(id)).map((id) => app.entry(id)).filter((e) => !!e);
  });

  // ---------- 气泡位置 ----------
  let pop = $state<HTMLElement>();
  let popStyle = $state('');
  let placed = $state(false);

  async function place() {
    placed = false;
    await tick();
    const el = pop;
    const anchor = document.querySelector<HTMLElement>(`[data-km-cur]`);
    if (!el || !anchor) return;
    const a = anchor.getBoundingClientRect();
    const W = window.innerWidth;
    const H = window.innerHeight;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const gap = 6;
    const margin = 8;
    let left = a.left + a.width / 2 - w / 2;
    left = Math.max(margin, Math.min(W - w - margin, left));
    // 优先放在键的下方；下方放不下就放上方；都放不下就贴着窗口底部
    let top = a.bottom + gap;
    if (top + h > H - margin) top = a.top - gap - h >= margin ? a.top - gap - h : Math.max(margin, H - h - margin);
    popStyle = `left:${left}px;top:${top}px`;
    placed = true;
  }

  $effect(() => {
    void current;
    void i18n.locale;
    if (!app.keymapOpen) return;
    place();
    const onResize = () => place();
    window.addEventListener('resize', onResize);
    // 点气泡和键以外的地方、窗口失去焦点：关闭
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest('[data-km-pop]') && !el.closest('[data-km-key]')) app.keymapOpen = false;
    };
    const onBlur = () => (app.keymapOpen = false);
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('blur', onBlur);
    };
  });

  function clickKey(id: string) {
    const pos = findKey(id);
    if (pos) app.selectKey(pos, 'toggle');
  }

  function isCur(pos: KeymapPos, upper: boolean) {
    return app.keymapPos.row === pos.row && app.keymapPos.col === pos.col && app.keymapPos.upper === upper;
  }

  const catOf = (id: string) => KEYMAP_FUNCS.get(id)?.cat ?? 'other';
</script>

<article class="keymap" data-scroll>
  <p class="intro">{t('keymap.intro')}</p>
  <div class="legend">
    {#each KEYMAP_CATEGORIES as c (c)}
      <button
        tabindex="-1"
        class="chip"
        class:on={focusCat === c}
        style:--c="var(--km-{c})"
        style:--cb="var(--km-{c}-bg)"
        onclick={() => (focusCat = focusCat === c ? null : c)}
      >
        <span class="sw"></span>{t(`keymap.cat.${c}`)}
      </button>
    {/each}
  </div>

  <div class="kb" class:focusing={!!focusCat}>
    {#each KEYMAP_ROWS as row, r (r)}
      <div class="row">
        {#each row as cap, i (i)}
          {#if 'gap' in cap}
            <div class="gap" style:flex-grow={cap.gap}></div>
          {:else}
            {@const col = KEYMAP_GRID[r].keys.indexOf(cap)}
            {@const pos = { row: r, col, upper: false }}
            <div class="key" style:flex-grow={cap.w ?? 1}>
              {#each cap.upper ? [cap.upper, cap.lower] : [cap.lower] as id, half (id)}
                {@const upper = !!cap.upper && half === 0}
                {@const c = catOf(id)}
                {@const cur = isCur(pos, upper)}
                <button
                  tabindex="-1"
                  data-km-key
                  data-km-cur={cur ? '' : undefined}
                  class="half"
                  class:upper
                  class:single={!cap.upper}
                  class:cur
                  class:open={cur && app.keymapOpen}
                  class:dim={!!focusCat && focusCat !== c}
                  style:--c="var(--km-{c})"
                  style:--cb="var(--km-{c}-bg)"
                  title={text(id)?.label}
                  onclick={() => clickKey(id)}
                >
                  <span class="ch">{id}</span>
                  <span class="lbl">{text(id)?.label}</span>
                </button>
              {/each}
            </div>
          {/if}
        {/each}
      </div>
    {/each}
  </div>

  {#if app.keymapOpen && func && info}
    <div
      bind:this={pop}
      class="pop"
      class:placed
      style={popStyle}
      style:--c="var(--km-{func.cat})"
      style:--cb="var(--km-{func.cat}-bg)"
      data-km-pop
      role="dialog"
      aria-label={info.label}
    >
      <div class="phead">
        <kbd class="big">{current}</kbd>
        <div class="ptitle">
          <strong>{info.label}</strong>
          {#if t(`keymap.cat.${func.cat}`) !== info.label}<span class="cat">{t(`keymap.cat.${func.cat}`)}</span>{/if}
          {#if shiftOf}<small class="muted">{t('keymap.shift', { key: shiftOf })}</small>{/if}
        </div>
        <button class="x" tabindex="-1" title={t('keymap.close')} onclick={() => (app.keymapOpen = false)}>×</button>
      </div>
      <div class="pbody">
        <p>{info.desc}</p>
        {#if func.arg || func.insert}
          <div class="badges">
            {#if func.arg}<span class="badge">{t(`keymap.arg.${func.arg}`)}</span>{/if}
            {#if func.insert}<span class="badge ins">{t('keymap.entersInsert')}</span>{/if}
          </div>
        {/if}
        {#if info.mn}<p class="mn"><span class="muted">{t('keymap.mnemonic')}</span>{info.mn}</p>{/if}
        {#if examples.length}
          <h4>{t('keymap.examples')}</h4>
          <ul class="ex">
            {#each examples as ex (ex.keys)}
              <li>
                {#if ex.entryId}
                  <button tabindex="-1" class="exbtn" title={t('keymap.openEntry')} onclick={() => app.openDetail(ex.entryId)}>
                    <Keys keys={ex.keys} small /><span>{ex.note}</span><span class="go" aria-hidden="true">›</span>
                  </button>
                {:else}
                  <div class="exbtn static"><Keys keys={ex.keys} small /><span>{ex.note}</span></div>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if related.length}
          <h4>{t('keymap.related')}</h4>
          <div class="rel">
            {#each related as e (e.id)}
              <button tabindex="-1" onclick={() => app.openDetail(e.id)}><Keys keys={e.keys[0]} small /> {e.title}</button>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  {/if}
</article>

<style>
  .keymap { flex: 1; overflow: auto; padding: 6px 12px 12px; }
  .intro { margin: 2px 0 6px; font-size: 0.8em; color: var(--muted); }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 6px; margin-bottom: 8px; }
  .chip { display: inline-flex; align-items: center; gap: 4px; font-size: 0.75em; padding: 1px 7px; border-radius: 10px; border: 1px solid var(--border); color: var(--c); background: var(--cb); }
  .chip.on { outline: 2px solid var(--c); outline-offset: -1px; }
  .sw { width: 8px; height: 8px; border-radius: 2px; background: var(--c); }

  .kb { display: flex; flex-direction: column; gap: 4px; container-type: inline-size; min-width: 440px; }
  .row { display: flex; gap: 4px; }
  .key { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 1px; border-radius: 6px; border: 1px solid var(--border); border-bottom-width: 2px; background: var(--card); overflow: hidden; }
  .gap { flex: 1 1 0; min-width: 0; }
  /* 每半格：上面是字符，下面是说明（最多两行） */
  .half { flex: 1; display: flex; flex-direction: column; align-items: flex-start; justify-content: flex-start; min-height: 3.1em; padding: 0 4px 3px; text-align: left; background: var(--cb); color: var(--fg); min-width: 0; }
  .half:hover { filter: brightness(0.96); }
  .half.cur { outline: 2px solid var(--fg); outline-offset: -2px; border-radius: 4px; }
  .half.open { box-shadow: inset 0 0 0 1px var(--bg); }
  .half.dim { opacity: 0.25; }
  .ch { font-family: var(--mono); font-weight: 700; font-size: 1em; line-height: 1.4; color: var(--c); }
  .lbl { width: 100%; margin-top: 2px; font-size: 0.7em; line-height: 1.15; color: var(--c); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .lbl:lang(en) { overflow-wrap: normal; word-break: normal; }
  /* 窄窗口：只留字母，说明在气泡里看 */
  @container (max-width: 600px) {
    .lbl { display: none; }
    .half { min-height: 1.8em; justify-content: center; }
  }

  .pop {
    position: fixed; z-index: 20; width: min(340px, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow-y: auto;
    background: var(--bg); color: var(--fg); border: 1px solid var(--border); border-top: 3px solid var(--c); border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2); visibility: hidden;
  }
  .pop.placed { visibility: visible; }
  .phead { display: flex; align-items: flex-start; gap: 10px; padding: 8px 8px 4px 10px; }
  .big { font-family: var(--mono); font-size: 1.5em; font-weight: 700; min-width: 1.6em; text-align: center; padding: 0 6px; border-radius: 6px; border: 1px solid var(--border); border-bottom-width: 2px; background: var(--cb); color: var(--c); }
  .ptitle { flex: 1; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; min-width: 0; }
  .cat { font-size: 0.72em; padding: 0 6px; border-radius: 8px; background: var(--cb); color: var(--c); }
  .ptitle small { flex-basis: 100%; font-size: 0.72em; }
  .x { font-size: 1.2em; line-height: 1; padding: 2px 6px; border-radius: 4px; color: var(--muted); }
  .x:hover { background: var(--selected); color: var(--fg); }
  .pbody { padding: 0 12px 10px; font-size: 0.9em; }
  .pbody p { margin: 4px 0; }
  .badges { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0; }
  .badge { font-size: 0.78em; padding: 0 6px; border-radius: 4px; border: 1px solid var(--c); color: var(--c); }
  .badge.ins { border-color: var(--km-insert); color: var(--km-insert); }
  .mn { font-size: 0.92em; }
  h4 { margin: 10px 0 4px; color: var(--muted); font-size: 0.8em; font-weight: 500; }
  .ex { list-style: none; margin: 0; padding: 0; }
  .exbtn { display: flex; align-items: baseline; gap: 8px; width: 100%; padding: 2px 4px; border-radius: 4px; text-align: left; }
  .exbtn:not(.static):hover { background: var(--selected); }
  .exbtn span:not(.go) { flex: 1; }
  .go { color: var(--muted); }
  .rel { display: flex; flex-wrap: wrap; gap: 4px; }
  .rel button { font-size: 0.85em; padding: 1px 6px; border-radius: 4px; border: 1px solid var(--border); }
  .rel button:hover { background: var(--selected); }
  .muted { color: var(--muted); }
</style>
