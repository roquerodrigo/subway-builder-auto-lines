import type { StationListItem } from '@/application/AutoLines'

import { ADDITION_ROW_BACKGROUND, STATION_DOT_FILL } from '@/ui/components/theme'
import { h } from '@/ui/react'

export interface StationListProps {
  readonly color: string
  readonly items: readonly StationListItem[]
  readonly variant: StationListVariant
}

export type StationListVariant = 'extension' | 'new-line'

const GUTTER_WIDTH = 16
const RAIL_WIDTH = 2
const EXISTING_DOT_SIZE = 8
const ADDITION_DOT_SIZE = 11

interface StationRowProps {
  readonly color: string
  readonly isFirst: boolean
  readonly isLast: boolean
  readonly item: StationListItem
  readonly variant: StationListVariant
}

export function StationList({ color, items, variant }: StationListProps): JSX.Element {
  return (
    <ul aria-label="Stations" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {items.map((item, index) => (
        <StationRow
          color={color}
          isFirst={index === 0}
          isLast={index === items.length - 1}
          item={item}
          key={item.stationId}
          variant={variant}
        />
      ))}
    </ul>
  )
}

function StationRow({ color, isFirst, isLast, item, variant }: StationRowProps): JSX.Element {
  const dotSize = item.isAddition ? ADDITION_DOT_SIZE : EXISTING_DOT_SIZE

  return (
    <li style={{ alignItems: 'stretch', display: 'flex', minHeight: 30 }}>
      <div style={{ flex: `0 0 ${GUTTER_WIDTH}px`, position: 'relative' }}>
        <div
          style={{
            background: color,
            bottom: isLast ? '50%' : 0,
            left: '50%',
            position: 'absolute',
            top: isFirst ? '50%' : 0,
            transform: 'translateX(-50%)',
            width: RAIL_WIDTH,
          }}
        />
        <div
          data-testid="station-dot"
          style={{
            background: item.isAddition ? color : STATION_DOT_FILL,
            border: `2px solid ${color}`,
            borderRadius: '50%',
            boxSizing: 'border-box',
            height: dotSize,
            left: '50%',
            position: 'absolute',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: dotSize,
          }}
        />
      </div>
      <div
        style={{
          alignItems: 'center',
          background: item.isAddition ? ADDITION_ROW_BACKGROUND : undefined,
          borderRadius: item.isAddition && variant === 'extension' ? 4 : 0,
          display: 'flex',
          flex: 1,
          padding: '4px 8px',
        }}
      >
        <span className={item.isAddition ? 'font-bold' : 'text-muted-foreground'}>{item.name}</span>
        {item.isAddition && variant === 'extension'
          ? (
              <span className="font-bold" style={{ color, fontSize: 9, marginLeft: 6 }}>
                New
              </span>
            )
          : null}
      </div>
    </li>
  )
}
