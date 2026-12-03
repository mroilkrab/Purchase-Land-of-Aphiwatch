import { CondoInfo, CondoOwnershipQuota, DebtFreeCertStatus, LandPlot } from '../types/land';

function formatThaiAreaLocal(rai: number, ngan: number, sqWah: number): string {
  const r = Number(rai) || 0;
  const ng = Number(ngan) || 0;
  const sw = Number(sqWah) || 0;
  const parts: string[] = [];
  if (r > 0) parts.push(`${r} ไร่`);
  if (ng > 0) parts.push(`${ng} งาน`);
  if (sw > 0 || parts.length === 0) parts.push(`${sw} ตร.ว.`);
  return parts.join(' ');
}

/**
 * ตรวจสอบว่า landType เป็นประเภทคอนโดมิเนียม / ห้องชุดหรือไม่
 */
export function isCondoType(landType?: string): boolean {
  if (!landType) return false;
  const normalized = String(landType).toLowerCase();
  return (
    normalized.includes('คอนโด') ||
    normalized.includes('ห้องชุด') ||
    normalized.includes('อาคารชุด') ||
    normalized.includes('condo')
  );
}

/**
 * ตรวจสอบว่าแปลง/ทรัพย์สินนี้มีข้อมูลคอนโดมิเนียมหรือนิติบุคคลอาคารชุดหรือไม่
 */
export function isCondoOrJuristicPlot(plot?: Partial<LandPlot> | null): boolean {
  if (!plot) return false;
  if (plot.isCondoOrJuristic) return true;
  if (isCondoType(plot.landType)) return true;
  const info = plot.condoInfo;
  if (!info) return false;
  return Boolean(
    info.projectName?.trim() ||
    info.unitNumber?.trim() ||
    info.condoDeedNumber?.trim() ||
    info.juristicName?.trim() ||
    info.juristicRegNumber?.trim() ||
    (info.usableAreaSqm && info.usableAreaSqm > 0) ||
    (info.commonFeePerSqm && info.commonFeePerSqm > 0) ||
    (info.annualCommonFee && info.annualCommonFee > 0)
  );
}

/**
 * คำนวณค่าส่วนกลางต่อปีจากอัตรา/ตร.ม./เดือน และพื้นที่ใช้สอย
 */
export function calculateAnnualCommonFee(condoInfo?: CondoInfo): number {
  if (!condoInfo) return 0;
  const explicitAnnual = Number(condoInfo.annualCommonFee) || 0;
  const feePerSqm = Number(condoInfo.commonFeePerSqm) || 0;
  const areaSqm = Number(condoInfo.usableAreaSqm) || 0;
  if (feePerSqm > 0 && areaSqm > 0) {
    return Math.round(feePerSqm * areaSqm * 12);
  }
  return explicitAnnual;
}

/**
 * คำนวณค่าส่วนกลางรายเดือน
 */
export function calculateMonthlyCommonFee(condoInfo?: CondoInfo): number {
  const annual = calculateAnnualCommonFee(condoInfo);
  if (annual <= 0) return 0;
  return Math.round(annual / 12);
}

/**
 * ป้ายกำกับสถานะใบปลอดหนี้ค่าส่วนกลาง (Debt-Free Certificate)
 */
export function getDebtFreeCertMeta(status?: DebtFreeCertStatus): {
  label: string;
  shortLabel: string;
  badgeClass: string;
  printText: string;
} {
  switch (status) {
    case 'issued':
      return {
        label: 'ออกใบปลอดหนี้แล้ว (พร้อมโอน)',
        shortLabel: 'มีใบปลอดหนี้แล้ว',
        badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        printText: 'ออกใบปลอดหนี้แล้ว',
      };
    case 'requested':
      return {
        label: 'อยู่ระหว่างยื่นขอใบปลอดหนี้',
        shortLabel: 'รอใบปลอดหนี้',
        badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        printText: 'รอออกใบปลอดหนี้',
      };
    case 'not_requested':
    default:
      return {
        label: 'ยังไม่ยื่นขอใบปลอดหนี้',
        shortLabel: 'ยังไม่ขอใบปลอดหนี้',
        badgeClass: 'bg-slate-800 text-slate-300 border-slate-700',
        printText: 'ยังไม่ขอใบปลอดหนี้',
      };
  }
}

