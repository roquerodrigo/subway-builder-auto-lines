import type { StationListItem } from '@/application/AutoLines'

import { h } from '@/ui/react'

export interface StationListProps {
  readonly color: string
  readonly items: readonly StationListItem[]
  readonly variant: StationListVariant
}

export type StationListVariant = 'extension' | 'new-line'

const ROW_HEIGHT = 40
const GUTTER_WIDTH = 20
const RAIL_WIDTH = 4
const DOT_SIZE = 12
const DOT_HOLE_SIZE = 6
const DOT_CENTER = GUTTER_WIDTH / 2

interface StationRowProps {
  readonly color: string
  readonly isFirst: boolean
  readonly isLast: boolean
  readonly item: StationListItem
  readonly variant: StationListVariant
}

export function StationList({ color, items, variant }: StationListProps): JSX.Element {
  return (
    <ul aria-label="Stations" className="text-xs" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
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
  const isTerminus = isFirst || isLast

  return (
    <li style={{ display: 'flex', gap: 8, height: ROW_HEIGHT, position: 'relative' }}>
      <div style={{ flex: `0 0 ${GUTTER_WIDTH}px`, position: 'relative' }}>
        <div
          data-testid="station-rail"
          style={{
            background: color,
            bottom: isLast ? ROW_HEIGHT - DOT_CENTER : 0,
            left: (GUTTER_WIDTH - RAIL_WIDTH) / 2,
            position: 'absolute',
            top: isFirst ? DOT_CENTER : 0,
            width: RAIL_WIDTH,
          }}
        />
        <div
          data-testid="station-dot"
          style={{
            alignItems: 'center',
            background: color,
            borderRadius: '50%',
            display: 'flex',
            height: DOT_SIZE,
            justifyContent: 'center',
            left: (GUTTER_WIDTH - DOT_SIZE) / 2,
            position: 'absolute',
            top: DOT_CENTER - DOT_SIZE / 2,
            width: DOT_SIZE,
            zIndex: 1,
          }}
        >
          {isTerminus
            ? null
            : (
                <div
                  className="bg-secondary"
                  data-testid="station-dot-hole"
                  style={{ borderRadius: '50%', height: DOT_HOLE_SIZE, width: DOT_HOLE_SIZE }}
                />
              )}
        </div>
      </div>
      <p className={`pt-0.5 font-mta font-bold${item.isAddition || variant === 'new-line' ? '' : ' text-muted-foreground'}`} style={{ margin: 0 }}>
        {item.name}
        {item.isAddition && variant === 'extension'
          ? (
              <span style={{ color, fontSize: 9, marginLeft: 6 }}>New</span>
            )
          : null}
      </p>
    </li>
  )
}
