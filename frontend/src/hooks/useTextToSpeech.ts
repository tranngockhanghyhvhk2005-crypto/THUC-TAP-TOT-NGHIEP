import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export function useTextToSpeech(lang: string = 'vi-VN') {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voicesReady, setVoicesReady] = useState(false);
  const speakingSeqRef = useRef(0);
  const queuedTextRef = useRef<string | null>(null);

  const isSupported = useMemo(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    []
  );

  useEffect(() => {
    if (!isSupported) return;
    const synth = window.speechSynthesis;
    const load = () => {
      const v = synth.getVoices?.() || [];
      setVoices(v);
      if (v.length > 0) setVoicesReady(true);
    };
    load();
    // some browsers populate voices async
    synth.onvoiceschanged = load;
    return () => {
      synth.onvoiceschanged = null;
    };
  }, [isSupported]);

  const pickVoice = useCallback((): SpeechSynthesisVoice | undefined => {
    const want = lang.toLowerCase();
    const vi = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('vi'));
    const preferred = (list: SpeechSynthesisVoice[]) =>
      list.find((v) => /google|microsoft|natural|neural/i.test(v.name)) || list[0];

    if (want.startsWith('vi') && vi.length > 0) return preferred(vi);

    const exact = voices.filter((v) => (v.lang || '').toLowerCase() === want);
    if (exact.length > 0) return preferred(exact);

    const prefix = voices.filter((v) => (v.lang || '').toLowerCase().startsWith(want));
    if (prefix.length > 0) return preferred(prefix);

    // last resort
    return preferred(voices);
  }, [lang, voices]);

  const normalizeForSpeech = useCallback((text: string) => {
    // remove code blocks
    let t = text.replace(/```[\s\S]*?```/g, ' ');
    // remove inline code
    t = t.replace(/`[^`]*`/g, ' ');
    // remove markdown links [text](url) -> text
    t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1');
    // remove bare urls
    t = t.replace(/https?:\/\/[^\s]+/g, ' ');
    // normalize bullets -> add pause
    t = t.replace(/\s*[-•]\s+/g, '. ');
    // normalize newline -> pause
    t = t.replace(/\n+/g, '. ');
    // add a pause for common separators
    t = t.replace(/\s*[;:]\s+/g, ', ');
    // collapse whitespace
    t = t.replace(/\s+/g, ' ').trim();
    // ensure end punctuation for smoother cadence
    if (t && !/[.!?。！？…]$/.test(t)) t = `${t}.`;
    return t;
  }, []);

  const chunkText = useCallback((text: string) => {
    const cleaned = normalizeForSpeech(text);
    if (!cleaned) return [] as string[];
    // split by sentence-ish boundaries
    const parts = cleaned.split(/(?<=[.!?。！？…])\s+/g);
    const chunks: string[] = [];
    let buf = '';
    for (const p of parts) {
      const next = (buf ? `${buf} ` : '') + p;
      if (next.length <= 220) {
        buf = next;
      } else {
        if (buf) chunks.push(buf);
        buf = p;
      }
    }
    if (buf) chunks.push(buf);
    return chunks;
  }, [normalizeForSpeech]);

  const speak = useCallback(
    (text: string) => {
      if (!isSupported || !text.trim()) return;
      const synth = window.speechSynthesis;
      if (!synth) return;

      try {
        // If voices are not ready yet, queue and retry when ready (prevents "kỳ lạ" voice)
        if (!voicesReady) {
          queuedTextRef.current = text;
          // kick voices loading (some browsers require this)
          synth.getVoices?.();
          return;
        }

        // cancel previous
        synth.cancel();
        const seq = ++speakingSeqRef.current;
        const voice = pickVoice();
        const chunks = chunkText(text);
        if (chunks.length === 0) return;

        setIsSpeaking(true);

        const speakChunk = (i: number) => {
          if (speakingSeqRef.current !== seq) return; // superseded
          if (i >= chunks.length) {
            setIsSpeaking(false);
            return;
          }
          const utter = new SpeechSynthesisUtterance(chunks[i]);
          utter.lang = lang;
          if (voice) utter.voice = voice;
          // tuned for Vietnamese cadence
          utter.rate = 0.98;
          utter.pitch = 1.0;
          utter.volume = 1.0;
          utter.onend = () => {
            // small pause between chunks => more natural
            window.setTimeout(() => speakChunk(i + 1), 90);
          };
          utter.onerror = () => setIsSpeaking(false);
          synth.speak(utter);
        };

        speakChunk(0);
      } catch {
        setIsSpeaking(false);
      }
    },
    [chunkText, isSupported, lang, pickVoice, voicesReady]
  );

  // If something called speak() before voices were ready, speak it once we have voices.
  useEffect(() => {
    if (!isSupported) return;
    if (!voicesReady) return;
    if (!queuedTextRef.current) return;
    const t = queuedTextRef.current;
    queuedTextRef.current = null;
    // defer to avoid clashing with onvoiceschanged tick
    window.setTimeout(() => speak(t), 0);
  }, [isSupported, speak, voicesReady]);

  const stop = useCallback(() => {
    if (!isSupported) return;
    try {
      speakingSeqRef.current += 1;
      queuedTextRef.current = null;
      window.speechSynthesis?.cancel();
    } finally {
      setIsSpeaking(false);
    }
  }, [isSupported]);

  return { isSupported, isSpeaking, speak, stop };
}

