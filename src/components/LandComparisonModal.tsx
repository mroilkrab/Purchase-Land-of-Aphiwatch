import React from 'react';
import { 
  X, 
  ArrowRightLeft, 
  MapPin, 
  ExternalLink, 
  Building, 
  Wallet, 
  TrendingUp, 
  Layers, 
  CheckCircle2, 
  Printer, 
  FileSpreadsheet,
  Award,
  Sparkles,
  Maximize2
} from 'lucide-react';
import { LandPlot, PortfolioSettings } from '../types/land';
import { formatCurrency, formatThaiArea, calculatePlotHoldingInfo } from '../services/storage';
import { triggerPrint } from '../utils/print';
import { isCondoOrJuristicPlot, calculateAnnualCommonFee, getDebtFreeCertMeta, formatAreaOrCondo } from '../utils/condo';

interface LandComparisonModalProps {
  plots: LandPlot[];
  isOpen: boolean;
  onClose: () => void;
  onSelectPlot: (plot: LandPlot) => void;
  settings?: PortfolioSettings;
}

export const LandComparisonModal: React.FC<LandComparisonModalProps> = ({
  plots,
  isOpen,
  onClose,
  onSelectPlot,
  settings,
}) => {
  if (!isOpen || plots.length === 0) return null;

  // Best Value Calculations for highlight badges
  const lowestCostPerWah = Math.min(...plots.map((p) => p.pricePerSqWah || (p.totalSqWah > 0 ? p.totalCost / p.totalSqWah : Infinity)));
  const highestAreaWah = Math.max(...plots.map((p) => p.totalSqWah || 0));
  const highestRoi = Math.max(...plots.map((p) => {
    if (!p.totalCost || p.totalCost === 0) return 0;
    if (p.status === 'sold') {
      const net = p.netReceived || p.soldPrice || 0;
      return ((net - p.totalCost) / p.totalCost) * 100;
    }
    const target = p.targetSalePrice || (p.totalCost * 1.3);
    return ((target - p.totalCost) / p.totalCost) * 100;
  }));

  const hasAnyCondo = plots.some((p) => isCondoOrJuristicPlot(p));

  const handlePrint = () => {
    triggerPrint(plots.length >= 3 ? 'landscape' : 'portrait');
  };

  const handleExportCsv = () => {
    const headers = [
      'หัวข้อเปรียบเทียบ',
      ...plots.map((p) => `แปลง #${p.orderNumber} - ${p.title.replace(/"/g, '""')}`),
    ];

    const rows: string[][] = [
      ['สถานะ', ...plots.map((p) => (p.status === 'sold' ? 'ขายแล้ว' : p.status === 'consignment' ? 'รับขายฝาก' : p.status === 'for_sale' ? 'กำลังประกาศขาย' : 'ถือครอง'))],
      ['ประเภทที่ดิน', ...plots.map((p) => p.landType || '-')],
      ['ที่ตั้ง (จังหวัด/อำเภอ)', ...plots.map((p) => `${p.province} / ${p.district}`)],
      ['เลขที่ดิน / โฉนด / อ.ช. 2', ...plots.map((p) => p.condoInfo?.condoDeedNumber || p.primaryDeedNumber || '-')],
      ['ขนาดเนื้อที่ / พื้นที่', ...plots.map((p) => formatAreaOrCondo(p))],
      ['เนื้อที่รวม (ตารางวา)', ...plots.map((p) => (p.totalSqWah || 0).toLocaleString('th-TH'))],
      ...(hasAnyCondo
        ? [
            ['โครงการ / ห้องชุด / นิติบุคคลอาคารชุด', ...plots.map((p) => isCondoOrJuristicPlot(p) ? [p.condoInfo?.projectName, p.condoInfo?.unitNumber ? `ห้อง ${p.condoInfo.unitNumber}` : '', p.condoInfo?.juristicName].filter(Boolean).join(' • ') || 'คอนโด/นิติฯ' : '-')],
            ['ค่าส่วนกลางนิติบุคคล (บาท/ปี)', ...plots.map((p) => { const fee = calculateAnnualCommonFee(p.condoInfo); return fee > 0 ? fee.toLocaleString('th-TH') : '-'; })],
          ]
        : []),
      ['ราคาซื้อที่ดิน (บาท)', ...plots.map((p) => p.purchasePrice.toLocaleString('th-TH'))],
      ['ค่าใช้จ่ายอื่น/ภาษี/รังวัด (บาท)', ...plots.map((p) => ((p.taxAndFees || 0) + (p.surveyCost || 0) + (p.otherExpenses || 0)).toLocaleString('th-TH'))],
      ['ต้นทุนรวมสุทธิทั้งสิ้น (บาท)', ...plots.map((p) => p.totalCost.toLocaleString('th-TH'))],
      ['ต้นทุนเฉลี่ยต่อหน่วย', ...plots.map((p) => p.totalSqWah > 0 ? `${Math.round(p.totalCost / p.totalSqWah).toLocaleString('th-TH')} บ./ตร.ว.` : ((p.condoInfo?.usableAreaSqm || 0) > 0 ? `${Math.round(p.totalCost / Number(p.condoInfo?.usableAreaSqm)).toLocaleString('th-TH')} บ./ตร.ม.` : '-'))],
      ['ราคาตั้งใจขาย (KPI Target)', ...plots.map((p) => (p.targetSalePrice ? p.targetSalePrice.toLocaleString('th-TH') : '-'))],
      ['กำไรคาดหวัง (บาท)', ...plots.map((p) => (p.targetSalePrice && p.targetSalePrice > p.totalCost ? (p.targetSalePrice - p.totalCost).toLocaleString('th-TH') : '-'))],
      ['คาดการณ์ ROI (%)', ...plots.map((p) => {
        if (!p.totalCost) return '-';
        const target = p.targetSalePrice || (p.totalCost * 1.3);
        return `${(((target - p.totalCost) / p.totalCost) * 100).toFixed(1)}%`;
      })],
      ['ระยะเวลาถือครอง', ...plots.map((p) => calculatePlotHoldingInfo(p.purchaseDate).formattedDuration)],
    ];

    const csvContent = '\uFEFF' + [
      headers.map((h) => `"${h}"`).join(','),
      ...rows.map((r) => r.map((c) => `"${c}"`).join(',')),
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', url);
    dlAnchor.setAttribute('download', `land_comparison_${plots.map((p) => p.orderNumber).join('_')}_${Date.now()}.csv`);
    dlAnchor.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md print:static print:p-0 print:bg-transparent print:z-auto print:block">
      <div className="relative w-full max-w-6xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden print:hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-800/90 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  เปรียบเทียบแปลงที่ดินเคียงข้างกัน (Land Comparison Grid)
                </h2>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  {plots.length} แปลง
                </span>
              </div>
              <p className="text-xs text-slate-400">
                เปรียบเทียบมิติเนื้อที่ ต้นทุนต่อตารางวา ผลตอบแทนคาดหวัง และศักยภาพการลงทุนแบบเคียงข้างกัน
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              title="ส่งออกผลการเปรียบเทียบเป็นไฟล์ CSV"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">ส่งออก CSV</span>
            </button>
            <button
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400/30 text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-indigo-600/25 transition-all cursor-pointer"
              title="พิมพ์รายงานเปรียบเทียบแปลงที่ดิน (A4 PDF / Print)"
            >
              <Printer className="w-4 h-4 text-white" />
              <span>พิมพ์รายงาน</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-700/60 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Comparison Content */}
        <div className="overflow-auto flex-1 min-h-0 p-4 sm:p-6 space-y-6">
          {/* Side-by-side Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60 shadow-inner">
            <table className="w-full text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/90 text-slate-300">
                  <th className="p-3.5 font-semibold text-slate-400 w-44 min-w-[160px] sticky left-0 bg-slate-900 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    รายการเปรียบเทียบ
                  </th>
                  {plots.map((plot) => (
                    <th key={plot.id} className="p-3.5 font-bold text-white min-w-[220px] max-w-[280px] border-l border-slate-800/80">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 font-mono text-xs border border-emerald-500/30">
                          แปลง #{plot.orderNumber}
                        </span>
                        <button
                          onClick={() => {
                            onClose();
                            onSelectPlot(plot);
                          }}
                          className="text-[11px] font-normal text-cyan-400 hover:text-cyan-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Maximize2 className="w-3 h-3" /> ดูรายละเอียด
                        </button>
                      </div>
                      <div className="font-semibold text-slate-100 text-sm line-clamp-1" title={plot.title}>
                        {plot.title}
                      </div>
                      <div className="text-[11px] font-normal text-slate-400">
                        {plot.subdistrict}, {plot.district}, {plot.province}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-200">
                {/* 1. Status */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    สถานะปัจจุบัน
                  </td>
                  {plots.map((plot) => (
                    <td key={plot.id} className="p-3 border-l border-slate-800/60">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          plot.status === 'sold'
                            ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                            : plot.status === 'consignment'
                            ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                            : plot.status === 'for_sale'
                            ? 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/30'
                            : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {plot.status === 'sold'
                          ? 'ขายแล้ว'
                          : plot.status === 'consignment'
                          ? 'รับขายฝาก'
                          : plot.status === 'for_sale'
                          ? 'กำลังประกาศขาย'
                          : 'ถือครอง'}
                      </span>
                    </td>
                  ))}
                </tr>

                {/* 2. Land Type */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    ประเภทที่ดิน
                  </td>
                  {plots.map((plot) => (
                    <td key={plot.id} className="p-3 border-l border-slate-800/60 font-medium text-slate-300">
                      {plot.landType || '-'}
                    </td>
                  ))}
                </tr>

                {/* 3. Area Rai-Ngan-Wah or Condo Sq.m. */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    ขนาดเนื้อที่ / พื้นที่ใช้สอย
                  </td>
                  {plots.map((plot) => {
                    const isLargest = plot.totalSqWah === highestAreaWah && highestAreaWah > 0 && plots.length > 1;
                    const areaSqm = Number(plot.condoInfo?.usableAreaSqm) || 0;
                    const isCondoUnitArea = (plot.totalSqWah || 0) === 0 && areaSqm > 0;
                    return (
                      <td key={plot.id} className="p-3 border-l border-slate-800/60">
                        <div className="font-mono font-semibold text-white">
                          {isCondoUnitArea
                            ? `${areaSqm.toLocaleString('th-TH')} ตร.ม.`
                            : formatThaiArea(plot.rai, plot.ngan, plot.sqWah)}
                        </div>
                        <div className="text-xs text-slate-400 font-mono mt-0.5 flex items-center gap-1.5">
                          <span>
                            {isCondoUnitArea
                              ? (plot.condoInfo?.roomLayout || 'พื้นที่ห้องชุด')
                              : `${plot.totalSqWah?.toLocaleString('th-TH')} ตารางวา`}
                          </span>
                          {isLargest && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-400 bg-amber-500/15 px-1.5 py-0.2 rounded font-semibold border border-amber-500/20">
                              <Award className="w-2.5 h-2.5" /> ใหญ่ที่สุด
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>

                {hasAnyCondo && (
                  <>
                    <tr className="hover:bg-slate-900/40">
                      <td className="p-3 font-medium text-cyan-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                        คอนโด / นิติบุคคลอาคารชุด
                      </td>
                      {plots.map((plot) => {
                        const c = plot.condoInfo;
                        if (!isCondoOrJuristicPlot(plot)) {
                          return <td key={plot.id} className="p-3 border-l border-slate-800/60 text-slate-500">-</td>;
                        }
                        const debtMeta = getDebtFreeCertMeta(c?.debtFreeCertStatus);
                        return (
                          <td key={plot.id} className="p-3 border-l border-slate-800/60 text-xs space-y-1">
                            <div className="font-semibold text-cyan-300">
                              {[c?.projectName, c?.unitNumber ? `ห้อง ${c.unitNumber}` : ''].filter(Boolean).join(' • ') || 'ห้องชุด'}
                            </div>
                            <div className="text-slate-300">{c?.juristicName || 'ไม่ระบุชื่อนิติบุคคล'}</div>
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${debtMeta.badgeClass}`}>
                              {debtMeta.shortLabel}
                            </span>
                          </td>
                        );
                      })}
                    </tr>

                    <tr className="hover:bg-slate-900/40">
                      <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                        ค่าส่วนกลางนิติฯ (บาท/ปี)
                      </td>
                      {plots.map((plot) => {
                        const annualFee = calculateAnnualCommonFee(plot.condoInfo);
                        return (
                          <td key={plot.id} className="p-3 border-l border-slate-800/60 font-mono text-amber-300">
                            {annualFee > 0 ? (
                              <div>
                                <span className="font-semibold">{formatCurrency(annualFee)}/ปี</span>
                                {plot.condoInfo?.commonFeePerSqm ? (
                                  <span className="text-[10px] text-slate-400 block">
                                    ({plot.condoInfo.commonFeePerSqm} บ./ตร.ม./ด.)
                                  </span>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-slate-500">-</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  </>
                )}

                {/* 4. Purchase Price */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    ราคาซื้อที่ดิน
                  </td>
                  {plots.map((plot) => (
                    <td key={plot.id} className="p-3 border-l border-slate-800/60 font-mono text-slate-200">
                      {formatCurrency(plot.purchasePrice)}
                    </td>
                  ))}
                </tr>

                {/* 5. Additional Costs */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    ภาษี ค่ารังวัด และอื่นๆ
                  </td>
                  {plots.map((plot) => {
                    const other = (plot.taxAndFees || 0) + (plot.surveyCost || 0) + (plot.otherExpenses || 0);
                    return (
                      <td key={plot.id} className="p-3 border-l border-slate-800/60 font-mono text-slate-400">
                        {formatCurrency(other)}
                      </td>
                    );
                  })}
                </tr>

                {/* 6. Total Acquisition Cost */}
                <tr className="bg-slate-900/70 hover:bg-slate-900">
                  <td className="p-3 font-semibold text-emerald-400 sticky left-0 bg-slate-900 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    ต้นทุนรวมสุทธิ (Total Cost)
                  </td>
                  {plots.map((plot) => (
                    <td key={plot.id} className="p-3 border-l border-slate-800/60 font-mono font-bold text-white text-sm sm:text-base">
                      {formatCurrency(plot.totalCost)}
                    </td>
                  ))}
                </tr>

                {/* 7. Cost per Sq.Wah or Sq.m. */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    ต้นทุนเฉลี่ย / ตร.ว. (หรือ ตร.ม.)
                  </td>
                  {plots.map((plot) => {
                    const areaSqm = Number(plot.condoInfo?.usableAreaSqm) || 0;
                    const isCondoSqm = plot.totalSqWah === 0 && areaSqm > 0;
                    const costPerWah = plot.totalSqWah > 0 ? Math.round(plot.totalCost / plot.totalSqWah) : 0;
                    const costPerSqm = areaSqm > 0 ? Math.round(plot.totalCost / areaSqm) : 0;
                    const isLowest = !isCondoSqm && costPerWah === lowestCostPerWah && lowestCostPerWah !== Infinity && plots.length > 1;
                    return (
                      <td key={plot.id} className="p-3 border-l border-slate-800/60 font-mono">
                        <span className="font-bold text-slate-100">
                          {isCondoSqm
                            ? `${costPerSqm.toLocaleString('th-TH')} ฿/ตร.ม.`
                            : `${costPerWah.toLocaleString('th-TH')} ฿/ตร.ว.`}
                        </span>
                        {isLowest && (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full font-semibold border border-emerald-500/30">
                              <Sparkles className="w-2.5 h-2.5" /> ต้นทุน/วา ต่ำสุด
                            </span>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* 8. Target Sale Price */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    ราคาตั้งใจขาย (KPI Target)
                  </td>
                  {plots.map((plot) => (
                    <td key={plot.id} className="p-3 border-l border-slate-800/60 font-mono font-semibold text-emerald-400">
                      {plot.targetSalePrice > 0 ? formatCurrency(plot.targetSalePrice) : 'ยังไม่ระบุ'}
                    </td>
                  ))}
                </tr>

                {/* 9. Projected Gross Profit */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    ประมาณการกำไร
                  </td>
                  {plots.map((plot) => {
                    const profit = plot.targetSalePrice > 0 ? plot.targetSalePrice - plot.totalCost : 0;
                    return (
                      <td key={plot.id} className="p-3 border-l border-slate-800/60 font-mono font-semibold">
                        {profit > 0 ? (
                          <span className="text-emerald-400">+{formatCurrency(profit)}</span>
                        ) : (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* 10. Projected ROI % */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    คาดการณ์ผลตอบแทน (ROI %)
                  </td>
                  {plots.map((plot) => {
                    const target = plot.targetSalePrice || (plot.totalCost * 1.3);
                    const roi = plot.totalCost > 0 ? ((target - plot.totalCost) / plot.totalCost) * 100 : 0;
                    const isHighest = roi === highestRoi && plots.length > 1;
                    return (
                      <td key={plot.id} className="p-3 border-l border-slate-800/60 font-mono">
                        <span className="font-bold text-cyan-300 text-sm">{roi.toFixed(1)}%</span>
                        {isHighest && (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 text-[10px] text-cyan-400 bg-cyan-500/15 px-2 py-0.5 rounded-full font-semibold border border-cyan-500/30">
                              <Award className="w-2.5 h-2.5" /> ROI คาดหวังสูงสุด
                            </span>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* 11. Holding Duration */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    ระยะเวลาถือครองปัจจุบัน
                  </td>
                  {plots.map((plot) => {
                    const holding = calculatePlotHoldingInfo(plot.purchaseDate);
                    return (
                      <td key={plot.id} className="p-3 border-l border-slate-800/60 font-mono text-slate-300 text-xs">
                        <div>{holding.formattedDuration}</div>
                        <div className="text-[11px] text-slate-500">ซื้อเมื่อ: {plot.purchaseDate || '-'}</div>
                      </td>
                    );
                  })}
                </tr>

                {/* 12. Location & Maps */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    พิกัดและ Google Maps
                  </td>
                  {plots.map((plot) => (
                    <td key={plot.id} className="p-3 border-l border-slate-800/60 text-xs">
                      {plot.latitude && plot.longitude ? (
                        <div className="space-y-1">
                          <div className="font-mono text-emerald-400 text-[11px]">
                            {plot.latitude.toFixed(4)}, {plot.longitude.toFixed(4)}
                          </div>
                          <a
                            href={plot.mapsUrl || `https://www.google.com/maps?q=${plot.latitude},${plot.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 hover:underline"
                          >
                            <MapPin className="w-3 h-3 text-rose-400" /> แผนที่ Google <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-slate-500">-</span>
                      )}
                    </td>
                  ))}
                </tr>

                {/* 13. Deed Photos */}
                <tr className="hover:bg-slate-900/40">
                  <td className="p-3 font-medium text-slate-400 sticky left-0 bg-slate-950/95 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                    รูปภาพโฉนดและสถานที่
                  </td>
                  {plots.map((plot) => (
                    <td key={plot.id} className="p-3 border-l border-slate-800/60">
                      {plot.images && plot.images.length > 0 ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {plot.images.slice(0, 2).map((img) => (
                            <img
                              key={img.id}
                              src={img.url}
                              alt={img.title}
                              className="w-12 h-12 object-cover rounded-lg border border-slate-700"
                            />
                          ))}
                          {plot.images.length > 2 && (
                            <span className="text-[11px] text-slate-400 font-mono">
                              +{plot.images.length - 2} รูป
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-500 text-xs">ไม่มีรูปภาพ</span>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-900/90 flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-400">
            ระบบคำนวณเปรียบเทียบไฮไลต์แปลงที่ดินที่คุ้มค่าที่สุดโดยอัตโนมัติ
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            ปิดหน้าต่างเปรียบเทียบ
          </button>
        </div>
      </div>

      {/* Printable Land Comparison Report (A4 Format) */}
      <div id="printable-land-comparison" className="hidden print:block text-black bg-white p-6 max-w-full">
        {/* Document Header */}
        <div className="border-b-2 border-black pb-4 mb-4">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-xs uppercase tracking-widest font-bold text-gray-600 block">
                LAND PORTFOLIO & TRADING LEDGER SYSTEM
              </span>
              <h1 className="text-xl font-bold text-black mt-0.5">
                รายงานการวิเคราะห์เปรียบเทียบแปลงที่ดิน (Land Plot Comparison Report)
              </h1>
              <p className="text-xs text-gray-600 mt-1">
                เปรียบเทียบมิติเนื้อที่ ต้นทุนรวม ต้นทุนต่อตารางวา และศักยภาพผลตอบแทนการลงทุนเคียงข้างกัน ({plots.length} แปลง)
              </p>
            </div>
            <div className="text-right text-xs text-gray-700">
              <div className="font-bold">วันที่พิมพ์: {new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
              <div>เวลา: {new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.</div>
              <div className="text-[10px] text-gray-500 mt-0.5 font-mono">DOC: CMP-{Date.now().toString().slice(-6)}</div>
            </div>
          </div>
        </div>

        {/* Comparison Table */}
        <table className="w-full text-xs border-collapse border border-black mb-6">
          <thead>
            <tr className="bg-gray-100 border-b border-black">
              <th className="p-2 border-r border-black font-bold text-left w-36 bg-gray-200">
                หัวข้อเปรียบเทียบ
              </th>
              {plots.map((plot) => (
                <th key={plot.id} className="p-2 border-r last:border-r-0 border-black font-bold text-left">
                  <div className="font-bold text-black">แปลง #{plot.orderNumber}</div>
                  <div className="text-[11px] font-normal text-gray-700 truncate max-w-[180px]">{plot.title}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-black/30">
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">สถานะปัจจุบัน</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-semibold">
                  {p.status === 'sold' ? 'ขายแล้ว' : p.status === 'consignment' ? 'รับขายฝาก' : p.status === 'for_sale' ? 'กำลังประกาศขาย' : 'ถือครอง'}
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">ประเภทกรรมสิทธิ์</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black">
                  {p.landType || '-'}
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">ที่ตั้ง (จังหวัด/อำเภอ)</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black">
                  {p.province} / {p.district}
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">เลขโฉนด / อ.ช. 2</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-mono">
                  {p.condoInfo?.condoDeedNumber || p.primaryDeedNumber || '-'}
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">ขนาดเนื้อที่ / พื้นที่</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-semibold">
                  {formatAreaOrCondo(p)}
                </td>
              ))}
            </tr>
            {hasAnyCondo && (
              <>
                <tr>
                  <td className="p-2 font-bold bg-gray-50 border-r border-black">คอนโด / นิติบุคคล</td>
                  {plots.map((p) => (
                    <td key={p.id} className="p-2 border-r last:border-r-0 border-black">
                      {isCondoOrJuristicPlot(p)
                        ? [p.condoInfo?.projectName, p.condoInfo?.unitNumber ? `ห้อง ${p.condoInfo.unitNumber}` : '', p.condoInfo?.juristicName].filter(Boolean).join(' • ') || 'ห้องชุด'
                        : '-'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-2 font-bold bg-gray-50 border-r border-black">ค่าส่วนกลางนิติฯ (ต่อปี)</td>
                  {plots.map((p) => {
                    const annualFee = calculateAnnualCommonFee(p.condoInfo);
                    return (
                      <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-mono">
                        {annualFee > 0 ? `${annualFee.toLocaleString('th-TH')} บาท/ปี` : '-'}
                      </td>
                    );
                  })}
                </tr>
              </>
            )}
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">ราคาซื้อที่ดิน</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-mono">
                  {p.purchasePrice.toLocaleString('th-TH')} บาท
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">ค่าธรรมเนียม/ภาษี/รังวัด</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-mono text-gray-700">
                  {((p.taxAndFees || 0) + (p.surveyCost || 0) + (p.otherExpenses || 0)).toLocaleString('th-TH')} บาท
                </td>
              ))}
            </tr>
            <tr className="bg-gray-100 font-bold border-t border-b border-black">
              <td className="p-2 bg-gray-200 border-r border-black text-black">ต้นทุนรวมสุทธิ (Total Cost)</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-mono text-black">
                  {p.totalCost.toLocaleString('th-TH')} บาท
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">ต้นทุนเฉลี่ยต่อหน่วย</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-mono">
                  {p.totalSqWah > 0
                    ? `${Math.round(p.totalCost / p.totalSqWah).toLocaleString('th-TH')} บาท/ตร.ว.`
                    : (p.condoInfo?.usableAreaSqm || 0) > 0
                    ? `${Math.round(p.totalCost / Number(p.condoInfo?.usableAreaSqm)).toLocaleString('th-TH')} บาท/ตร.ม.`
                    : '-'}
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">ราคาเป้าหมายขาย (KPI Target)</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-mono font-semibold">
                  {p.targetSalePrice ? `${p.targetSalePrice.toLocaleString('th-TH')} บาท` : '-'}
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">กำไรส่วนต่างคาดหวัง</td>
              {plots.map((p) => {
                const diff = (p.targetSalePrice || 0) - p.totalCost;
                return (
                  <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-mono font-bold">
                    {p.targetSalePrice && diff > 0 ? `+${diff.toLocaleString('th-TH')} บาท` : '-'}
                  </td>
                );
              })}
            </tr>
            <tr className="bg-gray-50 font-semibold">
              <td className="p-2 font-bold bg-gray-100 border-r border-black">คาดการณ์ ROI (%)</td>
              {plots.map((p) => {
                if (!p.totalCost) return <td key={p.id} className="p-2 border-r last:border-r-0 border-black">-</td>;
                const target = p.targetSalePrice || (p.totalCost * 1.3);
                const roi = (((target - p.totalCost) / p.totalCost) * 100).toFixed(1);
                return (
                  <td key={p.id} className="p-2 border-r last:border-r-0 border-black font-mono font-bold">
                    {roi}%
                  </td>
                );
              })}
            </tr>
            <tr>
              <td className="p-2 font-bold bg-gray-50 border-r border-black">ระยะเวลาถือครองปัจจุบัน</td>
              {plots.map((p) => (
                <td key={p.id} className="p-2 border-r last:border-r-0 border-black">
                  {calculatePlotHoldingInfo(p.purchaseDate).formattedDuration}
                </td>
              ))}
            </tr>
          </tbody>
        </table>

        {/* Signatures & Approval */}
        <div className="pt-6 border-t border-gray-300 grid grid-cols-2 gap-8 text-center text-xs mt-6">
          <div>
            <div className="border-b border-black w-48 mx-auto mb-2 h-10"></div>
            <div className="font-bold">ผู้จัดทำรายงานการวิเคราะห์</div>
            <div className="text-gray-500 text-[10px]">วันที่: ....../....../......</div>
          </div>
          <div>
            <div className="border-b border-black w-48 mx-auto mb-2 h-10"></div>
            <div className="font-bold">ผู้อนุมัติการลงทุน / กรรมการผู้จัดการ</div>
            <div className="text-gray-500 text-[10px]">วันที่: ....../....../......</div>
          </div>
        </div>
      </div>
    </div>
  );
};
