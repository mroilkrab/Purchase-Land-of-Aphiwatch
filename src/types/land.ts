export interface SubParcel {
  id: string;
  deedNumber: string; // เลขที่ดิน/เลขโฉนด
  rai: number;
  ngan: number;
  sqWah: number;
  totalSqWah: number;
  mapsUrl?: string;
  latitude?: number;
  longitude?: number;
  notes?: string;
}

export type DocumentChecklistCategory =
  | 'deed'         // โฉนดที่ดิน / น.ส. 4 จ. / น.ส. 3 ก.
  | 'tax_receipt'  // ใบเสร็จภาษีที่ดิน / ค่าธรรมเนียม
  | 'survey_map'   // แผนที่รังวัด / ระวางที่ดิน
  | 'contract'     // สัญญาจะซื้อจะขาย / บันทึกมัดจำ
  | 'appraisal'    // ใบประเมินราคา / ราคาประเมินธนารักษ์
  | 'id_doc';      // สำเนาบัตรประชาชน / ทะเบียนบ้าน

export interface DocumentChecklistItemState {
  hasPhysicalHardCopy?: boolean;
  verified?: boolean;
  note?: string;
  updatedAt?: string;
}

export type DocumentChecklistRecord = Record<string, DocumentChecklistItemState>;

export interface LandPlotImage {
  id: string;
  url: string; // Data URL or cloud URL
  title: string;
  type: 'deed' | 'photo' | 'cadastral' | 'contract' | 'tax_receipt' | 'appraisal' | 'other';
  uploadedAt: string;
  category?: DocumentChecklistCategory;
  driveFileId?: string;
  driveWebViewLink?: string;
  driveThumbnailLink?: string;
}

export type LandStatus = 'holding' | 'for_sale' | 'sold' | 'consignment'; // ถือครอง, กำลังประกาศขาย, ขายแล้ว, ขายฝาก

export type CondoOwnershipQuota = 'thai' | 'foreign'; // โควตาคนไทย / โควตาต่างชาติ
export type DebtFreeCertStatus = 'not_requested' | 'requested' | 'issued'; // ใบปลอดหนี้ค่าส่วนกลาง

export interface CondoInfo {
  // ข้อมูลห้องชุด / อาคารชุด (อ.ช. 2)
  projectName?: string; // ชื่อโครงการคอนโดมิเนียม
  buildingOrTower?: string; // อาคาร / ตึก (เช่น อาคาร A, Tower 1)
  floorNumber?: string; // ชั้นที่
  unitNumber?: string; // เลขที่ห้องชุด
  condoDeedNumber?: string; // เลขที่หนังสือกรรมสิทธิ์ห้องชุด (อ.ช. 2)
  usableAreaSqm?: number; // พื้นที่ใช้สอย (ตร.ม.)
  pricePerSqm?: number; // ราคาเฉลี่ยต่อ ตร.ม. (คำนวณอัตโนมัติ)
  roomLayout?: string; // รูปแบบห้อง (เช่น Studio, 1 Bed, 2 Bed, Penthouse)
  parkingRights?: string; // สิทธิ์ที่จอดรถ (เช่น 1 คัน Fixed / หมุนเวียน)
  ownershipQuota?: CondoOwnershipQuota; // สัดส่วนโควตาการถือครอง (ไทย / ต่างชาติ)
  monthlyRentIncome?: number; // ค่าเช่าคาดหวังหรือได้รับต่อเดือน (บาท)

  // ข้อมูลนิติบุคคลอาคารชุด (Condominium Juristic Person)
  juristicName?: string; // ชื่อนิติบุคคลอาคารชุด
  juristicRegNumber?: string; // เลขทะเบียนนิติบุคคลอาคารชุด
  juristicManagerName?: string; // ชื่อผู้จัดการนิติบุคคล / นิติฯ ผู้ดูแล
  juristicPhone?: string; // เบอร์โทรศัพท์สำนักงานนิติบุคคล
  juristicEmail?: string; // อีเมล / Line ติดต่อนิติบุคคล
  commonFeePerSqm?: number; // ค่าส่วนกลาง (บาท/ตร.ม./เดือน)
  annualCommonFee?: number; // ค่าส่วนกลางรวมต่อปี (บาท)
  commonFeePaidUntil?: string; // ชำระค่าส่วนกลางถึงวันที่/งวด
  sinkingFundPaid?: number; // เงินกองทุนส่วนกลาง (Sinking Fund) ที่ชำระแล้ว (บาท)
  debtFreeCertStatus?: DebtFreeCertStatus; // สถานะใบปลอดหนี้ค่าส่วนกลาง
  debtFreeCertDate?: string; // วันที่ออก/หมดอายุใบปลอดหนี้
  juristicNotes?: string; // หมายเหตุนิติบุคคล / ข้อกำหนดอาคารชุด
}

