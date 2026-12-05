import { useEffect, useState } from 'react';

// يحفظ بالذاكرة (للتنقل بين التبويبات) وبـ localStorage (حتى بعد refresh).
// forced: قيمة تتغلب على المحفوظ (مثلاً كود جاي من المترجم).
const memory = new Map<string, unknown>();

export function usePersistedState<T>(key: string, initial: T, forced?: T) {
    const [value, setValue] = useState<T>(() => {
        if (forced !== undefined) return forced;
        if (memory.has(key)) return memory.get(key) as T;
        try {
            const raw = localStorage.getItem(`codet:${key}`);
            if (raw !== null) {
                const parsed = JSON.parse(raw) as T;
                memory.set(key, parsed);
                return parsed;
            }
        } catch {
            /* localStorage مو متاح أو القيمة تالفة */
        }
        return initial;
    });

    useEffect(() => {
        memory.set(key, value);
        try {
            localStorage.setItem(`codet:${key}`, JSON.stringify(value));
        } catch {
            /* ممتلئ أو ممنوع */
        }
    }, [key, value]);

    return [value, setValue] as const;
}