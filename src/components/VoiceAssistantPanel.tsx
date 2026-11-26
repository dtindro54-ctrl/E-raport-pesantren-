import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getSessionToken } from '../lib/api';
import { AlertCircle, Mic, MicOff, PhoneOff, Volume2, X } from 'lucide-react';

interface VoiceAssistantPanelProps {
  open: boolean;
  onClose: () => void;
  schoolName: string;
}

interface TranscriptEntry {
  id: number;
  speaker: 'user' | 'assistant';
  text: string;
}

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return input;
  const ratio = inputSampleRate / 16000;
  const newLength = Math.round(input.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i++) {
      accum += input[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm24kToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export default function VoiceAssistantPanel({
  open,
  onClose,
  schoolName,
}: VoiceAssistantPanelProps) {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [muted, setMuted] = useState(false);
  const [assistantSpeaking, setAssistantSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const mutedRef = useRef(false);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextEntryIdRef = useRef(1);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const stopPlayback = useCallback(() => {
    for (const node of activeSourcesRef.current) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;
    setAssistantSpeaking(false);
  }, []);

  const cleanupSession = useCallback(() => {
    stopPlayback();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING) {
        wsRef.current.close();
      }
      wsRef.current = null;
    }
    setMicLevel(0);
    setMuted(false);
    mutedRef.current = false;
  }, [stopPlayback]);

  useEffect(() => {
    if (!open) {
      cleanupSession();
      setStatus('idle');
    }
  }, [open, cleanupSession]);

  useEffect(() => {
    return () => {
      cleanupSession();
    };
  }, [cleanupSession]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts]);

  const appendTranscript = useCallback((speaker: 'user' | 'assistant', chunk: string) => {
    const clean = chunk.trim();
    if (!clean) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        const joined = `${last.text} ${clean}`.replace(/\s+/g, ' ');
        return [...prev.slice(0, -1), { ...last, text: joined }];
      }
      const id = nextEntryIdRef.current++;
      return [...prev, { id, speaker, text: clean }];
    });
  }, []);

  const scheduleOutputAudio = useCallback((base64Audio: string) => {
    const outCtx = outputCtxRef.current;
    if (!outCtx) return;
    if (outCtx.state === 'suspended') {
      outCtx.resume().catch(() => {});
    }

    const float32 = base64Pcm24kToFloat32(base64Audio);
    if (float32.length === 0) return;

    const buffer = outCtx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);

    const src = outCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(outCtx.destination);

    const now = outCtx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.push(src);
    setAssistantSpeaking(true);

    src.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((n) => n !== src);
      if (activeSourcesRef.current.length === 0) {
        setAssistantSpeaking(false);
      }
    };
    src.start(startAt);
  }, []);

  const startConversation = async () => {
    cleanupSession();
    setErrorMsg('');
    setStatus('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await inputCtx.resume();
      await outputCtx.resume();
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getSessionToken();
      const wsUrl = `${protocol}//${window.location.host}/api/live${token ? `?token=${encodeURIComponent(token)}` : ''}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.ready) {
            setStatus('connected');
          }
          if (msg.audio) {
            scheduleOutputAudio(msg.audio);
          }
          if (msg.interrupted) {
            stopPlayback();
          }
          if (msg.inputTranscript) {
            appendTranscript('user', msg.inputTranscript);
          }
          if (msg.outputTranscript) {
            appendTranscript('assistant', msg.outputTranscript);
          }
          if (msg.error) {
            setErrorMsg(msg.error);
            setStatus('error');
            cleanupSession();
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        setErrorMsg('Koneksi WebSocket percakapan suara gagal tersambung.');
        setStatus('error');
        cleanupSession();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          cleanupSession();
          setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
        }
      };

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        sourceNodeRef.current = source;
        processorRef.current = processor;

        processor.onaudioprocess = (e) => {
          const socket = wsRef.current;
          if (!socket || socket.readyState !== WebSocket.OPEN) return;
          if (mutedRef.current) {
            setMicLevel(0);
            return;
          }
          const rawChannel = e.inputBuffer.getChannelData(0);
          let sumSq = 0;
          for (let i = 0; i < rawChannel.length; i++) {
            sumSq += rawChannel[i] * rawChannel[i];
          }
          const rms = Math.sqrt(sumSq / rawChannel.length);
          setMicLevel(Math.min(100, Math.round(rms * 350)));

          const pcm16k = downsampleTo16k(rawChannel, inputCtx.sampleRate);
          const base64 = float32ToPcm16Base64(pcm16k);
          socket.send(JSON.stringify({ audio: base64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };
    } catch (err: any) {
      cleanupSession();
      const message =
        err?.name === 'NotAllowedError'
          ? 'Izin mikrofon ditolak browser. Aktifkan izin mikrofon untuk memulai percakapan suara.'
          : err?.message || 'Gagal memulai percakapan suara.';
      setErrorMsg(message);
      setStatus('error');
    }
  };

  const toggleMute = () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) setMicLevel(0);
  };

  const handleEnd = () => {
    cleanupSession();
    setStatus('idle');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div className="w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 truncate">
              Asisten Suara Akademik
            </h2>
            <p className="text-xs text-slate-500 truncate">{schoolName}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              cleanupSession();
              onClose();
            }}
            aria-label="Tutup asisten suara"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status & Controls */}
        <div className="p-5 border-b border-slate-200 bg-slate-50 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Berbicara langsung secara real-time untuk menanyakan ringkasan rata-rata nilai kelas, performa mata pelajaran, atau rekomendasi pendampingan santri.
          </p>

          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Audio Level Bar when connected */}
          {status === 'connected' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-medium text-slate-800">
                  {assistantSpeaking
                    ? 'Asisten sedang berbicara...'
                    : muted
                    ? 'Mikrofon dibisukan'
                    : 'Mendengarkan suara Anda...'}
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {assistantSpeaking ? 'Audio 24 kHz' : 'Mikrofon 16 kHz'}
                </span>
              </div>
              <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-transform duration-100 origin-left ${
                    assistantSpeaking ? 'bg-amber-500' : 'bg-emerald-600'
                  }`}
                  style={{
                    transform: `scaleX(${
                      assistantSpeaking ? 0.65 : Math.max(0.04, micLevel / 100)
                    })`,
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-2.5">
            {status !== 'connected' ? (
              <button
                type="button"
                disabled={status === 'connecting'}
                onClick={startConversation}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>
                  {status === 'connecting' ? 'Menghubungkan...' : 'Mulai Percakapan Suara'}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    muted
                      ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{muted ? 'Aktifkan Mik' : 'Bisukan Mik'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleEnd}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>Akhiri</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live Transcript Log */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {transcripts.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Volume2 className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="text-sm font-medium text-slate-700">
                Belum ada transkrip percakapan
              </div>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                Tekan tombol &ldquo;Mulai Percakapan Suara&rdquo;, lalu tanyakan misalnya: &ldquo;Bagaimana rata-rata nilai kelas saat ini?&rdquo;
              </p>
            </div>
          ) : (
            transcripts.map((entry) => (
              <div
                key={entry.id}
                className={`p-3.5 rounded-lg border text-sm leading-relaxed ${
                  entry.speaker === 'user'
                    ? 'bg-slate-50 border-slate-200 text-slate-800 ml-6'
                    : 'bg-emerald-50/70 border-emerald-200 text-slate-900 mr-6'
                }`}
              >
                <div className="text-[11px] font-semibold text-slate-500 mb-1">
                  {entry.speaker === 'user' ? 'Anda' : 'Asisten Akademik'}
                </div>
                <div>{entry.text}</div>
              </div>
            ))
          )}
          <div ref={transcriptEndRef} />
        </div>
      </div>
    </div>
  );
}
