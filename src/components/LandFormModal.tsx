import React, { useState, useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { 
  X, 
  Save, 
  Plus, 
  Trash2, 
  Upload, 
  MapPin, 
  Building, 
  Layers, 
  Coins, 
  Calculator, 
  Image as ImageIcon,
  Check,
  AlertCircle,
  Loader2,
  FileSpreadsheet,
  CheckCircle2,
  Printer,
  ExternalLink,
  RefreshCw,
  Scale,
  ShieldCheck,
  Receipt,
  Camera,
  Building2,
  Phone,
  Users,
  Car,
  Key,
  FileCheck,
  Satellite,
  Map as MapIcon,
  Crosshair,
  Navigation,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { LandPlot, SubParcel, LandPlotImage, LandStatus, LandTaxUsageType, CondoInfo, CondoOwnershipQuota, DebtFreeCertStatus } from '../types/land';
import { formatThaiArea, formatCurrency } from '../services/storage';
import { compressImageForStorage } from '../services/dbStorage';
import { calculateLandTax, inferDefaultTaxUsage, TAX_USAGE_CONFIGS } from '../services/landTax';
import { SnapDeedCameraModal } from './SnapDeedCameraModal';
import { triggerPrint } from '../utils/print';
import { isCondoType, isCondoOrJuristicPlot, calculateAnnualCommonFee, getDebtFreeCertMeta, getOwnershipQuotaLabel, formatAreaOrCondo } from '../utils/condo';
import {
  parseCoordinatesFromInput,
  resolveGoogleMapsInput,
  isShortGoogleMapsUrl,
  hydratePlotCoordinates,
  buildGoogleMapsUrl,
  getProvinceDefaultCoords,
} from '../utils/realtimeSync';

interface LandFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (plot: LandPlot) => void;
  onDelete?: (plotId: string) => void;
  initialData?: LandPlot | null;
  nextOrderNumber: number;
  isGoogleAuthed?: boolean;
  googleSheetId?: string;
  onLoginGoogle?: () => void;
  isSyncingSheet?: boolean;
  sheetSyncStatus?: {
    status: 'idle' | 'syncing' | 'success' | 'error';
    message: string;
    sheetUrl?: string;
    lastSynced?: string;
  };
  driveSyncStatus?: {
    status: 'idle' | 'syncing' | 'success' | 'error';
    message: string;
    folderUrl?: string;
    liveFileUrl?: string;
    lastSynced?: string;
  };
  cloudSyncStatus?: {
    status: 'disconnected' | 'connecting' | 'syncing' | 'synced' | 'error';
    lastSyncedAt?: string;
    lastUpdatedBy?: string | null;
    errorMessage?: string;
  };
}

export const LandFormModal: React.FC<LandFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  initialData,
  nextOrderNumber,
  isGoogleAuthed = false,
  googleSheetId,
  onLoginGoogle,
  isSyncingSheet = false,
  sheetSyncStatus,
  driveSyncStatus,
  cloudSyncStatus,
}) => {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [autoSyncSheet, setAutoSyncSheet] = useState<boolean>(true);
  const [isSnapCameraOpen, setIsSnapCameraOpen] = useState(false);

  const getInitialFormData = (data?: LandPlot | null, nextOrder: number = 1): Partial<LandPlot> => {
    if (data) {
      return {
        ...data,
        id: data.id,
        orderNumber: Number(data.orderNumber) || nextOrder,
        purchaseDate: data.purchaseDate || '',
        saleDate: data.saleDate || '',
        title: data.title || '',
        landType: data.landType || 'ที่ดินเปล่า',
        subdistrict: data.subdistrict || '',
        district: data.district || '',
        province: data.province || 'นครสวรรค์',
        primaryDeedNumber: data.primaryDeedNumber || '',
        mapsUrl: data.mapsUrl || '',
        latitude: data.latitude,
        longitude: data.longitude,
        rai: Number(data.rai) || 0,
        ngan: Number(data.ngan) || 0,
        sqWah: Number(data.sqWah) || 0,
        totalRai: Number(data.totalRai) || 0,
        totalSqWah: Number(data.totalSqWah) || 0,
        pricePerRai: Number(data.pricePerRai) || 0,
        pricePerSqWah: Number(data.pricePerSqWah) || 0,
        purchasePrice: Number(data.purchasePrice) || 0,
        taxAndFees: Number(data.taxAndFees) || 0,
        surveyCost: Number(data.surveyCost) || 0,
        otherExpenses: Number(data.otherExpenses) || 0,
        totalCost: Number(data.totalCost) || 0,
        targetSalePrice: Number(data.targetSalePrice) || 0,
        soldPrice: Number(data.soldPrice) || 0,
        commissionFee: Number(data.commissionFee) || 0,
        netReceived: Number(data.netReceived) || 0,
        partiallySoldRai: Number(data.partiallySoldRai) || 0,
        partiallySoldNgan: Number(data.partiallySoldNgan) || 0,
        partiallySoldSqWah: Number(data.partiallySoldSqWah) || 0,
        partiallySoldTotalSqWah: Number(data.partiallySoldTotalSqWah) || 0,
        remainingSqWah: data.remainingSqWah !== undefined && data.remainingSqWah !== null
          ? Number(data.remainingSqWah)
          : (Number(data.totalSqWah) || 0),
        status: data.status || 'holding',
        notes: data.notes || '',
        subParcels: Array.isArray(data.subParcels)
          ? data.subParcels.map((sp) => ({
              id: sp.id || `sp-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
              deedNumber: sp.deedNumber || '',
              rai: Number(sp.rai) || 0,
              ngan: Number(sp.ngan) || 0,
              sqWah: Number(sp.sqWah) || 0,
              totalSqWah: Number(sp.totalSqWah) || 0,
              mapsUrl: sp.mapsUrl || '',
              latitude: sp.latitude,
              longitude: sp.longitude,
              notes: sp.notes || '',
            }))
          : [],
        images: Array.isArray(data.images) ? [...data.images] : [],
        appraisalPrice: data.appraisalPrice !== undefined && data.appraisalPrice !== null ? Number(data.appraisalPrice) : undefined,
        taxUsageType: data.taxUsageType,
        isIndividualOwner: data.isIndividualOwner !== false,
        vacantConsecutiveYears: Number(data.vacantConsecutiveYears) || 0,
        isCondoOrJuristic: Boolean(data.isCondoOrJuristic || isCondoOrJuristicPlot(data)),
        condoInfo: data.condoInfo ? { ...data.condoInfo } : {},
      };
    }
    return {
      id: `plot-${Date.now()}`,
      orderNumber: nextOrder,
      purchaseDate: new Date().toLocaleDateString('th-TH'),
      saleDate: '',
      title: '',
      landType: 'ที่ดินเปล่า',
      subdistrict: '',
      district: '',
      province: 'นครสวรรค์',
      primaryDeedNumber: '',
      mapsUrl: '',
      rai: 0,
      ngan: 0,
      sqWah: 0,
      totalRai: 0,
      totalSqWah: 0,
      pricePerRai: 0,
      pricePerSqWah: 0,
      purchasePrice: 0,
      taxAndFees: 0,
      surveyCost: 0,
      otherExpenses: 0,
      totalCost: 0,
      targetSalePrice: 0,
      soldPrice: 0,
      commissionFee: 0,
      netReceived: 0,
      partiallySoldRai: 0,
      partiallySoldNgan: 0,
      partiallySoldSqWah: 0,
      partiallySoldTotalSqWah: 0,
      remainingSqWah: 0,
      status: 'holding',
      notes: '',
      subParcels: [],
      images: [],
      isIndividualOwner: true,
      vacantConsecutiveYears: 0,
      isCondoOrJuristic: false,
      condoInfo: {},
    };
  };

  const [formData, setFormData] = useState<Partial<LandPlot>>(() => getInitialFormData(initialData, nextOrderNumber));
  const [formError, setFormError] = useState<string | null>(null);
  const formBodyRef = useRef<HTMLDivElement>(null);

  // Inline Satellite Map Pin-Picker State & Refs
  const [showSatellitePicker, setShowSatellitePicker] = useState<boolean>(() => !initialData);
  const [pickerTileType, setPickerTileType] = useState<'satellite' | 'street'>('satellite');
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [mapsResolving, setMapsResolving] = useState<boolean>(false);
  const pickerMapRef = useRef<HTMLDivElement | null>(null);
  const pickerInstanceRef = useRef<L.Map | null>(null);
  const pickerMarkerRef = useRef<L.Marker | null>(null);
  const pickerTileRef = useRef<L.TileLayer | null>(null);
  const pickerLabelRef = useRef<L.TileLayer | null>(null);

  useEffect(() => {
    setFormData(getInitialFormData(initialData, nextOrderNumber));
    setFormError(null);
    setShowSatellitePicker(!initialData || !(initialData?.latitude && initialData?.longitude));
  }, [initialData, nextOrderNumber, isOpen]);

  const applyPickedCoordinates = (lat: number, lng: number) => {
    const fixedLat = Number(lat.toFixed(6));
    const fixedLng = Number(lng.toFixed(6));
    setFormData((prev) => {
      const currentUrl = (prev.mapsUrl || '').trim();
      const shouldUpdateUrl =
        !currentUrl ||
        currentUrl.startsWith('https://www.google.com/maps?q=') ||
        !!parseCoordinatesFromInput(currentUrl);
      return {
        ...prev,
        latitude: fixedLat,
        longitude: fixedLng,
        mapsUrl: shouldUpdateUrl ? buildGoogleMapsUrl(fixedLat, fixedLng) : prev.mapsUrl,
      };
    });
  };

  // Initialize / tear down interactive Satellite Map Pin-Picker inside Form
  useEffect(() => {
    if (!isOpen || !showSatellitePicker || !pickerMapRef.current) return;

    if (pickerInstanceRef.current) {
      pickerInstanceRef.current.remove();
      pickerInstanceRef.current = null;
      pickerMarkerRef.current = null;
      pickerTileRef.current = null;
      pickerLabelRef.current = null;
    }

    const hasCoords =
      typeof formData.latitude === 'number' &&
      typeof formData.longitude === 'number' &&
      !isNaN(formData.latitude) &&
      !isNaN(formData.longitude);

    const [defLat, defLng] = getProvinceDefaultCoords(formData.province);
    const centerLat = hasCoords ? Number(formData.latitude) : defLat;
    const centerLng = hasCoords ? Number(formData.longitude) : defLng;

    const map = L.map(pickerMapRef.current, {
      center: [centerLat, centerLng],
      zoom: hasCoords ? 16 : 11,
      zoomControl: true,
      attributionControl: false,
    });
    pickerInstanceRef.current = map;

    const baseUrl =
      pickerTileType === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    pickerTileRef.current = L.tileLayer(baseUrl, { maxZoom: 19 }).addTo(map);

    if (pickerTileType === 'satellite') {
      pickerLabelRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.9 }
      ).addTo(map);
    }

    const createPinIcon = () =>
      L.divIcon({
        className: 'custom-plot-marker',
        html: `
          <div class="flex flex-col items-center">
            <div class="px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-bold font-mono text-[11px] shadow-xl border-2 border-white whitespace-nowrap">
              #${formData.orderNumber || nextOrderNumber} ปักหมุด
            </div>
            <div class="w-2.5 h-2.5 bg-emerald-500 -mt-1 rotate-45 border border-white"></div>
          </div>
        `,
        iconSize: [72, 36],
        iconAnchor: [36, 30],
      });

    if (hasCoords) {
      const marker = L.marker([centerLat, centerLng], {
        icon: createPinIcon(),
        draggable: true,
      }).addTo(map);
      marker.on('dragend', (ev) => {
        const pos = ev.target.getLatLng();
        applyPickedCoordinates(pos.lat, pos.lng);
      });
      pickerMarkerRef.current = marker;
    }

    map.on('click', (ev) => {
      const { lat, lng } = ev.latlng;
      if (pickerMarkerRef.current) {
        pickerMarkerRef.current.setLatLng([lat, lng]);
      } else {
        const marker = L.marker([lat, lng], {
          icon: createPinIcon(),
          draggable: true,
        }).addTo(map);
        marker.on('dragend', (dragEv) => {
          const pos = dragEv.target.getLatLng();
          applyPickedCoordinates(pos.lat, pos.lng);
        });
        pickerMarkerRef.current = marker;
      }
      applyPickedCoordinates(lat, lng);
    });

    const t = setTimeout(() => {
      map.invalidateSize();
    }, 200);

    return () => {
      clearTimeout(t);
      if (pickerInstanceRef.current) {
        pickerInstanceRef.current.remove();
        pickerInstanceRef.current = null;
        pickerMarkerRef.current = null;
        pickerTileRef.current = null;
        pickerLabelRef.current = null;
      }
    };
  }, [isOpen, showSatellitePicker, pickerTileType]);

  // Synchronize picker marker when coordinates change via text input / Google Maps link
  useEffect(() => {
    const map = pickerInstanceRef.current;
    if (!isOpen || !showSatellitePicker || !map) return;

    const hasCoords =
      typeof formData.latitude === 'number' &&
      typeof formData.longitude === 'number' &&
      !isNaN(formData.latitude) &&
      !isNaN(formData.longitude);

    if (!hasCoords) {
      if (pickerMarkerRef.current) {
        map.removeLayer(pickerMarkerRef.current);
        pickerMarkerRef.current = null;
      }
      return;
    }

    const lat = Number(formData.latitude);
    const lng = Number(formData.longitude);

    if (pickerMarkerRef.current) {
      const cur = pickerMarkerRef.current.getLatLng();
      if (Math.abs(cur.lat - lat) > 0.00001 || Math.abs(cur.lng - lng) > 0.00001) {
        pickerMarkerRef.current.setLatLng([lat, lng]);
        map.panTo([lat, lng]);
      }
    } else {
      const markerIcon = L.divIcon({
        className: 'custom-plot-marker',
        html: `
          <div class="flex flex-col items-center">
            <div class="px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-bold font-mono text-[11px] shadow-xl border-2 border-white whitespace-nowrap">
              #${formData.orderNumber || nextOrderNumber} ปักหมุด
            </div>
            <div class="w-2.5 h-2.5 bg-emerald-500 -mt-1 rotate-45 border border-white"></div>
          </div>
        `,
        iconSize: [72, 36],
        iconAnchor: [36, 30],
      });
      const marker = L.marker([lat, lng], { icon: markerIcon, draggable: true }).addTo(map);
      marker.on('dragend', (dragEv) => {
        const pos = dragEv.target.getLatLng();
        applyPickedCoordinates(pos.lat, pos.lng);
      });
      pickerMarkerRef.current = marker;
      map.setView([lat, lng], 16);
    }
  }, [formData.latitude, formData.longitude, isOpen, showSatellitePicker]);

  // Auto-pan picker map when user types/changes province (and no exact pin coords exist yet)
  useEffect(() => {
    const map = pickerInstanceRef.current;
    if (!isOpen || !showSatellitePicker || !map) return;
    const hasCoords =
      typeof formData.latitude === 'number' &&
      typeof formData.longitude === 'number' &&
      !isNaN(formData.latitude) &&
      !isNaN(formData.longitude);
    if (hasCoords) return;

    const timer = setTimeout(() => {
      const [lat, lng] = getProvinceDefaultCoords(formData.province);
      pickerInstanceRef.current?.setView([lat, lng], 11);
    }, 300);
    return () => clearTimeout(timer);
  }, [formData.province, isOpen, showSatellitePicker, formData.latitude, formData.longitude]);

  const handleJumpPickerToProvince = () => {
    const [lat, lng] = getProvinceDefaultCoords(formData.province);
    if (pickerInstanceRef.current) {
      pickerInstanceRef.current.flyTo([lat, lng], 12, { duration: 0.8 });
    }
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setFormError('เบราว์เซอร์ไม่รองรับการดึงพิกัด GPS อัตโนมัติ');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const { latitude: lat, longitude: lng } = pos.coords;
        applyPickedCoordinates(lat, lng);
        if (pickerInstanceRef.current) {
          pickerInstanceRef.current.flyTo([lat, lng], 17, { duration: 0.8 });
        }
      },
      () => {
        setGpsLoading(false);
        setFormError('ไม่สามารถเข้าถึงตำแหน่ง GPS ปัจจุบันได้ กรุณาคลิกปักหมุดบนแผนที่ดาวเทียมแทน');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  if (!isOpen) return null;

  const safeLocaleNumber = (val: any): string => {
    const num = Number(val);
    if (isNaN(num)) return '0';
    return num.toLocaleString('th-TH');
  };

  // Auto-calculation functions
  const recalculateAreaAndPrices = (updates: Partial<LandPlot>) => {
    const current = { ...formData, ...updates };

    const rai = Number(current.rai) || 0;
    const ngan = Number(current.ngan) || 0;
    const sqWah = Number(current.sqWah) || 0;
    const totalSqWah = rai * 400 + ngan * 100 + sqWah;
    const totalRai = totalSqWah / 400;

    const purchasePrice = Number(current.purchasePrice) || 0;
    const taxAndFees = Number(current.taxAndFees) || 0;
    const surveyCost = Number(current.surveyCost) || 0;
    const otherExpenses = Number(current.otherExpenses) || 0;
    const totalCost = purchasePrice + taxAndFees + surveyCost + otherExpenses;

    const pricePerSqWah = totalSqWah > 0 ? Math.round(purchasePrice / totalSqWah) : 0;
    const pricePerRai = totalRai > 0 ? Math.round(purchasePrice / totalRai) : 0;

    // Condo auto calculations
    const nextCondo: CondoInfo = { ...(current.condoInfo || {}) };
    const areaSqm = Number(nextCondo.usableAreaSqm) || 0;
    const feePerSqm = Number(nextCondo.commonFeePerSqm) || 0;
    if (areaSqm > 0) {
      nextCondo.pricePerSqm = Math.round(purchasePrice / areaSqm);
    } else {
      nextCondo.pricePerSqm = 0;
    }
    if (feePerSqm > 0 && areaSqm > 0) {
      nextCondo.annualCommonFee = Math.round(feePerSqm * areaSqm * 12);
    }

    // Sales net calculation
    const soldPrice = Number(current.soldPrice) || 0;
    const commissionFee = Number(current.commissionFee) || 0;
    const netReceived = soldPrice > 0 ? soldPrice - commissionFee : Number(current.netReceived) || 0;

    setFormData({
      ...current,
      condoInfo: nextCondo,
      totalSqWah,
      totalRai: Number(totalRai.toFixed(4)),
      totalCost,
      pricePerSqWah,
      pricePerRai,
      netReceived,
    });
  };

  const updateCondoInfo = (updates: Partial<CondoInfo>) => {
    const nextCondo: CondoInfo = { ...(formData.condoInfo || {}), ...updates };
    const purchasePrice = Number(formData.purchasePrice) || 0;
    const areaSqm = Number(nextCondo.usableAreaSqm) || 0;
    const feePerSqm = Number(nextCondo.commonFeePerSqm) || 0;

    if (areaSqm > 0) {
      nextCondo.pricePerSqm = Math.round(purchasePrice / areaSqm);
    } else {
      nextCondo.pricePerSqm = 0;
    }

    if (updates.annualCommonFee === undefined && feePerSqm > 0 && areaSqm > 0) {
      nextCondo.annualCommonFee = Math.round(feePerSqm * areaSqm * 12);
    }

    setFormData({
      ...formData,
      isCondoOrJuristic: true,
      condoInfo: nextCondo,
    });
  };

  const showCondoSection = Boolean(formData.isCondoOrJuristic || isCondoType(formData.landType));
  const condoData = formData.condoInfo || {};
  const computedAnnualCommonFee = calculateAnnualCommonFee(condoData);
  const computedMonthlyCommonFee = computedAnnualCommonFee > 0 ? Math.round(computedAnnualCommonFee / 12) : 0;
  const computedPricePerSqm =
    (Number(condoData.usableAreaSqm) || 0) > 0
      ? Math.round((Number(formData.purchasePrice) || 0) / Number(condoData.usableAreaSqm))
      : 0;
  const grossRentalYield =
    (Number(condoData.monthlyRentIncome) || 0) > 0 && ((Number(formData.totalCost) || Number(formData.purchasePrice) || 0) > 0)
      ? ((Number(condoData.monthlyRentIncome) * 12) / (Number(formData.totalCost) || Number(formData.purchasePrice))) * 100
      : 0;

  const handleSubParcelAdd = () => {
    const newSp: SubParcel = {
      id: `sp-${Date.now()}`,
      deedNumber: '',
      rai: 0,
      ngan: 0,
      sqWah: 0,
      totalSqWah: 0,
      mapsUrl: '',
      notes: '',
    };
    setFormData({
      ...formData,
      subParcels: [...(formData.subParcels || []), newSp],
    });
  };

  const handleSubParcelUpdate = (id: string, updates: Partial<SubParcel>) => {
    let enrichedUpdates = { ...updates };
    if (typeof updates.mapsUrl === 'string') {
      const parsed = parseCoordinatesFromInput(updates.mapsUrl);
      if (parsed) {
        const fixedLat = Number(parsed.lat.toFixed(6));
        const fixedLng = Number(parsed.lng.toFixed(6));
        const isPlainCoords = /^-?\d/.test(updates.mapsUrl.trim());
        enrichedUpdates = {
          ...enrichedUpdates,
          mapsUrl: isPlainCoords ? buildGoogleMapsUrl(fixedLat, fixedLng) : updates.mapsUrl,
          latitude: fixedLat,
          longitude: fixedLng,
        };
      } else if (isShortGoogleMapsUrl(updates.mapsUrl)) {
        const targetUrl = updates.mapsUrl;
        resolveGoogleMapsInput(targetUrl).then((resolved) => {
          if (!resolved) return;
          setFormData((prev) => ({
            ...prev,
            subParcels: (prev.subParcels || []).map((item) =>
              item.id === id && item.mapsUrl === targetUrl
                ? { ...item, latitude: resolved.lat, longitude: resolved.lng }
                : item
            ),
          }));
        });
      }
    }

    const updated = (formData.subParcels || []).map((sp) => {
      if (sp.id === id) {
        const next = { ...sp, ...enrichedUpdates };
        const totalSqWah = (Number(next.rai) || 0) * 400 + (Number(next.ngan) || 0) * 100 + (Number(next.sqWah) || 0);
        return { ...next, totalSqWah };
      }
      return sp;
    });
    setFormData({ ...formData, subParcels: updated });
  };

  const handleSubParcelRemove = (id: string) => {
    setFormData({
      ...formData,
      subParcels: (formData.subParcels || []).filter((sp) => sp.id !== id),
    });
  };

  // Image Upload handler with image compression to prevent memory overflow
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    for (const file of Array.from(files)) {
      try {
        const compressedUrl = await compressImageForStorage(file, 1600, 0.82);
        const newImage: LandPlotImage = {
          id: `img-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          url: compressedUrl,
          title: file.name.replace(/\.[^/.]+$/, ''),
          type: 'deed',
          uploadedAt: new Date().toISOString(),
        };
        setFormData((prev) => ({
          ...prev,
          images: [...(prev.images || []), newImage],
        }));
      } catch (err) {
        console.warn('Image processing error:', err);
      }
    }
  };

  const handleImageDelete = (imgId: string) => {
    setFormData((prev) => ({
      ...prev,
      images: (prev.images || []).filter((img) => img.id !== imgId),
    }));
  };

  const handleSnapDeedCapture = (base64Url: string, title: string) => {
    const newImage: LandPlotImage = {
      id: `img-snap-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      url: base64Url,
      title: title || (formData.primaryDeedNumber ? `โฉนด ${formData.primaryDeedNumber}` : `รูปถ่ายโฉนด (${new Date().toLocaleDateString('th-TH')})`),
      type: 'deed',
      category: 'deed',
      uploadedAt: new Date().toISOString(),
    };
    setFormData((prev) => ({
      ...prev,
      images: [...(prev.images || []), newImage],
    }));
  };

  // Live Land and Building Tax Calculation for this plot
  const liveTaxResult = useMemo(() => {
    const appraisal = Number(formData.appraisalPrice) > 0 
      ? Number(formData.appraisalPrice) 
      : (Number(formData.purchasePrice) || 0);
    const usageType = formData.taxUsageType || inferDefaultTaxUsage(formData.landType);
    const isIndividual = formData.isIndividualOwner !== false;
    const vacantYears = Number(formData.vacantConsecutiveYears) || 0;

    return calculateLandTax({
      appraisalPrice: appraisal,
      usageType,
      isIndividualOwner: isIndividual,
      vacantYears,
      monthsHeld: 12,
    });
  }, [formData.appraisalPrice, formData.purchasePrice, formData.taxUsageType, formData.landType, formData.isIndividualOwner, formData.vacantConsecutiveYears]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title?.trim()) {
      setFormError('กรุณาระบุรายละเอียดหรือชื่อแปลงที่ดิน');
      formBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setFormError(null);

    const appraisal = Number(formData.appraisalPrice) > 0 
      ? Number(formData.appraisalPrice) 
      : (Number(formData.purchasePrice) || 0);
    const usageType = formData.taxUsageType || inferDefaultTaxUsage(formData.landType);
    const isIndividual = formData.isIndividualOwner !== false;
    const vacantYears = Number(formData.vacantConsecutiveYears) || 0;

    let currentLogs = [...(formData.activityLog || initialData?.activityLog || [])];
    if (!initialData) {
      currentLogs.push({
        id: `act-${Date.now()}`,
        action: 'create',
        fromStatus: 'draft',
        toStatus: formData.status || 'holding',
        status: formData.status || 'holding',
        timestamp: new Date().toISOString(),
        note: `สร้างแปลงที่ดินใหม่ "${formData.title}"`,
      });
    } else if (initialData.status !== formData.status && formData.status) {
      currentLogs.push({
        id: `act-${Date.now()}`,
        action: 'status_change',
        fromStatus: initialData.status,
        toStatus: formData.status,
        status: formData.status,
        timestamp: new Date().toISOString(),
        note: `แก้ไขสถานะแปลงจาก "${initialData.status}" เป็น "${formData.status}"`,
      });
    }

    const hasValidCoords =
      typeof formData.latitude === 'number' &&
      typeof formData.longitude === 'number' &&
      !isNaN(formData.latitude) &&
      !isNaN(formData.longitude);

    const autoMapsUrl: string =
      hasValidCoords && !formData.mapsUrl?.trim()
        ? buildGoogleMapsUrl(Number(formData.latitude), Number(formData.longitude))
        : (formData.mapsUrl || '');

    const finalPlot: LandPlot = hydratePlotCoordinates({
      ...(formData as LandPlot),
      id: formData.id || `plot-${Date.now()}`,
      orderNumber: Number(formData.orderNumber) || nextOrderNumber,
      mapsUrl: autoMapsUrl,
      appraisalPrice: appraisal,
      taxUsageType: usageType,
      isIndividualOwner: isIndividual,
      vacantConsecutiveYears: vacantYears,
      annualLandTax: liveTaxResult.annualTax,
      activityLog: currentLogs,
      updatedAt: new Date().toISOString(),
    });

    onSave(finalPlot);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm print:static print:p-0 print:bg-transparent print:z-auto print:block">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col min-w-0 print:hidden">
        {/* Modal Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 bg-slate-800/60 z-20 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Building className="w-5 h-5 text-emerald-400 shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-white truncate">
              {initialData ? `แก้ไขแปลงที่ดิน #${formData.orderNumber}: ${formData.title}` : 'เพิ่มแปลงที่ดินใหม่ในพอร์ต'}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => triggerPrint('portrait')}
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400/30 text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-indigo-600/25 transition-all cursor-pointer"
              title="พิมพ์รายงานสรุปข้อมูลแปลงที่ดินนี้ (A4 PDF / Print)"
            >
              <Printer className="w-3.5 h-3.5 text-white" />
              <span className="hidden sm:inline">พิมพ์รายงาน</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-700/60 rounded-lg transition-colors cursor-pointer"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Form Wrapper: Scrollable Body + Always-Visible Fixed Footer */}
        <form id="land-plot-form" noValidate onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div ref={formBodyRef} className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-6 text-xs sm:text-sm min-w-0">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{formError}</span>
            </div>
          )}

          {/* Firebase + Google Drive & Sheets Auto-Sync Notification Card */}
          <div className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start sm:items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/20">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-200">
                    อัปเดตข้อมูลเข้า Google Drive &amp; Firebase ทันทีเมื่อกดบันทึก
                  </span>
                  {isGoogleAuthed && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-mono text-[10px] font-semibold border border-emerald-500/30">
                      <CheckCircle2 className="w-3 h-3" /> {cloudSyncStatus?.status === 'synced' ? 'Firebase Live' : 'เชื่อมต่อ Google แล้ว'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isGoogleAuthed
                    ? 'เมื่อกดปุ่มบันทึก ระบบจะให้ยืนยันและอัปเดตข้อมูลล่าสุดเข้า Google Drive (Land_Portfolio_Live_Sync.json + โฟลเดอร์แปลง), Firebase Firestore และ Google Sheets ทันที'
                    : 'กดบันทึกแล้วระบบจะให้เชื่อมต่อบัญชี Google เพื่ออัปเดตเข้า Google Drive และ Firebase Firestore ได้ทันที'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {driveSyncStatus?.folderUrl && (
                <a
                  href={driveSyncStatus.folderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/30 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>เปิด Drive</span>
                </a>
              )}
              {isGoogleAuthed && googleSheetId && (
                <a
                  href={`https://docs.google.com/spreadsheets/d/${googleSheetId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 hover:text-emerald-300 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>เปิด Google Sheet</span>
                </a>
              )}
              {!isGoogleAuthed && onLoginGoogle && (
                <button
                  type="button"
                  onClick={onLoginGoogle}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  เข้าสู่ระบบ Google
                </button>
              )}
            </div>
          </div>

          {/* Section 1: Basic Information */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
              <Layers className="w-4 h-4" /> 1. ข้อมูลพื้นฐานและทำเลที่ตั้ง
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">ลำดับ (#)</label>
                <input
                  type="number"
                  value={formData.orderNumber || ''}
                  onChange={(e) => setFormData({ ...formData, orderNumber: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
                  required
                />
              </div>

              <div className="sm:col-span-6">
                <label className="block text-xs text-slate-400 mb-1">รายละเอียดที่ดิน / ชื่อแปลง *</label>
                <input
                  type="text"
                  placeholder="เช่น ที่ดินนครสวรรค์ จากสมยศ, บ้านมัณฑนา วัชรพล 2"
                  value={formData.title || ''}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-medium"
                  required
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs text-slate-400 mb-1">ประเภทเอกสารสิทธิ์ / ที่ดิน</label>
                <select
                  value={formData.landType || 'ที่ดินเปล่า'}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    const condoFlag = isCondoType(nextType);
                    setFormData({
                      ...formData,
                      landType: nextType,
                      isCondoOrJuristic: condoFlag ? true : formData.isCondoOrJuristic,
                    });
                  }}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="ที่ดินเปล่า">ที่ดินเปล่า</option>
                  <option value="ที่ดินเปล่า (แบ่งโฉนด)">ที่ดินเปล่า (แบ่งโฉนด)</option>
                  <option value="บ้านพร้อมที่ดิน">บ้านพร้อมที่ดิน</option>
                  <option value="คอนโดมิเนียม / ห้องชุด">คอนโดมิเนียม / ห้องชุด</option>
                  <option value="ห้องชุดพาณิชย์">ห้องชุดพาณิชย์</option>
                  <option value="ขายฝาก">ขายฝาก</option>
                  <option value="น.ส.3">น.ส.3</option>
                  <option value="อาคารพาณิชย์/ตึกแถว">อาคารพาณิชย์/ตึกแถว</option>
                  <option value="อื่นๆ">อื่นๆ</option>
                </select>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs text-slate-400 mb-1">ตำบล/แขวง</label>
                <input
                  type="text"
                  placeholder="เช่น พระนอน, ท่าแร้ง"
                  value={formData.subdistrict || ''}
                  onChange={(e) => setFormData({ ...formData, subdistrict: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs text-slate-400 mb-1">อำเภอ/เขต</label>
                <input
                  type="text"
                  placeholder="เช่น เมืองนครสวรรค์, บางเขน"
                  value={formData.district || ''}
                  onChange={(e) => setFormData({ ...formData, district: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs text-slate-400 mb-1">จังหวัด</label>
                <input
                  type="text"
                  placeholder="เช่น นครสวรรค์, กรุงเทพฯ, เพชรบูรณ์"
                  value={formData.province || ''}
                  onChange={(e) => setFormData({ ...formData, province: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs text-slate-400 mb-1">เลขที่ดิน / เลขที่โฉนดหลัก</label>
                <input
                  type="text"
                  placeholder="เช่น 140845, 139809"
                  value={formData.primaryDeedNumber || ''}
                  onChange={(e) => setFormData({ ...formData, primaryDeedNumber: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div className="sm:col-span-8">
                <label className="block text-xs text-slate-400 mb-1 flex items-center justify-between gap-2">
                  <span>ลิงก์ตำแหน่ง Google Maps หรือวางพิกัด (เช่น 15.6835, 100.2285)</span>
                  {mapsResolving && (
                    <span className="text-[11px] text-cyan-400 flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> กำลังดึงพิกัดอัตโนมัติ...
                    </span>
                  )}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="https://maps.app.goo.gl/... หรือ https://maps.google.com/?q=15.6835,100.2285"
                    value={formData.mapsUrl || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const parsed = parseCoordinatesFromInput(val);
                      if (parsed) {
                        const fixedLat = Number(parsed.lat.toFixed(6));
                        const fixedLng = Number(parsed.lng.toFixed(6));
                        const isPlainCoords = /^-?\d/.test(val.trim());
                        setMapsResolving(false);
                        setFormData({
                          ...formData,
                          mapsUrl: isPlainCoords ? buildGoogleMapsUrl(fixedLat, fixedLng) : val,
                          latitude: fixedLat,
                          longitude: fixedLng,
                        });
                        if (pickerInstanceRef.current) {
                          pickerInstanceRef.current.flyTo([fixedLat, fixedLng], 16, { duration: 0.7 });
                        }
                      } else {
                        setFormData({ ...formData, mapsUrl: val });
                        if (isShortGoogleMapsUrl(val)) {
                          setMapsResolving(true);
                          const snapshot = val;
                          resolveGoogleMapsInput(snapshot).then((resolved) => {
                            setMapsResolving(false);
                            if (!resolved) return;
                            setFormData((prev) =>
                              prev.mapsUrl === snapshot
                                ? { ...prev, latitude: resolved.lat, longitude: resolved.lng }
                                : prev
                            );
                            if (pickerInstanceRef.current) {
                              pickerInstanceRef.current.flyTo([resolved.lat, resolved.lng], 16, { duration: 0.7 });
                            }
                          });
                        } else {
                          setMapsResolving(false);
                        }
                      }
                    }}
                    className="flex-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 text-xs font-mono"
                  />
                  {formData.mapsUrl && (
                    <a
                      href={formData.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-400 border border-slate-700 flex items-center gap-1"
                      title="เปิดลิงก์ตำแหน่งใน Google Maps"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              <div className="sm:col-span-6">
                <label className="block text-xs text-slate-400 mb-1">พิกัดละติจูด (Latitude)</label>
                <input
                  type="number"
                  step="any"
                  placeholder="เช่น 15.6835"
                  value={formData.latitude ?? ''}
                  onChange={(e) => {
                    const nextLat = e.target.value === '' ? undefined : parseFloat(e.target.value);
                    const curLng = formData.longitude;
                    const nextUrl =
                      typeof nextLat === 'number' && !isNaN(nextLat) && typeof curLng === 'number' && !isNaN(curLng) &&
                      (!formData.mapsUrl?.trim() || formData.mapsUrl.startsWith('https://www.google.com/maps?q='))
                        ? buildGoogleMapsUrl(nextLat, curLng)
                        : formData.mapsUrl;
                    setFormData({ ...formData, latitude: nextLat, mapsUrl: nextUrl });
                  }}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono text-xs"
                />
              </div>

              <div className="sm:col-span-6">
                <label className="block text-xs text-slate-400 mb-1">พิกัดลองจิจูด (Longitude)</label>
                <input
                  type="number"
                  step="any"
                  placeholder="เช่น 100.2285"
                  value={formData.longitude ?? ''}
                  onChange={(e) => {
                    const nextLng = e.target.value === '' ? undefined : parseFloat(e.target.value);
                    const curLat = formData.latitude;
                    const nextUrl =
                      typeof curLat === 'number' && !isNaN(curLat) && typeof nextLng === 'number' && !isNaN(nextLng) &&
                      (!formData.mapsUrl?.trim() || formData.mapsUrl.startsWith('https://www.google.com/maps?q='))
                        ? buildGoogleMapsUrl(curLat, nextLng)
                        : formData.mapsUrl;
                    setFormData({ ...formData, longitude: nextLng, mapsUrl: nextUrl });
                  }}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono text-xs"
                />
              </div>

              {/* Interactive Inline Satellite Pin Picker */}
              <div className="sm:col-span-12 rounded-xl bg-slate-950/70 border border-emerald-500/30 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSatellitePicker((v) => !v)}
                    className="flex items-center gap-2 text-xs font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                  >
                    <Satellite className="w-4 h-4 text-emerald-400" />
                    <span>ปักหมุดพิกัดบนแผนที่ดาวเทียม (อัปเดตเข้าแผนที่พอร์ตอัตโนมัติ)</span>
                    {typeof formData.latitude === 'number' && typeof formData.longitude === 'number' ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono text-[10px]">
                        {formData.latitude.toFixed(5)}, {formData.longitude.toFixed(5)}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px]">
                        ยังไม่ได้ปักหมุด
                      </span>
                    )}
                    {showSatellitePicker ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {showSatellitePicker && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPickerTileType((t) => (t === 'satellite' ? 'street' : 'satellite'))}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 flex items-center gap-1 cursor-pointer"
                      >
                        {pickerTileType === 'satellite' ? <MapIcon className="w-3 h-3" /> : <Satellite className="w-3 h-3" />}
                        <span>{pickerTileType === 'satellite' ? 'แผนที่ถนน' : 'ภาพดาวเทียม'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleJumpPickerToProvince}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1 cursor-pointer"
                        title={`เลื่อนแผนที่ไปยังจังหวัด ${formData.province || 'นครสวรรค์'}`}
                      >
                        <Navigation className="w-3 h-3 text-emerald-400" />
                        <span>ไปที่ {formData.province || 'นครสวรรค์'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleUseCurrentGps}
                        disabled={gpsLoading}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {gpsLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Crosshair className="w-3 h-3" />}
                        <span>GPS ปัจจุบัน</span>
                      </button>
                      {(formData.latitude !== undefined || formData.longitude !== undefined) && (
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, latitude: undefined, longitude: undefined })}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-950/50 text-slate-400 hover:text-rose-300 border border-slate-700 cursor-pointer"
                          title="ล้างพิกัดหมุด"
                        >
                          ล้างหมุด
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {showSatellitePicker && (
                  <div className="relative">
                    <div ref={pickerMapRef} className="w-full h-56 sm:h-64 z-10 cursor-crosshair" />
                    <div className="px-3 py-1.5 bg-slate-900/95 border-t border-slate-800 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                      <span>คลิกตำแหน่งบนภาพดาวเทียมหรือลากหมุดสีเขียว เพื่อกำหนดพิกัดจริงของแปลง</span>
                      <span className="font-mono text-emerald-400">
                        {typeof formData.latitude === 'number' && typeof formData.longitude === 'number'
                          ? `${formData.latitude.toFixed(6)}° N, ${formData.longitude.toFixed(6)}° E`
                          : 'คลิกบนแผนที่เพื่อปักหมุด'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Toggle for Condo / Juristic Person section */}
            <div className="pt-2">
              <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-cyan-500/40 cursor-pointer select-none transition-colors">
                <input
                  type="checkbox"
                  checked={showCondoSection}
                  onChange={(e) => setFormData({ ...formData, isCondoOrJuristic: e.target.checked })}
                  className="w-4 h-4 rounded text-cyan-500 bg-slate-800 border-slate-600 focus:ring-0"
                />
                <Building2 className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-semibold text-slate-200">
                  บันทึกข้อมูลคอนโดมิเนียม / ห้องชุด &amp; นิติบุคคลอาคารชุด (อ.ช.2 / ค่าส่วนกลาง / ใบปลอดหนี้)
                </span>
              </label>
            </div>
          </div>

          {/* Section 1.5: Condominium & Juristic Person Section */}
          {showCondoSection && (
            <div className="space-y-4 pt-4 border-t border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                  <Building2 className="w-4 h-4" /> ข้อมูลคอนโดมิเนียม &amp; นิติบุคคลอาคารชุด (Condominium &amp; Juristic Person)
                </h3>
                <span className="text-[11px] text-slate-400">
                  รองรับหนังสือกรรมสิทธิ์ห้องชุด (อ.ช.2) ค่าส่วนกลาง และผู้จัดการนิติบุคคล
                </span>
              </div>

              {/* Sub-card A: Condo Unit Specs */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-cyan-500/25 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5" /> ก. ข้อมูลห้องชุด / อาคารชุด (อ.ช. 2)
                  </span>
                  {computedPricePerSqm > 0 && (
                    <span className="text-[11px] font-mono font-semibold text-emerald-400">
                      เฉลี่ย {computedPricePerSqm.toLocaleString('th-TH')} บาท/ตร.ม.
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5">
                    <label className="block text-xs text-slate-400 mb-1">ชื่อโครงการคอนโดมิเนียม</label>
                    <input
                      type="text"
                      placeholder="เช่น Life Asoke Rama 9, Noble BE19"
                      value={condoData.projectName || ''}
                      onChange={(e) => updateCondoInfo({ projectName: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">อาคาร / ตึก</label>
                    <input
                      type="text"
                      placeholder="เช่น อาคาร A, Tower B"
                      value={condoData.buildingOrTower || ''}
                      onChange={(e) => updateCondoInfo({ buildingOrTower: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">ชั้นที่</label>
                    <input
                      type="text"
                      placeholder="เช่น 18"
                      value={condoData.floorNumber || ''}
                      onChange={(e) => updateCondoInfo({ floorNumber: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">เลขที่ห้องชุด</label>
                    <input
                      type="text"
                      placeholder="เช่น 188/45"
                      value={condoData.unitNumber || ''}
                      onChange={(e) => updateCondoInfo({ unitNumber: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-slate-400">เลขที่ อ.ช. 2 (กรรมสิทธิ์ห้องชุด)</label>
                      {condoData.condoDeedNumber && (
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, primaryDeedNumber: condoData.condoDeedNumber })}
                          className="text-[10px] text-cyan-400 hover:underline cursor-pointer"
                        >
                          คัดลอกไปโฉนดหลัก
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="เช่น 456/2564"
                      value={condoData.condoDeedNumber || ''}
                      onChange={(e) => updateCondoInfo({ condoDeedNumber: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">พื้นที่ใช้สอย (ตร.ม.)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="เช่น 35.5"
                      value={condoData.usableAreaSqm ?? ''}
                      onChange={(e) =>
                        updateCondoInfo({
                          usableAreaSqm: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-cyan-300 focus:outline-none focus:border-cyan-500 font-mono font-bold"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">รูปแบบห้อง</label>
                    <select
                      value={condoData.roomLayout || ''}
                      onChange={(e) => updateCondoInfo({ roomLayout: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500 cursor-pointer"
                    >
                      <option value="">-- เลือกรูปแบบ --</option>
                      <option value="Studio">Studio (สตูดิโอ)</option>
                      <option value="1 Bedroom">1 Bedroom (1 ห้องนอน)</option>
                      <option value="1 Bedroom Plus">1 Bedroom Plus</option>
                      <option value="2 Bedrooms">2 Bedrooms (2 ห้องนอน)</option>
                      <option value="3 Bedrooms+">3 Bedrooms ขึ้นไป</option>
                      <option value="Duplex / Loft">Duplex / Loft</option>
                      <option value="Penthouse">Penthouse</option>
                      <option value="ห้องชุดพาณิชย์ / ร้านค้า">ห้องชุดพาณิชย์ / ร้านค้า</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">โควตาถือครอง</label>
                    <select
                      value={condoData.ownershipQuota || 'thai'}
                      onChange={(e) => updateCondoInfo({ ownershipQuota: e.target.value as CondoOwnershipQuota })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500 cursor-pointer"
                    >
                      <option value="thai">โควตาไทย (51%)</option>
                      <option value="foreign">โควตาต่างชาติ (49%)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-6">
                    <label className="block text-xs text-slate-400 mb-1 flex items-center gap-1">
                      <Car className="w-3 h-3 text-slate-400" /> สิทธิ์ที่จอดรถ (Parking Rights)
                    </label>
                    <input
                      type="text"
                      placeholder="เช่น 1 คัน (ไม่ประจำช่อง) หรือ 2 คัน Fixed"
                      value={condoData.parkingRights || ''}
                      onChange={(e) => updateCondoInfo({ parkingRights: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div className="sm:col-span-6">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-slate-400">ค่าเช่าคาดหวัง/รับจริง (บาท/เดือน)</label>
                      {grossRentalYield > 0 && (
                        <span className="text-[10px] font-mono font-bold text-emerald-400">
                          Gross Yield ~{grossRentalYield.toFixed(2)}%/ปี
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="เช่น 18000"
                      value={condoData.monthlyRentIncome ?? ''}
                      onChange={(e) =>
                        updateCondoInfo({
                          monthlyRentIncome: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-emerald-300 focus:outline-none focus:border-cyan-500 font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Sub-card B: Juristic Person */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-indigo-500/25 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-800 pb-2">
                  <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" /> ข. ข้อมูลนิติบุคคลอาคารชุด (Condominium Juristic Person)
                  </span>
                  {computedAnnualCommonFee > 0 && (
                    <span className="text-[11px] font-mono font-semibold text-amber-300">
                      ค่าส่วนกลาง: {computedMonthlyCommonFee.toLocaleString('th-TH')} บ./เดือน • {computedAnnualCommonFee.toLocaleString('th-TH')} บ./ปี
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-6">
                    <label className="block text-xs text-slate-400 mb-1">ชื่อนิติบุคคลอาคารชุด</label>
                    <input
                      type="text"
                      placeholder="เช่น นิติบุคคลอาคารชุด ไลฟ์ อโศก พระราม 9"
                      value={condoData.juristicName || ''}
                      onChange={(e) => updateCondoInfo({ juristicName: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">เลขทะเบียนนิติบุคคลอาคารชุด</label>
                    <input
                      type="text"
                      placeholder="เช่น นบ. 01075..."
                      value={condoData.juristicRegNumber || ''}
                      onChange={(e) => updateCondoInfo({ juristicRegNumber: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">ผู้จัดการนิติบุคคล / ผู้ดูแล</label>
                    <input
                      type="text"
                      placeholder="ชื่อผู้จัดการอาคาร"
                      value={condoData.juristicManagerName || ''}
                      onChange={(e) => updateCondoInfo({ juristicManagerName: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-xs text-slate-400 mb-1 flex items-center gap-1">
                      <Phone className="w-3 h-3 text-slate-400" /> เบอร์โทรศัพท์สำนักงานนิติบุคคล
                    </label>
                    <input
                      type="text"
                      placeholder="เช่น 02-123-4567"
                      value={condoData.juristicPhone || ''}
                      onChange={(e) => updateCondoInfo({ juristicPhone: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-xs text-slate-400 mb-1">อีเมล / Line Official นิติบุคคล</label>
                    <input
                      type="text"
                      placeholder="เช่น juristic@condo.com หรือ @lineid"
                      value={condoData.juristicEmail || ''}
                      onChange={(e) => updateCondoInfo({ juristicEmail: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-xs text-slate-400 mb-1">เงินกองทุนแรกเข้า (Sinking Fund / บาท)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="เช่น 25000"
                      value={condoData.sinkingFundPaid ?? ''}
                      onChange={(e) =>
                        updateCondoInfo({
                          sinkingFundPaid: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">ค่าส่วนกลาง (บาท/ตร.ม./เดือน)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="เช่น 55"
                      value={condoData.commonFeePerSqm ?? ''}
                      onChange={(e) =>
                        updateCondoInfo({
                          commonFeePerSqm: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-amber-300 focus:outline-none focus:border-indigo-500 font-mono font-bold"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">ค่าส่วนกลางรวมต่อปี (บาท/ปี)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="คำนวณอัตโนมัติ หรือระบุเอง"
                      value={condoData.annualCommonFee ?? ''}
                      onChange={(e) =>
                        updateCondoInfo({
                          annualCommonFee: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-amber-200 focus:outline-none focus:border-indigo-500 font-mono font-semibold"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">ชำระค่าส่วนกลางถึงวันที่ / งวด</label>
                    <input
                      type="text"
                      placeholder="เช่น 31/12/2569"
                      value={condoData.commonFeePaidUntil || ''}
                      onChange={(e) => updateCondoInfo({ commonFeePaidUntil: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1 flex items-center gap-1">
                      <FileCheck className="w-3 h-3 text-emerald-400" /> สถานะใบปลอดหนี้ส่วนกลาง
                    </label>
                    <select
                      value={condoData.debtFreeCertStatus || 'not_requested'}
                      onChange={(e) => updateCondoInfo({ debtFreeCertStatus: e.target.value as DebtFreeCertStatus })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      <option value="not_requested">ยังไม่ยื่นขอ</option>
                      <option value="requested">อยู่ระหว่างยื่นขอ</option>
                      <option value="issued">ออกใบปลอดหนี้แล้ว (พร้อมโอน)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-xs text-slate-400 mb-1">วันที่ออก / หมดอายุใบปลอดหนี้</label>
                    <input
                      type="text"
                      placeholder="เช่น 15/10/2569 (ใช้โอนได้ 15-30 วัน)"
                      value={condoData.debtFreeCertDate || ''}
                      onChange={(e) => updateCondoInfo({ debtFreeCertDate: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>

                  <div className="sm:col-span-8">
                    <label className="block text-xs text-slate-400 mb-1">หมายเหตุนิติบุคคล / ข้อบังคับอาคารชุด</label>
                    <input
                      type="text"
                      placeholder="เช่น ห้ามเลี้ยงสัตว์, เงื่อนไขปล่อยเช่ารายวัน, ค้างชำระค่าส่วนกลาง..."
                      value={condoData.juristicNotes || ''}
                      onChange={(e) => updateCondoInfo({ juristicNotes: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Section 2: Land Area (ขนาดที่ดิน) */}
          <div className="space-y-4 pt-4 border-t border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <MapPin className="w-4 h-4" /> 2. ขนาดเนื้อที่ดิน (คำนวณอัตโนมัติ 1 ไร่ = 4 งาน = 400 ตารางวา)
              </h3>
              {showCondoSection && (
                <span className="text-[11px] text-cyan-400">
                  * กรณีห้องชุด สามารถใส่ 0 ไร่-งาน-วา และกรอกพื้นที่ใช้สอย (ตร.ม.) ในหมวดคอนโดด้านบนได้
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">ไร่</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.rai ?? 0}
                  onChange={(e) => recalculateAreaAndPrices({ rai: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">งาน</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.ngan ?? 0}
                  onChange={(e) => recalculateAreaAndPrices({ ngan: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">ตารางวา</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.sqWah ?? 0}
                  onChange={(e) => recalculateAreaAndPrices({ sqWah: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono font-semibold"
                />
              </div>

              <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/80">
                <span className="text-[10px] text-slate-400 block">รวมจำนวนที่ดิน (ไร่):</span>
                <span className="text-sm font-bold text-amber-400 font-mono">
                  {Number(formData.totalRai || 0)} ไร่
                </span>
              </div>

              <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/80">
                <span className="text-[10px] text-slate-400 block">รวมจำนวนที่ดิน (ตร.ว.):</span>
                <span className="text-sm font-bold text-amber-300 font-mono">
                  {safeLocaleNumber(formData.totalSqWah)} ตร.ว.
                </span>
              </div>
            </div>

            {/* Partial sales and remaining area inputs */}
            <div className="p-3.5 bg-slate-950/60 rounded-xl border border-slate-800/80 space-y-3">
              <div>
                <span className="text-xs font-semibold text-slate-200">ขายไปบางส่วน (ถ้ามี) & เนื้อที่คงเหลือ</span>
                <p className="text-[11px] text-slate-400">กรณีตัดแบ่งขายบางส่วน เช่น แปลงเดิม 5-0-54 ไร่ ขายไป 3-0-54 ไร่ คงเหลือ 800 ตร.ว.</p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">ขายไป (ไร่)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formData.partiallySoldRai ?? 0}
                    onChange={(e) => {
                      const r = Number(e.target.value);
                      const n = formData.partiallySoldNgan || 0;
                      const w = formData.partiallySoldSqWah || 0;
                      const soldTotal = r * 400 + n * 100 + w;
                      const totalSqW = formData.totalSqWah || 0;
                      setFormData({
                        ...formData,
                        partiallySoldRai: r,
                        partiallySoldTotalSqWah: soldTotal,
                        remainingSqWah: Math.max(0, totalSqW - soldTotal),
                      });
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">ขายไป (งาน)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formData.partiallySoldNgan ?? 0}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      const r = formData.partiallySoldRai || 0;
                      const w = formData.partiallySoldSqWah || 0;
                      const soldTotal = r * 400 + n * 100 + w;
                      const totalSqW = formData.totalSqWah || 0;
                      setFormData({
                        ...formData,
                        partiallySoldNgan: n,
                        partiallySoldTotalSqWah: soldTotal,
                        remainingSqWah: Math.max(0, totalSqW - soldTotal),
                      });
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">ขายไป (ตร.ว.)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formData.partiallySoldSqWah ?? 0}
                    onChange={(e) => {
                      const w = Number(e.target.value);
                      const r = formData.partiallySoldRai || 0;
                      const n = formData.partiallySoldNgan || 0;
                      const soldTotal = r * 400 + n * 100 + w;
                      const totalSqW = formData.totalSqWah || 0;
                      setFormData({
                        ...formData,
                        partiallySoldSqWah: w,
                        partiallySoldTotalSqWah: soldTotal,
                        remainingSqWah: Math.max(0, totalSqW - soldTotal),
                      });
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 font-mono text-xs"
                  />
                </div>
                <div className="bg-slate-800/80 p-2 rounded-lg border border-slate-700/80">
                  <span className="text-[10px] text-slate-400 block">ขายไปรวม (ตร.ว.):</span>
                  <span className="text-xs font-bold text-amber-400 font-mono">
                    {safeLocaleNumber(formData.partiallySoldTotalSqWah)} ตร.ว.
                  </span>
                </div>
                <div className="bg-slate-800/80 p-2 rounded-lg border border-slate-700/80">
                  <span className="text-[10px] text-slate-400 block">เนื้อที่คงเหลือ:</span>
                  <span className="text-xs font-bold text-emerald-400 font-mono">
                    {safeLocaleNumber(
                      formData.remainingSqWah !== undefined && formData.remainingSqWah !== null
                        ? formData.remainingSqWah
                        : (formData.totalSqWah || 0)
                    )} ตร.ว.
                  </span>
                </div>
              </div>
            </div>

            {/* Sub-parcels Section */}
            <div className="p-3.5 bg-slate-950/60 rounded-xl border border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-slate-200">
                    โฉนดย่อยในแปลงนี้ ({formData.subParcels?.length || 0} แปลงย่อย)
                  </span>
                  <p className="text-[11px] text-slate-500">
                    ใช้กรณีซื้อที่ดินหลายโฉนดรวมเป็นดีลเดียว (เช่น แปลง 140845, 140847, 140848, 140849)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSubParcelAdd}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-400 text-xs font-medium border border-slate-700 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> เพิ่มโฉนดย่อย
                </button>
              </div>

              {formData.subParcels && formData.subParcels.length > 0 && (
                <div className="space-y-2">
                  {formData.subParcels.map((sp, idx) => (
                    <div
                      key={sp.id}
                      className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <span className="sm:col-span-1 text-[11px] font-mono text-slate-500">
                        #{idx + 1}
                      </span>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          placeholder="เลขที่ดิน เช่น 140847"
                          value={sp.deedNumber || ''}
                          onChange={(e) => handleSubParcelUpdate(sp.id, { deedNumber: e.target.value })}
                          className="w-full px-2 py-1 bg-slate-800 border border-slate-700 rounded text-xs text-slate-200 font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-center gap-1">
                        <input
                          type="number"
                          step="any"
                          placeholder="ไร่"
                          value={sp.rai ?? 0}
                          onChange={(e) => handleSubParcelUpdate(sp.id, { rai: Number(e.target.value) })}
                          className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-xs text-slate-200 font-mono"
                        />
                        <span className="text-[10px] text-slate-400">ไร่</span>
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          placeholder="ลิงก์ Google Maps"
                          value={sp.mapsUrl || ''}
                          onChange={(e) => handleSubParcelUpdate(sp.id, { mapsUrl: e.target.value })}
                          className="w-full px-2 py-1 bg-slate-800 border border-slate-700 rounded text-xs text-slate-200 font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleSubParcelRemove(sp.id)}
                          className="p-1 text-slate-500 hover:text-rose-400 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Costs and Expenses */}
          <div className="space-y-4 pt-4 border-t border-slate-800">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-400 flex items-center gap-2">
              <Coins className="w-4 h-4" /> 3. ต้นทุนและค่าใช้จ่าย (Acquisition Costs)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">ราคารวม / ราคาซื้อ (บาท) *</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.purchasePrice ?? 0}
                  onChange={(e) => recalculateAreaAndPrices({ purchasePrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono font-bold text-sm text-blue-300"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">จ่ายค่าธรรมเนียม/ภาษี/อากร (บาท)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.taxAndFees ?? 0}
                  onChange={(e) => recalculateAreaAndPrices({ taxAndFees: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">จ่ายค่ารังวัด (บาท)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.surveyCost ?? 0}
                  onChange={(e) => recalculateAreaAndPrices({ surveyCost: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">จ่ายค่าใช้จ่ายอื่นๆ (บาท)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.otherExpenses ?? 0}
                  onChange={(e) => recalculateAreaAndPrices({ otherExpenses: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>
            </div>

            {/* Total Cost Display Box */}
            <div className="p-4 rounded-xl bg-gradient-to-r from-blue-950/60 to-slate-900 border border-blue-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs text-blue-300 font-medium">รวมทั้งสิ้น / ต้นทุนสุทธิทั้งหมด (Total Cost)</span>
                <div className="text-xl sm:text-2xl font-bold text-white font-mono mt-0.5">
                  {safeLocaleNumber(formData.totalCost)} บาท
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-xs font-mono text-slate-300">
                <div>
                  <span className="text-slate-500 block">เฉลี่ยไร่ละ:</span>
                  <span className="text-slate-200 font-semibold">{safeLocaleNumber(formData.pricePerRai)} ฿</span>
                </div>
                <div>
                  <span className="text-slate-500 block">เฉลี่ยตารางวาละ:</span>
                  <span className="text-slate-200 font-semibold">{safeLocaleNumber(formData.pricePerSqWah)} ฿</span>
                </div>
                {(Number(condoData.usableAreaSqm) || 0) > 0 && (
                  <div>
                    <span className="text-cyan-400 block">เฉลี่ย ตร.ม. ละ:</span>
                    <span className="text-cyan-300 font-semibold">{safeLocaleNumber(computedPricePerSqm)} ฿</span>
                  </div>
                )}
                {computedAnnualCommonFee > 0 && (
                  <div>
                    <span className="text-amber-400 block">ค่าส่วนกลาง/ปี:</span>
                    <span className="text-amber-300 font-semibold">{safeLocaleNumber(computedAnnualCommonFee)} ฿</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 4: Land and Building Tax Act B.E. 2562 */}
          <div className="space-y-4 pt-4 border-t border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-400 flex items-center gap-2">
                <Receipt className="w-4 h-4" /> 4. ภาษีที่ดินและสิ่งปลูกสร้าง (พ.ร.บ. ภาษีที่ดินฯ พ.ศ. 2562)
              </h3>
              <span className="text-[11px] text-slate-400 font-medium flex items-center gap-1">
                <Scale className="w-3.5 h-3.5 text-slate-400" />
                คำนวณอัตโนมัติตามราคาประเมินและประเภทการใช้ประโยชน์
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {/* Appraisal Price Input */}
              <div className="sm:col-span-5">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-400">ราคาประเมินทุนทรัพย์ที่ดิน (บาท)</label>
                  {Number(formData.purchasePrice) > 0 && (
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, appraisalPrice: Number(formData.purchasePrice) })}
                      className="text-[10px] text-emerald-400 hover:text-emerald-300 font-medium underline cursor-pointer"
                    >
                      ใช้ราคาซื้อ
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min="0"
                  placeholder={formData.purchasePrice ? String(formData.purchasePrice) : 'เช่น 1,500,000'}
                  value={formData.appraisalPrice ?? ''}
                  onChange={(e) => setFormData({ ...formData, appraisalPrice: e.target.value === '' ? undefined : Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-rose-500 font-mono font-semibold"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  หากไม่ระบุ ระบบจะใช้ราคาซื้อเป็นฐานประเมินในการคำนวณภาษี
                </span>
              </div>

              {/* Tax Usage Type Dropdown */}
              <div className="sm:col-span-4">
                <label className="block text-xs text-slate-400 mb-1">ประเภทการใช้ประโยชน์ตามกฎหมาย *</label>
                <select
                  value={formData.taxUsageType || inferDefaultTaxUsage(formData.landType)}
                  onChange={(e) => setFormData({ ...formData, taxUsageType: e.target.value as LandTaxUsageType })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-rose-500 cursor-pointer font-medium"
                >
                  <option value="agricultural">เกษตรกรรม (0.01% - ยกเว้น 50 ล้านแรก)</option>
                  <option value="residential_primary">ที่อยู่อาศัยหลังหลัก (ยกเว้น 50 ล้านแรก)</option>
                  <option value="residential_other">ที่อยู่อาศัยหลังอื่น / ปล่อยเช่า (0.02% เริ่มต้น)</option>
                  <option value="commercial">พาณิชยกรรม / อื่นๆ (0.30% เริ่มต้น)</option>
                  <option value="vacant">ที่ดินรกร้างว่างเปล่า (0.30% + เพิ่มทุก 3 ปี)</option>
                </select>
              </div>

              {/* Individual Owner Checkbox */}
              <div className="sm:col-span-3 flex sm:flex-col justify-end">
                <label className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/80 border border-slate-700 cursor-pointer text-xs select-none">
                  <input
                    type="checkbox"
                    checked={formData.isIndividualOwner !== false}
                    onChange={(e) => setFormData({ ...formData, isIndividualOwner: e.target.checked })}
                    className="w-4 h-4 rounded text-rose-500 bg-slate-700 border-slate-600 focus:ring-rose-500"
                  />
                  <div>
                    <span className="text-slate-200 font-medium block">บุคคลธรรมดา</span>
                    <span className="text-[10px] text-slate-400 block">รับสิทธิยกเว้น 50 ล้าน</span>
                  </div>
                </label>
              </div>

              {/* Vacant consecutive years (only if vacant) */}
              {(formData.taxUsageType === 'vacant' || (!formData.taxUsageType && inferDefaultTaxUsage(formData.landType) === 'vacant')) && (
                <div className="sm:col-span-12 p-2.5 rounded-lg bg-rose-950/30 border border-rose-800/40 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span className="text-rose-200">
                      ที่ดินทิ้งไว้ว่างเปล่าติดต่อกันกี่ปี? (มาตรา 43: รกร้างติดต่อกัน 3 ปีขึ้นไป อัตราภาษีจะเพิ่มขึ้น 0.3% ทุก 3 ปี)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min="0"
                      max="30"
                      value={formData.vacantConsecutiveYears ?? 0}
                      onChange={(e) => setFormData({ ...formData, vacantConsecutiveYears: Math.max(0, parseInt(e.target.value) || 0) })}
                      className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-center text-slate-100 font-mono text-xs"
                    />
                    <span className="text-slate-400 text-xs">ปี</span>
                  </div>
                </div>
              )}
            </div>

            {/* Live Calculation Output Card */}
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-slate-900 via-rose-950/20 to-slate-900 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-300 font-semibold flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-rose-400" />
                    ภาษีที่ดินและสิ่งปลูกสร้างประมาณการต่อปี (Annual Land Tax):
                  </span>
                  {liveTaxResult.exemptionAmount > 0 && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30">
                      ยกเว้น {formatCurrency(liveTaxResult.exemptionAmount)}
                    </span>
                  )}
                </div>
                <div className="text-xl sm:text-2xl font-bold font-mono text-white flex items-baseline gap-2">
                  {!liveTaxResult || liveTaxResult.annualTax === 0 ? (
                    <span className="text-emerald-400">0 ฿ / ปี</span>
                  ) : (
                    <span className="text-rose-300">{formatCurrency(liveTaxResult.annualTax)} / ปี</span>
                  )}
                  <span className="text-xs font-normal text-slate-400">
                    (เฉลี่ย {formatCurrency(liveTaxResult?.monthlyTax ?? 0)} / เดือน)
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {liveTaxResult?.lawNote || ''} • ฐานภาษี: {formatCurrency(liveTaxResult?.taxableBase ?? 0)} • อัตราภาษีแท้จริง: {Number(liveTaxResult?.effectiveRatePercent || 0).toFixed(3)}%
                </p>
              </div>

              <div className="text-right shrink-0">
                <div className="text-[10px] text-slate-400">ประเภทตามแบบ ภ.ด.ส.</div>
                <div className="text-xs font-semibold text-slate-200 mt-0.5">
                  {(liveTaxResult && TAX_USAGE_CONFIGS[liveTaxResult.usageType]?.shortLabel) || 'ทั่วไป/รกร้าง'}
                </div>
              </div>
            </div>
          </div>

          {/* Section 5: Sales, Target Selling Price (KPI) & Status */}
          <div className="space-y-4 pt-4 border-t border-slate-800">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
              <Calculator className="w-4 h-4" /> 5. ประมาณการราคาขาย (KPI) และข้อมูลการขายจริง
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">สถานะปัจจุบัน</label>
                <select
                  value={formData.status || 'holding'}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as LandStatus })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-medium cursor-pointer"
                >
                  <option value="holding">ถือครอง (Holding)</option>
                  <option value="for_sale">กำลังประกาศขาย (For Sale)</option>
                  <option value="sold">ขายแล้ว (Sold)</option>
                  <option value="consignment">รับขายฝาก (Consignment)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">วันที่ซื้อ</label>
                <input
                  type="text"
                  placeholder="เช่น 23/3/2569"
                  value={formData.purchaseDate || ''}
                  onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">วันที่ขาย</label>
                <input
                  type="text"
                  placeholder="เช่น ขายแล้ว หรือ 18/2/2568"
                  value={formData.saleDate || ''}
                  onChange={(e) => setFormData({ ...formData, saleDate: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-emerald-400 font-semibold mb-1">ราคาที่ตั้งใจจะขาย (KPI Target)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.targetSalePrice ?? 0}
                  onChange={(e) => setFormData({ ...formData, targetSalePrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-emerald-500/50 rounded-lg text-emerald-300 focus:outline-none focus:border-emerald-400 font-mono font-bold"
                />
              </div>
            </div>

            {/* Sales realization fields (if sold or partially sold) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-950/60 rounded-xl border border-slate-800">
              <div>
                <label className="block text-xs text-slate-400 mb-1">ราคาที่ขายได้จริง (Sold Price)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.soldPrice ?? 0}
                  onChange={(e) => recalculateAreaAndPrices({ soldPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">ค่าคอมมิชชั่นที่จ่าย (Commission)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.commissionFee ?? 0}
                  onChange={(e) => recalculateAreaAndPrices({ commissionFee: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">สุทธิที่ได้รับจริง (Net Received)</label>
                <input
                  type="number"
                  step="any"
                  value={formData.netReceived ?? 0}
                  onChange={(e) => setFormData({ ...formData, netReceived: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-emerald-400 focus:outline-none focus:border-emerald-500 font-mono font-semibold"
                />
              </div>
            </div>
          </div>

          {/* Section 6: Photo Upload & Snap Deed Camera */}
          <div className="space-y-4 pt-4 border-t border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-teal-400 flex items-center gap-2">
                  <ImageIcon className="w-4 h-4" /> 6. รูปภาพโฉนดที่ดิน / อ.ช. 2 / เอกสารสิทธิ์ / รูปแปลงจริง
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  ถ่ายรูปโฉนดด้วยกล้องอุปกรณ์ (Snap Deed) หรืออัพโหลดรูปภาพ บันทึกเป็น Base64 โดยตรง
                </p>
              </div>

              <div className="flex items-center gap-2">
                {/* Snap Deed Camera Button */}
                <button
                  type="button"
                  onClick={() => setIsSnapCameraOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm shadow-emerald-950/40 hover:scale-[1.02] cursor-pointer"
                  title="เปิดกล้องอุปกรณ์ถ่ายภาพโฉนดที่ดินทันที"
                >
                  <Camera className="w-3.5 h-3.5 text-emerald-400" />
                  <span>ถ่ายรูปโฉนด (Snap Deed)</span>
                </button>

                {/* Upload Image Button */}
                <label className="px-3 py-1.5 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 border border-teal-500/30 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>เลือกไฟล์รูปภาพ</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Uploaded Images Preview Gallery */}
            {formData.images && formData.images.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {formData.images.map((img) => (
                  <div
                    key={img.id}
                    className="group relative rounded-xl overflow-hidden border border-slate-700 bg-slate-800 aspect-video shadow-md"
                  >
                    <img
                      src={img.url}
                      alt={img.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-transparent flex items-end justify-between p-2">
                      <div className="truncate max-w-[80%]">
                        <span className="text-[10px] text-slate-100 font-medium block truncate">{img.title}</span>
                        <span className="text-[9px] text-emerald-400 flex items-center gap-1">
                          {img.type === 'deed' ? 'โฉนดที่ดิน (Snap/Deed)' : 'รูปถ่ายทั่วไป'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleImageDelete(img.id)}
                        className="p-1 text-slate-400 hover:text-rose-400 bg-slate-900/90 rounded transition-colors"
                        title="ลบรูปภาพนี้"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center border border-dashed border-slate-800 rounded-xl text-slate-500 text-xs flex flex-col items-center justify-center gap-2.5 bg-slate-900/40">
                <p>ยังไม่มีรูปภาพที่อัพโหลด (รองรับรูปภาพโฉนด น.ส.4จ, รูปถ่ายระวาง, แผนที่ดาวเทียม, สัญญาจะซื้อจะขาย)</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSnapCameraOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/40 rounded-lg transition-colors font-medium"
                  >
                    <Camera className="w-3.5 h-3.5 text-emerald-400" />
                    <span>กดถ่ายรูปโฉนดด้วยกล้อง (Snap Deed)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Section 7: Notes */}
          <div className="space-y-2 pt-4 border-t border-slate-800">
            <label className="block text-xs text-slate-400 font-medium">7. หมายเหตุเพิ่มเติม</label>
            <textarea
              rows={3}
              placeholder="เช่น ขายไปแล้ว 3-0-54 ไร่, มีถนนคอนกรีตตัดผ่าน, ติดลำธาร, มีผู้เช่าทำสวน..."
              value={formData.notes || ''}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500 text-xs"
            />
          </div>
          </div>

          {/* Dedicated Modal Footer Save / Cancel / Delete Buttons (Always visible & reachable) */}
          <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-2.5 z-20">
            <div>
              {initialData && initialData.id && onDelete && (
                <div>
                  {!showDeleteConfirm ? (
                    <button
                      type="button"
                      onClick={() => setShowDeleteConfirm(true)}
                      className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      ลบแปลงนี้
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 bg-rose-950/40 p-1.5 px-3 rounded-xl border border-rose-800/60">
                      <span className="text-xs text-rose-300 font-medium">ยืนยันลบแปลงนี้?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(initialData.id);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        ใช่, ลบเลย
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDeleteConfirm(false)}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => triggerPrint('portrait')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-semibold transition-colors cursor-pointer"
                title="พิมพ์รายงานสรุปข้อมูลแปลงที่ดินนี้ (A4 PDF / Print)"
              >
                <Printer className="w-4 h-4 text-indigo-400" />
                <span className="hidden sm:inline">พิมพ์รายงาน</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 sm:px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-4 sm:px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-emerald-600/30 flex items-center gap-2 transition-all cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {initialData ? 'บันทึกการแก้ไข (Drive + Firebase)' : 'บันทึกข้อมูลแปลง (Drive + Firebase)'}
              </button>
            </div>
          </div>
        </form>

        {/* Snap Deed Camera Scanner Modal */}
        <SnapDeedCameraModal
          isOpen={isSnapCameraOpen}
          onClose={() => setIsSnapCameraOpen(false)}
          onCapture={handleSnapDeedCapture}
          deedNumber={formData.primaryDeedNumber}
          defaultTitle={formData.primaryDeedNumber ? `โฉนดที่ดิน เลขที่ ${formData.primaryDeedNumber}` : ''}
        />
      </div>

      {/* Printable Land Plot Form Summary Sheet (A4 PDF) */}
      <div id="printable-land-form-summary" className="hidden print:block text-black bg-white p-6 max-w-full">
        {(() => {
          const raiVal = Number(formData.rai) || 0;
          const nganVal = Number(formData.ngan) || 0;
          const sqWahVal = Number(formData.sqWah) || 0;
          const totalSqWahCalc = Number(formData.totalSqWah) || (raiVal * 400 + nganVal * 100 + sqWahVal);
          const pPrice = Number(formData.purchasePrice) || 0;
          const tFees = Number(formData.taxAndFees) || 0;
          const sCost = Number(formData.surveyCost) || 0;
          const oExp = Number(formData.otherExpenses) || 0;
          const totalCostCalc = Number(formData.totalCost) || (pPrice + tFees + sCost + oExp);
          const costPerSqWahCalc = totalSqWahCalc > 0 ? Math.round(totalCostCalc / totalSqWahCalc) : 0;
          const statusStr = formData.status || 'holding';
          const targetPrice = Number(formData.targetSalePrice) || 0;
          const usageType = formData.taxUsageType || 'vacant';
          const usageInfo = TAX_USAGE_CONFIGS[usageType] || TAX_USAGE_CONFIGS.vacant;
          const appraisalVal = Number(formData.appraisalPrice) || 0;
          const printCondo = formData.condoInfo || {};
          const hasPrintCondo = isCondoOrJuristicPlot(formData);
          const printAreaSqm = Number(printCondo.usableAreaSqm) || 0;
          const printCostPerSqm = printAreaSqm > 0 ? Math.round(totalCostCalc / printAreaSqm) : 0;
          const printAnnualCommonFee = calculateAnnualCommonFee(printCondo);

          return (
            <>
              {/* Document Header */}
              <div className="border-b-2 border-black pb-4 mb-4">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-xs uppercase tracking-widest font-bold text-gray-600 block">
                      LAND PORTFOLIO &amp; TRADING LEDGER SYSTEM
                    </span>
                    <h1 className="text-xl font-bold text-black mt-0.5">
                      ใบสรุปข้อมูลแปลงที่ดินและโครงสร้างต้นทุน (Asset Summary Sheet)
                    </h1>
                    <p className="text-xs text-gray-600 mt-1">
                      ลำดับที่ #{formData.orderNumber} : {formData.title || 'ไม่มีชื่อแปลง'}
                    </p>
                  </div>
                  <div className="text-right text-xs text-gray-700">
                    <div className="font-bold">วันที่พิมพ์: {new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
                    <div>เวลา: {new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.</div>
                    <div className="text-[10px] text-gray-500 mt-0.5 font-mono">STATUS: {statusStr.toUpperCase()}</div>
                  </div>
                </div>
              </div>

              {/* Section 1: General Info */}
              <div className="mb-4">
                <h2 className="text-xs font-bold uppercase tracking-wider bg-gray-100 p-1.5 border border-black mb-2 text-black">
                  1. ข้อมูลทั่วไปและสถานที่ตั้ง
                </h2>
                <table className="w-full text-xs border-collapse border border-black mb-2">
                  <tbody>
                    <tr className="border-b border-black">
                      <td className="p-2 font-bold bg-gray-50 border-r border-black w-36">ชื่อทรัพย์สิน / แปลง:</td>
                      <td className="p-2 font-semibold">{formData.title || '-'}</td>
                      <td className="p-2 font-bold bg-gray-50 border-x border-black w-36">สถานะการถือครอง:</td>
                      <td className="p-2 font-semibold">
                        {statusStr === 'sold' ? 'ขายแล้ว' : statusStr === 'consignment' ? 'รับขายฝาก' : statusStr === 'for_sale' ? 'กำลังประกาศขาย' : 'ถือครองเพื่อพัฒนา'}
                      </td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className="p-2 font-bold bg-gray-50 border-r border-black">ประเภทกรรมสิทธิ์:</td>
                      <td className="p-2">{formData.landType || '-'}</td>
                      <td className="p-2 font-bold bg-gray-50 border-x border-black">วันที่เข้าซื้อ / โอน:</td>
                      <td className="p-2 font-mono">{formData.purchaseDate || '-'}</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className="p-2 font-bold bg-gray-50 border-r border-black">ทำเลที่ตั้ง:</td>
                      <td className="p-2" colSpan={3}>
                        ต.{formData.subdistrict || '-'} อ.{formData.district || '-'} จ.{formData.province || '-'}
                      </td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className="p-2 font-bold bg-gray-50 border-r border-black">เลขโฉนด / อ.ช. 2:</td>
                      <td className="p-2 font-mono">{printCondo.condoDeedNumber || formData.primaryDeedNumber || '-'}</td>
                      <td className="p-2 font-bold bg-gray-50 border-x border-black">ขนาดเนื้อที่ / พื้นที่:</td>
                      <td className="p-2 font-bold">
                        {totalSqWahCalc > 0
                          ? `${formatThaiArea(raiVal, nganVal, sqWahVal)} (${totalSqWahCalc.toLocaleString('th-TH')} ตร.ว.)`
                          : formatAreaOrCondo(formData)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Section 1B: Condo & Juristic Person (Print) */}
              {hasPrintCondo && (
                <div className="mb-4">
                  <h2 className="text-xs font-bold uppercase tracking-wider bg-gray-100 p-1.5 border border-black mb-2 text-black">
                    ข้อมูลคอนโดมิเนียม &amp; นิติบุคคลอาคารชุด (Condominium &amp; Juristic Person)
                  </h2>
                  <table className="w-full text-xs border-collapse border border-black mb-2">
                    <tbody>
                      <tr className="border-b border-black">
                        <td className="p-2 font-bold bg-gray-50 border-r border-black w-40">โครงการ / อาคาร / ห้อง:</td>
                        <td className="p-2 font-semibold">
                          {[printCondo.projectName, printCondo.buildingOrTower ? `อาคาร ${printCondo.buildingOrTower}` : '', printCondo.floorNumber ? `ชั้น ${printCondo.floorNumber}` : '', printCondo.unitNumber ? `ห้อง ${printCondo.unitNumber}` : ''].filter(Boolean).join(' • ') || '-'}
                        </td>
                        <td className="p-2 font-bold bg-gray-50 border-x border-black w-36">พื้นที่ใช้สอย / รูปแบบ:</td>
                        <td className="p-2 font-mono">
                          {printAreaSqm > 0 ? `${printAreaSqm.toLocaleString('th-TH')} ตร.ม.` : '-'} {printCondo.roomLayout ? `(${printCondo.roomLayout})` : ''}
                        </td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className="p-2 font-bold bg-gray-50 border-r border-black">ชื่อนิติบุคคลอาคารชุด:</td>
                        <td className="p-2">{printCondo.juristicName || '-'} {printCondo.juristicRegNumber ? `(${printCondo.juristicRegNumber})` : ''}</td>
                        <td className="p-2 font-bold bg-gray-50 border-x border-black">โควตา / ที่จอดรถ:</td>
                        <td className="p-2">{getOwnershipQuotaLabel(printCondo.ownershipQuota)}{printCondo.parkingRights ? ` • ${printCondo.parkingRights}` : ''}</td>
                      </tr>
                      <tr className="border-b border-black">
                        <td className="p-2 font-bold bg-gray-50 border-r border-black">ผู้จัดการ &amp; เบอร์โทรนิติฯ:</td>
                        <td className="p-2">{[printCondo.juristicManagerName, printCondo.juristicPhone, printCondo.juristicEmail].filter(Boolean).join(' • ') || '-'}</td>
                        <td className="p-2 font-bold bg-gray-50 border-x border-black">ค่าส่วนกลาง:</td>
                        <td className="p-2 font-mono font-semibold">
                          {printAnnualCommonFee > 0 ? `${printAnnualCommonFee.toLocaleString('th-TH')} บาท/ปี` : '-'}
                          {printCondo.commonFeePerSqm ? ` (${printCondo.commonFeePerSqm} บ./ตร.ม.)` : ''}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold bg-gray-50 border-r border-black">สถานะใบปลอดหนี้:</td>
                        <td className="p-2 font-semibold">
                          {getDebtFreeCertMeta(printCondo.debtFreeCertStatus).printText}
                          {printCondo.debtFreeCertDate ? ` (${printCondo.debtFreeCertDate})` : ''}
                        </td>
                        <td className="p-2 font-bold bg-gray-50 border-x border-black">ชำระค่าส่วนกลางถึง:</td>
                        <td className="p-2 font-mono">{printCondo.commonFeePaidUntil || '-'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Section 2: Financial & Cost Breakdown */}
              <div className="mb-4">
                <h2 className="text-xs font-bold uppercase tracking-wider bg-gray-100 p-1.5 border border-black mb-2 text-black">
                  2. โครงสร้างต้นทุนและการลงทุน (Investment & Cost Structure)
                </h2>
                <table className="w-full text-xs border-collapse border border-black">
                  <thead>
                    <tr className="bg-gray-200 border-b border-black">
                      <th className="p-2 text-left font-bold border-r border-black">รายการต้นทุน / ค่าใช้จ่าย</th>
                      <th className="p-2 text-right font-bold border-r border-black w-40">จำนวนเงิน (บาท)</th>
                      <th className="p-2 text-right font-bold w-40">สัดส่วน (% ของต้นทุน)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/30">
                    <tr>
                      <td className="p-2 font-medium border-r border-black">ราคาซื้อที่ดิน (Purchase Price)</td>
                      <td className="p-2 text-right font-mono border-r border-black">{pPrice.toLocaleString('th-TH')}</td>
                      <td className="p-2 text-right font-mono text-gray-700">
                        {totalCostCalc > 0 ? ((pPrice / totalCostCalc) * 100).toFixed(1) : 0}%
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2 font-medium border-r border-black">ค่าธรรมเนียมการโอนและภาษี ณ กรมที่ดิน</td>
                      <td className="p-2 text-right font-mono border-r border-black">{tFees.toLocaleString('th-TH')}</td>
                      <td className="p-2 text-right font-mono text-gray-700">
                        {totalCostCalc > 0 ? ((tFees / totalCostCalc) * 100).toFixed(1) : 0}%
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2 font-medium border-r border-black">ค่ารังวัด แบ่งแยก และตรวจสอบแนวเขต</td>
                      <td className="p-2 text-right font-mono border-r border-black">{sCost.toLocaleString('th-TH')}</td>
                      <td className="p-2 text-right font-mono text-gray-700">
                        {totalCostCalc > 0 ? ((sCost / totalCostCalc) * 100).toFixed(1) : 0}%
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2 font-medium border-r border-black">ค่าใช้จ่ายอื่นๆ / พัฒนาที่ดิน / ปรับถม / กำแพง</td>
                      <td className="p-2 text-right font-mono border-r border-black">{oExp.toLocaleString('th-TH')}</td>
                      <td className="p-2 text-right font-mono text-gray-700">
                        {totalCostCalc > 0 ? ((oExp / totalCostCalc) * 100).toFixed(1) : 0}%
                      </td>
                    </tr>
                    <tr className="bg-gray-100 font-bold border-t-2 border-black text-black">
                      <td className="p-2 border-r border-black">ต้นทุนรวมสุทธิทั้งสิ้น (Total Net Cost)</td>
                      <td className="p-2 text-right font-mono border-r border-black text-sm">{totalCostCalc.toLocaleString('th-TH')} บาท</td>
                      <td className="p-2 text-right font-mono">100.0%</td>
                    </tr>
                    <tr className="bg-gray-50">
                      <td className="p-2 font-semibold border-r border-black">
                        {printAreaSqm > 0 && totalSqWahCalc === 0 ? 'ต้นทุนเฉลี่ยต่อตารางเมตร' : 'ต้นทุนเฉลี่ยต่อตารางวา'}
                      </td>
                      <td className="p-2 text-right font-mono font-bold border-r border-black">
                        {printAreaSqm > 0 && totalSqWahCalc === 0
                          ? `${printCostPerSqm.toLocaleString('th-TH')} บาท/ตร.ม.`
                          : `${costPerSqWahCalc.toLocaleString('th-TH')} บาท/ตร.ว.${printCostPerSqm > 0 ? ` (${printCostPerSqm.toLocaleString('th-TH')} บาท/ตร.ม.)` : ''}`}
                      </td>
                      <td className="p-2 text-right text-gray-500">-</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Section 3: Target & Valuation */}
              <div className="mb-4">
                <h2 className="text-xs font-bold uppercase tracking-wider bg-gray-100 p-1.5 border border-black mb-2 text-black">
                  3. เป้าหมายการขายและการประเมินภาษีที่ดิน (Target & Tax Valuation)
                </h2>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="border border-black p-3 bg-gray-50">
                    <div className="font-bold text-black mb-1">เป้าหมายการขาย (Sales KPI Target)</div>
                    <div className="flex justify-between py-1 border-b border-gray-300">
                      <span>ราคาตั้งขายเป้าหมาย:</span>
                      <span className="font-bold font-mono">
                        {targetPrice > 0 ? `${targetPrice.toLocaleString('th-TH')} บาท` : 'ยังไม่ได้ระบุ'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-300">
                      <span>กำไรส่วนต่างคาดหวัง:</span>
                      <span className="font-bold font-mono text-emerald-800">
                        {targetPrice > totalCostCalc
                          ? `+${(targetPrice - totalCostCalc).toLocaleString('th-TH')} บาท`
                          : '-'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span>อัตราผลตอบแทนเป้าหมาย (ROI):</span>
                      <span className="font-bold font-mono">
                        {targetPrice > 0 && totalCostCalc > 0
                          ? `${(((targetPrice - totalCostCalc) / totalCostCalc) * 100).toFixed(1)}%`
                          : '-'}
                      </span>
                    </div>
                  </div>

                  <div className="border border-black p-3 bg-gray-50">
                    <div className="font-bold text-black mb-1">ภาษีที่ดินและสิ่งปลูกสร้าง (ตาม พ.ร.บ.)</div>
                    <div className="flex justify-between py-1 border-b border-gray-300">
                      <span>ประเภทการใช้ประโยชน์:</span>
                      <span className="font-medium">{usageInfo.title}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-300">
                      <span>ราคาประเมินทุนทรัพย์ที่ดิน:</span>
                      <span className="font-mono">
                        {appraisalVal > 0 ? `${appraisalVal.toLocaleString('th-TH')} บาท` : 'ตามราคาซื้อ'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span>ประมาณการภาษีต่อปี:</span>
                      <span className="font-bold font-mono">
                        {liveTaxResult.annualTax.toLocaleString('th-TH')} บาท/ปี
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          );
        })()}

        {/* Signatures */}
        <div className="pt-6 border-t border-gray-300 grid grid-cols-2 gap-8 text-center text-xs mt-6">
          <div>
            <div className="border-b border-black w-48 mx-auto mb-2 h-10"></div>
            <div className="font-bold">เจ้าหน้าที่ผู้บันทึกข้อมูล</div>
            <div className="text-gray-500 text-[10px]">วันที่: ....../....../......</div>
          </div>
          <div>
            <div className="border-b border-black w-48 mx-auto mb-2 h-10"></div>
            <div className="font-bold">ผู้ตรวจทาน / ผู้อนุมัติข้อมูล</div>
            <div className="text-gray-500 text-[10px]">วันที่: ....../....../......</div>
          </div>
        </div>
      </div>
    </div>
  );
};
