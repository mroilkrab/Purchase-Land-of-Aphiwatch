import type { LandPlot } from '../types/land';

export const REALTIME_SYNC_CHANNEL = 'land_portfolio_realtime_sync_v1';
export const REALTIME_SYNC_EVENT = 'land-portfolio-realtime-sync';

export type RealtimeSyncScope = 'plots' | 'settings' | 'all';

const TAB_INSTANCE_ID =
  typeof window !== 'undefined'
    ? `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    : 'server';

let sharedBroadcastChannel: BroadcastChannel | null = null;

const getBroadcastChannel = (): BroadcastChannel | null => {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!sharedBroadcastChannel) {
    try {
      sharedBroadcastChannel = new BroadcastChannel(REALTIME_SYNC_CHANNEL);
    } catch {
      return null;
    }
  }
  return sharedBroadcastChannel;
};

/**
 * Broadcasts portfolio/settings mutations to other tabs and same-tab listeners in real time.
 */
export const broadcastPortfolioSync = (scope: RealtimeSyncScope) => {
  if (typeof window === 'undefined') return;
  const payload = {
    scope,
    senderId: TAB_INSTANCE_ID,
    timestamp: Date.now(),
  };

  const bc = getBroadcastChannel();
  if (bc) {
    try {
      bc.postMessage(payload);
    } catch {
      // Ignore closed channel errors
    }
  }

  try {
    window.dispatchEvent(new CustomEvent(REALTIME_SYNC_EVENT, { detail: payload }));
  } catch {
    // Ignore CustomEvent issues
  }
};

/**
 * Subscribes to cross-tab BroadcastChannel, localStorage 'storage' events, and same-tab sync events.
 */
export const subscribeRealtimeSync = (
  onSync: (scope: RealtimeSyncScope) => void
): (() => void) => {
  if (typeof window === 'undefined') return () => {};

  const handleBroadcast = (event: MessageEvent) => {
    const data = event.data;
    if (!data || data.senderId === TAB_INSTANCE_ID) return;
    if (data.scope === 'plots' || data.scope === 'settings' || data.scope === 'all') {
      onSync(data.scope);
    }
  };

  const handleStorage = (event: StorageEvent) => {
    if (event.key === 'land_portfolio_plots_v2') {
      onSync('plots');
    } else if (event.key === 'land_portfolio_settings_v2') {
      onSync('settings');
    } else if (event.key === null) {
      onSync('all');
    }
  };

  const handleCustomEvent = (event: Event) => {
    const customEvent = event as CustomEvent<{ scope?: RealtimeSyncScope; senderId?: string }>;
    const detail = customEvent.detail;
    if (!detail || detail.senderId === TAB_INSTANCE_ID) return;
    if (detail.scope) {
      onSync(detail.scope);
    }
  };

  const bc = getBroadcastChannel();
  bc?.addEventListener('message', handleBroadcast);
  window.addEventListener('storage', handleStorage);
  window.addEventListener(REALTIME_SYNC_EVENT, handleCustomEvent);

  return () => {
    bc?.removeEventListener('message', handleBroadcast);
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(REALTIME_SYNC_EVENT, handleCustomEvent);
  };
};

const isValidCoord = (lat: number, lng: number) =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= -90 &&
  lat <= 90 &&
  lng >= -180 &&
  lng <= 180 &&
  !(lat === 0 && lng === 0);

/**
 * Converts DMS coordinates (e.g. 15°41'00.6"N 100°13'42.6"E) into decimal degrees.
 */
const parseDmsPair = (input: string): { lat: number; lng: number } | null => {
  const dmsRegex =
    /(\d{1,3})\s*[°º]\s*(\d{1,2})\s*[′']\s*(\d{1,2}(?:\.\d+)?)\s*[″"]?\s*([NS])\s*[,\s]+(\d{1,3})\s*[°º]\s*(\d{1,2})\s*[′']\s*(\d{1,2}(?:\.\d+)?)\s*[″"]?\s*([EW])/i;
  const m = input.match(dmsRegex);
  if (!m) return null;

  const latDeg = parseFloat(m[1]) + parseFloat(m[2]) / 60 + parseFloat(m[3]) / 3600;
  const lngDeg = parseFloat(m[5]) + parseFloat(m[6]) / 60 + parseFloat(m[7]) / 3600;
  const lat = m[4].toUpperCase() === 'S' ? -latDeg : latDeg;
  const lng = m[8].toUpperCase() === 'W' ? -lngDeg : lngDeg;

  return isValidCoord(lat, lng) ? { lat, lng } : null;
};

/**
 * Extracts latitude/longitude from Google Maps URLs or plain "lat, lng" / DMS strings.
 * Supports:
 * - !3d15.6835!4d100.2285 and !2d100.2285!3d15.6835 / !4d100.2285!3d15.6835
 * - @15.6835,100.2285
 * - ?q= / &ll= / ?daddr= / &saddr= / &center= / &destination= / &query= (including %2C)
 * - /maps/search/15.6835,100.2285 or /maps/place/15.6835,100.2285
 * - DMS "15°41'00.6\"N 100°13'42.6\"E"
 * - Plain "15.6835, 100.2285" or "15.6835 100.2285"
 */
export const parseCoordinatesFromInput = (
  input?: string | null
): { lat: number; lng: number } | null => {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  const normalized = trimmed.replace(/%2C/gi, ',').replace(/%40/gi, '@');

  // 1. Google Maps exact pin data param (!3dLAT!4dLNG)
  const dataMatch = normalized.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (dataMatch) {
    const lat = parseFloat(dataMatch[1]);
    const lng = parseFloat(dataMatch[2]);
    if (isValidCoord(lat, lng)) return { lat, lng };
  }

  // 1b. Alternate order (!2dLNG!3dLAT or !4dLNG!3dLAT)
  const altDataMatch = normalized.match(/!(?:2|4)d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/);
  if (altDataMatch) {
    const lng = parseFloat(altDataMatch[1]);
    const lat = parseFloat(altDataMatch[2]);
    if (isValidCoord(lat, lng)) return { lat, lng };
  }

  // 2. @lat,lng in URL path
  const atMatch = normalized.match(/@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = parseFloat(atMatch[1]);
    const lng = parseFloat(atMatch[2]);
    if (isValidCoord(lat, lng)) return { lat, lng };
  }

  // 3. Query parameter q= / ll= / daddr= / center= / destination= / sll= / query=
  const queryMatch = normalized.match(
    /[?&](?:q|ll|daddr|saddr|center|sll|destination|origin|viewpoint|query)=(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i
  );
  if (queryMatch) {
    const lat = parseFloat(queryMatch[1]);
    const lng = parseFloat(queryMatch[2]);
    if (isValidCoord(lat, lng)) return { lat, lng };
  }

  // 4. /maps/search/lat,lng or /maps/place/lat,lng
  const pathCoordMatch = normalized.match(
    /\/maps\/(?:search|place)\/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i
  );
  if (pathCoordMatch) {
    const lat = parseFloat(pathCoordMatch[1]);
    const lng = parseFloat(pathCoordMatch[2]);
    if (isValidCoord(lat, lng)) return { lat, lng };
  }

  // 5. DMS format "15°41'00.6\"N 100°13'42.6\"E"
  const dms = parseDmsPair(normalized);
  if (dms) return dms;

  // 6. Plain coordinate pair "15.6835, 100.2285" or "15.6835 100.2285"
  const plainMatch = normalized.match(
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/
  );
  if (plainMatch) {
    const lat = parseFloat(plainMatch[1]);
    const lng = parseFloat(plainMatch[2]);
    if (isValidCoord(lat, lng)) return { lat, lng };
  }

  return null;
};

/**
 * Checks whether the given string looks like a Google Maps link that may require server-side redirect expansion.
 */
export const isShortGoogleMapsUrl = (input?: string | null): boolean => {
  if (!input) return false;
  const trimmed = input.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    return (
      host === 'maps.app.goo.gl' ||
      (host === 'goo.gl' && u.pathname.startsWith('/maps')) ||
      host === 'g.page' ||
      ((host.includes('google.com') || host.includes('google.co.th')) &&
        u.pathname.startsWith('/maps') &&
        !parseCoordinatesFromInput(trimmed))
    );
  } catch {
    return false;
  }
};

/**
 * Resolves coordinates from any Google Maps URL or coordinate string,
 * expanding short links (maps.app.goo.gl / goo.gl/maps) automatically via /api/resolve-maps-url.
 */
export const resolveGoogleMapsInput = async (
  input?: string | null
): Promise<{
  lat: number;
  lng: number;
  resolvedUrl?: string;
  source: 'direct' | 'expanded';
} | null> => {
  const direct = parseCoordinatesFromInput(input);
  if (direct) {
    return {
      lat: Number(direct.lat.toFixed(6)),
      lng: Number(direct.lng.toFixed(6)),
      source: 'direct',
    };
  }

  if (!input || !isShortGoogleMapsUrl(input)) {
    return null;
  }

  try {
    const res = await fetch(
      `/api/resolve-maps-url?url=${encodeURIComponent(input.trim())}`,
      { method: 'GET', cache: 'no-store' }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (
      data?.success &&
      typeof data.lat === 'number' &&
      typeof data.lng === 'number' &&
      isValidCoord(data.lat, data.lng)
    ) {
      return {
        lat: Number(data.lat.toFixed(6)),
        lng: Number(data.lng.toFixed(6)),
        resolvedUrl: typeof data.resolvedUrl === 'string' ? data.resolvedUrl : undefined,
        source: 'expanded',
      };
    }
  } catch {
    // Graceful fallback when offline or blocked
  }

  return null;
};

/**
 * Generates a direct clickable Google Maps link from lat/lng.
 */
export const buildGoogleMapsUrl = (lat: number, lng: number): string => {
  return `https://www.google.com/maps?q=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
};

