import { useEffect, useRef, useState } from "react";

type Unit = "day" | "week" | "month" | "year";
type AverageCardProps = {
    total: number;
    startDate: string;
    endDate: string;
};

const units = ["day", "week", "month", "year"] as const;

function localDate(value: string) {
    const [year, month, day] = value.slice(0, 10).split("-").map(Number);
    return new Date(year, month - 1, day);
}

function addRange(date: Date, amount: number, unit: Unit) {
    const result = new Date(date);
    if (unit === "day") result.setDate(result.getDate() + amount);
    if (unit === "week") result.setDate(result.getDate() + amount * 7);
    if (unit === "month" || unit === "year") {
        const day = result.getDate();
        result.setDate(1);
        if (unit === "month") result.setMonth(result.getMonth() + amount);
        else result.setFullYear(result.getFullYear() + amount);
        result.setDate(Math.min(day, new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()));
    }
    return result;
}

function divisionCount(start: Date, end: Date, size: number, unit: Unit) {
    if (end <= start) return 1;
    let count = 0;
    let cursor = new Date(start);
    while (count < 1200) {
        const next = addRange(cursor, size, unit);
        if (next <= cursor) break;
        if (next > end) return Math.max(1, count + (end.getTime() - cursor.getTime()) / (next.getTime() - cursor.getTime()));
        count += 1;
        cursor = next;
        if (cursor.getTime() === end.getTime()) break;
    }
    return Math.max(1, count);
}

export default function AverageCard({ total, startDate, endDate }: AverageCardProps) {
    const [unit, setUnit] = useState<Unit>("month");
    const [size, setSize] = useState(1);
    const [sizeDraft, setSizeDraft] = useState("1");
    const [open, setOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const average = total / divisionCount(localDate(startDate), localDate(endDate), size, unit);
    const label = `Per ${size === 1 ? "" : `${size} `}${unit}${size === 1 ? "" : "s"}`;
    const amount = new Intl.NumberFormat(undefined, {
        style: "currency", currency: "USD", maximumFractionDigits: 2, notation: "standard",
    }).format(Math.abs(average));

    useEffect(() => {
        const dismiss = (event: PointerEvent) => {
            if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setOpen(false);
        };
        document.addEventListener("pointerdown", dismiss);
        return () => document.removeEventListener("pointerdown", dismiss);
    }, []);

    return <section className="relative flex h-full min-h-36 flex-col rounded-[1.35rem] border border-[#e7e9e1] bg-white p-4 shadow-[0_8px_30px_-24px_rgba(34,46,35,.3)] sm:p-5">
        <p className="text-sm font-medium text-[#879083]">On average, you've {total < 0 ? "made" : "spent"}</p>
        <p className="mt-1 text-3xl font-semibold tracking-tight">{amount}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
            <p className="text-base text-[#879083]">{label}</p>
            <div ref={menuRef} className="relative flex items-center rounded-full border border-[#e3e6dd] bg-white p-0.5">
                {units.map((item) => <button key={item} type="button" aria-label={`Average per ${item}`} aria-pressed={unit === item && size === 1}
                    onClick={() => { setUnit(item); setSize(1); setSizeDraft("1"); }}
                    className={`size-7 rounded-full text-[10px] font-semibold ${unit === item && size === 1 ? "bg-[#31483a] text-white" : "text-[#748071] hover:bg-[#f2f4ef]"}`}>{item[0].toUpperCase()}</button>)}
                <button type="button" aria-label="Customize average division" aria-expanded={open} onClick={() => setOpen(!open)}
                    className={`grid size-7 place-items-center rounded-full ${open ? "bg-[#eef2eb] text-[#31483a]" : "text-[#748071] hover:bg-[#f2f4ef]"}`}>
                    <svg viewBox="0 0 24 24" fill="currentColor" className="size-4"><circle cx="5" cy="12" r="2.5"/><circle cx="12" cy="12" r="2.5"/><circle cx="19" cy="12" r="2.5"/></svg>
                </button>
                {open && <div className="absolute bottom-full right-0 z-50 mb-2 w-60 rounded-2xl border border-[#e3e6dd] bg-white p-4 text-[#26332b] shadow-xl">
                    <p className="text-sm font-semibold">Custom average division</p>
                    <p className="mt-1 text-xs text-[#879083]">Average spending per this amount of time</p>
                    <label className="mt-3 flex items-center justify-between gap-2 text-xs font-medium text-[#657063]">Division size
                        <input aria-label="Average division size" type="number" min="1" max="120" placeholder="1" value={sizeDraft}
                            onChange={(event) => { const value = event.target.value; setSizeDraft(value); const n = Number(value); if (Number.isInteger(n) && n >= 1 && n <= 120) setSize(n); }}
                            onBlur={() => { if (!sizeDraft) setSizeDraft(String(size)); }} className="w-20 rounded-lg border border-[#e1e5dc] px-3 py-2 text-xs text-[#31483a]"/>
                    </label>
                    <div className="mt-2 grid grid-cols-4 rounded-xl bg-[#f2f4ef] p-1">{units.map((item) =>
                        <button key={item} type="button" aria-pressed={unit === item} onClick={() => setUnit(item)}
                            className={`rounded-lg px-1 py-2 text-[10px] font-semibold capitalize ${unit === item ? "bg-white text-[#31483a] shadow-sm" : "text-[#748071]"}`}>{item}</button>)}</div>
                </div>}
            </div>
        </div>
    </section>;
}
