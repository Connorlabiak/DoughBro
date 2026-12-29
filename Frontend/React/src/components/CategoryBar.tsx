import { useEffect, useRef, useState } from "react";
import { isHiddenCategory, isUnsortedCategory } from "@/lib/dashboardCategories";
import type { Category } from "@/types/api";

type Props = {
    categories: Category[];
    excludedIds: Set<string>;
    onChange: (ids: Set<string>) => void;
};

function pastelColor(hex: string) {
    const value = hex.replace("#", "");
    if (!/^[0-9a-f]{6}$/i.test(value)) return "#f0f2ed";
    const channels = [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16));
    return `rgb(${channels.map((channel) => Math.round(channel * 0.18 + 255 * 0.82)).join(", ")})`;
}

function textColor(hex: string) {
    const value = hex.replace("#", "");
    if (!/^[0-9a-f]{6}$/i.test(value)) return "#26332b";
    const [red, green, blue] = [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16));
    return red * 0.299 + green * 0.587 + blue * 0.114 > 155 ? "#26332b" : "#ffffff";
}

export default function CategoryBar({ categories, excludedIds, onChange }: Props) {
    const visible = categories.filter((category) => !isHiddenCategory(category.id, categories) && !isUnsortedCategory(category.id, categories));
    const trackRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{ pointerId: number; x: number; scrollLeft: number } | null>(null);
    const draggedRef = useRef(false);
    const [overflows, setOverflows] = useState(false);

    useEffect(() => {
        const track = trackRef.current;
        if (!track) return;
        const update = () => setOverflows(track.scrollWidth > track.clientWidth + 1);
        update();
        const observer = new ResizeObserver(update);
        observer.observe(track);
        return () => observer.disconnect();
    }, [visible.length]);

    const toggle = (id: string) => {
        const next = new Set(excludedIds);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        onChange(next);
    };

    return <div className="flex min-w-0 gap-3 rounded-xl border border-[#e3e7df] bg-white p-3">
        <div className="flex w-28 shrink-0 flex-col justify-center gap-2 border-r border-[#edf0e9] pr-3">
            <button type="button" onClick={() => onChange(new Set())} className="rounded-lg bg-[#31483a] px-2 py-2.5 text-[10px] font-semibold text-white">Enable all</button>
            <button type="button" onClick={() => onChange(new Set(visible.map((category) => category.id)))} className="rounded-lg border border-[#e1e5dc] px-2 py-2.5 text-[10px] font-semibold text-[#657063] hover:bg-[#f2f4ef]">Disable all</button>
        </div>
        <div className="relative min-w-0 flex-1">
            <div ref={trackRef} aria-label="Category inclusion controls. Drag to scroll horizontally."
                className="w-full cursor-grab select-none overflow-x-auto overscroll-x-contain active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                onPointerDown={(event) => {
                    if (event.pointerType !== "mouse" || event.button !== 0 || !trackRef.current) return;
                    draggedRef.current = false;
                    dragRef.current = { pointerId: event.pointerId, x: event.clientX, scrollLeft: trackRef.current.scrollLeft };
                }}
                onPointerMove={(event) => {
                    const drag = dragRef.current;
                    if (!drag || drag.pointerId !== event.pointerId || !trackRef.current) return;
                    const distance = event.clientX - drag.x;
                    if (Math.abs(distance) > 4) {
                        draggedRef.current = true;
                        if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
                    }
                    trackRef.current.scrollLeft = drag.scrollLeft - distance;
                }}
                onPointerUp={(event) => {
                    if (dragRef.current?.pointerId !== event.pointerId) return;
                    dragRef.current = null;
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                }}
                onPointerCancel={() => { dragRef.current = null; }}
                onClickCapture={(event) => {
                    if (draggedRef.current) { event.preventDefault(); event.stopPropagation(); draggedRef.current = false; }
                }}>
                <div className="flex w-max gap-2 py-1">{visible.slice(0, 16).map((category) => {
                    const included = !excludedIds.has(category.id);
                    return <button key={category.id} type="button" aria-pressed={included} onClick={() => toggle(category.id)}
                        className={`flex h-[4.5rem] w-32 shrink-0 items-center gap-3 rounded-xl border px-3 text-left transition ${included ? "shadow-sm" : "opacity-80"}`}
                        style={{ backgroundColor: included ? category.color : pastelColor(category.color), borderColor: included ? category.color : `${category.color}70` }}>
                        <i className={`size-3 shrink-0 rounded-full ${included ? "ring-2 ring-white/80" : ""}`} style={{ backgroundColor: included ? "#ffffff" : category.color }} />
                        <span className="truncate text-xs font-semibold" style={{ color: included ? textColor(category.color) : "#39473d" }}>{category.name}</span>
                    </button>;
                })}</div>
            </div>
            {overflows && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-white via-white/90 to-transparent" />}
        </div>
    </div>;
}