/**
 * Automatically populates missing latitude/longitude (or mapsUrl) on a plot and its sub-parcels
 * whenever a parseable Google Maps link or coordinate string is already present.
 */
export const hydratePlotCoordinates = (plot: LandPlot): LandPlot => {
  let changed = false;

  let nextSubParcels = plot.subParcels;
  if (Array.isArray(plot.subParcels) && plot.subParcels.length > 0) {
    let subChanged = false;
    const mappedSubs = plot.subParcels.map((sp) => {
      const hasValidSubCoords =
        typeof sp.latitude === 'number' &&
        typeof sp.longitude === 'number' &&
        !isNaN(sp.latitude) &&
        !isNaN(sp.longitude);

      if (!hasValidSubCoords && sp.mapsUrl) {
        const parsed = parseCoordinatesFromInput(sp.mapsUrl);
        if (parsed) {
          subChanged = true;
          return {
            ...sp,
            latitude: Number(parsed.lat.toFixed(6)),
            longitude: Number(parsed.lng.toFixed(6)),
          };
        }
      } else if (hasValidSubCoords && !sp.mapsUrl?.trim()) {
        subChanged = true;
        return {
          ...sp,
          mapsUrl: buildGoogleMapsUrl(Number(sp.latitude), Number(sp.longitude)),
        };
      }
      return sp;
    });

    if (subChanged) {
      nextSubParcels = mappedSubs;
      changed = true;
    }
  }

  const hasValidMainCoords =
    typeof plot.latitude === 'number' &&
    typeof plot.longitude === 'number' &&
    !isNaN(plot.latitude) &&
    !isNaN(plot.longitude);

  let nextLat = plot.latitude;
  let nextLng = plot.longitude;
  let nextMapsUrl = plot.mapsUrl;

  if (!hasValidMainCoords) {
    if (plot.mapsUrl) {
      const parsed = parseCoordinatesFromInput(plot.mapsUrl);
      if (parsed) {
        nextLat = Number(parsed.lat.toFixed(6));
        nextLng = Number(parsed.lng.toFixed(6));
        changed = true;
      }
    }

    if ((nextLat === undefined || nextLng === undefined) && nextSubParcels?.length) {
      const pinnedSub = nextSubParcels.find(
        (sp) =>
          typeof sp.latitude === 'number' &&
          typeof sp.longitude === 'number' &&
          !isNaN(sp.latitude) &&
          !isNaN(sp.longitude)
      );
      if (pinnedSub) {
        nextLat = pinnedSub.latitude;
        nextLng = pinnedSub.longitude;
        if (!nextMapsUrl?.trim() && pinnedSub.mapsUrl) {
          nextMapsUrl = pinnedSub.mapsUrl;
        }
        changed = true;
      }
    }
  } else if (!plot.mapsUrl?.trim()) {
    nextMapsUrl = buildGoogleMapsUrl(Number(plot.latitude), Number(plot.longitude));
    changed = true;
  }

  if (!changed) return plot;
  return {
    ...plot,
    latitude: nextLat,
    longitude: nextLng,
    mapsUrl: nextMapsUrl,
    subParcels: nextSubParcels,
  };
};

