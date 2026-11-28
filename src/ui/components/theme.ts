export const DEFAULT_LINE_COLOR = '#3b82f6'
export const FORK_PROMPT_COLOR = '#f0c040'
export const STATION_DOT_FILL = 'var(--background, #15171c)'
export const ADDITION_ROW_BACKGROUND = 'rgba(127,127,127,.14)'
export const SWATCH_BORDER = '1px solid rgba(255,255,255,.25)'

export function disabledClass(disabled: boolean): string {
  return disabled ? ' opacity-50' : ''
}
