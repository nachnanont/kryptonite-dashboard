'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Save, Plus, Minus, Trash2, History, Calculator, ArrowRightLeft, Clock,
  ChevronLeft, ChevronRight, X, Coins,
} from 'lucide-react';

// ระดับสมาชิก P2P และส่วนลดค่าธรรมเนียมของแต่ละระดับ
const RANK_OPTIONS = [
  { value: 'none', label: 'ไม่มีระดับ', discount: 0 },
  { value: 'bronze', label: 'Bronze', discount: 0.20 },
  { value: 'silver', label: 'Silver', discount: 0.30 },
  { value: 'gold', label: 'Gold', discount: 0.50 },
];
const BASE_FEE = 0.001; // ค่าธรรมเนียมฐาน 0.10%

const WEEKDAYS = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
const MONTHS_TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

// text-base บนมือถือ กัน iOS ซูมเวลาแตะช่องกรอก
const inputStyle =
  'w-full px-3.5 py-3 bg-[#0a1118] border border-[#223041] rounded-xl text-base text-slate-100 font-medium placeholder:text-slate-500 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20';

// ---------- helpers ----------
const fmt2 = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signOf = (n) => (n > 0 ? '+' : n < 0 ? '−' : '');
const signed = (n) => `${signOf(n)}${fmt2(Math.abs(n))}`;
const compact = (n) => {
  const a = Math.abs(n);
  const body = a >= 1000 ? `${(a / 1000).toFixed(a >= 10000 ? 0 : 1)}k` : a.toFixed(a >= 100 ? 0 : 1);
  return `${signOf(n)}${body}`;
};
// ในช่องปฏิทิน: ตัดทศนิยมเมื่อเกิน 1,000 ให้พอดีช่อง
const cellFmt = (n) => (Math.abs(n) >= 1000 ? `${signOf(n)}${Math.round(Math.abs(n)).toLocaleString('en-US')}` : signed(n));
const toneOf = (n) => (n > 0 ? 'text-emerald-400' : n < 0 ? 'text-rose-400' : 'text-slate-400');
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// สำคัญ: ประกาศ component ไว้นอก Home เพื่อไม่ให้ถูกสร้างใหม่ทุกครั้งที่ state เปลี่ยน
// (ถ้าอยู่ข้างใน React จะ remount ช่องกรอกทุกครั้งที่พิมพ์ ทำให้โฟกัสหลุด/คีย์บอร์ดปิด)
const Panel = ({ children, title, icon, className = '' }) => (
  <section className={`bg-[#0f1822] border border-[#1e2b3a] rounded-2xl p-4 sm:p-5 ${className}`}>
    {title && (
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-4 flex items-center gap-2">
        {icon && <span className="text-cyan-400">{icon}</span>}
        {title}
      </h3>
    )}
    {children}
  </section>
);

// แถวแสดงผลกำไรสุทธิ ใช้ร่วมกันสำหรับ 100 / 1,000 / จำนวนกำหนดเอง USDT
const ProfitRow = ({ label, data, highlight = false }) => {
  const hasData = data !== null;
  const sign = hasData ? signOf(data.lak) : '';
  return (
    <div className={`flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border ${highlight ? 'bg-amber-400/5 border-amber-400/20' : 'bg-[#0a1118] border-[#1e2b3a]'}`}>
      <span className={`text-xs font-semibold ${highlight ? 'text-amber-300' : 'text-slate-400'}`}>{label}</span>
      <div className="text-right">
        <div className={`text-base font-bold whitespace-nowrap ${!hasData ? 'text-slate-600' : toneOf(data.lak)}`}>
          {hasData ? `${sign}${Math.abs(data.lak).toLocaleString('en-US', { maximumFractionDigits: 0 })}` : '-'}
          <span className="text-[10px] font-medium text-slate-500 ml-1">LAK</span>
        </div>
        <div className="text-[11px] text-slate-500 whitespace-nowrap">
          {hasData ? `≈ ${sign}${Math.abs(data.usdt).toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT` : '≈ - USDT'}
        </div>
      </div>
    </div>
  );
};