const PROVINCE_COORDS_MAP: Array<[string[], [number, number]]> = [
  [['นครสวรรค์'], [15.693, 100.1225]],
  [['กรุงเทพ', 'กทม', 'bangkok'], [13.7563, 100.5018]],
  [['เพชรบูรณ์'], [16.419, 101.1591]],
  [['นนทบุรี'], [13.8621, 100.5144]],
  [['ปทุมธานี'], [14.0208, 100.525]],
  [['สมุทรปราการ'], [13.5991, 100.5998]],
  [['สมุทรสาคร'], [13.5475, 100.2744]],
  [['นครปฐม'], [13.8199, 100.0622]],
  [['พระนครศรีอยุธยา', 'อยุธยา'], [14.3532, 100.5689]],
  [['ชลบุรี', 'พัทยา'], [13.3611, 100.9847]],
  [['ระยอง'], [12.6814, 101.2816]],
  [['ฉะเชิงเทรา'], [13.6904, 101.0779]],
  [['เชียงใหม่'], [18.7883, 98.9853]],
  [['เชียงราย'], [19.9105, 99.8406]],
  [['ภูเก็ต'], [7.8804, 98.3923]],
  [['ขอนแก่น'], [16.4322, 102.8236]],
  [['นครราชสีมา', 'โคราช'], [14.9799, 102.0978]],
  [['อุดรธานี'], [17.4138, 102.7872]],
  [['อุบลราชธานี'], [15.2287, 104.8564]],
  [['สงขลา', 'หาดใหญ่'], [7.0086, 100.4747]],
  [['สุราษฎร์ธานี', 'สมุย'], [9.1382, 99.3215]],
  [['ประจวบคีรีขันธ์', 'หัวหิน'], [11.8124, 99.7973]],
  [['เพชรบุรี', 'ชะอำ'], [13.1119, 99.9398]],
  [['ราชบุรี'], [13.5283, 99.8134]],
  [['กาญจนบุรี'], [14.0228, 99.5328]],
  [['สระบุรี'], [14.5289, 100.9101]],
  [['ลพบุรี'], [14.7995, 100.6534]],
  [['พิษณุโลก'], [16.8211, 100.2659]],
  [['สุโขทัย'], [17.0078, 99.823]],
  [['กำแพงเพชร'], [16.4828, 99.5227]],
  [['พิจิตร'], [16.4429, 100.3488]],
  [['อุทัยธานี'], [15.3835, 100.0246]],
  [['ชัยนาท'], [15.1852, 100.1251]],
  [['สิงห์บุรี'], [14.8936, 100.3967]],
  [['อ่างทอง'], [14.5896, 100.455]],
  [['สุพรรณบุรี'], [14.4745, 100.1177]],
  [['นครนายก'], [14.2069, 101.2131]],
  [['ปราจีนบุรี'], [14.0509, 101.3727]],
  [['สระแก้ว'], [13.824, 102.0646]],
  [['จันทบุรี'], [12.6114, 102.1039]],
  [['ตราด'], [12.2428, 102.5175]],
  [['ลำปาง'], [18.2888, 99.4908]],
  [['ลำพูน'], [18.5745, 99.0087]],
  [['น่าน'], [18.7756, 100.773]],
  [['แพร่'], [18.1446, 100.1403]],
  [['ตาก', 'แม่สอด'], [16.884, 99.1258]],
  [['เลย'], [17.486, 101.7223]],
  [['หนองคาย'], [17.8783, 102.7413]],
  [['สกลนคร'], [17.1546, 104.1348]],
  [['นครพนม'], [17.392, 104.7695]],
  [['บุรีรัมย์'], [14.993, 103.1029]],
  [['สุรินทร์'], [14.8829, 103.4937]],
  [['ศรีสะเกษ'], [15.1186, 104.322]],
  [['ร้อยเอ็ด'], [16.0538, 103.652]],
  [['มหาสารคาม'], [16.1851, 103.3026]],
  [['กาฬสินธุ์'], [16.4314, 103.5059]],
  [['ชัยภูมิ'], [15.8068, 102.0315]],
  [['กระบี่'], [8.0863, 98.9063]],
  [['พังงา'], [8.4501, 98.5255]],
  [['ตรัง'], [7.5563, 99.6114]],
  [['นครศรีธรรมราช'], [8.4304, 99.9631]],
  [['ชุมพร'], [10.493, 99.18]],
];

