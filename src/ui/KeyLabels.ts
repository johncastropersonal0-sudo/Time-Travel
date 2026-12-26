import { keys } from '../core/Keys';

/** The keys printed in the instructions panel follow the player's own keys (settings): each label remembers the action it stands for the first time. */
const ACTION: Record<string, string> = { W: 'forward', A: 'left', S: 'back', D: 'right', Shift: 'brisk', C: 'crouch', Space: 'jump', R: 'reset', H: 'hint', L: 'language', E: 'interact', V: 'weather', M: 'mute', O: 'settings' };
export function showKeys(): void {
  const els = [...document.querySelectorAll<HTMLElement>('#info .k')]; for (const e of els) { const a = ACTION[e.textContent ?? '']; if (a) e.dataset.action = a; }
  const draw = (): void => { for (const e of els) if (e.dataset.action) e.textContent = keys.label(e.dataset.action); };
  draw(); keys.listeners.push(draw);
}
