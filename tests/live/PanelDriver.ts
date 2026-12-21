import { isRecord } from '@/shared/UnknownRecord';

import type { GameControl } from './GameControl';

import { isStringList } from './GameControl';

export interface PanelSnapshot {
  readonly selects: readonly {
    readonly label: string;
    readonly options: readonly string[];
    readonly value: string;
  }[];
  readonly text: string;
}

const PANEL_SCRIPT = String.raw`
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))
const buttons = () => [...document.querySelectorAll('button')]
const panelOpen = () => buttons().some((button) => button.textContent === 'New line')
const panelRoot = () => buttons().find((button) => button.textContent === 'Settings')?.closest('[class*=h-full]')
const snapshot = () => ({
  selects: [...(panelRoot()?.querySelectorAll('select') ?? [])].map((select) => ({
    label: select.getAttribute('aria-label') ?? select.previousElementSibling?.textContent ?? '',
    options: [...select.options].map((option) => option.text),
    value: select.options[select.selectedIndex]?.text ?? '',
  })),
  text: panelRoot()?.innerText ?? '',
})
async function ensureOpen() {
  if (!panelOpen()) {
    document.querySelector('[title="Auto Lines"]')?.click()
    await wait(700)
  }
}
`;

export class PanelDriver {
  constructor(private readonly control: GameControl) {}

  async choose(selectIndex: number, optionText: string): Promise<PanelSnapshot> {
    return this.run(`
      const select = panelRoot().querySelectorAll('select')[${selectIndex}]
      const option = [...select.options].find((candidate) => candidate.text === ${JSON.stringify(optionText)})
      if (!option) throw new Error('no option ' + ${JSON.stringify(optionText)})
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, option.value)
      select.dispatchEvent(new Event('change', { bubbles: true }))
      await wait(700)
    `);
  }

  async clickAction(label: string, settleMilliseconds = 3500): Promise<PanelSnapshot> {
    return this.run(`
      const target = buttons().filter((button) => button.textContent === ${JSON.stringify(label)}).at(-1)
      if (!target || target.disabled) throw new Error('action not available: ' + ${JSON.stringify(label)})
      target.click()
      await wait(${settleMilliseconds})
    `);
  }

  async openTab(name: string): Promise<PanelSnapshot> {
    return this.run(`
      buttons().find((button) => button.textContent === '↻')?.click()
      await wait(300)
      buttons().find((button) => button.textContent === ${JSON.stringify(name)})?.click()
      await wait(700)
    `);
  }

  private async run(body: string): Promise<PanelSnapshot> {
    return this.control.evaluate(
      `(async () => {
      ${PANEL_SCRIPT}
      await ensureOpen()
      ${body}
      return snapshot()
    })()`,
      isPanelSnapshot,
    );
  }
}

function isPanelSelect(value: unknown): value is PanelSnapshot['selects'][number] {
  return (
    isRecord(value) &&
    typeof value.label === 'string' &&
    isStringList(value.options) &&
    typeof value.value === 'string'
  );
}

function isPanelSnapshot(value: unknown): value is PanelSnapshot {
  return (
    isRecord(value) &&
    typeof value.text === 'string' &&
    Array.isArray(value.selects) &&
    value.selects.every(isPanelSelect)
  );
}
