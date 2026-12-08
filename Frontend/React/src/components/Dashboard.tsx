import { useEffect, useMemo, useState } from "react";
import { signOut } from "firebase/auth";
import { useNavigate } from "react-router-dom";
import { auth } from "@/firebase/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCategories } from "@/services/categoryService";
import { getTransactions } from "@/services/transactionService";
import { cn } from "@/lib/utils";
import type { Category, Transaction } from "@/types/api";

type Period = "week" | "month" | "year";
type ChartMode = "daily" | "cumulative";
type SortMode = "spend" | "change" | "alphabetical";
type SectionId = "summary" | "chart" | "categories" | "transactions";
type ChartPoint = { key: string; label: string; amount: number; cumulative: number; date: Date };
type CategorySummary = { id: string; name: string; amount: number; average: number; share: number; delta: number; color: string };

const PERIODS: Period[] = ["week", "month", "year"];
const SECTION_LABELS: Record<SectionId, string> = {
    summary: "Summary cards",
    chart: "Spending chart",
    categories: "Category breakdown",
    transactions: "Transactions list",
};
const COLOR_SET = ["#59745b", "#d4a64b", "#7297aa", "#bd7558", "#8175a6", "#7c9d82", "#b8758b", "#a18d61"];

function localDate(value: string) {
    const [year, month, day] = value.slice(0, 10).split("-").map(Number);
    return new Date(year, month - 1, day);
}

function startOfPeriod(date: Date, period: Period) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    if (period === "week") {
        start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    } else if (period === "month") {
        start.setDate(1);
    } else {
        start.setMonth(0, 1);
    }
    return start;
}

function shiftPeriod(date: Date, period: Period, amount: number) {
    const next = new Date(date);
    if (period === "week") next.setDate(next.getDate() + amount * 7);
    if (period === "month") next.setMonth(next.getMonth() + amount);
    if (period === "year") next.setFullYear(next.getFullYear() + amount);
    return startOfPeriod(next, period);
}

function periodEnd(start: Date, period: Period) {
    return shiftPeriod(start, period, 1);
}

