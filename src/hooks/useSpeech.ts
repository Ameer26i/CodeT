import { useEffect, useRef, useState } from 'react';

interface SpeechEvent {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRec {
    lang: string;
    interimResults: boolean;
    continuous: boolean;
    onresult: ((e: SpeechEvent) => void) | null;
    onend: (() => void) | null;
    onerror: (() => void) | null;
    start: () => void;
    stop: () => void;
}

type SpeechCtor = new () => SpeechRec;

const Ctor: SpeechCtor | undefined =
    typeof window === 'undefined'
        ? undefined
        : (
            window as unknown as {
                SpeechRecognition?: SpeechCtor;
                webkitSpeechRecognition?: SpeechCtor;
            }
        ).SpeechRecognition ??
        (window as unknown as { webkitSpeechRecognition?: SpeechCtor })
            .webkitSpeechRecognition;

export function useSpeech(lang: string, onText: (text: string) => void) {
    const recRef = useRef<SpeechRec | null>(null);
    const [listening, setListening] = useState(false);
    const onTextRef = useRef(onText);
    onTextRef.current = onText;

    const stop = () => recRef.current?.stop();

    const start = () => {
        if (!Ctor || recRef.current) return;
        const rec = new Ctor();
        rec.lang = lang;
        rec.interimResults = false;
        rec.continuous = false;
        rec.onresult = (e) => {
            const text = Array.from(e.results)
                .map((r) => r[0].transcript)
                .join(' ')
                .trim();
            if (text) onTextRef.current(text);
        };
        const done = () => {
            recRef.current = null;
            setListening(false);
        };
        rec.onend = done;
        rec.onerror = done;
        recRef.current = rec;
        setListening(true);
        rec.start();
    };

    useEffect(() => () => recRef.current?.stop(), []);

    return { supported: !!Ctor, listening, start, stop };
} []