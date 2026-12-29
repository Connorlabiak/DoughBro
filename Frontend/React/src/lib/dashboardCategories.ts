import type { Category } from "@/types/api";

function normalized(value: string | null | undefined) {
    return value?.trim().toLowerCase() ?? "";
}

export function categoryForValue(value: string | null | undefined, categories: Category[]) {
    const key = normalized(value);
    if (!key || key === "unsorted" || key === "uncategorized") return undefined;
    return categories.find((category) => normalized(category.id) === key || normalized(category.name) === key);
}

export function isUnsortedCategory(value: string | null | undefined, categories: Category[]) {
    const key = normalized(value);
    const name = normalized(categoryForValue(value, categories)?.name);
    return !key || key === "unsorted" || key === "uncategorized" || name === "unsorted" || name === "uncategorized";
}

export function isHiddenCategory(value: string | null | undefined, categories: Category[]) {
    return normalized(value) === "hidden" || normalized(categoryForValue(value, categories)?.name) === "hidden";
}

export function categoryName(value: string | null | undefined, categories: Category[]) {
    if (isUnsortedCategory(value, categories)) return "Unsorted";
    return categoryForValue(value, categories)?.name ?? (value ?? "").replace(/[-_]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function transactionCategoryId(value: string | null | undefined, categories: Category[]) {
    return categoryForValue(value, categories)?.id ?? (isUnsortedCategory(value, categories) ? "unsorted" : value ?? "unsorted");
}

export function isIncludedCategory(value: string | null | undefined, categories: Category[], excluded: Set<string>) {
    return !isUnsortedCategory(value, categories) && !isHiddenCategory(value, categories) && !excluded.has(transactionCategoryId(value, categories));
}