/**
 * Returns true if the plot currently has finite latitude and longitude coordinates.
 */
export const hasExactPlotCoords = (plot?: Pick<LandPlot, 'latitude' | 'longitude'> | null): boolean => {
  if (!plot) return false;
  return (
    typeof plot.latitude === 'number' &&
    typeof plot.longitude === 'number' &&
    !isNaN(plot.latitude) &&
    !isNaN(plot.longitude) &&
    isValidCoord(plot.latitude, plot.longitude)
  );
};

/**
 * Hydrates missing latitude/longitude both synchronously (via direct URL/DMS/sub-parcels)
 * and asynchronously (by expanding short Google Maps URLs like maps.app.goo.gl).
 */
export const hydratePlotWithShortUrlResolution = async (plot: LandPlot): Promise<LandPlot> => {
  let hydrated = hydratePlotCoordinates(plot);
  let changed = hydrated !== plot;

  if (Array.isArray(hydrated.subParcels) && hydrated.subParcels.length > 0) {
    const resolvedSubs = await Promise.all(
      hydrated.subParcels.map(async (sp) => {
        if (hasExactPlotCoords(sp) || !sp.mapsUrl || !isShortGoogleMapsUrl(sp.mapsUrl)) {
          return sp;
        }
        const resolved = await resolveGoogleMapsInput(sp.mapsUrl);
        if (!resolved) return sp;
        changed = true;
        return {
          ...sp,
          latitude: resolved.lat,
          longitude: resolved.lng,
        };
      })
    );
    if (changed) {
      hydrated = hydratePlotCoordinates({ ...hydrated, subParcels: resolvedSubs });
    }
  }

  if (!hasExactPlotCoords(hydrated) && hydrated.mapsUrl && isShortGoogleMapsUrl(hydrated.mapsUrl)) {
    const resolved = await resolveGoogleMapsInput(hydrated.mapsUrl);
    if (resolved) {
      hydrated = {
        ...hydrated,
        latitude: resolved.lat,
        longitude: resolved.lng,
      };
    }
  }

  return hydratePlotCoordinates(hydrated);
};

