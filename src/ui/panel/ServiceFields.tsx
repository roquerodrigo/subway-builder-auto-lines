import type { HeadwayMinutes, LineService } from '@/service/ServiceSettings';

import {
  MAX_CARS_PER_TRAIN,
  MAX_HEADWAY_MINUTES,
  MIN_CARS_PER_TRAIN,
  MIN_HEADWAY_MINUTES,
} from '@/service/ServiceSettings';
import { NumberField } from '@/ui/components/NumberField';
import { Fragment, h } from '@/ui/react';

const HEADWAY_PERIODS: readonly {
  readonly label: string;
  readonly period: keyof HeadwayMinutes;
}[] = [
  {
    label: 'Peak',
    period: 'peak',
  },
  {
    label: 'Midday',
    period: 'midday',
  },
  {
    label: 'Off-peak',
    period: 'offPeak',
  },
  {
    label: 'Night',
    period: 'night',
  },
];

export interface ServiceFieldProps {
  readonly disabled: boolean;
  readonly onChange: (service: LineService) => void;
  readonly service: LineService;
}

export function CarsPerTrainField({ disabled, onChange, service }: ServiceFieldProps): JSX.Element {
  return (
    <NumberField
      disabled={disabled}
      label="Cars per train"
      maximum={MAX_CARS_PER_TRAIN}
      minimum={MIN_CARS_PER_TRAIN}
      onChange={(carsPerTrain) => {
        onChange({
          ...service,
          carsPerTrain,
        });
      }}
      value={service.carsPerTrain}
    />
  );
}

export function HeadwayFields({ disabled, onChange, service }: ServiceFieldProps): JSX.Element {
  return (
    <Fragment>
      {HEADWAY_PERIODS.map(({ label, period }) => (
        <NumberField
          disabled={disabled}
          key={period}
          label={label}
          maximum={MAX_HEADWAY_MINUTES}
          minimum={MIN_HEADWAY_MINUTES}
          onChange={(minutes) => {
            onChange({
              ...service,
              headwayMinutes: {
                ...service.headwayMinutes,
                [period]: minutes,
              },
            });
          }}
          suffix="min"
          value={service.headwayMinutes[period]}
        />
      ))}
    </Fragment>
  );
}
