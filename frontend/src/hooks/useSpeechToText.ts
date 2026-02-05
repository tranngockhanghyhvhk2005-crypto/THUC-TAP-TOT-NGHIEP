import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEvent) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechRecognitionCtor():
  | (new () => SpeechRecognitionLike)
  | null {
  const w = window as any;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as any;
}

export function useSpeechToText(opts: {
  lang?: string;
  onFinal: (text: string) => void;
  disabled?: boolean;
}) {
  const { lang = 'vi-VN', onFinal, disabled = false } = opts;
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const isSupported = useMemo(() => !!getSpeechRecognitionCtor(), []);

  useEffect(() => {
    if (!isSupported) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const result = event.results?.[event.resultIndex ?? 0];
      const next = result?.[0]?.transcript?.trim() || '';
      if (!next) return;
      setTranscript(next);
      const isFinal = result?.isFinal ?? false;
      if (isFinal) {
        onFinal(next);
        setTranscript('');
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;

    return () => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, [isSupported, lang, onFinal]);

  const start = useCallback(() => {
    if (!isSupported || disabled) return;
    try {
      setIsListening(true);
      setTranscript('');
      recognitionRef.current?.start();
    } catch {
      setIsListening(false);
    }
  }, [disabled, isSupported]);

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } finally {
      setIsListening(false);
    }
  }, []);

  // Stop + send whatever we've captured so far (useful for "tick" button)
  const finalize = useCallback(() => {
    const text = transcript.trim();
    try {
      recognitionRef.current?.stop();
    } finally {
      setIsListening(false);
    }
    if (text) {
      onFinal(text);
      setTranscript('');
    }
  }, [onFinal, transcript]);

  // Stop without sending (useful for "close" button)
  const cancel = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } finally {
      setIsListening(false);
      setTranscript('');
    }
  }, []);

  const toggle = useCallback(() => {
    if (isListening) stop();
    else start();
  }, [isListening, start, stop]);

  return { isSupported, isListening, transcript, start, stop, toggle, finalize, cancel };
}

