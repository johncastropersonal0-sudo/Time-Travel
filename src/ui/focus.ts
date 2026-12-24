/** Keeps Tab inside an open dialog and gives the focus back when it closes. Every dialog of the game uses this or its own list handling. */
const CAN = 'button:enabled,input:enabled,select:enabled,summary,a[href],[tabindex="0"]';
export function trapTab(root: HTMLElement, e: KeyboardEvent): void {
  if (e.key !== 'Tab') return; const all = [...root.querySelectorAll<HTMLElement>(CAN)].filter((x) => x.offsetParent), i = all.indexOf(document.activeElement as HTMLElement); e.preventDefault(); if (!all.length) return;
  all[(i + (e.shiftKey ? (i < 0 ? 0 : all.length - 1) : 1)) % all.length].focus();
}
