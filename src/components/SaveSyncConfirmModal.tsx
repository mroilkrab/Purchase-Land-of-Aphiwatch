import React from 'react';
import { User } from 'firebase/auth';
import {
  X,
  FolderSync,
  Database,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  KeyRound,
  Save,
  HardDrive,
} from 'lucide-react';
import { LandPlot, PortfolioSettings } from '../types/land';

export interface PendingSaveSyncRequest {
  id: string;
  actionType: 'save_plot' | 'delete_plot' | 'duplicate_plot' | 'import_plots' | 'save_settings' | 'sync_plot_drive';
  actionTitle: string;
  actionDescription: string;
  affectedFiles: string[];
  mutatedPlot?: LandPlot | null;
  nextPlots: LandPlot[];
  nextSettings: PortfolioSettings;
  navigateToMap?: boolean;
  closeFormOnComplete?: boolean;
  toastSuccessText?: string;
}

interface SaveSyncConfirmModalProps {
  request: PendingSaveSyncRequest | null;
  user: User | null;
  hasDriveScopeToken: boolean;
  isExecuting: boolean;
  executionStepText?: string | null;
  executionError?: string | null;
  onConfirmFullCloudSave: () => void;
  onConfirmLocalAndFirebaseOnly: () => void;
  onCancel: () => void;
}

export const SaveSyncConfirmModal: React.FC<SaveSyncConfirmModalProps> = ({
  request,
  user,
  hasDriveScopeToken,
  isExecuting,
  executionStepText,
  executionError,
  onConfirmFullCloudSave,
  onConfirmLocalAndFirebaseOnly,
  onCancel,
}) => {
  if (!request) return null;

  const hasSheet = Boolean(request.nextSettings.googleSheetId?.trim());
  const folderHint = request.nextSettings.googleDriveFolderUrl?.trim()
    ? 'โฟลเดอร์ Google Drive ที่ตั้งค่าไว้ (หรือ Land_Portfolio_Manager)'
    : 'โฟลเดอร์ Land_Portfolio_Manager';

  return (
    <div
      className="fixed inset-0 z-[160] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-sync-confirm-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-slate-800/60">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
              <FolderSync className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="save-sync-confirm-title" className="text-sm sm:text-base font-bold text-white leading-snug">
                ยืนยันบันทึกและอัปเดตข้อมูลขึ้น Cloud
              </h3>
              <p className="text-xs text-slate-300 mt-0.5 truncate">{request.actionTitle}</p>
            </div>
          </div>
          {!isExecuting && (
            <button
              type="button"
              onClick={onCancel}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/70 transition-colors cursor-pointer shrink-0"
              aria-label="ปิดหน้าต่างยืนยัน"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs sm:text-sm max-h-[70dvh] overflow-y-auto">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-200 leading-relaxed">
            {request.actionDescription}
          </div>

          {/* Destinations checklist */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              ปลายทางที่จะอัปเดตทันทีเมื่อยืนยัน
            </div>

            {/* Destination 1: Firebase Firestore */}
            <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/70 flex items-start gap-2.5">
              <Database className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white text-xs">1. Firebase Cloud Firestore (Real-Time)</span>
                  {user ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" /> {user.email}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                      <KeyRound className="w-3 h-3" /> จะขอเข้าสู่ระบบ Google
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  อัปเดตเอกสารพอร์ตกลางทันทีเพื่อให้ทุกหน้าและทุกอุปกรณ์เห็นข้อมูลล่าสุดพร้อมกัน
                </p>
              </div>
            </div>

            {/* Destination 2: Google Drive */}
            <div className="p-3 rounded-xl bg-slate-800/50 border border-blue-500/30 flex items-start gap-2.5">
              <HardDrive className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white text-xs">2. Google Drive ({folderHint})</span>
                  {hasDriveScopeToken ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                      <ShieldCheck className="w-3 h-3" /> พร้อมเขียนทับ/อัปเดต
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                      <KeyRound className="w-3 h-3" /> ต้องอนุญาตสิทธิ์ Google Drive
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  ระบบจะสร้างหรือเขียนทับข้อมูลล่าสุดลงในไฟล์ต่อไปนี้ใน Google Drive ของคุณ:
                </p>
                <ul className="mt-1.5 space-y-1 text-[11px] font-mono text-blue-200 bg-slate-950/70 p-2 rounded-lg border border-slate-800">
                  {request.affectedFiles.map((fileLabel, idx) => (
                    <li key={idx} className="truncate">
                      • {fileLabel}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Destination 3: Google Sheets (if connected) */}
            {hasSheet && (
              <div className="p-3 rounded-xl bg-slate-800/50 border border-emerald-500/30 flex items-start gap-2.5">
                <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white text-xs">3. Google Sheets (ตารางซื้อขายที่เชื่อมต่อไว้)</div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    อัปเดตแถวข้อมูลทั้งหมดใน Google Sheet ปัจจุบันให้ตรงกับข้อมูลใหม่
                  </p>
                </div>
              </div>
            )}
          </div>

          {!hasDriveScopeToken && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] flex items-start gap-2 leading-relaxed">
              <KeyRound className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                หากหน้าต่างเข้าสู่ระบบ Google เด้งขึ้นหลังจากกดยืนยัน กรุณาเลือกบัญชีและกด <strong>อนุญาต (Allow)</strong> เพื่อให้แอปสามารถอัปเดตไฟล์ใน Google Drive และ Google Sheets ได้ทันที
              </span>
            </div>
          )}

          {executionStepText && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs flex items-center gap-2 font-medium">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
              <span>{executionStepText}</span>
            </div>
          )}

          {executionError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-rose-100">การอัปเดต Cloud บางส่วนไม่สำเร็จ</div>
                <div className="mt-0.5">{executionError}</div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-900/95 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
          <button
            type="button"
            disabled={isExecuting}
            onClick={onCancel}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            ยกเลิก
          </button>

          <button
            type="button"
            disabled={isExecuting}
            onClick={onConfirmLocalAndFirebaseOnly}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>บันทึกเฉพาะในแอป & Firebase</span>
          </button>

          <button
            type="button"
            disabled={isExecuting}
            onClick={onConfirmFullCloudSave}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
          >
            {isExecuting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>กำลังอัปเดต...</span>
              </>
            ) : (
              <>
                <FolderSync className="w-4 h-4" />
                <span>ยืนยันบันทึก & อัปเดต Drive + Firebase</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