export interface LandPlot {
  id: string;
  orderNumber: number; // ลำดับ
  purchaseDate: string; // วันที่ซื้อ เช่น "23/3/2569"
  saleDate: string; // วันที่ขาย เช่น "ขายแล้ว" หรือ "18/2/2568"
  title: string; // รายละเอียดที่ดิน
  landType: string; // ประเภท: ที่ดินเปล่า, ขายฝาก, น.ส.3, บ้านพร้อมที่ดิน, ที่ดินเปล่า (แบ่งโฉนด), อาคารพาณิชย์, คอนโดมิเนียม / ห้องชุด
  subdistrict: string; // ตำบล/แขวง
  district: string; // อำเภอ/เขต
  province: string; // จังหวัด
  primaryDeedNumber: string; // เลขที่ดินหลัก
  mapsUrl: string; // ลิงก์แผนที่ Google Maps
  latitude?: number; // ละติจูด
  longitude?: number; // ลองจิจูด
  
  // Land Area (ขนาดที่ดินรวม)
  rai: number; // ไร่
  ngan: number; // งาน
  sqWah: number; // ตารางวา
  totalRai: number; // รวมจำนวนที่ดิน (ไร่) คำนวณเป็นทศนิยม
  totalSqWah: number; // รวมจำนวนที่ดิน (ตร.ว.)
  
  // Partial sales & remaining area (ขายไปบางส่วน และ คงเหลือ)
  partiallySoldRai?: number;
  partiallySoldNgan?: number;
  partiallySoldSqWah?: number;
  partiallySoldTotalSqWah?: number;
  remainingSqWah?: number;
  
  // Sub parcels (โฉนดย่อยในแปลงเดียวกัน)
  subParcels?: SubParcel[];

  // ข้อมูลคอนโดมิเนียม & นิติบุคคลอาคารชุด
  isCondoOrJuristic?: boolean;
  condoInfo?: CondoInfo;
  
  // Costs & Valuation (ราคาและการลงทุน)
  pricePerRai: number; // ไร่ละ
  pricePerSqWah: number; // ตารางวาละ
  purchasePrice: number; // ราคารวม/ราคาซื้อ
  taxAndFees: number; // จ่ายค่าธรรมเนียม/ค่าอากร/ภาษี
  surveyCost: number; // จ่ายค่ารังวัด
  otherExpenses: number; // จ่ายค่าใช้จ่ายอื่นๆ
  totalCost: number; // รวมทั้งสิ้น/ทั้งหมด = purchasePrice + taxAndFees + surveyCost + otherExpenses
  
  // Sales & Realization (การขายและกำไร)
  targetSalePrice: number; // ราคาที่ตั้งใจจะขาย (KPI ประมาณการ)
  soldPrice: number; // ราคาที่ขายได้จริง
  commissionFee: number; // ค่าคอมมิชชั่น
  netReceived: number; // สุทธิที่ได้รับ
  
  // Land and Building Tax Act B.E. 2562 (ภาษีที่ดินและสิ่งปลูกสร้าง)
  appraisalPrice?: number; // ราคาประเมินทุนทรัพย์ที่ดิน (บาท)
  taxUsageType?: LandTaxUsageType; // ประเภทการใช้ประโยชน์ตามกฎหมาย
  isIndividualOwner?: boolean; // เจ้าของในนามบุคคลธรรมดา (ได้รับยกเว้น 50 ล้านแรก)
  vacantConsecutiveYears?: number; // ปีที่ทิ้งว่างเปล่าติดต่อกัน (กรณีที่ดินรกร้าง)
  annualLandTax?: number; // ภาษีที่ดินและสิ่งปลูกสร้างต่อปี (บาท)

  status: LandStatus;
  notes: string; // หมายเหตุเพิ่มเติม
  quickNotes?: QuickNoteItem[]; // บันทึกด่วน & ข้อสังเกตชั่วคราว
  images?: LandPlotImage[];
  documentChecklist?: DocumentChecklistRecord;
  driveFolderId?: string; // Google Drive folder ID for this specific plot
  driveFolderWebViewLink?: string; // Web URL to open the Google Drive folder directly
  activityLog?: PlotActivityLogItem[]; // บันทึกประวัติกิจกรรมและการเปลี่ยนสถานะของแปลง
  statusHistory?: PlotActivityLogItem[]; // บันทึกประวัติสถานะย้อนหลัง
  updatedAt: string;
}

