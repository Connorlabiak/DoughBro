import { useEffect, useMemo, useRef, useState } from "react";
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
type RangeUnit = Period | "day";
type ChartMode = "daily" | "cumulative";
type SortMode = "spend" | "change" | "alphabetical";
type ChartPoint = { key: string; label: string; amount: number; cumulative: number; date: Date };
type CategorySummary = { id: string; name: string; amount: number; average: number; share: number; delta: number; color: string };

const PERIODS: Period[] = ["week", "month", "year"];
const COLOR_SET = ["#59745b", "#d4a64b", "#7297aa", "#bd7558", "#8175a6", "#7c9d82", "#b8758b", "#a18d61"];

function localDate(value: string) {
    const [year, month, day] = value.slice(0, 10).split("-").map(Number);
    return new Date(year, month - 1, day);
}

function dateInputValue(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function subtractRange(date: Date, amount: number, unit: RangeUnit) {
    const result = new Date(date);
    if (unit === "day") result.setDate(result.getDate() - amount);
    if (unit === "week") result.setDate(result.getDate() - amount * 7);
    if (unit === "month") result.setMonth(result.getMonth() - amount);
    if (unit === "year") result.setFullYear(result.getFullYear() - amount);
    return result;
}

function addRange(date: Date, amount: number, unit: RangeUnit) {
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

function divisionCount(start: Date, end: Date, size: number, unit: RangeUnit) {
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

function durationLabel(start: Date, end: Date) {
    let years = end.getFullYear() - start.getFullYear();
    let months = end.getMonth() - start.getMonth();
    let days = end.getDate() - start.getDate();
    if (days < 0) { months -= 1; days += new Date(end.getFullYear(), end.getMonth(), 0).getDate(); }
    if (months < 0) { years -= 1; months += 12; }
    const parts = [years ? `${years} ${years === 1 ? "year" : "years"}` : "", months ? `${months} ${months === 1 ? "month" : "months"}` : "", days ? `${days} ${days === 1 ? "day" : "days"}` : ""].filter(Boolean);
    return parts.join(", ");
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

function isWithin(date: Date, start: Date, end: Date) {
    return date >= start && date < end;
}

function money(value: number, compact = false) {
    return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: compact && Math.abs(value) >= 1000 ? 0 : 2,
        notation: compact && Math.abs(value) >= 10000 ? "compact" : "standard",
    }).format(Math.abs(value));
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

function transactionCategoryId(value: string | null | undefined, categories: Category[]) {
    const matched = categoryForValue(value, categories);
    return matched?.id ?? (categoryName(value, categories) === "Unsorted" ? "unsorted" : value ?? "unsorted");
}

function fallbackCategoryColor(value: string, index: number) {
    if (value === "unsorted" || value === "uncategorized") return "#849187";
    const hash = [...value].reduce((total, character) => total + character.charCodeAt(0), 0);
    return COLOR_SET[hash % COLOR_SET.length] ?? COLOR_SET[index % COLOR_SET.length];
}

function pastelColor(hex: string) {
    const value = hex.replace("#", "");
    if (!/^[0-9a-f]{6}$/i.test(value)) return "#f0f2ed";
    const channels = [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16));
    return `rgb(${channels.map((channel) => Math.round(channel * 0.18 + 255 * 0.82)).join(", ")})`;
}

function categoryTextColor(hex: string) {
    const value = hex.replace("#", "");
    if (!/^[0-9a-f]{6}$/i.test(value)) return "#26332b";
    const [red, green, blue] = [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16));
    return (red * 0.299 + green * 0.587 + blue * 0.114) > 155 ? "#26332b" : "#ffffff";
}

function periodTransactions(transactions: Transaction[], start: Date, period: Period, excludedCategoryIds: Set<string>, categories: Category[]) {
    const end = periodEnd(start, period);
    return transactions.filter((transaction) => isWithin(localDate(transaction.date), start, end) && !excludedCategoryIds.has(transactionCategoryId(transaction.category, categories)));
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
        const firstMonday = new Date(start.getFullYear(), start.getMonth(), start.getDate() - ((start.getDay() + 6) % 7));
        for (let week = new Date(firstMonday); week < end; week.setDate(week.getDate() + 7)) slotStarts.push(new Date(week));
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
            : period === "week" ? slot.toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" })
                : `Week of ${slot.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`;
        points.push({ key: slot.toISOString(), label, amount, cumulative, date: slot });
    }
    return points;
}

function pointEnd(point: ChartPoint, period: Period) {
    if (period === "year") return new Date(point.date.getFullYear(), point.date.getMonth() + 1, 1);
    return new Date(point.date.getFullYear(), point.date.getMonth(), point.date.getDate() + (period === "month" ? 7 : 1));
}