// Popup รายละเอียดยอดในแต่ละช่วงเวลาของวัน
const DayModal = ({ dayKeyStr, info, onClose, onDelete, busy }) => {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const [y, m, d] = dayKeyStr.split('-').map(Number);
  const title = `${d} ${MONTHS_TH[m - 1]} ${y}`;
  const entries = info?.entries || [];
  // ยอดเปลี่ยนแปลงของแต่ละรายการ เทียบกับรายการก่อนหน้า (รายการแรกเทียบกับยอดปิดเมื่อวาน)
  const deltas = entries.map((tx, i) => {
    if (tx.type !== 'CHECKPOINT') return tx.type === 'OUT' ? -tx.amount : tx.amount;
    const prev = i > 0 ? entries[i - 1].balanceAfter : info?.prevClose;
    return prev != null ? tx.balanceAfter - prev : null;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full sm:max-w-lg max-h-[85vh] flex flex-col bg-[#0f1822] border border-[#1e2b3a] rounded-t-2xl sm:rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`รายละเอียดวันที่ ${title}`}
      >
        <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-[#1e2b3a]">
          <div>
            <div className="text-lg font-bold text-slate-100">{title}</div>
            <div className="text-xs text-slate-400 mt-1">
              {info?.profit != null ? (
                <>กำไรวันนี้ <span className={`font-semibold ${toneOf(info.profit)}`}>{signed(info.profit)}</span> · </>
              ) : null}
              {entries.length} รายการ
            </div>
          </div>
          <button onClick={onClose} className="p-2 -m-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/5" aria-label="ปิด">
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 px-4 sm:px-5 pt-4">
          <div className="bg-[#0a1118] border border-[#1e2b3a] rounded-xl px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">ยอดเมื่อวาน (ปิด)</div>
            <div className="text-sm font-bold text-slate-200">{info?.prevClose != null ? fmt2(info.prevClose) : '-'}</div>
          </div>
          <div className="bg-[#0a1118] border border-[#1e2b3a] rounded-xl px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">ยอดล่าสุดของวัน</div>
            <div className="text-sm font-bold text-slate-200">{info ? fmt2(info.close) : '-'}</div>
          </div>
        </div>

        <div className="overflow-y-auto p-4 sm:p-5 space-y-2">
          {entries.length === 0 && <div className="text-center text-sm text-slate-500 py-8">ไม่มีรายการในวันนี้</div>}
          {entries.map((tx, i) => {
            const delta = deltas[i];
            const dot = tx.type === 'IN' ? 'bg-emerald-400' : tx.type === 'OUT' ? 'bg-rose-400' : 'bg-cyan-400';
            return (
              <div key={tx.id} className="flex items-center gap-3 bg-[#0a1118] border border-[#1e2b3a] rounded-xl px-3 py-2.5">
                <div className="font-mono text-sm font-bold text-slate-200 w-12 shrink-0">{timeOf(new Date(tx.timestamp))}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-sm text-slate-300 truncate">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />
                    <span className="truncate">{tx.reason || '-'}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">คงเหลือ {fmt2(tx.balanceAfter)}</div>
                </div>
                <div className={`text-sm font-bold whitespace-nowrap ${delta == null ? 'text-slate-500' : toneOf(delta)}`}>
                  {delta == null ? '-' : signed(delta)}
                </div>
                <button
                  onClick={() => onDelete(tx.id)}
                  disabled={busy}
                  className="p-1.5 rounded-lg text-slate-600 hover:text-rose-400 hover:bg-rose-400/10 disabled:opacity-40"
                  aria-label="ลบรายการ"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default function Home() {
  // ==============================
  // LOGIC & STATE PART
  // ==============================
  const [transactions, setTransactions] = useState([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [currentBalance, setCurrentBalance] = useState(0);
  const [timeSlot, setTimeSlot] = useState('08:00');
  const [scheduledAmount, setScheduledAmount] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txReason, setTxReason] = useState('');
  const [txType, setTxType] = useState('IN');
  const [sellPrice, setSellPrice] = useState('');
  const [buyPrice, setBuyPrice] = useState('');
  const [rank, setRank] = useState('none');
  const [customAmount, setCustomAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [viewMonth, setViewMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(null);

  // สำหรับการคำนวณ USDT รวม
  const [sellingUSDT, setSellingUSDT] = useState('');
  const [buyingUSDT, setBuyingUSDT] = useState('');

  // แปลงแถวจากฐานข้อมูล (schema เดิม) -> รูปแบบที่หน้าจอใช้
  const mapRow = (r) => {
    const amt = parseFloat(r.amount);
    const bal = parseFloat(r.balance);
    let type, amount;
    if (r.type === 'SET_BALANCE') {
      type = 'CHECKPOINT';
      amount = amt;
    } else {
      type = amt >= 0 ? 'IN' : 'OUT';
      amount = Math.abs(amt);
    }
    return {
      id: r.id,
      timestamp: r.created_at,
      type,
      amount,
      reason: r.note || '',
      balanceAfter: bal,
    };
  };

  // โหลดรายการจากฐานข้อมูลกลาง (sync ข้ามเครื่อง)
  const loadTransactions = async () => {
    try {
      const res = await fetch('/api/transactions', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'โหลดข้อมูลไม่สำเร็จ');
      const txs = (data.transactions || []).map(mapRow);
      setTransactions(txs);
      setCurrentBalance(txs.length ? txs[0].balanceAfter : 0);
      setError('');
    } catch (e) {
      setError('เชื่อมต่อฐานข้อมูลไม่ได้: ' + e.message);
    }
  };

  // โหลดครั้งแรก: ค่าเครื่องคำนวณจาก localStorage + รายการจากฐานข้อมูล
  useEffect(() => {
    const savedSell = localStorage.getItem('last_sell_price');
    const savedBuy = localStorage.getItem('last_buy_price');
    const savedSelling = localStorage.getItem('selling_usdt');
    const savedBuying = localStorage.getItem('buying_usdt');
    const savedRank = localStorage.getItem('p2p_rank');

    if (savedSell) setSellPrice(savedSell);
    if (savedBuy) setBuyPrice(savedBuy);
    if (savedSelling) setSellingUSDT(savedSelling);
    if (savedBuying) setBuyingUSDT(savedBuying);
    if (savedRank) setRank(savedRank);

    loadTransactions().finally(() => setIsLoaded(true));
  }, []);

  // เก็บค่าเครื่องคำนวณไว้ในเครื่อง (ไม่ sync — เป็นค่าชั่วคราวส่วนตัว)
  useEffect(() => {
    if (!isLoaded) return;
    localStorage.setItem('last_sell_price', sellPrice);
    localStorage.setItem('last_buy_price', buyPrice);
    localStorage.setItem('selling_usdt', sellingUSDT);
    localStorage.setItem('buying_usdt', buyingUSDT);
    localStorage.setItem('p2p_rank', rank);
  }, [isLoaded, sellPrice, buyPrice, sellingUSDT, buyingUSDT, rank]);

  const postTransaction = async (payload) => {
    const res = await fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'บันทึกไม่สำเร็จ');
  };

  // Handle Scheduled Checkpoint
  const handleSaveScheduled = async () => {
    if (!scheduledAmount || busy) return;
    setBusy(true);
    try {
      await postTransaction({ kind: 'checkpoint', amount: parseFloat(scheduledAmount), reason: `ยอดคงเหลือรอบ ${timeSlot}` });
      setScheduledAmount('');
      await loadTransactions();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Handle In/Out Transaction
  const handleTransaction = async () => {
    if (!txAmount || busy) return;
    setBusy(true);
    try {
      await postTransaction({
        kind: txType === 'IN' ? 'in' : 'out',
        amount: parseFloat(txAmount),
        reason: txReason || (txType === 'IN' ? 'รับเข้า' : 'จ่ายออก'),
      });
      setTxAmount('');
      setTxReason('');
      await loadTransactions();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Delete Transaction
  const deleteTransaction = async (id) => {
    if (busy) return;
    if (!confirm('ต้องการลบรายการนี้ใช่ไหม?')) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/transactions?id=${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'ลบไม่สำเร็จ');
      await loadTransactions();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // ==============================
  // สรุปรายวัน: ยอดปิดของแต่ละวัน และกำไร = ยอดล่าสุดของวัน - ยอดล่าสุดของวันก่อนหน้า
  // ==============================
  const dayStats = useMemo(() => {
    const byDay = {};
    // transactions เรียงใหม่สุดก่อน -> กลับด้านให้เก่าสุดก่อน
    for (let i = transactions.length - 1; i >= 0; i--) {
      const tx = transactions[i];
      const k = dayKey(new Date(tx.timestamp));
      (byDay[k] ||= []).push(tx);
    }
    const keys = Object.keys(byDay).sort();
    const stats = {};
    let prevClose = null;
    for (const k of keys) {
      const entries = byDay[k];
      const close = entries[entries.length - 1].balanceAfter;
      stats[k] = { entries, close, prevClose, profit: prevClose != null ? close - prevClose : null };
      prevClose = close;
    }
    return { stats, keys };
  }, [transactions]);

  const todayKey = dayKey(new Date());
  // กำไรวันนี้ = ยอดล่าสุดวันนี้ - ยอดล่าสุดของวันก่อนหน้า (ถ้ายังไม่มีรายการวันนี้ = 0)
  const todayProfit = dayStats.stats[todayKey]?.profit ?? 0;
  const yesterdayClose = dayStats.stats[todayKey]?.prevClose
    ?? (dayStats.keys.length ? dayStats.stats[dayStats.keys[dayStats.keys.length - 1]].close : null);
  const todayPct = yesterdayClose ? (todayProfit / yesterdayClose) * 100 : 0;

  // ตารางปฏิทินของเดือนที่เลือก (เริ่มวันจันทร์)
  const calendar = useMemo(() => {
    const y = viewMonth.getFullYear();
    const m = viewMonth.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const offset = (new Date(y, m, 1).getDay() + 6) % 7;
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const k = `${y}-${pad(m + 1)}-${pad(d)}`;
      cells.push({ d, k, info: dayStats.stats[k] });
    }
    while (cells.length % 7) cells.push(null);
    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) {
      const row = cells.slice(i, i + 7);
      const withProfit = row.filter((c) => c?.info?.profit != null);
      weeks.push({
        row,
        total: withProfit.reduce((s, c) => s + c.info.profit, 0),
        count: row.reduce((s, c) => s + (c?.info?.entries.length || 0), 0),
        hasData: withProfit.length > 0,
      });
    }
    const profits = cells.filter((c) => c?.info?.profit != null).map((c) => c.info.profit);
    return {
      weeks,
      total: profits.reduce((s, p) => s + p, 0),
      days: profits.length,
      upDays: profits.filter((p) => p > 0).length,
      best: profits.length ? Math.max(...profits) : null,
      worst: profits.length ? Math.min(...profits) : null,
    };
  }, [viewMonth, dayStats]);

  const shiftMonth = (delta) => setViewMonth((v) => new Date(v.getFullYear(), v.getMonth() + delta, 1));
  const goLatest = () => {
    const n = new Date();
    setViewMonth(new Date(n.getFullYear(), n.getMonth(), 1));
  };

  // ==============================
  // เครื่องคำนวณกำไร P2P
  // ==============================
  const currentRank = RANK_OPTIONS.find((r) => r.value === rank) || RANK_OPTIONS[0];
  const effectiveFee = BASE_FEE * (1 - currentRank.discount); // ค่าธรรมเนียมจริงต่อฝั่ง หลังหักส่วนลดตามระดับ

  const sellNum = parseFloat(sellPrice);
  const buyNum = parseFloat(buyPrice);
  const pricesValid = sellPrice !== '' && buyPrice !== '' && !isNaN(sellNum) && !isNaN(buyNum);
  const avgPrice = pricesValid ? (sellNum + buyNum) / 2 : 0;

  // กำไรสุทธิ = กำไรขั้นต้น - ค่าธรรมเนียมฝั่งซื้อ - ค่าธรรมเนียมฝั่งขาย
  const calcNetProfit = (amountUSDT) => {
    if (!pricesValid || isNaN(amountUSDT)) return null;
    const grossProfitLAK = amountUSDT * (sellNum - buyNum);
    const buyFeeLAK = amountUSDT * effectiveFee * buyNum;
    const sellFeeLAK = amountUSDT * effectiveFee * sellNum;
    const netProfitLAK = grossProfitLAK - buyFeeLAK - sellFeeLAK;
    const netProfitUSDT = avgPrice > 0 ? netProfitLAK / avgPrice : 0;
    return { lak: netProfitLAK, usdt: netProfitUSDT };
  };

  const profit100 = calcNetProfit(100);
  const profit1000 = calcNetProfit(1000);
  const profitCustom = calcNetProfit(parseFloat(customAmount));

  if (!isLoaded) return <div className="min-h-screen flex items-center justify-center bg-[#070c12] text-slate-500">Loading...</div>;

  // Calculate total USDT for display
  const totalUSDT = parseFloat(sellingUSDT || 0) + parseFloat(buyingUSDT || 0);
  const lastUpdate = transactions[0] ? new Date(transactions[0].timestamp) : null;

  return (
    <main className="min-h-screen bg-[#070c12] text-slate-200 antialiased">
      <div className="max-w-7xl mx-auto px-4 py-4 sm:p-6 lg:p-8 space-y-4">

        {/* HEADER */}
        <header className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-bold tracking-wide text-slate-100">KRYPTONITE TECHNOLOGY</h1>
            <p className="text-xs text-slate-500">ระบบบันทึกและคำนวณยอดเหรียญ · ซิงก์ข้ามอุปกรณ์</p>
          </div>
        </header>

        {error && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm font-medium rounded-xl px-4 py-3 text-center">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">

          {/* ================= LEFT COLUMN ================= */}
          <div className="space-y-4">

            {/* ยอดเงินล่าสุด + กำไรวันนี้ */}
            <Panel>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">ยอดคงเหลือล่าสุด</div>
              <div className="mt-2 flex items-baseline gap-2 flex-wrap">
                <span className="text-4xl font-extrabold tracking-tight text-slate-50">{fmt2(currentBalance)}</span>
                <span className="text-sm font-medium text-slate-500">USDT</span>
              </div>
              <div className="mt-3 h-1 rounded-full bg-[#1e2b3a] overflow-hidden">
                <div
                  className={`h-full rounded-full ${todayProfit >= 0 ? 'bg-emerald-400' : 'bg-rose-400'}`}
                  style={{ width: `${Math.min(100, Math.abs(todayPct) * 10)}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  กำไรวันนี้{' '}
                  <span className={`font-bold ${toneOf(todayProfit)}`}>{signed(todayProfit)}</span>
                  <span className={`ml-1 ${toneOf(todayProfit)}`}>({signOf(todayPct)}{Math.abs(todayPct).toFixed(2)}%)</span>
                </span>
                <span className="text-slate-500 flex items-center gap-1">
                  <Clock size={12} /> {lastUpdate ? `${timeOf(lastUpdate)} น.` : '-'}
                </span>
              </div>
            </Panel>

            {/* บันทึกยอดตามรอบเวลา */}
            <Panel title="บันทึกยอดตามรอบเวลา" icon={<History size={14} />}>
              <div className="flex gap-2">
                <select
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className={`${inputStyle} !w-28 shrink-0 cursor-pointer`}
                >
                  <option value="08:00">08:00 น.</option>
                  <option value="12:00">12:00 น.</option>
                  <option value="17:00">17:00 น.</option>
                  <option value="23:00">23:00 น.</option>
                </select>
                <input
                  type="number" inputMode="decimal"
                  placeholder="ยอดคงเหลือที่นับได้"
                  value={scheduledAmount}
                  onChange={(e) => setScheduledAmount(e.target.value)}
                  className={`${inputStyle} flex-1 min-w-0 font-semibold`}
                />
              </div>
              <button
                onClick={handleSaveScheduled}
                disabled={busy}
                className="mt-2 w-full bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed text-[#04212a] py-3 rounded-xl font-bold transition active:scale-[0.98] flex items-center justify-center gap-2"
              >
                <Save size={18} /> {busy ? 'กำลังบันทึก...' : 'บันทึกยอด'}
              </button>
            </Panel>

            {/* บันทึก รับ/จ่าย */}
            <Panel title="บันทึกรายการ (รับเข้า / จ่ายออก)" icon={<ArrowRightLeft size={14} />}>
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#0a1118] border border-[#1e2b3a] rounded-xl">
                  <button
                    onClick={() => setTxType('IN')}
                    className={`py-2 rounded-lg text-sm font-bold transition flex items-center justify-center gap-1.5 ${txType === 'IN' ? 'bg-emerald-400/15 text-emerald-300' : 'text-slate-500 hover:text-slate-300'}`}
                  >
                    <Plus size={16} /> รับเข้า
                  </button>
                  <button
                    onClick={() => setTxType('OUT')}
                    className={`py-2 rounded-lg text-sm font-bold transition flex items-center justify-center gap-1.5 ${txType === 'OUT' ? 'bg-rose-400/15 text-rose-300' : 'text-slate-500 hover:text-slate-300'}`}
                  >
                    <Minus size={16} /> จ่ายออก
                  </button>
                </div>
                <input
                  type="number" inputMode="decimal"
                  placeholder="จำนวน (USDT)"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className={`${inputStyle} font-bold`}
                />
                <input
                  type="text"
                  placeholder="เหตุผล (เช่น ลูกค้าโอน)"
                  value={txReason}
                  onChange={(e) => setTxReason(e.target.value)}
                  className={inputStyle}
                />
                <button
                  onClick={handleTransaction}
                  disabled={busy}
                  className={`w-full py-3 rounded-xl font-bold transition active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed
                    ${txType === 'IN' ? 'bg-emerald-400 hover:bg-emerald-300 text-[#052e1a]' : 'bg-rose-400 hover:bg-rose-300 text-[#3a0a12]'}`}
                >
                  {busy ? 'กำลังบันทึก...' : `ยืนยัน${txType === 'IN' ? 'รับเข้า' : 'จ่ายออก'}`}
                </button>
              </div>
            </Panel>

            {/* เครื่องคำนวณกำไร P2P */}
            <Panel title="เครื่องคำนวณกำไร P2P" icon={<Calculator size={14} />}>
              <div className="space-y-4">
                <div className="grid grid-cols-4 gap-1 p-1 bg-[#0a1118] border border-[#1e2b3a] rounded-xl">
                  {RANK_OPTIONS.map((r) => (
                    <button
                      key={r.value}
                      onClick={() => setRank(r.value)}
                      className={`flex flex-col items-center justify-center py-1.5 rounded-lg transition ${rank === r.value ? 'bg-amber-400/15 text-amber-300' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                      <span className="text-[11px] font-bold leading-tight">{r.label}</span>
                      <span className="text-[9px] opacity-70">-{Math.round(r.discount * 100)}%</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">ราคาขาย (Sell)</label>
                    <input
                      type="number" inputMode="decimal"
                      value={sellPrice}
                      onChange={(e) => setSellPrice(e.target.value)}
                      className={`${inputStyle} text-right font-mono`}
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">ราคารับซื้อ (Buy)</label>
                    <input
                      type="number" inputMode="decimal"
                      value={buyPrice}
                      onChange={(e) => setBuyPrice(e.target.value)}
                      className={`${inputStyle} text-right font-mono`}
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-center text-slate-500 -mt-1">
                  LAK / USDT · ค่าธรรมเนียมต่อฝั่ง{' '}
                  <span className="font-semibold text-slate-300">{(effectiveFee * 100).toFixed(3)}%</span>
                  {' '}(ฐาน 0.10% ลด {Math.round(currentRank.discount * 100)}%)
                </p>

                <div className="space-y-2">
                  <ProfitRow label="100 USDT" data={profit100} />
                  <ProfitRow label="1,000 USDT" data={profit1000} />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5">จำนวนกำหนดเอง (USDT)</label>
                  <input
                    type="number" inputMode="decimal"
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    className={`${inputStyle} text-right font-mono mb-2`}
                    placeholder="เช่น 500"
                  />
                  <ProfitRow label={`${customAmount || 0} USDT`} data={profitCustom} highlight />
                </div>
              </div>
            </Panel>

            {/* รวมยอด USDT */}
            <Panel title="รวมยอด USDT (สำหรับ Session)" icon={<Coins size={14} />}>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5">เหรียญที่ขายอยู่</label>
                  <input
                    type="number" inputMode="decimal"
                    value={sellingUSDT}
                    onChange={(e) => setSellingUSDT(e.target.value)}
                    className={`${inputStyle} text-right font-mono`}
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5">เหรียญที่รอรับซื้อ</label>
                  <input
                    type="number" inputMode="decimal"
                    value={buyingUSDT}
                    onChange={(e) => setBuyingUSDT(e.target.value)}
                    className={`${inputStyle} text-right font-mono`}
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-dashed border-[#223041] flex items-baseline justify-between">
                <span className="text-xs text-slate-400">USDT รวม</span>
                <span className="text-2xl font-extrabold text-cyan-300">
                  {fmt2(totalUSDT)} <span className="text-xs font-medium text-slate-500">USDT</span>
                </span>
              </div>
            </Panel>
          </div>

          {/* ================= RIGHT COLUMN: CALENDAR ================= */}
          <div className="space-y-4 lg:sticky lg:top-6">
            <Panel className="!p-3 sm:!p-5">
              {/* หัวปฏิทิน */}
              <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                <button onClick={() => shiftMonth(-1)} className="p-1.5 rounded-full border border-[#223041] text-slate-300 hover:bg-white/5" aria-label="เดือนก่อน">
                  <ChevronLeft size={16} />
                </button>
                <div className="text-base sm:text-xl font-bold text-slate-100 min-w-[9.5rem] text-center">
                  {MONTHS_TH[viewMonth.getMonth()]} {viewMonth.getFullYear()}
                </div>
                <button onClick={() => shiftMonth(1)} className="p-1.5 rounded-full border border-[#223041] text-slate-300 hover:bg-white/5" aria-label="เดือนถัดไป">
                  <ChevronRight size={16} />
                </button>
                <button onClick={goLatest} className="ml-auto sm:ml-1 px-3 py-1 rounded-full border border-cyan-400/50 text-cyan-300 text-[11px] font-bold tracking-wider hover:bg-cyan-400/10">
                  ล่าสุด
                </button>
              </div>

              {/* สรุปเดือน */}
              <div className="mt-2 text-xs text-slate-400 leading-relaxed">
                <span className={`font-bold ${toneOf(calendar.total)}`}>{signed(calendar.total)}</span>
                {' · '}{calendar.upDays} จาก {calendar.days} วันมีกำไร
                {calendar.best != null && (
                  <>
                    {' · '}ดีสุด <span className={toneOf(calendar.best)}>{signed(calendar.best)}</span>
                    {' · '}แย่สุด <span className={toneOf(calendar.worst)}>{signed(calendar.worst)}</span>
                  </>
                )}
              </div>

              {/* ตารางปฏิทิน */}
              <div className="mt-3 grid grid-cols-7 md:grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,1.1fr)] gap-1 sm:gap-1.5">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="text-center text-[10px] sm:text-[11px] font-semibold text-slate-500 pb-1">{w}</div>
                ))}
                <div className="hidden md:block text-center text-[11px] font-semibold text-cyan-400 pb-1">สัปดาห์</div>

                {calendar.weeks.map((wk, wi) => (
                  <React.Fragment key={wi}>
                    {wk.row.map((c, ci) => {
                      if (!c) return <div key={ci} className="min-h-[56px] sm:min-h-[84px]" />;
                      const p = c.info?.profit;
                      const has = c.info != null;
                      const isToday = c.k === todayKey;
                      const tone =
                        p == null ? 'border-[#1e2b3a] bg-[#0b131c]'
                          : p > 0 ? 'border-emerald-500/55 bg-emerald-500/[0.12]'
                            : p < 0 ? 'border-rose-500/55 bg-rose-500/[0.12]'
                              : 'border-[#2a3a4d] bg-[#0b131c]';
                      return (
                        <button
                          key={ci}
                          onClick={() => setSelectedDay(c.k)}
                          className={`relative min-h-[56px] sm:min-h-[84px] rounded-lg sm:rounded-xl border p-1 sm:p-2 text-left flex flex-col transition hover:brightness-125 hover:border-cyan-400/60 ${tone} ${isToday ? 'ring-1 ring-cyan-400' : ''}`}
                        >
                          <span className={`text-[10px] sm:text-xs ${isToday ? 'text-cyan-300 font-bold' : 'text-slate-500'}`}>{c.d}</span>
                          {has && (
                            <span className="mt-auto">
                              {p != null ? (
                                <>
                                  <span className={`block sm:hidden text-[11px] font-bold leading-tight ${toneOf(p)}`}>{compact(p)}</span>
                                  <span className={`hidden sm:block text-[13px] xl:text-[15px] font-bold leading-tight tabular-nums whitespace-nowrap ${toneOf(p)}`}>{cellFmt(p)}</span>
                                </>
                              ) : (
                                <span className="block text-[11px] sm:text-xs text-slate-400 truncate">{fmt2(c.info.close)}</span>
                              )}
                              <span className="hidden sm:block text-[10px] text-slate-500">{c.info.entries.length} รายการ</span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <div className="hidden md:flex flex-col justify-center pl-2 border-l-2 border-cyan-400/40">
                      {wk.hasData ? (
                        <>
                          <span className={`text-sm xl:text-base font-bold ${toneOf(wk.total)}`}>{signed(wk.total)}</span>
                          <span className="text-[10px] text-slate-500">{wk.count} รายการ</span>
                        </>
                      ) : (
                        <span className="text-slate-600">–</span>
                      )}
                    </div>
                  </React.Fragment>
                ))}
              </div>

              {/* สรุปรายสัปดาห์ (มือถือ/แท็บเล็ต) */}
              <div className="md:hidden mt-3 grid grid-cols-2 gap-1.5">
                {calendar.weeks.map((wk, wi) => (
                  <div key={wi} className="flex items-center justify-between bg-[#0b131c] border border-[#1e2b3a] rounded-lg px-2.5 py-1.5 text-xs">
                    <span className="text-slate-500">สัปดาห์ {wi + 1}</span>
                    <span className={`font-bold ${wk.hasData ? toneOf(wk.total) : 'text-slate-600'}`}>{wk.hasData ? signed(wk.total) : '–'}</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-slate-500">แตะที่วันเพื่อดูยอดในแต่ละช่วงเวลา · กำไรรายวัน = ยอดล่าสุดของวัน − ยอดล่าสุดของวันก่อนหน้า</p>
            </Panel>

            {/* ประวัติรายการล่าสุด */}
            <Panel title="ประวัติรายการล่าสุด" icon={<History size={14} />}>
              <div className="divide-y divide-[#1a2633]">
                {transactions.slice(0, 8).map((tx, index) => {
                  const d = new Date(tx.timestamp);
                  const prevTx = transactions[index + 1];
                  const delta = tx.type === 'CHECKPOINT'
                    ? tx.balanceAfter - (prevTx ? prevTx.balanceAfter : 0)
                    : tx.type === 'OUT' ? -tx.amount : tx.amount;
                  const dot = tx.type === 'IN' ? 'bg-emerald-400' : tx.type === 'OUT' ? 'bg-rose-400' : 'bg-cyan-400';
                  return (
                    <div key={tx.id} className="flex items-center gap-3 py-2.5">
                      <div className="w-14 shrink-0">
                        <div className="font-mono text-sm font-bold text-slate-200 leading-tight">{timeOf(d)}</div>
                        <div className="text-[10px] text-slate-500">{d.toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: '2-digit' })}</div>
                      </div>
                      <div className="flex-1 min-w-0 flex items-center gap-1.5 text-sm text-slate-300">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />
                        <span className="truncate">{tx.reason}</span>
                      </div>
                      <div className="text-right">
                        <div className={`text-sm font-bold whitespace-nowrap ${toneOf(delta)}`}>{signed(delta)}</div>
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">{fmt2(tx.balanceAfter)}</div>
                      </div>
                      <button onClick={() => deleteTransaction(tx.id)} disabled={busy} className="p-1.5 rounded-lg text-slate-600 hover:text-rose-400 hover:bg-rose-400/10 disabled:opacity-40" aria-label="ลบรายการ">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
                {transactions.length === 0 && <div className="py-8 text-center text-sm text-slate-500">ยังไม่มีรายการ</div>}
              </div>
            </Panel>
          </div>
        </div>

        {/* FOOTER STATUS BAR */}
        <footer className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-[#1e2b3a] pt-3 text-xs text-slate-500">
          <span>ยอดคงเหลือ <b className="text-slate-200">{fmt2(currentBalance)}</b></span>
          <span>กำไร {MONTHS_TH[viewMonth.getMonth()]} <b className={toneOf(calendar.total)}>{signed(calendar.total)}</b></span>
          <span className="sm:ml-auto">ซิงก์ผ่านฐานข้อมูลกลาง — อัปเดตได้จากทุกอุปกรณ์</span>
        </footer>
      </div>

      {selectedDay && (
        <DayModal
          dayKeyStr={selectedDay}
          info={dayStats.stats[selectedDay]}
          onClose={() => setSelectedDay(null)}
          onDelete={deleteTransaction}
          busy={busy}
        />
      )}
    </main>
  );
}
