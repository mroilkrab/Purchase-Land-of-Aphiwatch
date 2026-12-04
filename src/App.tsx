import React, { useState, useEffect, useRef, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  loadPlotsFromStorage,
  savePlotsToStorage,
  loadSettingsFromStorage,
  saveSettingsToStorage,
  resetDataToDefault,
  calculateKPIs,
  exportToCsvFile,
  loadPlotsFromIndexedDB,
  loadSettingsFromIndexedDB,
} from './services/storage';
import {
  subscribeRealtimeSync,
  hydratePlotCoordinates,
  hydratePlotWithShortUrlResolution,
  hasExactPlotCoords,
} from './utils/realtimeSync';
import {
  parseRouteFromLocation,
  syncRouteToUrl,
  AppPageTab,
  SettingsSectionTab,
} from './utils/systemLinks';
import {
  auth,
  initAuth,
  googleSignIn,
  logoutGoogle,
  getSheetsAccessToken,
  hasGrantedSheetsScope,
  connectGoogleSheetsScope,
  isInsufficientScopesError,
  GoogleAuthErrorInfo,
  parseGoogleAuthError,
  testFirestoreConnection,
  syncToFirestore,
  subscribeFirestorePortfolio,
  mergeIncomingFirestorePlots,
  syncPortfolioMembersToFirestore,
  SHARED_PORTFOLIO_DOC_ID,
} from './services/firebaseAuth';

import { syncPortfolioUpdateToGoogleDrive } from './services/googleDrive';
import { createGoogleSheet, updateExistingGoogleSheet } from './services/googleSheets';
import { LandPlot, PortfolioSettings, AppFontSize } from './types/land';
import { getUserRole, hasPermission } from './services/rbac';
import { Navbar } from './components/Navbar';

import { KPIDashboard } from './components/KPIDashboard';
import { LandTable } from './components/LandTable';
import { ReportsView } from './components/ReportsView';
import { KPISimulator } from './components/KPISimulator';
import { LiveArtifactView } from './components/LiveArtifactView';
import { SettingsAndBackup } from './components/SettingsAndBackup';
import { LandFormModal } from './components/LandFormModal';
import { LandDetailModal } from './components/LandDetailModal';
import { GoogleAuthTroubleshootModal } from './components/GoogleAuthTroubleshootModal';
import { SaveSyncConfirmModal, PendingSaveSyncRequest } from './components/SaveSyncConfirmModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { QuickActionFab } from './components/QuickActionFab';
import { CheckCircle2, ExternalLink } from 'lucide-react';

export interface CloudRealtimeSyncState {
  status: 'disconnected' | 'connecting' | 'syncing' | 'synced' | 'error';
  lastSyncedAt?: string;
  lastUpdatedBy?: string | null;
  errorMessage?: string;
}

export interface DriveSyncStatusState {
  status: 'idle' | 'syncing' | 'success' | 'error';
  message: string;
  folderUrl?: string;
  liveFileUrl?: string;
  lastSynced?: string;
}

