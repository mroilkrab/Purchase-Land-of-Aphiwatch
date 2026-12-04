import { PortfolioSettings, SystemLinkCategory } from '../types/land';

export type AppPageTab =
  | 'dashboard'
  | 'table'
  | 'reports'
  | 'simulator'
  | 'artifact'
  | 'settings';

export type SettingsSectionTab =
  | 'storage'
  | 'links'
  | 'csv'
  | 'general'
  | 'hybrid'
  | 'permissions';

export interface AppPageLinkDescriptor {
  id: string;
  labelThai: string;
  description: string;
  tab: AppPageTab;
  view?: 'map' | 'table';
  section?: SettingsSectionTab;
}

export const APP_PAGE_LINKS: AppPageLinkDescriptor[] = [
  {
    id: 'page-table',
    labelThai: 'ตารางข้อมูล & บัญชีซื้อขาย',
    description: 'หน้าหลักจัดการแปลงที่ดิน คอนโดมิเนียม โฉนด และยอดซื้อ-ขาย',
    tab: 'table',
  },
  {
    id: 'page-map',
    labelThai: 'แผนที่พิกัดดาวเทียม (ในตาราง)',
    description: 'ดูตำแหน่งแปลงทั้งหมดบนแผนที่ดาวเทียมพร้อมตัวกรองสถานะ',
    tab: 'table',
    view: 'map',
  },
  {
    id: 'page-dashboard',
    labelThai: 'แดชบอร์ด & KPI ภาพรวม',
    description: 'สรุปมูลค่าพอร์ต ต้นทุนรวม กำไรคาดหวัง และสัดส่วนสถานะ',
    tab: 'dashboard',
  },
  {
    id: 'page-reports',
    labelThai: 'รายงานกำไรขาดทุน & พิมพ์ A4',
    description: 'รายงานสรุปผลตอบแทนรายแปลงพร้อมพิมพ์และส่งออก PDF',
    tab: 'reports',
  },
  {
    id: 'page-simulator',
    labelThai: 'แบบจำลองราคาขาย & กำไรสุทธิ',
    description: 'คำนวณราคาตั้งขาย ค่าคอมมิชชั่น ภาษี และผลตอบแทนสุทธิ',
    tab: 'simulator',
  },
  {
    id: 'page-artifact',
    labelThai: 'Live Artifact (สรุปพอร์ตพร้อมแชร์)',
    description: 'หน้าสรุปพอร์ตแบบเรียลไทม์สำหรับนำเสนอและแชร์ให้ผู้ร่วมลงทุน',
    tab: 'artifact',
  },
  {
    id: 'page-links',
    labelThai: 'จัดการลิงก์ระบบ & Vercel',
    description: 'ตั้งค่า URL Vercel, ลิงก์ทุกหน้า, Google Sheets และ Drive',
    tab: 'settings',
    section: 'links',
  },
  {
    id: 'page-settings',
    labelThai: 'ตั้งค่า & สำรองข้อมูล Hybrid Cloud',
    description: 'จัดการฐานข้อมูล Firestore, D1, Backup JSON/CSV และสิทธิ์ทีมงาน',
    tab: 'settings',
    section: 'storage',
  },
];

