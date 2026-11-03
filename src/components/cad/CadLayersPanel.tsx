import React, { useState, useRef, useEffect } from 'react';
import { CadLayer } from '../../types/cad';
import { Eye, EyeOff, Layers, Search, Palette, X, Sparkles, Check, RotateCcw, LocateFixed, Filter } from 'lucide-react';
import { CAD_PALETTE_SWATCHES, suggestLayerColor } from '../../utils/dxfColors';

interface CadLayersPanelProps {
  layers: Record<string, CadLayer>;
  onToggleLayer: (layerName: string) => void;
  onToggleAllLayers: (visible: boolean) => void;
  onUpdateLayerColor: (layerName: string, color: string) => void;
  onAutoColorizeAllLayers?: () => void;
  selectedLayer?: string;
  onSelectLayer?: (layerName: string) => void;
  onZoomToLayer?: (layerName: string) => void;
  onIsolateLayer?: (layerName: string) => void;
}

export const CadLayersPanel: React.FC<CadLayersPanelProps> = ({
  layers,
  onToggleLayer,
  onToggleAllLayers,
  onUpdateLayerColor,
  onAutoColorizeAllLayers,
  selectedLayer,
  onSelectLayer,
  onZoomToLayer,
  onIsolateLayer,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeColorPickerLayer, setActiveColorPickerLayer] = useState<string | null>(null);
  const [customHexInput, setCustomHexInput] = useState<string>('');
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const layerList = Object.values(layers);

  const filteredLayers = layerList.filter((layer) =>
    layer.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const allVisible = layerList.length > 0 && layerList.every((l) => l.visible);
  const visibleCount = layerList.filter((l) => l.visible).length;

  // Handle clicking outside color popover
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setActiveColorPickerLayer(null);
      }
    }
    if (activeColorPickerLayer) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [activeColorPickerLayer]);

  const handleOpenColorPicker = (layer: CadLayer, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveColorPickerLayer(layer.name);
    setCustomHexInput(layer.color || '#94A3B8');
  };

  const handleSelectColor = (layerName: string, hexColor: string) => {
    onUpdateLayerColor(layerName, hexColor);
    setCustomHexInput(hexColor);
    setActiveColorPickerLayer(null);
  };

  const handleApplyCustomHex = (layerName: string) => {
    let clean = customHexInput.trim();
    if (!clean.startsWith('#')) clean = `#${clean}`;
    if (/^#[0-9A-Fa-f]{6}$/.test(clean) || /^#[0-9A-Fa-f]{3}$/.test(clean)) {
      onUpdateLayerColor(layerName, clean);
      setActiveColorPickerLayer(null);
    }
  };

  return (
    <div className="w-68 bg-neutral-900 border-r border-neutral-800 flex flex-col h-full text-xs select-none">
      {/* Header */}
      <div className="p-3 border-b border-neutral-800 flex flex-col gap-2 bg-neutral-950">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-medium text-neutral-200">
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>CAD Layers ({visibleCount}/{layerList.length})</span>
          </div>
          <button
            onClick={() => onToggleAllLayers(!allVisible)}
            className="text-[11px] text-cyan-400 hover:text-cyan-300 font-medium transition-colors cursor-pointer"
          >
            {allVisible ? 'Hide All' : 'Show All'}
          </button>
        </div>

        {/* Global Auto-Colorize Quick Action */}
        {onAutoColorizeAllLayers && (
          <button
            onClick={onAutoColorizeAllLayers}
            title="Auto-assign distinctive architectural CAD colors to all layers"
            className="w-full flex items-center justify-center gap-1.5 py-1 px-2 bg-neutral-900 hover:bg-neutral-800 text-amber-300 border border-amber-500/30 rounded text-[11px] font-medium transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Auto-Colorize All Layers</span>
          </button>
        )}
      </div>

      {/* Search Input */}
      <div className="p-2 border-b border-neutral-800 bg-neutral-900/80">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-2.5" />
          <input
            type="text"
            placeholder="Search layers..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-7 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200 text-xs focus:outline-hidden focus:border-cyan-500"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2 top-2 text-neutral-500 hover:text-neutral-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Layer List */}
      <div className="flex-1 overflow-y-auto divide-y divide-neutral-800/40 relative">
        {filteredLayers.length === 0 ? (
          <div className="p-6 text-center text-neutral-500 text-xs">
            {searchTerm ? `No layers matching "${searchTerm}"` : 'No layers available'}
          </div>
        ) : (
          filteredLayers.map((layer) => {
            const isSelected = selectedLayer === layer.name;
            const isPickerOpen = activeColorPickerLayer === layer.name;

            return (
              <div
                key={layer.name}
                onClick={() => onSelectLayer && onSelectLayer(layer.name)}
                className={`relative flex items-center justify-between px-3 py-2 hover:bg-neutral-800/60 cursor-pointer transition-colors group ${
                  isSelected ? 'bg-neutral-800/90 text-white font-medium' : 'text-neutral-300'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-2">
                  {/* Visibility Toggle */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleLayer(layer.name);
                    }}
                    title={layer.visible ? 'Hide layer' : 'Show layer'}
                    className="text-neutral-400 hover:text-neutral-100 transition-colors shrink-0"
                  >
                    {layer.visible ? (
                      <Eye className="w-3.5 h-3.5 text-cyan-400" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-neutral-600" />
                    )}
                  </button>

                  {/* Interactive Layer Color Chip / Button */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleOpenColorPicker(layer, e)}
                      title={`Change color for layer "${layer.name}" (Current: ${layer.color || '#94A3B8'})`}
                      className="w-4 h-4 rounded-xs border border-white/30 shadow-xs transition-transform hover:scale-125 focus:ring-1 focus:ring-cyan-400 cursor-pointer flex items-center justify-center"
                      style={{ backgroundColor: layer.color || '#94A3B8' }}
                    >
                      <span className="sr-only">Change color</span>
                    </button>
                  </div>

                  {/* Layer Name */}
                  <span
                    className={`truncate font-mono text-[11px] ${
                      layer.visible ? 'text-neutral-200' : 'text-neutral-600 line-through'
                    }`}
                    title={layer.name}
                  >
                    {layer.name}
                  </span>
                </div>

                {/* Entity Count & Layer Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-mono text-neutral-500 tabular-nums">
                    {layer.entityCount}
                  </span>

                  {/* Zoom to layer */}
                  {onZoomToLayer && layer.entityCount > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onZoomToLayer(layer.name);
                      }}
                      title={`Zoom to all entities on layer "${layer.name}"`}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-neutral-400 hover:text-cyan-300 transition-opacity"
                    >
                      <LocateFixed className="w-3 h-3" />
                    </button>
                  )}

                  {/* Isolate layer */}
                  {onIsolateLayer && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onIsolateLayer(layer.name);
                      }}
                      title={`Isolate layer "${layer.name}" (hide all others)`}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-neutral-400 hover:text-amber-400 transition-opacity"
                    >
                      <Filter className="w-3 h-3" />
                    </button>
                  )}

                  {/* Hover Quick Color Picker Trigger */}
                  <button
                    type="button"
                    onClick={(e) => handleOpenColorPicker(layer, e)}
                    title="Choose color"
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-neutral-400 hover:text-cyan-300 transition-opacity"
                  >
                    <Palette className="w-3 h-3" />
                  </button>
                </div>

                {/* Color Picker Popover Dropdown */}
                {isPickerOpen && (
                  <div
                    ref={popoverRef}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-8 top-8 z-50 w-64 bg-neutral-900 border border-neutral-700 rounded-lg shadow-2xl p-3 text-xs space-y-2.5 animate-in fade-in zoom-in-95 duration-150"
                  >
                    {/* Popover Header */}
                    <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-xs shrink-0 border border-white/20"
                          style={{ backgroundColor: layer.color }}
                        />
                        <span className="font-semibold text-neutral-200 truncate font-mono text-[11px]">
                          {layer.name}
                        </span>
                      </div>
                      <button
                        onClick={() => setActiveColorPickerLayer(null)}
                        className="text-neutral-400 hover:text-white p-0.5"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Architectural Standard Swatches */}
                    <div>
                      <div className="text-[10px] uppercase font-semibold text-neutral-400 mb-1.5 tracking-wider">
                        CAD Palette Presets
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {CAD_PALETTE_SWATCHES.map((swatch) => {
                          const isCurrent = (layer.color || '').toUpperCase() === swatch.hex.toUpperCase();
                          return (
                            <button
                              key={swatch.hex}
                              type="button"
                              onClick={() => handleSelectColor(layer.name, swatch.hex)}
                              title={`${swatch.name} (${swatch.hex})`}
                              className={`h-5 rounded-xs border transition-transform hover:scale-110 flex items-center justify-center ${
                                isCurrent
                                  ? 'border-white ring-2 ring-cyan-400 ring-offset-1 ring-offset-neutral-900'
                                  : 'border-white/20 hover:border-white'
                              }`}
                              style={{ backgroundColor: swatch.hex }}
                            >
                              {isCurrent && <Check className="w-3 h-3 text-white drop-shadow-md" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Custom Hex and HTML5 Color Picker */}
                    <div className="border-t border-neutral-800 pt-2 space-y-2">
                      <div className="text-[10px] uppercase font-semibold text-neutral-400 tracking-wider">
                        Custom Color
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={customHexInput.startsWith('#') && customHexInput.length === 7 ? customHexInput : layer.color}
                          onChange={(e) => {
                            setCustomHexInput(e.target.value);
                            onUpdateLayerColor(layer.name, e.target.value);
                          }}
                          className="w-7 h-7 bg-transparent border-0 rounded cursor-pointer p-0 shrink-0"
                          title="Open native color picker"
                        />
                        <input
                          type="text"
                          value={customHexInput}
                          onChange={(e) => setCustomHexInput(e.target.value)}
                          placeholder="#EF4444"
                          maxLength={7}
                          className="flex-1 px-2 py-1 bg-neutral-950 border border-neutral-800 rounded font-mono text-[11px] text-neutral-200 focus:outline-hidden focus:border-cyan-500 uppercase"
                        />
                        <button
                          type="button"
                          onClick={() => handleApplyCustomHex(layer.name)}
                          className="px-2 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded font-medium text-[11px] transition-colors"
                        >
                          Set
                        </button>
                      </div>

                      {/* Smart Suggestion Shortcut */}
                      <button
                        type="button"
                        onClick={() => {
                          const suggested = suggestLayerColor(layer.name);
                          handleSelectColor(layer.name, suggested);
                        }}
                        className="w-full flex items-center justify-center gap-1 py-1 text-[10px] text-cyan-400 hover:text-cyan-300 hover:bg-neutral-800 rounded transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset to Architectural Standard</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