function periodName(start: Date, period: Period, offset: number) {
    if (offset === 0) return "This " + period;
    if (period === "year") return String(start.getFullYear());
    if (period === "month") return start.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    return `${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

function isWithin(date: Date, start: Date, end: Date) {
    return date >= start && date < end;
}

function money(value: number, compact = false) {
    return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: compact && Math.abs(value) >= 1000 ? 0 : 2,
        notation: compact && Math.abs(value) >= 10000 ? "compact" : "standard",
    }).format(value);
}

function spendTotal(transactions: Transaction[]) {
    return transactions.reduce((sum, transaction) => sum + transaction.amount, 0);
}

function categoryForValue(value: string | null | undefined, categories: Category[]) {
    if (!value || value.trim() === "" || ["unsorted", "uncategorized"].includes(value.toLowerCase())) return undefined;
    return categories.find((category) => category.id === value)
        ?? categories.find((category) => category.name.toLowerCase() === value.toLowerCase());
}

function categoryName(value: string | null | undefined, categories: Category[]) {
    if (!value || value.trim() === "" || ["unsorted", "uncategorized"].includes(value.toLowerCase())) return "Unsorted";
    return categoryForValue(value, categories)?.name ?? value.replace(/[-_]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function fallbackCategoryColor(value: string, index: number) {
    if (value === "unsorted" || value === "uncategorized") return "#849187";
    const hash = [...value].reduce((total, character) => total + character.charCodeAt(0), 0);
    return COLOR_SET[hash % COLOR_SET.length] ?? COLOR_SET[index % COLOR_SET.length];
}

function periodTransactions(transactions: Transaction[], start: Date, period: Period) {
    const end = periodEnd(start, period);
    return transactions.filter((transaction) => isWithin(localDate(transaction.date), start, end));
}

function buildPoints(transactions: Transaction[], start: Date, period: Period): ChartPoint[] {
    const end = periodEnd(start, period);
    const points: ChartPoint[] = [];
    const slotStarts: Date[] = [];
    if (period === "year") {
        for (let month = 0; month < 12; month += 1) slotStarts.push(new Date(start.getFullYear(), month, 1));
    } else if (period === "week") {
        for (let day = 0; day < 7; day += 1) slotStarts.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + day));
    } else {
        const days = Math.round((end.getTime() - start.getTime()) / 86400000);
        for (let week = 0; week < Math.ceil(days / 7); week += 1) slotStarts.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + week * 7));
    }
    let cumulative = 0;
    for (const slot of slotStarts) {
        const next = period === "year"
            ? new Date(slot.getFullYear(), slot.getMonth() + 1, 1)
            : period === "week" ? new Date(slot.getFullYear(), slot.getMonth(), slot.getDate() + 1)
                : new Date(slot.getFullYear(), slot.getMonth(), slot.getDate() + 7);
        const amount = spendTotal(transactions.filter((transaction) => isWithin(localDate(transaction.date), slot, next)));
        cumulative += amount;
        const label = period === "year" ? slot.toLocaleDateString(undefined, { month: "short" })
            : period === "week" ? slot.toLocaleDateString(undefined, { weekday: "short" })
                : `W${Math.ceil(slot.getDate() / 7)}`;
        points.push({ key: slot.toISOString(), label, amount, cumulative, date: slot });
    }
    return points;
}

function SectionCard({ children, className = "" }: { children: React.ReactNode; className?: string }) {
    return <section className={cn("rounded-[1.35rem] border border-[#e7e9e1] bg-white p-5 shadow-[0_8px_30px_-24px_rgba(34,46,35,.3)] sm:p-6", className)}>{children}</section>;
}

export default function Dashboard() {
    const navigate = useNavigate();
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [period, setPeriod] = useState<Period>(() => (localStorage.getItem("doughbro-period") as Period) || "month");
    const [offset, setOffset] = useState(0);
    const [averageWindow, setAverageWindow] = useState(3);
    const [chartMode, setChartMode] = useState<ChartMode>("daily");
    const [sortMode, setSortMode] = useState<SortMode>("spend");
    const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
    const [selectedPoints, setSelectedPoints] = useState<Set<string>>(() => new Set());
    const [transactionPage, setTransactionPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [query, setQuery] = useState("");
    const [source, setSource] = useState("all");
    const [detailsId, setDetailsId] = useState<string | null>(null);
    const [showCustomize, setShowCustomize] = useState(false);
    const [visibleSections, setVisibleSections] = useState<SectionId[]>(() => {
        try {
            return JSON.parse(localStorage.getItem("doughbro-visible-sections") ?? "null") ?? ["summary", "chart", "categories", "transactions"];
        } catch {
            return ["summary", "chart", "categories", "transactions"];
        }
    });

    useEffect(() => {
        void Promise.all([getTransactions(1000), getCategories()]).then(([items, categoryList]) => {
            setTransactions(items);
            setCategories(categoryList);
        }).catch((loadError: unknown) => {
            console.error("Failed to load spending dashboard data:", loadError);
            setError("We couldn’t load your spending data. Try again in a moment.");
        }).finally(() => setIsLoading(false));
    }, []);

    useEffect(() => {
        localStorage.setItem("doughbro-period", period);
    }, [period]);
    useEffect(() => {
        localStorage.setItem("doughbro-visible-sections", JSON.stringify(visibleSections));
    }, [visibleSections]);

    const start = useMemo(() => shiftPeriod(startOfPeriod(new Date(), period), period, offset), [period, offset]);
    const end = useMemo(() => periodEnd(start, period), [start, period]);
    const firstTransactionDate = useMemo(() => transactions.length ? Math.min(...transactions.map((transaction) => localDate(transaction.date).getTime())) : Number.POSITIVE_INFINITY, [transactions]);
    const periodItems = useMemo(() => periodTransactions(transactions, start, period), [transactions, start, period]);
    const points = useMemo(() => buildPoints(periodItems, start, period), [periodItems, start, period]);
    const currentTotal = spendTotal(periodItems);
    const pastTotals = useMemo(() => Array.from({ length: averageWindow }, (_, index) => {
        const priorStart = shiftPeriod(start, period, -(index + 1));
        return periodEnd(priorStart, period).getTime() > firstTransactionDate ? spendTotal(periodTransactions(transactions, priorStart, period)) : null;
    }).filter((amount): amount is number => amount !== null), [transactions, start, period, averageWindow, firstTransactionDate]);
    const rollingAverage = pastTotals.length ? pastTotals.reduce((sum, amount) => sum + amount, 0) / pastTotals.length : 0;
    const longTotals = useMemo(() => Array.from({ length: 12 }, (_, index) => {
        const priorStart = shiftPeriod(start, period, -(index + 1));
        return periodEnd(priorStart, period).getTime() > firstTransactionDate ? spendTotal(periodTransactions(transactions, priorStart, period)) : null;
    }).filter((amount): amount is number => amount !== null), [transactions, start, period, firstTransactionDate]);
    const yearAverage = longTotals.reduce((sum, amount) => sum + amount, 0) / (longTotals.length || 1);
    const averageDelta = currentTotal - rollingAverage;
    const annualDelta = currentTotal - yearAverage;
    const currentCategoryTotals = useMemo(() => {
        const totals = new Map<string, number>();
        for (const transaction of periodItems) {
            const matchedCategory = categoryForValue(transaction.category, categories);
            const categoryId = matchedCategory?.id ?? (categoryName(transaction.category, categories) === "Unsorted" ? "unsorted" : transaction.category ?? "unsorted");
            totals.set(categoryId, (totals.get(categoryId) ?? 0) + transaction.amount);
        }
        return totals;
    }, [periodItems, categories]);
    const categorySummaries = useMemo<CategorySummary[]>(() => {
        const ids = new Set([...categories.map((category) => category.id), ...currentCategoryTotals.keys()]);
        const summaries = [...ids].map((id, index) => {
            const category = categories.find((item) => item.id === id);
            const amount = currentCategoryTotals.get(id) ?? 0;
            const previous = Array.from({ length: averageWindow }, (_, periodIndex) => {
                const priorStart = shiftPeriod(start, period, -(periodIndex + 1));
                return periodEnd(priorStart, period).getTime() > firstTransactionDate
                    ? spendTotal(periodTransactions(transactions, priorStart, period).filter((item) => {
                        const matchedCategory = categoryForValue(item.category, categories);
                        const itemId = matchedCategory?.id ?? (categoryName(item.category, categories) === "Unsorted" ? "unsorted" : item.category ?? "unsorted");
                        return itemId === id;
                    }))
                    : null;
            }).filter((amount): amount is number => amount !== null);
            const average = previous.reduce((sum, value) => sum + value, 0) / (previous.length || 1);
            return { id, name: category?.name ?? categoryName(id, categories), amount, average, share: currentTotal ? amount / currentTotal * 100 : 0, delta: amount - average, color: category?.color ?? fallbackCategoryColor(id, index) };
        });
        if (sortMode === "alphabetical") return summaries.sort((a, b) => a.name.localeCompare(b.name));
        if (sortMode === "change") return summaries.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
        return summaries.sort((a, b) => b.amount - a.amount);
    }, [categories, currentCategoryTotals, transactions, start, period, averageWindow, currentTotal, sortMode, firstTransactionDate]);
    const categoryScale = Math.max(1, ...categorySummaries.map((category) => Math.abs(category.amount)));

    const endForPoint = (point: ChartPoint) => {
        if (period === "year") return new Date(point.date.getFullYear(), point.date.getMonth() + 1, 1);
        if (period === "month") return new Date(point.date.getFullYear(), point.date.getMonth(), point.date.getDate() + 7);
        return new Date(point.date.getFullYear(), point.date.getMonth(), point.date.getDate() + 1);
    };
    const selectedDatePoints = points.filter((point) => selectedPoints.has(point.key));
    const filteredTransactions = useMemo(() => transactions.filter((transaction) => {
        const date = localDate(transaction.date);
        const matchesPeriod = isWithin(date, start, end);
        const matchedCategory = categoryForValue(transaction.category, categories);
        const transactionCategoryId = matchedCategory?.id ?? (categoryName(transaction.category, categories) === "Unsorted" ? "unsorted" : transaction.category ?? "unsorted");
        const matchesCategory = !selectedCategory || transactionCategoryId === selectedCategory;
        const matchesPoint = selectedDatePoints.length === 0 || selectedDatePoints.some((selectedDate) => isWithin(date, selectedDate.date, endForPoint(selectedDate)));
        const matchesSource = source === "all" || transaction.origin.toLowerCase() === source;
        const haystack = `${transaction.name} ${transaction.merchantName ?? ""} ${transaction.description ?? ""}`.toLowerCase();
        return matchesPeriod && matchesCategory && matchesPoint && matchesSource && haystack.includes(query.toLowerCase());
    }).sort((a, b) => localDate(b.date).getTime() - localDate(a.date).getTime()), [transactions, categories, start, end, selectedCategory, selectedDatePoints, source, query, period]);
    const transactionPageCount = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
    const currentTransactionPage = Math.min(transactionPage, transactionPageCount);
    const visibleTransactions = filteredTransactions.slice((currentTransactionPage - 1) * pageSize, currentTransactionPage * pageSize);
    const togglePoint = (key: string) => setSelectedPoints((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
    });
    useEffect(() => setTransactionPage(1), [query, source, selectedCategory, selectedPoints, period, offset]);

    const elapsed = Math.min(1, Math.max(0, (Date.now() - start.getTime()) / (end.getTime() - start.getTime())));
    const expectedAtPace = rollingAverage * elapsed;
    const paceAhead = currentTotal > expectedAtPace;
    const currentPeriod = offset === 0;
    const windowLabel = period === "week" ? "daily" : period === "month" ? "weekly" : "monthly";
    const chartMax = Math.max(1, ...points.map((point) => Math.abs(chartMode === "daily" ? point.amount : point.cumulative)), ...(chartMode === "cumulative" ? [Math.abs(rollingAverage)] : []));
    const chartCoordinates = points.map((point, index) => ({
        x: points.length === 1 ? 50 : index / (points.length - 1) * 100,
        y: 58 - (chartMode === "daily" ? point.amount : point.cumulative) / chartMax * 42,
    }));
    const chartPath = chartCoordinates.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
    const benchmarkY = 58 - (chartMode === "cumulative" ? rollingAverage : rollingAverage / Math.max(1, points.length)) / chartMax * 42;
    const orderedSections: SectionId[] = ["summary", "chart", "categories", "transactions"];
    const showSection = (id: SectionId) => visibleSections.includes(id);
    const logout = async () => signOut(auth);

    return (
        <div className="min-h-screen bg-[#f4f5f0] text-[#26332b]">
            <header className="border-b border-[#e5e8df] bg-[#f9faf6]">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
                    <a href="/dashboard" className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#31483a] text-lg font-bold text-white">d.</span><span className="text-sm font-bold tracking-[0.18em]">DOUGHBRO</span></a>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" className="rounded-xl border-[#dce2d7] bg-white" onClick={() => navigate("/transactions")}>Transactions</Button>
                        <Button variant="outline" className="rounded-xl border-[#dce2d7] bg-white" onClick={() => navigate("/categories")}>Categories</Button>
                        <Button variant="outline" className="rounded-xl border-[#dce2d7] bg-white" onClick={() => setShowCustomize((value) => !value)}>Customize</Button>
                        <Button variant="outline" className="rounded-xl border-[#dce2d7] bg-white" onClick={() => void logout()}>Log out</Button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-7xl space-y-6 px-5 py-8 sm:px-8 sm:py-10">
                <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
                    <div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#879283]">Your money, in perspective</p><h1 className="text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">Spending dashboard</h1><p className="mt-2 text-sm text-[#7b8479]">A clear view of where your money goes.</p></div>
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex rounded-xl border border-[#e3e6dd] bg-white p-1">{PERIODS.map((item) => <button key={item} type="button" onClick={() => { setPeriod(item); setOffset(0); setSelectedPoints(new Set()); }} className={`rounded-lg px-4 py-2 text-xs font-semibold capitalize transition ${period === item ? "bg-[#31483a] text-white" : "text-[#748071] hover:bg-[#f2f4ef]"}`}>{item}</button>)}</div>
                        <div className="flex items-center gap-1 rounded-xl border border-[#e3e6dd] bg-white p-1"><button type="button" aria-label="Previous period" onClick={() => { setOffset((value) => value - 1); setSelectedPoints(new Set()); }} className="grid size-9 place-items-center rounded-lg text-lg hover:bg-[#f2f4ef]">‹</button><span className="min-w-28 px-2 text-center text-xs font-semibold">{periodName(start, period, offset)}</span><button type="button" aria-label="Next period" disabled={offset >= 0} onClick={() => { setOffset((value) => Math.min(0, value + 1)); setSelectedPoints(new Set()); }} className="grid size-9 place-items-center rounded-lg text-lg hover:bg-[#f2f4ef] disabled:opacity-30">›</button><button type="button" disabled={offset === 0} onClick={() => { setOffset(0); setSelectedPoints(new Set()); }} className="mr-1 rounded-lg px-2 py-2 text-[10px] font-bold uppercase tracking-wider text-[#55715a] disabled:text-[#c1c8bd]">Today</button></div>
                    </div>
                </div>

                {showCustomize && <SectionCard className="!p-4"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-sm font-semibold">Make it yours</h2><p className="mt-1 text-xs text-[#879083]">Choose which sections appear and adjust their order.</p></div><div className="flex flex-wrap gap-2">{orderedSections.map((id) => <label key={id} className="flex items-center gap-2 rounded-lg border border-[#e4e7df] px-3 py-2 text-xs"><input type="checkbox" checked={showSection(id)} onChange={(event) => setVisibleSections((items) => event.target.checked ? [...items, id] : items.filter((item) => item !== id))} />{SECTION_LABELS[id]}</label>)}</div><div className="flex items-center gap-2"><span className="text-[10px] font-semibold uppercase tracking-widest text-[#8b9386]">Order</span>{visibleSections.map((id, index) => <button key={id} type="button" title={`Move ${SECTION_LABELS[id]} earlier`} disabled={index === 0} onClick={() => setVisibleSections((items) => { const next = [...items]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })} className="rounded-lg bg-[#f1f4ef] px-2 py-1 text-xs disabled:opacity-40">↑ {SECTION_LABELS[id]}</button>)}</div></div></SectionCard>}

                {error && <SectionCard><p role="alert" className="text-sm font-medium text-[#a6483c]">{error}</p></SectionCard>}
                {isLoading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="h-36 animate-pulse rounded-[1.35rem] bg-white" />)}</div> : <>
                    {orderedSections.filter(showSection).map((section) => {
                        if (section === "summary") return <div key={section} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                            <SectionCard className="bg-[#31483a] text-white"><p className="text-xs font-medium text-white/70">Total net spend · {period}</p><p className="mt-3 text-3xl font-semibold tracking-tight">{money(currentTotal)}</p><p className="mt-2 text-xs text-white/70">{periodName(start, period, offset)} · {periodItems.length} transactions</p></SectionCard>
                            <SectionCard><div className="flex items-start justify-between gap-2"><p className="text-xs font-medium text-[#879083]">{averageWindow}-{period} average</p><label className="flex items-center gap-1 text-[10px] text-[#899286]">Periods<select aria-label="Average sample size" value={averageWindow} onChange={(event) => setAverageWindow(Number(event.target.value))} className="rounded-lg border border-[#e1e5dc] bg-white px-1.5 py-1 text-xs text-[#31483a]">{[3, 4, 6, 9, 12].map((n) => <option key={n} value={n}>{n}</option>)}</select></label></div><p className="mt-3 text-3xl font-semibold tracking-tight">{money(rollingAverage)}</p><p className="mt-2 text-xs text-[#879083]">Previous {averageWindow} {period}{averageWindow === 1 ? "" : "s"}{pastTotals.length < averageWindow ? ` · ${pastTotals.length} available` : ""}</p></SectionCard>
                            <SectionCard><p className="text-xs font-medium text-[#879083]">Change vs. {averageWindow}-{period} average</p><p className={`mt-3 text-3xl font-semibold tracking-tight ${averageDelta > 0 ? "text-[#b56a52]" : "text-[#557d5c]"}`}>{averageDelta > 0 ? "+" : ""}{money(averageDelta)}</p><p className="mt-2 text-xs text-[#879083]">{rollingAverage ? `${averageDelta > 0 ? "+" : ""}${(averageDelta / Math.abs(rollingAverage) * 100).toFixed(1)}%` : "No previous period data"} vs. average net spend</p></SectionCard>
                            <SectionCard><p className="text-xs font-medium text-[#879083]">Change vs. 12-{period} average</p><p className={`mt-3 text-3xl font-semibold tracking-tight ${annualDelta > 0 ? "text-[#b56a52]" : "text-[#557d5c]"}`}>{annualDelta > 0 ? "+" : ""}{money(annualDelta)}</p><p className="mt-2 text-xs text-[#879083]">{yearAverage ? `${annualDelta > 0 ? "+" : ""}${(annualDelta / Math.abs(yearAverage) * 100).toFixed(1)}%` : "No history yet"} vs. average net spend{longTotals.length < 12 ? ` · ${longTotals.length} available` : ""}</p></SectionCard>
                        </div>{currentPeriod && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e3e7df] bg-[#eef2eb] px-4 py-3"><span className="text-xs font-semibold">Spending pace · this {period}</span><span className={`text-xs font-medium ${paceAhead ? "text-[#a65c46]" : "text-[#557d5c]"}`}>{currentTotal === 0 ? "No spending recorded yet" : `${money(currentTotal)} net spent · ${elapsed < 0.02 ? "period just started" : `${money(Math.abs(currentTotal - expectedAtPace))} ${paceAhead ? "ahead of" : "under"} pace`}`}</span></div>}</div>;
                        if (section === "chart") return <SectionCard key={section}>
                            <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8a9486]">Spending rhythm · {period}</p><h2 className="mt-1 text-lg font-semibold">{period === "week" ? "Daily net spending" : period === "month" ? "Weekly net spending" : "Monthly net spending"}</h2></div><div className="flex rounded-lg bg-[#f2f4ef] p-1"><button type="button" onClick={() => setChartMode("daily")} className={`rounded-md px-3 py-2 text-xs font-semibold ${chartMode === "daily" ? "bg-white shadow-sm" : "text-[#828a7f]"}`}>By {windowLabel}</button><button type="button" onClick={() => setChartMode("cumulative")} className={`rounded-md px-3 py-2 text-xs font-semibold ${chartMode === "cumulative" ? "bg-white shadow-sm" : "text-[#828a7f]"}`}>Cumulative {period}</button></div></div>
                            {points.every((point) => point.amount === 0) ? <div className="grid min-h-56 place-items-center rounded-xl bg-[#f7f8f4] text-center"><div><p className="text-sm font-semibold">No spending in this {period} yet</p><p className="mt-1 text-xs text-[#90988c]">Once transactions arrive, you’ll see your spending rhythm here.</p></div></div> : <div className="rounded-xl bg-[#f8f9f6] p-3 sm:p-5"><div className="relative h-56 sm:h-64"><div className="absolute inset-0 flex flex-col justify-between pb-7 pt-2 text-[10px] text-[#9ba296]">{[1, 0, -1].map((part) => <div key={part} className="relative border-t border-dashed border-[#e1e5dc] pl-1">{money(chartMax * part, true)}</div>)}</div><svg role="img" aria-label={`${chartMode === "daily" ? "Net spending" : "Cumulative net spending"} by ${period === "week" ? "day" : period === "month" ? "week" : "month"}`} viewBox="0 0 100 108" preserveAspectRatio="none" className="absolute inset-x-8 top-2 h-[calc(100%-2rem)] w-[calc(100%-4rem)] overflow-visible">
                                <line x1="0" x2="100" y1="58" y2="58" stroke="#dfe4db" strokeWidth=".8" />
                                {chartMode === "cumulative" && <line x1="0" x2="100" y1={benchmarkY} y2={benchmarkY} stroke="#d4a64b" strokeWidth=".8" strokeDasharray="2 2" />}
                                {chartMode === "daily" ? points.map((point, index) => { const width = 70 / points.length; const x = points.length === 1 ? 15 : index / points.length * 100 + (100 / points.length - width) / 2; const value = point.amount; const height = Math.abs(value) / chartMax * 42; const y = value < 0 ? 58 : 58 - height; const selected = selectedPoints.has(point.key); return <g key={point.key} role="button" tabIndex={0} aria-label={`${point.label}, ${money(value)}. ${selected ? "Deselect" : "Select"} to filter transactions`} onClick={() => togglePoint(point.key)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); togglePoint(point.key); } }} className="cursor-pointer focus:outline-none"><rect x={x} y={16} width={width} height={84} fill="transparent" /><rect x={x} y={y} width={width} height={height} rx="1.3" fill={selected ? "#d4a64b" : value < 0 ? "#bd7558" : "#66806a"} opacity={selected ? 1 : .82} /></g>; }) : <><path d={`${chartPath} L 100 58 L 0 58 Z`} fill="#6e8a70" fillOpacity=".12" /><path d={chartPath} fill="none" stroke="#55745b" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />{points.map((point, index) => { const coordinate = chartCoordinates[index]; const selected = selectedPoints.has(point.key); return <circle key={point.key} role="button" tabIndex={0} aria-label={`${point.label}, ${money(point.cumulative)} cumulative. ${selected ? "Deselect" : "Select"} to filter transactions`} cx={coordinate.x} cy={coordinate.y} r={selected ? 2.5 : 1.5} fill={selected ? "#d4a64b" : "#55745b"} stroke="white" strokeWidth=".6" className="cursor-pointer focus:outline-none" onClick={() => togglePoint(point.key)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); togglePoint(point.key); } }} />; })}</>}
                            </svg><div className="absolute inset-x-8 bottom-0 flex justify-between text-[10px] text-[#8d9688]">{points.filter((_, index) => period !== "month" || index % 2 === 0 || index === points.length - 1).map((point) => <button key={point.key} type="button" onClick={() => togglePoint(point.key)} className="max-w-10 truncate hover:text-[#31483a]">{point.label}</button>)}</div></div><div className="mt-3 flex items-center justify-between text-[10px] text-[#879083]"><span>{chartMode === "cumulative" ? `Dashed line: average per ${period}` : `Select one or more ${period === "year" ? "months" : period === "month" ? "weeks" : "days"} to filter transactions`}</span>{selectedPoints.size > 0 && <button type="button" onClick={() => setSelectedPoints(new Set())} className="font-semibold text-[#55745b]">Clear selection ({selectedPoints.size})</button>}</div></div>}
                        </SectionCard>;
                        if (section === "categories") return <SectionCard key={section}>
                            <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8a9486]">Where it goes · {period}</p><h2 className="mt-1 text-lg font-semibold">Category breakdown</h2><p className="mt-1 text-xs text-[#8b9487]">Current {period} net spend vs. the previous {averageWindow} {period}{averageWindow === 1 ? "" : "s"}.</p></div><select aria-label="Sort categories" value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)} className="rounded-xl border border-[#e1e5dc] bg-white px-3 py-2 text-xs"><option value="spend">Highest spend</option><option value="change">Largest change</option><option value="alphabetical">Alphabetical</option></select></div>
                            {categorySummaries.filter((category) => category.amount !== 0 || category.average !== 0).length === 0 ? <div className="rounded-xl bg-[#f7f8f4] px-5 py-8 text-center text-sm text-[#879083]">Your category insights will show here once transactions are categorized.</div> : <div className="space-y-1">{categorySummaries.filter((category) => category.amount !== 0 || category.average !== 0).map((category) => <button key={category.id} type="button" onClick={() => setSelectedCategory((value) => value === category.id ? null : category.id)} className={`grid w-full grid-cols-[minmax(110px,1.1fr)_minmax(90px,2fr)_auto] items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-[#f6f8f3] sm:grid-cols-[minmax(130px,1.2fr)_minmax(120px,2fr)_auto_auto_auto] ${selectedCategory === category.id ? "bg-[#eef2eb]" : ""}`}><span className="flex min-w-0 items-center gap-2"><i className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} /><span className="truncate text-xs font-semibold">{category.name}</span></span><span className="h-2 overflow-hidden rounded-full bg-[#edf0e9]"><span className="block h-full rounded-full" style={{ width: `${Math.abs(category.amount) / categoryScale * 100}%`, backgroundColor: category.color }} /></span><span className="text-right text-xs font-semibold tabular-nums">{money(category.amount)}</span><span className="hidden text-right text-xs tabular-nums text-[#899286] sm:block">avg {money(category.average)}</span><span className={`hidden min-w-16 text-right text-xs tabular-nums sm:block ${category.delta > 0 ? "text-[#b56a52]" : "text-[#557d5c]"}`}>{category.delta > 0 ? "+" : ""}{money(category.delta)} <span className="text-[#92998e]">· {category.share.toFixed(0)}%</span></span></button>)}</div>}
                        </SectionCard>;
                        return <SectionCard key={section}>
                            <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8a9486]">The details · {period}</p><h2 className="mt-1 text-lg font-semibold">Transactions</h2><p className="mt-1 text-xs text-[#8b9487]">Recent activity in this {period}{selectedDatePoints.length > 0 ? ` · ${selectedDatePoints.map((point) => point.label).join(", ")}` : ""}</p></div><div className="flex flex-wrap gap-2"><Input aria-label="Search transactions" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search merchant or name" className="h-10 w-52 rounded-xl border border-[#e1e5dc] bg-white px-3 text-xs"/><select aria-label="Filter by source" value={source} onChange={(event) => setSource(event.target.value)} className="rounded-xl border border-[#e1e5dc] bg-white px-3 text-xs"><option value="all">All sources</option><option value="manual">Manual</option><option value="plaid">Synced</option></select>{(selectedCategory || selectedPoints.size > 0) && <button type="button" onClick={() => { setSelectedCategory(null); setSelectedPoints(new Set()); }} className="text-xs font-semibold text-[#55745b]">Clear filters</button>}</div></div>
                            <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left"><thead><tr className="border-b border-[#edf0e9] text-[10px] font-semibold uppercase tracking-[0.12em] text-[#969e91]"><th className="pb-3 pl-3">Merchant</th><th className="pb-3">Category</th><th className="pb-3">Date</th><th className="pb-3 text-right">Amount</th><th className="w-8 pb-3" /></tr></thead><tbody>{visibleTransactions.map((transaction) => { const category = categoryForValue(transaction.category, categories); const id = transaction.id ?? `${transaction.date}-${transaction.name}`; const categoryId = category?.id ?? (categoryName(transaction.category, categories) === "Unsorted" ? "unsorted" : transaction.category ?? "unsorted"); const categoryColor = category?.color ?? fallbackCategoryColor(categoryId, 0); return <tr key={id} className="border-b border-[#f0f2ed] last:border-0"><td className="py-3 pl-3"><button type="button" onClick={() => setDetailsId((value) => value === id ? null : id)} className="text-left"><span className="block max-w-64 truncate text-xs font-semibold">{transaction.merchantName || transaction.name}</span><span className="block max-w-64 truncate text-[10px] text-[#969e91]">{transaction.name}</span></button>{detailsId === id && <p className="mt-1 max-w-sm text-[10px] leading-4 text-[#818a7e]">{transaction.description || "No description"} · {transaction.origin === "plaid" ? "Synced" : "Manual"}</p>}</td><td className="py-3"><span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium" style={{ backgroundColor: `${categoryColor}20`, color: categoryColor }}><i className="size-1.5 rounded-full" style={{ backgroundColor: categoryColor }} />{categoryName(transaction.category, categories)}</span></td><td className="py-3 text-xs text-[#7d877a]">{localDate(transaction.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</td><td className={`py-3 text-right text-xs font-semibold tabular-nums ${transaction.amount < 0 ? "text-[#557d5c]" : ""}`}>{money(transaction.amount)}</td><td className="py-3 text-right"><button type="button" onClick={() => setDetailsId((value) => value === id ? null : id)} aria-label="Inspect transaction" className="rounded-md px-2 text-[#9ba296] hover:bg-[#f0f3ee]">···</button></td></tr>; })}</tbody></table></div>
                            {filteredTransactions.length === 0 && <div className="py-10 text-center"><p className="text-sm font-semibold">No matching transactions</p><p className="mt-1 text-xs text-[#8c9588]">Try changing the timeframe or clearing a filter.</p></div>}
                            {filteredTransactions.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0e9] pt-4"><p className="text-xs text-[#879083]">Showing {(currentTransactionPage - 1) * pageSize + 1}–{Math.min(currentTransactionPage * pageSize, filteredTransactions.length)} of {filteredTransactions.length}</p><div className="flex items-center gap-2"><label className="flex items-center gap-2 text-xs text-[#879083]">Rows<select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setTransactionPage(1); }} className="rounded-lg border border-[#e1e5dc] bg-white px-2 py-1.5 text-xs"><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option></select></label><Button type="button" variant="outline" size="sm" disabled={currentTransactionPage <= 1} onClick={() => setTransactionPage((page) => Math.max(1, page - 1))}>Previous</Button><span className="text-xs tabular-nums text-[#879083]">{currentTransactionPage} / {transactionPageCount}</span><Button type="button" variant="outline" size="sm" disabled={currentTransactionPage >= transactionPageCount} onClick={() => setTransactionPage((page) => Math.min(transactionPageCount, page + 1))}>Next</Button></div></div>}
                            {transactions.length >= 1000 && <p className="mt-4 text-center text-[10px] text-[#a0a69c]">Trends use your 1,000 most recent transactions.</p>}
                        </SectionCard>;
                    })}
                    {visibleSections.length === 0 && <SectionCard className="text-center text-sm text-[#879083]">Choose a section in Customize to start building your dashboard.</SectionCard>}
                </>}
                <footer className="px-1 text-[10px] text-[#9aa196]">All figures reflect available transaction data.</footer>
            </main>
        </div>
    );
}
