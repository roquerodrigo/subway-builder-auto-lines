import type { MapDrawing } from '@/application/AutoLines';
import type { PreviewOverlay } from '@/ui/MapOverlay';

import { React } from '@/ui/react';

export function useMapDrawing(overlay: PreviewOverlay, drawing: MapDrawing | null): void {
  React.useEffect(() => {
    if (drawing === null || !isDrawable(drawing)) {
      overlay.clear();

      return;
    }
    overlay.show(drawing);

    return () => {
      overlay.clear();
    };
  }, [overlay, drawing]);
}

function isDrawable(drawing: MapDrawing): boolean {
  return drawing.lines.some((line) => line.length >= 2);
}
