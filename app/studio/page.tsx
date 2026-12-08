'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import ThreeViewport, { CameraController } from './components/ThreeViewport';
import CatalogSidebar from './components/CatalogSidebar';
import PropertiesSidebar from './components/PropertiesSidebar';
import ProjectManagerModal from './components/ProjectManagerModal';
import TemplatesModal from './components/TemplatesModal';
import AiRenderModal from './components/AiRenderModal';
import SceneCartModal from './components/SceneCartModal';
import PanoramaViewerModal from './components/PanoramaViewerModal';
import FloorPlannerModal from './components/FloorPlannerModal';
import {
  FurnitureInstance,
  FurnitureSpec,
  RoomSettings,
  StudioProject,
  WallOpening,
  WallSide,
  CameraSettingsData,
} from './types/furniture';
import { OpeningPreset, CATALOG } from './lib/furniture-data';
import { RoomTemplatePreset } from './lib/room-templates';
import {
  DEFAULT_SCENE_ROOM,
  DEFAULT_SCENE_FURNITURE,
  DEFAULT_SCENE_CAMERA,
  createDefaultStudioProject,
} from './lib/default-scene-preset';
import {
  saveProject,
  getSavedProjects,
  getAutoSavedProject,
  saveAutoSaveState,
  exportProjectAsJson,
} from './lib/project-storage';
import { useRouter } from 'next/navigation';
import {
  Grid3x3,
  Magnet,
  Trash2,
  Video,
  Monitor,
  FolderOpen,
  Save,
  Check,
  Download,
  Plus,
  Edit3,
  Sparkles,
  Eye,
  EyeOff,
  PanelLeft,
  PanelRight,
  PanelLeftOpen,
  PanelRightOpen,
  Maximize2,
  Minimize2,
  ZoomIn,
  Undo2,
  Redo2,
  ShoppingCart,
  Tag,
  Compass,
  PenTool,
  Crosshair,
} from 'lucide-react';

interface HistorySnapshot {
  furniture: FurnitureInstance[];
  room: RoomSettings;
}

// Helper to enrich/fallback product from CATALOG if missing on existing instances
const enrichFurnitureWithCatalog = (items: FurnitureInstance[]): FurnitureInstance[] => {
  const catalogMap = new Map<string, FurnitureSpec>();
  CATALOG.forEach((cat) => {
    cat.items.forEach((item) => {
      catalogMap.set(item.id, item);
    });
  });

  return items.map((item) => {
    if (!item.product) {
      const catalogItem = catalogMap.get(item.id);
      if (catalogItem?.product) {
        return {
          ...item,
          product: JSON.parse(JSON.stringify(catalogItem.product)),
        };
      }
    }
    return item;
  });
};

