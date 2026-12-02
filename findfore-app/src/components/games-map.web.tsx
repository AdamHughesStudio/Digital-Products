import { lazy, Suspense } from 'react';
import { View } from 'react-native';

import type { GamesMapProps } from './games-map.types';
import { colors } from '@/constants/theme';

/**
 * The web map. The mapping libraries are large and most visits never show a map, so they're loaded
 * the first time a map appears, not with the rest of the app. A plain panel holds the space meanwhile.
 */
const LeafletMap = lazy(() => import('./games-map-leaflet'));

export function GamesMap(props: GamesMapProps) {
  return (
    <Suspense fallback={<View style={{ flex: 1, backgroundColor: colors.mist }} accessibilityLabel="Loading the map" />}>
      <LeafletMap {...props} />
    </Suspense>
  );
}
