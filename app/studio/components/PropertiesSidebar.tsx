'use client';

import React, { useState } from 'react';
import { FurnitureInstance, RoomSettings, WallSettings, WallOpening, WallSide } from '../types/furniture';
import { MATERIAL_OPTIONS, WALL_PBR_PRESETS, FLOOR_PBR_PRESETS } from '../lib/furniture-data';
import { OPENING_FRAME_COLORS, GLASS_PRESETS } from '../lib/wall-builders';
import {
  Trash2,
  Copy,
  Home,
  Layers,
  Sun,
  RotateCw,
  Box,
  Palette,
  ArrowUpFromLine,
  Sliders,
  Grid3x3,
  Magnet,
  DoorOpen,
  AppWindow,
  X,
  Eye,
  Sparkles,
  ChevronRight,
  Lightbulb,
  Lock,
  Unlock,
  Move3D,
  Globe,
  Compass,
} from 'lucide-react';

interface PropertiesSidebarProps {
  selected: FurnitureInstance | null;
  selectedOpening?: WallOpening | null;
  room: RoomSettings;
  onUpdateRoom: (room: RoomSettings) => void;
  onUpdate: (uid: number, updates: Partial<FurnitureInstance>) => void;
  onRemove: (uid: number) => void;
  onDuplicate: (uid: number) => void;
  onUpdateOpening?: (id: string, updates: Partial<WallOpening>) => void;
  onRemoveOpening?: (id: string) => void;
  onDuplicateOpening?: (id: string) => void;
  onDeselectAll?: () => void;
  onClose?: () => void;
  showGrid?: boolean;
  onToggleGrid?: (show: boolean) => void;
  snapOn?: boolean;
  onToggleSnap?: (snap: boolean) => void;
  autoTransparency?: boolean;
  onToggleAutoTransparency?: (transparency: boolean) => void;
  gizmoEnabled?: boolean;
  onToggleGizmo?: (enabled: boolean) => void;
  gizmoMode?: 'translate' | 'rotate';
  onGizmoModeChange?: (mode: 'translate' | 'rotate') => void;
  transformMode?: 'locked' | 'translate' | 'rotate_y' | 'rotate_full';
  onTransformModeChange?: (mode: 'locked' | 'translate' | 'rotate_y' | 'rotate_full') => void;
  hoveredWallId?: string | null;
  onHoverWall?: (wallId: string | null) => void;
  showWallTags?: boolean;
  onToggleWallTags?: () => void;
}

