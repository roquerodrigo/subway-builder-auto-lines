import type { StoreCallbacks } from '@/game/GameState'
import type { SubwayBuilderApi } from '@/game/SubwayBuilderApi'

declare global {
  interface Window {
    __subwayBuilder_storeCallbacks__?: StoreCallbacks
    SubwayBuilderAPI?: SubwayBuilderApi
  }
}

export {}