function transactionsForPointIndexes(transactions: Transaction[], start: Date, period: Period, indexes: number[]) {
    if (indexes.length === 0) return transactions;
    const points = buildPoints(transactions, start, period);
    const selectedRanges = indexes.flatMap((index) => {
        const point = points[index];
        return point ? [{ start: point.date, end: pointEnd(point, period) }] : [];
    });
    return transactions.filter((transaction) => selectedRanges.some((range) => isWithin(localDate(transaction.date), range.start, range.end)));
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
    const [period, setPeriod] = useState<Period>("month");
    const [rangeUnit, setRangeUnit] = useState<RangeUnit>("month");
    const [rangeCount, setRangeCount] = useState(12);
    const [rangeCountDraft, setRangeCountDraft] = useState("12");
    const [customRange, setCustomRange] = useState(false);
    const [showRangeOptions, setShowRangeOptions] = useState(false);
    const [rangeMode, setRangeMode] = useState<"relative" | "dates">("relative");
    const [divisionUnit, setDivisionUnit] = useState<RangeUnit>("month");
    const [endDate, setEndDate] = useState(() => dateInputValue(new Date()));
    const [startDate, setStartDate] = useState(() => dateInputValue(subtractRange(new Date(), 12, "month")));
    const [activePreset, setActivePreset] = useState<string | null>("1Y");
    const [averageWindow, setAverageWindow] = useState(3);
    const [averageDivisionUnit, setAverageDivisionUnit] = useState<RangeUnit>("month");
    const [averageDivisionSize, setAverageDivisionSize] = useState(1);
    const [showAverageOptions, setShowAverageOptions] = useState(false);
    const [averageDivisionSizeDraft, setAverageDivisionSizeDraft] = useState("1");
    const rangeMenuAreaRef = useRef<HTMLDivElement>(null);
    const averageMenuAreaRef = useRef<HTMLDivElement>(null);
    const [chartMode, setChartMode] = useState<ChartMode>("daily");
    const [sortMode, setSortMode] = useState<SortMode>("spend");
    const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
    const [excludedCategoryIds, setExcludedCategoryIds] = useState<Set<string>>(() => new Set());
    const categoryTrackRef = useRef<HTMLDivElement>(null);
    const categoryDragRef = useRef<{ pointerId: number; startX: number; startScrollLeft: number } | null>(null);
    const categoryDraggedRef = useRef(false);
    const [categoryTrackOverflows, setCategoryTrackOverflows] = useState(false);
    const [selectedPoints, setSelectedPoints] = useState<Set<string>>(() => new Set());
    const [transactionPage, setTransactionPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [query, setQuery] = useState("");
    const [source, setSource] = useState("all");
    const [detailsId, setDetailsId] = useState<string | null>(null);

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
        const track = categoryTrackRef.current;
        if (!track) return;
        const updateOverflow = () => setCategoryTrackOverflows(track.scrollWidth > track.clientWidth + 1);
        updateOverflow();
        const observer = new ResizeObserver(updateOverflow);
        observer.observe(track);
        return () => observer.disconnect();
    }, [categories.length]);

    useEffect(() => {
        const closeOnOutsidePointer = (event: PointerEvent) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (rangeMenuAreaRef.current && !rangeMenuAreaRef.current.contains(target)) setShowRangeOptions(false);
            if (averageMenuAreaRef.current && !averageMenuAreaRef.current.contains(target)) setShowAverageOptions(false);
        };
        document.addEventListener("pointerdown", closeOnOutsidePointer);
        return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
    }, []);

    const start = useMemo(() => localDate(startDate), [startDate]);
    const end = useMemo(() => { const date = localDate(endDate); date.setDate(date.getDate() + 1); return date; }, [endDate]);
    const firstTransactionDate = useMemo(() => transactions.length ? Math.min(...transactions.map((transaction) => localDate(transaction.date).getTime())) : Number.POSITIVE_INFINITY, [transactions]);
    const periodItems = useMemo(() => transactions.filter((transaction) => isWithin(localDate(transaction.date), start, end) && !excludedCategoryIds.has(transactionCategoryId(transaction.category, categories))), [transactions, start, end, excludedCategoryIds, categories]);
    const basePoints = useMemo(() => buildPoints(periodItems, start, period), [periodItems, start, period]);
    const selectedDatePoints = basePoints.filter((point) => selectedPoints.has(point.key));
    const selectedPointIndexes = selectedDatePoints.map((point) => basePoints.findIndex((basePoint) => basePoint.key === point.key));
    const analyticsTransactions = useMemo(() => transactionsForPointIndexes(periodItems, start, period, selectedPointIndexes), [periodItems, start, period, selectedPoints]);
    const points = useMemo(() => buildPoints(analyticsTransactions, start, period), [analyticsTransactions, start, period]);
    const currentTotal = spendTotal(analyticsTransactions);
    const averageDivisionCount = divisionCount(start, localDate(endDate), averageDivisionSize, averageDivisionUnit);
    const averagePerDivision = currentTotal / averageDivisionCount;
    const averageDivisionLabel = `Per ${averageDivisionSize === 1 ? "" : `${averageDivisionSize} `}${averageDivisionUnit}${averageDivisionSize === 1 ? "" : "s"}`;
    const pastTotals = useMemo(() => Array.from({ length: averageWindow }, (_, index) => {
        const priorStart = shiftPeriod(start, period, -(index + 1));
        return periodEnd(priorStart, period).getTime() > firstTransactionDate
            ? spendTotal(transactionsForPointIndexes(periodTransactions(transactions, priorStart, period, excludedCategoryIds, categories), priorStart, period, selectedPointIndexes))
            : null;
    }).filter((amount): amount is number => amount !== null), [transactions, start, period, averageWindow, firstTransactionDate, selectedPoints, excludedCategoryIds, categories]);
    const rollingAverage = pastTotals.length ? pastTotals.reduce((sum, amount) => sum + amount, 0) / pastTotals.length : 0;
    const longTotals = useMemo(() => Array.from({ length: 12 }, (_, index) => {
        const priorStart = shiftPeriod(start, period, -(index + 1));
        return periodEnd(priorStart, period).getTime() > firstTransactionDate
            ? spendTotal(transactionsForPointIndexes(periodTransactions(transactions, priorStart, period, excludedCategoryIds, categories), priorStart, period, selectedPointIndexes))
            : null;
    }).filter((amount): amount is number => amount !== null), [transactions, start, period, firstTransactionDate, selectedPoints, excludedCategoryIds, categories]);
    const yearAverage = longTotals.reduce((sum, amount) => sum + amount, 0) / (longTotals.length || 1);
    const averageDelta = currentTotal - rollingAverage;
    const annualDelta = currentTotal - yearAverage;
    const currentCategoryTotals = useMemo(() => {
        const totals = new Map<string, number>();
        for (const transaction of analyticsTransactions) {
            const matchedCategory = categoryForValue(transaction.category, categories);
            const categoryId = matchedCategory?.id ?? (categoryName(transaction.category, categories) === "Unsorted" ? "unsorted" : transaction.category ?? "unsorted");
            totals.set(categoryId, (totals.get(categoryId) ?? 0) + transaction.amount);
        }
        return totals;
    }, [analyticsTransactions, categories]);
    const categorySummaries = useMemo<CategorySummary[]>(() => {
        const ids = new Set([...categories.map((category) => category.id), ...currentCategoryTotals.keys()]);
        const summaries = [...ids].map((id, index) => {
            const category = categories.find((item) => item.id === id);
            const amount = currentCategoryTotals.get(id) ?? 0;
            const previous = Array.from({ length: averageWindow }, (_, periodIndex) => {
                const priorStart = shiftPeriod(start, period, -(periodIndex + 1));
                return periodEnd(priorStart, period).getTime() > firstTransactionDate
                    ? spendTotal(transactionsForPointIndexes(periodTransactions(transactions, priorStart, period, excludedCategoryIds, categories), priorStart, period, selectedPointIndexes).filter((item) => transactionCategoryId(item.category, categories) === id))
                    : null;
            }).filter((amount): amount is number => amount !== null);
            const average = previous.reduce((sum, value) => sum + value, 0) / (previous.length || 1);
            return { id, name: category?.name ?? categoryName(id, categories), amount, average, share: currentTotal ? amount / currentTotal * 100 : 0, delta: amount - average, color: category?.color ?? fallbackCategoryColor(id, index) };
        });
        if (sortMode === "alphabetical") return summaries.sort((a, b) => a.name.localeCompare(b.name));
        if (sortMode === "change") return summaries.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
        return summaries.sort((a, b) => b.amount - a.amount);
    }, [categories, currentCategoryTotals, transactions, start, period, averageWindow, currentTotal, sortMode, firstTransactionDate, selectedPoints, excludedCategoryIds]);
    const categoryScale = Math.max(1, ...categorySummaries.map((category) => Math.abs(category.amount)));

    const filteredTransactions = useMemo(() => analyticsTransactions.filter((transaction) => {
        const matchedCategory = categoryForValue(transaction.category, categories);
        const transactionCategoryId = matchedCategory?.id ?? (categoryName(transaction.category, categories) === "Unsorted" ? "unsorted" : transaction.category ?? "unsorted");
        const matchesCategory = !selectedCategory || transactionCategoryId === selectedCategory;
        const matchesSource = source === "all" || transaction.origin.toLowerCase() === source;
        const haystack = `${transaction.name} ${transaction.merchantName ?? ""} ${transaction.description ?? ""}`.toLowerCase();
        return matchesCategory && matchesSource && haystack.includes(query.toLowerCase());
    }).sort((a, b) => localDate(b.date).getTime() - localDate(a.date).getTime()), [analyticsTransactions, categories, selectedCategory, source, query]);
    const transactionPageCount = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
    const currentTransactionPage = Math.min(transactionPage, transactionPageCount);
    const visibleTransactions = filteredTransactions.slice((currentTransactionPage - 1) * pageSize, currentTransactionPage * pageSize);
    const togglePoint = (key: string) => setSelectedPoints((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
    });
    const toggleCategoryIncluded = (categoryId: string) => setExcludedCategoryIds((current) => {
        const next = new Set(current);
        if (next.has(categoryId)) next.delete(categoryId);
        else next.add(categoryId);
        return next;
    });
    useEffect(() => setTransactionPage(1), [query, source, selectedCategory, selectedPoints, period, startDate, endDate, excludedCategoryIds]);

    const irregularRange = customRange || rangeMode === "dates";
    const rangeLead = endDate !== dateInputValue(new Date()) ? `From ${start.toLocaleDateString()} to ${localDate(endDate).toLocaleDateString()}`
        : activePreset === "1Y" ? "Over the past year"
            : activePreset === "YTD" ? "Year to date"
            : activePreset === "MTD" ? "Month to date"
        : rangeUnit === "day" && rangeCount === 1 ? "Over the past day"
        : rangeUnit === "year" && rangeCount === 1 ? "Over the past year"
            : rangeUnit === "month" && rangeCount === 1 ? "Over the past month"
                : rangeUnit === "week" && rangeCount === 1 ? "Over the past week"
                    : `Over the past ${rangeCount} ${rangeUnit}${rangeCount === 1 ? "" : "s"}`;
    const spendingVerb = currentTotal < 0 ? "made" : "spent";
    const firstCardLead = irregularRange ? `You've ${spendingVerb}` : `${rangeLead}, you've ${spendingVerb}`;
    const applyPreset = (preset: string) => {
        const today = new Date();
        const endValue = dateInputValue(today);
        let nextStart = today;
        let count = 1;
        let unit: RangeUnit = "day";
        if (preset === "1W") { count = 1; unit = "week"; }
        if (preset === "1M") { count = 1; unit = "month"; }
        if (preset === "3M") { count = 3; unit = "month"; }
        if (preset === "1Y") { count = 12; unit = "month"; }
        if (preset === "YTD") { nextStart = new Date(today.getFullYear(), 0, 1); unit = "year"; count = today.getMonth() + 1; }
        if (preset === "MTD") { nextStart = new Date(today.getFullYear(), today.getMonth(), 1); unit = "month"; count = 1; }
        if (preset !== "YTD" && preset !== "MTD") nextStart = subtractRange(today, count, unit);
        setRangeUnit(unit); setRangeCount(count); setRangeCountDraft(String(count)); setStartDate(dateInputValue(nextStart)); setEndDate(endValue);
        setRangeMode("relative"); setCustomRange(false); setActivePreset(preset); setSelectedPoints(new Set());
    };
    const subperiodUnit = period === "year" ? "month" : period === "month" ? "week" : "day";
    const selectedRangeLabel = selectedPoints.size > 0 ? `${selectedPoints.size} selected ${subperiodUnit}${selectedPoints.size === 1 ? "" : "s"}` : period;
    const windowLabel = period === "week" ? "daily" : period === "month" ? "weekly" : "monthly";
    const chartMax = Math.max(1, ...points.map((point) => Math.abs(chartMode === "daily" ? point.amount : point.cumulative)), ...(chartMode === "cumulative" ? [Math.abs(rollingAverage)] : []));
    const chartCoordinates = points.map((point, index) => ({
        x: points.length === 1 ? 50 : index / (points.length - 1) * 100,
        y: 58 - (chartMode === "daily" ? point.amount : point.cumulative) / chartMax * 42,
    }));
    const chartPath = chartCoordinates.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
    const benchmarkY = 58 - (chartMode === "cumulative" ? rollingAverage : rollingAverage / Math.max(1, points.length)) / chartMax * 42;
    const sections = ["summary", "chart", "categories", "transactions"] as const;
    const logout = async () => signOut(auth);

    return (
        <div className="min-h-screen bg-[#f4f5f0] text-[#26332b]">
            <header className="border-b border-[#e5e8df] bg-[#f9faf6]">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
                    <a href="/dashboard" className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#31483a] text-lg font-bold text-white">d.</span><span className="text-sm font-bold tracking-[0.18em]">DOUGHBRO</span></a>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" className="rounded-xl border-[#dce2d7] bg-white" onClick={() => navigate("/transactions")}>Transactions</Button>
                        <Button variant="outline" className="rounded-xl border-[#dce2d7] bg-white" onClick={() => navigate("/categories")}>Categories</Button>
                        <Button variant="outline" className="rounded-xl border-[#dce2d7] bg-white" onClick={() => void logout()}>Log out</Button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-7xl space-y-6 px-5 py-8 sm:px-8 sm:py-10">
                <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
                    <div><h1 className="text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">Spending dashboard</h1><p className="mt-2 text-sm text-[#7b8479]">A clear view of where your money goes.</p></div>
                    <div ref={rangeMenuAreaRef} className="relative flex flex-col items-start gap-2">
                        <div className="flex items-center gap-0.5 rounded-full border border-[#e3e6dd] bg-white p-0.5 shadow-sm">
                            {["1D", "1W", "1M", "3M", "1Y", "YTD", "MTD"].map((preset) => (<button key={preset} type="button" onClick={() => applyPreset(preset)} className={`rounded-full px-2.5 py-3 text-sm font-semibold leading-none transition ${activePreset === preset ? "bg-[#31483a] text-white" : "text-[#748071] hover:bg-[#f2f4ef]" }`} > {preset} </button> ))}
                            <button type="button" aria-label="More date and grouping options" aria-expanded={showRangeOptions} onClick={() => setShowRangeOptions((open) => !open)} className={`grid size-6 place-items-center rounded-full transition ${showRangeOptions ? "bg-[#eef2eb] text-[#31483a]" : "text-[#748071] hover:bg-[#f2f4ef]" }`} >
                                <svg xmlns="http://w3.org" viewBox="0 0 24 24" fill="currentColor" className="size-4" > <circle cx="5" cy="12" r="2.5" /> <circle cx="12" cy="12" r="2.5" /> <circle cx="19" cy="12" r="2.5" /> </svg>
                            </button>
                        </div>

                        {showRangeOptions && <div className="absolute right-0 top-full z-50 mt-2 w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-[#e3e6dd] bg-white p-4 shadow-xl">
                            <p className="text-sm font-semibold">Customize time period</p>
                            <div className="mt-3 flex rounded-xl bg-[#f2f4ef] p-1"><button type="button" onClick={() => { setRangeMode("relative"); setCustomRange(true); setActivePreset(null); }} className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold ${rangeMode === "relative" ? "bg-white shadow-sm" : "text-[#7d877a]"}`}>Duration</button><button type="button" onClick={() => { setRangeMode("dates"); setCustomRange(true); setActivePreset(null); }} className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold ${rangeMode === "dates" ? "bg-white shadow-sm" : "text-[#7d877a]"}`}>Start and end date</button></div>
                            <div className="mt-4"><p className="mb-2 text-xs font-medium text-[#657063]">Subdivision Size</p><div className="grid grid-cols-4 rounded-xl border border-[#e3e6dd] bg-[#f7f8f4] p-1">{(["day", "week", "month", "year"] as RangeUnit[]).map((unit) => <button key={unit} type="button" aria-pressed={divisionUnit === unit} onClick={() => { setDivisionUnit(unit); setRangeUnit(unit); if (rangeMode === "relative") setStartDate(dateInputValue(subtractRange(localDate(endDate), rangeCount, unit))); setCustomRange(true); setActivePreset(null); }} className={`rounded-lg px-2 py-2 text-xs font-semibold capitalize ${divisionUnit === unit ? "bg-[#31483a] text-white shadow-sm" : "text-[#748071] hover:bg-white"}`}>{unit}</button>)}</div></div>
                            {rangeMode === "relative" ? <label className="mt-3 flex items-center justify-between gap-3 text-xs font-medium text-[#657063]">Time Period Size<input aria-label="Time period size in subdivisions" type="number" min="1" max="120" placeholder="1" value={rangeCountDraft} onChange={(event) => { const value = event.target.value; setRangeCountDraft(value); if (!value) return; const count = Number(value); if (!Number.isInteger(count) || count < 1 || count > 120) return; setRangeCount(count); setRangeUnit(divisionUnit); setStartDate(dateInputValue(subtractRange(localDate(endDate), count, divisionUnit))); setCustomRange(true); setActivePreset(null); setSelectedPoints(new Set()); }} onBlur={() => { if (!rangeCountDraft) setRangeCountDraft(String(rangeCount)); }} className="w-24 rounded-lg border border-[#e1e5dc] px-3 py-2 text-xs text-[#31483a]" /></label> : <div className="mt-3 grid grid-cols-2 gap-3"><label className="text-xs font-medium text-[#657063]">Start date<input aria-label="Start date" type="date" value={startDate} max={endDate} onChange={(event) => { setStartDate(event.target.value); setCustomRange(true); setActivePreset(null); setSelectedPoints(new Set()); }} className="mt-1 w-full rounded-lg border border-[#e1e5dc] px-2 py-2 text-xs text-[#31483a]" /></label><label className="text-xs font-medium text-[#657063]">End date<input aria-label="End date" type="date" value={endDate} min={startDate} max={dateInputValue(new Date())} onChange={(event) => { setEndDate(event.target.value); setCustomRange(true); setActivePreset(null); setSelectedPoints(new Set()); }} className="mt-1 w-full rounded-lg border border-[#e1e5dc] px-2 py-2 text-xs text-[#31483a]" /></label></div>}
                        </div>}
                    </div>
                </div>

                {error && <SectionCard><p role="alert" className="text-sm font-medium text-[#a6483c]">{error}</p></SectionCard>}
                {isLoading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="h-36 animate-pulse rounded-[1.35rem] bg-white" />)}</div> : <>
                    {sections.map((section) => {
                        if (section === "summary") return <div key={section} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                            <SectionCard className="h-36 bg-[#31483a] p-4 text-white sm:p-5"><p className="text-sm font-medium text-white/70">{selectedPoints.size ? `Net ${spendingVerb} · ${selectedRangeLabel}` : firstCardLead}</p><p className="mt-1 text-3xl font-semibold tracking-tight">{money(currentTotal)}</p><p className="mt-2 text-xs text-white/70">{irregularRange ? endDate !== dateInputValue(new Date()) ? `${rangeLead}, ${durationLabel(start, localDate(endDate))}` : `Since ${start.toLocaleDateString()}${durationLabel(start, localDate(endDate)) ? `, ${durationLabel(start, localDate(endDate))}` : ""}` : `(Since ${start.toLocaleDateString()})`}</p></SectionCard>
                            <SectionCard className="relative flex h-36 flex-col p-4 sm:p-5"><p className="text-sm font-medium text-[#879083]">On average, you've {currentTotal < 0 ? "made" : "spent"}</p><p className="mt-1 text-3xl font-semibold tracking-tight">{money(averagePerDivision)}</p><div className="mt-auto flex items-center justify-between gap-2 pt-2"><p className="text-base text-[#879083]">{averageDivisionLabel}</p><div ref={averageMenuAreaRef} className="relative flex items-center rounded-full border border-[#e3e6dd] bg-white p-0.5">{([{ unit: "day", label: "D" }, { unit: "week", label: "W" }, { unit: "month", label: "M" }, { unit: "year", label: "Y" }] as const).map(({ unit, label }) => <button key={unit} type="button" aria-label={`Average per ${unit}`} aria-pressed={averageDivisionUnit === unit && averageDivisionSize === 1} onClick={() => { setAverageDivisionUnit(unit); setAverageDivisionSize(1); setAverageDivisionSizeDraft("1"); }} className={`size-7 rounded-full text-[10px] font-semibold ${averageDivisionUnit === unit && averageDivisionSize === 1 ? "bg-[#31483a] text-white" : "text-[#748071] hover:bg-[#f2f4ef]"}`}>{label}</button>)}<button type="button" aria-label="Customize average division" aria-expanded={showAverageOptions} onClick={() => setShowAverageOptions((open) => !open)} className={`grid size-7 place-items-center rounded-full ${showAverageOptions ? "bg-[#eef2eb] text-[#31483a]" : "text-[#748071] hover:bg-[#f2f4ef]"}`}><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="size-4"><circle cx="5" cy="12" r="2.5"/><circle cx="12" cy="12" r="2.5"/><circle cx="19" cy="12" r="2.5"/></svg></button>{showAverageOptions && <div className="absolute bottom-full right-0 z-50 mb-2 w-60 rounded-2xl border border-[#e3e6dd] bg-white p-4 text-[#26332b] shadow-xl"><p className="text-sm font-semibold">Custom average division</p><p className="mt-1 text-xs text-[#879083]">Average spending per this amount of time</p><label className="mt-3 flex items-center justify-between gap-2 text-xs font-medium text-[#657063]">Division size<input aria-label="Average division size" type="number" min="1" max="120" placeholder="1" value={averageDivisionSizeDraft} onChange={(event) => { const value = event.target.value; setAverageDivisionSizeDraft(value); if (!value) return; const size = Number(value); if (Number.isInteger(size) && size >= 1 && size <= 120) setAverageDivisionSize(size); }} onBlur={() => { if (!averageDivisionSizeDraft) setAverageDivisionSizeDraft(String(averageDivisionSize)); }} className="w-20 rounded-lg border border-[#e1e5dc] px-3 py-2 text-xs text-[#31483a]"/></label><div className="mt-2 grid grid-cols-4 rounded-xl bg-[#f2f4ef] p-1">{([{ unit: "day", label: "Day" }, { unit: "week", label: "Week" }, { unit: "month", label: "Month" }, { unit: "year", label: "Year" }] as const).map(({ unit, label }) => <button key={unit} type="button" aria-pressed={averageDivisionUnit === unit} onClick={() => setAverageDivisionUnit(unit)} className={`rounded-lg px-1 py-2 text-[10px] font-semibold ${averageDivisionUnit === unit ? "bg-white text-[#31483a] shadow-sm" : "text-[#748071]"}`}>{label}</button>)}</div></div>}</div></div></SectionCard>
                            <SectionCard><p className="text-xs font-medium text-[#879083]">Change vs. {averageWindow}-{period} avg{selectedPoints.size ? ` · ${selectedRangeLabel}` : ""}WIP</p><p className={`mt-3 text-3xl font-semibold tracking-tight ${averageDelta > 0 ? "text-[#b56a52]" : "text-[#557d5c]"}`}>{averageDelta > 0 ? "+" : ""}{money(averageDelta)}</p><p className="mt-2 text-xs text-[#879083]">{rollingAverage ? `${averageDelta > 0 ? "+" : ""}${(averageDelta / Math.abs(rollingAverage) * 100).toFixed(1)}%` : "No previous period data"} vs. average net spend</p></SectionCard>
                            <SectionCard><p className="text-xs font-medium text-[#879083]">Change vs. 12-{period} avg{selectedPoints.size ? ` · ${selectedRangeLabel}` : ""} WIP </p><p className={`mt-3 text-3xl font-semibold tracking-tight ${annualDelta > 0 ? "text-[#b56a52]" : "text-[#557d5c]"}`}>{annualDelta > 0 ? "+" : ""}{money(annualDelta)}</p><p className="mt-2 text-xs text-[#879083]">{yearAverage ? `${annualDelta > 0 ? "+" : ""}${(annualDelta / Math.abs(yearAverage) * 100).toFixed(1)}%` : "No history yet"} vs. average net spend{longTotals.length < 12 ? ` · ${longTotals.length} available` : ""}</p></SectionCard>
                        </div><div className="flex min-w-0 gap-3 rounded-xl border border-[#e3e7df] bg-white p-3"><div className="flex w-28 shrink-0 flex-col justify-center gap-2 border-r border-[#edf0e9] pr-3"><button type="button" onClick={() => setExcludedCategoryIds(new Set())} className="rounded-lg bg-[#31483a] px-2 py-2.5 text-[10px] font-semibold text-white">Enable all</button><button type="button" onClick={() => setExcludedCategoryIds(new Set(categories.map((category) => category.id)))} className="rounded-lg border border-[#e1e5dc] px-2 py-2.5 text-[10px] font-semibold text-[#657063] hover:bg-[#f2f4ef]">Disable all</button></div><div className="relative min-w-0 flex-1"><div ref={categoryTrackRef} aria-label="Category inclusion controls. Drag to scroll horizontally." className="w-full cursor-grab select-none overflow-x-auto overscroll-x-contain active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={(event) => { if (event.pointerType !== "mouse" || event.button !== 0 || !categoryTrackRef.current) return; categoryDraggedRef.current = false; categoryDragRef.current = { pointerId: event.pointerId, startX: event.clientX, startScrollLeft: categoryTrackRef.current.scrollLeft }; }} onPointerMove={(event) => { const drag = categoryDragRef.current; if (!drag || drag.pointerId !== event.pointerId || !categoryTrackRef.current) return; const distance = event.clientX - drag.startX; if (Math.abs(distance) > 4) { categoryDraggedRef.current = true; if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId); } categoryTrackRef.current.scrollLeft = drag.startScrollLeft - distance; }} onPointerUp={(event) => { if (categoryDragRef.current?.pointerId === event.pointerId) { categoryDragRef.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); } }} onPointerCancel={() => { categoryDragRef.current = null; }} onClickCapture={(event) => { if (categoryDraggedRef.current) { event.preventDefault(); event.stopPropagation(); categoryDraggedRef.current = false; } }}><div className="flex w-max gap-2 py-1">{categories.slice(0, 16).map((category) => { const included = !excludedCategoryIds.has(category.id); return <button key={category.id} type="button" aria-pressed={included} onClick={() => toggleCategoryIncluded(category.id)} className={`flex h-[4.5rem] w-32 shrink-0 items-center gap-3 rounded-xl border px-3 text-left transition ${included ? "shadow-sm" : "opacity-80"}`} style={{ backgroundColor: included ? category.color : pastelColor(category.color), borderColor: included ? category.color : `${category.color}70` }}><i className={`size-3 shrink-0 rounded-full ${included ? "ring-2 ring-white/80" : ""}`} style={{ backgroundColor: included ? "#ffffff" : category.color }} /><span className="truncate text-xs font-semibold" style={{ color: included ? categoryTextColor(category.color) : "#39473d" }}>{category.name}</span></button>; })}</div></div>{categoryTrackOverflows && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-white via-white/90 to-transparent" />}</div></div></div>;
                        if (section === "chart") return <SectionCard key={section}>
                            <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8a9486]">Spending rhythm · {period}</p><h2 className="mt-1 text-lg font-semibold">{period === "week" ? "Daily net spending" : period === "month" ? "Weekly net spending" : "Monthly net spending"}</h2></div><div className="flex rounded-lg bg-[#f2f4ef] p-1"><button type="button" onClick={() => setChartMode("daily")} className={`rounded-md px-3 py-2 text-xs font-semibold ${chartMode === "daily" ? "bg-white shadow-sm" : "text-[#828a7f]"}`}>By {windowLabel}</button><button type="button" onClick={() => setChartMode("cumulative")} className={`rounded-md px-3 py-2 text-xs font-semibold ${chartMode === "cumulative" ? "bg-white shadow-sm" : "text-[#828a7f]"}`}>Cumulative {period}</button></div></div>
                            {points.every((point) => point.amount === 0) ? <div className="grid min-h-56 place-items-center rounded-xl bg-[#f7f8f4] text-center"><div><p className="text-sm font-semibold">No spending in this {period} yet</p><p className="mt-1 text-xs text-[#90988c]">Once transactions arrive, you’ll see your spending rhythm here.</p></div></div> : <div className="overflow-x-auto rounded-xl bg-[#f8f9f6] p-3 sm:p-5"><div className="relative h-56 min-w-[900px] sm:h-64"><div className="absolute inset-0 flex flex-col justify-between pb-7 pt-2 text-[10px] text-[#9ba296]">{[1, 0, -1].map((part) => <div key={part} className="relative border-t border-dashed border-[#e1e5dc] pl-1">{money(chartMax * part, true)}</div>)}</div><svg role="img" aria-label={`${chartMode === "daily" ? "Net spending" : "Cumulative net spending"} by ${period === "week" ? "day" : period === "month" ? "week" : "month"}`} viewBox="0 0 100 108" preserveAspectRatio="none" className="absolute inset-x-8 top-2 h-[calc(100%-2rem)] w-[calc(100%-4rem)] overflow-visible">
                                <line x1="0" x2="100" y1="58" y2="58" stroke="#dfe4db" strokeWidth=".8" />
                                {chartMode === "cumulative" && <line x1="0" x2="100" y1={benchmarkY} y2={benchmarkY} stroke="#d4a64b" strokeWidth=".8" strokeDasharray="2 2" />}
                                {chartMode === "daily" ? points.map((point, index) => { const width = 70 / points.length; const x = points.length === 1 ? 15 : index / points.length * 100 + (100 / points.length - width) / 2; const value = point.amount; const height = Math.abs(value) / chartMax * 42; const y = value < 0 ? 58 : 58 - height; const selected = selectedPoints.has(point.key); return <g key={point.key} role="button" tabIndex={0} aria-label={`${point.label}, ${money(value)}. ${selected ? "Deselect" : "Select"} to filter transactions`} onClick={() => togglePoint(point.key)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); togglePoint(point.key); } }} className="cursor-pointer focus:outline-none"><rect x={x} y={16} width={width} height={84} fill="transparent" /><rect x={x} y={y} width={width} height={height} rx="1.3" fill={selected ? "#d4a64b" : value < 0 ? "#bd7558" : "#66806a"} opacity={selected ? 1 : .82} /></g>; }) : <><path d={`${chartPath} L 100 58 L 0 58 Z`} fill="#6e8a70" fillOpacity=".12" /><path d={chartPath} fill="none" stroke="#55745b" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />{points.map((point, index) => { const coordinate = chartCoordinates[index]; const selected = selectedPoints.has(point.key); return <circle key={point.key} role="button" tabIndex={0} aria-label={`${point.label}, ${money(point.cumulative)} cumulative. ${selected ? "Deselect" : "Select"} to filter transactions`} cx={coordinate.x} cy={coordinate.y} r={selected ? 2.5 : 1.5} fill={selected ? "#d4a64b" : "#55745b"} stroke="white" strokeWidth=".6" className="cursor-pointer focus:outline-none" onClick={() => togglePoint(point.key)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); togglePoint(point.key); } }} />; })}</>}
                            </svg><div className="absolute inset-x-8 bottom-0 h-5 text-[10px] text-[#657063]">{points.map((point, index) => { const position = chartMode === "daily" ? (index + 0.5) / points.length * 100 : points.length === 1 ? 50 : index / (points.length - 1) * 100; return <button key={point.key} type="button" aria-pressed={selectedPoints.has(point.key)} onClick={() => togglePoint(point.key)} style={{ left: `${position}%`, transform: "translateX(-50%)" }} className="absolute max-w-none whitespace-nowrap font-medium hover:text-[#31483a]">{point.label}</button>; })}</div></div><div className="mt-3 flex min-w-[900px] items-center justify-between text-[10px] text-[#879083]"><span>{selectedPoints.size > 0 ? `Showing ${selectedPoints.size} selected ${period === "year" ? "months" : period === "month" ? "weeks" : "days"} across the dashboard` : chartMode === "cumulative" ? `Dashed line: average per ${period}` : `Select one or more ${period === "year" ? "months" : period === "month" ? "weeks" : "days"} to filter transactions`}</span>{selectedPoints.size > 0 && <button type="button" onClick={() => setSelectedPoints(new Set())} className="font-semibold text-[#55745b]">Clear selection ({selectedPoints.size})</button>}</div></div>}
                        </SectionCard>;
                        if (section === "categories") return <SectionCard key={section}>
                            <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8a9486]">Where it goes · {selectedPoints.size ? selectedRangeLabel : period}</p><h2 className="mt-1 text-lg font-semibold">Category breakdown</h2><p className="mt-1 text-xs text-[#8b9487]">{selectedPoints.size ? `${selectedRangeLabel} net spend within this ${period}` : `Current ${period} net spend`} vs. matching subperiods in the previous {averageWindow} {period}{averageWindow === 1 ? "" : "s"}.</p></div><select aria-label="Sort categories" value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)} className="rounded-xl border border-[#e1e5dc] bg-white px-3 py-2 text-xs"><option value="spend">Highest spend</option><option value="change">Largest change</option><option value="alphabetical">Alphabetical</option></select></div>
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
                </>}
                <footer className="px-1 text-[10px] text-[#9aa196]">All figures reflect available transaction data.</footer>
            </main>
        </div>
    );
}