export default function PropertiesSidebar({
  selected,
  selectedOpening,
  room,
  onUpdateRoom,
  onUpdate,
  onRemove,
  onDuplicate,
  onUpdateOpening,
  onRemoveOpening,
  onDuplicateOpening,
  onDeselectAll,
  onClose,
  showGrid = false,
  onToggleGrid,
  snapOn = true,
  onToggleSnap,
  autoTransparency = true,
  onToggleAutoTransparency,
  gizmoEnabled = false,
  onToggleGizmo,
  gizmoMode = 'translate',
  onGizmoModeChange,
  transformMode = 'locked',
  onTransformModeChange,
  hoveredWallId,
  onHoverWall,
  showWallTags = true,
  onToggleWallTags,
}: PropertiesSidebarProps) {
  const [activeWallTab, setActiveWallTab] = useState<keyof RoomSettings['walls']>('back');
  const [sidebarTab, setSidebarTab] = useState<'item' | 'room'>('item');
  const [selectedFloorTarget, setSelectedFloorTarget] = useState<string>('__base__');

  const updateWall = (key: keyof RoomSettings['walls'], updates: Partial<WallSettings>) => {
    onUpdateRoom({
      ...room,
      walls: {
        ...room.walls,
        [key]: { ...room.walls[key], ...updates },
      },
    });
  };

  // OPENING ARCHITECTURE SETTINGS (When a door or window is selected)
  if (selectedOpening) {
    const isDoor = selectedOpening.type.startsWith('door');
    const Icon = isDoor ? DoorOpen : AppWindow;
    const customWall = room.customWalls?.find((w) => w.id === selectedOpening.wallSide);
    const currentWallLength = customWall
      ? Math.max(0.1, Math.hypot(customWall.end.x - customWall.start.x, customWall.end.y - customWall.start.y))
      : selectedOpening.wallSide === 'back' || selectedOpening.wallSide === 'front'
        ? room.width
        : room.depth;

    if (sidebarTab !== 'room') {
      return (
        <aside className="w-80 flex-shrink-0 glass-panel border-l border-white/10 h-full overflow-y-auto flex flex-col z-20 backdrop-blur-xl shadow-2xl p-5 gap-6">
          {/* Top Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/5 border border-white/10">
            <button
              onClick={() => setSidebarTab('item')}
              className="py-1.5 text-[11px] font-semibold rounded-lg flex items-center justify-center gap-1.5 bg-primary text-white shadow-sm"
            >
              <AppWindow className="size-3.5" />
              <span>Esquadria</span>
            </button>
            <button
              onClick={() => setSidebarTab('room')}
              className="py-1.5 text-[11px] font-semibold rounded-lg flex items-center justify-center gap-1.5 text-on-surface-variant hover:text-white"
            >
              <Sun className="size-3.5" />
              <span>Ambiente & Luz</span>
            </button>
          </div>

          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <div className="size-8 rounded-lg bg-primary/20 flex items-center justify-center border border-primary/30 flex-shrink-0">
              <Icon className="size-4 text-primary" />
            </div>
            <div className="flex flex-col min-w-0">
              <h2 className="font-headline font-bold text-xs tracking-wider uppercase text-primary truncate">
                {selectedOpening.name}
              </h2>
              <span className="text-[10px] text-on-surface-variant font-mono">
                {customWall
                  ? `Parede ${room.customWalls!.findIndex((w) => w.id === selectedOpening.wallSide) + 1} (${currentWallLength.toFixed(2)}m)`
                  : `Parede: ${(selectedOpening.wallSide || 'back').toUpperCase()}`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => onUpdateOpening?.(selectedOpening.id, { locked: !selectedOpening.locked })}
              className={`p-1.5 rounded-lg transition-colors ${
                selectedOpening.locked
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30'
                  : 'bg-white/5 hover:bg-white/10 text-on-surface'
              }`}
              title={
                selectedOpening.locked
                  ? 'Vão Travado: Clique para destravar movimentação no 3D'
                  : 'Vão Destravado: Clique para travar contra movimentação acidental'
              }
            >
              {selectedOpening.locked ? <Lock className="size-4" /> : <Unlock className="size-4" />}
            </button>
            <button
              onClick={() => onDuplicateOpening?.(selectedOpening.id)}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-on-surface transition-colors"
              title="Duplicar Vão na Parede"
            >
              <Copy className="size-4" />
            </button>
            <button
              onClick={() => onRemoveOpening?.(selectedOpening.id)}
              className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
              title="Excluir Vão (Delete)"
            >
              <Trash2 className="size-4" />
            </button>
            {onClose ? (
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-on-surface-variant hover:text-white transition-colors"
                title="Ocultar Painel ( ] )"
              >
                <ChevronRight className="size-4" />
              </button>
            ) : (
              <button
                onClick={() => onDeselectAll?.()}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-on-surface-variant hover:text-white transition-colors"
                title="Fechar Painel (Esc)"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>

        {/* Parede Associada */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="size-3.5 text-primary" /> Parede Instalada
            </span>
            {onToggleWallTags && (
              <button
                type="button"
                onClick={onToggleWallTags}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 transition-all ${
                  showWallTags
                    ? 'bg-primary/20 text-primary border border-primary/40'
                    : 'bg-white/5 text-on-surface-variant hover:text-white border border-white/10'
                }`}
                title="Exibir/Ocultar números das paredes no espaço 3D"
              >
                <Eye className="size-3" />
                <span>Tags 3D</span>
              </button>
            )}
          </div>
          {room.customWalls && room.customWalls.length > 0 ? (
            <div className="grid grid-cols-2 gap-1.5 bg-white/5 p-1.5 rounded-xl max-h-52 overflow-y-auto">
              {room.customWalls.map((w, idx) => {
                const wallId = w.id || `w_${idx}`;
                const wLen = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
                const isActive = selectedOpening.wallSide === wallId;
                const isHovered = hoveredWallId === wallId;
                return (
                  <button
                    key={wallId}
                    onClick={() => onUpdateOpening?.(selectedOpening.id, { wallSide: wallId })}
                    onMouseEnter={() => onHoverWall?.(wallId)}
                    onMouseLeave={() => onHoverWall?.(null)}
                    className={`px-2.5 py-2 text-[11px] font-semibold rounded-lg transition-all text-left flex items-center justify-between gap-1.5 border ${
                      isActive
                        ? 'bg-primary text-white shadow-md shadow-primary/30 border-primary/60 ring-1 ring-white/30'
                        : isHovered
                        ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/50 scale-[1.02]'
                        : 'bg-white/5 text-on-surface-variant hover:text-white hover:bg-white/10 border-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`size-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                          isActive
                            ? 'bg-white text-primary'
                            : isHovered
                            ? 'bg-cyan-400 text-slate-900 font-black'
                            : 'bg-white/15 text-white'
                        }`}
                      >
                        P{idx + 1}
                      </span>
                      <span className="truncate text-xs">Parede {idx + 1}</span>
                    </div>
                    <span className="text-[10px] font-mono shrink-0 opacity-80">{wLen.toFixed(2)}m</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-1 bg-white/5 p-1 rounded-xl">
              {(['back', 'front', 'left', 'right'] as const).map((side, idx) => {
                const labels: Record<string, string> = {
                  back: 'P1 Traseira',
                  front: 'P2 Frontal',
                  left: 'P3 Esquerda',
                  right: 'P4 Direita',
                };
                const isActive = selectedOpening.wallSide === side;
                const isHovered = hoveredWallId === side;
                return (
                  <button
                    key={side}
                    onClick={() => onUpdateOpening?.(selectedOpening.id, { wallSide: side })}
                    onMouseEnter={() => onHoverWall?.(side)}
                    onMouseLeave={() => onHoverWall?.(null)}
                    className={`py-1.5 text-[10px] font-semibold rounded-lg transition-all ${
                      isActive
                        ? 'bg-primary text-white shadow-sm ring-1 ring-white/30'
                        : isHovered
                        ? 'bg-cyan-500/25 text-cyan-200'
                        : 'text-on-surface-variant hover:text-white'
                    }`}
                  >
                    {labels[side] || side}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Posição na Parede (0% a 100%) */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="text-on-surface-variant flex items-center gap-1.5">
              <Sliders className="size-3.5 text-primary" /> Posição na Parede
            </span>
            <span className="font-mono text-primary">
              {(selectedOpening.position * currentWallLength).toFixed(2)}m ({Math.round(selectedOpening.position * 100)}%)
            </span>
          </div>
          <input
            type="range"
            min="0.08"
            max="0.92"
            step="0.01"
            value={selectedOpening.position}
            onChange={(e) =>
              onUpdateOpening?.(selectedOpening.id, { position: parseFloat(e.target.value) || 0.5 })
            }
            className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
          />
          <div className="flex justify-between text-[9px] text-on-surface-variant font-mono">
            <span>Início (0m)</span>
            <button
              onClick={() => onUpdateOpening?.(selectedOpening.id, { position: 0.5 })}
              className="text-primary hover:underline"
            >
              Centralizar (50%)
            </button>
            <span>Fim ({currentWallLength.toFixed(1)}m)</span>
          </div>

          <div
            onClick={() => onUpdateOpening?.(selectedOpening.id, { locked: !selectedOpening.locked })}
            className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer transition-all ${
              selectedOpening.locked
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                : 'bg-white/5 border-white/10 text-on-surface-variant hover:text-white hover:bg-white/10'
            }`}
          >
            <div className="flex items-center gap-2">
              {selectedOpening.locked ? (
                <Lock className="size-3.5 text-amber-400" />
              ) : (
                <Unlock className="size-3.5 text-emerald-400" />
              )}
              <span className="text-[11px] font-medium">
                {selectedOpening.locked ? 'Movimentação no 3D: Bloqueada' : 'Movimentação no 3D: Livre'}
              </span>
            </div>
            <span className="text-[10px] font-mono opacity-80 underline">
              {selectedOpening.locked ? 'Destravar' : 'Travar'}
            </span>
          </div>
        </div>

        {/* Dimensões do Vão */}
        <div className="space-y-3 border-t border-white/10 pt-4">
          <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
            <Box className="size-3.5 text-primary" /> Dimensões do Vão
          </span>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] text-on-surface-variant block mb-1">Largura</label>
              <input
                type="number"
                step="0.05"
                min="0.4"
                max={currentWallLength - 0.2}
                value={selectedOpening.width}
                onChange={(e) =>
                  onUpdateOpening?.(selectedOpening.id, { width: parseFloat(e.target.value) || 0.8 })
                }
                className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-[10px] text-on-surface-variant block mb-1">Altura</label>
              <input
                type="number"
                step="0.05"
                min="0.4"
                max={room.height - 0.1}
                value={selectedOpening.height}
                onChange={(e) =>
                  onUpdateOpening?.(selectedOpening.id, { height: parseFloat(e.target.value) || 1.2 })
                }
                className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-[10px] text-on-surface-variant block mb-1">Peitoril (Sill)</label>
              <input
                type="number"
                step="0.05"
                min="0"
                max={room.height - selectedOpening.height - 0.1}
                value={selectedOpening.sillHeight || 0}
                onChange={(e) =>
                  onUpdateOpening?.(selectedOpening.id, {
                    sillHeight: Math.max(0, parseFloat(e.target.value) || 0),
                  })
                }
                className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>

        {/* Divisória / Grade da Janela (Apenas para Janelas) */}
        {selectedOpening.type.startsWith('window') && (
          <div className="space-y-2 border-t border-white/10 pt-4">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
              <Grid3x3 className="size-3.5 text-primary" /> Estilo da Grade / Divisória
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'standard', name: '2 Folhas (Padrão)', desc: 'Montante central' },
                { id: 'panoramic', name: 'Panorâmica', desc: 'Vidro inteiriço' },
                { id: 'colonial', name: 'Colonial', desc: 'Grades cruzadas' },
                { id: 'industrial', name: 'Industrial', desc: 'Travessas horizontais' },
              ].map((styleOpt) => {
                const isSelected = (selectedOpening.mullionStyle || 'standard') === styleOpt.id;
                return (
                  <button
                    key={styleOpt.id}
                    onClick={() =>
                      onUpdateOpening?.(selectedOpening.id, { mullionStyle: styleOpt.id as any })
                    }
                    className={`p-2 rounded-lg border text-left flex flex-col transition-all ${isSelected
                        ? 'border-primary bg-primary/20 text-white shadow-sm'
                        : 'border-white/10 bg-white/[0.02] text-on-surface-variant hover:border-white/30 hover:text-white'
                      }`}
                  >
                    <span className="text-[11px] font-semibold">{styleOpt.name}</span>
                    <span className="text-[9px] opacity-70">{styleOpt.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Acabamento do Vidro PBR (Para Janelas e Portas de Vidro) */}
        {(selectedOpening.type.startsWith('window') || selectedOpening.type === 'door-glass') && (
          <div className="space-y-3 border-t border-white/10 pt-4">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="size-3.5 text-primary" /> Acabamento do Vidro
            </span>

            {/* Presets de Vidro */}
            <div className="grid grid-cols-2 gap-1.5">
              {GLASS_PRESETS.map((preset) => {
                const isSelected = (selectedOpening.glassType || 'clear') === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() =>
                      onUpdateOpening?.(selectedOpening.id, {
                        glassType: preset.id,
                        glassColor: preset.color,
                        glassOpacity: preset.opacity,
                        glassRoughness: preset.roughness,
                      })
                    }
                    className={`p-2 rounded-lg border text-left flex items-center gap-2 transition-all ${isSelected
                        ? 'border-primary bg-primary/20 text-white shadow-sm'
                        : 'border-white/10 bg-white/[0.02] text-on-surface-variant hover:border-white/30 hover:text-white'
                      }`}
                  >
                    <div
                      className="size-3.5 rounded-full border border-white/30 flex-shrink-0 shadow-inner"
                      style={{ backgroundColor: preset.color }}
                    />
                    <span className="text-[10px] font-medium leading-tight truncate">{preset.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Ajuste Fino de Transparência & Fosco */}
            <div className="space-y-2 pt-1">
              <div>
                <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
                  <span>Transparência do Vidro</span>
                  <span className="font-mono text-primary">
                    {Math.round((1 - (selectedOpening.glassOpacity ?? 0.22)) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="0.95"
                  step="0.05"
                  value={selectedOpening.glassOpacity ?? 0.22}
                  onChange={(e) =>
                    onUpdateOpening?.(selectedOpening.id, { glassOpacity: parseFloat(e.target.value) })
                  }
                  className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
                  <span>Jateamento / Fosco</span>
                  <span className="font-mono text-primary">
                    {Math.round((selectedOpening.glassRoughness ?? 0.04) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0.0"
                  max="0.8"
                  step="0.05"
                  value={selectedOpening.glassRoughness ?? 0.04}
                  onChange={(e) =>
                    onUpdateOpening?.(selectedOpening.id, { glassRoughness: parseFloat(e.target.value) })
                  }
                  className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-on-surface-variant">Tonalidade do Vidro</span>
                <input
                  type="color"
                  value={selectedOpening.glassColor || '#dbeafe'}
                  onChange={(e) => onUpdateOpening?.(selectedOpening.id, { glassColor: e.target.value })}
                  className="w-7 h-7 rounded-lg border border-white/20 bg-transparent cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {/* Abertura da Folha (Para portas de giro / correr) */}
        {selectedOpening.type !== 'door-opening' && !selectedOpening.type.startsWith('window') && (
          <div className="space-y-2 border-t border-white/10 pt-4">
            <div className="flex justify-between items-center text-xs">
              <span className="text-on-surface-variant flex items-center gap-1.5">
                <DoorOpen className="size-3.5 text-primary" /> Abertura da Folha
              </span>
              <span className="font-mono text-primary">
                {Math.round((selectedOpening.leafOpenRatio ?? 0.35) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={selectedOpening.leafOpenRatio ?? 0.35}
              onChange={(e) =>
                onUpdateOpening?.(selectedOpening.id, { leafOpenRatio: parseFloat(e.target.value) })
              }
              className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
            />
          </div>
        )}

        {/* Acabamento da Esquadria / Batente */}
        <div className="space-y-3 border-t border-white/10 pt-4">
          <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
            <Palette className="size-3.5 text-primary" /> Acabamento da Esquadria
          </span>

          <div className="grid grid-cols-2 gap-1.5">
            {OPENING_FRAME_COLORS.map((opt) => {
              const isSelected =
                (selectedOpening.frameColor || OPENING_FRAME_COLORS[0].color).toLowerCase() ===
                opt.color.toLowerCase();
              return (
                <button
                  key={opt.id}
                  onClick={() => onUpdateOpening?.(selectedOpening.id, { frameColor: opt.color })}
                  className={`p-2 rounded-lg border text-left flex items-center gap-2 transition-all ${isSelected
                      ? 'border-primary bg-primary/20 text-white shadow-sm'
                      : 'border-white/10 bg-white/[0.02] text-on-surface-variant hover:border-white/30 hover:text-white'
                    }`}
                >
                  <div
                    className="size-3.5 rounded-full border border-white/30 flex-shrink-0"
                    style={{ backgroundColor: opt.color }}
                  />
                  <span className="text-[10px] font-medium leading-tight truncate">{opt.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-on-surface-variant">Cor Customizada da Esquadria</span>
            <input
              type="color"
              value={selectedOpening.frameColor || '#1e293b'}
              onChange={(e) => onUpdateOpening?.(selectedOpening.id, { frameColor: e.target.value })}
              className="w-8 h-8 rounded-lg border border-white/20 bg-transparent cursor-pointer"
            />
          </div>
        </div>
      </aside>
    );
  }
  }

  // ROOM ARCHITECTURE & ENVIRONMENT SETTINGS (When nothing is selected OR when room tab is active)
  if (!selected || sidebarTab === 'room') {
    return (
      <aside className="w-80 flex-shrink-0 glass-panel border-l border-white/10 h-full overflow-y-auto flex flex-col z-20 backdrop-blur-xl shadow-2xl p-5 gap-6">
        {/* Top Switcher if item is selected */}
        {(selected || selectedOpening) && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/5 border border-white/10">
            <button
              onClick={() => setSidebarTab('item')}
              className="py-1.5 text-[11px] font-semibold rounded-lg flex items-center justify-center gap-1.5 text-on-surface-variant hover:text-white"
            >
              <Box className="size-3.5" />
              <span>Voltar ao Item</span>
            </button>
            <button
              onClick={() => setSidebarTab('room')}
              className="py-1.5 text-[11px] font-semibold rounded-lg flex items-center justify-center gap-1.5 bg-primary text-white shadow-sm"
            >
              <Sun className="size-3.5" />
              <span>Ambiente & Luz</span>
            </button>
          </div>
        )}

        <div className="border-b border-white/10 pb-3 flex items-start justify-between">
          <div>
            <h2 className="font-headline font-bold text-xs tracking-widest uppercase text-primary flex items-center gap-2">
              <Home className="size-4" />
              Configuração do Ambiente
            </h2>
            <p className="text-[11px] text-on-surface-variant mt-1">
              Defina as dimensões da sala, piso, paredes e iluminação.
            </p>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-on-surface-variant hover:text-white transition-colors flex-shrink-0"
              title="Ocultar Painel ( ] )"
            >
              <ChevronRight className="size-4" />
            </button>
          )}
        </div>

        {/* Room Dimensions */}
        <div className="space-y-3">
          <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
            <Box className="size-3.5 text-primary" /> Dimensões da Sala (m)
          </span>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] text-on-surface-variant block mb-1">Largura (X)</label>
              <input
                type="number"
                step="0.1"
                min="1"
                max="30"
                value={room.width}
                onChange={(e) => onUpdateRoom({ ...room, width: parseFloat(e.target.value) || 1 })}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-[10px] text-on-surface-variant block mb-1">Profundidade (Z)</label>
              <input
                type="number"
                step="0.1"
                min="1"
                max="30"
                value={room.depth}
                onChange={(e) => onUpdateRoom({ ...room, depth: parseFloat(e.target.value) || 1 })}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-[10px] text-on-surface-variant block mb-1">Pé-Direito (Y)</label>
              <input
                type="number"
                step="0.1"
                min="1.8"
                max="5"
                value={room.height}
                onChange={(e) => onUpdateRoom({ ...room, height: parseFloat(e.target.value) || 2.4 })}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>

        {/* Individual Walls & PBR Textures */}
        <div className="space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="size-3.5 text-primary" /> Paredes PBR
            </span>
            <button
              onClick={() => {
                const current = room.walls[activeWallTab];
                onUpdateRoom({
                  ...room,
                  walls: {
                    back: { ...current },
                    front: { ...current },
                    left: { ...current },
                    right: { ...current },
                  },
                });
              }}
              className="text-[10px] text-primary hover:underline font-medium"
              title="Aplica a textura e cor atual a todas as 4 paredes"
            >
              Aplicar em Todas
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 bg-white/5 p-1 rounded-lg border border-white/10">
            {(['back', 'front', 'left', 'right'] as const).map((side) => {
              const labels = { back: 'Fundo', front: 'Frente', left: 'Esq.', right: 'Dir.' };
              return (
                <button
                  key={side}
                  onClick={() => setActiveWallTab(side)}
                  className={`py-1 text-[10px] font-semibold rounded-md transition-all ${activeWallTab === side
                      ? 'bg-primary text-white shadow'
                      : 'text-on-surface-variant hover:text-white'
                    }`}
                >
                  {labels[side]}
                </button>
              );
            })}
          </div>

          {/* Wall Presets */}
          <div className="space-y-2">
            <label className="text-[10px] text-on-surface-variant block">Texturas &amp; Acabamentos PBR</label>
            <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
              {WALL_PBR_PRESETS.map((preset) => {
                const isSelected =
                  room.walls[activeWallTab].textureUrl === preset.textureUrl &&
                  (!preset.textureUrl || room.walls[activeWallTab].color === preset.color);

                return (
                  <button
                    key={preset.id}
                    onClick={() => {
                      updateWall(activeWallTab, {
                        textureUrl: preset.textureUrl,
                        color: preset.color,
                        roughness: preset.roughness,
                        metalness: preset.metalness,
                        tileX: preset.tileX || 1,
                        tileY: preset.tileY || 1,
                      });
                    }}
                    className={`p-2 rounded-lg border text-left flex items-center gap-2 transition-all ${isSelected
                        ? 'border-primary bg-primary/20 text-white shadow-sm'
                        : 'border-white/10 bg-white/[0.02] text-on-surface-variant hover:border-white/30 hover:text-white'
                      }`}
                  >
                    <div
                      className="size-4 rounded border border-white/30 flex-shrink-0"
                      style={{ backgroundColor: preset.color }}
                    />
                    <span className="text-[10px] font-medium leading-tight truncate">{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-on-surface-variant">Tonalidade / Cor</span>
              <input
                type="color"
                value={room.walls[activeWallTab].color}
                onChange={(e) => updateWall(activeWallTab, { color: e.target.value })}
                className="w-8 h-8 rounded-lg border border-white/20 bg-transparent cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
                <span>Rugosidade / Fosco</span>
                <span className="font-mono text-primary">
                  {Math.round((room.walls[activeWallTab].roughness ?? 0.85) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.05"
                max="1.0"
                step="0.05"
                value={room.walls[activeWallTab].roughness ?? 0.85}
                onChange={(e) => updateWall(activeWallTab, { roughness: parseFloat(e.target.value) })}
                className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
                <span>Repetição de Textura (Escala)</span>
                <span className="font-mono text-primary">
                  {room.walls[activeWallTab].tileX || 1}x
                </span>
              </div>
              <input
                type="range"
                min="1"
                max="8"
                step="1"
                value={room.walls[activeWallTab].tileX || 1}
                onChange={(e) => {
                  const v = parseInt(e.target.value) || 1;
                  updateWall(activeWallTab, { tileX: v, tileY: Math.max(1, Math.round(v / 1.5)) });
                }}
                className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Floor Settings PBR */}
        <div className="space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
              <Palette className="size-3.5 text-primary" /> Piso &amp; Revestimento PBR
            </span>
            {room.customFloors && room.customFloors.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdateRoom({ ...room, showBaseFloor: !room.showBaseFloor })}
                className="text-[10px] px-2 py-1 rounded-md border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-on-surface-variant hover:text-white transition-colors"
                title={room.showBaseFloor ? 'Ocultar o piso inicial retangular' : 'Exibir o piso inicial retangular'}
              >
                {room.showBaseFloor ? 'Remover Piso Inicial' : 'Exibir Piso Inicial'}
              </button>
            )}
          </div>

          {(() => {
            const customFloors = room.customFloors || [];
            const hasCustomFloors = customFloors.length > 0;
            const activeFloorId =
              hasCustomFloors &&
              (selectedFloorTarget === '__base__'
                ? room.showBaseFloor === true
                : customFloors.some((f) => f.id === selectedFloorTarget))
                ? selectedFloorTarget
                : hasCustomFloors
                  ? customFloors[0].id
                  : '__base__';

            const activeCustomFloor =
              activeFloorId !== '__base__'
                ? customFloors.find((f) => f.id === activeFloorId)
                : undefined;

            const currentTextureUrl = activeCustomFloor ? activeCustomFloor.textureUrl : room.floorTextureUrl;
            const currentColor = (activeCustomFloor ? activeCustomFloor.color : room.floorColor) || '#e2e8f0';
            const currentRoughness = activeCustomFloor
              ? (activeCustomFloor.roughness ?? room.floorRoughness ?? 0.55)
              : (room.floorRoughness ?? 0.55);
            const currentTileX = activeCustomFloor
              ? (activeCustomFloor.tileX ?? room.floorTileX ?? 4)
              : (room.floorTileX || 4);

            const updateActiveFloor = (updates: {
              textureUrl?: string;
              color?: string;
              roughness?: number;
              metalness?: number;
              tileX?: number;
              tileY?: number;
            }) => {
              if (activeCustomFloor) {
                onUpdateRoom({
                  ...room,
                  customFloors: customFloors.map((f) =>
                    f.id === activeCustomFloor.id ? { ...f, ...updates } : f
                  ),
                });
              } else {
                onUpdateRoom({
                  ...room,
                  ...(updates.textureUrl !== undefined ? { floorTextureUrl: updates.textureUrl } : {}),
                  ...(updates.color !== undefined ? { floorColor: updates.color } : {}),
                  ...(updates.roughness !== undefined ? { floorRoughness: updates.roughness } : {}),
                  ...(updates.metalness !== undefined ? { floorMetalness: updates.metalness } : {}),
                  ...(updates.tileX !== undefined ? { floorTileX: updates.tileX } : {}),
                  ...(updates.tileY !== undefined ? { floorTileY: updates.tileY } : {}),
                });
              }
            };

            return (
              <>
                {hasCustomFloors && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-on-surface-variant block">
                      Selecionar Piso para Editar
                    </label>
                    <select
                      value={activeFloorId}
                      onChange={(e) => setSelectedFloorTarget(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-surface-container-low px-2.5 py-2 text-xs text-white outline-none focus:border-primary"
                    >
                      {customFloors.map((fl, idx) => (
                        <option key={fl.id} value={fl.id} className="bg-zinc-900 text-white">
                          {fl.name || `Ambiente ${idx + 1}`}
                          {fl.area ? ` (${fl.area.toFixed(1)} m²)` : ''}
                        </option>
                      ))}
                      {room.showBaseFloor === true && (
                        <option value="__base__" className="bg-zinc-900 text-white">
                          Piso Inicial (Base)
                        </option>
                      )}
                    </select>
                  </div>
                )}

                {/* Floor Presets */}
                <div className="space-y-2">
                  <label className="text-[10px] text-on-surface-variant block">Pisos &amp; Porcelanatos Fotorrealistas</label>
                  <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {FLOOR_PBR_PRESETS.map((preset) => {
                      const isSelected =
                        currentTextureUrl === preset.textureUrl &&
                        (!preset.textureUrl || currentColor === preset.color);

                      return (
                        <button
                          key={preset.id}
                          onClick={() => {
                            updateActiveFloor({
                              textureUrl: preset.textureUrl,
                              color: preset.color,
                              roughness: preset.roughness,
                              metalness: preset.metalness,
                              tileX: preset.tileX || 4,
                              tileY: preset.tileY || 4,
                            });
                          }}
                          className={`p-2 rounded-lg border text-left flex items-center gap-2 transition-all ${isSelected
                              ? 'border-primary bg-primary/20 text-white shadow-sm'
                              : 'border-white/10 bg-white/[0.02] text-on-surface-variant hover:border-white/30 hover:text-white'
                            }`}
                        >
                          <div
                            className="size-4 rounded border border-white/30 flex-shrink-0"
                            style={{ backgroundColor: preset.color }}
                          />
                          <span className="text-[10px] font-medium leading-tight truncate">{preset.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-on-surface-variant">Tonalidade do Piso</span>
                    <input
                      type="color"
                      value={currentColor}
                      onChange={(e) => updateActiveFloor({ color: e.target.value })}
                      className="w-8 h-8 rounded-lg border border-white/20 bg-transparent cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
                      <span>Reflexo &amp; Polimento</span>
                      <span className="font-mono text-primary">
                        {Math.round((1 - currentRoughness) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.05"
                      max="1.0"
                      step="0.05"
                      value={currentRoughness}
                      onChange={(e) => updateActiveFloor({ roughness: parseFloat(e.target.value) })}
                      className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
                      <span>Repetição do Piso (Tamanho da Placa)</span>
                      <span className="font-mono text-primary">{currentTileX}x</span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="12"
                      step="1"
                      value={currentTileX}
                      onChange={(e) => {
                        const v = parseInt(e.target.value) || 1;
                        updateActiveFloor({ tileX: v, tileY: v });
                      }}
                      className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                    />
                  </div>
                </div>
              </>
            );
          })()}
        </div>

        {/* Ambiente & Iluminação PBR */}
        {/* Ambiente & Iluminação PBR / HDR */}
        <div className="space-y-4 border-t border-white/10 pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
              <Sun className="size-3.5 text-primary" /> Ambiente & Iluminação PBR / HDR
            </span>
          </div>

          {/* Presets de Cenário / Ambiente & Mapas HDR 360 */}
          <div className="space-y-2">
            <label className="text-[10px] text-on-surface-variant block">Mapas HDR 360° & Estúdios IBL</label>
            <div className="grid grid-cols-3 gap-1.5 bg-white/5 p-1 rounded-xl">
              {[
                { id: 'hdr_144', label: 'HDR 144 (2K)', desc: 'Praia & Céu', icon: '🏞️' },
                { id: 'hdr_185', label: 'HDR 185 (1K)', desc: 'Cenário Aberto', icon: '🌅' },
                { id: 'daylight', label: 'Céu Natural', desc: 'Céu & Sol', icon: '🌤️' },
                { id: 'dark_studio', label: 'Estúdio Dark', desc: 'Fundo Dark Slate', icon: '🏢' },
                { id: 'clean_studio', label: 'Estúdio Claro', desc: 'Clean Studio', icon: '☀️' },
              ].map((p) => {
                const isActive = (room.environmentPreset || 'hdr_144') === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      const curHdr = room.hdrSettings || {
                        intensity: 1.0,
                        rotation: 0,
                        showBackground: false,
                        backgroundBlur: 0.0,
                        disableManualLights: false,
                      };
                      onUpdateRoom({
                        ...room,
                        environmentPreset: p.id as any,
                        hdrSettings: curHdr,
                      });
                    }}
                    className={`py-2 px-1 text-center rounded-lg flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      isActive ? 'bg-primary text-white shadow-sm font-bold' : 'text-on-surface-variant hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <span className="text-base">{p.icon}</span>
                    <span className="text-[10px] leading-tight">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Controles Especiais para HDR 360 (Quando HDR 144 ou 185 estiver ativo) */}
          {(room.environmentPreset === 'hdr_144' || room.environmentPreset === 'hdr_185') && (
            <div className="p-3 rounded-xl bg-primary/10 border border-primary/25 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-primary" /> Controles do Mapa HDR
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-primary/20 text-primary-light border border-primary/30">
                  IBL Ativo
                </span>
              </div>

              {/* Toggle: 100% Iluminação HDR Pura (Desativa luzes manuais) */}
              <div className="flex items-center justify-between p-2 rounded-lg bg-black/30 border border-white/5">
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-neutral-200">Luz 100% HDR Pura</span>
                  <span className="text-[10px] text-neutral-400">Desativa lâmpadas artificiais manuais</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const cur = room.hdrSettings || {};
                    onUpdateRoom({
                      ...room,
                      hdrSettings: {
                        ...cur,
                        disableManualLights: !cur.disableManualLights,
                      },
                    });
                  }}
                  className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                    room.hdrSettings?.disableManualLights ? 'bg-primary' : 'bg-white/15'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      room.hdrSettings?.disableManualLights ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Toggle: Exibir Fundo Panorâmico 360° */}
              <div className="flex items-center justify-between p-2 rounded-lg bg-black/30 border border-white/5">
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-neutral-200 flex items-center gap-1">
                    <Globe className="size-3 text-primary" /> Fundo Panorâmico 360°
                  </span>
                  <span className="text-[10px] text-neutral-400">Exibir o céu/horizonte no fundo 3D</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const cur = room.hdrSettings || {};
                    onUpdateRoom({
                      ...room,
                      hdrSettings: {
                        ...cur,
                        showBackground: !cur.showBackground,
                      },
                    });
                  }}
                  className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                    room.hdrSettings?.showBackground ? 'bg-primary' : 'bg-white/15'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      room.hdrSettings?.showBackground ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Slider: Intensidade / Ganho IBL do HDR */}
              <div className="space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-neutral-300 text-[11px] font-medium">Intensidade do HDR (Reflexos & Luz)</span>
                  <span className="font-mono text-primary text-xs font-bold">
                    {((room.hdrSettings?.intensity ?? 1.0) * 100).toFixed(0)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="3.0"
                  step="0.05"
                  value={room.hdrSettings?.intensity ?? 1.0}
                  onChange={(e) => {
                    const cur = room.hdrSettings || {};
                    onUpdateRoom({
                      ...room,
                      hdrSettings: {
                        ...cur,
                        intensity: parseFloat(e.target.value),
                      },
                    });
                  }}
                  className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                />
              </div>

              {/* Slider: Rotação 360° do HDR / Posição do Sol */}
              <div className="space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-neutral-300 text-[11px] font-medium flex items-center gap-1">
                    <Compass className="size-3 text-amber-400" /> Rotação do HDR (360°)
                  </span>
                  <span className="font-mono text-primary text-xs font-bold">
                    {Math.round(room.hdrSettings?.rotation ?? 0)}°
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="360"
                  step="2"
                  value={room.hdrSettings?.rotation ?? 0}
                  onChange={(e) => {
                    const cur = room.hdrSettings || {};
                    onUpdateRoom({
                      ...room,
                      hdrSettings: {
                        ...cur,
                        rotation: parseFloat(e.target.value),
                      },
                    });
                  }}
                  className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                />
              </div>

              {/* Slider: Desfoque do Fundo 360 (Depth of Field) */}
              {room.hdrSettings?.showBackground && (
                <div className="space-y-1 pt-1 border-t border-white/10">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-neutral-300 text-[11px] font-medium">Desfoque do Fundo 360°</span>
                    <span className="font-mono text-primary text-xs font-bold">
                      {Math.round((room.hdrSettings?.backgroundBlur ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.0"
                    max="1.0"
                    step="0.05"
                    value={room.hdrSettings?.backgroundBlur ?? 0.0}
                    onChange={(e) => {
                      const cur = room.hdrSettings || {};
                      onUpdateRoom({
                        ...room,
                        hdrSettings: {
                          ...cur,
                          backgroundBlur: parseFloat(e.target.value),
                        },
                      });
                    }}
                    className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                  />
                  <div className="flex justify-between text-[9px] text-white/40">
                    <span>Nítido (0%)</span>
                    <span>Desfocado / Bokeh (100%)</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Slider de Exposição / Brilho Geral da Câmera */}
          <div className="space-y-1.5 p-3 rounded-xl bg-white/[0.03] border border-white/5">
            <div className="flex justify-between items-center text-xs">
              <span className="text-white/80 flex items-center gap-1.5 text-[11px] font-medium">
                <Sliders className="size-3.5 text-primary" /> Brilho / Exposição Geral
              </span>
              <span className="font-mono text-primary text-xs font-bold">
                {Math.round((room.exposure ?? 1.0) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.5"
              max="2.5"
              step="0.05"
              value={room.exposure ?? 1.0}
              onChange={(e) => onUpdateRoom({ ...room, exposure: parseFloat(e.target.value) })}
              className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
            />
            <div className="flex justify-between text-[9px] text-white/40">
              <span>Mais Suave (50%)</span>
              <span>Padrão (100%)</span>
              <span>Mais Claro (250%)</span>
            </div>
          </div>

          {/* Slider de Intensidade Luz Solar / Ambiente */}
          {(!room.hdrSettings?.disableManualLights || (room.environmentPreset !== 'hdr_144' && room.environmentPreset !== 'hdr_185')) && (
            <div className="space-y-1.5 p-3 rounded-xl bg-white/[0.03] border border-white/5">
              <div className="flex justify-between items-center text-xs">
                <span className="text-white/80 flex items-center gap-1.5 text-[11px] font-medium">
                  <Sun className="size-3.5 text-amber-400" /> Luz Solar / Ambiente
                </span>
                <span className="font-mono text-primary text-xs font-bold">
                  {Math.round((room.lightIntensity ?? 1.0) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.2"
                max="2.5"
                step="0.05"
                value={room.lightIntensity ?? 1.0}
                onChange={(e) => onUpdateRoom({ ...room, lightIntensity: parseFloat(e.target.value) })}
                className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
              />
            </div>
          )}
        </div>

        {/* Iluminação de Área PBR (RectAreaLight / Plafon LED) */}
        <div className="space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
              <Lightbulb className="size-3.5 text-primary" /> Luz de Área (Plafon LED)
            </span>
            <button
              type="button"
              onClick={() => {
                const cur = room.areaLight || {
                  enabled: true,
                  intensity: 2.0,
                  width: 2.2,
                  height: 1.6,
                  color: '#ffffff',
                  showHelper: true,
                };
                onUpdateRoom({
                  ...room,
                  areaLight: {
                    ...cur,
                    enabled: !cur.enabled,
                  },
                });
              }}
              className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${room.areaLight?.enabled ? 'bg-primary' : 'bg-white/10'
                }`}
              title={room.areaLight?.enabled ? 'Desativar Luz de Área' : 'Ativar Luz de Área'}
            >
              <div
                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${room.areaLight?.enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
              />
            </button>
          </div>

          {room.areaLight?.enabled && (
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5 space-y-3">
              {/* Moldura Guia Visual (Helper) */}
              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-white">Moldura Visual (Guia 3D)</span>
                  <span className="text-[10px] text-on-surface-variant">Exibe contorno retangular no teto</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const cur = room.areaLight || {
                      enabled: true,
                      intensity: 2.0,
                      width: 2.2,
                      height: 1.6,
                      color: '#ffffff',
                      showHelper: true,
                    };
                    onUpdateRoom({
                      ...room,
                      areaLight: {
                        ...cur,
                        showHelper: !cur.showHelper,
                      },
                    });
                  }}
                  className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors ${room.areaLight?.showHelper ? 'bg-primary' : 'bg-white/10'
                    }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${room.areaLight?.showHelper ? 'translate-x-4' : 'translate-x-0'
                      }`}
                  />
                </button>
              </div>

              {/* Intensidade */}
              <div>
                <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
                  <span>Intensidade da Área</span>
                  <span className="font-mono text-primary">
                    {Math.round((room.areaLight.intensity ?? 2.0) * 50)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="6.0"
                  step="0.1"
                  value={room.areaLight.intensity ?? 2.0}
                  onChange={(e) => {
                    onUpdateRoom({
                      ...room,
                      areaLight: {
                        ...room.areaLight!,
                        intensity: parseFloat(e.target.value),
                      },
                    });
                  }}
                  className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                />
              </div>

              {/* Dimensões da Área (Largura e Comprimento) */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
                    <span>Largura (X)</span>
                    <span className="font-mono text-primary">{(room.areaLight.width ?? 2.2).toFixed(1)}m</span>
                  </div>
                  <input
                    type="range"
                    min="0.4"
                    max="5.0"
                    step="0.1"
                    value={room.areaLight.width ?? 2.2}
                    onChange={(e) => {
                      onUpdateRoom({
                        ...room,
                        areaLight: {
                          ...room.areaLight!,
                          width: parseFloat(e.target.value),
                        },
                      });
                    }}
                    className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
                    <span>Comprimento (Z)</span>
                    <span className="font-mono text-primary">{(room.areaLight.height ?? 1.6).toFixed(1)}m</span>
                  </div>
                  <input
                    type="range"
                    min="0.4"
                    max="5.0"
                    step="0.1"
                    value={room.areaLight.height ?? 1.6}
                    onChange={(e) => {
                      onUpdateRoom({
                        ...room,
                        areaLight: {
                          ...room.areaLight!,
                          height: parseFloat(e.target.value),
                        },
                      });
                    }}
                    className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
                  />
                </div>
              </div>

              {/* Temperatura de Cor & Presets */}
              <div className="space-y-2 border-t border-white/5 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-on-surface-variant">Temperatura / Tonalidade</span>
                  <input
                    type="color"
                    value={room.areaLight.color || '#ffffff'}
                    onChange={(e) => {
                      onUpdateRoom({
                        ...room,
                        areaLight: {
                          ...room.areaLight!,
                          color: e.target.value,
                        },
                      });
                    }}
                    className="w-7 h-7 rounded-lg border border-white/20 bg-transparent cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {[
                    { name: '4000K Neutro', color: '#ffffff' },
                    { name: '3000K Quente', color: '#fff1e0' },
                    { name: '2700K Âmbar', color: '#ffd7a8' },
                    { name: '6000K Frio', color: '#eef6ff' },
                  ].map((temp) => (
                    <button
                      key={temp.name}
                      onClick={() => {
                        onUpdateRoom({
                          ...room,
                          areaLight: {
                            ...room.areaLight!,
                            color: temp.color,
                          },
                        });
                      }}
                      className={`p-1 rounded text-center border text-[9px] font-medium transition-all ${(room.areaLight?.color || '#ffffff').toLowerCase() === temp.color.toLowerCase()
                          ? 'border-primary bg-primary/20 text-white shadow-sm'
                          : 'border-white/10 bg-white/[0.02] text-on-surface-variant hover:text-white'
                        }`}
                    >
                      {temp.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Visual Guides & Grid Toggle */}
        <div className="space-y-3 border-t border-white/10 pt-4">
          <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
            <Grid3x3 className="size-3.5 text-primary" /> Visualização &amp; Grade
          </span>

          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-white flex items-center gap-1.5">
                  <Grid3x3 className="size-3.5 text-primary" /> Exibir Grade (Grid)
                </span>
                <span className="text-[10px] text-on-surface-variant">Linhas de apoio no chão 3D</span>
              </div>
              <button
                type="button"
                onClick={() => onToggleGrid?.(!showGrid)}
                className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${showGrid ? 'bg-primary' : 'bg-white/10'
                  }`}
                title={showGrid ? 'Ocultar Grade' : 'Exibir Grade'}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${showGrid ? 'translate-x-5' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between border-t border-white/5 pt-2.5">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-white flex items-center gap-1.5">
                  <Eye className="size-3.5 text-primary" /> Auto-Ocultar Paredes
                </span>
                <span className="text-[10px] text-on-surface-variant">Transparência dinâmica na visão da câmera</span>
              </div>
              <button
                type="button"
                onClick={() => onToggleAutoTransparency?.(!autoTransparency)}
                className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${autoTransparency ? 'bg-primary' : 'bg-white/10'
                  }`}
                title={autoTransparency ? 'Desativar Transparência Automática' : 'Ativar Transparência Automática'}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${autoTransparency ? 'translate-x-5' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between border-t border-white/5 pt-2.5">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-white flex items-center gap-1.5">
                  <Magnet className="size-3.5 text-primary" /> Snap Magnético
                </span>
                <span className="text-[10px] text-on-surface-variant">Encaixe rente a paredes e móveis</span>
              </div>
              <button
                type="button"
                onClick={() => onToggleSnap?.(!snapOn)}
                className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${snapOn ? 'bg-amber-500 shadow-md shadow-amber-500/30' : 'bg-white/15'
                  }`}
                title={snapOn ? 'Desativar Snap' : 'Ativar Snap'}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${snapOn ? 'translate-x-5' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // SELECTED FURNITURE OBJECT SETTINGS
  const matOptions = MATERIAL_OPTIONS[selected.dm.t] || [];

  return (
    <aside className="w-80 flex-shrink-0 glass-panel border-l border-white/10 h-full overflow-y-auto flex flex-col z-20 backdrop-blur-xl shadow-2xl p-5 gap-5">
      {/* Top Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/5 border border-white/10">
        <button
          onClick={() => setSidebarTab('item')}
          className="py-1.5 text-[11px] font-semibold rounded-lg flex items-center justify-center gap-1.5 bg-primary text-white shadow-sm"
        >
          <Box className="size-3.5" />
          <span>Item Selecionado</span>
        </button>
        <button
          onClick={() => setSidebarTab('room')}
          className="py-1.5 text-[11px] font-semibold rounded-lg flex items-center justify-center gap-1.5 text-on-surface-variant hover:text-white"
        >
          <Sun className="size-3.5" />
          <span>Ambiente & Luz</span>
        </button>
      </div>

      <div className="border-b border-white/10 pb-3 flex items-start justify-between">
        <div>
          <span className="text-[10px] text-primary font-mono uppercase tracking-wider">Item Selecionado</span>
          <h2 className="font-headline font-bold text-sm text-on-surface leading-tight mt-0.5">
            {selected.name}
          </h2>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onDuplicate(selected.uid)}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-on-surface transition-colors"
            title="Duplicar Objeto (Ctrl+D)"
          >
            <Copy className="size-4" />
          </button>
          <button
            onClick={() => onRemove(selected.uid)}
            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
            title="Excluir Objeto (Delete)"
          >
            <Trash2 className="size-4" />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-on-surface-variant hover:text-white transition-colors"
              title="Ocultar Painel ( ] )"
            >
              <ChevronRight className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* Transform / Position */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
            <Sliders className="size-3.5 text-primary" /> Posição &amp; Rotação
          </span>

          <select
            value={transformMode}
            onChange={(e) => {
              const newMode = e.target.value as 'locked' | 'translate' | 'rotate_y' | 'rotate_full';
              onTransformModeChange?.(newMode);
              if (newMode === 'locked') {
                onToggleGizmo?.(false);
              } else {
                onToggleGizmo?.(true);
                onGizmoModeChange?.(newMode === 'translate' ? 'translate' : 'rotate');
              }
            }}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold outline-none cursor-pointer transition-all ${transformMode === 'locked'
                ? 'border-white/10 bg-white/5 text-on-surface-variant hover:border-white/20 hover:text-white'
                : transformMode === 'translate'
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-300 shadow-md shadow-amber-500/20'
                  : transformMode === 'rotate_y'
                    ? 'border-purple-500/50 bg-purple-500/20 text-purple-300 shadow-md shadow-purple-500/20'
                    : 'border-cyan-500/50 bg-cyan-500/20 text-cyan-300 shadow-md shadow-cyan-500/20'
              }`}
            title="Modo de movimentação: Padrão (Piso/Paredes), Livre XYZ (Gizmo), Giro Y ou Giro 360° Full"
          >
            <option value="locked" className="bg-[#131b2e] text-white">
              🎯 Padrão (Piso &amp; Paredes)
            </option>
            <option value="translate" className="bg-[#131b2e] text-white">
              🔓 Livre XYZ (Gizmo 3D)
            </option>
            <option value="rotate_y" className="bg-[#131b2e] text-white">
              🔄 Giro 360° (Eixo Y)
            </option>
            <option value="rotate_full" className="bg-[#131b2e] text-white">
              🌐 Giro 360° Full (3 Eixos)
            </option>
          </select>
        </div>

        {/* Gizmo 3D Translation Helper Box */}
        {transformMode === 'translate' && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                <Move3D className="size-3 text-amber-400 animate-pulse" /> Modo Livre XYZ Ativo
              </span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono font-bold">
                Translação 3D
              </span>
            </div>
            <p className="text-[10px] text-amber-200/90 leading-tight">
              Arraste as setas na cena 3D: <span className="text-red-400 font-bold">X (Vermelho)</span>, <span className="text-green-400 font-bold">Y (Verde - Altura)</span> e <span className="text-blue-400 font-bold">Z (Azul)</span>.
            </p>
          </div>
        )}

        {/* Gizmo 3D Rotation Y Helper Box */}
        {transformMode === 'rotate_y' && (
          <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/30 text-purple-200 text-xs space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1">
                <RotateCw className="size-3 text-purple-400 animate-spin" style={{ animationDuration: '6s' }} /> Giro 360° no Eixo Y
              </span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 font-mono font-bold">
                {Math.round((((selected.rot * 180) / Math.PI) % 360 + 360) % 360)}°
              </span>
            </div>
            <p className="text-[10px] text-purple-200/90 leading-tight">
              Arraste o anel verde do Gizmo na cena 3D para rotacionar horizontalmente de 0° a 360°.
            </p>
          </div>
        )}

        {/* Gizmo 3D Full 3-Axis Rotation Helper Box */}
        {transformMode === 'rotate_full' && (
          <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 text-xs space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                <RotateCw className="size-3 text-cyan-400 animate-spin" style={{ animationDuration: '4s' }} /> Giro 360° Full (3 Eixos)
              </span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono font-bold">
                X/Y/Z 3D
              </span>
            </div>
            <p className="text-[10px] text-cyan-200/90 leading-tight">
              Arraste os anéis <span className="text-red-400 font-bold">Vermelho (X)</span>, <span className="text-green-400 font-bold">Verde (Y)</span> ou <span className="text-blue-400 font-bold">Azul (Z)</span> no Gizmo 3D.
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-on-surface-variant block mb-1">Posição X (m)</label>
            <input
              type="number"
              step="0.05"
              value={selected.x.toFixed(2)}
              onChange={(e) => onUpdate(selected.uid, { x: parseFloat(e.target.value) || 0 })}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="text-[10px] text-on-surface-variant block mb-1">Posição Z (m)</label>
            <input
              type="number"
              step="0.05"
              value={selected.z.toFixed(2)}
              onChange={(e) => onUpdate(selected.uid, { z: parseFloat(e.target.value) || 0 })}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between items-center text-[10px] text-on-surface-variant mb-1">
            <span className="flex items-center gap-1">
              <ArrowUpFromLine className="size-3" /> Elevação do Solo (Y)
            </span>
            <span className="font-mono text-primary">{selected.by.toFixed(2)} m</span>
          </div>
          <input
            type="range"
            min="0"
            max="2.5"
            step="0.05"
            value={selected.by}
            onChange={(e) => onUpdate(selected.uid, { by: parseFloat(e.target.value) })}
            className="w-full accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
          />
        </div>

        {/* Smart Realignment & Wall Snapping Tools */}
        <div className="pt-1">
          <label className="text-[10px] text-on-surface-variant block mb-1.5 font-medium">Realinhamento Inteligente</label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => {
                const curX = selected.x;
                const curZ = selected.z;
                const dLeft = curX - (-room.width / 2);
                const dRight = room.width / 2 - curX;
                const dBack = curZ - (-room.depth / 2);
                const dFront = room.depth / 2 - curZ;

                const minDist = Math.min(dLeft, dRight, dBack, dFront);
                let targetRot = 0;
                let targetX = curX;
                let targetZ = curZ;

                const cos = (r: number) => Math.abs(Math.cos(r));
                const sin = (r: number) => Math.abs(Math.sin(r));
                const getBounds = (r: number) => ({
                  effW: selected.w * cos(r) + selected.d * sin(r),
                  effD: selected.w * sin(r) + selected.d * cos(r),
                });

                if (minDist === dBack) {
                  targetRot = 0;
                  const { effW, effD } = getBounds(targetRot);
                  targetZ = -room.depth / 2 + effD / 2;
                  targetX = Math.max(-room.width / 2 + effW / 2, Math.min(room.width / 2 - effW / 2, curX));
                } else if (minDist === dLeft) {
                  targetRot = Math.PI / 2;
                  const { effW, effD } = getBounds(targetRot);
                  targetX = -room.width / 2 + effW / 2;
                  targetZ = Math.max(-room.depth / 2 + effD / 2, Math.min(room.depth / 2 - effD / 2, curZ));
                } else if (minDist === dRight) {
                  targetRot = -Math.PI / 2;
                  const { effW, effD } = getBounds(targetRot);
                  targetX = room.width / 2 - effW / 2;
                  targetZ = Math.max(-room.depth / 2 + effD / 2, Math.min(room.depth / 2 - effD / 2, curZ));
                } else if (minDist === dFront) {
                  targetRot = Math.PI;
                  const { effW, effD } = getBounds(targetRot);
                  targetZ = room.depth / 2 - effD / 2;
                  targetX = Math.max(-room.width / 2 + effW / 2, Math.min(room.width / 2 - effW / 2, curX));
                }

                onUpdate(selected.uid, { x: targetX, z: targetZ, rot: targetRot });
              }}
              className="px-2.5 py-1.5 rounded-lg border border-primary/30 bg-primary/10 hover:bg-primary/20 text-white text-[11px] font-medium flex items-center justify-center gap-1.5 transition-all shadow-sm"
              title="Encosta perfeitamente na parede mais próxima ajustando a rotação sem entrar na parede"
            >
              <Magnet className="size-3.5 text-primary" /> Encostar Parede
            </button>

            <button
              onClick={() => {
                const cos = Math.abs(Math.cos(selected.rot));
                const sin = Math.abs(Math.sin(selected.rot));
                const effW = selected.w * cos + selected.d * sin;
                const effD = selected.w * sin + selected.d * cos;

                const minX = -room.width / 2 + effW / 2;
                const maxX = room.width / 2 - effW / 2;
                const minZ = -room.depth / 2 + effD / 2;
                const maxZ = room.depth / 2 - effD / 2;

                const newX = Math.max(minX, Math.min(maxX, selected.x));
                const newZ = Math.max(minZ, Math.min(maxZ, selected.z));

                onUpdate(selected.uid, { x: newX, z: newZ });
              }}
              className="px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10 text-on-surface text-[11px] font-medium flex items-center justify-center gap-1.5 transition-all"
              title="Recalcula e retira o móvel de dentro das paredes caso esteja colidindo"
            >
              <Sliders className="size-3.5 text-primary" /> Recalcular Posição
            </button>

            <button
              onClick={() => {
                const newRot = (selected.rot + Math.PI / 2) % (Math.PI * 2);
                const cos = Math.abs(Math.cos(newRot));
                const sin = Math.abs(Math.sin(newRot));
                const effW = selected.w * cos + selected.d * sin;
                const effD = selected.w * sin + selected.d * cos;

                const minX = -room.width / 2 + effW / 2;
                const maxX = room.width / 2 - effW / 2;
                const minZ = -room.depth / 2 + effD / 2;
                const maxZ = room.depth / 2 - effD / 2;

                const newX = Math.max(minX, Math.min(maxX, selected.x));
                const newZ = Math.max(minZ, Math.min(maxZ, selected.z));

                onUpdate(selected.uid, { rot: newRot, x: newX, z: newZ });
              }}
              className="px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10 text-on-surface text-[11px] font-medium flex items-center justify-center gap-1.5 transition-all"
              title="Gira 90 graus mantendo dentro dos limites do cômodo"
            >
              <RotateCw className="size-3.5 text-primary" /> Girar 90°
            </button>

            <button
              onClick={() => onUpdate(selected.uid, { x: 0, z: 0 })}
              className="px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10 text-on-surface text-[11px] font-medium flex items-center justify-center gap-1.5 transition-all"
              title="Centralizar no meio do quarto"
            >
              <Home className="size-3.5 text-primary" /> Centralizar
            </button>
          </div>
        </div>
      </div>

      {/* Dimensions */}
      <div className="space-y-3 border-t border-white/10 pt-4">
        <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
          <Box className="size-3.5 text-primary" /> Dimensões do Módulo
        </span>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-[10px] text-on-surface-variant block mb-1">Largura</label>
            <input
              type="number"
              step="0.05"
              min="0.1"
              value={selected.w}
              onChange={(e) => onUpdate(selected.uid, { w: parseFloat(e.target.value) || 0.1 })}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="text-[10px] text-on-surface-variant block mb-1">Profund.</label>
            <input
              type="number"
              step="0.05"
              min="0.1"
              value={selected.d}
              onChange={(e) => onUpdate(selected.uid, { d: parseFloat(e.target.value) || 0.1 })}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="text-[10px] text-on-surface-variant block mb-1">Altura</label>
            <input
              type="number"
              step="0.05"
              min="0.1"
              value={selected.h}
              onChange={(e) => onUpdate(selected.uid, { h: parseFloat(e.target.value) || 0.1 })}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      {/* Material & Finish */}
      <div className="space-y-3 border-t border-white/10 pt-4">
        <span className="text-xs font-semibold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
          <Palette className="size-3.5 text-primary" /> Acabamento &amp; Textura PBR
        </span>

        {/* Material Type Pills */}
        <div className="grid grid-cols-3 gap-1 bg-white/5 p-1 rounded-lg">
          {(['wood', 'fabric', 'leather', 'metal', 'ceramic'] as const).map((type) => {
            const labels: Record<string, string> = {
              wood: 'Madeira',
              fabric: 'Tecido',
              leather: 'Couro',
              metal: 'Metal',
              ceramic: 'Mármore',
            };
            const isActive = selected.dm.t === type;
            return (
              <button
                key={type}
                onClick={() => {
                  const defaultColors: Record<string, string> = {
                    wood: '#C4A67D',
                    fabric: '#D4C5A9',
                    leather: '#C4853A',
                    metal: '#E0E0E0',
                    ceramic: '#F0F0F0',
                  };
                  onUpdate(selected.uid, {
                    dm: { t: type, c: defaultColors[type] || selected.dm.c },
                  });
                }}
                className={`py-1 text-[10px] font-medium rounded-md transition-all ${isActive
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-on-surface-variant hover:text-white hover:bg-white/5'
                  }`}
              >
                {labels[type]}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-on-surface-variant">
            Cor Personalizada
          </span>
          <input
            type="color"
            value={selected.dm.c}
            onChange={(e) =>
              onUpdate(selected.uid, {
                dm: { ...selected.dm, c: e.target.value },
              })
            }
            className="w-8 h-8 rounded-lg border border-white/20 bg-transparent cursor-pointer"
          />
        </div>

        {matOptions.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            {matOptions.map((opt) => (
              <button
                key={opt.n}
                onClick={() =>
                  onUpdate(selected.uid, {
                    dm: { ...selected.dm, c: opt.c },
                  })
                }
                className={`p-2 rounded-lg border text-left flex items-center gap-2 transition-all ${selected.dm.c.toLowerCase() === opt.c.toLowerCase()
                    ? 'border-primary bg-primary/20 text-white shadow-sm'
                    : 'border-white/10 bg-white/[0.02] text-on-surface-variant hover:border-white/30'
                  }`}
              >
                <div className="w-3.5 h-3.5 rounded-full border border-white/30 flex-shrink-0" style={{ backgroundColor: opt.c }} />
                <span className="text-[10px] font-medium truncate">{opt.n}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Product & Affiliate Settings (Shop the Scene / Magalu) */}
      <div className="space-y-3 border-t border-white/10 pt-4 pb-6">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
            <span className="p-1 rounded-md bg-emerald-500/20 text-emerald-300">🛍️</span> Produto &amp; Afiliado
          </span>
          <button
            type="button"
            onClick={() => {
              if (selected.product) {
                // Remove product
                onUpdate(selected.uid, { product: undefined });
              } else {
                // Attach new default Magazine Luiza product
                onUpdate(selected.uid, {
                  product: {
                    title: selected.name,
                    imageUrl: '',
                    showPin: true,
                    stores: [
                      {
                        store: 'Magazine Luiza',
                        price: 99.9,
                        url: 'https://www.magazineluiza.com.br',
                        installments: '10x sem juros',
                      },
                    ],
                  },
                });
              }
            }}
            className={`px-2 py-0.5 text-[10px] font-semibold rounded-md border transition-all ${
              selected.product
                ? 'bg-red-500/15 border-red-500/30 text-red-300 hover:bg-red-500/25'
                : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
            }`}
          >
            {selected.product ? 'Remover Produto' : '+ Vincular Produto'}
          </button>
        </div>

        {selected.product ? (
          <div className="space-y-3 bg-emerald-950/20 border border-emerald-500/20 rounded-xl p-3">
            {/* Show Pin Toggle */}
            <div className="flex items-center justify-between border-b border-emerald-500/10 pb-2.5">
              <span className="text-[11px] text-zinc-300 font-medium">
                🏷️ Exibir Tag 2D no 3D
              </span>
              <button
                type="button"
                onClick={() => {
                  const curr = selected.product?.showPin !== false;
                  onUpdate(selected.uid, {
                    product: {
                      ...selected.product!,
                      showPin: !curr,
                    },
                  });
                }}
                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                  selected.product.showPin !== false ? 'bg-emerald-500' : 'bg-white/10'
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                    selected.product.showPin !== false ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Product Title */}
            <div>
              <label className="text-[10px] text-zinc-400 block mb-1">Título do Anúncio</label>
              <input
                type="text"
                value={selected.product.title || ''}
                onChange={(e) => {
                  onUpdate(selected.uid, {
                    product: {
                      ...selected.product!,
                      title: e.target.value,
                    },
                  });
                }}
                placeholder="Ex: Smart TV 55 UHD 4K Samsung"
                className="w-full bg-black/40 border border-emerald-500/30 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {/* Product Image URL */}
            <div>
              <label className="text-[10px] text-zinc-400 block mb-1">URL da Foto / Imagem 2D</label>
              <input
                type="text"
                value={selected.product.imageUrl || ''}
                onChange={(e) => {
                  onUpdate(selected.uid, {
                    product: {
                      ...selected.product!,
                      imageUrl: e.target.value,
                    },
                  });
                }}
                placeholder="https://..."
                className="w-full bg-black/40 border border-emerald-500/30 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {/* Stores List (Primary store [0] is Magazine Luiza) */}
            <div className="space-y-2 border-t border-emerald-500/10 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider">
                  Lojas &amp; Preços (Principal: 1ª Loja)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const currentStores = selected.product?.stores || [];
                    onUpdate(selected.uid, {
                      product: {
                        ...selected.product!,
                        stores: [
                          ...currentStores,
                          {
                            store: 'Amazon',
                            price: currentStores[0]?.price || 99.9,
                            url: 'https://www.amazon.com.br',
                          },
                        ],
                      },
                    });
                  }}
                  className="text-[9px] text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1"
                >
                  + Adicionar Loja
                </button>
              </div>

              {selected.product.stores.map((store, sIdx) => (
                <div
                  key={sIdx}
                  className="p-2.5 rounded-lg bg-black/30 border border-emerald-500/20 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      {sIdx === 0 ? '⭐ Loja Principal' : `Loja ${sIdx + 1}`}
                    </span>
                    {sIdx > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const newStores = selected.product!.stores.filter((_, idx) => idx !== sIdx);
                          onUpdate(selected.uid, {
                            product: {
                              ...selected.product!,
                              stores: newStores,
                            },
                          });
                        }}
                        className="text-[10px] text-red-400 hover:text-red-300"
                      >
                        Excluir
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[9px] text-zinc-400 block mb-0.5">Nome da Loja</label>
                      <input
                        type="text"
                        value={store.store}
                        onChange={(e) => {
                          const newStores = [...selected.product!.stores];
                          newStores[sIdx] = { ...newStores[sIdx], store: e.target.value };
                          onUpdate(selected.uid, {
                            product: { ...selected.product!, stores: newStores },
                          });
                        }}
                        className="w-full bg-black/50 border border-white/10 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] text-zinc-400 block mb-0.5">Preço (R$)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={store.price}
                        onChange={(e) => {
                          const newStores = [...selected.product!.stores];
                          newStores[sIdx] = {
                            ...newStores[sIdx],
                            price: parseFloat(e.target.value) || 0,
                          };
                          onUpdate(selected.uid, {
                            product: { ...selected.product!, stores: newStores },
                          });
                        }}
                        className="w-full bg-black/50 border border-white/10 rounded px-2 py-1 text-xs text-emerald-400 font-bold focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[9px] text-zinc-400 block mb-0.5">De (R$ Original)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={store.originalPrice || ''}
                        onChange={(e) => {
                          const newStores = [...selected.product!.stores];
                          newStores[sIdx] = {
                            ...newStores[sIdx],
                            originalPrice: e.target.value ? parseFloat(e.target.value) : undefined,
                          };
                          onUpdate(selected.uid, {
                            product: { ...selected.product!, stores: newStores },
                          });
                        }}
                        placeholder="Opcional"
                        className="w-full bg-black/50 border border-white/10 rounded px-2 py-1 text-xs text-zinc-400 focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] text-zinc-400 block mb-0.5">Parcelamento</label>
                      <input
                        type="text"
                        value={store.installments || ''}
                        onChange={(e) => {
                          const newStores = [...selected.product!.stores];
                          newStores[sIdx] = { ...newStores[sIdx], installments: e.target.value };
                          onUpdate(selected.uid, {
                            product: { ...selected.product!, stores: newStores },
                          });
                        }}
                        placeholder="Ex: 10x s/ juros"
                        className="w-full bg-black/50 border border-white/10 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[9px] text-zinc-400 block mb-0.5">Link de Afiliado (URL)</label>
                    <input
                      type="url"
                      value={store.url}
                      onChange={(e) => {
                        const newStores = [...selected.product!.stores];
                        newStores[sIdx] = { ...newStores[sIdx], url: e.target.value };
                        onUpdate(selected.uid, {
                          product: { ...selected.product!, stores: newStores },
                        });
                      }}
                      placeholder="https://www.magazinevoce.com.br/..."
                      className="w-full bg-black/50 border border-white/10 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-emerald-400 font-mono"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-zinc-500 italic">
            Nenhum produto vinculado. Clique em <b>+ Vincular Produto</b> para cadastrar link da Magazine Luiza e tag no 3D.
          </p>
        )}
      </div>
    </aside>
  );
}
