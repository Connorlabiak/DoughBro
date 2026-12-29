import { useEffect, useRef, useState } from "react";
import { getTransactionsInRange } from "@/services/transactionService";
import type { Transaction } from "@/types/api";

type Unit = "day" | "week" | "month" | "year";
type ReferenceMode = "selected" | "relative" | "dates";
type Props = {
    startDate: string;
    endDate: string;
    baseUnit: Unit;
    baseCount: number;
    preset: string | null;
    isIncluded: (transaction: Transaction) => boolean;
    isUnsorted: (transaction: Transaction) => boolean;
    onUnsortedChange: (hasUnsorted: boolean) => void;
};

const units = ["day", "week", "month", "year"] as const;

function parseDate(value: string) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
}

function dateValue(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function shift(date: Date, count: number, unit: Unit) {
    const result = new Date(date);
    if (unit === "day") result.setDate(result.getDate() + count);
    else if (unit === "week") result.setDate(result.getDate() + count * 7);
    else {
        const day = result.getDate();
        result.setDate(1);
        if (unit === "month") result.setMonth(result.getMonth() + count);
        else result.setFullYear(result.getFullYear() + count);
        result.setDate(Math.min(day, new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()));
    }
    return result;
}

function calendarStart(date: Date, unit: Unit) {
    const result = new Date(date);
    if (unit === "week") result.setDate(result.getDate() - (result.getDay() + 6) % 7);
    if (unit === "month") result.setDate(1);
    if (unit === "year") result.setMonth(0, 1);
    return result;
}

function divisions(start: Date, end: Date, size: number, unit: Unit) {
    let count = 0;
    let cursor = start;
    while (cursor < end && count < 100000) {
        const next = shift(cursor, size, unit);
        if (next <= cursor) break;
        if (next > end) return Math.max(1, count + (end.getTime() - cursor.getTime()) / (next.getTime() - cursor.getTime()));
        count += 1;
        cursor = next;
    }
    return Math.max(1, count);
}

function currency(value: number) {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(Math.abs(value));
}

function displayDate(date: Date) {
    return date.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" });
}

export default function ComparisonCard({ startDate, endDate, baseUnit, baseCount, preset, isIncluded, isUnsorted, onUnsortedChange }: Props) {
    const [unit, setUnit] = useState<Unit>("month");
    const [size, setSize] = useState(1);
    const [sizeDraft, setSizeDraft] = useState("1");
    const [mode, setMode] = useState<ReferenceMode>("selected");
    const [lookback, setLookback] = useState(1);
    const [lookbackDraft, setLookbackDraft] = useState("1");
    const [lookbackUnit, setLookbackUnit] = useState<Unit>("year");
    const [customStart, setCustomStart] = useState(startDate);
    const [customEnd, setCustomEnd] = useState(endDate);
    const [open, setOpen] = useState(false);
    const [data, setData] = useState<{ current: Transaction[]; reference: Transaction[] } | null>(null);
    const [failed, setFailed] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    const baseStart = parseDate(startDate);
    const selectedEnd = parseDate(endDate);
    const currentStartCandidate = (preset === "YTD" || preset === "MTD") && size === 1
        ? calendarStart(selectedEnd, unit)
        : shift(selectedEnd, -size, unit);
    const currentStart = currentStartCandidate < baseStart ? baseStart : currentStartCandidate;
    const selectedReferenceStart = currentStart > baseStart ? baseStart
        : shift(currentStart, -(preset === "YTD" || preset === "MTD" ? 1 : baseCount), preset === "YTD" ? "year" : preset === "MTD" ? "month" : baseUnit);
    const referenceStart = mode === "dates" ? parseDate(customStart)
        : mode === "relative" ? shift(currentStart, -lookback, lookbackUnit) : selectedReferenceStart;
    const referenceEnd = mode === "dates" ? shift(parseDate(customEnd), 1, "day") : currentStart;
    const currentStartValue = dateValue(currentStart);
    const referenceStartValue = dateValue(referenceStart);
    const referenceLastValue = dateValue(shift(referenceEnd, -1, "day"));
    const validReference = referenceStart < referenceEnd;

    useEffect(() => {
        let cancelled = false;
        setData(null);
        setFailed(false);
        if (!validReference) return;
        void Promise.all([
            getTransactionsInRange(currentStartValue, endDate),
            getTransactionsInRange(referenceStartValue, referenceLastValue),
        ]).then(([current, reference]) => {
            if (!cancelled) setData({ current, reference });
        }).catch(() => {
            if (!cancelled) setFailed(true);
        });
        return () => { cancelled = true; };
    }, [currentStartValue, endDate, referenceStartValue, referenceLastValue, validReference]);

    useEffect(() => {
        const dismiss = (event: PointerEvent) => {
            if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setOpen(false);
        };
        document.addEventListener("pointerdown", dismiss);
        return () => document.removeEventListener("pointerdown", dismiss);
    }, []);

    const total = (items: Transaction[]) => items.filter(isIncluded).reduce((sum, item) => sum + item.amount, 0);
    const current = data ? total(data.current) : 0;
    const reference = data ? total(data.reference) / divisions(referenceStart, referenceEnd, size, unit) : 0;
    const hasReference = data?.reference.some(isIncluded) ?? false;
    const hasUnsortedReference = data?.reference.some(isUnsorted) ?? false;
    useEffect(() => onUnsortedChange(hasUnsortedReference), [hasUnsortedReference, onUnsortedChange]);
    const netSpendingChange = current - reference;
    const difference = reference < 0 ? -netSpendingChange : netSpendingChange;
    const currentVerb = current < 0 || (current === 0 && reference < 0) ? "made" : "spent";
    const divisionLabel = size === 1 ? unit : `${size} ${unit}s`;
    const averageLabel = size === 1
        ? { day: "daily", week: "weekly", month: "monthly", year: "yearly" }[unit]
        : `${size}-${unit}`;
    const selectMode = (next: ReferenceMode) => {
        if (next === "dates" && mode !== "dates") {
            setCustomStart(dateValue(selectedReferenceStart));
            setCustomEnd(dateValue(shift(currentStart, -1, "day")));
        }
        if (next === "relative" && mode !== "relative") {
            setLookback(1);
            setLookbackDraft("1");
            setLookbackUnit(preset === "1Y" || preset === "YTD" ? "year" : preset === "MTD" ? "month" : baseUnit);
        }
        setMode(next);
    };

    return <section className="relative flex min-h-36 flex-col rounded-[1.35rem] border border-[#e7e9e1] bg-white shadow-[0_8px_30px_-24px_rgba(34,46,35,.3)] sm:col-span-2 lg:col-span-1">
        <div className="grid flex-1 grid-cols-[4fr_5fr] divide-x divide-[#e3e6dd]">
            <div className="min-w-0 p-4 sm:p-5">
                <p className="text-sm font-medium text-[#879083]">Over the past {divisionLabel}, you've {currentVerb}</p>
                <p className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{failed ? "—" : !data ? "…" : currency(current)}</p>
                <p className="mt-2 text-xs text-[#879083]">(Since {displayDate(currentStart)})</p>
            </div>
            <div className="flex min-w-0 flex-col items-start p-4 sm:p-5">
                {!validReference || failed || !data || !hasReference ? <>
                    <p className="text-sm font-medium text-[#879083]">{!validReference ? "Choose a valid range" : failed ? "Comparison unavailable" : !data ? "Loading comparison" : "No comparison data"}</p>
                    <p className="text-2xl font-semibold tracking-tight sm:text-3xl">—</p>
                </> : <>
                    <p className={`text-2xl font-semibold tracking-tight sm:text-3xl ${netSpendingChange === 0 ? "text-[#26332b]" : netSpendingChange > 0 ? "text-[#b56a52]" : "text-[#557d5c]"}`}>
                        {difference === 0 ? "No difference" : `${currency(difference)} ${difference > 0 ? "more" : "less"}`}
                    </p>
                    <p className="mt-2 text-xs text-[#879083]">{difference === 0 ? "from" : "than"} your {averageLabel} average {reference < 0 ? "earnings" : "spending"} of {currency(reference)}</p>
                </>}
                <p className="mt-1 text-xs text-[#879083]">(Measured since {displayDate(referenceStart)})</p>
                <div className="mt-auto flex w-full justify-end pt-2">
                    <div ref={menuRef} className="relative flex shrink-0 items-center rounded-full border border-[#e3e6dd] bg-white p-0.5">
                        {units.map((item) => <button key={item} type="button" aria-label={`Compare per ${item}`} aria-pressed={unit === item && size === 1}
                            onClick={() => { setUnit(item); setSize(1); setSizeDraft("1"); }}
                            className={`size-7 rounded-full text-[10px] font-semibold ${unit === item && size === 1 ? "bg-[#31483a] text-white" : "text-[#748071] hover:bg-[#f2f4ef]"}`}>{item[0].toUpperCase()}</button>)}
                        <button type="button" aria-label="Customize comparison" aria-expanded={open} onClick={() => setOpen(!open)} className="grid size-7 place-items-center rounded-full text-[#748071] hover:bg-[#f2f4ef]">
                            <svg viewBox="0 0 24 24" fill="currentColor" className="size-4"><circle cx="5" cy="12" r="2.5"/><circle cx="12" cy="12" r="2.5"/><circle cx="19" cy="12" r="2.5"/></svg>
                        </button>
                        {open && <div className="absolute bottom-full right-0 z-50 mb-2 w-72 rounded-2xl border border-[#e3e6dd] bg-white p-4 text-[#26332b] shadow-xl">
                            <p className="text-sm font-semibold">Customize comparison</p>
                            <label className="mt-3 flex items-center justify-between text-xs font-medium">Division size<input type="number" min="1" max="120" placeholder="1" value={sizeDraft}
                                onChange={(event) => { const value = event.target.value; setSizeDraft(value); const n = Number(value); if (Number.isInteger(n) && n >= 1 && n <= 120) setSize(n); }}
                                onBlur={() => { if (!sizeDraft) setSizeDraft(String(size)); }} className="w-16 rounded-lg border border-[#e1e5dc] px-2 py-1.5"/></label>
                            <div className="mt-2 grid grid-cols-4 rounded-xl bg-[#f2f4ef] p-1">{units.map((item) => <button key={item} type="button" onClick={() => setUnit(item)} className={`rounded-lg py-2 text-[10px] font-semibold capitalize ${unit === item ? "bg-white shadow-sm" : "text-[#748071]"}`}>{item}</button>)}</div>
                            <p className="mt-4 text-xs font-semibold">Compare against</p>
                            <div className="mt-2 flex rounded-xl bg-[#f2f4ef] p-1">{([["selected", "Selected range"], ["relative", "Look back"], ["dates", "Dates"]] as const).map(([value, label]) =>
                                <button key={value} type="button" onClick={() => selectMode(value)} className={`flex-1 rounded-lg px-1 py-2 text-[10px] font-semibold ${mode === value ? "bg-white shadow-sm" : "text-[#748071]"}`}>{label}</button>)}</div>
                            {mode === "relative" && <div className="mt-3 flex gap-2"><input aria-label="Lookback amount" type="number" min="1" max="120" placeholder="1" value={lookbackDraft}
                                onChange={(event) => { const value = event.target.value; setLookbackDraft(value); const n = Number(value); if (Number.isInteger(n) && n >= 1 && n <= 120) setLookback(n); }}
                                onBlur={() => { if (!lookbackDraft) setLookbackDraft(String(lookback)); }} className="w-16 rounded-lg border border-[#e1e5dc] px-2 py-1.5 text-xs"/>
                                <select aria-label="Lookback unit" value={lookbackUnit} onChange={(event) => setLookbackUnit(event.target.value as Unit)} className="flex-1 rounded-lg border border-[#e1e5dc] px-2 text-xs">{units.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>}
                            {mode === "dates" && <div className="mt-3 grid grid-cols-2 gap-2">{([["Start", customStart, setCustomStart], ["End", customEnd, setCustomEnd]] as const).map(([label, value, setter]) =>
                                <label key={label} className="text-[10px] font-medium">{label}<input type="date" value={value} onChange={(event) => { if (event.target.value) setter(event.target.value); }} className="mt-1 w-full rounded-lg border border-[#e1e5dc] px-1 py-1.5 text-xs"/></label>)}</div>}
                            <p className="mt-3 text-[10px] text-[#879083]">{referenceStart.toLocaleDateString()} – {parseDate(referenceLastValue).toLocaleDateString()}</p>
                        </div>}
                    </div>
                </div>
            </div>
        </div>
    </section>;
}
