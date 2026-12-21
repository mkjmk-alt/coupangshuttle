export interface ShuttleStop {
  Name: string;
  Time: string;
  Address: string;
  Latitude?: string | number;
  Longitude?: string | number;
  Remarks?: string;
  Info?: string;
  [key: string]: unknown;
}

export interface CenterCard {
  code?: string;
  center?: {
    name?: string;
    address?: string;
    lat?: string | number;
    lng?: string | number;
  };
  shifts?: Record<string, Record<string, ShuttleStop[]>>;
}

export type ShuttleIndex = {
  version: string;
  centers: Record<string, CenterCard>;
};

export type SavedRoute = {
  id: string;
  centerCode: string;
  centerName: string;
  shift: string;
  route: string;
  savedAt: string;
  seenId?: string;
  alertAfter?: string;
  alertSince?: string;
  deviceAlert?: boolean;
};

export type TabId = 'map' | 'stops' | 'saved' | 'more';

export type LocationPoint = { latitude: number; longitude: number };

export type NearbyStop = ShuttleStop & {
  distanceMeters: number;
  sourceIndex: number;
};

export type Selection = Pick<SavedRoute, 'centerCode' | 'shift' | 'route'>;
export type DisplayStop = ShuttleStop & {
  timeNeedsCheck?: boolean;
  sourceDeparture?: string;
  Shift?: string;
  'Route Name'?: string;
  Order?: number;
  compare?: SavedRoute;
  color?: string;
};