export interface PlotActivityLogItem {
  id: string;
  action: 'status_change' | 'create' | 'update' | 'document_upload' | 'note_added' | 'other';
  type?: string;
  fromStatus?: LandStatus | 'draft' | string;
  toStatus?: LandStatus | 'draft' | string;
  status?: LandStatus | 'draft' | string;
  timestamp: string; // ISO string e.g. "2026-10-22T08:15:00.000Z" หรือ วันที่ พ.ศ.
  user?: string;
  userName?: string;
  note?: string;
  details?: string;
}

export type LandTaxUsageType = 
  | 'agricultural' // เกษตรกรรม (0.01% - ยกเว้น 50 ล้านแรก)
  | 'residential_primary' // ที่อยู่อาศัยหลังหลัก (ยกเว้น 50 ล้านแรก)
  | 'residential_other' // ที่อยู่อาศัยหลังอื่น / ปล่อยเช่า (0.02% เริ่มต้น)
  | 'commercial' // พาณิชยกรรม / อุตสาหกรรม / อื่นๆ (0.30% เริ่มต้น)
  | 'vacant'; // รกร้างว่างเปล่า / ไม่ได้ทำประโยชน์ (0.30% + ปรับเพิ่มทุก 3 ปี)

export type QuickNoteTag = 'observation' | 'reminder' | 'agent' | 'urgent' | 'visit' | 'general';

export interface QuickNoteItem {
  id: string;
  text: string;
  createdAt: string; // ISO string e.g. "2026-10-22T08:15:00.000Z"
  tag?: QuickNoteTag;
}

export type AppFontSize = 'sm' | 'base' | 'lg' | 'xl';

export type UserRole = 'owner' | 'editor' | 'viewer';

export interface AuthorizedUser {
  id: string; // email or unique id
  email: string;
  displayName?: string;
  photoUrl?: string;
  role: UserRole; // 'owner': Full access & permissions; 'editor': Add/Edit plots; 'viewer': Read & print only
  status: 'active' | 'pending' | 'revoked';
  addedAt: string;
  addedBy?: string;
  lastLoginAt?: string;
  notes?: string;
}

export type AccessControlPolicy = 'whitelist_only' | 'open_team';

export type SystemLinkCategory = 'app_access' | 'cloud_sync' | 'land_agency' | 'team_resource' | 'other';

export interface SystemLinkItem {
  id: string;
  label: string;
  url: string;
  category: SystemLinkCategory;
  description?: string;
  isPinned?: boolean;
  updatedAt: string;
}

export interface PortfolioSettings {
  ownerName: string;
  portfolioTitle: string;
  defaultCommissionRate: number; // e.g. 3%
  defaultTaxRate: number; // e.g. 2%
  expectedHoldingPeriodMonths?: number; // e.g. 12 or 24 months
  googleSheetId?: string;
  googleDriveFolderUrl?: string;
  sharedAppUrl?: string;
  devAppUrl?: string;
  customAppUrl?: string;
  systemLinks?: SystemLinkItem[];
  lastSyncedAt?: string;
  currency: string;
  fontSize?: AppFontSize;
  theme?: 'dark' | 'light';
  authorizedUsers?: AuthorizedUser[];
  accessPolicy?: AccessControlPolicy;
  adminEmails?: string[];
}

export interface KPIStats {
  totalPlots: number;
  holdingPlots: number;
  soldPlots: number;
  consignmentPlots: number;
  
  totalAreaSqWah: number;
  totalAreaRai: number;
  holdingAreaSqWah: number;
  holdingAreaRai: number;
  
  totalPurchaseCost: number; // ราคารวมซื้อทั้งหมด
  totalAcquisitionCost: number; // รวมต้นทุนทั้งสิ้น (รวมภาษี, ค่ารังวัด, ค่าอื่นๆ)
  totalTargetSalePrice: number; // ราคาที่ตั้งใจจะขายรวม (แปลงที่ยังถือครอง)
  projectedGrossProfit: number; // กำไรคาดหวังรวม
  projectedROI: number; // % ผลตอบแทนคาดหวัง
  
  totalRealizedSales: number; // ยอดขายจริง
  totalNetReceived: number; // สุทธิที่ได้รับจริง
  totalRealizedProfit: number; // กำไรรับรู้แล้ว
  
  provincesCount: number;
}
