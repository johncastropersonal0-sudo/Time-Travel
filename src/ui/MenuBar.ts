/** A row of buttons in the instructions panel: what used to be reachable only with a key. Each is a real button with a label in English and Japanese. */
export function menuBar(info: HTMLElement, items: [id: string, label: string, run: () => void][]): void {
  const st = document.createElement('style'); st.textContent = '#menubar{display:flex;flex-wrap:wrap;gap:7px;justify-content:center;margin:4px 0 12px}#menubar button{font:600 12px ui-monospace,Menlo,monospace;padding:6px 12px;border-radius:7px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.09);color:inherit;cursor:pointer}#menubar button:hover{background:rgba(255,255,255,.2)}#menubar button:focus-visible{outline:2px solid #ffd696}.large-text #menubar button{font-size:16px}.hi-contrast #menubar button{border:2px solid #fff;background:#000}'; document.head.append(st);
  const bar = document.createElement('div'); bar.id = 'menubar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Menu · メニュー');
  for (const [id, label, run] of items) { const b = document.createElement('button'); b.type = 'button'; b.id = `mb-${id}`; b.textContent = label; b.addEventListener('click', (e) => { e.stopPropagation(); run(); }); b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }); bar.append(b); }
  info.querySelector('.go')?.after(bar);
}
