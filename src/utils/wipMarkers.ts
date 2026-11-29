import type { WipMarker } from '../types/project';

export const WIP_MARKER_TTL_MS = 12 * 60 * 60 * 1000;

export function isWipMarkerExpired(marker: WipMarker, now = Date.now()): boolean {
  const createdAt = Date.parse(marker.createdAt);
  return !Number.isFinite(createdAt) || now >= createdAt + WIP_MARKER_TTL_MS;
}

export function getUnexpiredWipMarkers(markers: WipMarker[], now = Date.now()): WipMarker[] {
  return markers.filter((marker) => !isWipMarkerExpired(marker, now));
}
