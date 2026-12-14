// 网格 / 列表里的光标移动（组合公式矩阵、设置页等共用），纯函数，便于测试。

export interface GridPos {
  row: number;
  col: number;
}

export type GridMove = 'left' | 'right' | 'up' | 'down' | 'home' | 'end' | 'top' | 'bottom';

/** 方向键与 hjkl 映射到移动方向；不是移动键时返回 null */
export function gridMoveFromKey(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): GridMove | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  switch (e.key) {
    case 'ArrowLeft':
    case 'h':
      return 'left';
    case 'ArrowRight':
    case 'l':
      return 'right';
    case 'ArrowUp':
    case 'k':
      return 'up';
    case 'ArrowDown':
    case 'j':
      return 'down';
    case 'Home':
    case '0':
    case '^':
      return 'home';
    case 'End':
    case '$':
      return 'end';
    case 'g':
      return 'top';
    case 'G':
      return 'bottom';
    default:
      return null;
  }
}

/** 在 rows × cols 的网格里移动，到边缘停住（不回绕） */
export function moveInGrid(pos: GridPos, move: GridMove, rows: number, cols: number): GridPos {
  if (rows <= 0 || cols <= 0) return { row: 0, col: 0 };
  const clampR = (r: number) => Math.max(0, Math.min(rows - 1, r));
  const clampC = (c: number) => Math.max(0, Math.min(cols - 1, c));
  const p = { row: clampR(pos.row), col: clampC(pos.col) };
  switch (move) {
    case 'left':
      return { ...p, col: clampC(p.col - 1) };
    case 'right':
      return { ...p, col: clampC(p.col + 1) };
    case 'up':
      return { ...p, row: clampR(p.row - 1) };
    case 'down':
      return { ...p, row: clampR(p.row + 1) };
    case 'home':
      return { ...p, col: 0 };
    case 'end':
      return { ...p, col: cols - 1 };
    case 'top':
      return { ...p, row: 0 };
    case 'bottom':
      return { ...p, row: rows - 1 };
  }
}

/** 一维列表里移动，到边缘停住 */
export function moveInList(index: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(length - 1, index + delta));
}