/**
 * Returns default [lat, lng] center coordinates for a Thai province name.
 */
export const getProvinceDefaultCoords = (province?: string): [number, number] => {
  if (!province) return [13.7563, 100.5018];
  const normalized = province.trim().toLowerCase();
  for (const [keywords, coords] of PROVINCE_COORDS_MAP) {
    if (keywords.some((kw) => normalized.includes(kw.toLowerCase()))) {
      return coords;
    }
  }
  return [13.7563, 100.5018];
};

/**
 * Returns exact plot coordinates when available, or deterministic non-overlapping
 * province-center coordinates so newly added plots without manual pins still appear on the map.
 */
export const getPlotMapCoordinates = (
  plot: LandPlot,
  allPlots?: LandPlot[]
): { lat: number; lng: number; isApproximate: boolean } => {
  if (hasExactPlotCoords(plot)) {
    return {
      lat: Number(plot.latitude),
      lng: Number(plot.longitude),
      isApproximate: false,
    };
  }

  const [baseLat, baseLng] = getProvinceDefaultCoords(plot.province);
  const sameProvinceUnpinned = (allPlots || []).filter(
    (p) =>
      !hasExactPlotCoords(p) &&
      (p.province || '').trim().toLowerCase() === (plot.province || '').trim().toLowerCase()
  );
  const slotIdx = Math.max(
    0,
    sameProvinceUnpinned.findIndex((p) => p.id === plot.id)
  );
  const orderSeed = (Number(plot.orderNumber) || 1) + slotIdx;
  if (slotIdx === 0 && sameProvinceUnpinned.length <= 1) {
    return { lat: baseLat, lng: baseLng, isApproximate: true };
  }

  // Deterministic spiral offset (~1-2.5km) so multiple unpinned plots in the same province stay distinct
  const angle = orderSeed * 2.399963229728653; // Golden angle
  const radiusDeg = 0.009 + (slotIdx % 6) * 0.0045;
  return {
    lat: Number((baseLat + Math.sin(angle) * radiusDeg).toFixed(6)),
    lng: Number((baseLng + Math.cos(angle) * radiusDeg).toFixed(6)),
    isApproximate: true,
  };
};
