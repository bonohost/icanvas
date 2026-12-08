export type MaterialType = 'fabric' | 'leather' | 'wood' | 'metal' | 'ceramic' | 'gltf';

export interface ProductStoreLink {
  store: 'Magazine Luiza' | 'Amazon' | 'Shopee' | 'Mercado Livre' | string;
  price: number;
  url: string;
  originalPrice?: number;
  installments?: string;
  storeLogoUrl?: string;
}

export interface ProductMetadata {
  id?: string;
  title: string;
  imageUrl?: string;
  brand?: string;
  category?: string;
  description?: string;
  showPin?: boolean; // Default is true if product is set
  stores: ProductStoreLink[];
}

export interface FurnitureSpec {
  id: string;
  name: string;
  w: number;
  d: number;
  h: number;
  by?: number; // Base Y (elevation from floor in meters)
  pr: 'up' | 'fr' | 'mt' | 'ce' | 'wall' | 'base'; // wall = wall unit, base = counter/floor base
  modelUrl?: string; // Optional GLB / GLTF model URL
  product?: ProductMetadata; // Optional e-commerce / affiliate metadata
  dm: {
    t: MaterialType;
    c: string;
  };
}

export interface FurnitureInstance extends FurnitureSpec {
  uid: number;
  rot: number;
  scl: number;
  x: number;
  z: number;
  by: number; // dynamically updated elevation
}

export interface CatalogCategory {
  id: string;
  label: string;
  icon: string;
  items: FurnitureSpec[];
}

export type WallSide = 'back' | 'front' | 'left' | 'right' | string;

export type WallOpeningType =
  | 'door-hinged'
  | 'door-sliding'
  | 'door-opening'
  | 'door-glass'
  | 'window-standard'
  | 'window-large'
  | 'window-sliding'
  | 'window-high';

export type GlassType = 'clear' | 'smoke' | 'frosted' | 'mirror' | 'bronze' | 'green';
export type WindowMullionStyle = 'standard' | 'panoramic' | 'colonial' | 'industrial';

export interface WallOpening {
  id: string;
  wallSide: WallSide;
  type: WallOpeningType;
  name: string;
  position: number; // 0.0 to 1.0 (normalized position along the wall)
  width: number; // meters
  height: number; // meters
  sillHeight: number; // meters (0 for doors)
  frameColor?: string; // hex
  frameMaterial?: 'metal' | 'wood' | 'pvc';
  glassType?: GlassType;
  glassColor?: string;
  glassOpacity?: number; // 0.05 to 1.0
  glassRoughness?: number; // 0.0 to 1.0
  mullionStyle?: WindowMullionStyle;
  leafOpenRatio?: number; // 0.0 to 1.0
  locked?: boolean; // When true, prevents dragging or accidental moving in 3D scene
}

export interface WallSettings {
  color: string;
  textureUrl?: string;
  tileX: number;
  tileY: number;
  roughness?: number;
  metalness?: number;
}

export interface AreaLightSettings {
  enabled: boolean;
  intensity: number; // 0.0 to 5.0
  width: number; // meters (e.g. 2.0)
  height: number; // meters (e.g. 1.5)
  color: string; // hex
  posY?: number; // meters
  showHelper: boolean; // toggle visible rectangular helper frame
}

export type EnvironmentPreset =
  | 'dark_studio'
  | 'clean_studio'
  | 'daylight'
  | 'hdr_144'
  | 'hdr_185';

export interface HdrSettings {
  hdrUrl?: string;
  intensity?: number; // 0.1 to 3.0
  rotation?: number; // 0 to 360 degrees
  showBackground?: boolean; // Show 360 HDR panorama as background
  backgroundBlur?: number; // 0.0 to 1.0 depth-of-field blur
  disableManualLights?: boolean; // 100% pure HDR IBL without artificial directional lights
}

export interface BackgroundFloorPlanConfig {
  url: string;
  visible: boolean;
  opacity: number; // 0.1 to 1.0 (default 0.65)
  x: number; // center position X in meters (default 0)
  y: number; // center position Y in meters (default 0)
  width: number; // real-world width in meters (default 10.0m)
  rotation: number; // in degrees (0, 90, 180, 270)
  cropLeft: number; // 0 to 50 %
  cropRight: number; // 0 to 50 %
  cropTop: number; // 0 to 50 %
  cropBottom: number; // 0 to 50 %
  lock: boolean;
}

export interface RoomSettings {
  width: number;
  depth: number;
  height: number;
  floorColor: string;
  floorTextureUrl?: string;
  floorTileX: number;
  floorTileY: number;
  floorRoughness?: number;
  floorMetalness?: number;
  walls: {
    back: WallSettings;
    front: WallSettings;
    left: WallSettings;
    right: WallSettings;
  };
  openings?: WallOpening[];
  lightIntensity: number;
  reflectionOpacity: number;
  areaLight?: AreaLightSettings;
  environmentPreset?: EnvironmentPreset;
  exposure?: number;
  hdrSettings?: HdrSettings;
  floorplan2d?: Floorplan2DData;
  customWalls?: CustomWall[];
  customFloors?: CustomFloor[];
  showBaseFloor?: boolean;
  backgroundFloorPlan?: BackgroundFloorPlanConfig;
  spots?: RoomSpotPin[];
}

export interface RoomSpotPin {
  id: string;
  name: string;
  x: number; // in meters (2D world)
  y: number; // in meters (2D world / 3D Z)
  height?: number; // in meters (default 1.6m eye level)
  yaw?: number;
  pitch?: number;
  roomName?: string;
  color?: string;
}

export interface CustomWall {
  id: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
  thickness?: number;
  height?: number;
}

export interface CustomFloor {
  id: string;
  points: Array<{ x: number; y: number }>;
  area?: number;
  name?: string;
  color?: string;
  material?: string;
  textureUrl?: string;
  roughness?: number;
  metalness?: number;
  tileX?: number;
  tileY?: number;
}

export interface Floorplan2DCorner {
  id: string;
  x: number; // cm
  y: number; // cm
}

export interface Floorplan2DOpening {
  id: string;
  wallId: string;
  type: WallOpeningType;
  name: string;
  position: number; // 0..1 along the wall
  width: number; // cm
  height: number; // cm
  sillHeight: number; // cm
}

export interface Floorplan2DWall {
  id: string;
  corner1Id: string;
  corner2Id: string;
  thickness: number; // cm (e.g. 15cm)
  side?: WallSide;
}

export interface Floorplan2DData {
  corners: Floorplan2DCorner[];
  walls: Floorplan2DWall[];
  openings: Floorplan2DOpening[];
  ceilingHeight: number; // cm (e.g. 260cm)
  roomName?: string;
}

export interface CameraSettingsData {
  id?: string;
  x: number;
  y: number;
  z: number;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  fov?: number;
}

export interface StudioProject {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  thumbnailUrl?: string;
  room: RoomSettings;
  furniture: FurnitureInstance[];
  floorplan2d?: Floorplan2DData;
  cameraSettings?: CameraSettingsData;
}


