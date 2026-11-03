import { ElementCategory } from '../types/project';

const layerHasToken = (layer: string, tokens: string[]): boolean => {
  const normalized = layer.toLowerCase();
  return tokens.some((token) => new RegExp(`(^|[^a-z0-9])${token}(?=$|[^a-z0-9])`, 'i').test(normalized));
};

export const isCadAnnotationLayer = (layer: string): boolean =>
  layerHasToken(layer, ['text', 'anno', 'annotation', 'dim', 'dims', 'dimension', 'iden', 'identifier', 'label', 'note', 'tag', 'hatch', 'pattern', 'defpoints']);

export const inferCadElementCategory = (layer: string): ElementCategory | undefined => {
  if (isCadAnnotationLayer(layer)) return undefined;

  if (layerHasToken(layer, ['door'])) return 'Door';
  if (layerHasToken(layer, ['window', 'windows', 'win', 'glazing', 'glaz'])) return 'Window';
  if (layerHasToken(layer, ['opening', 'openings', 'vent', 'vents', 'cutout'])) return 'Opening';
  if (layerHasToken(layer, ['column', 'columns', 'col', 'cols', 'pillar', 'pillars', 'pedestal', 'pedestals'])) return 'Column';
  if (layerHasToken(layer, ['beam', 'beams', 'girder', 'girders', 'lintel', 'lintels', 'joist', 'joists'])) return 'Beam';
  if (layerHasToken(layer, ['strs']) && !layerHasToken(layer, ['mbnd'])) return 'Beam';
  if (layerHasToken(layer, ['slab', 'slabs', 'deck', 'soffit'])) return 'Slab';
  if (layerHasToken(layer, ['wall', 'walls', 'masonry', 'partition', 'partitions', 'brickwork', 'blockwork'])) return 'Wall';

  if (/^(?:s|rcc|struct|structural)[-_ ]+(?:floor|roof)(?:[-_ ]|$)/i.test(layer)) return 'Slab';
  return undefined;
};