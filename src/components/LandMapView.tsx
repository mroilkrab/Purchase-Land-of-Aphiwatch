import React, { useEffect, useRef, useState, useMemo } from 'react';
import L from 'leaflet';
import { 
  MapPin, 
  Layers, 
  Navigation, 
  ExternalLink, 
  Eye, 
  EyeOff,
  Filter,
  RotateCcw,
  Image as ImageIcon, 
  Sparkles, 
  Download, 
  Compass, 
  Info, 
  Search, 
  Maximize2,
  Minimize2,
  X,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Mountain,
  Satellite,
  Map as MapIcon,
  TrendingUp,
  SlidersHorizontal,
  CheckSquare,
  Edit3,
  Plus,
  Crosshair,
  AlertCircle,
  Building2,
  Loader2
} from 'lucide-react';
import { LandPlot, LandStatus } from '../types/land';
import { formatCurrency, formatThaiArea } from '../services/storage';
import { formatAreaOrCondo, isCondoOrJuristicPlot } from '../utils/condo';
import {
  buildGoogleMapsUrl,
  getPlotMapCoordinates,
  getProvinceDefaultCoords,
  hasExactPlotCoords,
  hydratePlotCoordinates,
  isShortGoogleMapsUrl,
  resolveGoogleMapsInput,
} from '../utils/realtimeSync';

export interface StatusConfig {
  key: LandStatus;
  label: string;
  subLabel: string;
  dotColor: string;
  borderColor: string;
  textColor: string;
  activeBg: string;
  badgeBg: string;
}

export const STATUS_CONFIGS: StatusConfig[] = [
  {
    key: 'holding',
    label: 'ถือครอง',
    subLabel: 'Holding',
    dotColor: 'bg-emerald-500',
    borderColor: 'border-emerald-300',
    textColor: 'text-emerald-400',
    activeBg: 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200',
    badgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  },
  {
    key: 'for_sale',
    label: 'กำลังประกาศขาย',
    subLabel: 'For Sale',
    dotColor: 'bg-cyan-500',
    borderColor: 'border-cyan-300',
    textColor: 'text-cyan-400',
    activeBg: 'bg-cyan-500/10 border-cyan-500/40 text-cyan-200',
    badgeBg: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
  },
  {
    key: 'consignment',
    label: 'รับขายฝาก / รอดำเนินการ',
    subLabel: 'Pending / Consignment',
    dotColor: 'bg-amber-500',
    borderColor: 'border-amber-300',
    textColor: 'text-amber-400',
    activeBg: 'bg-amber-500/10 border-amber-500/40 text-amber-200',
    badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  },
  {
    key: 'sold',
    label: 'ปิดการขาย',
    subLabel: 'Sold',
    dotColor: 'bg-rose-500',
    borderColor: 'border-rose-300',
    textColor: 'text-rose-400',
    activeBg: 'bg-rose-500/10 border-rose-500/40 text-rose-200',
    badgeBg: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  },
];

interface LandMapViewProps {
  plots: LandPlot[];
  onSelectPlot: (plot: LandPlot) => void;
  onEditPlot: (plot: LandPlot) => void;
  onUpdatePlot?: (plot: LandPlot, options?: { navigateToMap?: boolean; skipConfirmDrive?: boolean }) => void;
  onAddNewPlot?: () => void;
  focusedPlotId?: string | null;
  focusNonce?: number;
}

export type MapTileLayerType = 'terrain' | 'satellite' | 'street' | 'dark';

export const TILE_LAYER_OPTIONS: {
  id: MapTileLayerType;
  label: string;
  emoji: string;
  shortLabel: string;
  description: string;
  provider: string;
}[] = [
  {
    id: 'terrain',
    label: 'ภูมิประเทศ (Terrain)',
    emoji: '⛰️',
    shortLabel: 'ภูมิประเทศ',
    description: 'ระดับความสูง ความลาดชัน สันเขา และภูมิสัณฐานธรรมชาติ',
    provider: 'Esri World Topo Map',
  },
  {
    id: 'satellite',
    label: 'ดาวเทียม (Satellite)',
    emoji: '🛰️',
    shortLabel: 'ดาวเทียม',
    description: 'ภาพถ่ายทางอากาศและดาวเทียมความละเอียดสูง คมชัดทุกแปลง',
    provider: 'Esri World Imagery',
  },
  {
    id: 'street',
    label: 'ถนนมาตรฐาน (Street)',
    emoji: '🗺️',
    shortLabel: 'ถนน',
    description: 'เส้นทาง คมนาคม ชุมชน และผังเมือง OpenStreetMap',
    provider: 'OpenStreetMap',
  },
  {
    id: 'dark',
    label: 'ธีมมืด (Dark Canvas)',
    emoji: '🌑',
    shortLabel: 'ธีมมืด',
    description: 'แผนที่คอนทราสต์สูง สบายตา เหมาะสำหรับกลางคืน',
    provider: 'Carto Dark',
  },
];