export default function StudioPage() {
  const router = useRouter();

  // Auto-redirect mobile devices to /mobile/studio
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isMobile =
        window.innerWidth < 768 ||
        /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      const userPrefersDesktop =
        sessionStorage.getItem('prefer_desktop') === '1';
      if (isMobile && !userPrefersDesktop) {
        router.replace('/mobile/studio');
      }
    }
  }, [router]);
  const [projectId, setProjectId] = useState<string>('proj_default');
  const [projectName, setProjectName] = useState<string>('Cozinha & Living Integrado');
  const [isSaved, setIsSaved] = useState<boolean>(true);
  const [isManagerOpen, setIsManagerOpen] = useState<boolean>(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState<boolean>(false);
  const [isAiRenderOpen, setIsAiRenderOpen] = useState<boolean>(false);
  const [isFloorPlannerOpen, setIsFloorPlannerOpen] = useState<boolean>(false);
  const [isPanoramaOpen, setIsPanoramaOpen] = useState<boolean>(false);
  const [isSpotSelectOpen, setIsSpotSelectOpen] = useState<boolean>(false);
  const [selectedPanoramaSpot, setSelectedPanoramaSpot] = useState<{
    id?: string;
    name?: string;
    x: number;
    z: number;
    eyeHeight?: number;
  } | null>(null);
  const [customPanoramaUrl, setCustomPanoramaUrl] = useState<string>('');
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [cartInitialUid, setCartInitialUid] = useState<number | null>(null);
  const [showProductPins, setShowProductPins] = useState<boolean>(true);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const isInitialMount = useRef(true);
  const captureSnapshotRef = useRef<() => string>(() => '');
  const capturePanoramaRef = useRef<((options: { eyeHeight?: number; width?: number; height?: number; x?: number; z?: number }) => string) | null>(null);
  const cameraControlRef = useRef<CameraController | null>(null);

  const [furniture, setFurniture] = useState<FurnitureInstance[]>(() =>
    enrichFurnitureWithCatalog(DEFAULT_SCENE_FURNITURE)
  );

  const [selectedUid, setSelectedUid] = useState<number | null>(null);
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(null);
  const [transformMode, setTransformMode] = useState<'locked' | 'translate' | 'rotate_y' | 'rotate_full'>('locked');
  const [showGrid, setShowGrid] = useState(false);
  const [snapOn, setSnapOn] = useState(true);
  const [collisionOn, setCollisionOn] = useState(true);
  const [autoTransparency, setAutoTransparency] = useState(true);
  const [showRaycastLine, setShowRaycastLine] = useState(false);
  const [hoveredWallId, setHoveredWallId] = useState<string | null>(null);
  const [showWallTags, setShowWallTags] = useState<boolean>(true);

  // Shoppable Scene Cart Summary Calculation (Automatic sum of primary store [0])
  const { cartCount, cartTotal } = React.useMemo(() => {
    let total = 0;
    let count = 0;
    furniture.forEach((item) => {
      if (item.product && item.product.stores && item.product.stores.length > 0) {
        total += item.product.stores[0].price;
        count += 1;
      }
    });
    return { cartCount: count, cartTotal: total };
  }, [furniture]);

  // Undo / Redo History System (Max 50 states)
  const [pastStates, setPastStates] = useState<HistorySnapshot[]>([]);
  const [futureStates, setFutureStates] = useState<HistorySnapshot[]>([]);
  const MAX_HISTORY = 50;

  // Menu toggles & Focus / Zen mode
  const [showLeftSidebar, setShowLeftSidebar] = useState(true);
  const [showRightSidebar, setShowRightSidebar] = useState(true);
  const [isZenMode, setIsZenMode] = useState(false);

  const [room, setRoom] = useState<RoomSettings>(() => DEFAULT_SCENE_ROOM);

  const [cameraSettings, setCameraSettings] = useState<CameraSettingsData>(() => DEFAULT_SCENE_CAMERA);

  // Restore autosaved session or initial project on mount
  useEffect(() => {
    const autosave = getAutoSavedProject();
    if (autosave) {
      setProjectId(autosave.id || 'proj_default');
      setProjectName(autosave.name || 'Projeto Studio 3D');
      setRoom(autosave.room);
      setFurniture(enrichFurnitureWithCatalog(autosave.furniture || []));
      if (autosave.cameraSettings) setCameraSettings(autosave.cameraSettings);
    }
  }, []);

  // Continuous autosave on state changes
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    setIsSaved(false);
    const timeout = setTimeout(() => {
      saveAutoSaveState({
        id: projectId,
        name: projectName,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        room,
        furniture,
        cameraSettings,
      });
    }, 800);

    return () => clearTimeout(timeout);
  }, [projectId, projectName, room, furniture, cameraSettings]);

  // Keep snapshot ref synced for instant history push
  const currentSnapshotRef = useRef<HistorySnapshot>({
    furniture: DEFAULT_SCENE_FURNITURE,
    room: DEFAULT_SCENE_ROOM,
  });

  useEffect(() => {
    currentSnapshotRef.current = {
      furniture,
      room,
    };
  }, [furniture, room]);

  const pushHistory = useCallback(() => {
    const snapshot: HistorySnapshot = {
      furniture: JSON.parse(JSON.stringify(currentSnapshotRef.current.furniture)),
      room: JSON.parse(JSON.stringify(currentSnapshotRef.current.room)),
    };
    setPastStates((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snapshot]);
    setFutureStates([]);
  }, []);

  const handleUndo = useCallback(() => {
    setPastStates((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const newPast = [...prevPast];
      const previousState = newPast.pop()!;

      const currentState: HistorySnapshot = {
        furniture: JSON.parse(JSON.stringify(currentSnapshotRef.current.furniture)),
        room: JSON.parse(JSON.stringify(currentSnapshotRef.current.room)),
      };
      setFutureStates((prevFuture) => [currentState, ...prevFuture.slice(0, MAX_HISTORY - 1)]);

      setFurniture(previousState.furniture);
      setRoom(previousState.room);
      setSelectedUid(null);
      setSelectedOpeningId(null);
      setSaveToast('Desfeito (Ctrl+Z)');
      setTimeout(() => setSaveToast(null), 2000);
      return newPast;
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFutureStates((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const newFuture = [...prevFuture];
      const nextState = newFuture.shift()!;

      const currentState: HistorySnapshot = {
        furniture: JSON.parse(JSON.stringify(currentSnapshotRef.current.furniture)),
        room: JSON.parse(JSON.stringify(currentSnapshotRef.current.room)),
      };
      setPastStates((prevPast) => [...prevPast.slice(-(MAX_HISTORY - 1)), currentState]);

      setFurniture(nextState.furniture);
      setRoom(nextState.room);
      setSelectedUid(null);
      setSelectedOpeningId(null);
      setSaveToast('Refeito (Ctrl+Y)');
      setTimeout(() => setSaveToast(null), 2000);
      return newFuture;
    });
  }, []);

  const currentProjectObject: StudioProject = {
    id: projectId,
    name: projectName,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    room,
    furniture,
    cameraSettings,
  };

  const handleSaveCurrent = useCallback(() => {
    saveProject(currentProjectObject);
    setIsSaved(true);
    setSaveToast('Projeto Salvo!');
    setTimeout(() => setSaveToast(null), 2500);
  }, [currentProjectObject]);

  const handleLoadProject = useCallback((project: StudioProject) => {
    setProjectId(project.id);
    setProjectName(project.name);
    setRoom(project.room);
    setFurniture(project.furniture || []);
    setSelectedUid(null);
    if (project.cameraSettings) {
      setCameraSettings(project.cameraSettings);
    }
    setPastStates([]);
    setFutureStates([]);
    setIsSaved(true);
    setSaveToast(`Projeto "${project.name}" Carregado!`);
    setTimeout(() => setSaveToast(null), 2500);
  }, []);

  const handleNewProject = useCallback((name: string, width?: number, depth?: number, startWithDefault = false) => {
    const newId = `proj_${Date.now()}`;
    const targetWidth = width || 5.0;
    const targetDepth = depth || 4.0;

    let newRoom: RoomSettings;
    let newFurniture: FurnitureInstance[] = [];
    let newCamera: CameraSettingsData = { id: 'iso', x: 5.5, y: 4.5, z: 5.5, targetX: 0, targetY: 1.04, targetZ: 0, fov: 45 };

    if (startWithDefault) {
      newRoom = JSON.parse(JSON.stringify(DEFAULT_SCENE_ROOM));
      newFurniture = enrichFurnitureWithCatalog(DEFAULT_SCENE_FURNITURE);
      newCamera = DEFAULT_SCENE_CAMERA;
    } else {
      newRoom = {
        width: targetWidth,
        depth: targetDepth,
        height: 2.6,
        floorColor: '#e2e8f0',
        floorTileX: 4,
        floorTileY: 4,
        walls: {
          back: { color: '#f8fafc', tileX: 2, tileY: 1 },
          front: { color: '#f8fafc', tileX: 2, tileY: 1 },
          left: { color: '#f8fafc', tileX: 2, tileY: 1 },
          right: { color: '#f8fafc', tileX: 2, tileY: 1 },
        },
        lightIntensity: 1.0,
        exposure: 1.0,
        environmentPreset: 'hdr_144',
        reflectionOpacity: 0.05,
        openings: [],
        customWalls: [],
        customFloors: [],
        backgroundFloorPlan: undefined,
      };
    }

    setProjectId(newId);
    setProjectName(name);
    setRoom(newRoom);
    setFurniture(newFurniture);
    setSelectedUid(null);
    setSelectedOpeningId(null);
    setCameraSettings(newCamera);
    setPastStates([]);
    setFutureStates([]);
    saveProject({
      id: newId,
      name,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      room: newRoom,
      furniture: newFurniture,
      cameraSettings: newCamera,
    });
    setIsSaved(true);
    setSaveToast(`Novo Projeto "${name}" Criado!`);
    setTimeout(() => setSaveToast(null), 2500);
  }, []);

  const handleApplyTemplate = useCallback(
    (template: RoomTemplatePreset, mode: 'replace' | 'append') => {
      pushHistory();
      const timestamp = Date.now();
      const newItems: FurnitureInstance[] = template.furniture.map((item, idx) => ({
        ...item,
        uid: timestamp + idx,
      }));

      if (mode === 'replace') {
        setProjectName(template.name);
        setRoom(template.room);
        setFurniture(newItems);
        setSelectedUid(null);
        setSelectedOpeningId(null);
        setSaveToast(`Ambiente "${template.name}" Aplicado!`);
      } else {
        setFurniture((prev) => [...prev, ...newItems]);
        setSaveToast(`${newItems.length} móveis adicionados à cena!`);
      }
      setTimeout(() => setSaveToast(null), 2500);
    },
    [pushHistory]
  );

  const handleAdd = useCallback(
    (spec: FurnitureSpec, position?: { x: number; z: number; by?: number; rot?: number }) => {
      pushHistory();
      const newInstance: FurnitureInstance = {
        ...spec,
        product: spec.product ? JSON.parse(JSON.stringify(spec.product)) : undefined,
        uid: Date.now(),
        x: position?.x ?? (Math.random() - 0.5) * (room.width - 1),
        z: position?.z ?? (Math.random() - 0.5) * (room.depth - 1),
        rot: position?.rot ?? 0,
        scl: 1,
        by: position?.by ?? spec.by ?? 0,
      };
      setFurniture((prev) => [...prev, newInstance]);
      setSelectedUid(newInstance.uid);
    },
    [pushHistory, room.width, room.depth]
  );

  const handleUpdate = useCallback((uid: number, updates: Partial<FurnitureInstance>) => {
    pushHistory();
    setFurniture((prev) => prev.map((f) => (f.uid === uid ? { ...f, ...updates } : f)));
  }, [pushHistory]);

  const handleUpdatePosition = useCallback(
    (uid: number, x: number, z: number, by?: number, rot?: number) => {
      setFurniture((prev) =>
        prev.map((f) => {
          if (f.uid === uid) {
            return {
              ...f,
              x,
              z,
              by: by !== undefined ? by : f.by,
              rot: rot !== undefined ? rot : f.rot,
            };
          }
          return f;
        })
      );
    },
    []
  );

  const handleRemove = useCallback((uid: number) => {
    pushHistory();
    setFurniture((prev) => prev.filter((f) => f.uid !== uid));
    setSelectedUid(null);
  }, [pushHistory]);

  const handleDuplicate = useCallback(
    (uid: number) => {
      const target = furniture.find((f) => f.uid === uid);
      if (!target) return;

      pushHistory();
      const cos = Math.abs(Math.cos(target.rot));
      const sin = Math.abs(Math.sin(target.rot));
      const effW = target.w * cos + target.d * sin;
      const effD = target.w * sin + target.d * cos;

      const minX = -room.width / 2 + effW / 2;
      const maxX = room.width / 2 - effW / 2;
      const minZ = -room.depth / 2 + effD / 2;
      const maxZ = room.depth / 2 - effD / 2;

      let newX = target.x + 0.3;
      let newZ = target.z + 0.3;
      if (newX > maxX) newX = target.x - 0.3;
      if (newZ > maxZ) newZ = target.z - 0.3;
      newX = Math.max(minX, Math.min(maxX, newX));
      newZ = Math.max(minZ, Math.min(maxZ, newZ));

      const dupe: FurnitureInstance = {
        ...target,
        uid: Date.now(),
        x: newX,
        z: newZ,
      };
      setFurniture((prev) => [...prev, dupe]);
      setSelectedUid(dupe.uid);
    },
    [furniture, pushHistory, room.width, room.depth]
  );

  const handleAddOpening = useCallback(
    (preset: OpeningPreset, wallSide?: WallSide, position = 0.5) => {
      pushHistory();
      let targetWall: WallSide = wallSide || 'back';
      if (!wallSide && room.customWalls && room.customWalls.length > 0) {
        targetWall = room.customWalls[0].id || 'w_0';
      }
      const newOpening: WallOpening = {
        id: `op_${Date.now()}`,
        wallSide: targetWall,
        type: preset.type,
        name: preset.name,
        position,
        width: preset.width,
        height: preset.height,
        sillHeight: preset.sillHeight,
        frameColor: preset.frameColor,
        leafOpenRatio: 0.35,
        locked: false,
      };
      setRoom((prev) => ({
        ...prev,
        openings: [...(prev.openings || []), newOpening],
      }));
      setSelectedOpeningId(newOpening.id);
      setSelectedUid(null);
      setSaveToast(`Vão "${newOpening.name}" inserido! Altere a parede no painel lateral.`);
      setTimeout(() => setSaveToast(null), 3000);
    },
    [pushHistory, room.customWalls]
  );

  const handleToggleLockOpening = useCallback((id: string) => {
    setRoom((prev) => {
      const target = (prev.openings || []).find((o) => o.id === id);
      if (!target) return prev;
      const nextLocked = !target.locked;
      setSaveToast(
        nextLocked
          ? `Vão "${target.name}" travado contra movimentação.`
          : `Vão "${target.name}" destravado para movimentação livre.`
      );
      setTimeout(() => setSaveToast(null), 2500);
      return {
        ...prev,
        openings: (prev.openings || []).map((o) =>
          o.id === id ? { ...o, locked: nextLocked } : o
        ),
      };
    });
  }, []);

  const handleUpdateOpening = useCallback((id: string, updates: Partial<WallOpening>) => {
    pushHistory();
    setRoom((prev) => ({
      ...prev,
      openings: (prev.openings || []).map((o) => (o.id === id ? { ...o, ...updates } : o)),
    }));
  }, [pushHistory]);

  const handleUpdateOpeningPosition = useCallback((id: string, newPos: number, newWallSide?: WallSide) => {
    setRoom((prev) => ({
      ...prev,
      openings: (prev.openings || []).map((o) =>
        o.id === id ? { ...o, position: newPos, wallSide: newWallSide || o.wallSide } : o
      ),
    }));
  }, []);

  const handleRemoveOpening = useCallback((id: string) => {
    pushHistory();
    setRoom((prev) => ({
      ...prev,
      openings: (prev.openings || []).filter((o) => o.id !== id),
    }));
    setSelectedOpeningId(null);
  }, [pushHistory]);

  const handleDuplicateOpening = useCallback(
    (id: string) => {
      const target = (room.openings || []).find((o) => o.id === id);
      if (!target) return;
      pushHistory();
      const dupe: WallOpening = {
        ...target,
        id: `op_${Date.now()}`,
        position: Math.min(0.85, target.position + 0.15),
      };
      setRoom((prev) => ({
        ...prev,
        openings: [...(prev.openings || []), dupe],
      }));
      setSelectedOpeningId(dupe.id);
      setSelectedUid(null);
    },
    [pushHistory, room.openings]
  );

  const handleSelectFurniture = useCallback((uid: number | null) => {
    setSelectedUid(uid);
    if (uid) setSelectedOpeningId(null);
  }, []);

  const handleSelectOpening = useCallback((id: string | null) => {
    setSelectedOpeningId(id);
    if (id) setSelectedUid(null);
  }, []);

  const handleDeselectAll = useCallback(() => {
    setSelectedUid(null);
    setSelectedOpeningId(null);
  }, []);

  const handleSelectWall = useCallback(() => {
    // Wall click positioning for unlocked openings is already handled accurately by ThreeViewport.
  }, []);

  // Global Keyboard Shortcuts (Ctrl+Z = Undo, Ctrl+Y = Redo, Ctrl+S = Save, Ctrl+D = Duplicate, Del = Delete, Esc = Deselect)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Do not run 3D studio shortcuts when the 2D floor planner modal is open
      if (isFloorPlannerOpen) {
        return;
      }

      // Undo: Ctrl+Z or Cmd+Z (without Shift)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }

      // Redo: Ctrl+Y or Cmd+Y, or Ctrl+Shift+Z / Cmd+Shift+Z
      if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.shiftKey)
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }

      // Save: Ctrl+S or Cmd+S
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveCurrent();
      }

      // Duplicate: Ctrl+D or Cmd+D
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (selectedUid) {
          e.preventDefault();
          handleDuplicate(selectedUid);
        } else if (selectedOpeningId) {
          e.preventDefault();
          handleDuplicateOpening(selectedOpeningId);
        }
      }

      // Delete: Delete or Backspace
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedUid) {
          e.preventDefault();
          handleRemove(selectedUid);
        } else if (selectedOpeningId) {
          e.preventDefault();
          handleRemoveOpening(selectedOpeningId);
        }
      }

      // Toggle Left Sidebar: [ or Ctrl+B
      if (e.key === '[' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b')) {
        e.preventDefault();
        setShowLeftSidebar((prev) => !prev);
      }

      // Toggle Right Sidebar: ]
      if (e.key === ']') {
        e.preventDefault();
        setShowRightSidebar((prev) => !prev);
      }

      // Toggle Focus / Zen Mode: Tab
      if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        setIsZenMode((prev) => !prev);
      }

      // Toggle Raycast Visual Line: Ctrl+Shift+L or Cmd+Shift+L
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setShowRaycastLine((prev) => !prev);
        return;
      }

      // Zoom In (aproximar câmera): + or = or NumpadAdd
      if (
        (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') &&
        !e.altKey &&
        !e.metaKey
      ) {
        e.preventDefault();
        cameraControlRef.current?.zoom(0.85);
        return;
      }

      // Zoom Out (afastar câmera): - or _ or NumpadSubtract
      if (
        (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') &&
        !e.altKey &&
        !e.metaKey
      ) {
        e.preventDefault();
        cameraControlRef.current?.zoom(1.15);
        return;
      }

      // Deselect: Escape
      if (e.key === 'Escape') {
        handleDeselectAll();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedUid,
    selectedOpeningId,
    handleUndo,
    handleRedo,
    handleDuplicate,
    handleDuplicateOpening,
    handleRemove,
    handleRemoveOpening,
    handleSaveCurrent,
    handleDeselectAll,
    isFloorPlannerOpen,
  ]);

  const handleClearAll = () => {
    if (window.confirm('Deseja limpar todos os móveis e vãos da cena?')) {
      pushHistory();
      setFurniture([]);
      setRoom((prev) => ({ ...prev, openings: [] }));
      setSelectedUid(null);
      setSelectedOpeningId(null);
    }
  };

  const selectedObject = furniture.find((f) => f.uid === selectedUid) || null;
  const selectedOpening = (room.openings || []).find((o) => o.id === selectedOpeningId) || null;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#090d16] text-white pt-20">
      {/* Floating Save/Status Toast Notification */}
      {saveToast && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 pointer-events-none animate-in fade-in slide-in-from-top-3 duration-200">
          <div className="bg-neutral-900/95 border border-emerald-500/40 text-emerald-300 px-4 py-2 rounded-xl text-xs font-bold shadow-2xl shadow-emerald-950/50 backdrop-blur-xl flex items-center gap-2">
            <Check className="size-4 text-emerald-400" />
            <span>{saveToast}</span>
          </div>
        </div>
      )}

      {/* Studio Header Toolbar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-surface-glass px-4 lg:px-6 backdrop-blur-xl z-20 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setIsManagerOpen(true)}
            className="h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold bg-primary hover:bg-primary/90 text-white transition-all shadow-md active:scale-95 shrink-0 whitespace-nowrap"
            title="Gerenciar e abrir projetos salvos"
          >
            <FolderOpen className="size-3.5" /> Projetos
          </button>

          <button
            onClick={() => setIsTemplatesOpen(true)}
            className="h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition-all shadow-md active:scale-95 shrink-0 whitespace-nowrap"
            title="Carregar salas, cozinhas e quartos decorados prontos"
          >
            <Sparkles className="size-3.5 text-amber-400" />
            <span>Ambientes Prontos</span>
          </button>

          {/* 2D to 3D Floor Planner Button */}
          <button
            onClick={() => setIsFloorPlannerOpen(true)}
            className="h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 transition-all shadow-md active:scale-95 shrink-0 whitespace-nowrap animate-in fade-in"
            title="Desenhar planta baixa 2D personalizada e gerar ambiente 3D sob medida"
          >
            <PenTool className="size-3.5 text-blue-400" />
            <span>Planta 2D / 3D</span>
          </button>

          <button
            onClick={() => setIsAiRenderOpen(true)}
            className="h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-md shadow-purple-600/30 border border-purple-400/40 transition-all active:scale-95 shrink-0 whitespace-nowrap animate-in fade-in"
            title="Gerar Render Fotorrealista com IA em 1 clique"
          >
            <Sparkles className="size-3.5 text-purple-200 animate-pulse" />
            <span className="bg-gradient-to-r from-white via-purple-100 to-purple-200 bg-clip-text text-transparent">
              Render IA
            </span>
            <span className="px-1 py-0.5 rounded text-[8px] font-black bg-white/20 text-white tracking-widest uppercase">
              HDR
            </span>
          </button>

          {/* 360 Panorama Tour Button */}
          <button
            onClick={() => {
              if (room.spots && room.spots.length > 0) {
                setIsSpotSelectOpen(true);
              } else {
                setSelectedPanoramaSpot(null);
                setIsPanoramaOpen(true);
              }
            }}
            className="h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white shadow-md shadow-blue-600/30 border border-cyan-400/40 transition-all active:scale-95 shrink-0 whitespace-nowrap animate-in fade-in"
            title="Gerar Panorama Equirretangular 360° (4K) e navegar imersivamente"
          >
            <Compass className="size-3.5 text-cyan-200 animate-spin-slow" />
            <span className="bg-gradient-to-r from-white via-cyan-100 to-blue-200 bg-clip-text text-transparent">
              Tour 360°
            </span>
            <span className="px-1 py-0.5 rounded text-[8px] font-black bg-cyan-400/25 text-cyan-200 tracking-widest uppercase border border-cyan-300/30">
              4K
            </span>
          </button>

          {/* Shoppable Scene Cart Button */}
          <button
            onClick={() => {
              setCartInitialUid(selectedUid);
              setIsCartOpen(true);
            }}
            className={`h-8.5 px-3 rounded-lg flex items-center gap-2 text-xs font-bold transition-all shadow-md active:scale-95 border shrink-0 whitespace-nowrap ${cartCount > 0
              ? 'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border-emerald-500/40 shadow-emerald-950/40'
              : 'bg-white/5 hover:bg-white/10 text-white/60 border-white/10'
              }`}
            title="Abrir Carrinho do Ambiente / Lista de Compras"
          >
            <div className="relative">
              <ShoppingCart className="size-3.5 text-emerald-400" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-emerald-500 text-white text-[9px] font-black flex items-center justify-center">
                  {cartCount}
                </span>
              )}
            </div>
            <span>
              {cartCount > 0
                ? `Carrinho (${cartCount}) • ${cartTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
                : 'Carrinho da Cena'}
            </span>
          </button>

          <button
            onClick={handleSaveCurrent}
            className={`h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-all border shrink-0 whitespace-nowrap ${isSaved
              ? 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
              : 'bg-green-500/20 border-green-500/40 text-green-300 hover:bg-green-500/30'
              }`}
            title="Salvar Projeto (Ctrl+S)"
          >
            <Save className="size-3.5" />
            <span>{isSaved ? 'Salvo' : 'Salvar'}</span>
          </button>

          {/* Undo & Redo History Controls */}
          <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-lg border border-white/10 h-8.5 shrink-0">
            <button
              onClick={handleUndo}
              disabled={pastStates.length === 0}
              className={`h-7 px-2 rounded-md text-xs font-medium flex items-center justify-center transition-all ${pastStates.length > 0
                ? 'text-white/80 hover:text-white hover:bg-white/10 active:scale-95'
                : 'text-white/20 cursor-not-allowed'
                }`}
              title={`Desfazer (Ctrl+Z)${pastStates.length > 0 ? ` (${pastStates.length})` : ''}`}
            >
              <Undo2 className="size-3.5" />
            </button>
            <button
              onClick={handleRedo}
              disabled={futureStates.length === 0}
              className={`h-7 px-2 rounded-md text-xs font-medium flex items-center justify-center transition-all ${futureStates.length > 0
                ? 'text-white/80 hover:text-white hover:bg-white/10 active:scale-95'
                : 'text-white/20 cursor-not-allowed'
                }`}
              title={`Refazer (Ctrl+Y / Ctrl+Shift+Z)${futureStates.length > 0 ? ` (${futureStates.length})` : ''}`}
            >
              <Redo2 className="size-3.5" />
            </button>
          </div>
        </div>

        {/* Viewport & Scene Utilities */}
        <div className="flex items-center gap-2 shrink-0 ml-4">
          {/* Menu & Sidebar Toggles */}
          <div className="flex items-center gap-1 bg-white/5 p-0.5 rounded-lg border border-white/10 h-8.5 shrink-0">
            <button
              onClick={() => setShowLeftSidebar((prev) => !prev)}
              className={`h-7 px-2 rounded-md text-xs font-medium flex items-center justify-center transition-all ${showLeftSidebar && !isZenMode
                ? 'bg-primary/20 text-primary border border-primary/30 shadow-sm'
                : 'text-on-surface-variant hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              title={showLeftSidebar ? 'Ocultar Catálogo ( [ )' : 'Mostrar Catálogo ( [ )'}
            >
              <PanelLeft className="size-3.5" />
            </button>

            <button
              onClick={() => setIsZenMode((prev) => !prev)}
              className={`h-7 px-2 rounded-md text-xs font-medium flex items-center gap-1 transition-all ${isZenMode
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                : 'text-on-surface-variant hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              title="Modo Foco / Ocultar Menus (Tab)"
            >
              {isZenMode ? <Minimize2 className="size-3.5 text-amber-400" /> : <Maximize2 className="size-3.5" />}
              <span className="text-[11px] hidden xl:inline">{isZenMode ? 'Foco ON' : 'Modo Foco'}</span>
            </button>

            <button
              onClick={() => setShowRightSidebar((prev) => !prev)}
              className={`h-7 px-2 rounded-md text-xs font-medium flex items-center justify-center transition-all ${showRightSidebar && !isZenMode
                ? 'bg-primary/20 text-primary border border-primary/30 shadow-sm'
                : 'text-on-surface-variant hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              title={showRightSidebar ? 'Ocultar Propriedades ( ] )' : 'Mostrar Propriedades ( ] )'}
            >
              <PanelRight className="size-3.5" />
            </button>
          </div>

          <div className="w-px h-5 bg-white/10 mx-1 hidden sm:block" />

          <button
            onClick={() => exportProjectAsJson(currentProjectObject)}
            className="h-8.5 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium bg-white/5 hover:bg-white/10 text-white/80 border border-white/10 transition-all shrink-0 whitespace-nowrap hidden md:flex"
            title="Exportar arquivo JSON para download"
          >
            <Download className="size-3.5" /> Exportar JSON
          </button>

          <button
            onClick={() => setShowGrid(!showGrid)}
            className={`h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-all shrink-0 whitespace-nowrap ${showGrid
              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40 shadow-sm shadow-blue-500/10'
              : 'bg-white/5 text-neutral-400 hover:text-white border border-white/5'
              }`}
          >
            <Grid3x3 className={`size-3.5 ${showGrid ? 'text-blue-400' : 'text-neutral-400'}`} />
            <span>Grid</span>
          </button>

          <button
            onClick={() => setSnapOn(!snapOn)}
            className={`h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold transition-all shrink-0 whitespace-nowrap ${snapOn
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
              : 'bg-white/5 text-neutral-400 hover:text-white border border-white/5'
              }`}
            title={snapOn ? 'Snap Magnético: Ativado' : 'Snap Magnético: Desativado'}
          >
            <Magnet className={`size-3.5 ${snapOn ? 'text-amber-400 animate-pulse' : 'text-neutral-400'}`} />
            <span>Snap</span>
            {snapOn && <span className="size-1.5 rounded-full bg-amber-400 shadow-sm" />}
          </button>

          <button
            onClick={() => setAutoTransparency(!autoTransparency)}
            className={`h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-all shrink-0 whitespace-nowrap ${autoTransparency
              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-sm shadow-purple-500/10'
              : 'bg-white/5 text-neutral-400 hover:text-white border border-white/5'
              }`}
            title={autoTransparency ? 'Transparência Automática de Paredes: Ativada' : 'Transparência Automática de Paredes: Desativada'}
          >
            {autoTransparency ? <Eye className="size-3.5 text-purple-400" /> : <EyeOff className="size-3.5 text-neutral-400" />}
            <span>Paredes</span>
          </button>

          <button
            onClick={() => setShowProductPins(!showProductPins)}
            className={`h-8.5 px-3 rounded-lg flex items-center gap-1.5 text-xs font-medium transition-all shrink-0 whitespace-nowrap ${showProductPins
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-white/5 text-on-surface-variant hover:text-white border border-white/5'
              }`}
            title={showProductPins ? 'Ocultar Tags 2D de Preço' : 'Exibir Tags 2D de Preço'}
          >
            <Tag className="size-3.5" />
            <span>Tags</span>
          </button>

          <div className="w-px h-5 bg-white/10 mx-1" />

          <button
            onClick={handleClearAll}
            className="h-8.5 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition-all shrink-0 whitespace-nowrap"
            title="Limpar todos os móveis e portas/janelas da cena"
          >
            <Trash2 className="size-3.5" /> Limpar
          </button>
        </div>
      </header>

      {/* Main Studio Area (Catalog + 3D Viewport + Properties) */}
      <div className="flex flex-1 overflow-hidden relative min-h-0 h-full">
        {/* Left Sidebar (Catalog) with smooth width transition */}
        <div
          className={`h-full flex-shrink-0 transition-all duration-300 ease-in-out overflow-hidden z-20 ${showLeftSidebar && !isZenMode ? 'w-80 opacity-100' : 'w-0 opacity-0 pointer-events-none'
            }`}
        >
          <CatalogSidebar
            onAdd={handleAdd}
            onAddOpening={handleAddOpening}
            onClose={() => setShowLeftSidebar(false)}
          />
        </div>

        {/* 3D Viewport Main Area */}
        <main className="relative flex-1 bg-[#0b0f19] overflow-hidden h-full min-h-0">
          <ThreeViewport
            room={room}
            furniture={furniture}
            onSelect={handleSelectFurniture}
            selectedUid={selectedUid}
            selectedOpeningId={selectedOpeningId}
            onSelectOpening={handleSelectOpening}
            onToggleLockOpening={handleToggleLockOpening}
            onUpdatePosition={handleUpdatePosition}
            onUpdateOpeningPosition={handleUpdateOpeningPosition}
            onDropFurniture={handleAdd}
            onDropOpening={handleAddOpening}
            showGrid={showGrid}
            snapOn={snapOn}
            collisionOn={collisionOn}
            autoTransparency={autoTransparency}
            showRaycastLine={showRaycastLine}
            onToggleRaycastLine={() => setShowRaycastLine((prev) => !prev)}
            cameraSettings={cameraSettings}
            onCameraChange={setCameraSettings}
            gizmoEnabled={transformMode !== 'locked'}
            gizmoMode={transformMode === 'locked' ? 'translate' : transformMode}
            onDragStart={pushHistory}
            showProductPins={showProductPins}
            onOpenCart={(targetUid) => {
              setCartInitialUid(targetUid ?? selectedUid);
              setIsCartOpen(true);
            }}
            onRegisterCapture={(fn) => {
              captureSnapshotRef.current = fn;
            }}
            onRegisterPanoramaCapture={(fn) => {
              capturePanoramaRef.current = fn;
            }}
            onRegisterCameraControl={(ctrl) => {
              cameraControlRef.current = ctrl;
            }}
            hoveredWallId={hoveredWallId}
            onHoverWall={setHoveredWallId}
            showWallTags={showWallTags}
            onSelectWall={handleSelectWall}
          />

          {/* Floating Toggle Controls inside 3D Viewport */}
          {/* Left toggle button when catalog is hidden */}
          {(!showLeftSidebar || isZenMode) && (
            <button
              onClick={() => {
                setShowLeftSidebar(true);
                setIsZenMode(false);
              }}
              className="absolute left-3 top-3 z-30 px-2.5 py-1.5 rounded-xl bg-surface-container/90 hover:bg-surface-container border border-white/10 hover:border-primary/40 text-white shadow-xl backdrop-blur-md flex items-center gap-1.5 text-xs font-semibold transition-all hover:scale-105 group"
              title="Abrir Catálogo 3D ( [ )"
            >
              <PanelLeftOpen className="size-4 text-primary group-hover:scale-110 transition-transform" />
              <span className="hidden sm:inline">Catálogo</span>
            </button>
          )}

          {/* Right toggle button when properties panel is hidden */}
          {(!showRightSidebar || isZenMode) && (
            <button
              onClick={() => {
                setShowRightSidebar(true);
                setIsZenMode(false);
              }}
              className="absolute right-3 top-3 z-30 px-2.5 py-1.5 rounded-xl bg-surface-container/90 hover:bg-surface-container border border-white/10 hover:border-primary/40 text-white shadow-xl backdrop-blur-md flex items-center gap-1.5 text-xs font-semibold transition-all hover:scale-105 group"
              title="Abrir Propriedades ( ] )"
            >
              <span className="hidden sm:inline">Propriedades</span>
              <PanelRightOpen className="size-4 text-primary group-hover:scale-110 transition-transform" />
            </button>
          )}

          {/* Floating Pill Toolbar for Quick View & Focus Toggles */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 p-1 rounded-2xl bg-surface-container-lowest/80 border border-white/10 shadow-2xl backdrop-blur-xl">
            <button
              onClick={() => {
                setShowLeftSidebar((prev) => !prev);
                if (isZenMode) setIsZenMode(false);
              }}
              className={`p-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all ${showLeftSidebar && !isZenMode
                ? 'bg-primary/20 text-primary border border-primary/30 font-semibold'
                : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              title="Alternar Catálogo ( [ )"
            >
              <PanelLeft className="size-3.5" />
              <span className="text-[11px] hidden md:inline">Catálogo</span>
            </button>

            <div className="w-px h-4 bg-white/10 mx-0.5" />

            <button
              onClick={() => setShowRaycastLine((prev) => !prev)}
              className={`p-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all ${showRaycastLine
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-semibold shadow-inner'
                : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              title="Alternar Linha de Raycast de Alinhamento (Ctrl + Shift + L)"
            >
              <Crosshair className={`size-3.5 ${showRaycastLine ? 'text-cyan-400' : ''}`} />
              <span className="text-[11px] hidden md:inline">Raycast</span>
            </button>

            <div className="w-px h-4 bg-white/10 mx-0.5" />

            <button
              onClick={() => setIsZenMode((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all ${isZenMode
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold shadow-inner'
                : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              title="Modo Foco / Ocultar Todos os Menus (Tab)"
            >
              {isZenMode ? <Minimize2 className="size-3.5 text-amber-400" /> : <Maximize2 className="size-3.5" />}
              <span className="text-[11px] font-medium">{isZenMode ? 'Sair do Modo Foco' : 'Modo Foco'}</span>
            </button>

            <div className="w-px h-4 bg-white/10 mx-0.5" />

            <button
              onClick={() => {
                setShowRightSidebar((prev) => !prev);
                if (isZenMode) setIsZenMode(false);
              }}
              className={`p-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all ${showRightSidebar && !isZenMode
                ? 'bg-primary/20 text-primary border border-primary/30 font-semibold'
                : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              title="Alternar Propriedades ( ] )"
            >
              <span className="text-[11px] hidden md:inline">Propriedades</span>
              <PanelRight className="size-3.5" />
            </button>
          </div>
        </main>

        {/* Right Sidebar (Properties) with smooth width transition */}
        <div
          className={`h-full flex-shrink-0 transition-all duration-300 ease-in-out overflow-hidden z-20 ${showRightSidebar && !isZenMode ? 'w-80 opacity-100' : 'w-0 opacity-0 pointer-events-none'
            }`}
        >
          <PropertiesSidebar
            selected={selectedObject}
            selectedOpening={selectedOpening}
            room={room}
            onUpdateRoom={(newRoom) => {
              pushHistory();
              setRoom(newRoom);
            }}
            onUpdate={handleUpdate}
            onRemove={handleRemove}
            onDuplicate={handleDuplicate}
            onUpdateOpening={handleUpdateOpening}
            onRemoveOpening={handleRemoveOpening}
            onDuplicateOpening={handleDuplicateOpening}
            onDeselectAll={handleDeselectAll}
            onClose={() => setShowRightSidebar(false)}
            showGrid={showGrid}
            onToggleGrid={setShowGrid}
            snapOn={snapOn}
            onToggleSnap={setSnapOn}
            autoTransparency={autoTransparency}
            onToggleAutoTransparency={setAutoTransparency}
            transformMode={transformMode}
            onTransformModeChange={setTransformMode}
            hoveredWallId={hoveredWallId}
            onHoverWall={setHoveredWallId}
            showWallTags={showWallTags}
            onToggleWallTags={() => setShowWallTags((prev) => !prev)}
          />
        </div>
      </div>

      {/* Studio Footer (Viewpoints & Technical info) */}
      <footer className="flex h-10 items-center justify-between border-t border-white/10 bg-surface-glass px-6 backdrop-blur-xl z-20">
        <div className="flex items-center gap-4">
          <span className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant flex items-center gap-1.5">
            <Video className="size-3 text-primary" /> Câmera:
          </span>
          <div className="flex gap-1.5">
            {[
              { id: 'iso', label: 'Isométrica 3D', pos: { x: 5.5, y: 4.5, z: 5.5, targetX: 0, targetY: room.height * 0.4, targetZ: 0, fov: 50 } },
              { id: 'top', label: 'Planta Baixa (Top)', pos: { x: 0, y: 7.5, z: 0.05, targetX: 0, targetY: 0, targetZ: 0, fov: 38 } },
              { id: 'front', label: 'Elevação Frontal', pos: { x: 0, y: 1.5, z: 6.5, targetX: 0, targetY: room.height * 0.4, targetZ: 0, fov: 45 } },
            ].map((v) => (
              <button
                key={v.id}
                onClick={() => setCameraSettings({ ...v.pos, id: v.id })}
                className={`h-6 px-2.5 rounded text-[10px] font-semibold uppercase tracking-wider transition-all ${cameraSettings.id === v.id
                  ? 'bg-primary text-white shadow-sm'
                  : 'bg-white/5 text-on-surface-variant hover:text-white hover:bg-white/10'
                  }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          {/* Divider */}
          <div className="h-4 w-[1px] bg-white/10" />

          {/* FOV Lens Control Slider (15° to 60°) */}
          <div className="flex items-center gap-2 bg-white/[0.04] border border-white/10 px-2.5 py-0.5 rounded-md hover:border-primary/40 transition-colors">
            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider flex items-center gap-1">
              <ZoomIn className="size-3 text-primary" /> FOV:
            </span>
            <input
              type="range"
              min="15"
              max="60"
              step="1"
              value={cameraSettings.fov || 45}
              onChange={(e) => {
                const newFov = Number(e.target.value);
                setCameraSettings((prev) => ({
                  ...prev,
                  fov: newFov,
                  id: 'custom',
                }));
              }}
              className="w-20 sm:w-28 accent-primary bg-white/10 h-1.5 rounded-full appearance-none outline-none cursor-pointer"
              title="Ajustar Campo de Visão / Lente da Câmera (15° a 60°)"
            />
            <span className="text-[10px] font-mono text-primary font-bold w-6 text-right">
              {Math.round(cameraSettings.fov || 45)}°
            </span>
          </div>

          {/* Quick Zoom In / Out Buttons (+ / -) */}
          <div className="flex items-center gap-1 bg-white/[0.04] border border-white/10 p-0.5 rounded-md">
            <button
              onClick={() => cameraControlRef.current?.zoom(0.85)}
              className="h-5 px-1.5 rounded flex items-center justify-center text-[11px] font-black bg-white/5 hover:bg-white/15 text-white/90 hover:text-white transition-all active:scale-95"
              title="Aproximar Câmera (ou pressione +)"
            >
              +
            </button>
            <button
              onClick={() => cameraControlRef.current?.zoom(1.15)}
              className="h-5 px-1.5 rounded flex items-center justify-center text-[11px] font-black bg-white/5 hover:bg-white/15 text-white/90 hover:text-white transition-all active:scale-95"
              title="Afastar Câmera (ou pressione -)"
            >
              -
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4 text-[10px] font-mono text-on-surface-variant">
          <div className="hidden md:flex items-center gap-3 text-white/50 text-[10px]">
            <span><kbd className="px-1 py-0.5 rounded bg-white/10 text-white font-mono">+ / -</kbd> Zoom</span>
            <span><kbd className="px-1 py-0.5 rounded bg-white/10 text-white font-mono">Ctrl+Z</kbd> Desfazer</span>
            <span><kbd className="px-1 py-0.5 rounded bg-white/10 text-white font-mono">Ctrl+Y</kbd> Refazer</span>
            <span><kbd className="px-1 py-0.5 rounded bg-white/10 text-white font-mono">Ctrl+S</kbd> Salvar</span>
            <span><kbd className="px-1 py-0.5 rounded bg-white/10 text-white font-mono">Ctrl+D</kbd> Duplicar</span>
            <span><kbd className="px-1 py-0.5 rounded bg-white/10 text-white font-mono">Del</kbd> Excluir</span>
            <span><kbd className="px-1 py-0.5 rounded bg-white/10 text-white font-mono">Esc</kbd> Desmarcar</span>
            <span className={showRaycastLine ? 'text-cyan-400 font-bold' : ''}>
              <kbd className="px-1 py-0.5 rounded bg-white/10 text-white font-mono">Ctrl+Shift+L</kbd> Raycast {showRaycastLine ? '(ON)' : ''}
            </span>
          </div>
          <span className="flex items-center gap-1.5 text-primary font-semibold uppercase tracking-widest">
            <Monitor className="size-3" /> WebGL 2.0 PBR
          </span>
        </div>
      </footer>

      {/* Project Manager Modal */}
      <ProjectManagerModal
        isOpen={isManagerOpen}
        onClose={() => setIsManagerOpen(false)}
        currentProject={currentProjectObject}
        onLoadProject={handleLoadProject}
        onNewProject={handleNewProject}
      />

      {/* Room Templates Modal */}
      <TemplatesModal
        isOpen={isTemplatesOpen}
        onClose={() => setIsTemplatesOpen(false)}
        onApplyTemplate={handleApplyTemplate}
      />

      {/* AI Photorealistic Render Modal */}
      <AiRenderModal
        isOpen={isAiRenderOpen}
        onClose={() => setIsAiRenderOpen(false)}
        onCaptureSnapshot={() => captureSnapshotRef.current?.() || ''}
        onCapturePanorama={(options) => capturePanoramaRef.current?.(options) || ''}
        onOpenPanoramaViewer={(customUrl) => {
          setCustomPanoramaUrl(customUrl);
          setIsAiRenderOpen(false);
          setIsPanoramaOpen(true);
        }}
        room={room}
        furniture={furniture}
        projectName={projectName}
      />

      {/* Spot Selection Modal for 360° Tour */}
      {isSpotSelectOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setIsSpotSelectOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-zinc-900/95 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Compass className="size-4 text-cyan-400" />
                <h2 className="text-sm font-bold text-white">Selecionar Ponto do Tour 360°</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsSpotSelectOpen(false)}
                className="text-xs text-zinc-400 hover:text-white px-2 py-1 rounded-md hover:bg-white/10"
              >
                Fechar
              </button>
            </div>

            <p className="text-xs text-zinc-400">
              Escolha em qual Spot da planta 2D deseja posicionar a câmera 360°:
            </p>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {(room.spots || []).map((spot, idx) => (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => {
                    setSelectedPanoramaSpot({
                      id: spot.id,
                      name: spot.name,
                      x: spot.x,
                      z: spot.y,
                      eyeHeight: spot.height,
                    });
                    setIsSpotSelectOpen(false);
                    setIsPanoramaOpen(true);
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-cyan-500/15 hover:border-cyan-400/50 text-left transition-all"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {spot.name || `Spot ${idx + 1}`}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {spot.roomName ? `${spot.roomName} • ` : ''}
                      X: {spot.x.toFixed(2)}m, Z: {spot.y.toFixed(2)}m • Altura: {(spot.height ?? 1.55).toFixed(2)}m
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-cyan-300">Gerar 360° →</span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  setSelectedPanoramaSpot(null);
                  setIsSpotSelectOpen(false);
                  setIsPanoramaOpen(true);
                }}
                className="w-full flex items-center justify-between p-3 rounded-xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.06] text-left transition-all"
              >
                <div>
                  <div className="text-xs font-semibold text-zinc-200">Centro da Cena (Padrão)</div>
                  <div className="text-[11px] text-zinc-400">X: 0.00m, Z: 0.00m • Altura: 1.55m</div>
                </div>
                <span className="text-[11px] font-semibold text-zinc-300">Gerar 360° →</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 360 Panorama Tour Modal */}
      <PanoramaViewerModal
        isOpen={isPanoramaOpen}
        onClose={() => {
          setIsPanoramaOpen(false);
          setCustomPanoramaUrl('');
        }}
        onCapturePanorama={(options) =>
          capturePanoramaRef.current?.({
            ...options,
            ...(selectedPanoramaSpot
              ? {
                  x: selectedPanoramaSpot.x,
                  z: selectedPanoramaSpot.z,
                  eyeHeight: options.eyeHeight ?? selectedPanoramaSpot.eyeHeight,
                }
              : {}),
          }) || ''
        }
        projectName={projectName}
        roomHeight={room.height}
        room={room}
        furniture={furniture}
        initialPanoramaUrl={customPanoramaUrl}
      />

      {/* Shoppable Scene Cart Modal */}
      <SceneCartModal
        isOpen={isCartOpen}
        onClose={() => {
          setIsCartOpen(false);
          setCartInitialUid(null);
        }}
        furniture={furniture}
        initialUid={cartInitialUid}
        onSelectItem={(uid) => {
          setSelectedUid(uid);
          setIsCartOpen(false);
          setCartInitialUid(null);
        }}
      />

      {/* 2D to 3D Floor Planner Modal */}
      <FloorPlannerModal
        isOpen={isFloorPlannerOpen}
        onClose={() => setIsFloorPlannerOpen(false)}
        currentRoom={room}
        onApplyToProject={(updatedRoom, wallSummary) => {
          pushHistory();
          setRoom(updatedRoom);
          setIsSaved(false);
          setSaveToast(wallSummary || 'Planta 2D aplicada ao 3D com sucesso!');
          setTimeout(() => setSaveToast(null), 4000);
        }}
      />
    </div>
  );
}
