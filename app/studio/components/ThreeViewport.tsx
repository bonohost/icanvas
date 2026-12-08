'use client';

import React, { useEffect, useRef, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { RectAreaLightHelper } from 'three/examples/jsm/helpers/RectAreaLightHelper.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { FurnitureInstance, RoomSettings, WallSettings, FurnitureSpec, WallOpening, WallSide, CameraSettingsData } from '../types/furniture';
import { buildFurniture } from '../lib/three-builders';
import { buildParametricWallGroup, buildOpening3D, calculateAdjustedWallJunctions } from '../lib/wall-builders';
import { captureEquirectangularPanorama } from '../lib/equirectangularExporter';
import { ShoppingCart, Lock, Unlock } from 'lucide-react';

export interface CameraController {
  zoom: (factor: number) => void;
  orbit: (dTheta: number) => void;
  panY: (dY: number) => void;
  setPreset: (type: 'iso' | 'top' | 'front') => void;
}

interface ViewportProps {
  room: RoomSettings;
  furniture: FurnitureInstance[];
  onSelect: (uid: number | null) => void;
  selectedUid: number | null;
  selectedOpeningId?: string | null;
  onSelectOpening?: (id: string | null) => void;
  onToggleLockOpening?: (id: string) => void;
  onUpdatePosition: (uid: number, x: number, z: number, by?: number, rot?: number) => void;
  onUpdateOpeningPosition?: (id: string, newPos: number, newWallSide?: WallSide) => void;
  onDropFurniture?: (spec: FurnitureSpec, position: { x: number; z: number; by?: number; rot?: number }) => void;
  onDropOpening?: (preset: any, wallSide: WallSide, position: number) => void;
  showGrid: boolean;
  snapOn: boolean;
  collisionOn: boolean;
  autoTransparency?: boolean;
  cameraSettings: CameraSettingsData;
  onCameraChange?: (settings: CameraSettingsData) => void;
  onRegisterCapture?: (captureFn: () => string) => void;
  onRegisterPanoramaCapture?: (captureFn: (options: { eyeHeight?: number; width?: number; height?: number; x?: number; z?: number }) => string) => void;
  onRegisterCameraControl?: (controller: CameraController) => void;
  gizmoEnabled?: boolean;
  gizmoMode?: 'translate' | 'rotate_y' | 'rotate_full';
  onDragStart?: () => void;
  showProductPins?: boolean;
  onOpenCart?: (targetUid?: number) => void;
  isObjectLocked?: boolean;
  showRaycastLine?: boolean;
  onToggleRaycastLine?: () => void;
  hoveredWallId?: string | null;
  onHoverWall?: (wallId: string | null) => void;
  showWallTags?: boolean;
  onSelectWall?: (wallId: string) => void;
}

const SNAP_THRESHOLD = 0.22;
const WALL_THICKNESS = 0.1;
const HALF_WALL = WALL_THICKNESS / 2;
const COLLISION_EPSILON = 0.001;

const LAYER_DEFAULT = 0;
const LAYER_TECHNICAL = 1;

export interface RoomWallSegment {
  id: string;
  start: { x: number; z: number };
  end: { x: number; z: number };
  thickness: number;
  height: number;
  angle: number;
}

export function getRoomWallSegments(currentRoom: RoomSettings): RoomWallSegment[] {
  if (currentRoom.customWalls && currentRoom.customWalls.length > 0) {
    return currentRoom.customWalls.map((w, idx) => {
      const dx = w.end.x - w.start.x;
      const dz = w.end.y - w.start.y;
      const angle = Math.atan2(dz, dx);
      return {
        id: w.id || `w_${idx}`,
        start: { x: w.start.x, z: w.start.y },
        end: { x: w.end.x, z: w.end.y },
        thickness: w.thickness || WALL_THICKNESS,
        height: w.height || currentRoom.height || 2.6,
        angle: angle,
      };
    });
  }

  const hw = currentRoom.width / 2;
  const hd = currentRoom.depth / 2;
  const HALF_WALL = WALL_THICKNESS / 2;
  return [
    { id: 'back', start: { x: -hw, z: -hd - HALF_WALL }, end: { x: hw, z: -hd - HALF_WALL }, thickness: WALL_THICKNESS, height: currentRoom.height, angle: 0 },
    { id: 'front', start: { x: hw, z: hd + HALF_WALL }, end: { x: -hw, z: hd + HALF_WALL }, thickness: WALL_THICKNESS, height: currentRoom.height, angle: Math.PI },
    { id: 'left', start: { x: -hw - HALF_WALL, z: hd }, end: { x: -hw - HALF_WALL, z: -hd }, thickness: WALL_THICKNESS, height: currentRoom.height, angle: -Math.PI / 2 },
    { id: 'right', start: { x: hw + HALF_WALL, z: -hd }, end: { x: hw + HALF_WALL, z: hd }, thickness: WALL_THICKNESS, height: currentRoom.height, angle: Math.PI / 2 },
  ];
}

export interface WallProximityResult {
  segment: RoomWallSegment;
  closestPoint: { x: number; z: number };
  normal: { x: number; z: number };
  distanceToSurface: number;
  targetRotation: number;
}

export function findClosestWallSegment(
  px: number,
  pz: number,
  walls: RoomWallSegment[],
  roomCenter?: { x: number; z: number }
): WallProximityResult | null {
  if (!walls || walls.length === 0) return null;

  let bestResult: WallProximityResult | null = null;
  let minDistance = Infinity;

  const rcx = roomCenter?.x ?? 0;
  const rcz = roomCenter?.z ?? 0;

  for (const seg of walls) {
    const sx = seg.end.x - seg.start.x;
    const sz = seg.end.z - seg.start.z;
    const lenSq = sx * sx + sz * sz;
    if (lenSq < 0.00001) continue;

    const len = Math.sqrt(lenSq);
    const vx = px - seg.start.x;
    const vz = pz - seg.start.z;

    const u = Math.max(0, Math.min(1, (vx * sx + vz * sz) / lenSq));
    const cx = seg.start.x + u * sx;
    const cz = seg.start.z + u * sz;

    const dx = px - cx;
    const dz = pz - cz;
    const dist = Math.hypot(dx, dz);

    // True geometric perpendicular normal to the wall segment
    const perp1X = -sz / len;
    const perp1Z = sx / len;

    // Normal always points towards the drag position (px, pz) where the object is being placed
    let nx = perp1X;
    let nz = perp1Z;

    const dotCursor = (px - cx) * perp1X + (pz - cz) * perp1Z;
    if (dotCursor < 0) {
      nx = -perp1X;
      nz = -perp1Z;
    }

    const distToSurface = Math.max(0, dist - seg.thickness / 2);

    if (distToSurface < minDistance) {
      minDistance = distToSurface;
      const targetRotation = Math.atan2(nx, nz);

      bestResult = {
        segment: seg,
        closestPoint: { x: cx, z: cz },
        normal: { x: nx, z: nz },
        distanceToSurface: distToSurface,
        targetRotation,
      };
    }
  }

  return bestResult;
}

const createDaylightGradientTexture = (): THREE.Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0.0, '#0284c7');   // Azul profundo do céu (topo)
  gradient.addColorStop(0.18, '#0ea5e9');  // Azul céu luminoso
  //gradient.addColorStop(0.32, '#38bdf8');  // Azul celeste suave
  //gradient.addColorStop(0.44, '#bae6fd');  // Bruma e horizonte elevado (visível atrás da sala)
  gradient.addColorStop(0.32, '#e0f2fe');  // Linha de luz do horizonte
  gradient.addColorStop(0.44, '#fef3c7');  // Brilho solar quente/dourado na transição de solo
  gradient.addColorStop(0.60, '#e2e8f0');  // Solo claro natural
  gradient.addColorStop(1.0, '#cbd5e1');   // Base de solo suave
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 16, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