export const SYSTEM_LINK_CATEGORIES: {
  id: SystemLinkCategory;
  labelThai: string;
  badgeClass: string;
}[] = [
  {
    id: 'app_access',
    labelThai: 'ลิงก์เข้าใช้งานระบบ',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  {
    id: 'cloud_sync',
    labelThai: 'คลาวด์ & ฐานข้อมูล',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  {
    id: 'land_agency',
    labelThai: 'หน่วยงานที่ดิน / กรมธนารักษ์',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  {
    id: 'team_resource',
    labelThai: 'เอกสาร / ทรัพยากรทีม',
    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  },
  {
    id: 'other',
    labelThai: 'ลิงก์อื่นๆ',
    badgeClass: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
  },
];

export const getCategoryMeta = (category: SystemLinkCategory) => {
  return (
    SYSTEM_LINK_CATEGORIES.find((c) => c.id === category) ||
    SYSTEM_LINK_CATEGORIES[SYSTEM_LINK_CATEGORIES.length - 1]
  );
};

export const isVercelHostname = (hostname?: string): boolean => {
  const host = (hostname || (typeof window !== 'undefined' ? window.location.hostname : '')).toLowerCase();
  return host.endsWith('.vercel.app') || host.includes('.vercel.');
};

export const getRuntimeOrigin = (): string => {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return '';
};

/**
 * Normalizes and validates an HTTP/HTTPS URL safely.
 * Rejects dangerous protocols such as javascript:, data:, vbscript:, file:.
 */
export const normalizeSystemUrl = (raw: string): string => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return '';
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
};

export const isValidHttpUrl = (raw: string): boolean => {
  if (!raw || !raw.trim()) return false;
  return normalizeSystemUrl(raw) !== '';
};

/**
 * Accepts either a raw Google Spreadsheet ID or a full Google Sheets URL
 * (e.g. https://docs.google.com/spreadsheets/d/1AbC.../edit#gid=0) and extracts the ID.
 */
export const extractGoogleSheetId = (input: string): string => {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9-_]+)/i);
  if (queryMatch && queryMatch[1]) {
    return queryMatch[1];
  }

  return trimmed.replace(/^\/+|\/+$/g, '');
};

export const buildGoogleSheetUrl = (sheetId?: string): string => {
  const cleaned = extractGoogleSheetId(sheetId || '');
  return cleaned ? `https://docs.google.com/spreadsheets/d/${cleaned}/edit` : '';
};

export const getPrimarySystemUrl = (settings: PortfolioSettings): string => {
  const custom = normalizeSystemUrl(settings.customAppUrl || '');
  if (custom) return custom;

  if (typeof window !== 'undefined' && window.location?.origin) {
    const host = window.location.hostname.toLowerCase();
    if (isVercelHostname(host) || (!host.includes('.run.app') && host !== 'localhost' && host !== '127.0.0.1')) {
      return window.location.origin;
    }
  }

  const shared = normalizeSystemUrl(settings.sharedAppUrl || '');
  if (shared) return shared;

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  return normalizeSystemUrl(settings.devAppUrl || '');
};

/**
 * Builds a clean deep-link URL to a specific page/view in the application.
 */
export const buildAppPageUrl = (
  baseUrl: string,
  options: {
    tab: AppPageTab;
    view?: 'map' | 'table';
    plotId?: string | null;
    section?: SettingsSectionTab;
  }
): string => {
  const normalizedBase = normalizeSystemUrl(baseUrl) || getRuntimeOrigin();
  if (!normalizedBase) return '';

  try {
    const url = new URL(normalizedBase);
    url.pathname = '/';
    url.search = '';
    url.searchParams.set('tab', options.tab);
    if (options.view === 'map') {
      url.searchParams.set('view', 'map');
    }
    if (options.plotId) {
      url.searchParams.set('plot', options.plotId);
    }
    if (options.tab === 'settings' && options.section) {
      url.searchParams.set('section', options.section);
    }
    return url.toString();
  } catch {
    return normalizedBase;
  }
};

export interface ParsedAppRoute {
  tab: AppPageTab;
  openMap: boolean;
  plotId: string | null;
  settingsSection: SettingsSectionTab;
}

const VALID_TABS: AppPageTab[] = ['dashboard', 'table', 'reports', 'simulator', 'artifact', 'settings'];
const VALID_SECTIONS: SettingsSectionTab[] = ['storage', 'links', 'csv', 'general', 'hybrid', 'permissions'];