export default function App() {
  const initialRoute = useRef(parseRouteFromLocation()).current;

  const [plots, setPlots] = useState<LandPlot[]>(() => loadPlotsFromStorage());
  const [settings, setSettings] = useState<PortfolioSettings>(() => loadSettingsFromStorage());
  const [activeTab, setActiveTab] = useState<AppPageTab>(initialRoute.tab);
  const [tableViewMode, setTableViewMode] = useState<'table' | 'cards' | 'map'>(
    initialRoute.openMap ? 'map' : 'table'
  );

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingPlot, setEditingPlot] = useState<LandPlot | null>(null);
  const [selectedPlotForDetail, setSelectedPlotForDetail] = useState<LandPlot | null>(null);
  const [tableSearchQuery, setTableSearchQuery] = useState<string>('');
  const [tableStatusFilter, setTableStatusFilter] = useState<string>('all');
  const [authErrorInfo, setAuthErrorInfo] = useState<GoogleAuthErrorInfo | null>(null);
  const [isAuthTroubleshootOpen, setIsAuthTroubleshootOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsSectionTab>(
    initialRoute.settingsSection
  );
  const [settingsTabNonce, setSettingsTabNonce] = useState(initialRoute.tab === 'settings' ? 1 : 0);

  // Real-time cross-page navigation & focus state
  const [focusedMapPlotId, setFocusedMapPlotId] = useState<string | null>(initialRoute.plotId);
  const [mapFocusNonce, setMapFocusNonce] = useState(initialRoute.openMap ? 1 : 0);
  const [tableViewResetNonce, setTableViewResetNonce] = useState(0);
  const [simulatorPlotId, setSimulatorPlotId] = useState<string | null>(
    initialRoute.tab === 'simulator' ? initialRoute.plotId : null
  );
  const [simulatorFocusNonce, setSimulatorFocusNonce] = useState(
    initialRoute.tab === 'simulator' && initialRoute.plotId ? 1 : 0
  );
  const [lastSavedMapPlot, setLastSavedMapPlot] = useState<LandPlot | null>(null);

  // Auth & Real-Time Firestore Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncState, setCloudSyncState] = useState<CloudRealtimeSyncState>({
    status: 'disconnected',
  });
  const [driveSyncStatus, setDriveSyncStatus] = useState<DriveSyncStatusState>({
    status: 'idle',
    message: settings.googleDriveFolderUrl
      ? 'เชื่อมต่อ Google Drive แล้ว พร้อมอัปเดตเมื่อกดบันทึก'
      : 'พร้อมอัปเดตเข้าโฟลเดอร์ Land_Portfolio_Manager ใน Google Drive เมื่อกดบันทึก',
    folderUrl: settings.googleDriveFolderUrl || undefined,
  });
  const [pendingSaveRequest, setPendingSaveRequest] = useState<PendingSaveSyncRequest | null>(null);
  const [isExecutingSaveSync, setIsExecutingSaveSync] = useState(false);
  const [saveSyncStepText, setSaveSyncStepText] = useState<string | null>(null);
  const [saveSyncErrorText, setSaveSyncErrorText] = useState<string | null>(null);
  const [lastSavedDriveUrl, setLastSavedDriveUrl] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Refs for echo-free real-time Firestore sync
  const plotsRef = useRef<LandPlot[]>(plots);
  const settingsRef = useRef<PortfolioSettings>(settings);
  const userRef = useRef<User | null>(user);
  const lastLocalMutationMsRef = useRef<number>(0);
  const firestoreSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasSeededCloudRef = useRef<boolean>(false);

  useEffect(() => {
    plotsRef.current = plots;
  }, [plots]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Keep browser URL query params synchronized with the active page & view (works seamlessly on Vercel & AI Studio)
  useEffect(() => {
    syncRouteToUrl({
      tab: activeTab,
      view: activeTab === 'table' && tableViewMode === 'map' ? 'map' : undefined,
      plotId:
        activeTab === 'table' && tableViewMode === 'map'
          ? focusedMapPlotId
          : activeTab === 'simulator'
            ? simulatorPlotId
            : null,
      section: activeTab === 'settings' ? settingsInitialTab : undefined,
    });
  }, [activeTab, tableViewMode, focusedMapPlotId, simulatorPlotId, settingsInitialTab]);

  // Listen to browser Back/Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseRouteFromLocation();
      setActiveTab(parsed.tab);
      if (parsed.tab === 'settings') {
        setSettingsInitialTab(parsed.settingsSection);
        setSettingsTabNonce((n) => n + 1);
      }
      if (parsed.tab === 'table') {
        if (parsed.openMap) {
          setFocusedMapPlotId(parsed.plotId);
          setMapFocusNonce((n) => n + 1);
          setTableViewMode('map');
        } else {
          setTableViewResetNonce((n) => n + 1);
          setTableViewMode('table');
        }
      }
      if (parsed.tab === 'simulator' && parsed.plotId) {
        setSimulatorPlotId(parsed.plotId);
        setSimulatorFocusNonce((n) => n + 1);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Validate Firestore connectivity once on startup
  useEffect(() => {
    testFirestoreConnection().catch(() => {});
  }, []);

  // Hydrate full data with unstripped images from IndexedDB on startup
  useEffect(() => {
    let isMounted = true;
    loadPlotsFromIndexedDB()
      .then((dbPlots) => {
        if (isMounted && dbPlots && dbPlots.length > 0) {
          setPlots(dbPlots);
        }
      })
      .catch((err) => {
        console.warn('Initial IndexedDB plots hydration note:', err);
      });

    loadSettingsFromIndexedDB()
      .then((dbSettings) => {
        if (isMounted && dbSettings) {
          setSettings((prev) => ({ ...prev, ...dbSettings }));
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, []);

  // Real-time synchronization across browser tabs / windows & storage mutations
  useEffect(() => {
    const unsubscribe = subscribeRealtimeSync((scope) => {
      if (scope === 'plots' || scope === 'all') {
        loadPlotsFromIndexedDB()
          .then((dbPlots) => {
            if (dbPlots && dbPlots.length > 0) {
              setPlots(dbPlots);
            } else {
              setPlots(loadPlotsFromStorage());
            }
          })
          .catch(() => {
            setPlots(loadPlotsFromStorage());
          });
      }
      if (scope === 'settings' || scope === 'all') {
        loadSettingsFromIndexedDB()
          .then((dbSettings) => {
            if (dbSettings) {
              setSettings((prev) => ({ ...prev, ...dbSettings }));
            } else {
              setSettings(loadSettingsFromStorage());
            }
          })
          .catch(() => {
            setSettings(loadSettingsFromStorage());
          });
      }
    });
    return unsubscribe;
  }, []);

  // Immediate non-debounced write to Firebase Firestore (used on explicit Save actions)
  const flushFirestoreSyncNow = useCallback(
    async (
      nextPlots: LandPlot[],
      nextSettings: PortfolioSettings
    ): Promise<{ ok: boolean; timestamp?: string; errorMessage?: string; notSignedIn?: boolean }> => {
      const mutationMs = Date.now();
      lastLocalMutationMsRef.current = mutationMs;

      if (firestoreSyncTimerRef.current) {
        clearTimeout(firestoreSyncTimerRef.current);
        firestoreSyncTimerRef.current = null;
      }

      const activeUser = auth.currentUser || userRef.current;
      if (!activeUser) {
        return { ok: false, notSignedIn: true };
      }

      setCloudSyncState((prev) => ({
        ...prev,
        status: 'syncing',
        errorMessage: undefined,
      }));

      try {
        const res = await syncToFirestore(
          SHARED_PORTFOLIO_DOC_ID,
          nextPlots,
          nextSettings,
          mutationMs
        );
        setCloudSyncState({
          status: 'synced',
          lastSyncedAt: res.timestamp,
          lastUpdatedBy: activeUser.email || null,
        });
        return { ok: true, timestamp: res.timestamp };
      } catch (err: any) {
        const errMessage = err?.message || 'ซิงค์ Firestore แบบเรียลไทม์ไม่สำเร็จ';
        setCloudSyncState((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: errMessage,
        }));
        return { ok: false, errorMessage: errMessage };
      }
    },
    []
  );

  // Push lightweight local mutations (e.g. theme/font toggle) to Firestore in real time
  const scheduleFirestoreAutoSync = useCallback(
    (nextPlots: LandPlot[], nextSettings: PortfolioSettings) => {
      const mutationMs = Date.now();
      lastLocalMutationMsRef.current = mutationMs;

      if (!userRef.current) return;

      if (firestoreSyncTimerRef.current) {
        clearTimeout(firestoreSyncTimerRef.current);
      }

      setCloudSyncState((prev) => ({
        ...prev,
        status: 'syncing',
        errorMessage: undefined,
      }));

      firestoreSyncTimerRef.current = setTimeout(async () => {
        try {
          const res = await syncToFirestore(
            SHARED_PORTFOLIO_DOC_ID,
            nextPlots,
            nextSettings,
            mutationMs
          );
          setCloudSyncState({
            status: 'synced',
            lastSyncedAt: res.timestamp,
            lastUpdatedBy: userRef.current?.email || null,
          });
        } catch (err: any) {
          setCloudSyncState((prev) => ({
            ...prev,
            status: 'error',
            errorMessage: err?.message || 'ซิงค์ Firestore แบบเรียลไทม์ไม่สำเร็จ',
          }));
        }
      }, 350);
    },
    []
  );

  // Live Firestore onSnapshot listener (only attached when auth is ready & user is signed in)
  useEffect(() => {
    if (!authReady || !user) {
      hasSeededCloudRef.current = false;
      setCloudSyncState({ status: 'disconnected' });
      return;
    }

    setCloudSyncState({ status: 'connecting' });

    const unsubscribeSnapshot = subscribeFirestorePortfolio(
      SHARED_PORTFOLIO_DOC_ID,
      (payload) => {
        // First connection and doc doesn't exist yet -> seed cloud with current local portfolio
        if (!payload.exists) {
          if (!hasSeededCloudRef.current) {
            hasSeededCloudRef.current = true;
            const nowMs = Date.now();
            lastLocalMutationMsRef.current = nowMs;
            syncToFirestore(
              SHARED_PORTFOLIO_DOC_ID,
              plotsRef.current,
              settingsRef.current,
              nowMs
            )
              .then((res) => {
                setCloudSyncState({
                  status: 'synced',
                  lastSyncedAt: res.timestamp,
                  lastUpdatedBy: user.email || null,
                });
              })
              .catch(() => {});
          }
          return;
        }

        // Ignore stale snapshots older than a recent local mutation
        if (
          lastLocalMutationMsRef.current > 0 &&
          payload.clientUpdatedAtMs > 0 &&
          payload.clientUpdatedAtMs < lastLocalMutationMsRef.current
        ) {
          setCloudSyncState((prev) => ({
            ...prev,
            status: 'synced',
            lastSyncedAt: prev.lastSyncedAt || new Date().toLocaleTimeString('th-TH'),
          }));
          return;
        }

        let didApplyUpdate = false;

        if (Array.isArray(payload.plots) && (payload.plots.length > 0 || payload.clientUpdatedAtMs > 0)) {
          const mergedPlots = mergeIncomingFirestorePlots(payload.plots, plotsRef.current);
          setPlots(mergedPlots);
          savePlotsToStorage(mergedPlots, true);
          didApplyUpdate = true;
        }

        if (payload.settings) {
          const mergedSettings: PortfolioSettings = {
            ...settingsRef.current,
            ...payload.settings,
          };
          setSettings(mergedSettings);
          saveSettingsToStorage(mergedSettings, true);
          didApplyUpdate = true;
        }

        const timeStr = new Date().toLocaleTimeString('th-TH');
        setCloudSyncState({
          status: 'synced',
          lastSyncedAt: timeStr,
          lastUpdatedBy: payload.updatedByEmail || user.email || null,
        });

        if (didApplyUpdate && lastLocalMutationMsRef.current > 0 && !payload.fromCache) {
          setToastMessage(
            `⚡ อัปเดตข้อมูลเรียลไทม์จากคลาวด์${payload.updatedByEmail ? ` (${payload.updatedByEmail})` : ''}`
          );
          setTimeout(() => {
            setToastMessage((curr) => (curr?.startsWith('⚡ อัปเดตข้อมูลเรียลไทม์') ? null : curr));
          }, 3500);
        }
      },
      (errInfo) => {
        setCloudSyncState({
          status: 'error',
          errorMessage: errInfo.error,
        });
      }
    );

    return () => {
      unsubscribeSnapshot();
      if (firestoreSyncTimerRef.current) {
        clearTimeout(firestoreSyncTimerRef.current);
      }
    };
  }, [authReady, user]);

  // Keep open detail/edit modals synced in real time when plots update
  useEffect(() => {
    setSelectedPlotForDetail((prev) => (prev ? plots.find((p) => p.id === prev.id) || null : null));
    setEditingPlot((prev) => (prev ? plots.find((p) => p.id === prev.id) || prev : null));
  }, [plots]);

  // Theme synchronization
  useEffect(() => {
    const currentTheme = settings.theme || 'dark';
    document.documentElement.setAttribute('data-theme', currentTheme);
    if (currentTheme === 'light') {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    }
  }, [settings.theme]);

  const handleToggleTheme = () => {
    const nextTheme: 'dark' | 'light' = settings.theme === 'light' ? 'dark' : 'light';
    const updated: PortfolioSettings = { ...settings, theme: nextTheme };
    setSettings(updated);
    saveSettingsToStorage(updated);
    scheduleFirestoreAutoSync(plotsRef.current, updated);
    showToast(nextTheme === 'light' ? '☀️ เปิดใช้งานโหมดสว่าง (Light Mode)' : '🌙 เปิดใช้งานโหมดมืด (Dark Mode)');
  };

  // Google Sheet Sync State
  const [isSyncingSheet, setIsSyncingSheet] = useState(false);
  const [sheetSyncStatus, setSheetSyncStatus] = useState<{
    status: 'idle' | 'syncing' | 'success' | 'error';
    message: string;
    sheetUrl?: string;
    lastSynced?: string;
  }>({
    status: 'idle',
    message: settings.googleSheetId
      ? 'เชื่อมต่อ Google Sheet แล้ว ข้อมูลจะซิงค์อัตโนมัติเมื่อ เพิ่ม, แก้ไข หรือ ลบ'
      : 'เข้าสู่ระบบ Google เพื่อเปิดใช้งานระบบอัปเดต Google Sheet และ Real-Time Cloud อัตโนมัติ',
    sheetUrl: settings.googleSheetId ? `https://docs.google.com/spreadsheets/d/${settings.googleSheetId}` : undefined,
  });

  const showToast = (
    msg: string,
    savedPlotForMap?: LandPlot | null,
    driveUrl?: string | null
  ) => {
    setToastMessage(msg);
    setLastSavedMapPlot(savedPlotForMap || null);
    setLastSavedDriveUrl(driveUrl || null);
    setTimeout(() => {
      setToastMessage(null);
      setLastSavedMapPlot(null);
      setLastSavedDriveUrl(null);
    }, 5500);
  };

  const handleOpenPlotOnSatelliteMap = (plot: LandPlot) => {
    setSelectedPlotForDetail(null);
    setFocusedMapPlotId(plot.id);
    setMapFocusNonce((n) => n + 1);
    setTableViewMode('map');
    setActiveTab('table');
  };

  const handleOpenSimulatorForPlot = (plotId?: string) => {
    if (plotId) {
      setSimulatorPlotId(plotId);
      setSimulatorFocusNonce((n) => n + 1);
    }
    setActiveTab('simulator');
  };

  const handleNavigateToPage = (
    tab: AppPageTab,
    options?: { view?: 'map' | 'table'; section?: SettingsSectionTab }
  ) => {
    if (tab === 'settings') {
      setSettingsInitialTab(options?.section || 'storage');
      setSettingsTabNonce((n) => n + 1);
    }
    if (tab === 'table') {
      if (options?.view === 'map') {
        setFocusedMapPlotId(null);
        setMapFocusNonce((n) => n + 1);
        setTableViewMode('map');
      } else {
        setTableViewResetNonce((n) => n + 1);
        setTableViewMode('table');
      }
    }
    setActiveTab(tab);
  };

  // Sync HTML font scale attribute and style whenever settings.fontSize changes
  useEffect(() => {
    const size = settings.fontSize || 'base';
    document.documentElement.setAttribute('data-font-size', size);
    const fontSizeMap: Record<string, string> = {
      sm: '87.5%',
      base: '100%',
      lg: '112.5%',
      xl: '125%',
    };
    document.documentElement.style.fontSize = fontSizeMap[size] || '100%';
  }, [settings.fontSize]);

  const handleFontSizeChange = (size: AppFontSize) => {
    const updated = { ...settings, fontSize: size };
    setSettings(updated);
    saveSettingsToStorage(updated);
    scheduleFirestoreAutoSync(plotsRef.current, updated);
    const labelMap: Record<string, string> = {
      sm: 'กะทัดรัด (88%)',
      base: 'มาตรฐาน (100%)',
      lg: 'ตัวหนังสือใหญ่ (113%)',
      xl: 'ใหญ่พิเศษ (125%)',
    };
    showToast(`ปรับขนาดตัวอักษรเป็น: ${labelMap[size] || size}`);
  };

  // Background Auto-sync to Google Sheets on any Add, Edit, or Delete
  const syncPlotsToGoogleSheet = async (
    currentPlots: LandPlot[],
    actionLabel: string,
    explicitToken?: string,
    overrideSettings?: PortfolioSettings
  ): Promise<{ success: boolean; spreadsheetUrl?: string; errorMessage?: string }> => {
    const activeSettings = overrideSettings || settingsRef.current;
    if (!activeSettings.googleSheetId && !explicitToken) {
      return { success: false };
    }

    let token = explicitToken || (await getSheetsAccessToken());
    if (!token) {
      setSheetSyncStatus((prev) => ({
        ...prev,
        message: 'บันทึกในระบบแล้ว (เชื่อมต่อสิทธิ์ Google เพื่ออัปเดต Google Sheet อัตโนมัติ)',
      }));
      return { success: false };
    }

    try {
      setIsSyncingSheet(true);
      setSheetSyncStatus((prev) => ({
        ...prev,
        status: 'syncing',
        message: `กำลังอัปเดต Google Sheet (${actionLabel})...`,
      }));

      let currentSheetId = activeSettings.googleSheetId;
      let spreadsheetUrl = '';

      if (currentSheetId) {
        try {
          const res = await updateExistingGoogleSheet(token, currentSheetId, currentPlots, activeSettings);
          spreadsheetUrl = res.spreadsheetUrl;
        } catch (updateErr: any) {
          if (isInsufficientScopesError(updateErr)) {
            throw updateErr;
          }
          console.warn('Update existing sheet failed, attempting fallback create:', updateErr);
          if (
            updateErr.message?.includes('404') ||
            updateErr.message?.includes('not found') ||
            updateErr.message?.includes('400') ||
            updateErr.message?.includes('Unable to parse range')
          ) {
            const res = await createGoogleSheet(token, currentPlots, activeSettings);
            currentSheetId = res.spreadsheetId;
            spreadsheetUrl = res.spreadsheetUrl;
            const newSettings = { ...activeSettings, googleSheetId: currentSheetId };
            setSettings(newSettings);
            saveSettingsToStorage(newSettings);
            await flushFirestoreSyncNow(currentPlots, newSettings);
          } else {
            throw updateErr;
          }
        }
      } else {
        const res = await createGoogleSheet(token, currentPlots, activeSettings);
        currentSheetId = res.spreadsheetId;
        spreadsheetUrl = res.spreadsheetUrl;
        const newSettings = { ...activeSettings, googleSheetId: currentSheetId };
        setSettings(newSettings);
        saveSettingsToStorage(newSettings);
        await flushFirestoreSyncNow(currentPlots, newSettings);
      }

      const timeStr = new Date().toLocaleTimeString('th-TH');
      setSheetSyncStatus({
        status: 'success',
        message: `อัปเดต Google Sheet อัตโนมัติแล้ว (${actionLabel}) เวลา ${timeStr}`,
        sheetUrl: spreadsheetUrl,
        lastSynced: timeStr,
      });
      return { success: true, spreadsheetUrl };
    } catch (err: any) {
      console.error('Google Sheets sync error:', err);
      const isScopeErr = isInsufficientScopesError(err);
      const errMsg = isScopeErr
        ? 'บัญชี Google ยังไม่ได้อนุญาตสิทธิ์ Google Sheets (กดยืนยันสิทธิ์ Google Sheets เพื่อเริ่มการซิงค์)'
        : err.message || 'โปรดตรวจสอบการเชื่อมต่อ';

      setSheetSyncStatus((prev) => ({
        ...prev,
        status: 'error',
        message: isScopeErr
          ? '⚠️ ยังไม่ได้รับสิทธิ์ Google Sheets: กรุณากดปุ่ม "เชื่อมต่อสิทธิ์ Google Sheets"'
          : `ไม่สามารถอัปเดต Google Sheet ได้: ${errMsg}`,
      }));
      return { success: false, errorMessage: errMsg };
    } finally {
      setIsSyncingSheet(false);
    }
  };

  const handleManualSyncSheet = async () => {
    try {
      setIsSyncingSheet(true);
      if (!user) {
        await handleLogin();
        return;
      }

      let token = await getSheetsAccessToken();
      const hasScope = hasGrantedSheetsScope();

      if (!token || !hasScope) {
        showToast('🔑 กรุณากดยืนยันอนุญาตสิทธิ์ Google Sheets ในหน้าต่างป๊อปอัป...');
        const authRes = await googleSignIn({ requestSheetsScope: true });
        token = authRes?.accessToken || null;
        if (!token) {
          setIsSyncingSheet(false);
          return;
        }
      }

      try {
        const res = await syncPlotsToGoogleSheet(plots, 'ซิงค์ข้อมูลทั้งหมด', token);
        if (res.success) {
          showToast('✅ อัปเดตข้อมูลทั้งหมดเข้า Google Sheet สำเร็จ!');
        } else if (res.errorMessage) {
          showToast(`⚠️ ซิงค์ Google Sheet ไม่สำเร็จ: ${res.errorMessage}`);
        }
      } catch (err: any) {
        if (isInsufficientScopesError(err)) {
          showToast('🔑 บัญชียังไม่ได้อนุญาตสิทธิ์ Google Sheets: กำลังเปิดหน้าต่างขอสิทธิ์...');
          const authRes = await googleSignIn({ requestSheetsScope: true });
          if (authRes?.accessToken) {
            const retryRes = await syncPlotsToGoogleSheet(plots, 'ซิงค์ข้อมูลทั้งหมด', authRes.accessToken);
            if (retryRes.success) {
              showToast('✅ อัปเดตข้อมูลทั้งหมดเข้า Google Sheet สำเร็จ!');
            }
          }
        } else {
          throw err;
        }
      }
    } catch (err: any) {
      console.error('Manual sync error:', err);
      const parsed = parseGoogleAuthError(err);
      if (parsed.isUnverifiedApp) {
        setAuthErrorInfo(parsed);
        setIsAuthTroubleshootOpen(true);
      }
    } finally {
      setIsSyncingSheet(false);
    }
  };

  const handleConnectSheetsScope = async () => {
    try {
      showToast('🔑 กำลังเปิดหน้าต่างยืนยันสิทธิ์ Google Sheets & Drive...');
      const token = await connectGoogleSheetsScope();
      if (token) {
        showToast('✅ เชื่อมต่อและอนุญาตสิทธิ์ Google Sheets สำเร็จ! กำลังเริ่มซิงค์ข้อมูล...');
        await syncPlotsToGoogleSheet(plots, 'เชื่อมต่อสิทธิ์สำเร็จ ซิงค์ข้อมูล', token);
      }
    } catch (err: any) {
      console.error('Connect sheets scope error:', err);
      const parsed = parseGoogleAuthError(err);
      if (parsed.isUnverifiedApp) {
        setAuthErrorInfo(parsed);
        setIsAuthTroubleshootOpen(true);
      } else if (!parsed.isCancelled) {
        showToast(`⚠️ ขอสิทธิ์ Google Sheets ไม่สำเร็จ: ${parsed.title}`);
      }
    }
  };

  // Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser: User) => {
        setUser(authedUser);
        setAuthReady(true);
      },
      () => {
        setUser(null);
        setAuthReady(true);
      }
    );
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  const handleLogin = async () => {
    try {
      const res = await googleSignIn();
      if (res?.user) {
        setUser(res.user);
        setAuthReady(true);
        setAuthErrorInfo(null);
        setIsAuthTroubleshootOpen(false);
        showToast(`ยินดีต้อนรับคุณ ${res.user.displayName || res.user.email} (เปิดซิงค์คลาวด์เรียลไทม์แล้ว)`);
        syncPlotsToGoogleSheet(plots, 'เข้าสู่ระบบสำเร็จ ซิงค์ข้อมูล');
      }
    } catch (err: any) {
      console.error('Login error:', err);
      const parsedInfo = err.authErrorInfo || parseGoogleAuthError(err);
      setAuthErrorInfo(parsedInfo);
      if (!parsedInfo.isCancelled) {
        setIsAuthTroubleshootOpen(true);
      }
      showToast(`⚠️ ${parsedInfo.title}`);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutGoogle();
      setUser(null);
      setCloudSyncState({ status: 'disconnected' });
      showToast('ออกจากระบบเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  // Plot operations with RBAC permission enforcement + explicit Save Confirmation for Google Drive & Firebase
  const currentUserRole = getUserRole(user, settings);

  const commitLocalAndCloseModals = (req: PendingSaveSyncRequest, finalPlots: LandPlot[], finalSettings: PortfolioSettings) => {
    setPlots(finalPlots);
    savePlotsToStorage(finalPlots);

    if (finalSettings !== settingsRef.current) {
      setSettings(finalSettings);
      saveSettingsToStorage(finalSettings);
      setSheetSyncStatus((prev) => ({
        ...prev,
        sheetUrl: finalSettings.googleSheetId
          ? `https://docs.google.com/spreadsheets/d/${finalSettings.googleSheetId}`
          : undefined,
      }));
    }

    if (req.mutatedPlot) {
      const latestPlot = finalPlots.find((p) => p.id === req.mutatedPlot!.id) || req.mutatedPlot;
      setFocusedMapPlotId(latestPlot.id);
      if (req.navigateToMap !== false) {
        setMapFocusNonce((n) => n + 1);
      }
      if (selectedPlotForDetail?.id === latestPlot.id) {
        setSelectedPlotForDetail(latestPlot);
      }
    } else if (req.actionType === 'delete_plot' && selectedPlotForDetail) {
      const stillExists = finalPlots.some((p) => p.id === selectedPlotForDetail.id);
      if (!stillExists) {
        setSelectedPlotForDetail(null);
      }
    }

    if (req.closeFormOnComplete) {
      setIsFormOpen(false);
      setEditingPlot(null);
    }
  };

  const handleConfirmLocalAndFirebaseOnly = async () => {
    if (!pendingSaveRequest) return;
    const req = pendingSaveRequest;
    setIsExecutingSaveSync(true);
    setSaveSyncErrorText(null);
    setSaveSyncStepText('กำลังตรวจสอบพิกัดแผนที่ และอัปเดต Firebase Firestore...');

    try {
      let resolvedMutated = req.mutatedPlot || null;
      let finalPlots = req.nextPlots;
      if (resolvedMutated && !hasExactPlotCoords(resolvedMutated)) {
        resolvedMutated = await hydratePlotWithShortUrlResolution(resolvedMutated);
        finalPlots = finalPlots.map((p) => (p.id === resolvedMutated!.id ? resolvedMutated! : p));
      }

      const resolvedReq: PendingSaveSyncRequest = {
        ...req,
        mutatedPlot: resolvedMutated,
        nextPlots: finalPlots,
      };
      commitLocalAndCloseModals(resolvedReq, finalPlots, req.nextSettings);

      if (req.nextSettings.authorizedUsers) {
        syncPortfolioMembersToFirestore(req.nextSettings.authorizedUsers).catch(() => {});
      }

      const fbRes = await flushFirestoreSyncNow(finalPlots, req.nextSettings);
      setPendingSaveRequest(null);

      const toastMapPlot = resolvedMutated || null;
      if (fbRes.ok) {
        showToast(`✅ ${req.toastSuccessText || req.actionTitle} + อัปเดต Firebase Firestore สำเร็จ`, toastMapPlot);
      } else if (fbRes.notSignedIn) {
        showToast(`💾 ${req.toastSuccessText || req.actionTitle} ในระบบแล้ว (เข้าสู่ระบบ Google เพื่อซิงค์ Firebase)`, toastMapPlot);
      } else {
        showToast(`⚠️ บันทึกในเครื่องแล้ว แต่ Firebase ขัดข้อง: ${fbRes.errorMessage || 'ตรวจสอบการเชื่อมต่อ'}`, toastMapPlot);
      }
    } finally {
      setIsExecutingSaveSync(false);
      setSaveSyncStepText(null);
    }
  };

  const handleConfirmFullCloudSave = async () => {
    if (!pendingSaveRequest) return;
    const req = pendingSaveRequest;
    setIsExecutingSaveSync(true);
    setSaveSyncErrorText(null);

    try {
      // 1. Obtain / verify Google OAuth token (covers both Firebase Auth + Drive/Sheets scopes)
      let token = await getSheetsAccessToken();
      if (!token || !hasGrantedSheetsScope()) {
        setSaveSyncStepText('กำลังเปิดหน้าต่างยืนยันบัญชี Google และสิทธิ์ Google Drive...');
        const authRes = await googleSignIn({ requestSheetsScope: true });
        token = authRes?.accessToken || null;
        if (authRes?.user) {
          setUser(authRes.user);
          setAuthReady(true);
        }
        if (!token) {
          throw new Error('ไม่ได้รับสิทธิ์การเข้าถึง Google Drive (กรุณากดอนุญาตในหน้าต่าง Google)');
        }
      }

      // 2. Resolve any pending short Google Maps links and save locally immediately
      let resolvedMutated = req.mutatedPlot || null;
      let workingPlots = [...req.nextPlots];
      if (resolvedMutated && !hasExactPlotCoords(resolvedMutated)) {
        setSaveSyncStepText('กำลังดึงพิกัดแผนที่ดาวเทียมจากลิงก์ Google Maps...');
        resolvedMutated = await hydratePlotWithShortUrlResolution(resolvedMutated);
        workingPlots = workingPlots.map((p) => (p.id === resolvedMutated!.id ? resolvedMutated! : p));
      }

      const resolvedReq: PendingSaveSyncRequest = {
        ...req,
        mutatedPlot: resolvedMutated,
        nextPlots: workingPlots,
      };

      let workingSettings = { ...req.nextSettings };
      commitLocalAndCloseModals(resolvedReq, workingPlots, workingSettings);

      if (workingSettings.authorizedUsers) {
        syncPortfolioMembersToFirestore(workingSettings.authorizedUsers).catch(() => {});
      }

      // 3. Immediately update Firebase Firestore
      setSaveSyncStepText('กำลังอัปเดตฐานข้อมูล Firebase Firestore...');
      const fbRes = await flushFirestoreSyncNow(workingPlots, workingSettings);

      // 4. Immediately upsert to Google Drive (Live JSON + per-plot folder)
      setSaveSyncStepText('กำลังอัปเดตข้อมูลและไฟล์เข้า Google Drive...');
      setDriveSyncStatus((prev) => ({
        ...prev,
        status: 'syncing',
        message: `กำลังอัปเดต Google Drive (${req.actionTitle})...`,
      }));

      const runDriveUpsert = async (tok: string) =>
        syncPortfolioUpdateToGoogleDrive(tok, {
          plots: workingPlots,
          settings: workingSettings,
          mutatedPlot: resolvedMutated,
          actionLabel: req.actionTitle,
        });

      let driveRes;
      try {
        driveRes = await runDriveUpsert(token);
      } catch (driveErr: any) {
        if (
          isInsufficientScopesError(driveErr) ||
          driveErr?.message?.includes('เซสชัน Google หมดอายุ')
        ) {
          setSaveSyncStepText('เซสชัน Drive หมดอายุ กำลังขออนุญาตสิทธิ์ Google Drive ใหม่...');
          const reAuth = await googleSignIn({ requestSheetsScope: true });
          if (!reAuth?.accessToken) {
            throw new Error('กรุณายืนยันสิทธิ์ Google Drive เพื่อบันทึกข้อมูล');
          }
          token = reAuth.accessToken;
          driveRes = await runDriveUpsert(token);
        } else {
          throw driveErr;
        }
      }

      // Merge returned Drive folder/file links back into plots & settings and update Firebase
      let enrichedSomething = false;
      if (driveRes.updatedMutatedPlot) {
        workingPlots = workingPlots.map((p) =>
          p.id === driveRes.updatedMutatedPlot!.id ? driveRes.updatedMutatedPlot! : p
        );
        enrichedSomething = true;
      }
      if (!workingSettings.googleDriveFolderUrl && driveRes.folderWebViewLink) {
        workingSettings = {
          ...workingSettings,
          googleDriveFolderUrl: driveRes.folderWebViewLink,
          lastSyncedAt: new Date().toISOString(),
        };
        enrichedSomething = true;
      } else {
        workingSettings = {
          ...workingSettings,
          lastSyncedAt: new Date().toISOString(),
        };
      }

      if (enrichedSomething) {
        setPlots(workingPlots);
        savePlotsToStorage(workingPlots);
        setSettings(workingSettings);
        saveSettingsToStorage(workingSettings);
        await flushFirestoreSyncNow(workingPlots, workingSettings);
      }

      setDriveSyncStatus({
        status: 'success',
        message: `อัปเดต Google Drive สำเร็จ (${driveRes.liveFileName}) เวลา ${driveRes.updatedAt}`,
        folderUrl: driveRes.plotFolderWebViewLink || driveRes.folderWebViewLink,
        liveFileUrl: driveRes.liveFileWebViewLink,
        lastSynced: driveRes.updatedAt,
      });

      // 5. Update Google Sheets if connected
      let sheetResult: { success: boolean; spreadsheetUrl?: string; errorMessage?: string } = {
        success: false,
      };
      if (workingSettings.googleSheetId) {
        setSaveSyncStepText('กำลังอัปเดตตาราง Google Sheets...');
        sheetResult = await syncPlotsToGoogleSheet(
          workingPlots,
          req.actionTitle,
          token,
          workingSettings
        );
      }

      setPendingSaveRequest(null);

      const latestMutatedPlot = driveRes.updatedMutatedPlot || resolvedMutated || null;
      const driveOpenLink = driveRes.plotFolderWebViewLink || driveRes.liveFileWebViewLink || driveRes.folderWebViewLink || null;
      const summaryParts = ['บันทึกสำเร็จ'];
      if (fbRes.ok) summaryParts.push('Firebase ✓');
      summaryParts.push('Google Drive ✓');
      if (sheetResult.success) summaryParts.push('Google Sheets ✓');

      showToast(
        `✅ ${summaryParts.join(' • ')} (${req.actionTitle})`,
        latestMutatedPlot,
        driveOpenLink
      );
    } catch (err: any) {
      console.error('Full cloud save sync error:', err);
      const parsed = parseGoogleAuthError(err);
      if (parsed.isUnverifiedApp || parsed.isUnauthorizedDomain) {
        setAuthErrorInfo(parsed);
        setIsAuthTroubleshootOpen(true);
      }
      const errMsg = parsed.isCancelled
        ? 'ยกเลิกการยืนยันบัญชี Google (ยังไม่ได้อัปเดต Google Drive)'
        : err?.message || 'ไม่สามารถอัปเดตข้อมูลไปยัง Google Drive ได้';
      setDriveSyncStatus((prev) => ({
        ...prev,
        status: 'error',
        message: errMsg,
      }));
      setSaveSyncErrorText(errMsg);
    } finally {
      setIsExecutingSaveSync(false);
      setSaveSyncStepText(null);
    }
  };

  const openSaveConfirmModal = (request: PendingSaveSyncRequest) => {
    setSaveSyncErrorText(null);
    setSaveSyncStepText(null);
    setPendingSaveRequest(request);
  };

  const handleSavePlot = (
    savedPlot: LandPlot,
    options?: { navigateToMap?: boolean; skipConfirmDrive?: boolean }
  ) => {
    if (!hasPermission(currentUserRole, 'canEdit')) {
      showToast('⚠️ สิทธิ์ของคุณคือ ผู้เข้าชม (Viewer) - ดูและพิมพ์รายงานได้เท่านั้น ไม่สามารถแก้ไขข้อมูลได้');
      return;
    }
    const hydratedPlot = hydratePlotCoordinates(savedPlot);
    const exists = plots.some((p) => p.id === hydratedPlot.id);
    const updatedList = exists
      ? plots.map((p) => (p.id === hydratedPlot.id ? hydratedPlot : p))
      : [...plots, hydratedPlot];

    if (options?.skipConfirmDrive) {
      setPlots(updatedList);
      savePlotsToStorage(updatedList);
      if (selectedPlotForDetail?.id === hydratedPlot.id) {
        setSelectedPlotForDetail(hydratedPlot);
      }
      flushFirestoreSyncNow(updatedList, settingsRef.current).catch(() => {});

      if (!hasExactPlotCoords(hydratedPlot)) {
        hydratePlotWithShortUrlResolution(hydratedPlot)
          .then((resolved) => {
            if (!hasExactPlotCoords(resolved)) return;
            const nextList = plotsRef.current.map((p) => (p.id === resolved.id ? resolved : p));
            setPlots(nextList);
            savePlotsToStorage(nextList);
            flushFirestoreSyncNow(nextList, settingsRef.current).catch(() => {});
          })
          .catch(() => {});
      }
      return;
    }

    const orderStr = String(hydratedPlot.orderNumber || 0).padStart(2, '0');
    const safeTitle = (hydratedPlot.title || 'ไม่ระบุชื่อแปลง').trim();
    const pendingImagesCount = (hydratedPlot.images || []).filter(
      (img) => !img.driveFileId && img.url?.startsWith('data:')
    ).length;

    const affectedFiles = [
      'Land_Portfolio_Live_Sync.json (อัปเดตข้อมูลพอร์ตล่าสุดทั้งหมด)',
      `[แปลงที่ ${orderStr}] ${safeTitle}/ข้อมูลแปลง_${orderStr}.json`,
    ];
    if (pendingImagesCount > 0) {
      affectedFiles.push(`อัปโหลดรูปภาพใหม่ ${pendingImagesCount} รูป เข้าโฟลเดอร์แปลง #${orderStr}`);
    }

    openSaveConfirmModal({
      id: `save-plot-${hydratedPlot.id}-${Date.now()}`,
      actionType: 'save_plot',
      actionTitle: exists
        ? `บันทึกการแก้ไขแปลง #${hydratedPlot.orderNumber}: ${safeTitle}`
        : `เพิ่มแปลงใหม่ #${hydratedPlot.orderNumber}: ${safeTitle}`,
      actionDescription: exists
        ? `ระบบจะบันทึกการเปลี่ยนแปลงของแปลง #${hydratedPlot.orderNumber} (${safeTitle}) ลง Firebase Firestore และเขียนทับ/อัปเดตไฟล์ล่าสุดใน Google Drive ทันที`
        : `ระบบจะเพิ่มแปลงใหม่ #${hydratedPlot.orderNumber} (${safeTitle}) ลง Firebase Firestore และสร้าง/อัปเดตไฟล์ใน Google Drive ทันที`,
      affectedFiles,
      mutatedPlot: hydratedPlot,
      nextPlots: updatedList,
      nextSettings: settingsRef.current,
      navigateToMap: options?.navigateToMap,
      closeFormOnComplete: true,
      toastSuccessText: exists
        ? `บันทึกการแก้ไขแปลง #${hydratedPlot.orderNumber}`
        : `เพิ่มแปลงใหม่ #${hydratedPlot.orderNumber}`,
    });
  };

  const handleDeletePlot = (plotId: string) => {
    if (!hasPermission(currentUserRole, 'canDelete')) {
      showToast('⚠️ สิทธิ์ของคุณคือ ผู้เข้าชม (Viewer) - ไม่สามารถลบแปลงที่ดินได้');
      return;
    }
    const targetPlot = plots.find((p) => p.id === plotId);
    const updated = plots.filter((p) => p.id !== plotId);

    openSaveConfirmModal({
      id: `delete-plot-${plotId}-${Date.now()}`,
      actionType: 'delete_plot',
      actionTitle: `ลบแปลงที่ดิน #${targetPlot?.orderNumber || ''}: ${targetPlot?.title || ''}`,
      actionDescription: `ระบบจะลบแปลงที่ดิน #${targetPlot?.orderNumber || ''} ออกจากรายการ และอัปเดตข้อมูลล่าสุดที่เหลือ (${updated.length} แปลง) เข้า Firebase Firestore และ Google Drive`,
      affectedFiles: [
        'Land_Portfolio_Live_Sync.json (อัปเดตรายการแปลงที่เหลือใน Google Drive)',
      ],
      mutatedPlot: null,
      nextPlots: updated,
      nextSettings: settingsRef.current,
      navigateToMap: false,
      closeFormOnComplete: true,
      toastSuccessText: `ลบแปลงที่ดิน #${targetPlot?.orderNumber || ''}`,
    });
  };

  const handleDuplicatePlot = (plot: LandPlot) => {
    if (!hasPermission(currentUserRole, 'canCreate')) {
      showToast('⚠️ สิทธิ์ของคุณคือ ผู้เข้าชม (Viewer) - ไม่สามารถเพิ่มหรือทำสำเนาแปลงที่ดินได้');
      return;
    }
    const nextOrder = Math.max(...plots.map((p) => p.orderNumber), 0) + 1;
    const duplicated: LandPlot = hydratePlotCoordinates({
      ...plot,
      id: `plot-${Date.now()}`,
      orderNumber: nextOrder,
      title: `${plot.title} (สำเนา)`,
      status: 'holding',
      saleDate: '',
      soldPrice: 0,
      netReceived: 0,
      driveFolderId: undefined,
      driveFolderWebViewLink: undefined,
      updatedAt: new Date().toISOString(),
    });
    const updated = [...plots, duplicated];
    const orderStr = String(nextOrder).padStart(2, '0');

    openSaveConfirmModal({
      id: `dup-plot-${duplicated.id}-${Date.now()}`,
      actionType: 'duplicate_plot',
      actionTitle: `ทำสำเนาเป็นแปลงใหม่ #${nextOrder}: ${duplicated.title}`,
      actionDescription: `ระบบจะสร้างแปลงสำเนา #${nextOrder} ลง Firebase Firestore และอัปเดตเข้า Google Drive`,
      affectedFiles: [
        'Land_Portfolio_Live_Sync.json (อัปเดตข้อมูลพอร์ตล่าสุด)',
        `[แปลงที่ ${orderStr}] ${duplicated.title}/ข้อมูลแปลง_${orderStr}.json`,
      ],
      mutatedPlot: duplicated,
      nextPlots: updated,
      nextSettings: settingsRef.current,
      navigateToMap: true,
      closeFormOnComplete: false,
      toastSuccessText: `คัดลอกเป็นแปลง #${nextOrder}`,
    });
  };

  const handleResetData = () => {
    const { plots: defPlots, settings: defSettings } = resetDataToDefault();
    openSaveConfirmModal({
      id: `reset-data-${Date.now()}`,
      actionType: 'import_plots',
      actionTitle: 'คืนค่าข้อมูลเริ่มต้นทั้งหมด',
      actionDescription: `ระบบจะอัปเดตข้อมูลเริ่มต้น (${defPlots.length} แปลง) เข้า Firebase Firestore และ Google Drive`,
      affectedFiles: ['Land_Portfolio_Live_Sync.json'],
      mutatedPlot: null,
      nextPlots: defPlots,
      nextSettings: defSettings,
      navigateToMap: false,
      toastSuccessText: 'คืนค่าข้อมูลเริ่มต้น',
    });
  };

  const handleImportPlots = (importedPlots: LandPlot[], importedSettings?: PortfolioSettings) => {
    const nextSettings = importedSettings || settingsRef.current;
    const hydratedImported = importedPlots.map((p) => hydratePlotCoordinates(p));
    openSaveConfirmModal({
      id: `import-plots-${Date.now()}`,
      actionType: 'import_plots',
      actionTitle: `นำเข้าข้อมูลที่ดินทั้งหมด (${hydratedImported.length} รายการ)`,
      actionDescription: `ระบบจะบันทึกข้อมูลที่นำเข้าจำนวน ${hydratedImported.length} แปลง ลง Firebase Firestore และเขียนทับไฟล์พอร์ตล่าสุดใน Google Drive`,
      affectedFiles: [
        `Land_Portfolio_Live_Sync.json (${hydratedImported.length} แปลง)`,
      ],
      mutatedPlot: null,
      nextPlots: hydratedImported,
      nextSettings,
      navigateToMap: false,
      toastSuccessText: `นำเข้าข้อมูลที่ดิน ${hydratedImported.length} รายการ`,
    });
  };

  const handleUpdateSettings = (newSettings: PortfolioSettings) => {
    openSaveConfirmModal({
      id: `save-settings-${Date.now()}`,
      actionType: 'save_settings',
      actionTitle: 'บันทึกการตั้งค่าระบบ & ลิงก์เชื่อมต่อ',
      actionDescription: 'ระบบจะอัปเดตการตั้งค่าพอร์ตโฟลิโอ สิทธิ์ทีมงาน และลิงก์ระบบ ลง Firebase Firestore และ Google Drive',
      affectedFiles: ['Land_Portfolio_Live_Sync.json (การตั้งค่า & ข้อมูลล่าสุด)'],
      mutatedPlot: null,
      nextPlots: plotsRef.current,
      nextSettings: newSettings,
      navigateToMap: false,
      toastSuccessText: 'บันทึกการตั้งค่าระบบและลิงก์',
    });
  };

  const kpis = calculateKPIs(plots);
  const nextOrderNumber = Math.max(...plots.map((p) => p.orderNumber || 0), 0) + 1;

  return (
    <div className="min-h-screen bg-[#0c121e] text-slate-100 flex flex-col font-['IBM_Plex_Sans_Thai','Plus_Jakarta_Sans','Prompt',sans-serif] overflow-x-hidden max-w-full app-container transition-colors duration-200">
      {/* Navigation Bar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={(tab) => {
          if (tab === 'settings') {
            setSettingsInitialTab('storage');
            setSettingsTabNonce((n) => n + 1);
          }
          if (tab === 'table') {
            setTableViewResetNonce((n) => n + 1);
            setTableViewMode('table');
          }
          setActiveTab(tab);
        }}
        onNavigatePage={handleNavigateToPage}
        user={user}
        onLogin={handleLogin}
        onLogout={handleLogout}
        onAddNewPlot={() => {
          if (!hasPermission(currentUserRole, 'canCreate')) {
            showToast('⚠️ สิทธิ์ของคุณคือ ผู้เข้าชม (Viewer) - ดูและพิมพ์รายงาน A4 ได้เท่านั้น');
            return;
          }
          setEditingPlot(null);
          setIsFormOpen(true);
        }}
        settings={settings}
        fontSize={settings.fontSize || 'base'}
        onFontSizeChange={handleFontSizeChange}
        theme={settings.theme || 'dark'}
        onToggleTheme={handleToggleTheme}
        isSyncing={isSyncingSheet || cloudSyncState.status === 'syncing' || driveSyncStatus.status === 'syncing'}
        sheetSyncStatus={sheetSyncStatus}
        driveSyncStatus={driveSyncStatus}
        cloudSyncState={cloudSyncState}
        onOpenSystemLinks={() => {
          setSettingsInitialTab('links');
          setSettingsTabNonce((n) => n + 1);
          setActiveTab('settings');
        }}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 min-w-0">
        {activeTab === 'dashboard' && (
          <KPIDashboard
            plots={plots}
            kpis={kpis}
            settings={settings}
            onNavigateToSimulator={(plotId) => handleOpenSimulatorForPlot(plotId)}
            onNavigateToTable={() => {
              setTableViewResetNonce((n) => n + 1);
              setTableViewMode('table');
              setActiveTab('table');
            }}
            onNavigateToMap={(plotId) => {
              setFocusedMapPlotId(plotId || null);
              setMapFocusNonce((n) => n + 1);
              setTableViewMode('map');
              setActiveTab('table');
            }}
            onNavigateToReports={() => setActiveTab('reports')}
            onSelectPlot={(plot) => setSelectedPlotForDetail(plot)}
            onFilterTable={(query) => {
              if (query === 'holding') {
                setTableStatusFilter('holding');
                setTableSearchQuery('');
              } else {
                setTableSearchQuery(query);
              }
              setTableViewResetNonce((n) => n + 1);
              setTableViewMode('table');
              setActiveTab('table');
            }}
          />
        )}

        {activeTab === 'table' && (
          <LandTable
            plots={plots}
            initialSearchTerm={tableSearchQuery}
            initialStatusFilter={tableStatusFilter}
            onSelectPlot={(plot) => setSelectedPlotForDetail(plot)}
            onOpenOnMap={handleOpenPlotOnSatelliteMap}
            onUpdatePlot={handleSavePlot}
            focusedMapPlotId={focusedMapPlotId}
            mapFocusNonce={mapFocusNonce}
            tableResetNonce={tableViewResetNonce}
            onViewModeChange={setTableViewMode}
            onEditPlot={(plot) => {
              if (!hasPermission(currentUserRole, 'canEdit')) {
                showToast('⚠️ สิทธิ์ของคุณคือ ผู้เข้าชม (Viewer) - ดูและพิมพ์รายงานได้เท่านั้น');
                return;
              }
              setEditingPlot(plot);
              setIsFormOpen(true);
            }}
            onDeletePlot={handleDeletePlot}
            onDuplicatePlot={handleDuplicatePlot}
            onAddNewPlot={() => {
              if (!hasPermission(currentUserRole, 'canCreate')) {
                showToast('⚠️ สิทธิ์ของคุณคือ ผู้เข้าชม (Viewer) - ไม่สามารถเพิ่มแปลงที่ดินได้');
                return;
              }
              setEditingPlot(null);
              setIsFormOpen(true);
            }}
            onExportCsv={() => exportToCsvFile(plots, settings)}
            isSyncingSheet={isSyncingSheet}
            sheetSyncStatus={sheetSyncStatus}
            onSyncSheet={handleManualSyncSheet}
            googleSheetId={settings.googleSheetId}
            isGoogleAuthed={!!user}
            onLoginGoogle={handleLogin}
            settings={settings}
            userRole={currentUserRole}
            onConnectSheetsScope={handleConnectSheetsScope}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsView
            plots={plots}
            settings={settings}
            onSelectPlot={(plot) => setSelectedPlotForDetail(plot)}
            onOpenOnMap={handleOpenPlotOnSatelliteMap}
          />
        )}

        {activeTab === 'simulator' && (
          <KPISimulator
            plots={plots}
            settings={settings}
            onUpdatePlot={handleSavePlot}
            initialPlotId={simulatorPlotId}
            focusNonce={simulatorFocusNonce}
            onOpenOnMap={handleOpenPlotOnSatelliteMap}
          />
        )}

        {activeTab === 'artifact' && (
          <LiveArtifactView plots={plots} kpis={kpis} settings={settings} />
        )}

        {activeTab === 'settings' && (
          <SettingsAndBackup
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            plots={plots}
            onResetData={handleResetData}
            onImportPlots={handleImportPlots}
            user={user}
            onLoginGoogle={handleLogin}
            onNavigateToTable={() => {
              setTableViewResetNonce((n) => n + 1);
              setTableViewMode('table');
              setActiveTab('table');
            }}
            onNavigatePage={handleNavigateToPage}
            onOpenGoogleAuthTroubleshoot={() => setIsAuthTroubleshootOpen(true)}
            initialTab={settingsInitialTab}
            initialTabNonce={settingsTabNonce}
            cloudSyncState={cloudSyncState}
          />
        )}
      </main>

      {/* Form Modal (Add / Edit) */}
      {isFormOpen && (
        <ErrorBoundary
          fallbackTitle="เกิดข้อผิดพลาดในการเปิดฟอร์มแก้ไขแปลงที่ดิน"
          onReset={() => {
            setIsFormOpen(false);
            setEditingPlot(null);
          }}
        >
          <LandFormModal
            key={editingPlot ? editingPlot.id : `new-${nextOrderNumber}`}
            isOpen={isFormOpen}
            onClose={() => {
              setIsFormOpen(false);
              setEditingPlot(null);
            }}
            onSave={handleSavePlot}
            onDelete={handleDeletePlot}
            initialData={editingPlot}
            nextOrderNumber={nextOrderNumber}
            isGoogleAuthed={!!user}
            googleSheetId={settings.googleSheetId}
            onLoginGoogle={handleLogin}
            isSyncingSheet={isSyncingSheet}
            sheetSyncStatus={sheetSyncStatus}
            driveSyncStatus={driveSyncStatus}
            cloudSyncStatus={cloudSyncState}
          />
        </ErrorBoundary>
      )}

      {/* Detail Modal */}
      {selectedPlotForDetail && (
        <ErrorBoundary
          fallbackTitle="เกิดข้อผิดพลาดในการเปิดหน้ารายละเอียดแปลงที่ดิน"
          onReset={() => setSelectedPlotForDetail(null)}
        >
          <LandDetailModal
            key={selectedPlotForDetail.id}
            plot={selectedPlotForDetail}
            onClose={() => setSelectedPlotForDetail(null)}
            onEdit={(plot) => {
              setSelectedPlotForDetail(null);
              setEditingPlot(plot);
              setIsFormOpen(true);
            }}
            onDelete={(plot) => {
              handleDeletePlot(plot.id);
            }}
            onSimulate={(plot) => {
              setSelectedPlotForDetail(null);
              handleOpenSimulatorForPlot(plot.id);
            }}
            onOpenOnMap={handleOpenPlotOnSatelliteMap}
            onUpdatePlot={handleSavePlot}
            settings={settings}
            user={user}
            onLoginGoogle={handleLogin}
          />
        </ErrorBoundary>
      )}

      {/* Google Auth Troubleshoot Modal for Vercel / Custom Domains */}
      <GoogleAuthTroubleshootModal
        isOpen={isAuthTroubleshootOpen}
        onClose={() => setIsAuthTroubleshootOpen(false)}
        errorInfo={authErrorInfo}
        onRetry={handleLogin}
      />

      {/* Quick Action Floating Action Button (FAB) on Dashboard and Table views */}
      {(activeTab === 'dashboard' || activeTab === 'table') && (
        <QuickActionFab
          onAddNewPlot={() => {
            if (!hasPermission(currentUserRole, 'canCreate')) {
              showToast('⚠️ สิทธิ์ของคุณคือ ผู้เข้าชม (Viewer) - ดูและพิมพ์รายงาน A4 ได้เท่านั้น');
              return;
            }
            setEditingPlot(null);
            setIsFormOpen(true);
          }}
          onGenerateReport={() => {
            setActiveTab('reports');
            showToast('📄 เปิดหน้าพิมพ์รายงานและสรุปข้อมูล A4 แล้ว');
          }}
          onSyncSheet={handleManualSyncSheet}
          isSyncingSheet={isSyncingSheet}
          canCreate={hasPermission(currentUserRole, 'canCreate')}
        />
      )}

      {/* Explicit Save Confirmation Modal for Google Drive, Sheets & Firebase Firestore */}
      <SaveSyncConfirmModal
        request={pendingSaveRequest}
        user={user}
        hasDriveScopeToken={hasGrantedSheetsScope()}
        isExecuting={isExecutingSaveSync}
        executionStepText={saveSyncStepText}
        executionError={saveSyncErrorText}
        onConfirmFullCloudSave={handleConfirmFullCloudSave}
        onConfirmLocalAndFirebaseOnly={handleConfirmLocalAndFirebaseOnly}
        onCancel={() => {
          if (!isExecutingSaveSync) {
            setPendingSaveRequest(null);
            setSaveSyncErrorText(null);
            setSaveSyncStepText(null);
          }
        }}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 left-6 sm:left-auto sm:right-24 z-50 flex flex-wrap items-center gap-2.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-medium shadow-2xl shadow-emerald-600/40 animate-fade-in border border-emerald-400/30 max-w-[calc(100vw-3rem)]">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{toastMessage}</span>
          {lastSavedDriveUrl && (
            <a
              href={lastSavedDriveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-blue-950/90 hover:bg-blue-900 text-blue-200 text-xs font-bold border border-blue-300/30 inline-flex items-center gap-1 transition-colors"
            >
              <span>เปิด Google Drive</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          {lastSavedMapPlot && (
            <button
              type="button"
              onClick={() => handleOpenPlotOnSatelliteMap(lastSavedMapPlot)}
              className="px-2.5 py-1 rounded-lg bg-slate-950/80 hover:bg-slate-900 text-emerald-300 text-xs font-bold border border-emerald-300/30 cursor-pointer transition-colors"
            >
              ดูบนแผนที่ดาวเทียม
            </button>
          )}
        </div>
      )}
    </div>
  );
}
