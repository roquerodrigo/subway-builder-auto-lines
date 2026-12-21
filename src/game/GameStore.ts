import type { GameState, StoreCallbacks } from '@/game/GameState';

export class GameStore {
  constructor(private readonly callbacks: StoreCallbacks) {}

  state(): GameState {
    return this.callbacks.getState();
  }
}