export const LandMapView: React.FC<LandMapViewProps> = ({
  plots,
  onSelectPlot,
  onEditPlot,
  onUpdatePlot,
  onAddNewPlot,
  focusedPlotId,
  focusNonce = 0,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const pinDraftMarkerRef = useRef<L.Marker | null>(null);
  const markersByIdRef = useRef<Record<string, L.Marker>>({});

  const [activeTileType, setActiveTileType] = useState<MapTileLayerType>('satellite');
  const [showSatelliteLabels, setShowSatelliteLabels] = useState<boolean>(true);
  const [showLayerMenu, setShowLayerMenu] = useState<boolean>(false);
  const [selectedProvince, setSelectedProvince] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'interactive' | 'static-cards'>('interactive');
  const [activePlot, setActivePlot] = useState<LandPlot | null>(plots[0] || null);
  const [copiedCoords, setCopiedCoords] = useState<string | null>(null);

  // Interactive Click-to-Pin on Satellite Map state
  const [pinningPlot, setPinningPlot] = useState<LandPlot | null>(null);
  const [pinDraftCoords, setPinDraftCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Full-screen map state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showFullscreenDrawer, setShowFullscreenDrawer] = useState<boolean>(false);

  const toggleFullscreen = () => {
    setIsFullscreen((prev) => !prev);
  };

  // Synchronize Leaflet map tile canvas size when entering or exiting full-screen mode
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    mapInstanceRef.current.invalidateSize();
    const t1 = setTimeout(() => mapInstanceRef.current?.invalidateSize(), 150);
    const t2 = setTimeout(() => mapInstanceRef.current?.invalidateSize(), 350);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isFullscreen]);

  // Support ESC key to exit full-screen mode and lock body scroll
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    if (isFullscreen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isFullscreen]);

  // Quick Filter status selection state
  const ALL_STATUS_KEYS: LandStatus[] = ['holding', 'for_sale', 'consignment', 'sold'];
  const [selectedStatuses, setSelectedStatuses] = useState<Set<LandStatus>>(
    new Set(['holding', 'for_sale', 'consignment', 'sold'])
  );
  const [isFilterSidebarOpen, setIsFilterSidebarOpen] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [isAutoResolvingLinks, setIsAutoResolvingLinks] = useState<boolean>(false);
  const [asyncResolvedCoords, setAsyncResolvedCoords] = useState<Record<string, { lat: number; lng: number }>>({});
  const attemptedShortUrlsRef = useRef<Set<string>>(new Set());
  const prevPlotIdsRef = useRef<Set<string>>(new Set(plots.map((p) => p.id)));
  const pendingNewPlotFitRef = useRef<boolean>(false);
  const lastHandledFocusKeyRef = useRef<string>('');

  // Hydrate missing lat/lng automatically from any parseable Google Maps URL or cached background resolution
  const resolvedPlots = useMemo(() => {
    return plots.map((p) => {
      const hydrated = hydratePlotCoordinates(p);
      if (!hasExactPlotCoords(hydrated) && asyncResolvedCoords[hydrated.id]) {
        const cached = asyncResolvedCoords[hydrated.id];
        return {
          ...hydrated,
          latitude: cached.lat,
          longitude: cached.lng,
        };
      }
      return hydrated;
    });
  }, [plots, asyncResolvedCoords]);

  // Filter plots that have exact coordinates vs plots using province approximate placement
  const plotsWithCoords = useMemo(() => {
    return resolvedPlots.filter((p) => hasExactPlotCoords(p));
  }, [resolvedPlots]);

  const plotsWithoutCoords = useMemo(() => {
    return resolvedPlots.filter((p) => !hasExactPlotCoords(p));
  }, [resolvedPlots]);

  // Every plot gets display coordinates (exact GPS pin or non-overlapping province center fallback)
  type MapDisplayPlot = LandPlot & {
    _mapLat: number;
    _mapLng: number;
    _isApproxCoords: boolean;
  };

  const mapDisplayPlots = useMemo<MapDisplayPlot[]>(() => {
    return resolvedPlots.map((p) => {
      const coords = getPlotMapCoordinates(p, resolvedPlots);
      return {
        ...p,
        _mapLat: coords.lat,
        _mapLng: coords.lng,
        _isApproxCoords: coords.isApproximate,
      };
    });
  }, [resolvedPlots]);

  // Automatically expand any short Google Maps links in the background so newly added/imported plots get exact pins
  useEffect(() => {
    const candidates = plotsWithoutCoords.filter(
      (p) =>
        p.mapsUrl &&
        isShortGoogleMapsUrl(p.mapsUrl) &&
        !attemptedShortUrlsRef.current.has(`${p.id}:${p.mapsUrl.trim()}`)
    );
    if (candidates.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const p of candidates) {
        const key = `${p.id}:${p.mapsUrl!.trim()}`;
        attemptedShortUrlsRef.current.add(key);
        const resolved = await resolveGoogleMapsInput(p.mapsUrl);
        if (cancelled || !resolved) continue;
        setAsyncResolvedCoords((prev) => ({
          ...prev,
          [p.id]: { lat: resolved.lat, lng: resolved.lng },
        }));
        if (onUpdatePlot) {
          onUpdatePlot(
            {
              ...p,
              latitude: resolved.lat,
              longitude: resolved.lng,
              updatedAt: new Date().toISOString(),
            },
            { skipConfirmDrive: true, navigateToMap: false }
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [plotsWithoutCoords, onUpdatePlot]);

  // Ensure newly added plots are immediately visible even if filters were previously narrowed
  useEffect(() => {
    const currentIds = new Set(resolvedPlots.map((p) => p.id));
    const newlyAdded = resolvedPlots.filter((p) => !prevPlotIdsRef.current.has(p.id));
    prevPlotIdsRef.current = currentIds;

    if (newlyAdded.length === 0) return;

    pendingNewPlotFitRef.current = true;
    setSelectedStatuses((prev) => {
      const next = new Set(prev);
      let changed = false;
      newlyAdded.forEach((p) => {
        if (!next.has(p.status)) {
          next.add(p.status);
          changed = true;
        }
      });
      return changed ? next : prev;
    });

    if (selectedProvince !== 'all' && newlyAdded.some((p) => p.province !== selectedProvince)) {
      setSelectedProvince('all');
    }
    if (searchQuery.trim()) {
      setSearchQuery('');
    }
  }, [resolvedPlots, selectedProvince, searchQuery]);

  const handleAutoResolveUnpinnedMapsLinks = async () => {
    if (isAutoResolvingLinks) return;
    const candidates = plotsWithoutCoords.filter((p) => p.mapsUrl && isShortGoogleMapsUrl(p.mapsUrl));
    if (candidates.length === 0) return;

    setIsAutoResolvingLinks(true);
    try {
      for (const p of candidates) {
        const resolved = await resolveGoogleMapsInput(p.mapsUrl);
        if (resolved) {
          setAsyncResolvedCoords((prev) => ({
            ...prev,
            [p.id]: { lat: resolved.lat, lng: resolved.lng },
          }));
          onUpdatePlot?.(
            {
              ...p,
              latitude: resolved.lat,
              longitude: resolved.lng,
              updatedAt: new Date().toISOString(),
            },
            { skipConfirmDrive: true, navigateToMap: false }
          );
        }
      }
    } finally {
      setIsAutoResolvingLinks(false);
    }
  };

  // Real-time sync of activePlot & pinningPlot whenever plots array updates
  useEffect(() => {
    setActivePlot((prev) => {
      if (!prev) return plotsWithCoords[0] || resolvedPlots[0] || null;
      return resolvedPlots.find((p) => p.id === prev.id) || plotsWithCoords[0] || resolvedPlots[0] || null;
    });
    setPinningPlot((prev) => (prev ? resolvedPlots.find((p) => p.id === prev.id) || null : null));
  }, [resolvedPlots, plotsWithCoords]);

  // Rich plot count, area, and financial statistics per status (includes all plots on map)
  const statusStats = useMemo(() => {
    return ALL_STATUS_KEYS.reduce((acc, st) => {
      const stPlots = mapDisplayPlots.filter((p) => p.status === st);
      const totalCost = stPlots.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);
      const totalSqWah = stPlots.reduce((sum, p) => sum + (Number(p.totalSqWah) || 0), 0);
      const totalTarget = stPlots.reduce((sum, p) => sum + (Number(p.targetSalePrice) || 0), 0);
      acc[st] = {
        count: stPlots.length,
        totalCost,
        totalSqWah,
        totalTarget,
      };
      return acc;
    }, {} as Record<LandStatus, { count: number; totalCost: number; totalSqWah: number; totalTarget: number }>);
  }, [mapDisplayPlots]);

  // Backward compatibility statusCounts
  const statusCounts = useMemo(() => {
    return ALL_STATUS_KEYS.reduce((acc, st) => {
      acc[st] = statusStats[st].count;
      return acc;
    }, {} as Record<LandStatus, number>);
  }, [statusStats]);

  const toggleStatus = (status: LandStatus) => {
    setSelectedStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(status)) {
        next.delete(status);
      } else {
        next.add(status);
      }
      return next;
    });
  };

  const selectAllStatuses = () => {
    setSelectedStatuses(new Set(ALL_STATUS_KEYS));
    setSelectedStatus('all');
  };

  const selectActiveOnly = () => {
    const active = new Set<LandStatus>(['holding', 'for_sale', 'consignment']);
    setSelectedStatuses(active);
    setSelectedStatus('active');
  };

  const selectOnlyStatus = (status: LandStatus) => {
    setSelectedStatuses(new Set([status]));
    setSelectedStatus(status);
  };

  const invertStatusSelection = () => {
    setSelectedStatuses((prev) => {
      const next = new Set<LandStatus>();
      ALL_STATUS_KEYS.forEach((k) => {
        if (!prev.has(k)) {
          next.add(k);
        }
      });
      return next;
    });
  };

  const hideAllStatuses = () => {
    setSelectedStatuses(new Set());
  };

  const filteredPlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mapDisplayPlots.filter((p) => {
      const matchProv = selectedProvince === 'all' || p.province === selectedProvince;
      const matchStatus = selectedStatuses.has(p.status);
      const matchSearch =
        !q ||
        p.title?.toLowerCase().includes(q) ||
        p.primaryDeedNumber?.toLowerCase().includes(q) ||
        p.subdistrict?.toLowerCase().includes(q) ||
        p.district?.toLowerCase().includes(q) ||
        p.province?.toLowerCase().includes(q) ||
        p.orderNumber?.toString().includes(q);
      return matchProv && matchStatus && matchSearch;
    });
  }, [mapDisplayPlots, selectedProvince, selectedStatuses, searchQuery]);

  // Aggregate stats of currently visible plots on the map
  const visibleStats = useMemo(() => {
    const totalCost = filteredPlots.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);
    const totalSqWah = filteredPlots.reduce((sum, p) => sum + (Number(p.totalSqWah) || 0), 0);
    const totalTarget = filteredPlots.reduce((sum, p) => sum + (Number(p.targetSalePrice) || 0), 0);
    const rai = Math.floor(totalSqWah / 400);
    const ngan = Math.floor((totalSqWah % 400) / 100);
    const sqWah = Math.round((totalSqWah % 100) * 10) / 10;
    return {
      totalCost,
      totalSqWah,
      totalTarget,
      area: { rai, ngan, sqWah },
    };
  }, [filteredPlots]);

  const handleFitAllMarkers = () => {
    if (!mapInstanceRef.current) return;
    const bounds = L.latLngBounds([]);
    filteredPlots.forEach((plot) => {
      bounds.extend([plot._mapLat, plot._mapLng]);
    });
    if (bounds.isValid()) {
      mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
    }
  };

  // Dynamic province summary derived in real time from all plots
  const provinceSummary = useMemo(() => {
    const map = new Map<string, { province: string; totalCount: number; pinnedCount: number }>();
    resolvedPlots.forEach((p) => {
      const prov = (p.province || '').trim();
      if (!prov) return;
      const existing = map.get(prov) || { province: prov, totalCount: 0, pinnedCount: 0 };
      existing.totalCount += 1;
      if (hasExactPlotCoords(p)) {
        existing.pinnedCount += 1;
      }
      map.set(prov, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.totalCount - a.totalCount);
  }, [resolvedPlots]);

  const provinces = useMemo(() => provinceSummary.map((item) => item.province), [provinceSummary]);

  // Tile layer configurations for Leaflet
  const getTileConfig = (type: MapTileLayerType) => {
    switch (type) {
      case 'terrain':
        return {
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
          attribution: '&copy; Esri &mdash; Esri, DeLorme, NAVTEQ, TomTom, USGS, FAO',
          maxZoom: 19,
        };
      case 'satellite':
        return {
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          attribution: '&copy; Esri, Maxar, Earthstar Geographics',
          maxZoom: 19,
        };
      case 'dark':
        return {
          url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
          attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
          maxZoom: 19,
        };
      case 'street':
      default:
        return {
          url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        };
    }
  };

  // Clean up on unmount & init map
  useEffect(() => {
    if (!mapContainerRef.current || viewMode !== 'interactive') return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [15.2, 100.4],
        zoom: 7,
        zoomControl: false,
      });

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      const cfg = getTileConfig(activeTileType);
      const baseTile = L.tileLayer(cfg.url, {
        attribution: cfg.attribution,
        maxZoom: cfg.maxZoom,
      }).addTo(map);
      tileLayerRef.current = baseTile;

      if (activeTileType === 'satellite' && showSatelliteLabels) {
        labelsLayerRef.current = L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          { maxZoom: 19, opacity: 0.9 }
        ).addTo(map);
      }

      const markersLayer = L.layerGroup().addTo(map);
      markersLayerRef.current = markersLayer;
      mapInstanceRef.current = map;
    }

    const t1 = setTimeout(() => mapInstanceRef.current?.invalidateSize(), 60);
    const t2 = setTimeout(() => mapInstanceRef.current?.invalidateSize(), 260);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      if (pinDraftMarkerRef.current) {
        pinDraftMarkerRef.current = null;
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [viewMode]);

  // Update Tile Layer & Satellite Labels Overlay when layer type or label toggle changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (labelsLayerRef.current) {
      map.removeLayer(labelsLayerRef.current);
      labelsLayerRef.current = null;
    }

    const cfg = getTileConfig(activeTileType);
    const newTile = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    tileLayerRef.current = newTile;

    if (activeTileType === 'satellite' && showSatelliteLabels) {
      labelsLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.9 }
      ).addTo(map);
    }
  }, [activeTileType, showSatelliteLabels]);

  // Update Markers whenever filteredPlots or viewMode changes
  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current || viewMode !== 'interactive') return;

    markersLayerRef.current.clearLayers();
    markersByIdRef.current = {};

    const bounds = L.latLngBounds([]);

    filteredPlots.forEach((plot) => {
      const latLng: [number, number] = [plot._mapLat, plot._mapLng];
      bounds.extend(latLng);

      let badgeColor = 'bg-emerald-500 text-slate-950 border-emerald-300';
      let pointerColor = 'bg-emerald-500 border-emerald-300';
      if (plot._isApproxCoords) {
        badgeColor = 'bg-slate-900/95 text-amber-300 border-dashed border-amber-400';
        pointerColor = 'bg-amber-400 border-amber-300';
      } else if (plot.status === 'sold') {
        badgeColor = 'bg-rose-500 text-white border-rose-300';
        pointerColor = 'bg-rose-500 border-rose-300';
      } else if (plot.status === 'consignment') {
        badgeColor = 'bg-amber-500 text-slate-950 border-amber-300';
        pointerColor = 'bg-amber-500 border-amber-300';
      } else if (plot.status === 'for_sale') {
        badgeColor = 'bg-cyan-500 text-slate-950 border-cyan-300';
        pointerColor = 'bg-cyan-500 border-cyan-300';
      }

      const isFocused = focusedPlotId === plot.id || activePlot?.id === plot.id;
      const customIcon = L.divIcon({
        className: 'custom-plot-marker',
        html: `
          <div class="relative group cursor-pointer flex flex-col items-center">
            <div class="px-2 py-1 rounded-full shadow-xl font-bold font-mono text-xs flex items-center gap-1 border-2 ${badgeColor} ${isFocused ? 'ring-4 ring-white/70 scale-110' : ''} transition-transform group-hover:scale-115">
              <span>#${plot.orderNumber}${plot._isApproxCoords ? ' ~' : ''}</span>
            </div>
            <div class="w-2 h-2 -mt-1 rotate-45 ${pointerColor}"></div>
          </div>
        `,
        iconSize: [46, 40],
        iconAnchor: [23, 32],
        popupAnchor: [0, -34],
      });

      const marker = L.marker(latLng, { icon: customIcon });
      const areaDisplay = formatAreaOrCondo(plot);
      const isCondo = isCondoOrJuristicPlot(plot);

      const popupHtml = document.createElement('div');
      popupHtml.className = 'text-xs text-slate-200 space-y-2 min-w-[240px]';
      popupHtml.innerHTML = `
        <div class="border-b border-slate-700/80 pb-2">
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-white text-sm">#${plot.orderNumber} ${plot.title}</span>
          </div>
          ${isCondo ? `<div class="text-[10px] text-cyan-300 font-semibold mt-0.5">🏢 ${plot.condoInfo?.projectName || 'คอนโดมิเนียม / ห้องชุด'}</div>` : ''}
          ${plot._isApproxCoords ? `<div class="text-[10px] text-amber-300 font-semibold mt-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30">📍 ตำแหน่งประมาณตามจังหวัด (${plot.province || 'ไทย'}) — กด "ปักหมุด" เพื่อระบุพิกัดจริง</div>` : ''}
          <div class="text-[11px] text-slate-400 mt-0.5">
            ${plot.subdistrict || '-'}, ${plot.district || '-'}, ${plot.province || '-'}
          </div>
        </div>

        <div class="space-y-1 text-[11px]">
          <div class="flex justify-between gap-2">
            <span class="text-slate-400">${isCondo ? 'ขนาดพื้นที่:' : 'เนื้อที่:'}</span>
            <span class="font-mono font-semibold text-amber-300 text-right">${areaDisplay}</span>
          </div>
          <div class="flex justify-between gap-2">
            <span class="text-slate-400">ต้นทุนรวม:</span>
            <span class="font-mono font-bold text-white">${formatCurrency(plot.totalCost)}</span>
          </div>
          ${plot.targetSalePrice > 0 ? `
            <div class="flex justify-between gap-2">
              <span class="text-emerald-400">ราคาตั้งใจขาย (KPI):</span>
              <span class="font-mono font-semibold text-emerald-300">${formatCurrency(plot.targetSalePrice)}</span>
            </div>
          ` : ''}
          <div class="flex justify-between text-slate-400 pt-1 border-t border-slate-800">
            <span>${plot._isApproxCoords ? 'พิกัดประมาณ:' : 'พิกัดดาวเทียม:'}</span>
            <span class="font-mono ${plot._isApproxCoords ? 'text-amber-300' : 'text-slate-300'}">${plot._mapLat.toFixed(5)}, ${plot._mapLng.toFixed(5)}</span>
          </div>
        </div>

        <div class="pt-2 flex flex-wrap gap-1.5 border-t border-slate-800">
          <button id="btn-view-${plot.id}" class="flex-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] text-center cursor-pointer transition-colors">
            ดูรายละเอียด
          </button>
          <button id="btn-repin-${plot.id}" class="py-1.5 px-2 rounded-lg ${plot._isApproxCoords ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 hover:bg-amber-600 text-amber-300 hover:text-white border border-slate-700'} text-[11px] cursor-pointer transition-colors" title="ย้ายหมุดพิกัดดาวเทียมใหม่">
            ${plot._isApproxCoords ? 'ปักหมุดจริง' : 'ปักหมุด'}
          </button>
          ${plot.mapsUrl ? `
            <a href="${plot.mapsUrl}" target="_blank" rel="noopener noreferrer" class="py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-400 text-[11px] border border-slate-700 flex items-center justify-center">
              Maps ↗
            </a>
          ` : ''}
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.on('popupopen', () => {
        setActivePlot(plot);
        const viewBtn = document.getElementById(`btn-view-${plot.id}`);
        if (viewBtn) viewBtn.onclick = () => onSelectPlot(plot);
        const repinBtn = document.getElementById(`btn-repin-${plot.id}`);
        if (repinBtn) {
          repinBtn.onclick = () => {
            marker.closePopup();
            startInteractivePinning(plot);
          };
        }
      });

      marker.addTo(markersLayerRef.current!);
      markersByIdRef.current[plot.id] = marker;

      // Also drop pins for any sub-parcels that have distinct coordinates from the parent plot
      if (Array.isArray(plot.subParcels) && plot.subParcels.length > 0) {
        plot.subParcels.forEach((sp, spIdx) => {
          if (
            typeof sp.latitude !== 'number' ||
            typeof sp.longitude !== 'number' ||
            isNaN(sp.latitude) ||
            isNaN(sp.longitude)
          ) {
            return;
          }
          const isSameAsParent =
            Math.abs(sp.latitude - plot._mapLat) < 0.00005 &&
            Math.abs(sp.longitude - plot._mapLng) < 0.00005;
          if (isSameAsParent) return;

          const spLatLng: [number, number] = [sp.latitude, sp.longitude];
          bounds.extend(spLatLng);

          const subIcon = L.divIcon({
            className: 'custom-plot-marker',
            html: `
              <div class="flex flex-col items-center cursor-pointer">
                <div class="px-1.5 py-0.5 rounded-full shadow-lg font-bold font-mono text-[10px] border bg-slate-900/95 text-emerald-300 border-emerald-400">
                  #${plot.orderNumber}.${spIdx + 1}
                </div>
              </div>
            `,
            iconSize: [34, 22],
            iconAnchor: [17, 11],
          });

          const subMarker = L.marker(spLatLng, { icon: subIcon });
          subMarker.bindPopup(`
            <div style="font-size:12px;color:#e2e8f0;min-width:190px">
              <div style="font-weight:700;color:#fff">#${plot.orderNumber}.${spIdx + 1} โฉนด ${sp.deedNumber || '-'}</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:2px">${plot.title}</div>
              <div style="font-size:11px;color:#fbbf24;margin-top:4px">${formatThaiArea(sp.rai, sp.ngan, sp.sqWah)}</div>
              <div style="font-size:10px;color:#34d399;margin-top:2px">${sp.latitude.toFixed(5)}, ${sp.longitude.toFixed(5)}</div>
            </div>
          `);
          subMarker.addTo(markersLayerRef.current!);
        });
      }
    });

    if (!pinningPlot && filteredPlots.length > 0 && bounds.isValid()) {
      if (pendingNewPlotFitRef.current && !focusedPlotId) {
        pendingNewPlotFitRef.current = false;
        mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      } else if (!focusedPlotId) {
        mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      }
    }
  }, [filteredPlots, viewMode, activePlot?.id, focusedPlotId, pinningPlot]);

  // Interactive click-to-pin mode on satellite map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || viewMode !== 'interactive') return;

    if (pinDraftMarkerRef.current) {
      map.removeLayer(pinDraftMarkerRef.current);
      pinDraftMarkerRef.current = null;
    }

    if (!pinningPlot) return;

    const createDraftIcon = () =>
      L.divIcon({
        className: 'custom-plot-marker',
        html: `
          <div class="flex flex-col items-center animate-bounce">
            <div class="px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 font-bold font-mono text-xs shadow-2xl border-2 border-white whitespace-nowrap">
              📍 หมุดใหม่ #${pinningPlot.orderNumber}
            </div>
            <div class="w-2.5 h-2.5 bg-amber-400 -mt-1 rotate-45 border border-white"></div>
          </div>
        `,
        iconSize: [96, 38],
        iconAnchor: [48, 32],
      });

    if (pinDraftCoords) {
      const draftMarker = L.marker([pinDraftCoords.lat, pinDraftCoords.lng], {
        icon: createDraftIcon(),
        draggable: true,
      }).addTo(map);
      draftMarker.on('dragend', (ev) => {
        const pos = ev.target.getLatLng();
        setPinDraftCoords({ lat: pos.lat, lng: pos.lng });
      });
      pinDraftMarkerRef.current = draftMarker;
    }

    const handleMapClickForPin = (ev: L.LeafletMouseEvent) => {
      const { lat, lng } = ev.latlng;
      setPinDraftCoords({ lat, lng });
      if (pinDraftMarkerRef.current) {
        pinDraftMarkerRef.current.setLatLng([lat, lng]);
      } else {
        const draftMarker = L.marker([lat, lng], {
          icon: createDraftIcon(),
          draggable: true,
        }).addTo(map);
        draftMarker.on('dragend', (dragEv) => {
          const pos = dragEv.target.getLatLng();
          setPinDraftCoords({ lat: pos.lat, lng: pos.lng });
        });
        pinDraftMarkerRef.current = draftMarker;
      }
    };

    map.on('click', handleMapClickForPin);

    return () => {
      map.off('click', handleMapClickForPin);
      if (pinDraftMarkerRef.current) {
        map.removeLayer(pinDraftMarkerRef.current);
        pinDraftMarkerRef.current = null;
      }
    };
  }, [pinningPlot, pinDraftCoords, viewMode]);

  const startInteractivePinning = (plot: LandPlot) => {
    setViewMode('interactive');
    setPinningPlot(plot);
    const hasCoords = typeof plot.latitude === 'number' && typeof plot.longitude === 'number' && !isNaN(plot.latitude) && !isNaN(plot.longitude);
    if (hasCoords) {
      setPinDraftCoords({ lat: Number(plot.latitude), lng: Number(plot.longitude) });
      mapInstanceRef.current?.flyTo([Number(plot.latitude), Number(plot.longitude)], 16, { duration: 0.9 });
    } else {
      setPinDraftCoords(null);
      const [provLat, provLng] = getProvinceDefaultCoords(plot.province);
      mapInstanceRef.current?.flyTo([provLat, provLng], 12, { duration: 0.9 });
    }
  };

  const handleConfirmPinCoordinates = () => {
    if (!pinningPlot || !pinDraftCoords || !onUpdatePlot) return;
    const fixedLat = Number(pinDraftCoords.lat.toFixed(6));
    const fixedLng = Number(pinDraftCoords.lng.toFixed(6));
    const updatedPlot: LandPlot = {
      ...pinningPlot,
      latitude: fixedLat,
      longitude: fixedLng,
      mapsUrl: buildGoogleMapsUrl(fixedLat, fixedLng),
      updatedAt: new Date().toISOString(),
    };
    onUpdatePlot(updatedPlot);
    setPinningPlot(null);
    setPinDraftCoords(null);
    setActivePlot(updatedPlot);
    setTimeout(() => {
      mapInstanceRef.current?.flyTo([fixedLat, fixedLng], 16, { duration: 0.8 });
      const marker = markersByIdRef.current[updatedPlot.id];
      if (marker) marker.openPopup();
    }, 150);
  };

  // Focus specific plot when navigated here from Table, Detail Modal, KPI Dashboard, or newly added plot
  useEffect(() => {
    if (!focusedPlotId || mapDisplayPlots.length === 0) return;
    const target = mapDisplayPlots.find((p) => p.id === focusedPlotId);
    if (!target) return;

    const focusKey = `${focusedPlotId}:${focusNonce}:${target._isApproxCoords ? 'approx' : `exact:${target._mapLat}:${target._mapLng}`}`;
    if (lastHandledFocusKeyRef.current === focusKey) return;
    lastHandledFocusKeyRef.current = focusKey;

    setActivePlot(target);
    setViewMode('interactive');
    setPinningPlot(null);

    // Ensure status/province filters don't hide the focused plot
    setSelectedProvince('all');
    setSearchQuery('');
    setSelectedStatuses((prev) => {
      if (prev.has(target.status)) return prev;
      const next = new Set(prev);
      next.add(target.status);
      return next;
    });

    const zoomLevel = target._isApproxCoords ? 12 : 16;
    let attempts = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const tryFocus = () => {
      attempts += 1;
      const map = mapInstanceRef.current;
      if (map) {
        map.invalidateSize();
        map.flyTo([target._mapLat, target._mapLng], zoomLevel, { duration: 0.9 });
        const marker = markersByIdRef.current[target.id];
        if (marker) {
          marker.openPopup();
          return;
        }
      }
      if (attempts < 6) {
        timerId = setTimeout(tryFocus, 140);
      }
    };

    timerId = setTimeout(tryFocus, 180);
    return () => {
      if (timerId) clearTimeout(timerId);
    };
  }, [focusedPlotId, focusNonce, mapDisplayPlots, viewMode]);

  // Quick zoom dynamically to any province or all plots
  const handleZoomToProvince = (provinceName: string) => {
    setSelectedProvince(provinceName);
    if (!mapInstanceRef.current) return;

    if (provinceName === 'all') {
      const bounds = L.latLngBounds([]);
      mapDisplayPlots.forEach((p) => {
        bounds.extend([p._mapLat, p._mapLng]);
      });
      if (bounds.isValid()) {
        mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 13 });
      } else {
        mapInstanceRef.current.flyTo([15.0, 100.5], 7);
      }
      return;
    }

    const provPlots = mapDisplayPlots.filter((p) => p.province === provinceName);
    if (provPlots.length > 0) {
      const bounds = L.latLngBounds([]);
      provPlots.forEach((p) => {
        bounds.extend([p._mapLat, p._mapLng]);
      });
      if (bounds.isValid()) {
        mapInstanceRef.current.fitBounds(bounds, { padding: [60, 60], maxZoom: 14 });
        return;
      }
    }

    const [lat, lng] = getProvinceDefaultCoords(provinceName);
    mapInstanceRef.current.flyTo([lat, lng], 12);
  };

  const handleFlyToPlot = (plot: LandPlot) => {
    setActivePlot(plot);
    const displayPlot = mapDisplayPlots.find((p) => p.id === plot.id);
    if (mapInstanceRef.current && displayPlot) {
      const zoomLevel = displayPlot._isApproxCoords ? 12 : 15;
      mapInstanceRef.current.flyTo([displayPlot._mapLat, displayPlot._mapLng], zoomLevel, { duration: 1.0 });
      const marker = markersByIdRef.current[plot.id];
      if (marker) marker.openPopup();
    } else {
      startInteractivePinning(plot);
    }
  };

  const handleCopyCoords = (lat?: number, lng?: number) => {
    if (!lat || !lng) return;
    const str = `${lat}, ${lng}`;
    navigator.clipboard.writeText(str);
    setCopiedCoords(str);
    setTimeout(() => setCopiedCoords(null), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Top Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-xl bg-slate-900 border border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center border border-emerald-500/20">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex flex-wrap items-center gap-2">
                แผนที่แสดงตำแหน่งแปลงที่ดิน (Land Plot Map Visualization)
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  แสดงทั้งหมด {mapDisplayPlots.length} แปลง (ปักหมุดจริง {plotsWithCoords.length})
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                อัปเดตเรียลไทม์ทุกแปลงที่เพิ่มใหม่ แสดงพิกัดดาวเทียมจริงและระบบปักหมุดแปลงที่ดิน
              </p>
            </div>
          </div>
        </div>

        {/* View Switcher & Basemap Layer Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          {onAddNewPlot && (
            <button
              type="button"
              onClick={onAddNewPlot}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-emerald-600/25 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มแปลง / ปักหมุด</span>
            </button>
          )}

          {/* View mode toggle */}
          <div className="flex rounded-lg bg-slate-800 p-1 border border-slate-700">
            <button
              onClick={() => setViewMode('interactive')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'interactive'
                  ? 'bg-emerald-600 text-white font-semibold shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              แผนที่ดาวเทียมสด (Interactive)
            </button>
            <button
              onClick={() => setViewMode('static-cards')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'static-cards'
                  ? 'bg-emerald-600 text-white font-semibold shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              การ์ดแผนที่พิกัด (Static Locator)
            </button>
          </div>

          {/* Basemap toggle (if interactive) */}
          {viewMode === 'interactive' && (
            <div className="flex flex-wrap items-center rounded-lg bg-slate-800 p-1 border border-slate-700 text-xs gap-1">
              {TILE_LAYER_OPTIONS.map((opt) => {
                const isActive = activeTileType === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => setActiveTileType(opt.id)}
                    className={`px-2.5 py-1 rounded transition-all cursor-pointer flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-slate-700 text-emerald-400 font-semibold shadow-sm ring-1 ring-emerald-500/30'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700'
                    }`}
                    title={`${opt.label} — ${opt.description} (${opt.provider})`}
                  >
                    <span>{opt.emoji}</span>
                    <span>{opt.shortLabel}</span>
                  </button>
                );
              })}
              {activeTileType === 'satellite' && (
                <button
                  type="button"
                  onClick={() => setShowSatelliteLabels((v) => !v)}
                  className={`px-2 py-1 rounded transition-colors cursor-pointer flex items-center gap-1 ${
                    showSatelliteLabels
                      ? 'bg-cyan-500/20 text-cyan-300 font-semibold border border-cyan-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="เปิด/ปิด ชื่อถนน ตำบล อำเภอ บนภาพถ่ายดาวเทียม"
                >
                  <span>ป้ายชื่อพื้นที่</span>
                </button>
              )}
            </div>
          )}

          {/* Fullscreen toggle button for quick access */}
          {viewMode === 'interactive' && (
            <button
              type="button"
              onClick={toggleFullscreen}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                isFullscreen
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
              }`}
              title={isFullscreen ? "ย่อหน้าจอ (ออกจากโหมดเต็มจอ)" : "ขยายแผนที่เต็มหน้าจอ (Full Screen)"}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-white" />
                  <span>ย่อขนาด</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>เต็มหน้าจอ</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Unpinned Plots Real-Time Helper Banner */}
      {plotsWithoutCoords.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start sm:items-center gap-2 text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <span className="font-bold">
                มี {plotsWithoutCoords.length} แปลงที่แสดงตำแหน่งประมาณตามจังหวัด (เส้นประสีส้ม)
              </span>
              <span className="text-amber-300/80 ml-1.5">
                — คลิกปุ่มปักหมุดด้านขวาหรือบนแผนที่เพื่อกำหนดพิกัดดาวเทียมจริง
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onUpdatePlot && plotsWithoutCoords.some((p) => p.mapsUrl && isShortGoogleMapsUrl(p.mapsUrl)) && (
              <button
                type="button"
                disabled={isAutoResolvingLinks}
                onClick={handleAutoResolveUnpinnedMapsLinks}
                className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer shadow-sm disabled:opacity-50"
              >
                {isAutoResolvingLinks ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <MapPin className="w-3 h-3" />
                )}
                <span>ดึงหมุดจากลิงก์ Maps อัตโนมัติ</span>
              </button>
            )}
            {plotsWithoutCoords.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => startInteractivePinning(p)}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer shadow-sm"
              >
                <Crosshair className="w-3 h-3" />
                <span>ปักหมุด #{p.orderNumber} {p.title.slice(0, 18)}{p.title.length > 18 ? '…' : ''}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Dynamic Quick Province Buttons & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-900/60 rounded-xl border border-slate-800 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-400 font-medium">ลัดไปยังพื้นที่:</span>
          <button
            onClick={() => handleZoomToProvince('all')}
            className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
              selectedProvince === 'all'
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 font-semibold'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
            }`}
          >
            🇹🇭 ภาพรวมทั้งหมด ({mapDisplayPlots.length} แปลง)
          </button>
          {provinceSummary.map((item) => (
            <button
              key={item.province}
              onClick={() => handleZoomToProvince(item.province)}
              className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                selectedProvince === item.province
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 font-semibold'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              📍 {item.province} ({item.totalCount} แปลง)
            </button>
          ))}
        </div>

        {/* Status Filter */}
        <div className="flex items-center gap-2">
          <span className="text-slate-400 font-medium">สถานะ:</span>
          <select
            value={
              selectedStatuses.size === ALL_STATUS_KEYS.length 
                ? 'all' 
                : selectedStatuses.size === 1 
                ? Array.from(selectedStatuses)[0] 
                : 'custom'
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'all') {
                selectAllStatuses();
              } else if (val === 'active') {
                selectActiveOnly();
              } else if (ALL_STATUS_KEYS.includes(val as LandStatus)) {
                selectOnlyStatus(val as LandStatus);
              }
            }}
            className="px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 text-xs focus:outline-none focus:border-emerald-500 cursor-pointer"
          >
            <option value="all">ทุกสถานะ ({mapDisplayPlots.length})</option>
            <option value="active">เฉพาะยังไม่ขาย (Active)</option>
            <option value="holding">ถือครอง</option>
            <option value="for_sale">กำลังประกาศขาย</option>
            <option value="consignment">รับขายฝาก</option>
            <option value="sold">ขายแล้ว</option>
            {selectedStatuses.size > 1 && selectedStatuses.size < ALL_STATUS_KEYS.length && (
              <option value="custom" disabled>
                กำหนดเอง ({selectedStatuses.size} สถานะ)
              </option>
            )}
          </select>
        </div>
      </div>

      {/* Main Map View Area */}
      {viewMode === 'interactive' ? (
        <div className={isFullscreen ? "" : "grid grid-cols-1 lg:grid-cols-12 gap-4"}>
          {/* Map Canvas */}
          <div
            className={
              isFullscreen
                ? `fixed inset-0 z-40 bg-slate-950 w-screen h-screen flex flex-col overflow-hidden ${pinningPlot ? 'cursor-crosshair' : ''}`
                : `lg:col-span-8 xl:col-span-9 rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 relative shadow-2xl h-[620px] ${pinningPlot ? 'cursor-crosshair' : ''}`
            }
          >
            <div ref={mapContainerRef} className="w-full h-full z-10" />

            {/* Interactive Satellite Click-to-Pin Floating Action Bar */}
            {pinningPlot && (
              <div
                className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[35] w-[92%] max-w-xl bg-slate-900/95 backdrop-blur-md border-2 border-amber-400/70 rounded-2xl p-3.5 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Crosshair className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      โหมดปักหมุดพิกัดดาวเทียม: #{pinningPlot.orderNumber} {pinningPlot.title}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5 font-mono">
                    {pinDraftCoords
                      ? `ตำแหน่งที่เลือก: ${pinDraftCoords.lat.toFixed(6)}° N, ${pinDraftCoords.lng.toFixed(6)}° E (ลากหมุดเพื่อปรับละเอียด)`
                      : 'คลิกบนแผนที่ดาวเทียมตรงตำแหน่งแปลงที่ดินเพื่อวางหมุด'}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {pinDraftCoords && (
                    <button
                      type="button"
                      onClick={handleConfirmPinCoordinates}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>บันทึกพิกัดนี้</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPinningPlot(null);
                      setPinDraftCoords(null);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer border border-slate-700"
                  >
                    ยกเลิก
                  </button>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* FILTER SIDEBAR: DOCKED DIRECTLY ON THE MAP INTERFACE       */}
            {/* ========================================================= */}
            {isFilterSidebarOpen ? (
              <div 
                className="absolute top-0 left-0 bottom-0 z-20 w-80 sm:w-88 max-w-[88vw] bg-slate-900/95 backdrop-blur-md border-r border-slate-700/80 shadow-2xl flex flex-col pointer-events-auto transition-all duration-200 overflow-hidden"
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                {/* Sidebar Header */}
                <div className="p-3.5 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900/80">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
                      <Filter className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-100 text-xs flex items-center gap-1.5">
                        <span>ตัวกรองสถานะที่ดิน</span>
                      </h3>
                      <p className="text-[10px] text-slate-400">
                        เปิด/ปิดหมุดบนแผนที่ได้ทันที
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span 
                      className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-emerald-400 font-semibold"
                      title="หมุดที่แสดงอยู่ / ทั้งหมด"
                    >
                      {filteredPlots.length}/{mapDisplayPlots.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsFilterSidebarOpen(false)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                      title="ย่อแถบตัวกรอง (Collapse Sidebar)"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Scrollable Content Body */}
                <div className="overflow-y-auto flex-1 p-3.5 space-y-3 scrollbar-thin">
                  {/* Preset Quick Actions Bar */}
                  <div>
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                      ทางลัดสถานะ (Presets)
                    </label>
                    <div className="grid grid-cols-4 gap-1 p-1 bg-slate-950/70 rounded-xl border border-slate-800/80 text-[10px]">
                      <button
                        type="button"
                        onClick={selectAllStatuses}
                        className={`py-1 px-1 rounded-lg font-medium text-center transition-colors cursor-pointer ${
                          selectedStatuses.size === ALL_STATUS_KEYS.length
                            ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                        }`}
                        title="แสดงทุกสถานะ"
                      >
                        ทั้งหมด
                      </button>
                      <button
                        type="button"
                        onClick={selectActiveOnly}
                        className={`py-1 px-1 rounded-lg font-medium text-center transition-colors cursor-pointer ${
                          selectedStatuses.size === 3 && !selectedStatuses.has('sold')
                            ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                        }`}
                        title="เฉพาะแปลงที่ยังไม่ได้ขาย (ถือครอง, ประกาศขาย, ขายฝาก)"
                      >
                        ยังไม่ขาย
                      </button>
                      <button
                        type="button"
                        onClick={() => selectOnlyStatus('sold')}
                        className={`py-1 px-1 rounded-lg font-medium text-center transition-colors cursor-pointer ${
                          selectedStatuses.size === 1 && selectedStatuses.has('sold')
                            ? 'bg-rose-600 text-white font-semibold shadow-sm'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                        }`}
                        title="เฉพาะแปลงที่ขายแล้ว"
                      >
                        ขายแล้ว
                      </button>
                      <button
                        type="button"
                        onClick={invertStatusSelection}
                        className="py-1 px-1 rounded-lg font-medium text-center text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 transition-colors cursor-pointer"
                        title="สลับการเลือกสถานะ"
                      >
                        สลับเลือก
                      </button>
                    </div>
                  </div>

                  {/* Status Toggle Rows */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                        เลือกสถานะที่ต้องการแสดง
                      </label>
                      {selectedStatuses.size > 0 && selectedStatuses.size < ALL_STATUS_KEYS.length && (
                        <button
                          type="button"
                          onClick={selectAllStatuses}
                          className="text-[10px] text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
                        >
                          เปิดทั้งหมด
                        </button>
                      )}
                    </div>

                    {STATUS_CONFIGS.map((cfg) => {
                      const isVisible = selectedStatuses.has(cfg.key);
                      const stats = statusStats[cfg.key] || { count: 0, totalCost: 0, totalSqWah: 0, totalTarget: 0 };
                      return (
                        <div
                          key={cfg.key}
                          onClick={() => toggleStatus(cfg.key)}
                          className={`p-2.5 rounded-xl transition-all border cursor-pointer select-none group relative ${
                            isVisible
                              ? `${cfg.activeBg} shadow-sm ring-1 ring-emerald-500/20`
                              : 'bg-slate-950/40 border-slate-800/60 opacity-60 hover:opacity-85 hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-2 min-w-0">
                              {/* Pin Dot indicator with glowing ring */}
                              <span
                                className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${cfg.dotColor} ${cfg.borderColor} transition-transform group-hover:scale-110 ${
                                  !isVisible ? 'grayscale opacity-30 border-slate-600' : 'ring-2 ring-white/20'
                                }`}
                              />
                              <div className="min-w-0">
                                <span className={`text-xs font-bold truncate block ${isVisible ? 'text-slate-100' : 'text-slate-400 line-through'}`}>
                                  {cfg.label}
                                </span>
                                <span className="text-[10px] text-slate-400 block -mt-0.5">
                                  {cfg.subLabel}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {/* Quick "Only" button on hover */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  selectOnlyStatus(cfg.key);
                                }}
                                className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-emerald-600 text-slate-400 hover:text-white transition-colors cursor-pointer border border-slate-700/60 opacity-0 group-hover:opacity-100"
                                title={`แสดงเฉพาะสถานะ "${cfg.label}" เท่านั้น`}
                              >
                                เดี่ยว
                              </button>

                              {/* Interactive iOS style Toggle Switch */}
                              <div
                                className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                                  isVisible ? 'bg-emerald-500 shadow-sm' : 'bg-slate-700'
                                }`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleStatus(cfg.key);
                                }}
                                title={isVisible ? 'คลิกเพื่อปิดสถานะนี้' : 'คลิกเพื่อเปิดสถานะนี้'}
                              >
                                <div
                                  className={`bg-white w-3.5 h-3.5 rounded-full shadow transform transition-transform duration-200 ${
                                    isVisible ? 'translate-x-3.5' : 'translate-x-0'
                                  }`}
                                />
                              </div>
                            </div>
                          </div>

                          {/* Status Meta Breakdown (Count & Financials) */}
                          <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1.5 border-t border-slate-800/60 font-mono">
                            <span className="font-semibold text-slate-300">
                              {stats.count} แปลง ({stats.totalSqWah.toLocaleString('th-TH')} ตร.ว.)
                            </span>
                            <span className={isVisible ? cfg.textColor : 'text-slate-500'}>
                              {cfg.key === 'for_sale' && stats.totalTarget > 0 
                                ? `เป้า ${formatCurrency(stats.totalTarget)}`
                                : formatCurrency(stats.totalCost)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Filter by Search in Map */}
                  <div className="space-y-1 pt-1">
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                      ค้นหาแปลงบนแผนที่
                    </label>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="ค้นหาชื่อแปลง, เลขโฉนด, อำเภอ..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-8 pr-7 py-1.5 bg-slate-950/80 border border-slate-700/80 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-all"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Filter by Province */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                      พื้นที่ / จังหวัด
                    </label>
                    <select
                      value={selectedProvince}
                      onChange={(e) => setSelectedProvince(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-950/80 border border-slate-700/80 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      <option value="all">🇹🇭 ทุกจังหวัด ({mapDisplayPlots.length} แปลง)</option>
                      {provinces.map((prov) => {
                        const count = mapDisplayPlots.filter(p => p.province === prov).length;
                        return (
                          <option key={prov} value={prov}>
                            📍 {prov} ({count} แปลง)
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Visible Plots Financial Impact Summary */}
                  <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/90 text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between font-bold text-slate-200">
                      <span className="flex items-center gap-1.5">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                        สรุปข้อมูลหมุดที่แสดง:
                      </span>
                      <span className="font-mono text-emerald-400 font-bold">
                        {filteredPlots.length} / {mapDisplayPlots.length} แปลง
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>ต้นทุนรวมทั้งสิ้น:</span>
                      <span className="font-mono font-semibold text-slate-200">
                        {formatCurrency(visibleStats.totalCost)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>เนื้อที่ดินรวม:</span>
                      <span className="font-mono text-slate-300">
                        {visibleStats.area.rai} ไร่ {visibleStats.area.ngan} งาน {visibleStats.area.sqWah} วา
                      </span>
                    </div>
                  </div>
                </div>

                {/* Sidebar Footer Controls */}
                <div className="p-3 border-t border-slate-800 flex items-center gap-2 shrink-0 bg-slate-900/80">
                  <button
                    type="button"
                    onClick={handleFitAllMarkers}
                    className="flex-1 py-1.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-700 transition-colors cursor-pointer shadow-sm"
                    title="ซูมแผนที่ให้ครอบคลุมทุกหมุดที่กำลังแสดง"
                  >
                    <Compass className="w-3.5 h-3.5 text-emerald-400" />
                    <span>ซูมพอดีหมุด</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      selectAllStatuses();
                      setSelectedProvince('all');
                      setSearchQuery('');
                    }}
                    className="py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs border border-slate-700 transition-colors cursor-pointer flex items-center gap-1"
                    title="รีเซ็ตตัวกรองทั้งหมดกลับเป็นค่าเริ่มต้น"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>รีเซ็ต</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Collapsed Trigger Button docked at top-left */
              <button
                type="button"
                onClick={() => setIsFilterSidebarOpen(true)}
                className="absolute top-4 left-4 z-20 bg-slate-900/95 hover:bg-slate-800 text-slate-200 border border-slate-700/80 shadow-2xl backdrop-blur-md px-3.5 py-2.5 rounded-2xl text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-all hover:border-emerald-500/50 group animate-in fade-in duration-150"
                title="คลิกเพื่อเปิดแถบตัวกรองสถานะที่ดิน (Filter Sidebar)"
              >
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center border border-emerald-500/30 group-hover:scale-105 transition-transform">
                  <Filter className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <div className="font-bold text-slate-100 flex items-center gap-1.5">
                    <span>ตัวกรองสถานะ</span>
                    <span className="text-[10px] font-mono text-emerald-400 bg-slate-800 px-1.5 py-0.2 rounded-full border border-slate-700">
                      {filteredPlots.length}/{mapDisplayPlots.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    {STATUS_CONFIGS.map((c) => (
                      <span
                        key={c.key}
                        className={`w-2 h-2 rounded-full ${c.dotColor} ${
                          selectedStatuses.has(c.key) ? 'opacity-100 ring-1 ring-white/30' : 'opacity-25'
                        }`}
                      />
                    ))}
                    <span className="text-[10px] text-slate-400 ml-1">
                      {selectedStatuses.size === 4 ? 'ทุกสถานะ' : `${selectedStatuses.size}/4 สถานะ`}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
              </button>
            )}

            {/* Zero plots overlay message (only when not currently pinning a new plot) */}
            {filteredPlots.length === 0 && !pinningPlot && (
              <div 
                className="absolute inset-0 z-15 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4 pointer-events-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 max-w-sm text-center shadow-2xl space-y-3">
                  <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
                    <Filter className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-white text-sm">ไม่พบหมุดที่ตรงกับตัวกรองที่เลือก</h4>
                  <p className="text-xs text-slate-400">
                    สถานะทั้งหมดถูกปิดอยู่ หรือไม่มีแปลงที่ดินตรงกับคำค้นหา/จังหวัดที่เลือก
                  </p>
                  <button
                    type="button"
                    onClick={selectAllStatuses}
                    className="w-full py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg transition-colors cursor-pointer"
                  >
                    เปิดแสดงหมุดทุกสถานะ
                  </button>
                </div>
              </div>
            )}

            {/* Backdrop to close layer dropdown when clicked outside */}
            {showLayerMenu && (
              <div 
                className="absolute inset-0 z-[25] cursor-default" 
                onClick={() => setShowLayerMenu(false)}
              />
            )}

            {/* Floating Map Controls Toolbar (Quick Regions, Filter Sidebar Toggle, Drawer, Layers & Fullscreen) */}
            <div className="absolute top-4 right-4 z-30 pointer-events-auto flex items-center gap-2">
              {/* Toggle Filter Sidebar Button */}
              <button
                type="button"
                onClick={() => setIsFilterSidebarOpen(!isFilterSidebarOpen)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border shadow-2xl backdrop-blur-md text-xs font-semibold transition-all cursor-pointer ${
                  isFilterSidebarOpen
                    ? 'bg-emerald-600 text-white border-emerald-400/80 shadow-emerald-500/20'
                    : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border-slate-700/80 hover:border-emerald-500/50'
                }`}
                title={isFilterSidebarOpen ? "ปิดแถบตัวกรองสถานะ" : "เปิดแถบตัวกรองสถานะที่ดิน (Filter Sidebar)"}
              >
                <Filter className="w-4 h-4 text-emerald-400" />
                <span className="hidden sm:inline">ตัวกรองสถานะ</span>
                <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-emerald-300 border border-slate-700">
                  {selectedStatuses.size}/4
                </span>
              </button>
              {/* Dynamic Region Quick Jump in Fullscreen Mode */}
              {isFullscreen && (
                <div className="hidden lg:flex items-center gap-1 p-1 bg-slate-900/95 backdrop-blur-md rounded-xl border border-slate-700/80 shadow-2xl text-xs max-w-md overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => handleZoomToProvince('all')}
                    className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer text-xs whitespace-nowrap ${
                      selectedProvince === 'all'
                        ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    🇹🇭 ภาพรวม
                  </button>
                  {provinceSummary.slice(0, 4).map((item) => (
                    <button
                      key={item.province}
                      type="button"
                      onClick={() => handleZoomToProvince(item.province)}
                      className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer text-xs whitespace-nowrap ${
                        selectedProvince === item.province
                          ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      📍 {item.province} ({item.pinnedCount})
                    </button>
                  ))}
                </div>
              )}

              {/* Fullscreen Mode: Plot Navigator Drawer Toggle */}
              {isFullscreen && (
                <button
                  type="button"
                  onClick={() => setShowFullscreenDrawer(!showFullscreenDrawer)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border shadow-2xl backdrop-blur-md text-xs font-semibold transition-all cursor-pointer ${
                    showFullscreenDrawer
                      ? 'bg-emerald-600 text-white border-emerald-400/80 shadow-emerald-500/20'
                      : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border-slate-700/80 hover:border-emerald-500/50'
                  }`}
                  title="เปิด/ปิดแถบรายการแปลงที่ดิน"
                >
                  <Navigation className="w-4 h-4 text-emerald-400" />
                  <span className="hidden sm:inline">รายการแปลง ({filteredPlots.length})</span>
                </button>
              )}

              {/* Floating Basemap Layer Toggle Widget */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowLayerMenu(!showLayerMenu)}
                  className="flex items-center gap-2 px-3 py-2 bg-slate-900/90 hover:bg-slate-800 text-slate-200 rounded-xl border border-slate-700/80 shadow-2xl backdrop-blur-md text-xs font-medium transition-all hover:border-emerald-500/50 cursor-pointer group"
                  title="สลับชั้นข้อมูลแผนที่ (Layer Toggle)"
                >
                  <Layers className="w-4 h-4 text-emerald-400 group-hover:rotate-12 transition-transform" />
                  <span className="font-semibold text-slate-100 hidden sm:inline">
                    {TILE_LAYER_OPTIONS.find((l) => l.id === activeTileType)?.label || 'ชั้นแผนที่'}
                  </span>
                  <span className="sm:hidden text-sm">
                    {TILE_LAYER_OPTIONS.find((l) => l.id === activeTileType)?.emoji || '🗺️'}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${showLayerMenu ? 'rotate-180 text-emerald-400' : ''}`} />
                </button>

                {showLayerMenu && (
                  <div className="absolute right-0 mt-2 w-72 bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-700/90 p-2 shadow-2xl z-40 space-y-1.5">
                    <div className="px-2.5 py-1.5 border-b border-slate-800/80 flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                      <span className="flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-emerald-400" />
                        ชั้นข้อมูลแผนที่ (Leaflet Layers)
                      </span>
                      <span className="text-[10px] text-emerald-400 font-mono">Tiles</span>
                    </div>

                    <div className="space-y-1">
                      {TILE_LAYER_OPTIONS.map((layer) => {
                        const isCurrent = activeTileType === layer.id;
                        return (
                          <button
                            key={layer.id}
                            type="button"
                            onClick={() => {
                              setActiveTileType(layer.id);
                              setShowLayerMenu(false);
                            }}
                            className={`w-full text-left p-2.5 rounded-xl transition-all flex items-start gap-3 cursor-pointer group ${
                              isCurrent
                                ? 'bg-emerald-500/15 border border-emerald-500/50 text-emerald-200 shadow-sm'
                                : 'hover:bg-slate-800/80 text-slate-300 border border-transparent'
                            }`}
                          >
                            <span className="text-xl mt-0.5 filter drop-shadow">{layer.emoji}</span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold group-hover:text-emerald-300 transition-colors">
                                  {layer.label}
                                </span>
                                {isCurrent && (
                                  <span className="flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400">
                                    <Check className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-400 mt-0.5 leading-snug line-clamp-2">
                                {layer.description}
                              </p>
                              <div className="mt-1 flex items-center justify-between text-[9px] text-slate-500 font-mono">
                                <span>{layer.provider}</span>
                                {layer.id === 'terrain' && (
                                  <span className="text-amber-400 font-sans font-medium text-[9px]">เส้นชั้นความสูง</span>
                                )}
                                {layer.id === 'satellite' && (
                                  <span className="text-cyan-400 font-sans font-medium text-[9px]">ภาพถ่ายดาวเทียม</span>
                                )}
                                {layer.id === 'street' && (
                                  <span className="text-emerald-400 font-sans font-medium text-[9px]">เส้นทางคมนาคม</span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Full-Screen Toggle Button Directly on Map */}
              <button
                type="button"
                onClick={toggleFullscreen}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border shadow-2xl backdrop-blur-md text-xs font-semibold transition-all cursor-pointer group ${
                  isFullscreen
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/80 shadow-emerald-500/25 ring-1 ring-emerald-400/50'
                    : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border-slate-700/80 hover:border-emerald-500/50'
                }`}
                title={isFullscreen ? "ออกจากโหมดเต็มจอ (กด Esc)" : "ขยายแผนที่เต็มหน้าจอ (Full Screen)"}
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="w-4 h-4 text-white group-hover:scale-110 transition-transform" />
                    <span className="text-white hidden sm:inline">ออกจากเต็มจอ (ESC)</span>
                    <span className="sm:hidden text-white">ย่อ</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
                    <span className="text-slate-100 hidden sm:inline">เต็มหน้าจอ</span>
                    <span className="sm:hidden">เต็มจอ</span>
                  </>
                )}
              </button>
            </div>

            {/* Fullscreen Mode Slide-out Plot Navigator Drawer */}
            {isFullscreen && showFullscreenDrawer && (
              <div 
                className="absolute top-16 right-4 bottom-4 w-80 max-w-[calc(100%-2rem)] z-30 bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-700/90 shadow-2xl p-4 flex flex-col pointer-events-auto animate-in slide-in-from-right duration-200"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-3 shrink-0">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                    รายการแปลงที่ดิน ({filteredPlots.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowFullscreenDrawer(false)}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                    title="ปิดแถบรายการ"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="overflow-y-auto space-y-2 flex-1 pr-1 scrollbar-thin">
                  {filteredPlots.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center p-4 text-center text-slate-400 text-xs space-y-2.5">
                      <div className="w-9 h-9 rounded-full bg-slate-800/80 border border-slate-700/80 text-slate-400 flex items-center justify-center">
                        <Filter className="w-4 h-4 text-emerald-400" />
                      </div>
                      <div>
                        <p className="font-semibold text-slate-200">ไม่มีแปลงที่ดินตรงกับตัวกรอง</p>
                        <p className="text-[11px] text-slate-400 mt-1">คลิกปุ่มด้านล่างเพื่อเปิดแสดงทุกสถานะ</p>
                      </div>
                      <button
                        type="button"
                        onClick={selectAllStatuses}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition-colors cursor-pointer shadow"
                      >
                        เปิดแสดงทุกสถานะ
                      </button>
                    </div>
                  ) : (
                    filteredPlots.map((plot) => {
                      const isSelected = activePlot?.id === plot.id;
                      return (
                        <div
                          key={plot.id}
                          onClick={() => handleFlyToPlot(plot)}
                          className={`p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-emerald-500/10 border-emerald-500/40 shadow-md'
                              : 'bg-slate-800/60 border-slate-700/60 hover:bg-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1 gap-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-emerald-400">
                                #{plot.orderNumber}
                              </span>
                              {plot._isApproxCoords && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-semibold">
                                  พิกัดประมาณ
                                </span>
                              )}
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                plot.status === 'sold'
                                  ? 'bg-rose-500/10 text-rose-400'
                                  : plot.status === 'consignment'
                                  ? 'bg-amber-500/10 text-amber-400'
                                  : plot.status === 'for_sale'
                                  ? 'bg-cyan-500/10 text-cyan-400'
                                  : 'bg-emerald-500/10 text-emerald-400'
                              }`}
                            >
                              {plot.status === 'sold'
                                ? 'ขายแล้ว'
                                : plot.status === 'consignment'
                                ? 'ขายฝาก'
                                : plot.status === 'for_sale'
                                ? 'กำลังประกาศขาย'
                                : 'ถือครอง'}
                            </span>
                          </div>

                          <div className="font-semibold text-slate-100 truncate mb-1">
                            {plot.title}
                          </div>

                          <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                            <span className="truncate">{plot.subdistrict}, {plot.province}</span>
                            <span className="font-mono text-amber-400 shrink-0">{formatAreaOrCondo(plot)}</span>
                          </div>

                          <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-800/80 text-[11px] gap-1.5">
                            <span className="font-mono font-semibold text-white">
                              {formatCurrency(plot.totalCost)}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startInteractivePinning(plot);
                                }}
                                className="text-amber-300 hover:text-amber-200 font-medium cursor-pointer"
                                title="ย้ายหมุดพิกัดดาวเทียม"
                              >
                                ปักหมุด
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectPlot(plot);
                                }}
                                className="text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-0.5 cursor-pointer"
                              >
                                ดูข้อมูล <Eye className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Sidebar: Plot Navigator List (Only shown when not in full-screen) */}
          {!isFullscreen && (
            <div className="lg:col-span-4 xl:col-span-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 flex flex-col h-[620px]">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                  รายการแปลงที่ดิน ({filteredPlots.length})
                </h3>
                <span className="text-[10px] text-slate-500">คลิกเพื่อซูมหาแปลง</span>
              </div>

              <div className="overflow-y-auto space-y-2 flex-1 pr-1 scrollbar-thin">
              {filteredPlots.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center p-4 text-center text-slate-400 text-xs space-y-2.5">
                  <div className="w-9 h-9 rounded-full bg-slate-800/80 border border-slate-700/80 text-slate-400 flex items-center justify-center">
                    <Filter className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-200">ไม่มีแปลงที่ดินตรงกับตัวกรอง</p>
                    <p className="text-[11px] text-slate-400 mt-1">คลิกปุ่มด้านล่างเพื่อเปิดแสดงทุกสถานะ</p>
                  </div>
                  <button
                    type="button"
                    onClick={selectAllStatuses}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition-colors cursor-pointer shadow"
                  >
                    เปิดแสดงทุกสถานะ
                  </button>
                </div>
              ) : (
                filteredPlots.map((plot) => {
                  const isSelected = activePlot?.id === plot.id;
                  return (
                    <div
                      key={plot.id}
                      onClick={() => handleFlyToPlot(plot)}
                      className={`p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-emerald-500/10 border-emerald-500/40 shadow-md'
                          : 'bg-slate-800/60 border-slate-700/60 hover:bg-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1 gap-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-emerald-400">
                            #{plot.orderNumber}
                          </span>
                          {plot._isApproxCoords && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-semibold">
                              พิกัดประมาณ
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            plot.status === 'sold'
                              ? 'bg-rose-500/10 text-rose-400'
                              : plot.status === 'consignment'
                              ? 'bg-amber-500/10 text-amber-400'
                              : plot.status === 'for_sale'
                              ? 'bg-cyan-500/10 text-cyan-400'
                              : 'bg-emerald-500/10 text-emerald-400'
                          }`}
                        >
                          {plot.status === 'sold'
                            ? 'ขายแล้ว'
                            : plot.status === 'consignment'
                            ? 'ขายฝาก'
                            : plot.status === 'for_sale'
                            ? 'กำลังประกาศขาย'
                            : 'ถือครอง'}
                        </span>
                      </div>

                      <div className="font-semibold text-slate-100 truncate mb-1">
                        {plot.title}
                      </div>

                      <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                        <span className="truncate">{plot.subdistrict}, {plot.province}</span>
                        <span className="font-mono text-amber-400 shrink-0">{formatAreaOrCondo(plot)}</span>
                      </div>

                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-800/80 text-[11px] gap-1.5">
                        <span className="font-mono font-semibold text-white">
                          {formatCurrency(plot.totalCost)}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startInteractivePinning(plot);
                            }}
                            className="text-amber-300 hover:text-amber-200 font-medium cursor-pointer"
                            title="ปักหมุด / ย้ายพิกัดดาวเทียม"
                          >
                            ปักหมุด
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditPlot(plot);
                            }}
                            className="text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
                            title="แก้ไขข้อมูลแปลง"
                          >
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectPlot(plot);
                            }}
                            className="text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-0.5 cursor-pointer"
                          >
                            ดูข้อมูล <Eye className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          )}
        </div>
      ) : (
        /* Static Map Image Cards Generator View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPlots.map((plot) => {
            const lat = plot._mapLat;
            const lng = plot._mapLng;

            return (
              <div
                key={plot.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl hover:border-slate-700 transition-all flex flex-col"
              >
                {/* Static Map Visual Header */}
                <div className="relative aspect-video bg-slate-950 overflow-hidden group">
                  <iframe
                    title={`Mini Map for ${plot.title}`}
                    className="w-full h-full border-0 pointer-events-none opacity-80 group-hover:opacity-100 transition-opacity"
                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.005}%2C${lat - 0.005}%2C${lng + 0.005}%2C${lat + 0.005}&layer=mapnik&marker=${lat}%2C${lng}`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent pointer-events-none" />

                  {/* Badge & Crosshairs */}
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <div className="bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-lg border border-slate-700 text-xs font-mono font-bold text-emerald-400">
                      แปลง #{plot.orderNumber}
                    </div>
                    {plot._isApproxCoords && (
                      <div className="bg-amber-500/90 backdrop-blur-md px-2 py-1 rounded-lg text-[10px] font-bold text-slate-950">
                        พิกัดประมาณจากจังหวัด
                      </div>
                    )}
                  </div>

                  <div className="absolute top-3 right-3 bg-slate-900/90 backdrop-blur-md p-1.5 rounded-lg border border-slate-700 text-slate-300">
                    <Compass className="w-3.5 h-3.5 text-rose-400" />
                  </div>

                  <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[11px] text-slate-300 font-mono">
                    <span className="bg-slate-950/80 px-2 py-0.5 rounded border border-slate-800">
                      {lat.toFixed(5)}° N, {lng.toFixed(5)}° E
                    </span>
                    <button
                      onClick={() => handleCopyCoords(lat, lng)}
                      className="px-2 py-0.5 rounded bg-emerald-600/80 hover:bg-emerald-600 text-white cursor-pointer"
                    >
                      {copiedCoords === `${lat}, ${lng}` ? 'คัดลอกแล้ว!' : 'คัดลอกพิกัด'}
                    </button>
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between text-xs">
                  <div>
                    <h4 className="font-bold text-white text-sm truncate">
                      {plot.title}
                    </h4>
                    <p className="text-slate-400 text-[11px] mt-0.5">
                      {plot.subdistrict}, {plot.district}, {plot.province}
                    </p>

                    <div className="grid grid-cols-2 gap-2 mt-3 p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">
                          {isCondoOrJuristicPlot(plot) ? 'พื้นที่ใช้สอย:' : 'เนื้อที่:'}
                        </span>
                        <span className="font-semibold text-slate-200">
                          {formatAreaOrCondo(plot)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">ต้นทุนรวม:</span>
                        <span className="font-semibold font-mono text-emerald-400">
                          {formatCurrency(plot.totalCost)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <button
                      onClick={() => onSelectPlot(plot)}
                      className="flex-1 py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-center cursor-pointer transition-colors"
                    >
                      ดูข้อมูลแปลง
                    </button>
                    {plot._isApproxCoords && (
                      <button
                        type="button"
                        onClick={() => startInteractivePinning(plot)}
                        className="py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Crosshair className="w-3.5 h-3.5" /> ปักหมุดจริง
                      </button>
                    )}
                    {plot.mapsUrl && (
                      <a
                        href={plot.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-1.5 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Google Maps
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
