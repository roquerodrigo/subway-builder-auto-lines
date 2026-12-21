import type { ModStorage, SubwayBuilderApi } from '@/game/SubwayBuilderApi';

import { AutoLinesService } from '@/application/AutoLinesService';
import { AdaptiveRouteCommitter } from '@/building/AdaptiveRouteCommitter';
import { LineCreator } from '@/building/LineCreator';
import { LineExtender } from '@/building/LineExtender';
import { GameStore } from '@/game/GameStore';
import { LineColorPalette } from '@/newline/LineColorPalette';
import { apiSessionIdSource, apiTrainTypeLookup } from '@/service/GameServiceAdapters';
import { LineSorter } from '@/service/LineSorter';
import { MemoryStorage } from '@/service/MemoryStorage';
import { ProvisionService } from '@/service/ProvisionService';
import { ServiceActions } from '@/service/ServiceActions';
import { SessionSettingsRepository } from '@/service/SessionSettingsRepository';
import { logger } from '@/shared/Logger';
import { MapOverlay } from '@/ui/MapOverlay';
import { createAutoLinesPanel } from '@/ui/panel/AutoLinesPanel';
import { PanelGeometry } from '@/ui/PanelGeometry';
import { PanelRegistrar } from '@/ui/PanelRegistrar';

function bootstrap(): void {
  const api = window.SubwayBuilderAPI;
  if (api === undefined) {
    logger.error('SubwayBuilderAPI not found!');

    return;
  }
  const callbacks = window.__subwayBuilder_storeCallbacks__;
  if (typeof callbacks?.getState !== 'function') {
    logger.error('internal store not found — mod disabled.');

    return;
  }
  const store = new GameStore(callbacks);
  const settings = new SessionSettingsRepository(modStorage(api), apiSessionIdSource(api));
  const provisioner = new ProvisionService(store, settings, apiTrainTypeLookup(api));
  const sorter = new LineSorter(store, settings);
  const coordinatePrecision = (): number | undefined =>
    api.utils?.getConstants?.()?.COORD_PRECISION;
  const buildDependencies = {
    coordinatePrecision,
    ordering: sorter,
    provisioner,
    store,
  };
  const committer = new AdaptiveRouteCommitter(store, api);
  const palette = new LineColorPalette();
  const autoLines = new AutoLinesService({
    actions: new ServiceActions(store, settings, provisioner, sorter),
    api,
    coordinatePrecision,
    creator: new LineCreator(buildDependencies, committer, palette),
    extender: new LineExtender(buildDependencies, committer),
    palette,
    settings,
    sorter,
    store,
  });
  const geometry = new PanelGeometry();
  const panel = createAutoLinesPanel({
    autoLines,
    geometry,
    nextColor: (current) => palette.next(current),
    notify: (message, type) => api.ui?.showNotification?.(message, type),
    overlay: new MapOverlay(() => api.utils?.getMap?.()),
  });
  geometry.clampStored();
  const registrar = new PanelRegistrar(api, panel, geometry);
  registrar.register();
  registrar.subscribeToLifecycle({
    onGameEnd: () => void settings.onGameEnd(),
    onGameInit: () => void settings.bind(),
    onGameLoaded: () => void settings.bind(),
  });
  logger.log('mod loaded.');
}

function modStorage(api: SubwayBuilderApi): ModStorage {
  const scoped = api.storage?.scoped?.();
  if (scoped !== undefined) {
    return scoped;
  }
  logger.warn('mod storage unavailable — settings will not be kept across restarts.');

  return new MemoryStorage();
}

bootstrap();
