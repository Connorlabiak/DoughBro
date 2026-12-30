type TotalCardProps = {
    heading: string;
    amount: string;
    detail: string;
};

export default function TotalCard({ heading, amount, detail }: TotalCardProps) {
    return <section className="h-full min-h-36 rounded-[1.35rem] border border-[#e7e9e1] bg-[#31483a] p-4 text-white shadow-[0_8px_30px_-24px_rgba(34,46,35,.3)] sm:p-5">
        <p className="text-sm font-medium text-white/70">{heading}</p>
        <p className="mt-1 text-3xl font-semibold tracking-tight">{amount}</p>
        <p className="mt-2 text-xs text-white/70">{detail}</p>
    </section>;
}
