import type { StationListItem } from '@/application/AutoLines';

import { h } from '@/ui/react';

export interface StationListProps {
  readonly color: string;
  readonly items: readonly StationListItem[];
  readonly variant: StationListVariant;
}

export type StationListVariant = 'extension' | 'new-line';

interface RailSegment {
  readonly className: string;
  readonly visible: boolean;
}

interface StationRowProps {
  readonly color: string;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly item: StationListItem;
  readonly variant: StationListVariant;
}

export function StationList({ color, items, variant }: StationListProps): JSX.Element {
  return (
    <ul
      aria-label="Stations"
      style={{
        listStyle: 'none',
        margin: 0,
        padding: 0,
      }}
    >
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
  );
}

function railSegments(isFirst: boolean, isLast: boolean): readonly RailSegment[] {
  if (isFirst && isLast) {
    return [];
  }
  if (isFirst) {
    return [
      {
        className: 'w-1 h-full',
        visible: false,
      },
      {
        className: 'w-1 h-full',
        visible: true,
      },
      {
        className: 'w-1 h-full',
        visible: true,
      },
    ];
  }
  if (isLast) {
    return [
      {
        className: 'w-1 h-2.5 flex-none',
        visible: true,
      },
      {
        className: 'w-1 h-full',
        visible: false,
      },
    ];
  }

  return [
    {
      className: 'w-1 h-full',
      visible: true,
    },
    {
      className: 'w-1 h-full',
      visible: true,
    },
  ];
}

function StationRow({ color, isFirst, isLast, item, variant }: StationRowProps): JSX.Element {
  const isTerminus = isFirst || isLast;
  const muted = variant === 'extension' && !item.isAddition;

  return (
    <li className="flex w-full text-xs relative">
      <div className="flex gap-2 h-10">
        <div className="flex">
          <div className="w-5 h-5 flex items-center justify-center aspect-square z-20">
            <div
              className="aspect-square rounded-full flex items-center justify-center w-3"
              data-testid="station-dot"
              style={{ backgroundColor: color }}
            >
              {isTerminus ? null : (
                <div
                  className="absolute w-1.5 aspect-square rounded-full bg-secondary"
                  data-testid="station-dot-hole"
                />
              )}
            </div>
          </div>
          <div
            className="absolute bottom-0 h-full w-5 flex flex-col items-center z-0"
            data-testid="station-rail"
          >
            {railSegments(isFirst, isLast).map((segment, position) => (
              <div
                className={segment.visible ? segment.className : `${segment.className} opacity-0`}
                key={position}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>
        <div className="flex flex-col h-full justify-start gap-0.5">
          <p
            className={
              muted
                ? 'pt-0.5 font-mta font-bold text-muted-foreground'
                : 'pt-0.5 font-mta font-bold'
            }
          >
            {item.name}
            {item.isAddition && variant === 'extension' ? (
              <span
                style={{
                  color,
                  fontSize: 9,
                  marginLeft: 6,
                }}
              >
                New
              </span>
            ) : null}
          </p>
        </div>
      </div>
    </li>
  );
}
