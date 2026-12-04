export const sensorIds = ['amber', 'cyan', 'violet'] as const;
export type SensorId = typeof sensorIds[number];
export const bestKey = 'energy-range.best.v1';

export class Round {
  readonly activated = new Set<SensorId>();
  pulses = 0;

  get complete() {
    return this.activated.size === sensorIds.length;
  }

  pulse(sensor: SensorId | undefined) {
    if (this.complete) return;
    this.pulses++;
    if (sensor) this.activated.add(sensor);
  }
}

export function parseBest(value: string | null) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= sensorIds.length ? count : undefined;
}