export default function ThreeViewport({
  room,
  furniture,
  onSelect,
  selectedUid,
  selectedOpeningId,
  onSelectOpening,
  onToggleLockOpening,
  onUpdatePosition,
  onUpdateOpeningPosition,
  onDropFurniture,
  onDropOpening,
  showGrid,
  snapOn,
  collisionOn,
  autoTransparency = true,
  cameraSettings,
  onCameraChange,
  onRegisterCapture,
  onRegisterPanoramaCapture,
  onRegisterCameraControl,
  gizmoEnabled = false,
  gizmoMode = 'translate',
  onDragStart,
  showProductPins = true,
  onOpenCart,
  isObjectLocked = false,
  showRaycastLine = false,
  onToggleRaycastLine,
  hoveredWallId,
  onHoverWall,
  showWallTags = true,
  onSelectWall,
}: ViewportProps) {
  const wallBadges = React.useMemo(() => {
    if (room.customWalls && room.customWalls.length > 0) {
      return room.customWalls.map((w, idx) => {
        const wallId = w.id || `w_${idx}`;
        const length = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
        const centerX = (w.start.x + w.end.x) / 2;
        const centerZ = (w.start.y + w.end.y) / 2;
        const topY = (w.height || room.height || 2.6) + 0.18;
        return {
          id: wallId,
          index: idx + 1,
          label: `P${idx + 1}`,
          name: `Parede ${idx + 1}`,
          length,
          centerX,
          centerZ,
          topY,
        };
      });
    }
    const hw = room.width / 2;
    const hd = room.depth / 2;
    const HALF_WALL = WALL_THICKNESS / 2;
    return [
      { id: 'back', index: 1, label: 'P1', name: 'Traseira', length: room.width, centerX: 0, centerZ: -hd - HALF_WALL, topY: room.height + 0.18 },
      { id: 'front', index: 2, label: 'P2', name: 'Frontal', length: room.width, centerX: 0, centerZ: hd + HALF_WALL, topY: room.height + 0.18 },
      { id: 'left', index: 3, label: 'P3', name: 'Esquerda', length: room.depth, centerX: -hw - HALF_WALL, centerZ: 0, topY: room.height + 0.18 },
      { id: 'right', index: 4, label: 'P4', name: 'Direita', length: room.depth, centerX: hw + HALF_WALL, centerZ: 0, topY: room.height + 0.18 },
    ];
  }, [room.customWalls, room.width, room.depth, room.height]);

  const wallBadgesRef = useRef(wallBadges);
  useEffect(() => {
    wallBadgesRef.current = wallBadges;
  }, [wallBadges]);

  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const furnitureGroupRef = useRef<THREE.Group>(new THREE.Group());
  const wallsGroupRef = useRef<THREE.Group>(new THREE.Group());
  const floorGroupRef = useRef<THREE.Group>(new THREE.Group());
  const floorMeshRef = useRef<THREE.Mesh | null>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const outdoorMeshRef = useRef<THREE.Mesh | null>(null);
  const gridHelperRef = useRef<THREE.GridHelper | null>(null);
  const selectionHelperRef = useRef<THREE.BoxHelper | null>(null);
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const textureLoaderRef = useRef<THREE.TextureLoader>(new THREE.TextureLoader().setCrossOrigin('anonymous'));
  const textureCacheRef = useRef<Map<string, THREE.Texture>>(new Map());
  const daylightTextureRef = useRef<THREE.Texture | null>(null);
  const rectLightRef = useRef<THREE.RectAreaLight | null>(null);
  const rectLightHelperRef = useRef<RectAreaLightHelper | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const topLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const exrLoaderRef = useRef<EXRLoader | null>(null);
  const hdrTextureCacheRef = useRef<Map<string, { raw: THREE.DataTexture; pmrem: THREE.Texture }>>(new Map());
  const defaultEnvTextureRef = useRef<THREE.Texture | null>(null);

  // Raycast visual helper refs
  const showRaycastLineRef = useRef(showRaycastLine);
  useEffect(() => {
    showRaycastLineRef.current = showRaycastLine;
    if (raycastHelperGroupRef.current) {
      raycastHelperGroupRef.current.visible = showRaycastLine;
    }
  }, [showRaycastLine]);

  const onToggleRaycastLineRef = useRef(onToggleRaycastLine);
  useEffect(() => {
    onToggleRaycastLineRef.current = onToggleRaycastLine;
  }, [onToggleRaycastLine]);

  const raycastHelperGroupRef = useRef<THREE.Group>(new THREE.Group());
  const raycastLineGeomRef = useRef<THREE.BufferGeometry | null>(null);
  const raycastBeamRef = useRef<THREE.Mesh | null>(null);
  const raycastMarkerRef = useRef<THREE.Mesh | null>(null);
  const raycastRingRef = useRef<THREE.Mesh | null>(null);
  const pointerPosRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0));

  const openingGhostGroupRef = useRef<THREE.Group | null>(null);
  const wallHoverHelperRef = useRef<THREE.BoxHelper | null>(null);

  const isObjectLockedRef = useRef(isObjectLocked);
  useEffect(() => {
    isObjectLockedRef.current = isObjectLocked;
  }, [isObjectLocked]);

  const onUpdatePositionRef = useRef(onUpdatePosition);
  useEffect(() => {
    onUpdatePositionRef.current = onUpdatePosition;
  }, [onUpdatePosition]);

  const onDragStartRef = useRef(onDragStart);
  useEffect(() => {
    onDragStartRef.current = onDragStart;
  }, [onDragStart]);

  const roomRef = useRef(room);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  const snapOnRef = useRef(snapOn);
  useEffect(() => {
    snapOnRef.current = snapOn;
  }, [snapOn]);

  const collisionOnRef = useRef(collisionOn);
  useEffect(() => {
    collisionOnRef.current = collisionOn;
  }, [collisionOn]);

  const furnitureRef = useRef(furniture);
  useEffect(() => {
    furnitureRef.current = furniture;
  }, [furniture]);

  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const onSelectOpeningRef = useRef(onSelectOpening);
  useEffect(() => {
    onSelectOpeningRef.current = onSelectOpening;
  }, [onSelectOpening]);

  const onToggleLockOpeningRef = useRef(onToggleLockOpening);
  useEffect(() => {
    onToggleLockOpeningRef.current = onToggleLockOpening;
  }, [onToggleLockOpening]);

  const onUpdateOpeningPositionRef = useRef(onUpdateOpeningPosition);
  useEffect(() => {
    onUpdateOpeningPositionRef.current = onUpdateOpeningPosition;
  }, [onUpdateOpeningPosition]);

  const onDropFurnitureRef = useRef(onDropFurniture);
  useEffect(() => {
    onDropFurnitureRef.current = onDropFurniture;
  }, [onDropFurniture]);

  const onDropOpeningRef = useRef(onDropOpening);
  useEffect(() => {
    onDropOpeningRef.current = onDropOpening;
  }, [onDropOpening]);

  const selectedOpeningIdRef = useRef(selectedOpeningId);
  useEffect(() => {
    selectedOpeningIdRef.current = selectedOpeningId;
  }, [selectedOpeningId]);

  const onSelectWallRef = useRef(onSelectWall);
  useEffect(() => {
    onSelectWallRef.current = onSelectWall;
  }, [onSelectWall]);

  const hoveredWallIdRef = useRef(hoveredWallId);
  useEffect(() => {
    hoveredWallIdRef.current = hoveredWallId;
    if (!sceneRef.current || !wallsGroupRef.current) return;

    if (wallHoverHelperRef.current) {
      sceneRef.current.remove(wallHoverHelperRef.current);
      wallHoverHelperRef.current.dispose();
      wallHoverHelperRef.current = null;
    }

    if (hoveredWallId) {
      const matchedWall = wallsGroupRef.current.children.find(
        (c) => c.userData?.wallId === hoveredWallId
      );
      if (matchedWall) {
        const box = new THREE.BoxHelper(matchedWall, '#06b6d4');
        sceneRef.current.add(box);
        wallHoverHelperRef.current = box;
      }
    }
  }, [hoveredWallId]);

  // Texture helper with synchronous cache retrieval and async callback support to eliminate screen flicker
  const getOrLoadTexture = useCallback((url?: string, tx = 1, ty = 1, onLoaded?: (tex: THREE.Texture) => void): THREE.Texture | null => {
    if (!url) return null;
    const key = `${url}_${tx}_${ty}`;
    const cached = textureCacheRef.current.get(key);
    if (cached) {
      return cached;
    }
    textureLoaderRef.current.load(
      url,
      (tex) => {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(tx, ty);
        tex.colorSpace = THREE.SRGBColorSpace;
        textureCacheRef.current.set(key, tex);
        if (onLoaded) onLoaded(tex);
      },
      undefined,
      (err) => {
        console.warn('Texture load error:', err);
      }
    );
    return null;
  }, []);

  const autoTransparencyRef = useRef(autoTransparency);
  useEffect(() => {
    autoTransparencyRef.current = autoTransparency;
  }, [autoTransparency]);

  const isWallTransparent = useCallback((wallGroup: any): boolean => {
    if (!wallGroup || !autoTransparencyRef.current || !cameraRef.current) return false;
    // In custom floor plans (multi-room / internal partition walls), keep all walls solid & visible
    if (roomRef.current.customWalls && roomRef.current.customWalls.length > 0) {
      return false;
    }
    if (typeof wallGroup.userData?.isTransparent === 'boolean') {
      return wallGroup.userData.isTransparent;
    }
    const wallNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(wallGroup.quaternion);
    const camToWall = new THREE.Vector3().subVectors(wallGroup.position, cameraRef.current.position).normalize();
    return wallNormal.dot(camToWall) > 0.05;
  }, []);

  // Strict First-Wall Raycaster: Finds only the first solid vertical wall mesh hit in 3D
  const getFirstWallIntersection = useCallback((raycaster: THREE.Raycaster) => {
    if (!wallsGroupRef.current) return null;
    const wallIntersects = raycaster.intersectObjects(wallsGroupRef.current.children, true);
    if (!wallIntersects || wallIntersects.length === 0) return null;

    const isHitValidWall = (hit: THREE.Intersection, requireVerticalFace: boolean) => {
      // Must be a 3D Mesh (strictly ignore LineSegments edge wireframes, lines and helpers)
      if (!(hit.object as THREE.Mesh).isMesh) return false;
      if (!hit.face) return false;

      // Filter out door / window opening frames, glass, and hardware
      let cur: any = hit.object;
      while (cur && cur !== wallsGroupRef.current) {
        if (cur.userData?.isOpening) return false;
        cur = cur.parent;
      }

      // Find parent wallGroup
      let p: any = hit.object;
      while (p && !p.userData?.wallId && p.parent && p.parent !== wallsGroupRef.current) {
        p = p.parent;
      }
      if (!p?.userData?.wallId) return false;

      // In standard 4-wall mode, skip transparent foreground walls
      if (!roomRef.current.customWalls?.length && isWallTransparent(p)) {
        return false;
      }

      // Vertical face check: Filter out horizontal top/bottom box caps (where normal.y is near 1)
      if (requireVerticalFace) {
        const normalWorld = hit.face.normal.clone().applyQuaternion(hit.object.getWorldQuaternion(new THREE.Quaternion())).normalize();
        if (Math.abs(normalWorld.y) > 0.4) {
          return false; // Top or bottom cap of the wall box, not the vertical wall surface
        }
      }

      return true;
    };

    // Priority 1: First hit on a vertical solid wall face (where furniture hangs / aligns)
    const verticalHit = wallIntersects.find((hit) => isHitValidWall(hit, true));
    if (verticalHit) return verticalHit;

    // Priority 2: Any solid wall hit (e.g. if pointing directly at the top wall edge)
    const anySolidHit = wallIntersects.find((hit) => isHitValidWall(hit, false));
    return anySolidHit || null;
  }, [isWallTransparent]);

  const updateRaycastVisualLine = useCallback((pointerPos: THREE.Vector2) => {
    if (!showRaycastLineRef.current || !cameraRef.current || !raycastHelperGroupRef.current) {
      if (raycastHelperGroupRef.current) {
        raycastHelperGroupRef.current.visible = false;
      }
      return;
    }

    raycastHelperGroupRef.current.visible = true;
    const raycaster = raycasterRef.current;
    raycaster.setFromCamera(pointerPos, cameraRef.current);

    const firstHit = getFirstWallIntersection(raycaster);
    const camPos = cameraRef.current.position;

    const targetPoint = firstHit
      ? firstHit.point.clone()
      : raycaster.ray.origin.clone().add(raycaster.ray.direction.clone().multiplyScalar(30));

    // Update 1px line
    const posAttr = raycastLineGeomRef.current?.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (posAttr) {
      posAttr.setXYZ(0, camPos.x, camPos.y, camPos.z);
      posAttr.setXYZ(1, targetPoint.x, targetPoint.y, targetPoint.z);
      posAttr.needsUpdate = true;
    }

    // Update 3D luminous cylinder beam
    if (raycastBeamRef.current) {
      const beam = raycastBeamRef.current;
      const distance = camPos.distanceTo(targetPoint);
      beam.position.copy(camPos);
      beam.lookAt(targetPoint);
      beam.scale.set(1, 1, distance);
      beam.visible = true;
    }

    if (firstHit) {
      if (raycastMarkerRef.current) {
        raycastMarkerRef.current.position.copy(firstHit.point);
        raycastMarkerRef.current.visible = true;
      }

      if (raycastRingRef.current) {
        raycastRingRef.current.position.copy(firstHit.point);
        if (firstHit.face) {
          const hitObj: THREE.Object3D = firstHit.object;
          const normalWorld = firstHit.face.normal.clone().applyQuaternion(hitObj.getWorldQuaternion(new THREE.Quaternion())).normalize();
          raycastRingRef.current.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normalWorld);
          raycastRingRef.current.position.addScaledVector(normalWorld, 0.008);
        }
        raycastRingRef.current.visible = true;
      }
    } else {
      if (raycastMarkerRef.current) raycastMarkerRef.current.visible = false;
      if (raycastRingRef.current) raycastRingRef.current.visible = false;
    }
  }, [getFirstWallIntersection]);

  // Expose clean snapshot capture function for AI Renderer
  useEffect(() => {
    if (!onRegisterCapture) return;

    const captureSnapshot = () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!renderer || !scene || !camera) return '';

      const gridPrev = gridHelperRef.current?.visible ?? false;
      const selectPrev = selectionHelperRef.current?.visible ?? false;
      const rectPrev = rectLightHelperRef.current?.visible ?? false;
      const gizmoPrev = transformControlsRef.current?.getHelper().visible ?? false;
      const raycastPrev = raycastHelperGroupRef.current?.visible ?? false;

      // Hide non-photorealistic guides
      if (gridHelperRef.current) gridHelperRef.current.visible = false;
      if (selectionHelperRef.current) selectionHelperRef.current.visible = false;
      if (rectLightHelperRef.current) rectLightHelperRef.current.visible = false;
      if (transformControlsRef.current) transformControlsRef.current.getHelper().visible = false;
      if (raycastHelperGroupRef.current) raycastHelperGroupRef.current.visible = false;

      // Render clean frame
      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.95);

      // Restore guides
      if (gridHelperRef.current) gridHelperRef.current.visible = gridPrev;
      if (selectionHelperRef.current) selectionHelperRef.current.visible = selectPrev;
      if (rectLightHelperRef.current) rectLightHelperRef.current.visible = rectPrev;
      if (transformControlsRef.current) transformControlsRef.current.getHelper().visible = gizmoPrev;
      if (raycastHelperGroupRef.current) raycastHelperGroupRef.current.visible = raycastPrev;

      return dataUrl;
    };

    onRegisterCapture(captureSnapshot);
  }, [onRegisterCapture]);

  // Expose Equirectangular 360 Panorama Capture (4K / 2K)
  useEffect(() => {
    if (!onRegisterPanoramaCapture) return;

    const capturePanorama = (options: { eyeHeight?: number; width?: number; height?: number; x?: number; z?: number } = {}) => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      if (!renderer || !scene) return '';

      const width = options.width || 4096;
      const height = options.height || 2048;
      const eyeHeight = options.eyeHeight ?? 1.55;

      const gridPrev = gridHelperRef.current?.visible ?? false;
      const selectPrev = selectionHelperRef.current?.visible ?? false;
      const rectPrev = rectLightHelperRef.current?.visible ?? false;
      const gizmoPrev = transformControlsRef.current?.getHelper().visible ?? false;
      const raycastPrev = raycastHelperGroupRef.current?.visible ?? false;

      // Hide non-photorealistic guides
      if (gridHelperRef.current) gridHelperRef.current.visible = false;
      if (selectionHelperRef.current) selectionHelperRef.current.visible = false;
      if (rectLightHelperRef.current) rectLightHelperRef.current.visible = false;
      if (transformControlsRef.current) transformControlsRef.current.getHelper().visible = false;
      if (raycastHelperGroupRef.current) raycastHelperGroupRef.current.visible = false;

      // Make sure all walls are solid and visible for 360 interior view
      const wallsToRestore: { mat: any; transparent: boolean; opacity: number; depthWrite: boolean }[] = [];
      if (wallsGroupRef.current) {
        wallsGroupRef.current.children.forEach((wallGroup: any) => {
          wallGroup.traverse((child: any) => {
            if (child.isMesh && child.material && !child.userData?.isOpening) {
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              mats.forEach((m: any) => {
                wallsToRestore.push({
                  mat: m,
                  transparent: m.transparent,
                  opacity: m.opacity,
                  depthWrite: m.depthWrite,
                });
                m.transparent = false;
                m.opacity = 1.0;
                m.depthWrite = true;
              });
            }
          });
        });
      }

      // Render 360 equirectangular image
      const dataUrl = captureEquirectangularPanorama(renderer, scene, {
        width,
        height,
        position: new THREE.Vector3(options.x ?? 0, eyeHeight, options.z ?? 0),
        cubeSize: Math.min(width / 2, 2048),
        format: 'image/jpeg',
        quality: 0.95,
      });

      // Restore wall materials
      wallsToRestore.forEach((w) => {
        w.mat.transparent = w.transparent;
        w.mat.opacity = w.opacity;
        w.mat.depthWrite = w.depthWrite;
      });

      // Restore guides
      if (gridHelperRef.current) gridHelperRef.current.visible = gridPrev;
      if (selectionHelperRef.current) selectionHelperRef.current.visible = selectPrev;
      if (rectLightHelperRef.current) rectLightHelperRef.current.visible = rectPrev;
      if (transformControlsRef.current) transformControlsRef.current.getHelper().visible = gizmoPrev;

      return dataUrl;
    };

    onRegisterPanoramaCapture(capturePanorama);
  }, [onRegisterPanoramaCapture]);

  // Keep onCameraChange callback ref synced
  const onCameraChangeRef = useRef(onCameraChange);
  useEffect(() => {
    onCameraChangeRef.current = onCameraChange;
  }, [onCameraChange]);

  // Expose Real-Time Interactive Camera Controller (Zoom in/out, Orbit, Pan Y, Presets without jumping)
  useEffect(() => {
    if (!onRegisterCameraControl) return;

    const notifyCam = (presetId?: string) => {
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (!cam || !ctrl || !onCameraChangeRef.current) return;
      const s: CameraSettingsData = {
        id: presetId || 'custom',
        x: Number(cam.position.x.toFixed(3)),
        y: Number(cam.position.y.toFixed(3)),
        z: Number(cam.position.z.toFixed(3)),
        targetX: Number(ctrl.target.x.toFixed(3)),
        targetY: Number(ctrl.target.y.toFixed(3)),
        targetZ: Number(ctrl.target.z.toFixed(3)),
        fov: Math.round(cam.fov),
      };
      prevCamPosRef.current = { ...s };
      onCameraChangeRef.current(s);
    };

    const controller: CameraController = {
      zoom: (factor: number) => {
        const camera = cameraRef.current;
        const controls = controlsRef.current;
        if (!camera || !controls) return;

        const offset = new THREE.Vector3().subVectors(camera.position, controls.target);
        const currentDistance = offset.length();
        const newDistance = currentDistance * factor;

        // Prevent zooming too close or too far
        if (newDistance < 0.3 && factor < 1) return;
        if (newDistance > 40 && factor > 1) return;

        offset.multiplyScalar(factor);
        camera.position.copy(controls.target).add(offset);
        controls.update();
        notifyCam();
      },

      orbit: (dTheta: number) => {
        const camera = cameraRef.current;
        const controls = controlsRef.current;
        if (!camera || !controls) return;

        const offset = new THREE.Vector3().subVectors(camera.position, controls.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dTheta);
        camera.position.copy(controls.target).add(offset);
        camera.lookAt(controls.target);
        controls.update();
        notifyCam();
      },

      panY: (dY: number) => {
        const camera = cameraRef.current;
        const controls = controlsRef.current;
        if (!camera || !controls) return;

        camera.position.y = Math.max(0.2, camera.position.y + dY);
        controls.target.y = Math.max(0.1, controls.target.y + dY);
        controls.update();
        notifyCam();
      },

      setPreset: (type: 'iso' | 'top' | 'front') => {
        const camera = cameraRef.current;
        const controls = controlsRef.current;
        if (!camera || !controls) return;

        const currentRoom = roomRef.current;
        const targetY = currentRoom.height * 0.4;
        controls.target.set(0, targetY, 0);

        if (type === 'top') {
          const maxDim = Math.max(currentRoom.width, currentRoom.depth);
          camera.position.set(0, maxDim * 1.6, 0.01);
          controls.target.set(0, 0, 0);
        } else if (type === 'front') {
          camera.position.set(0, 1.6, currentRoom.depth * 1.3);
        } else {
          // Iso 45° perspective
          const dist = Math.max(currentRoom.width, currentRoom.depth) * 1.1;
          camera.position.set(dist, dist * 0.8, dist);
        }
        camera.lookAt(controls.target);
        controls.update();
        notifyCam(type);
      },
    };

    onRegisterCameraControl(controller);
  }, [onRegisterCameraControl]);



  // Initialize Scene, Camera, Renderer, Lights, Controls
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const initialPreset = room.environmentPreset || 'dark_studio';
    if (initialPreset === 'daylight') {
      daylightTextureRef.current = createDaylightGradientTexture();
      scene.background = daylightTextureRef.current;
    } else if (initialPreset === 'clean_studio') {
      scene.background = new THREE.Color('#dbeafe');
    } else {
      scene.background = new THREE.Color('#141923');
    }
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 400);
    const height = Math.max(container.clientHeight, 300);

    const camera = new THREE.PerspectiveCamera(cameraSettings.fov, width / height, 0.1, 250);
    camera.position.set(cameraSettings.x, cameraSettings.y, cameraSettings.z);
    camera.layers.enable(LAYER_DEFAULT);
    camera.layers.enable(LAYER_TECHNICAL);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = room.exposure ?? 1.0;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // PBR Studio Environment Map (Realistic reflections for metals, glass and glossy surfaces)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    defaultEnvTextureRef.current = envTexture;
    scene.environment = envTexture;
    scene.background = new THREE.Color('#dbeafe'); // Soft bright daylight horizon for windows and doors

    const targetX = cameraSettings.targetX ?? 0;
    const targetY = cameraSettings.targetY ?? (room.height * 0.4);
    const targetZ = cameraSettings.targetZ ?? 0;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.1;
    controls.rotateSpeed = 1.3;
    controls.panSpeed = 1.3;
    controls.zoomSpeed = 1.25;
    controls.screenSpacePanning = true;
    controls.target.set(targetX, targetY, targetZ);
    controls.update();
    controlsRef.current = controls;

    // Track user orbit/pan/dolly changes to persist perspective camera position and target
    controls.addEventListener('end', () => {
      if (onCameraChangeRef.current && cameraRef.current && controlsRef.current) {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        const newSettings: CameraSettingsData = {
          id: 'custom',
          x: Number(cam.position.x.toFixed(3)),
          y: Number(cam.position.y.toFixed(3)),
          z: Number(cam.position.z.toFixed(3)),
          targetX: Number(ctrl.target.x.toFixed(3)),
          targetY: Number(ctrl.target.y.toFixed(3)),
          targetZ: Number(ctrl.target.z.toFixed(3)),
          fov: Math.round(cam.fov),
        };
        prevCamPosRef.current = { ...newSettings };
        onCameraChangeRef.current(newSettings);
      }
    });

    // Ambient and Hemisphere Lighting with natural floor bounce
    const ambientLight = new THREE.AmbientLight('#ffffff', 0.6);
    scene.add(ambientLight);
    ambientLightRef.current = ambientLight;

    const hemiLight = new THREE.HemisphereLight('#ffffff', '#334155', 0.5);
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);
    hemiLightRef.current = hemiLight;

    // Directional Sunlight with full architectural shadows
    const topLight = new THREE.DirectionalLight('#ffffff', 1.3);
    topLight.position.set(6, 12, 5);
    topLight.castShadow = true;
    topLight.shadow.mapSize.set(2048, 2048);
    topLight.shadow.radius = 3;
    topLight.shadow.bias = 0.00002; // Positive bias prevents self-shadowing acne / zebra striping
    topLight.shadow.normalBias = 0.04;

    const d = 12;
    topLight.shadow.camera.left = -d;
    topLight.shadow.camera.right = d;
    topLight.shadow.camera.top = d;
    topLight.shadow.camera.bottom = -d;
    topLight.shadow.camera.near = 0.5;
    topLight.shadow.camera.far = 40;
    topLight.shadow.camera.updateProjectionMatrix();

    topLight.target.position.set(0, 0, 0);
    scene.add(topLight.target);
    scene.add(topLight);
    topLightRef.current = topLight;

    const fillLight = new THREE.DirectionalLight('#bfdbfe', 0.4);
    fillLight.position.set(-6, 8, -6);
    scene.add(fillLight);
    fillLightRef.current = fillLight;

    // Initialize RectAreaLight Uniforms for PBR materials
    RectAreaLightUniformsLib.init();

    // Architectural Area Light (Ceiling Plafon / LED Softbox)
    const initialArea = room.areaLight || {
      enabled: true,
      intensity: 2.0,
      width: 2.2,
      height: 1.6,
      color: '#ffffff',
      showHelper: true,
    };
    const rectLight = new THREE.RectAreaLight(
      initialArea.color,
      initialArea.enabled ? initialArea.intensity : 0,
      initialArea.width,
      initialArea.height
    );
    const initialY = initialArea.posY ?? (room.height - 0.05);
    rectLight.position.set(0, initialY, 0);
    rectLight.rotation.x = -Math.PI / 2; // Point down towards floor
    scene.add(rectLight);
    rectLightRef.current = rectLight;

    const rectHelper = new RectAreaLightHelper(rectLight);
    rectHelper.visible = !!(initialArea.enabled && initialArea.showHelper);
    scene.add(rectHelper);
    rectLightHelperRef.current = rectHelper;

    scene.add(floorGroupRef.current);
    scene.add(furnitureGroupRef.current);
    scene.add(wallsGroupRef.current);

    // Raycast visual debug line helper group (Ctrl+Shift+L)
    const raycastGroup = raycastHelperGroupRef.current;
    raycastGroup.clear();
    raycastGroup.visible = showRaycastLineRef.current;

    const linePoints = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -10)];
    const lineGeom = new THREE.BufferGeometry().setFromPoints(linePoints);
    raycastLineGeomRef.current = lineGeom;

    const lineMat = new THREE.LineBasicMaterial({
      color: 0x00f0ff,
      linewidth: 3,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    const rayLine = new THREE.Line(lineGeom, lineMat);
    rayLine.renderOrder = 9999;
    raycastGroup.add(rayLine);

    // 3D Luminous Cylinder Beam for visible 3D perspective
    const beamGeom = new THREE.CylinderGeometry(0.008, 0.008, 1, 12);
    beamGeom.translate(0, 0.5, 0);
    beamGeom.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.65,
      depthTest: false,
    });
    const beamMesh = new THREE.Mesh(beamGeom, beamMat);
    beamMesh.renderOrder = 9999;
    beamMesh.visible = false;
    raycastBeamRef.current = beamMesh;
    raycastGroup.add(beamMesh);

    const markerGeom = new THREE.SphereGeometry(0.045, 16, 16);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0x00ffff,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    });
    const marker = new THREE.Mesh(markerGeom, markerMat);
    marker.renderOrder = 10000;
    marker.visible = false;
    raycastMarkerRef.current = marker;
    raycastGroup.add(marker);

    const ringGeom = new THREE.RingGeometry(0.05, 0.085, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.85,
    });
    const ring = new THREE.Mesh(ringGeom, ringMat);
    ring.renderOrder = 10000;
    ring.visible = false;
    raycastRingRef.current = ring;
    raycastGroup.add(ring);

    scene.add(raycastGroup);

    // Live Ghost Preview & Wall Outline Glow Group
    const ghostGroup = new THREE.Group();
    ghostGroup.visible = false;
    ghostGroup.renderOrder = 9999;

    const ghostBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    ghostBoxGeo.translate(0, 0.5, 0); // Origin at bottom-center (y=0)
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.45,
      depthTest: false,
    });
    const ghostMesh = new THREE.Mesh(ghostBoxGeo, ghostMat);
    ghostMesh.renderOrder = 9999;
    ghostGroup.add(ghostMesh);

    const ghostEdgesGeo = new THREE.EdgesGeometry(ghostBoxGeo);
    const ghostEdgeMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      linewidth: 2,
      depthTest: false,
    });
    const ghostLines = new THREE.LineSegments(ghostEdgesGeo, ghostEdgeMat);
    ghostLines.renderOrder = 10000;
    ghostGroup.add(ghostLines);

    scene.add(ghostGroup);
    openingGhostGroupRef.current = ghostGroup;

    // TransformControls Gizmo for free XYZ object translation/rotation
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.size = 0.85;
    transformControls.space = 'world';
    transformControls.setMode(gizmoMode === 'translate' ? 'translate' : 'rotate');
    const gizmoRoot = transformControls.getHelper();
    gizmoRoot.visible = false;
    scene.add(gizmoRoot);
    transformControlsRef.current = transformControls;

    transformControls.addEventListener('dragging-changed', (event: any) => {
      if (controlsRef.current) {
        controlsRef.current.enabled = !event.value;
      }
      if (event.value) {
        onDragStartRef.current?.();
      }
    });

    transformControls.addEventListener('change', () => {
      if (selectionHelperRef.current) {
        selectionHelperRef.current.update();
      }
    });

    transformControls.addEventListener('objectChange', () => {
      const obj = transformControls.object;
      if (obj && obj.userData?.uid) {
        const uid = obj.userData.uid;
        onUpdatePositionRef.current(
          uid,
          obj.position.x,
          obj.position.z,
          obj.position.y,
          obj.rotation.y
        );
      }
    });

    let animationFrameId: number;
    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      if (controlsRef.current) controlsRef.current.update();

      // Dynamic raycast visual line update anchored to camera in real-time
      if (showRaycastLineRef.current) {
        updateRaycastVisualLine(pointerPosRef.current);
      }

      // Dynamic selection bounding box update
      if (selectionHelperRef.current) {
        selectionHelperRef.current.update();
      }

      // Dynamic wall transparency based on camera angle
      if (cameraRef.current && wallsGroupRef.current) {
        wallsGroupRef.current.children.forEach((wallGroup: any) => {
          const wallNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(wallGroup.quaternion);
          const camToWall = new THREE.Vector3().subVectors(wallGroup.position, cameraRef.current!.position).normalize();
          const dot = wallNormal.dot(camToWall);
          const isBehind = autoTransparencyRef.current ? dot > 0.05 : false;
          wallGroup.userData.isTransparent = isBehind;

          wallGroup.traverse((child: any) => {
            if (child.isMesh && child.material && !child.userData?.isOpening) {
              if (Array.isArray(child.material)) {
                child.material.forEach((m: any) => {
                  m.transparent = true;
                  m.opacity = isBehind ? 0.15 : 1.0;
                  m.depthWrite = !isBehind;
                });
              } else {
                child.material.transparent = true;
                child.material.opacity = isBehind ? 0.15 : 1.0;
                child.material.depthWrite = !isBehind;
              }
            }
          });
        });
      }

      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }

      // Update 2D Shoppable Product Pins on screen
      if (cameraRef.current && containerRef.current) {
        const container = containerRef.current;
        const w = container.clientWidth;
        const h = container.clientHeight;
        const pinElements = container.querySelectorAll<HTMLElement>('[data-product-pin-uid]');

        pinElements.forEach((pinEl) => {
          const uidStr = pinEl.getAttribute('data-product-pin-uid');
          if (!uidStr) return;
          const uid = parseInt(uidStr, 10);
          const item = furnitureRef.current.find((f) => f.uid === uid);
          if (!item) {
            pinEl.style.opacity = '0';
            pinEl.style.pointerEvents = 'none';
            return;
          }

          const pos = new THREE.Vector3(item.x, (item.by || 0) + item.h + 0.15, item.z);
          pos.project(cameraRef.current!);

          // Check if behind camera or far off screen
          if (pos.z > 1.0 || pos.z < -1.0) {
            pinEl.style.opacity = '0';
            pinEl.style.pointerEvents = 'none';
          } else {
            const screenX = (pos.x * 0.5 + 0.5) * w;
            const screenY = (-(pos.y * 0.5) + 0.5) * h;
            pinEl.style.opacity = '1';
            pinEl.style.pointerEvents = 'auto';
            pinEl.style.transform = `translate3d(${screenX}px, ${screenY}px, 0) translate(-50%, -100%)`;
          }
        });

        // Update 2D Wall Number Floating Badges on screen
        const wallBadgeEls = container.querySelectorAll<HTMLElement>('[data-wall-badge-id]');
        wallBadgeEls.forEach((badgeEl) => {
          const wallId = badgeEl.getAttribute('data-wall-badge-id');
          if (!wallId) return;

          const badgeData = wallBadgesRef.current.find((b: any) => b.id === wallId);
          if (!badgeData) {
            badgeEl.style.opacity = '0';
            badgeEl.style.pointerEvents = 'none';
            return;
          }

          const pos = new THREE.Vector3(badgeData.centerX, badgeData.topY, badgeData.centerZ);
          pos.project(cameraRef.current!);

          if (pos.z > 1.0 || pos.z < -1.0) {
            badgeEl.style.opacity = '0';
            badgeEl.style.pointerEvents = 'none';
          } else {
            const screenX = (pos.x * 0.5 + 0.5) * w;
            const screenY = (-(pos.y * 0.5) + 0.5) * h;
            badgeEl.style.opacity = '1';
            badgeEl.style.pointerEvents = 'auto';
            badgeEl.style.transform = `translate3d(${screenX}px, ${screenY}px, 0) translate(-50%, -100%)`;
          }
        });

        // Update 2D Door & Window Lock Pins on screen
        const openingLockEls = container.querySelectorAll<HTMLElement>('[data-opening-lock-id]');
        if (openingLockEls.length > 0 && wallsGroupRef.current) {
          const tempPos = new THREE.Vector3();
          openingLockEls.forEach((pinEl) => {
            const opId = pinEl.getAttribute('data-opening-lock-id');
            if (!opId) return;
            const opening = (roomRef.current.openings || []).find((o) => o.id === opId);
            if (!opening) {
              pinEl.style.opacity = '0';
              pinEl.style.pointerEvents = 'none';
              return;
            }

            const opMesh = wallsGroupRef.current?.getObjectByName(`opening_${opId}`);
            if (!opMesh) {
              pinEl.style.opacity = '0';
              pinEl.style.pointerEvents = 'none';
              return;
            }

            tempPos.set(0, (opening.height || 2.1) + 0.16, 0);
            opMesh.localToWorld(tempPos);
            tempPos.project(cameraRef.current!);

            if (tempPos.z > 1.0 || tempPos.z < -1.0) {
              pinEl.style.opacity = '0';
              pinEl.style.pointerEvents = 'none';
            } else {
              const screenX = (tempPos.x * 0.5 + 0.5) * w;
              const screenY = (-(tempPos.y * 0.5) + 0.5) * h;
              pinEl.style.opacity = '1';
              pinEl.style.pointerEvents = 'auto';
              pinEl.style.transform = `translate3d(${screenX}px, ${screenY}px, 0) translate(-50%, -100%)`;
            }
          });
        }
      }
    };
    animate();

    // Auto-Resize Observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect;
        if (w > 0 && h > 0 && cameraRef.current && rendererRef.current) {
          cameraRef.current.aspect = w / h;
          cameraRef.current.updateProjectionMatrix();
          rendererRef.current.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      transformControls.dispose();
      pmremGenerator.dispose();
      roomEnv.dispose();
      envTexture.dispose();
      if (daylightTextureRef.current) {
        daylightTextureRef.current.dispose();
        daylightTextureRef.current = null;
      }
      renderer.dispose();
      if (container && renderer.domElement) {
        container.removeChild(renderer.domElement);
      }
      floorGroupRef.current.clear();
      wallsGroupRef.current.clear();
      furnitureGroupRef.current.clear();
      floorMeshRef.current = null;
      if (openingGhostGroupRef.current) {
        openingGhostGroupRef.current.clear();
        openingGhostGroupRef.current = null;
      }
      if (wallHoverHelperRef.current) {
        wallHoverHelperRef.current.dispose();
        wallHoverHelperRef.current = null;
      }
      sceneRef.current = null;
    };
  }, []);

  // 1. Lighting, Exposure & Environment / HDR Preset Synchronization
  useEffect(() => {
    const preset = room.environmentPreset || 'hdr_144';
    const exposure = room.exposure ?? 1.0;
    const intensity = room.lightIntensity ?? 1.0;
    const hdr = room.hdrSettings || {};
    const hdrIntensity = hdr.intensity ?? 1.0;
    const hdrRotationRad = ((hdr.rotation ?? 0) * Math.PI) / 180;
    const showHdrBg = hdr.showBackground ?? false;
    const hdrBlur = hdr.backgroundBlur ?? 0.0;
    const disableManualLights = hdr.disableManualLights ?? false;

    if (rendererRef.current) {
      rendererRef.current.toneMappingExposure = exposure;
    }

    const isHdrPreset = preset === 'hdr_144' || preset === 'hdr_185';
    const hdrUrl = isHdrPreset
      ? (preset === 'hdr_144'
        ? '/textures/hdr/144_hdrmaps_com_free_2K.exr'
        : '/textures/hdr/185_hdrmaps_com_free_1K.exr')
      : null;

    if (sceneRef.current && rendererRef.current) {
      // Rotation
      if ('environmentRotation' in sceneRef.current) {
        (sceneRef.current as any).environmentRotation.set(0, hdrRotationRad, 0);
      }
      if ('backgroundRotation' in sceneRef.current) {
        (sceneRef.current as any).backgroundRotation.set(0, hdrRotationRad, 0);
      }
      if ('backgroundBlurriness' in sceneRef.current) {
        (sceneRef.current as any).backgroundBlurriness = isHdrPreset && showHdrBg ? hdrBlur : 0;
      }

      if (isHdrPreset && hdrUrl) {
        if (!exrLoaderRef.current) {
          exrLoaderRef.current = new EXRLoader();
        }

        const cached = hdrTextureCacheRef.current.get(hdrUrl);
        if (cached) {
          sceneRef.current.environment = cached.pmrem;
          if ('environmentIntensity' in sceneRef.current) {
            (sceneRef.current as any).environmentIntensity = hdrIntensity;
          }
          if (showHdrBg) {
            sceneRef.current.background = cached.raw;
          } else {
            sceneRef.current.background = new THREE.Color('#141923');
          }
        } else {
          exrLoaderRef.current.load(
            hdrUrl,
            (rawTexture) => {
              rawTexture.mapping = THREE.EquirectangularReflectionMapping;
              if (rendererRef.current && sceneRef.current) {
                const pmremGen = new THREE.PMREMGenerator(rendererRef.current);
                pmremGen.compileEquirectangularShader();
                const pmremTex = pmremGen.fromEquirectangular(rawTexture).texture;
                hdrTextureCacheRef.current.set(hdrUrl, { raw: rawTexture, pmrem: pmremTex });

                if ((roomRef.current.environmentPreset || 'hdr_144') === preset) {
                  sceneRef.current.environment = pmremTex;
                  if ('environmentIntensity' in sceneRef.current) {
                    (sceneRef.current as any).environmentIntensity = hdrIntensity;
                  }
                  if (roomRef.current.hdrSettings?.showBackground) {
                    sceneRef.current.background = rawTexture;
                  }
                }
              }
            },
            undefined,
            (err) => {
              console.error('Error loading EXR HDR texture:', err);
            }
          );
        }
      } else {
        // Standard studio environment
        if (defaultEnvTextureRef.current) {
          sceneRef.current.environment = defaultEnvTextureRef.current;
        }
        if ('environmentIntensity' in sceneRef.current) {
          (sceneRef.current as any).environmentIntensity = 1.0;
        }

        if (preset === 'clean_studio') {
          sceneRef.current.background = new THREE.Color('#dbeafe');
        } else if (preset === 'daylight') {
          if (!daylightTextureRef.current) {
            daylightTextureRef.current = createDaylightGradientTexture();
          }
          sceneRef.current.background = daylightTextureRef.current;
        } else {
          sceneRef.current.background = new THREE.Color('#141923');
        }
      }
    }

    if (outdoorMeshRef.current) {
      const mat = outdoorMeshRef.current.material as THREE.MeshStandardMaterial;
      if (mat) {
        if (isHdrPreset) {
          mat.color.set('#0f172a');
        } else if (preset === 'clean_studio') {
          mat.color.set('#f1f5f9');
        } else if (preset === 'daylight') {
          mat.color.set('#cbd5e1');
        } else {
          mat.color.set('#1e2738');
        }
      }
    }

    // Manual Lights (can be turned off when testing pure 100% HDR IBL)
    const manualIntensityMultiplier = (isHdrPreset && disableManualLights) ? 0.0 : 1.0;

    if (ambientLightRef.current) {
      ambientLightRef.current.intensity =
        intensity * manualIntensityMultiplier * (preset === 'clean_studio' ? 0.75 : preset === 'daylight' ? 0.7 : isHdrPreset ? 0.2 : 0.6);
    }

    if (hemiLightRef.current) {
      if (preset === 'clean_studio') {
        hemiLightRef.current.color.set('#ffffff');
        hemiLightRef.current.groundColor.set('#cbd5e1');
        hemiLightRef.current.intensity = intensity * manualIntensityMultiplier * 0.65;
      } else if (preset === 'daylight') {
        hemiLightRef.current.color.set('#e0f2fe');
        hemiLightRef.current.groundColor.set('#334155');
        hemiLightRef.current.intensity = intensity * manualIntensityMultiplier * 0.75;
      } else if (isHdrPreset) {
        hemiLightRef.current.color.set('#ffffff');
        hemiLightRef.current.groundColor.set('#1e293b');
        hemiLightRef.current.intensity = intensity * manualIntensityMultiplier * 0.25;
      } else {
        hemiLightRef.current.color.set('#ffffff');
        hemiLightRef.current.groundColor.set('#334155');
        hemiLightRef.current.intensity = intensity * manualIntensityMultiplier * 0.5;
      }
    }

    if (topLightRef.current) {
      if (preset === 'daylight') {
        topLightRef.current.color.set('#fffbeb');
        topLightRef.current.intensity = intensity * manualIntensityMultiplier * 1.5;
      } else if (preset === 'clean_studio') {
        topLightRef.current.color.set('#ffffff');
        topLightRef.current.intensity = intensity * manualIntensityMultiplier * 1.1;
      } else if (isHdrPreset) {
        topLightRef.current.color.set('#ffffff');
        topLightRef.current.intensity = intensity * manualIntensityMultiplier * 0.8;
      } else {
        topLightRef.current.color.set('#ffffff');
        topLightRef.current.intensity = intensity * manualIntensityMultiplier * 1.3;
      }
      const maxRoomDim = Math.max(room.width, room.depth, room.height) * 1.6 + 4;
      topLightRef.current.shadow.camera.left = -maxRoomDim;
      topLightRef.current.shadow.camera.right = maxRoomDim;
      topLightRef.current.shadow.camera.top = maxRoomDim;
      topLightRef.current.shadow.camera.bottom = -maxRoomDim;
      topLightRef.current.shadow.camera.updateProjectionMatrix();
    }

    if (fillLightRef.current) {
      fillLightRef.current.intensity = 0.4 * manualIntensityMultiplier;
    }
  }, [
    room.environmentPreset,
    room.exposure,
    room.lightIntensity,
    room.hdrSettings,
    room.width,
    room.depth,
    room.height,
  ]);

  // 1.5. RectAreaLight & Helper Real-Time Synchronization (Non-destructive)
  useEffect(() => {
    if (!rectLightRef.current) return;
    const al = room.areaLight || {
      enabled: false,
      intensity: 0,
      width: 2.2,
      height: 1.6,
      color: '#ffffff',
      showHelper: false,
    };

    rectLightRef.current.color.set(al.color || '#ffffff');
    rectLightRef.current.intensity = al.enabled ? (al.intensity ?? 2.0) : 0;
    rectLightRef.current.width = Math.max(0.2, al.width || 2.2);
    rectLightRef.current.height = Math.max(0.2, al.height || 1.6);

    const lightY = al.posY ?? (room.height - 0.05);
    rectLightRef.current.position.set(0, lightY, 0);
    rectLightRef.current.rotation.x = -Math.PI / 2;

    if (rectLightHelperRef.current && sceneRef.current) {
      sceneRef.current.remove(rectLightHelperRef.current);
      rectLightHelperRef.current.dispose?.();
      const newHelper = new RectAreaLightHelper(rectLightRef.current);
      newHelper.visible = !!(al.enabled && al.showHelper);
      sceneRef.current.add(newHelper);
      rectLightHelperRef.current = newHelper;
    }
  }, [room.areaLight, room.height]);

  // 2. Floor Geometry & Materials (smart in-place material update to eliminate flickering)
  useEffect(() => {
    if (!sceneRef.current) return;

    const hasCustomFloors = room.customFloors && room.customFloors.length > 0;
    if (hasCustomFloors) {
      floorGroupRef.current.clear();
      const floorMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(room.floorColor),
        roughness: room.floorRoughness ?? 0.55,
        metalness: room.floorMetalness ?? 0.02,
        side: THREE.DoubleSide,
      });
      floorMatRef.current = floorMat;

      const initialTex = getOrLoadTexture(
        room.floorTextureUrl,
        room.floorTileX || 4,
        room.floorTileY || 4,
        (tex) => {
          if (floorMatRef.current) {
            floorMatRef.current.map = tex;
            floorMatRef.current.needsUpdate = true;
          }
        }
      );
      if (initialTex) {
        floorMat.map = initialTex;
      }

      // 1. Deduplicar pisos customizados idênticos ou sobrepostos
      const seenSignatures = new Set<string>();
      const uniqueFloors = room.customFloors!.filter((fl) => {
        if (!fl.points || fl.points.length < 3) return false;
        let cx = 0, cy = 0;
        fl.points.forEach((p) => { cx += p.x; cy += p.y; });
        cx = Number((cx / fl.points.length).toFixed(2));
        cy = Number((cy / fl.points.length).toFixed(2));
        const areaSig = Number((fl.area || 0).toFixed(1));
        const sig = `${cx}_${cy}_${areaSig}`;
        if (seenSignatures.has(sig)) return false;
        seenSignatures.add(sig);
        return true;
      });

      // 2. Piso padrão (base floor slab) at y = 0: oculto por padrão quando há pisos customizados
      if (uniqueFloors.length === 0 || room.showBaseFloor === true) {
        const baseFloorGeo = new THREE.PlaneGeometry(room.width, room.depth);
        const baseFloor = new THREE.Mesh(baseFloorGeo, floorMat);
        baseFloor.rotation.x = -Math.PI / 2;
        baseFloor.position.y = 0;
        baseFloor.receiveShadow = true;
        baseFloor.userData = { isFloor: true, isBaseFloor: true, w: room.width, d: room.depth };
        floorMeshRef.current = baseFloor;
        floorGroupRef.current.add(baseFloor);
      } else {
        floorMeshRef.current = null;
      }

      // 3. Pisos gerados com ESPESSURA 3D real (12mm) e texturas PBR individuais por piso
      const FLOOR_THICKNESS = 0.012; // 12 milímetros de espessura física do piso
      uniqueFloors.forEach((fl) => {
        const shape = new THREE.Shape();
        shape.moveTo(fl.points[0].x, -fl.points[0].y);
        for (let i = 1; i < fl.points.length; i++) {
          shape.lineTo(fl.points[i].x, -fl.points[i].y);
        }
        shape.closePath();

        const flColor = fl.color || room.floorColor || '#e2e8f0';
        const flRoughness = fl.roughness ?? room.floorRoughness ?? 0.55;
        const flMetalness = fl.metalness ?? room.floorMetalness ?? 0.02;
        const flTileX = fl.tileX ?? room.floorTileX ?? 4;
        const flTileY = fl.tileY ?? room.floorTileY ?? 4;

        const customMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(flColor),
          roughness: flRoughness,
          metalness: flMetalness,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -4,
          side: THREE.DoubleSide,
        });

        if (fl.textureUrl) {
          const tex = getOrLoadTexture(fl.textureUrl, flTileX, flTileY, (loadedTex) => {
            customMat.map = loadedTex;
            customMat.needsUpdate = true;
          });
          if (tex) {
            customMat.map = tex;
          }
        }

        const extrudeSettings = {
          depth: FLOOR_THICKNESS,
          bevelEnabled: false,
        };
        const floorGeo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
        const floorMesh = new THREE.Mesh(floorGeo, customMat);
        floorMesh.rotation.x = -Math.PI / 2;
        floorMesh.position.y = 0.001; // Base apoia em 1mm e topo atinge 13mm (espessura real e > 3mm do padrão)
        floorMesh.receiveShadow = true;
        floorMesh.userData = { isFloor: true, id: fl.id, name: fl.name, thickness: FLOOR_THICKNESS };
        floorGroupRef.current.add(floorMesh);
      });

      const maxDim = Math.max(room.width, room.depth);
      const outdoorGeo = new THREE.PlaneGeometry(maxDim + 50, maxDim + 50);
      const outdoorMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#cbd5e1'),
        roughness: 0.8,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      const outdoor = new THREE.Mesh(outdoorGeo, outdoorMat);
      outdoor.position.y = -0.005;
      outdoor.rotation.x = -Math.PI / 2;
      outdoor.receiveShadow = true;
      outdoorMeshRef.current = outdoor;
      floorGroupRef.current.add(outdoor);
      return;
    }

    // Check if floor geometry exists with matching dimensions inside floorGroupRef
    const needsRebuild =
      !floorMeshRef.current ||
      floorGroupRef.current.children.length === 0 ||
      floorMeshRef.current.userData?.w !== room.width ||
      floorMeshRef.current.userData?.d !== room.depth;

    if (needsRebuild) {
      floorGroupRef.current.clear();

      const floorGeo = new THREE.PlaneGeometry(room.width, room.depth);
      const floorMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(room.floorColor),
        roughness: room.floorRoughness ?? 0.55,
        metalness: room.floorMetalness ?? 0.02,
        side: THREE.DoubleSide,
      });
      floorMatRef.current = floorMat;

      const initialTex = getOrLoadTexture(
        room.floorTextureUrl,
        room.floorTileX || 4,
        room.floorTileY || 4,
        (tex) => {
          if (floorMatRef.current) {
            floorMatRef.current.map = tex;
            floorMatRef.current.needsUpdate = true;
          }
        }
      );
      if (initialTex) {
        floorMat.map = initialTex;
      }

      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      floor.userData = { isFloor: true, w: room.width, d: room.depth };
      floorMeshRef.current = floor;
      floorGroupRef.current.add(floor);

      const outdoorGeo = new THREE.PlaneGeometry(room.width + 50, room.depth + 50);
      const outdoorMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#cbd5e1'), // Bright natural terrace stone
        roughness: 0.8,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      const outdoor = new THREE.Mesh(outdoorGeo, outdoorMat);
      outdoor.position.y = -0.005;
      outdoor.rotation.x = -Math.PI / 2;
      outdoor.receiveShadow = true;
      outdoorMeshRef.current = outdoor;
      floorGroupRef.current.add(outdoor);
    } else if (floorMatRef.current) {
      // In-place material updates without mesh re-instantiation or flickering
      floorMatRef.current.color.set(room.floorColor);
      floorMatRef.current.roughness = room.floorRoughness ?? 0.55;
      floorMatRef.current.metalness = room.floorMetalness ?? 0.02;
      floorMatRef.current.side = THREE.DoubleSide;

      const tex = getOrLoadTexture(
        room.floorTextureUrl,
        room.floorTileX || 4,
        room.floorTileY || 4,
        (loadedTex) => {
          if (floorMatRef.current) {
            floorMatRef.current.map = loadedTex;
            floorMatRef.current.needsUpdate = true;
          }
        }
      );
      floorMatRef.current.map = tex;
      floorMatRef.current.needsUpdate = true;
    }
  }, [
    room.width,
    room.depth,
    room.floorColor,
    room.floorRoughness,
    room.floorMetalness,
    room.floorTextureUrl,
    room.floorTileX,
    room.floorTileY,
    room.customFloors,
    room.showBaseFloor,
    getOrLoadTexture,
  ]);

  // 3. Grid Helper (recreate only on room dimension resize, toggle visibility in place)
  useEffect(() => {
    if (!sceneRef.current) return;
    if (gridHelperRef.current) {
      sceneRef.current.remove(gridHelperRef.current);
    }
    const maxDim = Math.max(room.width, room.depth);
    const grid = new THREE.GridHelper(maxDim, maxDim * 2, '#3b82f6', '#334155');
    grid.position.y = 0.015; // Slightly above 12mm extruded floors (0.013m) so grid overlay remains clearly visible when active
    grid.visible = showGrid;
    sceneRef.current.add(grid);
    gridHelperRef.current = grid;
  }, [room.width, room.depth]);

  useEffect(() => {
    if (gridHelperRef.current) {
      gridHelperRef.current.visible = showGrid;
    }
  }, [showGrid]);

  // 4. Parametric Walls & Openings Smart Synchronization (Per Wall)
  useEffect(() => {
    if (!sceneRef.current) return;

    const hasCustomWalls = room.customWalls && room.customWalls.length > 0;
    if (hasCustomWalls) {
      wallsGroupRef.current.clear();
      const wallConfig = room.walls.back || { color: '#f1f5f9', roughness: 0.85, metalness: 0.02 };
      const baseMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(wallConfig.color || '#f1f5f9'),
        roughness: wallConfig.roughness ?? 0.85,
        metalness: wallConfig.metalness ?? 0.02,
        transparent: true,
        opacity: 1.0,
        side: THREE.DoubleSide,
      });

      const tex = getOrLoadTexture(
        wallConfig.textureUrl,
        wallConfig.tileX || 1,
        wallConfig.tileY || 1,
        (loadedTex) => {
          baseMat.map = loadedTex;
          baseMat.needsUpdate = true;
        }
      );
      if (tex) {
        baseMat.map = tex;
      }

      const edgeMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, linewidth: 1 });

      const adjustedWalls = calculateAdjustedWallJunctions(room.customWalls || [], WALL_THICKNESS, room.height);

      adjustedWalls.forEach((adjWall, idx) => {
        const wallId = adjWall.id;
        const len = adjWall.length;
        const h = adjWall.height;
        const t = adjWall.thickness;
        const centerX = adjWall.centerX;
        const centerZ = adjWall.centerZ;
        const angle = adjWall.angle;

        // Find openings on this custom wall
        const wallOpenings = (room.openings || []).filter((o) => {
          if (o.wallSide === wallId) return true;
          // Only fallback legacy unmatched 'back' openings if wallSide doesn't match any custom wall
          const isLegacyUnmatched = !room.customWalls!.some((cw, cwIdx) => (cw.id || `w_${cwIdx}`) === o.wallSide);
          return isLegacyUnmatched && idx === 0 && (o.wallSide === 'back' || !o.wallSide);
        });

        const wallMat = baseMat.clone();
        const wallGroup = buildParametricWallGroup(len, h, t, wallConfig, wallOpenings, wallMat);
        wallGroup.position.set(centerX, 0, centerZ);
        wallGroup.rotation.y = -angle;
        wallGroup.userData = {
          isWall: true,
          wallId,
          w: len,
          h,
          thickness: t,
          wallAngle: -angle,
        };

        // Add 3D architectural doors / windows on this custom wall
        wallOpenings.forEach((opening) => {
          const openingGroup = buildOpening3D(opening, t);
          const localX = (opening.position - 0.5) * len;
          const localY = opening.sillHeight || 0;
          openingGroup.position.set(localX, localY, 0);
          openingGroup.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              child.castShadow = false;
            }
          });
          wallGroup.add(openingGroup);
        });

        wallsGroupRef.current.add(wallGroup);
      });

      wallsGroupRef.current.updateMatrixWorld(true);
      return;
    }

    const hw = room.width / 2;
    const hd = room.depth / 2;

    const wallSpecs: Array<{
      id: keyof RoomSettings['walls'];
      w: number;
      h: number;
      x: number;
      z: number;
      ry: number;
    }> = [
        { id: 'back', w: room.width, h: room.height, x: 0, z: -hd - HALF_WALL, ry: 0 },
        { id: 'front', w: room.width, h: room.height, x: 0, z: hd + HALF_WALL, ry: Math.PI },
        { id: 'left', w: room.depth, h: room.height, x: -hw - HALF_WALL, z: 0, ry: Math.PI / 2 },
        { id: 'right', w: room.depth, h: room.height, x: hw + HALF_WALL, z: 0, ry: -Math.PI / 2 },
      ];

    let hasChanges = false;

    // Clean up any obsolete walls (e.g. custom walls w_0, w_1 from previous project)
    const validWallIds = new Set(['back', 'front', 'left', 'right']);
    const obsoleteWalls = wallsGroupRef.current.children.filter(
      (child) => !validWallIds.has(child.userData?.wallId)
    );
    if (obsoleteWalls.length > 0) {
      obsoleteWalls.forEach((w) => wallsGroupRef.current.remove(w));
      hasChanges = true;
    }

    wallSpecs.forEach(({ id, w, h, x, z, ry }) => {
      const wallConfig = room.walls[id];
      const wallOpenings = (room.openings || []).filter((o) => o.wallSide === id);

      const fingerprint = JSON.stringify({
        w,
        h,
        x,
        z,
        ry,
        color: wallConfig.color,
        roughness: wallConfig.roughness ?? 0.85,
        metalness: wallConfig.metalness ?? 0.02,
        textureUrl: wallConfig.textureUrl || '',
        tileX: wallConfig.tileX || 1,
        tileY: wallConfig.tileY || 1,
        openings: wallOpenings.map((o) => ({
          id: o.id,
          pos: o.position,
          w: o.width,
          h: o.height,
          sill: o.sillHeight,
          type: o.type,
          frameColor: o.frameColor,
          frameMaterial: o.frameMaterial,
          glassType: o.glassType,
          glassColor: o.glassColor,
          glassOpacity: o.glassOpacity,
          glassRoughness: o.glassRoughness,
          mullionStyle: o.mullionStyle,
          leafOpenRatio: o.leafOpenRatio,
        })),
      });

      const existingWall = wallsGroupRef.current.children.find(
        (child) => child.userData?.wallId === id
      );

      // If wall fingerprint is identical, do NOT touch it!
      if (existingWall && existingWall.userData?.fingerprint === fingerprint) {
        return;
      }

      hasChanges = true;

      // Material creation with instant cached texture check
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(wallConfig.color),
        roughness: wallConfig.roughness ?? 0.85,
        metalness: wallConfig.metalness ?? 0.02,
        transparent: true,
        opacity: 1.0,
        side: THREE.DoubleSide,
      });

      const tex = getOrLoadTexture(
        wallConfig.textureUrl,
        wallConfig.tileX || 1,
        wallConfig.tileY || 1,
        (loadedTex) => {
          mat.map = loadedTex;
          mat.needsUpdate = true;
        }
      );
      if (tex) {
        mat.map = tex;
      }

      const wallGroup = buildParametricWallGroup(w, h, WALL_THICKNESS, wallConfig, wallOpenings, mat);
      wallGroup.position.set(x, 0, z);
      wallGroup.rotation.y = ry;
      wallGroup.userData = { isWall: true, wallId: id, w, h, fingerprint };

      // Add 3D architectural doors / windows
      wallOpenings.forEach((opening) => {
        const openingGroup = buildOpening3D(opening, WALL_THICKNESS);
        const localX = (opening.position - 0.5) * w;
        const localY = opening.sillHeight || 0;
        openingGroup.position.set(localX, localY, 0);
        openingGroup.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = false;
          }
        });
        wallGroup.add(openingGroup);
      });

      if (existingWall) {
        wallsGroupRef.current.remove(existingWall);
      }
      wallsGroupRef.current.add(wallGroup);
    });

    if (hasChanges) {
      wallsGroupRef.current.updateMatrixWorld(true);
    }
  }, [room, getOrLoadTexture]);

  const prevCamPosRef = useRef<CameraSettingsData>({
    id: cameraSettings.id,
    x: cameraSettings.x,
    y: cameraSettings.y,
    z: cameraSettings.z,
    targetX: cameraSettings.targetX,
    targetY: cameraSettings.targetY,
    targetZ: cameraSettings.targetZ,
    fov: cameraSettings.fov,
  });

  // Update Camera Viewpoints and Lens FOV (15° to 60°)
  useEffect(() => {
    if (!cameraRef.current || !controlsRef.current) return;

    const targetX = cameraSettings.targetX ?? 0;
    const targetY = cameraSettings.targetY ?? (room.height * 0.4);
    const targetZ = cameraSettings.targetZ ?? 0;

    const prevTargetX = prevCamPosRef.current.targetX ?? 0;
    const prevTargetY = prevCamPosRef.current.targetY ?? (room.height * 0.4);
    const prevTargetZ = prevCamPosRef.current.targetZ ?? 0;

    const posChanged =
      Math.abs(prevCamPosRef.current.x - cameraSettings.x) > 0.001 ||
      Math.abs(prevCamPosRef.current.y - cameraSettings.y) > 0.001 ||
      Math.abs(prevCamPosRef.current.z - cameraSettings.z) > 0.001 ||
      Math.abs(prevTargetX - targetX) > 0.001 ||
      Math.abs(prevTargetY - targetY) > 0.001 ||
      Math.abs(prevTargetZ - targetZ) > 0.001;

    if (posChanged) {
      cameraRef.current.position.set(cameraSettings.x, cameraSettings.y, cameraSettings.z);
      controlsRef.current.target.set(targetX, targetY, targetZ);
      controlsRef.current.update();
      prevCamPosRef.current = {
        id: cameraSettings.id,
        x: cameraSettings.x,
        y: cameraSettings.y,
        z: cameraSettings.z,
        targetX,
        targetY,
        targetZ,
        fov: cameraSettings.fov,
      };
    }

    if (cameraSettings.fov && Math.abs(cameraRef.current.fov - cameraSettings.fov) > 0.1) {
      cameraRef.current.fov = cameraSettings.fov;
      cameraRef.current.updateProjectionMatrix();
    }
  }, [cameraSettings, room.height]);

  // Sync Furniture Group efficiently without recreating unchanged meshes on selection/render
  useEffect(() => {
    let active = true;

    const syncFurniture = async () => {
      const currentUids = new Set(furniture.map((f) => f.uid));

      // 1. Remove objects that are no longer in state
      const toRemove = furnitureGroupRef.current.children.filter(
        (c) => !currentUids.has(c.userData?.uid)
      );
      toRemove.forEach((c) => {
        furnitureGroupRef.current.remove(c);
      });

      // 2. Add or update objects
      for (const f of furniture) {
        if (!active) return;
        const existing = furnitureGroupRef.current.children.find(
          (c) => c.userData?.uid === f.uid
        );

        const currentFingerprint = existing?.userData?.fingerprint;
        const newFingerprint = `${f.id}_${f.modelUrl || ''}_${f.w}_${f.h}_${f.d}_${f.pr}_${f.dm?.t}_${f.dm?.c}`;

        if (!existing || currentFingerprint !== newFingerprint) {
          if (existing) {
            furnitureGroupRef.current.remove(existing);
          }
          const group = await buildFurniture(f);
          if (!active) return;

          group.position.set(f.x, f.by, f.z);
          group.rotation.y = f.rot;
          group.scale.setScalar(f.scl);
          group.userData = {
            uid: f.uid,
            spec: f,
            width: f.w,
            height: f.h,
            depth: f.d,
            behavior: f.pr,
            fingerprint: newFingerprint,
          };
          furnitureGroupRef.current.add(group);
        } else {
          // Object already exists and geometry/materials are identical; just update transforms and metadata
          existing.position.set(f.x, f.by, f.z);
          existing.rotation.y = f.rot;
          existing.scale.setScalar(f.scl);
          existing.userData.spec = f;
          existing.userData.width = f.w;
          existing.userData.height = f.h;
          existing.userData.depth = f.d;
          existing.userData.behavior = f.pr;
        }
      }

      // 3. Update selection box helper
      if (selectedUid) {
        const selectedObj = furnitureGroupRef.current.children.find(
          (c) => c.userData?.uid === selectedUid
        );
        if (selectedObj) {
          if (selectionHelperRef.current) sceneRef.current?.remove(selectionHelperRef.current);
          furnitureGroupRef.current.updateMatrixWorld(true);
          selectedObj.updateWorldMatrix(true, true);
          const boxHelper = new THREE.BoxHelper(selectedObj, '#3b82f6');
          sceneRef.current?.add(boxHelper);
          selectionHelperRef.current = boxHelper;
        }
      } else if (selectedOpeningId) {
        let selectedOpeningObj: THREE.Object3D | null = null;
        wallsGroupRef.current.traverse((child) => {
          if (child.userData?.openingId === selectedOpeningId) {
            selectedOpeningObj = child;
          }
        });
        if (selectedOpeningObj) {
          if (selectionHelperRef.current) sceneRef.current?.remove(selectionHelperRef.current);
          wallsGroupRef.current.updateMatrixWorld(true);
          (selectedOpeningObj as THREE.Object3D).updateWorldMatrix(true, true);
          const boxHelper = new THREE.BoxHelper(selectedOpeningObj, '#f59e0b');
          sceneRef.current?.add(boxHelper);
          selectionHelperRef.current = boxHelper;
        }
      } else {
        if (selectionHelperRef.current) {
          sceneRef.current?.remove(selectionHelperRef.current);
          selectionHelperRef.current = null;
        }
      }
    };

    syncFurniture();

    return () => {
      active = false;
    };
  }, [furniture, selectedUid, selectedOpeningId, room.openings]);

  // Sync TransformControls attachment and mode
  useEffect(() => {
    const tc = transformControlsRef.current;
    if (!tc) return;

    tc.enabled = !!gizmoEnabled;

    if (gizmoMode === 'rotate_y') {
      tc.setMode('rotate');
      tc.showX = false;
      tc.showZ = false;
      tc.showY = true;
    } else if (gizmoMode === 'rotate_full') {
      tc.setMode('rotate');
      tc.showX = true;
      tc.showY = true;
      tc.showZ = true;
    } else {
      tc.setMode('translate');
      tc.showX = true;
      tc.showY = true;
      tc.showZ = true;
    }

    const helper = tc.getHelper();
    if (helper) {
      helper.visible = !!gizmoEnabled;
    }

    if (selectedUid && gizmoEnabled) {
      const selectedObj = furnitureGroupRef.current.children.find(
        (c) => c.userData?.uid === selectedUid
      );
      if (selectedObj) {
        tc.attach(selectedObj);
      } else {
        tc.detach();
      }
    } else {
      tc.detach();
    }
  }, [selectedUid, gizmoEnabled, gizmoMode, furniture]);

  // Real-time Interactive Dragging & Repositioning System (Permanent listeners on refs)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const mouse = new THREE.Vector2();
    let isDragging = false;
    let dragObject: THREE.Object3D | null = null;
    let dragOpening: {
      id: string;
      wallSide: WallSide;
      initialWallSide: WallSide;
      initialPos: number;
      pendingWallSide: WallSide;
      pendingPos: number;
      wallGroup: THREE.Object3D;
      wallLength: number;
      grabOffsetLocalX: number;
      openingMesh: THREE.Object3D;
    } | null = null;

    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const intersection = new THREE.Vector3();
    const offset = new THREE.Vector3();

    const isOpeningSubmesh = (obj: THREE.Object3D) => {
      let p: THREE.Object3D | null = obj;
      while (p && p !== wallsGroupRef.current) {
        if (p.userData?.isOpening) return true;
        p = p.parent;
      }
      return false;
    };

    const findWallGroupFromObject = (obj: THREE.Object3D | null): THREE.Object3D | null => {
      let cur: THREE.Object3D | null = obj;
      while (cur && !cur.userData?.wallId && cur.parent && cur !== wallsGroupRef.current) {
        cur = cur.parent;
      }
      return cur?.userData?.wallId ? cur : null;
    };

    const clampOpeningPosition = (rawPos: number, wallLength: number, openingWidth = 0.9): number => {
      const margin = wallLength > 0.2
        ? Math.min(0.45, Math.max(0.06, (openingWidth / 2 + 0.02) / wallLength))
        : 0.08;
      return Math.max(margin, Math.min(1 - margin, rawPos));
    };

    const intersectRayWithWallPlane = (
      ray: THREE.Ray,
      wallGroup: THREE.Object3D,
      requireBounds: boolean
    ) => {
      const wallId = wallGroup.userData?.wallId as WallSide | undefined;
      if (!wallId) return null;

      wallGroup.updateMatrixWorld();
      const invMatrix = wallGroup.matrixWorld.clone().invert();
      const localOrigin = ray.origin.clone().applyMatrix4(invMatrix);
      const localDir = ray.direction.clone().transformDirection(invMatrix);

      if (Math.abs(localDir.z) < 1e-5) return null;
      const t = -localOrigin.z / localDir.z;
      if (t <= 0) return null;

      const hitX = localOrigin.x + t * localDir.x;
      const hitY = localOrigin.y + t * localDir.y;
      const wallLength = (wallGroup.userData.w as number | undefined) || roomRef.current.width;
      const wallHeight = (wallGroup.userData.h as number | undefined) || roomRef.current.height;

      if (requireBounds) {
        if (hitX < -wallLength / 2 || hitX > wallLength / 2 || hitY < 0 || hitY > wallHeight) {
          return null;
        }
      }

      return { t, hitX, hitY, wallGroup, wallLength, wallId };
    };

    const showOpeningGhost = (
      wallGroup: THREE.Object3D,
      targetPos: number,
      w = 0.9,
      h = 2.1,
      sill = 0
    ) => {
      if (!openingGhostGroupRef.current || !sceneRef.current) return;
      const ghost = openingGhostGroupRef.current;
      const wallLen = wallGroup.userData?.w || roomRef.current.width;
      const wallThick = wallGroup.userData?.thickness || WALL_THICKNESS;

      const localX = (targetPos - 0.5) * wallLen;
      const localY = sill;
      const localZ = 0;

      const localVec = new THREE.Vector3(localX, localY, localZ);
      const worldVec = wallGroup.localToWorld(localVec);
      // Explicitly lock ground elevation to sill height (y=0 for doors, sill for windows)
      worldVec.y = sill;

      ghost.position.copy(worldVec);
      ghost.quaternion.copy(wallGroup.getWorldQuaternion(new THREE.Quaternion()));
      ghost.scale.set(w, h, wallThick + 0.04);
      ghost.visible = true;

      const targetWallId = wallGroup.userData?.wallId;
      if (wallHoverHelperRef.current && wallHoverHelperRef.current.userData?.wallId === targetWallId) {
        wallHoverHelperRef.current.update();
      } else {
        if (wallHoverHelperRef.current) {
          sceneRef.current.remove(wallHoverHelperRef.current);
          wallHoverHelperRef.current.dispose();
          wallHoverHelperRef.current = null;
        }
        const wallBox = new THREE.BoxHelper(wallGroup, '#06b6d4');
        wallBox.userData.wallId = targetWallId;
        sceneRef.current.add(wallBox);
        wallHoverHelperRef.current = wallBox;
      }
    };

    const showFurnitureGhost = (
      posX: number,
      posY: number,
      posZ: number,
      rotY: number,
      w = 0.8,
      h = 0.85,
      d = 0.6
    ) => {
      if (!openingGhostGroupRef.current || !sceneRef.current) return;
      const ghost = openingGhostGroupRef.current;

      ghost.position.set(posX, posY, posZ);
      ghost.rotation.set(0, rotY, 0);
      ghost.scale.set(w, h, d);
      ghost.visible = true;

      if (wallHoverHelperRef.current && sceneRef.current) {
        sceneRef.current.remove(wallHoverHelperRef.current);
        wallHoverHelperRef.current.dispose();
        wallHoverHelperRef.current = null;
      }
    };

    const hideOpeningGhost = () => {
      if (openingGhostGroupRef.current) {
        openingGhostGroupRef.current.visible = false;
      }
      if (wallHoverHelperRef.current && sceneRef.current) {
        sceneRef.current.remove(wallHoverHelperRef.current);
        wallHoverHelperRef.current.dispose();
        wallHoverHelperRef.current = null;
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !cameraRef.current) return;

      // If user is actively dragging the TransformControls gizmo handles, let the gizmo handle it
      if (transformControlsRef.current?.dragging) {
        return;
      }

      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, cameraRef.current);

      // 1. Check if user clicked on a Door / Window opening
      const openingIntersects = raycaster.intersectObjects(wallsGroupRef.current.children, true);
      const openingHit = openingIntersects.find((hit) => isOpeningSubmesh(hit.object));

      if (openingHit) {
        let top: any = openingHit.object;
        while (top && !top.userData?.isOpening && top.parent) top = top.parent;
        if (top?.userData?.openingId) {
          const opId = top.userData.openingId;
          onSelectOpeningRef.current?.(opId);
          onSelectRef.current?.(null);

          const currentOp = (roomRef.current.openings || []).find((o) => o.id === opId);
          const isOpeningLocked = !!currentOp?.locked;

          // Find wall parent
          const wallGroup = findWallGroupFromObject(top.parent);

          if (wallGroup && !isOpeningLocked) {
            onDragStartRef.current?.();
            const wallLen = wallGroup.userData.w || roomRef.current.width;
            const initialPos = currentOp?.position ?? 0.5;
            const initialPlaneHit = intersectRayWithWallPlane(raycaster.ray, wallGroup, false);
            const opWidth = currentOp?.width || 0.9;
            const grabOffsetLocalX = initialPlaneHit
              ? Math.max(-opWidth, Math.min(opWidth, top.position.x - initialPlaneHit.hitX))
              : 0;

            dragOpening = {
              id: opId,
              wallSide: wallGroup.userData.wallId,
              initialWallSide: wallGroup.userData.wallId,
              initialPos,
              pendingWallSide: wallGroup.userData.wallId,
              pendingPos: initialPos,
              wallGroup,
              wallLength: wallLen,
              grabOffsetLocalX,
              openingMesh: top,
            };
            isDragging = true;
            if (controlsRef.current) controlsRef.current.enabled = false;
          }

          if (selectionHelperRef.current) sceneRef.current?.remove(selectionHelperRef.current);
          wallsGroupRef.current.updateMatrixWorld(true);
          top.updateWorldMatrix(true, true);
          const boxHelper = new THREE.BoxHelper(top, isOpeningLocked ? '#f59e0b' : '#06b6d4');
          sceneRef.current?.add(boxHelper);
          selectionHelperRef.current = boxHelper;
          return;
        }
      }

      // 2. Check if user clicked on Furniture
      const intersects = raycaster.intersectObjects(furnitureGroupRef.current.children, true);

      if (intersects.length > 0) {
        let top = intersects[0].object;
        while (top.parent && top.parent !== furnitureGroupRef.current) {
          top = top.parent;
        }

        if (top.userData?.uid) {
          onSelectRef.current?.(top.userData.uid);
          onSelectOpeningRef.current?.(null);

          // Natural direct dragging of furniture across floor/walls (only when not locked)
          if (!isObjectLockedRef.current) {
            onDragStartRef.current?.();
            dragObject = top;
            isDragging = true;
            if (controlsRef.current) controlsRef.current.enabled = false;
          }

          const objBaseY = top.userData?.spec?.by ?? top.position.y ?? 0;
          plane.set(new THREE.Vector3(0, 1, 0), -objBaseY);

          raycaster.ray.intersectPlane(plane, intersection);
          offset.copy(top.position).sub(intersection);

          // Immediately update box helper on click
          if (selectionHelperRef.current) sceneRef.current?.remove(selectionHelperRef.current);
          furnitureGroupRef.current.updateMatrixWorld(true);
          top.updateWorldMatrix(true, true);
          const boxHelper = new THREE.BoxHelper(top, '#3b82f6');
          sceneRef.current?.add(boxHelper);
          selectionHelperRef.current = boxHelper;
        }
      } else {
        // 3. Check if user clicked on a visible solid Wall directly (skipping transparent foreground walls)
        let hitAWall = false;
        if (wallsGroupRef.current) {
          const wallHit = getFirstWallIntersection(raycaster);
          const wallGroup = wallHit ? findWallGroupFromObject(wallHit.object) : null;
          if (wallHit && wallGroup) {
            hitAWall = true;
            const clickedWallId = wallGroup.userData.wallId as WallSide;
            const wallLength = wallGroup.userData.w || roomRef.current.width;
            const localHit = wallGroup.worldToLocal(wallHit.point.clone());
            const currentOp = selectedOpeningIdRef.current
              ? (roomRef.current.openings || []).find((o) => o.id === selectedOpeningIdRef.current)
              : undefined;
            const targetPos = clampOpeningPosition(
              localHit.x / wallLength + 0.5,
              wallLength,
              currentOp?.width || 0.9
            );

            if (currentOp && !currentOp.locked) {
              onDragStartRef.current?.();
              onUpdateOpeningPositionRef.current?.(currentOp.id, targetPos, clickedWallId);
            }
            onSelectWallRef.current?.(clickedWallId);
          }
        }

        if (!hitAWall) {
          onSelectRef.current?.(null);
          onSelectOpeningRef.current?.(null);
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!cameraRef.current) return;

      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerPosRef.current.copy(mouse);

      // Always update real-time raycast visual line when active
      if (showRaycastLineRef.current) {
        updateRaycastVisualLine(mouse);
      }

      if (!isDragging) return;

      const currentRoom = roomRef.current;
      const currentSnapOn = snapOnRef.current;
      const currentCollisionOn = collisionOnRef.current;

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, cameraRef.current);

      // Dragging a door / window smoothly along solid wall planes (commits to React state on pointerup)
      if (dragOpening) {
        const currentOp = (roomRef.current.openings || []).find((o) => o.id === dragOpening!.id);
        const opWidth = currentOp?.width || 0.9;
        const opHeight = currentOp?.height || 2.1;
        const opSill = currentOp?.sillHeight || 0;
        let targetWallId = dragOpening.wallSide;
        let targetWallGroup: THREE.Object3D = dragOpening.wallGroup;
        let targetPos = dragOpening.pendingPos;
        let foundHit = false;

        // 1. Intersect ray with unpierced bounded planes of all visible solid walls (zero cutout hole misses)
        if (wallsGroupRef.current) {
          let bestHit: ReturnType<typeof intersectRayWithWallPlane> = null;
          const isFourWallMode = !currentRoom.customWalls?.length;

          for (const candidateWall of wallsGroupRef.current.children) {
            if (!candidateWall.userData?.wallId) continue;
            if (isFourWallMode && isWallTransparent(candidateWall)) continue;

            const planeHit = intersectRayWithWallPlane(raycaster.ray, candidateWall, true);
            if (planeHit && (!bestHit || planeHit.t < bestHit.t)) {
              bestHit = planeHit;
            }
          }

          if (bestHit) {
            targetWallId = bestHit.wallId;
            targetWallGroup = bestHit.wallGroup;
            const offset = targetWallId === dragOpening.initialWallSide ? dragOpening.grabOffsetLocalX : 0;
            targetPos = clampOpeningPosition((bestHit.hitX + offset) / bestHit.wallLength + 0.5, bestHit.wallLength, opWidth);
            foundHit = true;
          } else {
            // 2. Keep sliding smoothly along current wall plane if cursor goes slightly above/below wall height
            const currentPlaneHit = intersectRayWithWallPlane(raycaster.ray, dragOpening.wallGroup, false);
            if (
              currentPlaneHit &&
              Math.abs(currentPlaneHit.hitX) <= currentPlaneHit.wallLength / 2 + 0.6
            ) {
              targetWallId = currentPlaneHit.wallId;
              targetWallGroup = currentPlaneHit.wallGroup;
              const offset = targetWallId === dragOpening.initialWallSide ? dragOpening.grabOffsetLocalX : 0;
              targetPos = clampOpeningPosition(
                (currentPlaneHit.hitX + offset) / currentPlaneHit.wallLength + 0.5,
                currentPlaneHit.wallLength,
                opWidth
              );
              foundHit = true;
            }
          }
        }

        if (!foundHit) {
          // 3. Fallback: Raycast to floor plane and find closest visible wall segment
          plane.set(new THREE.Vector3(0, 1, 0), 0);
          if (raycaster.ray.intersectPlane(plane, intersection)) {
            const allSegments = getRoomWallSegments(currentRoom);
            const candidateSegments = !currentRoom.customWalls?.length
              ? allSegments.filter((seg) => {
                  const wallObj = wallsGroupRef.current.children.find((c) => c.userData?.wallId === seg.id);
                  return !wallObj || !isWallTransparent(wallObj);
                })
              : allSegments;
            const closest = findClosestWallSegment(
              intersection.x,
              intersection.z,
              candidateSegments.length > 0 ? candidateSegments : allSegments
            );
            if (closest) {
              targetWallId = closest.segment.id as WallSide;
              const seg = closest.segment;
              const sx = seg.end.x - seg.start.x;
              const sz = seg.end.z - seg.start.z;
              const segLen = Math.hypot(sx, sz);
              if (segLen > 0.01) {
                const u = ((intersection.x - seg.start.x) * sx + (intersection.z - seg.start.z) * sz) / (segLen * segLen);
                const matchedWallObj = wallsGroupRef.current.children.find((c) => c.userData?.wallId === targetWallId);
                const wallLength = matchedWallObj?.userData?.w || segLen;
                targetPos = clampOpeningPosition(u, wallLength, opWidth);
                if (matchedWallObj) {
                  targetWallGroup = matchedWallObj;
                }
                foundHit = true;
              }
            }
          }
        }

        if (foundHit && targetWallGroup) {
          const wallLength = (targetWallGroup.userData?.w as number | undefined) || dragOpening.wallLength;
          dragOpening.wallGroup = targetWallGroup;
          dragOpening.wallSide = targetWallId;
          dragOpening.wallLength = wallLength;
          dragOpening.pendingWallSide = targetWallId;
          dragOpening.pendingPos = targetPos;

          // Move the 3D opening mesh directly in Three.js for 60fps responsiveness
          if (dragOpening.openingMesh.parent !== targetWallGroup) {
            targetWallGroup.add(dragOpening.openingMesh);
          }
          dragOpening.openingMesh.position.set((targetPos - 0.5) * wallLength, opSill, 0);
          dragOpening.openingMesh.updateWorldMatrix(true, true);

          showOpeningGhost(targetWallGroup, targetPos, opWidth, opHeight, opSill);
        }
        if (selectionHelperRef.current) selectionHelperRef.current.update();
        return;
      }

      if (!dragObject) return;

      // Exact trigonometric Axis-Aligned Bounding Box (AABB) for any arbitrary rotation
      const getRotatedBounds = (w: number, d: number, rotY: number) => {
        const cos = Math.abs(Math.cos(rotY));
        const sin = Math.abs(Math.sin(rotY));
        return {
          effW: w * cos + d * sin,
          effD: w * sin + d * cos,
        };
      };

      const isWallHangingItem = dragObject.userData.behavior === 'wall' || (dragObject.userData.spec?.by || 0) > 0.6;
      const itemW = (dragObject.userData.width || 0.8) * dragObject.scale.x;
      const itemH = (dragObject.userData.height || 0.8) * dragObject.scale.y;
      const itemD = (dragObject.userData.depth || 0.6) * dragObject.scale.z;
      const otherObjects = furnitureGroupRef.current.children.filter((o) => o !== dragObject);

      const checkCollision3D = (targetPos: THREE.Vector3, currentW: number, currentD: number) => {
        if (!currentCollisionOn) return false;
        const testBox = new THREE.Box3().setFromCenterAndSize(
          targetPos.clone().add(new THREE.Vector3(0, itemH / 2, 0)),
          new THREE.Vector3(Math.max(0.1, currentW - 0.04), Math.max(0.1, itemH - 0.04), Math.max(0.1, currentD - 0.04))
        );
        for (const other of otherObjects) {
          const otherY = other.position.y || 0;
          const otherH = (other.userData.height || 0.8) * other.scale.y;
          const selfY = targetPos.y;
          const vertOverlap = Math.max(selfY, otherY) < Math.min(selfY + itemH, otherY + otherH) - 0.02;
          if (!vertOverlap) continue;

          const otherBox = new THREE.Box3().setFromObject(other);
          otherBox.min.addScalar(0.02);
          otherBox.max.subScalar(0.02);
          if (testBox.intersectsBox(otherBox)) return true;
        }
        return false;
      };

      if (isWallHangingItem) {
        let targetElevation = dragObject.userData.spec?.by ?? dragObject.position.y ?? 1.5;
        let rawX = dragObject.position.x;
        let rawZ = dragObject.position.z;
        let hasHit = false;

        // 1. First priority: Direct wall hit
        const hitWallObj = getFirstWallIntersection(raycaster);
        if (hitWallObj) {
          rawX = hitWallObj.point.x;
          rawZ = hitWallObj.point.z;
          hasHit = true;
        } else {
          // 2. Fallback: Raycast to horizontal plane at elevation
          plane.set(new THREE.Vector3(0, 1, 0), -targetElevation);
          if (raycaster.ray.intersectPlane(plane, intersection)) {
            const toHit = intersection.clone().sub(cameraRef.current.position);
            if (toHit.dot(raycaster.ray.direction) > 0) {
              rawX = intersection.x + offset.x;
              rawZ = intersection.z + offset.z;
              hasHit = true;
            }
          }
        }

        if (hasHit) {
          const wallSegments = getRoomWallSegments(currentRoom);
          const closestWall = findClosestWallSegment(rawX, rawZ, wallSegments);

          if (closestWall) {
            const seg = closestWall.segment;
            const sx = seg.end.x - seg.start.x;
            const sz = seg.end.z - seg.start.z;
            const segLen = Math.hypot(sx, sz);

            if (segLen > 0.01) {
              const wallT = seg.thickness || WALL_THICKNESS;
              const cornerPadding = wallT + 0.02;

              // Project cursor onto wall axis
              let uDist = ((rawX - seg.start.x) * sx + (rawZ - seg.start.z) * sz) / segLen;
              const minUDist = itemW / 2 + cornerPadding;
              const maxUDist = segLen - (itemW / 2 + cornerPadding);

              // Magnetic snap to neighboring wall units / upper cabinets along this wall
              if (currentSnapOn) {
                const AERIAL_SNAP_THRESHOLD = 0.38;
                let bestSnapDist = Infinity;
                let snappedUDist = uDist;
                let matchedElevation = targetElevation;

                otherObjects.forEach((other) => {
                  const isOtherWallUnit = other.userData.behavior === 'wall' || (other.userData.spec?.by || 0) > 0.6;
                  if (!isOtherWallUnit) return;

                  // Project other object onto this wall segment
                  const ox = other.position.x;
                  const oz = other.position.z;
                  const otherProj = ((ox - seg.start.x) * sx + (oz - seg.start.z) * sz) / (segLen * segLen);
                  const otherCx = seg.start.x + otherProj * sx;
                  const otherCz = seg.start.z + otherProj * sz;
                  const distFromWallLine = Math.hypot(ox - otherCx, oz - otherCz);

                  // Must be along this same wall line
                  if (distFromWallLine > 0.8) return;

                  const otherUDist = otherProj * segLen;
                  const oW = (other.userData.width || 0.8) * other.scale.x;

                  // Snap Left-to-Right: dragObject left edge touches other right edge
                  const snapRightDist = Math.abs(uDist - (otherUDist + oW / 2 + itemW / 2));
                  if (snapRightDist < AERIAL_SNAP_THRESHOLD && snapRightDist < bestSnapDist) {
                    bestSnapDist = snapRightDist;
                    snappedUDist = otherUDist + oW / 2 + itemW / 2;
                    matchedElevation = other.position.y;
                  }

                  // Snap Right-to-Left: dragObject right edge touches other left edge
                  const snapLeftDist = Math.abs(uDist - (otherUDist - oW / 2 - itemW / 2));
                  if (snapLeftDist < AERIAL_SNAP_THRESHOLD && snapLeftDist < bestSnapDist) {
                    bestSnapDist = snapLeftDist;
                    snappedUDist = otherUDist - oW / 2 - itemW / 2;
                    matchedElevation = other.position.y;
                  }
                });

                if (bestSnapDist < AERIAL_SNAP_THRESHOLD) {
                  uDist = snappedUDist;
                  targetElevation = matchedElevation;
                }
              }

              // Clamp within wall length
              if (minUDist < maxUDist) {
                uDist = Math.max(minUDist, Math.min(maxUDist, uDist));
              } else {
                uDist = segLen / 2;
              }

              const normU = uDist / segLen;
              const cx = seg.start.x + normU * sx;
              const cz = seg.start.z + normU * sz;

              const targetWorldX = cx + closestWall.normal.x * (itemD / 2 + wallT / 2 + 0.003);
              const targetWorldZ = cz + closestWall.normal.z * (itemD / 2 + wallT / 2 + 0.003);
              const targetRot = closestWall.targetRotation;

              dragObject.position.set(targetWorldX, targetElevation, targetWorldZ);
              dragObject.rotation.y = targetRot;
            }
          }
        }
      } else {
        const targetBaseY = dragObject.userData.spec?.by ?? 0;
        let tx = dragObject.position.x;
        let tz = dragObject.position.z;
        let targetRot = dragObject.rotation.y;

        // Floor furniture positioning: intersects floor plane or wall surface
        plane.set(new THREE.Vector3(0, 1, 0), -targetBaseY);
        let hasHit = false;
        let rawX = tx;
        let rawZ = tz;

        if (raycaster.ray.intersectPlane(plane, intersection)) {
          // Check intersection is in front of camera
          const toHit = intersection.clone().sub(cameraRef.current.position);
          if (toHit.dot(raycaster.ray.direction) > 0) {
            rawX = intersection.x + offset.x;
            rawZ = intersection.z + offset.z;
            hasHit = true;
          }
        }

        if (!hasHit) {
          const hitWallObj = getFirstWallIntersection(raycaster);
          if (hitWallObj) {
            rawX = hitWallObj.point.x;
            rawZ = hitWallObj.point.z;
            hasHit = true;
          }
        }

        if (hasHit) {
          const wallSegments = getRoomWallSegments(currentRoom);
          const closestWall = findClosestWallSegment(rawX, rawZ, wallSegments);

          const ROT_ZONE = 1.35; // Generous zone to automatically orient towards nearest wall
          const SNAP_WALL_DISTANCE = itemD / 2 + 0.35; // Snap distance to wall surface
          tx = rawX;
          tz = rawZ;

          if (closestWall && closestWall.distanceToSurface <= ROT_ZONE) {
            targetRot = closestWall.targetRotation;

            if (currentSnapOn && closestWall.distanceToSurface <= SNAP_WALL_DISTANCE) {
              const seg = closestWall.segment;
              const sx = seg.end.x - seg.start.x;
              const sz = seg.end.z - seg.start.z;
              const segLen = Math.hypot(sx, sz);
              const wallT = seg.thickness || WALL_THICKNESS;
              const cornerPadding = wallT + 0.02;

              if (segLen > 0.01) {
                let u = ((rawX - seg.start.x) * sx + (rawZ - seg.start.z) * sz) / (segLen * segLen);
                const minU = (itemW / 2 + cornerPadding) / segLen;
                const maxU = 1 - (itemW / 2 + cornerPadding) / segLen;
                if (minU < maxU) {
                  u = Math.max(minU, Math.min(maxU, u));
                } else {
                  u = 0.5;
                }
                const cx = seg.start.x + u * sx;
                const cz = seg.start.z + u * sz;
                tx = cx + closestWall.normal.x * (itemD / 2 + wallT / 2 + 0.003);
                tz = cz + closestWall.normal.z * (itemD / 2 + wallT / 2 + 0.003);
              } else {
                tx = closestWall.closestPoint.x + closestWall.normal.x * (itemD / 2 + wallT / 2 + 0.003);
                tz = closestWall.closestPoint.z + closestWall.normal.z * (itemD / 2 + wallT / 2 + 0.003);
              }
            }
          }

          // Side-by-side snapping to neighboring floor objects
          if (currentSnapOn) {
            let { effW, effD } = getRotatedBounds(itemW, itemD, targetRot);
            otherObjects.forEach((other) => {
              const oW = (other.userData.width || 0.8) * other.scale.x;
              const oD = (other.userData.depth || 0.6) * other.scale.z;
              const { effW: oEffW, effD: oEffD } = getRotatedBounds(oW, oD, other.rotation.y);

              const sameElevation = Math.abs((dragObject?.position.y || 0) - (other.position.y || 0)) < 0.4;
              if (!sameElevation) return;

              // 1. Snapping along X
              if (Math.abs(tz - other.position.z) < SNAP_THRESHOLD + Math.abs(effD - oEffD) / 2) {
                const snapLeftToRight = Math.abs(tx - effW / 2 - (other.position.x + oEffW / 2));
                const snapRightToLeft = Math.abs(tx + effW / 2 - (other.position.x - oEffW / 2));
                if (snapLeftToRight < SNAP_THRESHOLD) {
                  tx = other.position.x + oEffW / 2 + effW / 2;
                  if (Math.abs(tz - other.position.z) < SNAP_THRESHOLD) tz = other.position.z;
                } else if (snapRightToLeft < SNAP_THRESHOLD) {
                  tx = other.position.x - oEffW / 2 - effW / 2;
                  if (Math.abs(tz - other.position.z) < SNAP_THRESHOLD) tz = other.position.z;
                }
              }

              // 2. Snapping along Z
              if (Math.abs(tx - other.position.x) < SNAP_THRESHOLD + Math.abs(effW - oEffW) / 2) {
                const snapBackToFront = Math.abs(tz - effD / 2 - (other.position.z + oEffD / 2));
                const snapFrontToBack = Math.abs(tz + effD / 2 - (other.position.z - oEffD / 2));
                if (snapBackToFront < SNAP_THRESHOLD) {
                  tz = other.position.z + oEffD / 2 + effD / 2;
                  if (Math.abs(tx - other.position.x) < SNAP_THRESHOLD) tx = other.position.x;
                } else if (snapFrontToBack < SNAP_THRESHOLD) {
                  tz = other.position.z - oEffD / 2 - effD / 2;
                  if (Math.abs(tx - other.position.x) < SNAP_THRESHOLD) tx = other.position.x;
                }
              }
            });
          }
        }

        // Exact bounding dimensions under current rotation
        let { effW, effD } = getRotatedBounds(itemW, itemD, targetRot);

        // Room clamping bounds (accounts for custom floorplan bounds with generous padding)
        let minX = -currentRoom.width / 2 + effW / 2;
        let maxX = currentRoom.width / 2 - effW / 2;
        let minZ = -currentRoom.depth / 2 + effD / 2;
        let maxZ = currentRoom.depth / 2 - effD / 2;

        if (currentRoom.customWalls && currentRoom.customWalls.length > 0) {
          const xs = currentRoom.customWalls.flatMap((w) => [w.start.x, w.end.x]);
          const zs = currentRoom.customWalls.flatMap((w) => [w.start.y, w.end.y]);
          minX = Math.min(...xs) - 4;
          maxX = Math.max(...xs) + 4;
          minZ = Math.min(...zs) - 4;
          maxZ = Math.max(...zs) + 4;
        } else if (currentRoom.customFloors && currentRoom.customFloors.length > 0) {
          const xs = currentRoom.customFloors.flatMap((f) => f.points.map((p) => p.x));
          const zs = currentRoom.customFloors.flatMap((f) => f.points.map((p) => p.y));
          minX = Math.min(...xs) - 4;
          maxX = Math.max(...xs) + 4;
          minZ = Math.min(...zs) - 4;
          maxZ = Math.max(...zs) + 4;
        }

        // Strict final boundary re-clamp after all snapping calculations
        tx = Math.max(minX, Math.min(maxX, tx));
        tz = Math.max(minZ, Math.min(maxZ, tz));

        const targetPos = new THREE.Vector3(tx, targetBaseY, tz);
        if (!checkCollision3D(targetPos, effW, effD)) {
          dragObject.position.x = tx;
          dragObject.position.z = tz;
          dragObject.position.y = targetBaseY;
          dragObject.rotation.y = targetRot;
        } else {
          dragObject.position.x = tx;
          dragObject.position.z = tz;
          dragObject.position.y = targetBaseY;
          dragObject.rotation.y = targetRot;
        }
      }

      if (selectionHelperRef.current) selectionHelperRef.current.update();
    };

    const handlePointerUp = () => {
      hideOpeningGhost();
      if (isDragging && dragOpening) {
        const moved =
          dragOpening.pendingWallSide !== dragOpening.initialWallSide ||
          Math.abs(dragOpening.pendingPos - dragOpening.initialPos) > 0.0001;
        if (moved) {
          onUpdateOpeningPositionRef.current?.(
            dragOpening.id,
            dragOpening.pendingPos,
            dragOpening.pendingWallSide
          );
        }
      }
      if (isDragging && dragObject) {
        const fixedY = dragObject.userData.spec?.by ?? (dragObject.userData.behavior === 'wall' ? dragObject.position.y : 0);
        onUpdatePositionRef.current?.(
          dragObject.userData.uid,
          dragObject.position.x,
          dragObject.position.z,
          fixedY,
          dragObject.rotation.y
        );
      }
      isDragging = false;
      dragObject = null;
      dragOpening = null;
      if (controlsRef.current) controlsRef.current.enabled = true;
    };

    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      if (!cameraRef.current || !container) return;

      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, cameraRef.current);

      const dragged = typeof window !== 'undefined' ? (window as any).__draggedCatalogItem : null;
      const currentRoom = roomRef.current;

      // 1. Dragging an Architectural Opening (Door / Window)
      if (dragged?.isOpening) {
        let hitWallGroup: any = null;
        let hitPoint: THREE.Vector3 | null = null;

        const validHit = getFirstWallIntersection(raycaster);
        if (validHit) {
          let cur: any = validHit.object;
          while (cur && !cur.userData?.wallId && cur.parent && cur.parent !== wallsGroupRef.current) {
            cur = cur.parent;
          }
          if (cur?.userData?.wallId) {
            hitWallGroup = cur;
            hitPoint = validHit.point.clone();
          }
        }

        if (!hitWallGroup) {
          plane.set(new THREE.Vector3(0, 1, 0), -(dragged.sillHeight || 0));
          if (raycaster.ray.intersectPlane(plane, intersection)) {
            const wallSegments = getRoomWallSegments(currentRoom);
            const closest = findClosestWallSegment(intersection.x, intersection.z, wallSegments);
            if (closest) {
              const matchedWallObj = wallsGroupRef.current.children.find((c) => c.userData?.wallId === closest.segment.id);
              if (matchedWallObj) {
                hitWallGroup = matchedWallObj;
                const seg = closest.segment;
                const sx = seg.end.x - seg.start.x;
                const sz = seg.end.z - seg.start.z;
                const segLen = Math.hypot(sx, sz);
                if (segLen > 0.01) {
                  const u = ((intersection.x - seg.start.x) * sx + (intersection.z - seg.start.z) * sz) / (segLen * segLen);
                  const targetPos = Math.max(0.08, Math.min(0.92, u));
                  showOpeningGhost(hitWallGroup, targetPos, dragged.width || 0.9, dragged.height || 2.1, dragged.sillHeight || 0);
                  return;
                }
              }
            }
          }
        }

        if (hitWallGroup && hitPoint) {
          const wallLength = hitWallGroup.userData.w || currentRoom.width;
          const localHit = hitWallGroup.worldToLocal(hitPoint);
          const targetPos = Math.max(0.08, Math.min(0.92, localHit.x / wallLength + 0.5));
          showOpeningGhost(hitWallGroup, targetPos, dragged.width || 0.9, dragged.height || 2.1, dragged.sillHeight || 0);
        } else {
          hideOpeningGhost();
        }
        return;
      }

      // 2. Dragging Furniture Item (e.g. balcão, armário aéreo, mesa, sofá)
      if (dragged && !dragged.isOpening) {
        const itemW = dragged.w || 0.8;
        const itemH = dragged.h || 0.85;
        const itemD = dragged.d || 0.6;
        const targetBaseY = dragged.by ?? (dragged.pr === 'wall' ? 1.5 : 0);

        if (dragged.pr === 'wall' || (dragged.by || 0) > 0.6) {
          let rawX = 0;
          let rawZ = 0;
          const validHit = getFirstWallIntersection(raycaster);
          if (validHit) {
            rawX = validHit.point.x;
            rawZ = validHit.point.z;
          } else {
            plane.set(new THREE.Vector3(0, 1, 0), -targetBaseY);
            if (raycaster.ray.intersectPlane(plane, intersection)) {
              rawX = intersection.x;
              rawZ = intersection.z;
            }
          }

          const wallSegments = getRoomWallSegments(currentRoom);
          const closestWall = findClosestWallSegment(rawX, rawZ, wallSegments);
          if (closestWall) {
            const seg = closestWall.segment;
            const sx = seg.end.x - seg.start.x;
            const sz = seg.end.z - seg.start.z;
            const segLen = Math.hypot(sx, sz);
            const wallT = seg.thickness || WALL_THICKNESS;
            const cornerPadding = wallT + 0.02;

            let uDist = ((rawX - seg.start.x) * sx + (rawZ - seg.start.z) * sz) / segLen;
            const minUDist = itemW / 2 + cornerPadding;
            const maxUDist = segLen - (itemW / 2 + cornerPadding);

            if (minUDist < maxUDist) {
              uDist = Math.max(minUDist, Math.min(maxUDist, uDist));
            } else {
              uDist = segLen / 2;
            }

            const normU = uDist / segLen;
            const cx = seg.start.x + normU * sx;
            const cz = seg.start.z + normU * sz;

            const targetWorldX = cx + closestWall.normal.x * (itemD / 2 + wallT / 2 + 0.003);
            const targetWorldZ = cz + closestWall.normal.z * (itemD / 2 + wallT / 2 + 0.003);
            const targetRot = closestWall.targetRotation;

            showFurnitureGhost(targetWorldX, targetBaseY, targetWorldZ, targetRot, itemW, itemH, itemD);
            return;
          }
        } else {
          // Floor Furniture
          plane.set(new THREE.Vector3(0, 1, 0), -targetBaseY);
          let rawX = 0;
          let rawZ = 0;
          if (raycaster.ray.intersectPlane(plane, intersection)) {
            rawX = intersection.x;
            rawZ = intersection.z;
          }

          const wallSegments = getRoomWallSegments(currentRoom);
          const closestWall = findClosestWallSegment(rawX, rawZ, wallSegments);
          let tx = rawX;
          let tz = rawZ;
          let targetRot = 0;

          if (closestWall) {
            const ROT_ZONE = 1.35;
            const SNAP_WALL_DISTANCE = itemD / 2 + 0.35;
            if (closestWall.distanceToSurface < SNAP_WALL_DISTANCE) {
              const wallT = closestWall.segment.thickness || WALL_THICKNESS;
              tx = closestWall.closestPoint.x + closestWall.normal.x * (itemD / 2 + wallT / 2 + 0.002);
              tz = closestWall.closestPoint.z + closestWall.normal.z * (itemD / 2 + wallT / 2 + 0.002);
              targetRot = closestWall.targetRotation;
            } else if (closestWall.distanceToSurface < ROT_ZONE) {
              targetRot = closestWall.targetRotation;
            }
          }

          showFurnitureGhost(tx, targetBaseY, tz, targetRot, itemW, itemH, itemD);
          return;
        }
      }

      hideOpeningGhost();
    };

    const handleDragLeave = () => {
      hideOpeningGhost();
    };

    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      hideOpeningGhost();
      if (typeof window !== 'undefined') {
        (window as any).__draggedCatalogItem = null;
      }
      if (!cameraRef.current) return;

      const raw = e.dataTransfer?.getData('application/json');
      if (!raw) return;
      const parsed = JSON.parse(raw);

      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, cameraRef.current);

      const currentRoom = roomRef.current;
      const currentSnapOn = snapOnRef.current;

      // 1. Handle Door / Window Opening Drop
      if (parsed.isOpening) {
        let targetWallSide: WallSide = 'back';
        let targetPos = 0.5;

        let hitWallGroup: any = null;
        let hitPoint: THREE.Vector3 | null = null;

        const validHit = getFirstWallIntersection(raycaster);
        if (validHit) {
          let cur: any = validHit.object;
          while (cur && !cur.userData?.wallId && cur.parent && cur.parent !== wallsGroupRef.current) {
            cur = cur.parent;
          }
          if (cur?.userData?.wallId) {
            hitWallGroup = cur;
            hitPoint = validHit.point.clone();
          }
        }

        if (hitWallGroup && hitPoint) {
          targetWallSide = hitWallGroup.userData.wallId;
          const wallLength = hitWallGroup.userData.w || currentRoom.width;
          const localHit = hitWallGroup.worldToLocal(hitPoint);
          targetPos = Math.max(0.08, Math.min(0.92, localHit.x / wallLength + 0.5));
        } else {
          const elevation = -(parsed.sillHeight || 0);
          plane.set(new THREE.Vector3(0, 1, 0), elevation);
          if (raycaster.ray.intersectPlane(plane, intersection)) {
            const wallSegments = getRoomWallSegments(currentRoom);
            const closest = findClosestWallSegment(intersection.x, intersection.z, wallSegments);
            if (closest) {
              targetWallSide = closest.segment.id as WallSide;
              const seg = closest.segment;
              const sx = seg.end.x - seg.start.x;
              const sz = seg.end.z - seg.start.z;
              const segLen = Math.hypot(sx, sz);
              if (segLen > 0.01) {
                const u = ((intersection.x - seg.start.x) * sx + (intersection.z - seg.start.z) * sz) / (segLen * segLen);
                targetPos = Math.max(0.08, Math.min(0.92, u));
              }
            }
          }
        }

        onDropOpeningRef.current?.(parsed, targetWallSide, targetPos);
        return;
      }

      // 2. Handle Furniture Drop
      if (!onDropFurnitureRef.current) return;
      const spec = parsed as FurnitureSpec;
      const itemW = spec.w || 0.8;
      const itemH = spec.h || 0.85;
      const itemD = spec.d || 0.6;
      const targetBaseY = spec.by ?? (spec.pr === 'wall' ? 1.5 : 0);

      if (spec.pr === 'wall' || (spec.by || 0) > 0.6) {
        let rawX = 0;
        let rawZ = 0;
        const validHit = getFirstWallIntersection(raycaster);

        if (validHit) {
          rawX = validHit.point.x;
          rawZ = validHit.point.z;
        } else if (raycaster.ray.intersectPlane(plane, intersection)) {
          rawX = intersection.x;
          rawZ = intersection.z;
        }

        const wallSegments = getRoomWallSegments(currentRoom);
        const closestWall = findClosestWallSegment(rawX, rawZ, wallSegments);

        if (closestWall) {
          const seg = closestWall.segment;
          const sx = seg.end.x - seg.start.x;
          const sz = seg.end.z - seg.start.z;
          const segLen = Math.hypot(sx, sz);
          const wallT = seg.thickness || WALL_THICKNESS;
          const cornerPadding = wallT + 0.02;

          let uDist = ((rawX - seg.start.x) * sx + (rawZ - seg.start.z) * sz) / segLen;
          const minUDist = itemW / 2 + cornerPadding;
          const maxUDist = segLen - (itemW / 2 + cornerPadding);

          if (currentSnapOn) {
            const AERIAL_SNAP_THRESHOLD = 0.38;
            furnitureGroupRef.current.children.forEach((other) => {
              const isOtherWallUnit = other.userData.behavior === 'wall' || (other.userData.spec?.by || 0) > 0.6;
              if (!isOtherWallUnit) return;

              const ox = other.position.x;
              const oz = other.position.z;
              const otherProj = ((ox - seg.start.x) * sx + (oz - seg.start.z) * sz) / (segLen * segLen);
              const otherUDist = otherProj * segLen;
              const oW = (other.userData.width || 0.8) * other.scale.x;

              const snapRightDist = Math.abs(uDist - (otherUDist + oW / 2 + itemW / 2));
              if (snapRightDist < AERIAL_SNAP_THRESHOLD) {
                uDist = otherUDist + oW / 2 + itemW / 2;
              }
              const snapLeftDist = Math.abs(uDist - (otherUDist - oW / 2 - itemW / 2));
              if (snapLeftDist < AERIAL_SNAP_THRESHOLD) {
                uDist = otherUDist - oW / 2 - itemW / 2;
              }
            });
          }

          if (minUDist < maxUDist) {
            uDist = Math.max(minUDist, Math.min(maxUDist, uDist));
          } else {
            uDist = segLen / 2;
          }

          const normU = uDist / segLen;
          const cx = seg.start.x + normU * sx;
          const cz = seg.start.z + normU * sz;

          const targetWorldX = cx + closestWall.normal.x * (itemD / 2 + wallT / 2 + 0.003);
          const targetWorldZ = cz + closestWall.normal.z * (itemD / 2 + wallT / 2 + 0.003);
          const targetRot = closestWall.targetRotation;

          onDropFurnitureRef.current?.(spec, {
            x: targetWorldX,
            z: targetWorldZ,
            by: targetBaseY,
            rot: targetRot,
          });
        }
      } else {
        plane.set(new THREE.Vector3(0, 1, 0), -targetBaseY);
        let rawX = 0;
        let rawZ = 0;
        if (raycaster.ray.intersectPlane(plane, intersection)) {
          rawX = intersection.x;
          rawZ = intersection.z;
        }

        const wallSegments = getRoomWallSegments(currentRoom);
        const closestWall = findClosestWallSegment(rawX, rawZ, wallSegments);
        let tx = rawX;
        let tz = rawZ;
        let targetRot = 0;

        if (closestWall) {
          const ROT_ZONE = 1.35;
          const SNAP_WALL_DISTANCE = itemD / 2 + 0.35;
          if (closestWall.distanceToSurface < SNAP_WALL_DISTANCE) {
            const wallT = closestWall.segment.thickness || WALL_THICKNESS;
            tx = closestWall.closestPoint.x + closestWall.normal.x * (itemD / 2 + wallT / 2 + 0.002);
            tz = closestWall.closestPoint.z + closestWall.normal.z * (itemD / 2 + wallT / 2 + 0.002);
            targetRot = closestWall.targetRotation;
          } else if (closestWall.distanceToSurface < ROT_ZONE) {
            targetRot = closestWall.targetRotation;
          }
        }

        onDropFurnitureRef.current?.(spec, {
          x: tx,
          z: tz,
          by: targetBaseY,
          rot: targetRot,
        });
      }
    };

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

      // Toggle Raycast Visual Line: Ctrl+Shift+L or Cmd+Shift+L
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (onToggleRaycastLineRef.current) {
          onToggleRaycastLineRef.current();
        } else {
          showRaycastLineRef.current = !showRaycastLineRef.current;
          if (raycastHelperGroupRef.current) {
            raycastHelperGroupRef.current.visible = showRaycastLineRef.current;
          }
          if (showRaycastLineRef.current) {
            updateRaycastVisualLine(pointerPosRef.current);
          }
        }
      }
    };

    container.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    container.addEventListener('dragover', handleDragOver);
    container.addEventListener('dragleave', handleDragLeave);
    container.addEventListener('drop', handleDrop);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      container.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      container.removeEventListener('dragover', handleDragOver);
      container.removeEventListener('dragleave', handleDragLeave);
      container.removeEventListener('drop', handleDrop);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <div ref={containerRef} className="w-full h-full relative select-none overflow-hidden">
      {/* 2D Shoppable Product Hotspots Overlay */}
      {showProductPins && (
        <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
          {furniture
            .filter(
              (item) =>
                item.product &&
                item.product.stores &&
                item.product.stores.length > 0 &&
                item.product.showPin !== false
            )
            .map((item) => {
              const product = item.product!;
              const primaryStore = product.stores[0];
              const isSelected = selectedUid === item.uid;

              return (
                <div
                  key={item.uid}
                  data-product-pin-uid={item.uid}
                  className="absolute top-0 left-0 transition-opacity duration-150 pointer-events-auto"
                  style={{ opacity: 0 }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(item.uid);
                      if (onOpenCart) onOpenCart(item.uid);
                    }}
                    className={`group relative w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md shadow-2xl transition-all duration-300 cursor-pointer ${isSelected
                        ? 'bg-emerald-500 text-white shadow-emerald-500/60 ring-2 ring-white scale-110'
                        : 'bg-zinc-900/90 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-400/50 hover:border-emerald-300 shadow-black/90 hover:scale-110'
                      }`}
                    title={`${product.title || item.name} • Clique para ver no Carrinho`}
                  >
                    {/* Pulsing Radar Ring */}
                    <span className="absolute inset-0 rounded-full bg-emerald-400/30 animate-ping pointer-events-none" />

                    {/* Center Icon */}
                    <ShoppingCart className="w-4 h-4 transition-transform group-hover:scale-110" />
                  </button>
                </div>
              );
            })}
        </div>
      )}

      {/* 2D Architectural Openings (Doors & Windows) Movement Lock/Unlock Overlay */}
      {room.openings && room.openings.length > 0 && (
        <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
          {room.openings.map((opening) => {
            const isLocked = !!opening.locked;
            const isSelected = selectedOpeningId === opening.id;

            return (
              <div
                key={opening.id}
                data-opening-lock-id={opening.id}
                className="absolute top-0 left-0 transition-opacity duration-150 pointer-events-auto"
                style={{ opacity: 0 }}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (onSelectOpeningRef.current) onSelectOpeningRef.current(opening.id);
                    if (onSelectRef.current) onSelectRef.current(null);
                    if (onToggleLockOpeningRef.current) {
                      onToggleLockOpeningRef.current(opening.id);
                    }
                  }}
                  className={`group relative flex items-center justify-center rounded-full backdrop-blur-md shadow-2xl transition-all duration-300 cursor-pointer ${
                    isLocked
                      ? 'w-8 h-8 bg-amber-500/90 hover:bg-amber-600 text-white shadow-amber-500/50 border border-amber-300/80 ring-2 ring-amber-400/40 hover:scale-110'
                      : 'w-8 h-8 bg-zinc-900/90 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/50 hover:border-emerald-400 shadow-black/90 hover:scale-110'
                  } ${isSelected ? 'ring-2 ring-white scale-110 shadow-lg' : ''}`}
                  title={`${opening.name} • ${
                    isLocked
                      ? 'Vão Bloqueado (Clique para destravar e mover)'
                      : 'Vão Livre (Clique para travar movimentação no 3D)'
                  }`}
                >
                  {/* Pulsing Radar Ring */}
                  <span
                    className={`absolute inset-0 rounded-full animate-ping pointer-events-none opacity-40 ${
                      isLocked ? 'bg-amber-400/20' : 'bg-emerald-400/20'
                    }`}
                  />

                  {/* Center Padlock Icon */}
                  {isLocked ? (
                    <Lock className="w-3.5 h-3.5 transition-transform group-hover:scale-110 drop-shadow" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 transition-transform group-hover:scale-110 drop-shadow" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
