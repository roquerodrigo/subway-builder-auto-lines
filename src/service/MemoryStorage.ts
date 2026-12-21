import type { ModStorage } from '@/game/SubwayBuilderApi';

export class MemoryStorage implements ModStorage {
  private readonly values = new Map<string, unknown>();

  delete(key: string): Promise<void> {
    this.values.delete(key);

    return Promise.resolve();
  }

  get(key: string): Promise<unknown> {
    return Promise.resolve(this.values.get(key));
  }

  keys(): Promise<string[]> {
    return Promise.resolve([...this.values.keys()]);
  }

  set(key: string, value: unknown): Promise<void> {
    this.values.set(key, value);

    return Promise.resolve();
  }
}