/**
 * ป้ายกำกับสัดส่วนโควตาการถือครองห้องชุด
 */
export function getOwnershipQuotaLabel(quota?: CondoOwnershipQuota): string {
  if (quota === 'foreign') return 'โควตาต่างชาติ (Foreign Quota 49%)';
  return 'โควตาคนไทย (Thai Quota 51%)';
}

/**
 * แสดงขนาดพื้นที่อย่างเหมาะสม: ใช้ "ตร.ม." สำหรับคอนโดที่ไม่ได้กรอก ไร่-งาน-ตร.ว.
 */
export function formatAreaOrCondo(plot: Partial<LandPlot>): string {
  const totalSqWah = Number(plot.totalSqWah) || 0;
  const usableAreaSqm = Number(plot.condoInfo?.usableAreaSqm) || 0;
  if (totalSqWah > 0) {
    const landArea = formatThaiAreaLocal(plot.rai || 0, plot.ngan || 0, plot.sqWah || 0);
    if (usableAreaSqm > 0 && isCondoOrJuristicPlot(plot)) {
      return `${landArea} (${usableAreaSqm.toLocaleString('th-TH', { maximumFractionDigits: 2 })} ตร.ม.)`;
    }
    return landArea;
  }
  if (usableAreaSqm > 0) {
    return `${usableAreaSqm.toLocaleString('th-TH', { maximumFractionDigits: 2 })} ตร.ม.`;
  }
  return formatThaiAreaLocal(plot.rai || 0, plot.ngan || 0, plot.sqWah || 0);
}

/**
 * สรุปข้อความคอนโดและนิติบุคคลอาคารชุดสำหรับส่งออก CSV / Google Sheets
 */
export function formatCondoSummaryForExport(plot: Partial<LandPlot>): string {
  if (!isCondoOrJuristicPlot(plot)) return '';
  const c = plot.condoInfo || {};
  const parts: string[] = [];
  if (c.projectName?.trim()) parts.push(`โครงการ ${c.projectName.trim()}`);
  const roomParts = [
    c.buildingOrTower?.trim() ? `อาคาร ${c.buildingOrTower.trim()}` : '',
    c.floorNumber?.trim() ? `ชั้น ${c.floorNumber.trim()}` : '',
    c.unitNumber?.trim() ? `ห้อง ${c.unitNumber.trim()}` : '',
  ].filter(Boolean);
  if (roomParts.length > 0) parts.push(roomParts.join(' '));
  if (c.condoDeedNumber?.trim()) parts.push(`อ.ช.2: ${c.condoDeedNumber.trim()}`);
  if (c.usableAreaSqm && c.usableAreaSqm > 0) parts.push(`${c.usableAreaSqm.toLocaleString('th-TH')} ตร.ม.`);
  if (c.juristicName?.trim()) parts.push(`นิติฯ: ${c.juristicName.trim()}`);
  if (c.juristicRegNumber?.trim()) parts.push(`ทะเบียนนิติฯ ${c.juristicRegNumber.trim()}`);
  if (c.juristicPhone?.trim()) parts.push(`โทรนิติฯ ${c.juristicPhone.trim()}`);
  const annualFee = calculateAnnualCommonFee(c);
  if (annualFee > 0) parts.push(`ส่วนกลาง ${annualFee.toLocaleString('th-TH')} บ./ปี`);
  if (c.debtFreeCertStatus && c.debtFreeCertStatus !== 'not_requested') {
    parts.push(getDebtFreeCertMeta(c.debtFreeCertStatus).shortLabel);
  }
  if (parts.length === 0) return '';
  return `[คอนโด/นิติฯ: ${parts.join(' | ')}]`;
}
