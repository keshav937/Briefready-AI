import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function useSpeechToText(onFinalTranscript: (text: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? (window as unknown as Record<string, unknown>).SpeechRecognition ||
        (window as unknown as Record<string, unknown>).webkitSpeechRecognition
      : null;

  const isSupported = Boolean(SpeechRecognitionCtor);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(
    (lang = 'en-US') => {
      if (!SpeechRecognitionCtor) {
        setError('Voice dictation is not supported in this browser. Paste or type your request instead.');
        return;
      }
      setError(null);
      try {
        const ctor = SpeechRecognitionCtor as new () => SpeechRecognitionLike;
        const recognition = new ctor();
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.lang = lang;

        recognition.onresult = (event) => {
          let finalChunk = '';
          for (let i = 0; i < event.results.length; i++) {
            const res = event.results[i];
            if (res && res.isFinal && res[0]?.transcript) {
              finalChunk += `${res[0].transcript.trim()} `;
            }
          }
          if (finalChunk.trim()) {
            onFinalTranscript(finalChunk.trim());
          }
        };

        recognition.onerror = (ev) => {
          setError(`Speech recognition error: ${ev.error}`);
          setIsListening(false);
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to start speech recognition.');
        setIsListening(false);
      }
    },
    [SpeechRecognitionCtor, onFinalTranscript]
  );

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return { isSupported, isListening, error, startListening, stopListening };
}
