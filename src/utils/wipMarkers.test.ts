import assert from 'node:assert/strict';
import test from 'node:test';
import type { WipMarker } from '../types/project';
import { getUnexpiredWipMarkers, isWipMarkerExpired, WIP_MARKER_TTL_MS } from './wipMarkers';

const marker = (id: string, createdAt: string): WipMarker => ({
  id,
  floorId: 'floor-1',
  position: { x: 0, y: 0 },
  activity: 'Brickwork',
  label: 'Block work',
  status: 'active',
  createdAt,
});

test('WIP marker expires at 12 hours after creation', () => {
  const createdAt = Date.parse('2026-01-01T00:00:00.000Z');
  const wipMarker = marker('marker-1', new Date(createdAt).toISOString());

  assert.equal(isWipMarkerExpired(wipMarker, createdAt + WIP_MARKER_TTL_MS - 1), false);
  assert.equal(isWipMarkerExpired(wipMarker, createdAt + WIP_MARKER_TTL_MS), true);
});

test('unexpired marker filtering removes expired and invalid timestamps', () => {
  const now = Date.parse('2026-01-01T12:00:00.000Z');
  const stillActive = marker('active', new Date(now - WIP_MARKER_TTL_MS + 1).toISOString());
  const expired = marker('expired', new Date(now - WIP_MARKER_TTL_MS).toISOString());
  const invalid = marker('invalid', 'not-a-date');

  assert.deepEqual(getUnexpiredWipMarkers([stillActive, expired, invalid], now), [stillActive]);
});