export const parseRouteFromLocation = (): ParsedAppRoute => {
  if (typeof window === 'undefined') {
    return { tab: 'table', openMap: false, plotId: null, settingsSection: 'storage' };
  }

  try {
    const url = new URL(window.location.href);
    const paramTab = url.searchParams.get('tab') as AppPageTab | null;
    const paramView = url.searchParams.get('view');
    const paramPlot = url.searchParams.get('plot');
    const paramSection = url.searchParams.get('section') as SettingsSectionTab | null;
    const pathSegment = url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();

    let tab: AppPageTab = 'table';
    let openMap = paramView === 'map';
    let settingsSection: SettingsSectionTab = 'storage';

    if (paramTab && VALID_TABS.includes(paramTab)) {
      tab = paramTab;
    } else if (pathSegment === 'map') {
      tab = 'table';
      openMap = true;
    } else if (pathSegment === 'links') {
      tab = 'settings';
      settingsSection = 'links';
    } else if (VALID_TABS.includes(pathSegment as AppPageTab)) {
      tab = pathSegment as AppPageTab;
    }

    if (paramSection && VALID_SECTIONS.includes(paramSection)) {
      settingsSection = paramSection;
    }

    return {
      tab,
      openMap,
      plotId: paramPlot || null,
      settingsSection,
    };
  } catch {
    return { tab: 'table', openMap: false, plotId: null, settingsSection: 'storage' };
  }
};

export const syncRouteToUrl = (options: {
  tab: AppPageTab;
  view?: 'map' | 'table';
  plotId?: string | null;
  section?: SettingsSectionTab;
}) => {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', options.tab);

    if (options.tab === 'table' && options.view === 'map') {
      url.searchParams.set('view', 'map');
    } else {
      url.searchParams.delete('view');
    }

    if (options.plotId && (options.tab === 'table' || options.tab === 'simulator')) {
      url.searchParams.set('plot', options.plotId);
    } else {
      url.searchParams.delete('plot');
    }

    if (options.tab === 'settings' && options.section) {
      url.searchParams.set('section', options.section);
    } else {
      url.searchParams.delete('section');
    }

    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore history restrictions in sandboxed iframes
  }
};

export const copyTextSafely = async (text: string): Promise<boolean> => {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for iframe clipboard restrictions
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
};

export const buildShareInviteMessage = (
  settings: PortfolioSettings,
  primaryUrl: string
): string => {
  const title = settings.portfolioTitle || 'ระบบบริหารจัดการพอร์ตที่ดิน';
  const owner = settings.ownerName || 'อภิวัชร์';
  const sheetUrl = buildGoogleSheetUrl(settings.googleSheetId);
  const driveUrl = normalizeSystemUrl(settings.googleDriveFolderUrl || '');
  const mapPageUrl = buildAppPageUrl(primaryUrl, { tab: 'table', view: 'map' });
  const dashboardPageUrl = buildAppPageUrl(primaryUrl, { tab: 'dashboard' });

  const lines = [
    `📌 ลิงก์เข้าใช้งาน: ${title}`,
    `👤 เจ้าของพอร์ต: ${owner}`,
    `🌐 หน้าหลักตารางข้อมูล: ${primaryUrl}`,
  ];

  if (dashboardPageUrl) {
    lines.push(`📈 หน้าแดชบอร์ด KPI: ${dashboardPageUrl}`);
  }
  if (mapPageUrl) {
    lines.push(`🛰️ แผนที่พิกัดดาวเทียม: ${mapPageUrl}`);
  }
  if (sheetUrl) {
    lines.push(`📊 Google Sheets บัญชีข้อมูล: ${sheetUrl}`);
  }
  if (driveUrl) {
    lines.push(`📁 Google Drive เอกสาร/โฉนด: ${driveUrl}`);
  }

  lines.push(`⚡ รองรับการอัปเดตข้อมูลแบบเรียลไทม์ทั้งบนมือถือและคอมพิวเตอร์ (แนะนำ Chrome / Safari)`);
  return lines.join('\n');
};
