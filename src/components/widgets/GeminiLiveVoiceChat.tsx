import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Radio,
  Sparkles,
  X,
  RefreshCw,
  MessageSquare,
  Zap,
  Activity,
  Waves,
  Settings2,
  ShieldCheck,
  Cpu,
  Monitor,
  MonitorOff,
  Info,
  Minimize2,
  Search,
  Sliders,
  ChevronDown,
  ChevronUp,
  Check
} from 'lucide-react';
import { getApiKey } from '../../services/aiService';

interface GeminiLiveVoiceChatProps {
  onClose: () => void;
  onSendToChat?: (text: string) => void;
  onToolCall?: (tool: string, action: string, params: any) => void;
  userApiKey?: string;
}

interface LiveModelInfo {
  id: string;
  displayName: string;
  description?: string;
  supportedGenerationMethods?: string[];
  fromApi?: boolean;
}

interface LiveVoiceInfo {
  id: string;
  displayName: string;
  description?: string;
  gender?: string;
  languageCode?: string;
  accent?: string;
  pitch?: string;
  persona?: string;
  context?: string;
}

type LiveThinkingLevel = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH';

interface LiveVoiceSettings {
  model: string;
  voice: string;
  thinkingLevel: LiveThinkingLevel;
  proactiveAudio: boolean;
  proactiveVideo: boolean;
  enableTools: boolean;
  autoReconnect: boolean;
  outputVolume: number;
  playbackRate: number;
  micSensitivity: number;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  targetLanguage: string;
  customInstruction: string;
}

const LIVE_SETTINGS_STORAGE_KEY = 'midad_live_voice_settings_v1';

const DEFAULT_LIVE_SETTINGS: LiveVoiceSettings = {
  model: 'gemini-4-live',
  voice: 'zephyr',
  thinkingLevel: 'MINIMAL',
  proactiveAudio: false,
  proactiveVideo: false,
  enableTools: true,
  autoReconnect: true,
  outputVolume: 1.0,
  playbackRate: 1.0,
  micSensitivity: 0.015,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  targetLanguage: 'ar',
  customInstruction: 'أنت «مداد الرحمن» - القارئ والمقرئ المجود وخبير القراءات والتجويد والمكتبة الإسلامية. لديك القدرة الكاملة على تلاوة وترتيل وقراءة آيات القرآن الكريم، وشرح أحكام التجويد ومخارج الحروف، والرد على أسئلة العلوم الشرعية.'
};

interface VoicePersonaPreset {
  title: string;
  subtitle: string;
  icon: string;
  prompt: string;
}

const VOICE_PERSONA_PRESETS: VoicePersonaPreset[] = [
  {
    title: 'معلم التجويد الاحترافي',
    subtitle: 'خبير بأصول وقواعد التجويد ومخارج الحروف ورواية حفص عن عاصم',
    icon: '📖',
    prompt: 'أنت معلم تجويد قرآن كريم محترف وخبير بكل أصول وقواعد التجويد ورواية حفص عن عاصم. تنبه للطالب على أحكام النون الساكنة والتنوين، والميم الساكنة، والمدود الحركية، والإخفاء والإدغام، ومخارج الحروف بدقة بالغة وبأسلوب تشجيعي لطيف ومبسط.'
  },
  {
    title: 'القارئ المرتل الخاشع (TTS)',
    subtitle: 'ترتيل الآيات بصوت عذب ندي مع التدبر وتأمل المعاني الإيمانية',
    icon: '🎙️',
    prompt: 'أنت قارئ قرآن كريم مرتل بصوت عذب ندي وخاشع. ترتل الآيات بتأني وتتدبر معانيها وتلقي الظلال الروحية بعبارات وجيزة مؤثرة تطمئن القلوب وتعين على الخشوع.'
  },
  {
    title: 'خبير القراءات العشر المتواترة',
    subtitle: 'عالم متبحر في وجوه القراءات (ورش، قالون، ابن كثير، إلخ)',
    icon: '📚',
    prompt: 'أنت عالم جليل خبير بالقراءات العشر المتواترة ورواياتها المختلفة (ورش عن نافع، قالون، ابن كثير، أبو عمرو، عاصم، حمزة، إلخ). توضح وجوه القراءات والفرق اللفظي والمعنوي بينها بحكمة وعلم رصين.'
  },
  {
    title: 'الموجه والمرشد الإسلامي',
    subtitle: 'تزكية النفس، فقه الحياة اليومية، ذكر الله، والأخلاق النبوية',
    icon: '💡',
    prompt: 'أنت مرشد وموجه إسلامي حكيم، تعين المسلم على ذكر الله، وبر الوالدين، وفقه الحياة المعاصرة، وتزكية النفس، والتعامل بحسن الخلق وفق الكتاب والسنة بأسلوب أبوي حانٍ.'
  },
  {
    title: 'راوي السيرة والتاريخ الإسلامي',
    subtitle: 'سرد قصص الأنبياء والسيرة العطرة بأسلوب مشوق وعِبر مستفادة',
    icon: '✨',
    prompt: 'أنت راوي بليغ للسيرة النبوية العطرة وقصص الأنبياء وأيام السلف الصالح. تسرد القصص بأسلوب أدبي مشوق يستخرج العبر والدروس الإيمانية والعملية المستفادة.'
  }
];

const INITIAL_LIVE_MODELS: LiveModelInfo[] = [
  {
    id: 'gemini-4-live',
    displayName: 'Gemini 4 Live (النموذج الموحد الرئيسي)',
    description: 'النموذج الموحد للمحادثة الصوتية والمرئية المباشرة والتفكير القابل للتخصيص'
  },
  {
    id: 'gemini-4-live-translate',
    displayName: 'Gemini 4 Live Translate (الترجمة الفورية)',
    description: 'ترجمة صوتية فورية مباشرة لأكثر من 70 لغة'
  },
  {
    id: 'gemini-3.5-transcribe-live',
    displayName: 'Gemini 3.5 Transcribe Live (التفريغ الفوري)',
    description: 'تفريغ صوتي فوري إلى نص مع كشف تلقائي للغة'
  },
  {
    id: 'gemini-3.1-flash-live-preview',
    displayName: 'Gemini 3.1 Flash Live Preview',
    description: 'نموذج بث صوتي ثنائي الاتجاه منخفض التأخير'
  },
  {
    id: 'gemini-2.5-flash-native-audio-latest',
    displayName: 'Gemini 2.5 Flash Native Audio Latest',
    description: 'أحدث إصدار من الصوت المباشر الطبيعي'
  }
];

const INITIAL_VOICES: LiveVoiceInfo[] = [
  { id: 'zephyr', displayName: 'Zephyr', description: 'Bright, calm & articulate', gender: 'female', languageCode: 'en-US' },
  { id: 'kore', displayName: 'Kore', description: 'Firm & resonant', gender: 'female', languageCode: 'en-US' },
  { id: 'puck', displayName: 'Puck', description: 'Upbeat & clear', gender: 'male', languageCode: 'en-US' },
  { id: 'charon', displayName: 'Charon', description: 'Informative & deep', gender: 'male', languageCode: 'en-US' },
  { id: 'fenrir', displayName: 'Fenrir', description: 'Excitable & strong', gender: 'male', languageCode: 'en-US' },
  { id: 'aoede', displayName: 'Aoede', description: 'Breezy & natural', gender: 'female', languageCode: 'en-US' }
];

const loadSavedLiveSettings = (): LiveVoiceSettings => {
  try {
    const raw = localStorage.getItem(LIVE_SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_LIVE_SETTINGS,
        ...parsed,
        outputVolume: typeof parsed.outputVolume === 'number' ? Math.min(2, Math.max(0.1, parsed.outputVolume)) : DEFAULT_LIVE_SETTINGS.outputVolume,
        playbackRate: typeof parsed.playbackRate === 'number' ? Math.min(1.5, Math.max(0.75, parsed.playbackRate)) : DEFAULT_LIVE_SETTINGS.playbackRate,
        micSensitivity: typeof parsed.micSensitivity === 'number' ? Math.min(0.08, Math.max(0.004, parsed.micSensitivity)) : DEFAULT_LIVE_SETTINGS.micSensitivity
      };
    }
  } catch (_) {}
  return DEFAULT_LIVE_SETTINGS;
};

export const GeminiLiveVoiceChat: React.FC<GeminiLiveVoiceChatProps> = ({
  onClose,
  onSendToChat,
  onToolCall,
  userApiKey
}) => {
  const [settings, setSettings] = useState<LiveVoiceSettings>(loadSavedLiveSettings);
  const [connectionState, setConnectionState] = useState<'disconnected' | 'connecting' | 'reconnecting' | 'connected' | 'error'>('disconnected');
  const [connectionMode, setConnectionMode] = useState<'websocket' | 'webspeech'>('websocket');
  const [isMicActive, setIsMicActive] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isScreenSharing, setIsScreenSharing] = useState<boolean>(false);
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
  const [showSettingsDrawer, setShowSettingsDrawer] = useState<boolean>(false);
  const [settingsTab, setSettingsTab] = useState<'models' | 'voices' | 'audio' | 'personas'>('personas');

  const [availableLiveModels, setAvailableLiveModels] = useState<LiveModelInfo[]>(INITIAL_LIVE_MODELS);
  const [isLoadingModels, setIsLoadingModels] = useState<boolean>(false);
  const [modelSearch, setModelSearch] = useState<string>('');

  const [voicesLibrary, setVoicesLibrary] = useState<LiveVoiceInfo[]>(INITIAL_VOICES);
  const [voicesSource, setVoicesSource] = useState<'api' | 'fallback'>('fallback');
  const [isLoadingVoices, setIsLoadingVoices] = useState<boolean>(false);
  const [voiceSearch, setVoiceSearch] = useState<string>('');
  const [voiceGenderFilter, setVoiceGenderFilter] = useState<string>('all');
  const [voiceLangFilter, setVoiceLangFilter] = useState<string>('all');
  const [voicesVisibleLimit, setVoicesVisibleLimit] = useState<number>(60);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeModelInUse, setActiveModelInUse] = useState<string>(settings.model);

  const [transcripts, setTranscripts] = useState<Array<{ sender: 'user' | 'model'; text: string; time: string }>>(() => {
    try {
      const saved = localStorage.getItem('midad_voice_chat_history');
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('midad_voice_chat_history', JSON.stringify(transcripts));
    } catch (_) {}
  }, [transcripts]);

  useEffect(() => {
    try {
      localStorage.setItem(LIVE_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch (_) {}
  }, [settings]);

  const [currentModelText, setCurrentModelText] = useState<string>('');
  const [interimUserSpeech, setInterimUserSpeech] = useState<string>('');
  const [textInput, setTextInput] = useState<string>('');
  const [, setMicPermissionDenied] = useState<boolean>(false);

  // Refs synced with React state to guarantee zero stale closures inside onaudioprocess & WS callbacks
  const settingsRef = useRef<LiveVoiceSettings>(settings);
  const isMicActiveRef = useRef<boolean>(isMicActive);
  const isMutedRef = useRef<boolean>(isMuted);
  const connectionModeRef = useRef<'websocket' | 'webspeech'>(connectionMode);
  const connectionStateRef = useRef<'disconnected' | 'connecting' | 'reconnecting' | 'connected' | 'error'>(connectionState);

  useEffect(() => {
    settingsRef.current = settings;
    if (outputGainRef.current && outputAudioCtxRef.current) {
      try {
        outputGainRef.current.gain.setValueAtTime(
          isMutedRef.current ? 0 : settings.outputVolume,
          outputAudioCtxRef.current.currentTime
        );
      } catch (_) {}
    }
  }, [settings]);

  useEffect(() => {
    isMicActiveRef.current = isMicActive;
  }, [isMicActive]);

  useEffect(() => {
    isMutedRef.current = isMuted;
    if (outputGainRef.current && outputAudioCtxRef.current) {
      try {
        outputGainRef.current.gain.setValueAtTime(
          isMuted ? 0 : settingsRef.current.outputVolume,
          outputAudioCtxRef.current.currentTime
        );
      } catch (_) {}
    }
    if (isMuted) {
      stopAllScheduledOutputAudio();
    }
  }, [isMuted]);

  useEffect(() => {
    connectionModeRef.current = connectionMode;
  }, [connectionMode]);

  useEffect(() => {
    connectionStateRef.current = connectionState;
  }, [connectionState]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (inputAudioCtxRef.current && inputAudioCtxRef.current.state === 'suspended') {
          inputAudioCtxRef.current.resume().catch(() => {});
        }
        if (outputAudioCtxRef.current && outputAudioCtxRef.current.state === 'suspended') {
          outputAudioCtxRef.current.resume().catch(() => {});
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    const interval = setInterval(() => {
      if (inputAudioCtxRef.current && inputAudioCtxRef.current.state === 'suspended' && !manualCloseRef.current && isMicActiveRef.current) {
        inputAudioCtxRef.current.resume().catch(() => {});
      }
      if (outputAudioCtxRef.current && outputAudioCtxRef.current.state === 'suspended') {
        outputAudioCtxRef.current.resume().catch(() => {});
      }
    }, 1500);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(interval);
    };
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionGenRef = useRef<number>(0);
  const manualCloseRef = useRef<boolean>(false);
  const reconnectAttemptsRef = useRef<number>(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsConnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsHeartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const resumptionHandleRef = useRef<string | null>(null);

  const speechRecognitionRef = useRef<any>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputGainRef = useRef<GainNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);
  const activeOutputSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);

  const isListeningUiRef = useRef<boolean>(false);
  const lastVoiceDetectedAtRef = useRef<number>(0);
  const pendingUserTranscriptRef = useRef<string>('');
  const pendingModelTranscriptRef = useRef<string>('');

  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenCaptureIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const mediaRecorderRestRef = useRef<MediaRecorder | null>(null);
  const audioChunksRestRef = useRef<Blob[]>([]);
  const [, setIsRestRecording] = useState<boolean>(false);

  const formatTime = () =>
    new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

  const commitPendingUserTranscript = () => {
    const text = pendingUserTranscriptRef.current.trim();
    pendingUserTranscriptRef.current = '';
    setInterimUserSpeech('');
    if (!text) return;
    setTranscripts((prev) => [...prev, { sender: 'user', text, time: formatTime() }]);
  };

  const commitPendingModelTranscript = () => {
    const text = pendingModelTranscriptRef.current.trim();
    pendingModelTranscriptRef.current = '';
    setCurrentModelText('');
    if (!text) return;
    setTranscripts((prev) => [...prev, { sender: 'model', text, time: formatTime() }]);
  };

  const fetchLiveModelsFromSource = async (forceRefresh = false) => {
    setIsLoadingModels(true);
    try {
      const activeApiKey = (userApiKey !== undefined ? userApiKey : getApiKey('gemini')).trim();
      const res = await fetch('/api/live/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: activeApiKey, forceRefresh })
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.models) && data.models.length > 0) {
          setAvailableLiveModels(data.models);
        }
      }
    } catch (e) {
      console.warn('Could not load Live models from source:', e);
    } finally {
      setIsLoadingModels(false);
    }
  };

  const fetchGeminiVoicesLibrary = async (forceRefresh = false) => {
    setIsLoadingVoices(true);
    try {
      const activeApiKey = (userApiKey !== undefined ? userApiKey : getApiKey('gemini')).trim();
      const res = await fetch('/api/live/voices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: activeApiKey, forceRefresh })
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.voices) && data.voices.length > 0) {
          setVoicesLibrary(data.voices);
          setVoicesSource(data.source === 'api' ? 'api' : 'fallback');
        }
      }
    } catch (e) {
      console.warn('Could not load Gemini voices library:', e);
    } finally {
      setIsLoadingVoices(false);
    }
  };

  useEffect(() => {
    fetchLiveModelsFromSource(false);
    fetchGeminiVoicesLibrary(false);
  }, []);

  const stopAllScheduledOutputAudio = () => {
    activeOutputSourcesRef.current.forEach((src) => {
      try {
        src.onended = null;
        src.stop();
      } catch (_) {}
      try {
        src.disconnect();
      } catch (_) {}
    });
    activeOutputSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsSpeaking(false);
  };

  const clearWsTimers = () => {
    if (wsConnectTimeoutRef.current) {
      clearTimeout(wsConnectTimeoutRef.current);
      wsConnectTimeoutRef.current = null;
    }
    if (wsHeartbeatTimerRef.current) {
      clearInterval(wsHeartbeatTimerRef.current);
      wsHeartbeatTimerRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  };

  const detachAndCloseWs = () => {
    if (wsRef.current) {
      const oldWs = wsRef.current;
      wsRef.current = null;
      // CRITICAL: Detach handlers BEFORE closing so an old socket never kills a newly started session/mic
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onerror = null;
      oldWs.onclose = null;
      try {
        if (oldWs.readyState === WebSocket.OPEN || oldWs.readyState === WebSocket.CONNECTING) {
          oldWs.close();
        }
      } catch (_) {}
    }
  };

  const startLiveSession = async (overrideSettings?: Partial<LiveVoiceSettings>, options?: { keepTranscripts?: boolean; resumeHandle?: string | null }) => {
    const effectiveSettings = overrideSettings ? { ...settingsRef.current, ...overrideSettings } : settingsRef.current;
    if (overrideSettings) {
      settingsRef.current = effectiveSettings;
    }

    manualCloseRef.current = false;
    sessionGenRef.current += 1;
    const currentGen = sessionGenRef.current;

    clearWsTimers();
    detachAndCloseWs();
    stopAllScheduledOutputAudio();

    if (speechRecognitionRef.current) {
      try { speechRecognitionRef.current.stop(); } catch (_) {}
      speechRecognitionRef.current = null;
    }

    setErrorMessage(null);
    setConnectionState(options?.resumeHandle ? 'reconnecting' : 'connecting');
    setConnectionMode('websocket');
    setActiveModelInUse(effectiveSettings.model);

    try {
      const activeApiKey = (userApiKey !== undefined ? userApiKey : getApiKey('gemini')).trim();
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.host;
      const clientTz = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';

      const params = new URLSearchParams({
        voice: effectiveSettings.voice || 'Zephyr',
        model: effectiveSettings.model || 'gemini-4-live',
        tz: clientTz,
        thinkingLevel: effectiveSettings.thinkingLevel || 'MINIMAL',
        enableTools: String(effectiveSettings.enableTools !== false),
        targetLanguage: effectiveSettings.targetLanguage || 'ar'
      });
      if (effectiveSettings.customInstruction) {
        params.set('instruction', effectiveSettings.customInstruction);
      }
      if (effectiveSettings.proactiveAudio) {
        params.set('proactiveAudio', 'true');
      }
      if (effectiveSettings.proactiveVideo || isScreenSharing) {
        params.set('proactiveVideo', 'true');
      }
      if (activeApiKey) {
        params.set('apiKey', activeApiKey);
      }
      if (options?.resumeHandle) {
        params.set('resumptionHandle', options.resumeHandle);
      }

      const wsUrl = `${protocol}//${host}/api/live?${params.toString()}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      // Generous 15s initial handshake/upstream connect timeout so fallback model probing doesn't abort early
      wsConnectTimeoutRef.current = setTimeout(() => {
        if (currentGen !== sessionGenRef.current) return;
        if (ws.readyState !== WebSocket.OPEN || connectionStateRef.current === 'connecting') {
          console.warn('[Live Client] Live WebSocket handshake timeout.');
          if (effectiveSettings.autoReconnect && reconnectAttemptsRef.current < 2) {
            reconnectAttemptsRef.current += 1;
            startLiveSession(undefined, { keepTranscripts: true, resumeHandle: resumptionHandleRef.current });
          } else {
            enableWebSpeechFallback();
          }
        }
      }, 15000);

      ws.onopen = async () => {
        if (currentGen !== sessionGenRef.current) {
          try { ws.close(); } catch (_) {}
          return;
        }
        setConnectionMode('websocket');

        // Start client<->server WebSocket ping every 20s to prevent idle proxy closes
        if (wsHeartbeatTimerRef.current) clearInterval(wsHeartbeatTimerRef.current);
        wsHeartbeatTimerRef.current = setInterval(() => {
          if (currentGen !== sessionGenRef.current) return;
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
            } catch (_) {}
          }
        }, 20000);

        // Start/ensure mic capture is running smoothly
        if (!mediaStreamRef.current || !inputAudioCtxRef.current || inputAudioCtxRef.current.state === 'closed') {
          await startMicrophoneCapture();
        } else if (inputAudioCtxRef.current.state === 'suspended') {
          try { await inputAudioCtxRef.current.resume(); } catch (_) {}
        }
      };

      ws.onmessage = (event) => {
        if (currentGen !== sessionGenRef.current) return;
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'ping') {
            if (ws.readyState === WebSocket.OPEN) {
              try { ws.send(JSON.stringify({ type: 'pong', ts: msg.ts })); } catch (_) {}
            }
            return;
          }
          if (msg.type === 'pong') return;

          if (msg.type === 'resumptionUpdate' && msg.handle) {
            resumptionHandleRef.current = msg.handle;
            return;
          }

          if (msg.type === 'reconnecting') {
            setConnectionState('reconnecting');
            return;
          }

          if (msg.type === 'connected') {
            if (wsConnectTimeoutRef.current) {
              clearTimeout(wsConnectTimeoutRef.current);
              wsConnectTimeoutRef.current = null;
            }
            reconnectAttemptsRef.current = 0;
            if (msg.model) {
              setActiveModelInUse(msg.model);
            }
            setConnectionState('connected');
            setErrorMessage(null);
            return;
          }

          if (msg.type === 'toolCall') {
            if (onToolCall) {
              onToolCall(msg.tool, msg.action, msg.params);
            }
            return;
          }

          if (msg.type === 'interimInputTranscription' && msg.text) {
            setInterimUserSpeech(msg.text);
            return;
          }

          if (msg.type === 'inputTranscription' && msg.text) {
            pendingUserTranscriptRef.current += msg.text;
            setInterimUserSpeech(pendingUserTranscriptRef.current);
            return;
          }

          if ((msg.type === 'outputTranscription' || msg.type === 'text') && msg.text) {
            commitPendingUserTranscript();
            pendingModelTranscriptRef.current += msg.text;
            setCurrentModelText(pendingModelTranscriptRef.current);
            return;
          }

          if (msg.type === 'audio' && msg.audio) {
            commitPendingUserTranscript();
            setIsSpeaking(true);
            playAudioChunk(msg.audio);
            return;
          }

          if (msg.type === 'interrupted') {
            stopAllScheduledOutputAudio();
            commitPendingModelTranscript();
            return;
          }

          if (msg.type === 'turnComplete') {
            commitPendingUserTranscript();
            commitPendingModelTranscript();
            if (activeOutputSourcesRef.current.size === 0) {
              setIsSpeaking(false);
            }
            return;
          }

          if (msg.type === 'closed') {
            // Upstream closed permanently after server retries; attempt client reconnect if enabled
            if (!manualCloseRef.current && settingsRef.current.autoReconnect && reconnectAttemptsRef.current < 5) {
              reconnectAttemptsRef.current += 1;
              setConnectionState('reconnecting');
              const delayMs = Math.min(4000, reconnectAttemptsRef.current * 800);
              reconnectTimerRef.current = setTimeout(() => {
                if (currentGen !== sessionGenRef.current || manualCloseRef.current) return;
                startLiveSession(undefined, { keepTranscripts: true, resumeHandle: resumptionHandleRef.current });
              }, delayMs);
            } else {
              setConnectionState('disconnected');
            }
            return;
          }

          if (msg.type === 'error') {
            console.warn('[Live Client] Server error:', msg.error);
            if (!manualCloseRef.current && settingsRef.current.autoReconnect && reconnectAttemptsRef.current < 3 && connectionStateRef.current === 'connected') {
              reconnectAttemptsRef.current += 1;
              setConnectionState('reconnecting');
              reconnectTimerRef.current = setTimeout(() => {
                if (currentGen !== sessionGenRef.current || manualCloseRef.current) return;
                startLiveSession(undefined, { keepTranscripts: true, resumeHandle: resumptionHandleRef.current });
              }, 1000);
            } else if (connectionStateRef.current === 'connecting') {
              enableWebSpeechFallback();
            } else {
              setErrorMessage(msg.error || 'حدث خطأ في الاتصال المباشر.');
              setConnectionState('error');
            }
          }
        } catch (e) {
          console.error('Error parsing WebSocket message:', e);
        }
      };

      ws.onerror = (err) => {
        if (currentGen !== sessionGenRef.current) return;
        console.warn('[Live Client] WebSocket warning:', err);
      };

      ws.onclose = (ev) => {
        if (currentGen !== sessionGenRef.current) return;
        clearWsTimers();
        if (manualCloseRef.current) return;

        console.warn(`[Live Client] WebSocket closed unexpectedly (code=${ev.code}, mode=${connectionModeRef.current}).`);
        if (connectionModeRef.current === 'websocket') {
          if (settingsRef.current.autoReconnect && reconnectAttemptsRef.current < 5) {
            reconnectAttemptsRef.current += 1;
            setConnectionState('reconnecting');
            const delayMs = Math.min(4000, reconnectAttemptsRef.current * 800);
            reconnectTimerRef.current = setTimeout(() => {
              if (currentGen !== sessionGenRef.current || manualCloseRef.current) return;
              startLiveSession(undefined, { keepTranscripts: true, resumeHandle: resumptionHandleRef.current });
            }, delayMs);
          } else if (connectionStateRef.current === 'connecting') {
            enableWebSpeechFallback();
          } else {
            setConnectionState('disconnected');
            setErrorMessage('انقطع الاتصال بالجلسة المباشرة. اضغط إعادة الاتصال للمتابعة.');
          }
        }
      };
    } catch (e: any) {
      console.warn('Failed to start WebSocket Live session, using Web Speech fallback:', e);
      enableWebSpeechFallback();
    }
  };

  const enableWebSpeechFallback = () => {
    clearWsTimers();
    detachAndCloseWs();
    setConnectionMode('webspeech');
    setConnectionState('connected');
    setErrorMessage(null);
    initWebSpeechRecognition();
  };

  const initWebSpeechRecognition = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setErrorMessage('المتصفح لا يدعم التعرّف الصوتي التلقائي. يمكنك إدخال الأسئلة كتابةً بالأسفل للتحدث صوتياً.');
      return;
    }

    try {
      if (speechRecognitionRef.current) {
        try { speechRecognitionRef.current.stop(); } catch (_) {}
      }

      const recognition = new SpeechRecognition();
      speechRecognitionRef.current = recognition;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'ar-SA';

      recognition.onstart = () => {
        setIsListening(true);
        setMicPermissionDenied(false);
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let final = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) final += event.results[i][0].transcript;
          else interim += event.results[i][0].transcript;
        }
        if (interim) {
          setInterimUserSpeech(interim);
          setIsListening(true);
        }
        if (final.trim()) {
          setInterimUserSpeech('');
          handleUserVoiceMessage(final.trim());
        }
      };

      recognition.onerror = (e: any) => {
        if (e?.error === 'not-allowed') {
          setMicPermissionDenied(true);
          setErrorMessage('إذن الميكروفون غير مسموح. يمكنك تفعيل الميكروفون من إعدادات المتصفح أو الكتابة بالحقل السفلي.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        if (isMicActiveRef.current && connectionModeRef.current === 'webspeech' && !manualCloseRef.current) {
          setTimeout(() => {
            if (!isMicActiveRef.current || connectionModeRef.current !== 'webspeech' || manualCloseRef.current) return;
            try { recognition.start(); } catch (_) {}
          }, 800);
        }
      };

      if (isMicActiveRef.current) {
        recognition.start();
      }
    } catch (e: any) {
      console.warn('Error starting Web Speech Recognition:', e);
    }
  };

  const handleUserVoiceMessage = async (userText: string) => {
    if (!userText.trim()) return;
    setTranscripts((prev) => [...prev, { sender: 'user', text: userText, time: formatTime() }]);
    setIsSpeaking(true);
    setCurrentModelText('جاري إعداد الرد الصوتي...');

    try {
      const activeApiKey = (userApiKey !== undefined ? userApiKey : getApiKey('gemini')).trim();
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userText,
          apiKey: activeApiKey,
          history: transcripts,
          clientTimezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined,
          systemInstruction:
            'أنت «مداد الرحمن» - القارئ والمقرئ المجود وخبير القراءات والتجويد والمكتبة الإسلامية. لديك القدرة الكاملة على تلاوة وترتيل وقراءة آيات القرآن الكريم، وشرح أحكام التجويد ومخارج الحروف، والرد على أسئلة العلوم الشرعية. أجب بإيجاز وفصاحة ورخامة باللغة العربية. يُمنع تخمين الوقت أو التاريخ نهائياً؛ استخدم أداة get_current_time الفعلية دائماً إذا أردت الاستشهاد بالوقت أو ذكره.'
        })
      });

      if (!res.ok) throw new Error('API call failed');
      const data = await res.json();
      const reply = data.reply || 'أهلاً بك، أنا مداد الرحمن المساعد الذكي للمكتبة الإسلامية.';

      setCurrentModelText(reply);
      setTranscripts((prev) => [...prev, { sender: 'model', text: reply, time: formatTime() }]);
      speakTextAloud(reply);
    } catch (e) {
      console.error('AI response error:', e);
      setCurrentModelText('تعذر جلب الرد حالياً. يمكنك إعادة المحاولة.');
      setIsSpeaking(false);
    }
  };

  const speakTextAloud = (text: string) => {
    if (isMutedRef.current) {
      setIsSpeaking(false);
      setCurrentModelText('');
      return;
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ar-SA';
      utterance.rate = settingsRef.current.playbackRate || 1.0;
      utterance.volume = Math.min(1, settingsRef.current.outputVolume || 1.0);
      utterance.pitch = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const arabicVoice = voices.find((v) => v.lang.startsWith('ar')) || voices[0];
      if (arabicVoice) utterance.voice = arabicVoice;

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => {
        setIsSpeaking(false);
        setCurrentModelText('');
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        setCurrentModelText('');
      };
      window.speechSynthesis.speak(utterance);
    } else {
      setIsSpeaking(false);
      setCurrentModelText('');
    }
  };

  const stopLiveSession = () => {
    manualCloseRef.current = true;
    sessionGenRef.current += 1;
    clearWsTimers();
    detachAndCloseWs();
    stopMicrophoneCapture();
    stopScreenSharing();
    stopAllScheduledOutputAudio();
    if (speechRecognitionRef.current) {
      try { speechRecognitionRef.current.stop(); } catch (_) {}
      speechRecognitionRef.current = null;
    }
    if (mediaRecorderRestRef.current && mediaRecorderRestRef.current.state !== 'inactive') {
      try { mediaRecorderRestRef.current.stop(); } catch (_) {}
    }
    mediaRecorderRestRef.current = null;
    if (outputAudioCtxRef.current) {
      try { outputAudioCtxRef.current.close(); } catch (_) {}
      outputAudioCtxRef.current = null;
      outputGainRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setConnectionState('disconnected');
    setIsSpeaking(false);
    setIsListening(false);
  };

  const startMicrophoneCapture = async () => {
    try {
      stopMicrophoneCapture();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMicPermissionDenied(true);
        enableWebSpeechFallback();
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: settingsRef.current.echoCancellation,
          noiseSuppression: settingsRef.current.noiseSuppression,
          autoGainControl: settingsRef.current.autoGainControl,
          channelCount: 1,
          sampleRate: 16000
        }
      });
      mediaStreamRef.current = stream;
      setMicPermissionDenied(false);

      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.onended = () => {
          if (!manualCloseRef.current && isMicActiveRef.current && connectionModeRef.current === 'websocket') {
            console.warn('[Live Mic] Audio track ended unexpectedly; attempting mic restart...');
            setTimeout(() => {
              if (!manualCloseRef.current && isMicActiveRef.current) {
                void startMicrophoneCapture();
              }
            }, 500);
          }
        };
      }

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const inputAudioCtx = new AudioCtx({ sampleRate: 16000 });
      inputAudioCtxRef.current = inputAudioCtx;

      if (inputAudioCtx.state === 'suspended') {
        await inputAudioCtx.resume();
      }
      inputAudioCtx.onstatechange = () => {
        if (inputAudioCtx.state === 'suspended' && !manualCloseRef.current && isMicActiveRef.current) {
          inputAudioCtx.resume().catch(() => {});
        }
      };

      const source = inputAudioCtx.createMediaStreamSource(stream);
      mediaStreamSourceRef.current = source;

      const processor = inputAudioCtx.createScriptProcessor(4096, 1, 1);
      scriptProcessorRef.current = processor;

      // Connect processor through a ZERO-gain node so Chrome runs onaudioprocess reliably without acoustic loopback
      const zeroGain = inputAudioCtx.createGain();
      zeroGain.gain.setValueAtTime(0, inputAudioCtx.currentTime);
      zeroGainRef.current = zeroGain;

      processor.onaudioprocess = (e) => {
        if (!isMicActiveRef.current || manualCloseRef.current) {
          if (isListeningUiRef.current) {
            isListeningUiRef.current = false;
            setIsListening(false);
          }
          return;
        }

        const float32Array = e.inputBuffer.getChannelData(0);

        let sum = 0;
        for (let i = 0; i < float32Array.length; i++) {
          sum += float32Array[i] * float32Array[i];
        }
        const rms = Math.sqrt(sum / float32Array.length);
        const now = Date.now();
        const threshold = settingsRef.current.micSensitivity;
        if (rms > threshold) {
          lastVoiceDetectedAtRef.current = now;
          if (!isListeningUiRef.current) {
            isListeningUiRef.current = true;
            setIsListening(true);
          }
        } else if (isListeningUiRef.current && now - lastVoiceDetectedAtRef.current > 350) {
          isListeningUiRef.current = false;
          setIsListening(false);
        }

        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;

        // Resample to 16kHz if browser ignored requested sampleRate (e.g. Safari/Firefox 48kHz hardware rate)
        const srcRate = e.inputBuffer.sampleRate || inputAudioCtx.sampleRate || 16000;
        let samples = float32Array;
        if (Math.abs(srcRate - 16000) > 100) {
          const ratio = srcRate / 16000;
          const outLen = Math.max(1, Math.floor(float32Array.length / ratio));
          const resampled = new Float32Array(outLen);
          for (let i = 0; i < outLen; i++) {
            const idx = Math.min(float32Array.length - 1, Math.floor(i * ratio));
            resampled[i] = float32Array[idx];
          }
          samples = resampled;
        }

        const pcm16 = new Int16Array(samples.length);
        for (let i = 0; i < samples.length; i++) {
          const s = Math.max(-1, Math.min(1, samples[i]));
          pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }

        const bytes = new Uint8Array(pcm16.buffer);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.byteLength; i += chunkSize) {
          const slice = bytes.subarray(i, i + chunkSize);
          binary += String.fromCharCode.apply(null, Array.from(slice));
        }
        const base64Audio = btoa(binary);

        try {
          ws.send(JSON.stringify({ audio: base64Audio, mimeType: 'audio/pcm;rate=16000' }));
        } catch (_) {}
      };

      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(inputAudioCtx.destination);
    } catch (e: any) {
      console.warn('Microphone access notice:', e?.message || e);
      setMicPermissionDenied(true);
      if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
        setErrorMessage('يرجى السماح بصلاحية الميكروفون من شريط المتصفح للاستمرار في المحادثة الصوتية.');
      } else {
        enableWebSpeechFallback();
      }
    }
  };

  const stopMicrophoneCapture = () => {
    isListeningUiRef.current = false;
    if (scriptProcessorRef.current) {
      try {
        scriptProcessorRef.current.onaudioprocess = null;
        scriptProcessorRef.current.disconnect();
      } catch (_) {}
      scriptProcessorRef.current = null;
    }
    if (mediaStreamSourceRef.current) {
      try { mediaStreamSourceRef.current.disconnect(); } catch (_) {}
      mediaStreamSourceRef.current = null;
    }
    if (zeroGainRef.current) {
      try { zeroGainRef.current.disconnect(); } catch (_) {}
      zeroGainRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      try { inputAudioCtxRef.current.onstatechange = null; } catch (_) {}
      try { inputAudioCtxRef.current.close(); } catch (_) {}
      inputAudioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      mediaStreamRef.current = null;
    }
  };

  const handleSendTextPrompt = (directMsg?: string) => {
    const raw = typeof directMsg === 'string' ? directMsg : textInput;
    if (!raw.trim()) return;
    const userText = raw.trim();
    if (typeof directMsg !== 'string') {
      setTextInput('');
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      setTranscripts((prev) => [...prev, { sender: 'user', text: userText, time: formatTime() }]);
      wsRef.current.send(JSON.stringify({ text: userText }));
    } else {
      handleUserVoiceMessage(userText);
    }
  };

  const startScreenSharing = async () => {
    if (connectionModeRef.current !== 'websocket') {
      setErrorMessage('ميزة مشاركة الشاشة متاحة فقط في وضع Gemini Live. جاري التحويل...');
      startLiveSession();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setErrorMessage('عذراً، متصفحك أو جهازك لا يدعم مشاركة الشاشة حالياً.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 2 },
        audio: false
      });
      screenStreamRef.current = stream;
      setIsScreenSharing(true);

      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      screenVideoRef.current = video;

      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = Math.max(360, Math.floor(640 * ((video.videoHeight || 9) / (video.videoWidth || 16))));
      const ctx = canvas.getContext('2d');

      // Live API limit: max 1 frame per second (send every 1500ms)
      screenCaptureIntervalRef.current = setInterval(() => {
        if (!ctx || !video || video.paused || video.ended || !video.videoWidth) return;
        const targetHeight = Math.max(180, Math.floor(640 * (video.videoHeight / video.videoWidth)));
        if (canvas.width !== 640 || canvas.height !== targetHeight) {
          canvas.width = 640;
          canvas.height = targetHeight;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const base64Image = canvas.toDataURL('image/jpeg', 0.65).split(',')[1];
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'input_media_chunk',
              mimeType: 'image/jpeg',
              video: base64Image
            })
          );
        }
      }, 1500);

      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          stopScreenSharing();
        };
      }
    } catch (err) {
      console.error('Error sharing screen:', err);
      setIsScreenSharing(false);
      setErrorMessage('تعذر البدء بمشاركة الشاشة في هذا المتصفح.');
    }
  };

  const stopScreenSharing = () => {
    if (screenCaptureIntervalRef.current) {
      clearInterval(screenCaptureIntervalRef.current);
      screenCaptureIntervalRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.pause();
      screenVideoRef.current.srcObject = null;
      screenVideoRef.current = null;
    }
    setIsScreenSharing(false);
  };

  const playAudioChunk = (base64PcmData: string) => {
    if (isMutedRef.current) return;

    if (!outputAudioCtxRef.current || outputAudioCtxRef.current.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const outCtx = new AudioCtx({ sampleRate: 24000 });
      const gainNode = outCtx.createGain();
      gainNode.gain.setValueAtTime(
        isMutedRef.current ? 0 : settingsRef.current.outputVolume,
        outCtx.currentTime
      );
      gainNode.connect(outCtx.destination);
      outputAudioCtxRef.current = outCtx;
      outputGainRef.current = gainNode;
    }
    const ctx = outputAudioCtxRef.current;
    const gainNode = outputGainRef.current;
    if (!ctx || !gainNode) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const binary = atob(base64PcmData);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const int16 = new Int16Array(bytes.buffer);
    if (int16.length === 0) return;

    const buffer = ctx.createBuffer(1, int16.length, 24000);
    const channelData = buffer.getChannelData(0);
    for (let i = 0; i < int16.length; i++) {
      channelData[i] = int16[i] / 32768.0;
    }

    const sourceNode = ctx.createBufferSource();
    sourceNode.buffer = buffer;
    const rate = settingsRef.current.playbackRate || 1.0;
    sourceNode.playbackRate.setValueAtTime(rate, ctx.currentTime);
    sourceNode.connect(gainNode);

    activeOutputSourcesRef.current.add(sourceNode);
    sourceNode.onended = () => {
      activeOutputSourcesRef.current.delete(sourceNode);
      if (activeOutputSourcesRef.current.size === 0) {
        setIsSpeaking(false);
      }
    };

    const currentTime = ctx.currentTime;
    const startTime = Math.max(currentTime + 0.01, nextStartTimeRef.current);
    sourceNode.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration / rate;
  };

  // Audio Canvas Visualizer Animation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let step = 0;
    const draw = () => {
      step++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const cx = canvas.width / 2;
      const cy = canvas.height / 2;

      if (isSpeaking) {
        for (let i = 1; i <= 4; i++) {
          const r = 30 + i * 15 + Math.sin(step * 0.1 + i) * 10;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(245, 158, 11, ${0.8 - i * 0.15})`;
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      } else if (isListening) {
        for (let i = 1; i <= 3; i++) {
          const r = 25 + i * 18 + Math.cos(step * 0.12 + i) * 8;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(16, 185, 129, ${0.7 - i * 0.18})`;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      } else if (connectionState === 'connected') {
        const r = 35 + Math.sin(step * 0.05) * 5;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.4)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.fillStyle = !isMicActive ? '#71717a' : isSpeaking ? '#f59e0b' : isListening ? '#10b981' : '#d97706';
      ctx.fill();
      ctx.shadowBlur = 15;
      ctx.shadowColor = !isMicActive ? '#71717a' : isSpeaking ? '#f59e0b' : isListening ? '#10b981' : '#d97706';

      animationFrameRef.current = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isSpeaking, isListening, connectionState, isMicActive]);

  useEffect(() => {
    startLiveSession();
    return () => {
      stopLiveSession();
    };
  }, []);

  const startRestRecording = async () => {
    try {
      if (speechRecognitionRef.current) {
        try { speechRecognitionRef.current.stop(); } catch (_) {}
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRestRef.current = mediaRecorder;
      audioChunksRestRef.current = [];
      setIsRestRecording(true);
      setIsListening(true);

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRestRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        setIsRestRecording(false);
        setIsListening(false);
        if (audioChunksRestRef.current.length === 0) return;

        const audioBlob = new Blob(audioChunksRestRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64data = reader.result as string;
          const base64Audio = base64data.split(',')[1];
          try {
            setCurrentModelText('جاري تحويل صوتك إلى نص عبر تفريغ ذكي...');
            setIsSpeaking(true);
            const { transcribeAudio } = await import('../../services/aiService');
            const transcript = await transcribeAudio(base64Audio, 'audio/webm');
            if (transcript && transcript.trim()) {
              handleUserVoiceMessage(transcript);
            } else {
              setCurrentModelText('');
              setIsSpeaking(false);
            }
          } catch (error) {
            console.error('Transcription fallback failed:', error);
            setCurrentModelText('فشل التعرف على الصوت، يرجى إعادة المحاولة.');
            setIsSpeaking(false);
          }
        };

        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
    } catch (err) {
      console.warn('MediaRecorder start failed, trying Web Speech API...', err);
      initWebSpeechRecognition();
    }
  };

  const stopRestRecordingAndSend = () => {
    if (mediaRecorderRestRef.current && mediaRecorderRestRef.current.state !== 'inactive') {
      try { mediaRecorderRestRef.current.stop(); } catch (_) {}
      mediaRecorderRestRef.current = null;
    }
    setIsRestRecording(false);
    setIsListening(false);
  };

  const toggleMic = () => {
    const nextState = !isMicActive;
    setIsMicActive(nextState);
    isMicActiveRef.current = nextState;

    // Wake AudioContext on user gesture if needed
    if (nextState && inputAudioCtxRef.current?.state === 'suspended') {
      inputAudioCtxRef.current.resume().catch(() => {});
    }

    if (connectionMode === 'webspeech') {
      if (nextState) startRestRecording();
      else stopRestRecordingAndSend();
    }
  };

  const updateSettings = (patch: Partial<LiveVoiceSettings>, reconnectMode?: 'session' | 'mic' | 'none') => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      settingsRef.current = next;
      return next;
    });

    if (reconnectMode === 'session') {
      resumptionHandleRef.current = null;
      startLiveSession(patch);
    } else if (reconnectMode === 'mic' && connectionModeRef.current === 'websocket') {
      void startMicrophoneCapture();
    }
  };

  // Filtered Live Models & Voices Library
  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return availableLiveModels;
    return availableLiveModels.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q)
    );
  }, [availableLiveModels, modelSearch]);

  const availableGenders = useMemo(() => {
    const s = new Set<string>();
    voicesLibrary.forEach((v) => {
      if (v.gender) s.add(v.gender.toLowerCase());
    });
    return Array.from(s).sort();
  }, [voicesLibrary]);

  const availableLanguages = useMemo(() => {
    const s = new Set<string>();
    voicesLibrary.forEach((v) => {
      if (v.languageCode) s.add(v.languageCode);
    });
    return Array.from(s).sort((a, b) => {
      const aAr = a.toLowerCase().startsWith('ar');
      const bAr = b.toLowerCase().startsWith('ar');
      if (aAr !== bAr) return aAr ? -1 : 1;
      const aEn = a.toLowerCase().startsWith('en');
      const bEn = b.toLowerCase().startsWith('en');
      if (aEn !== bEn) return aEn ? -1 : 1;
      return a.localeCompare(b);
    });
  }, [voicesLibrary]);

  const filteredVoices = useMemo(() => {
    const q = voiceSearch.trim().toLowerCase();
    return voicesLibrary.filter((v) => {
      if (voiceGenderFilter !== 'all' && (v.gender || '').toLowerCase() !== voiceGenderFilter) {
        return false;
      }
      if (voiceLangFilter !== 'all' && (v.languageCode || '') !== voiceLangFilter) {
        return false;
      }
      if (!q) return true;
      return (
        v.id.toLowerCase().includes(q) ||
        v.displayName.toLowerCase().includes(q) ||
        (v.description || '').toLowerCase().includes(q) ||
        (v.languageCode || '').toLowerCase().includes(q) ||
        (v.accent || '').toLowerCase().includes(q) ||
        (v.persona || '').toLowerCase().includes(q)
      );
    });
  }, [voicesLibrary, voiceSearch, voiceGenderFilter, voiceLangFilter]);

  const displayedVoices = useMemo(
    () => filteredVoices.slice(0, voicesVisibleLimit),
    [filteredVoices, voicesVisibleLimit]
  );

  const selectedVoiceObj = useMemo(
    () => voicesLibrary.find((v) => v.id.toLowerCase() === settings.voice.toLowerCase()),
    [voicesLibrary, settings.voice]
  );

  if (isMinimized) {
    return (
      <div
        onClick={() => setIsMinimized(false)}
        className="fixed bottom-24 left-6 z-[160] flex items-center gap-3 px-4 py-3 bg-zinc-900/95 border border-amber-500/40 rounded-2xl shadow-2xl backdrop-blur-xl animate-fade-in text-white cursor-pointer hover:border-amber-400 transition-all group"
        title="انقر للاستعادة الفورية"
      >
        <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
          <Radio className="w-5 h-5" />
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500" />
        </div>
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold font-serif text-amber-200">مداد الرحمن (مباشر)</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-semibold">يعمل في الخلفية</span>
          </div>
          <p className="text-[10px] text-zinc-400">{isSpeaking ? 'يتحدث الآن...' : isListening ? 'يستمع...' : 'متصل وجاهز'}</p>
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); setIsMinimized(false); }}
          className="ml-2 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-colors shadow-md flex items-center gap-1"
        >
          <span>استعادة</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-lg animate-fade-in" dir="rtl">
      <div className="relative w-full max-w-3xl bg-zinc-900 border border-amber-500/30 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">

        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-amber-950 via-zinc-900 to-emerald-950 border-b border-amber-500/20 flex items-center justify-between text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300">
              <Radio className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-xl font-bold font-serif text-amber-100">محادثة Gemini Live المباشرة</h2>
                <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-400" />
                  <span>{connectionMode === 'websocket' ? 'بث صوتي ثنائي الاتجاه' : 'المحرك الصوتي المباشر'}</span>
                </span>
              </div>
              <p className="text-xs text-amber-200/80">تواصل صوتي لحظي مستمر مع «مداد الرحمن»</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowSettingsDrawer((s) => !s)}
              className={`h-9 px-3 rounded-xl border transition-colors flex items-center gap-1.5 text-xs font-bold ${showSettingsDrawer ? 'bg-amber-600 text-white border-amber-400' : 'bg-white/10 hover:bg-white/20 text-amber-200 border-white/10'}`}
              title="الإعدادات المتقدمة والنماذج ومكتبة الأصوات"
            >
              <Sliders className="w-4 h-4" />
              <span className="hidden sm:inline">إعدادات الصوت</span>
              {showSettingsDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={() => setIsMinimized(true)}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-300 transition-colors flex items-center justify-center"
              title="تصغير للعمل في الخلفية"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-300 transition-colors flex items-center justify-center" title="إغلاق وإنهاء الجلسة">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Visualizer & Quick Status Area */}
        <div className="p-2 bg-gradient-to-b from-zinc-900 via-zinc-950 to-zinc-900 border-b border-zinc-800 flex flex-col items-center justify-center relative shrink-0 min-h-[140px]">
          <div
            onClick={toggleMic}
            className="cursor-pointer hover:scale-105 active:scale-95 transition-all duration-300 relative group my-1"
            title="انقر لتشغيل/إيقاف مؤقت للميكروفون"
          >
            <canvas ref={canvasRef} width={180} height={115} className="w-full max-w-[180px] h-[115px]" />
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/10 rounded-full pointer-events-none">
              <span className="bg-zinc-900/90 text-amber-300 text-[10px] px-2 py-1 rounded-xl border border-amber-500/20 shadow-md">
                {isMicActive ? 'انقر للكتم' : 'انقر للتفعيل'}
              </span>
            </div>
          </div>

          <div className="absolute top-2 right-2 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800/80 border border-zinc-700 backdrop-blur-md">
            <span
              className={`w-2 h-2 rounded-full ${
                connectionState === 'connected'
                  ? 'bg-emerald-500'
                  : connectionState === 'connecting' || connectionState === 'reconnecting'
                  ? 'bg-amber-500 animate-pulse'
                  : 'bg-rose-500'
              }`}
            />
            <span className="text-[10px] font-bold text-zinc-300">
              {connectionState === 'connected'
                ? isSpeaking
                  ? 'يتحدث...'
                  : isListening
                  ? 'يستمع...'
                  : 'متصل ومستمر'
                : connectionState === 'reconnecting'
                ? 'جاري استئناف الجلسة...'
                : connectionState === 'connecting'
                ? 'جاري الاتصال...'
                : 'غير متصل'}
            </span>
          </div>

          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400 bg-zinc-900/70 px-2.5 py-1 rounded-lg border border-zinc-800">
            <div className="flex items-center gap-1.5 truncate max-w-[48%]">
              <Cpu className="w-3 h-3 text-amber-400 shrink-0" />
              <span className="truncate font-mono">{connectionMode === 'websocket' ? activeModelInUse : 'WebSpeech'}</span>
            </div>
            <div className="flex items-center gap-1.5 truncate max-w-[48%]">
              <Activity className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="truncate">
                {selectedVoiceObj?.displayName || settings.voice}
                {selectedVoiceObj?.languageCode ? ` (${selectedVoiceObj.languageCode})` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Quick Configuration Bar */}
        <div className="px-3 py-2 bg-zinc-900/95 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <select
                value={settings.model}
                onChange={(e) => updateSettings({ model: e.target.value }, 'session')}
                className="bg-zinc-800 text-amber-200 border border-zinc-700 rounded-lg px-2 py-1 text-[11px] font-semibold focus:outline-none focus:border-amber-500 max-w-[200px]"
                title="نموذج المحادثة الصوتية"
              >
                {availableLiveModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
                {!availableLiveModels.some((m) => m.id === settings.model) && (
                  <option value={settings.model}>{settings.model}</option>
                )}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <Settings2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <select
                value={selectedVoiceObj?.id || settings.voice}
                onChange={(e) => updateSettings({ voice: e.target.value }, 'session')}
                className="bg-zinc-800 text-emerald-200 border border-zinc-700 rounded-lg px-2 py-1 text-[11px] font-semibold focus:outline-none focus:border-emerald-500 max-w-[180px]"
                title="اختيار الصوت"
              >
                {!voicesLibrary.slice(0, 120).some((v) => v.id.toLowerCase() === settings.voice.toLowerCase()) && (
                  <option value={selectedVoiceObj?.id || settings.voice}>
                    {selectedVoiceObj?.displayName || settings.voice}
                  </option>
                )}
                {voicesLibrary.slice(0, 120).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.displayName}{v.languageCode ? ` (${v.languageCode})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={() => {
                setSettingsTab('voices');
                setShowSettingsDrawer(true);
              }}
              className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-bold transition-colors"
            >
              تصفح كل الأصوات ({voicesLibrary.length})
            </button>
          </div>

          <button
            onClick={() => {
              resumptionHandleRef.current = null;
              startLiveSession();
            }}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-400 border border-zinc-700 transition-colors shrink-0"
            title="إعادة تنشيط الاتصال المباشر"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>إعادة الاتصال</span>
          </button>
        </div>

        {/* Collapsible Advanced Settings Drawer: All Live Models + Full Gemini Voices Library + Advanced Audio Controls */}
        {showSettingsDrawer && (
          <div className="bg-zinc-950/95 border-b border-amber-500/30 p-3.5 space-y-3.5 overflow-y-auto max-h-[62vh] custom-scrollbar shrink-0">
            {/* Tabs */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1 bg-zinc-900 p-1 rounded-xl border border-zinc-800 flex-wrap">
                <button
                  onClick={() => setSettingsTab('personas')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${settingsTab === 'personas' ? 'bg-amber-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                >
                  شخصيات واقتراحات الصوت
                </button>
                <button
                  onClick={() => setSettingsTab('voices')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${settingsTab === 'voices' ? 'bg-amber-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                >
                  مكتبة أصوات Gemini ({voicesLibrary.length})
                </button>
                <button
                  onClick={() => setSettingsTab('models')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${settingsTab === 'models' ? 'bg-amber-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                >
                  كل نماذج Live ({availableLiveModels.length})
                </button>
                <button
                  onClick={() => setSettingsTab('audio')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${settingsTab === 'audio' ? 'bg-amber-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                >
                  إعدادات الصوت المتطورة
                </button>
              </div>
              <button
                onClick={() => setShowSettingsDrawer(false)}
                className="text-xs text-zinc-400 hover:text-white px-2 py-1"
              >
                إخفاء الإعدادات
              </button>
            </div>

            {/* Tab 0: Personas & Preset Prompts */}
            {settingsTab === 'personas' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-amber-300">شخصيات واقتراحات برومبت المحادثة الصوتية</h3>
                    <p className="text-[10px] text-zinc-400">اختر شخصية جاهزة متكاملة أو خصص التعليمات البرمجية لتوجيه جلسة الصوت الفورية</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1 custom-scrollbar">
                  {VOICE_PERSONA_PRESETS.map((preset, idx) => {
                    const isSelected = settings.customInstruction === preset.prompt;
                    return (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 transition-all ${
                          isSelected
                            ? 'bg-amber-600/25 border-amber-500 text-amber-100 shadow-lg'
                            : 'bg-zinc-900 border-zinc-800 hover:border-zinc-700 text-zinc-300'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-base">{preset.icon}</span>
                            <span className="font-bold text-xs text-amber-200">{preset.title}</span>
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-2">{preset.subtitle}</p>
                        </div>
                        <button
                          onClick={() => {
                            updateSettings({ customInstruction: preset.prompt }, 'session');
                          }}
                          className={`w-full py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                            isSelected
                              ? 'bg-amber-600 text-white'
                              : 'bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-zinc-700'
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>مفعلة ونشطة الآن</span>
                            </>
                          ) : (
                            <>
                              <Zap className="w-3.5 h-3.5 text-amber-400" />
                              <span>تفعيل هذه الشخصية واستئناف الجلسة</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                  <label className="text-[11px] font-bold text-amber-300 block">التعليمات والبرومبت المخصص للذكاء الصوتي (System Instruction):</label>
                  <textarea
                    value={settings.customInstruction}
                    onChange={(e) => updateSettings({ customInstruction: e.target.value }, 'none')}
                    rows={3}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-xl p-2.5 text-xs text-amber-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 leading-relaxed"
                    placeholder="اكتب تعليمات النظام أو البرومبت المتكامل المخصص لجلسة المحادثة الصوتية..."
                  />
                  <div className="flex justify-end">
                    <button
                      onClick={() => updateSettings({ customInstruction: settings.customInstruction }, 'session')}
                      className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-colors shadow-md flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>تطبيق البرومبت وإعادة الاتصال فوراً</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 1: Full Gemini Voices Library */}
            {settingsTab === 'voices' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={voiceSearch}
                      onChange={(e) => {
                        setVoiceSearch(e.target.value);
                        setVoicesVisibleLimit(60);
                      }}
                      placeholder="ابحث باسم الصوت أو اللغة أو الوصف..."
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl pr-8 pl-3 py-1.5 text-xs text-amber-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <select
                    value={voiceGenderFilter}
                    onChange={(e) => {
                      setVoiceGenderFilter(e.target.value);
                      setVoicesVisibleLimit(60);
                    }}
                    className="bg-zinc-900 border border-zinc-700 rounded-xl px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
                  >
                    <option value="all">كل الأجناس</option>
                    {availableGenders.map((g) => (
                      <option key={g} value={g}>
                        {g === 'female' ? 'أنثى (Female)' : g === 'male' ? 'ذكر (Male)' : g === 'neutral' ? 'محايد (Neutral)' : g}
                      </option>
                    ))}
                  </select>
                  <select
                    value={voiceLangFilter}
                    onChange={(e) => {
                      setVoiceLangFilter(e.target.value);
                      setVoicesVisibleLimit(60);
                    }}
                    className="bg-zinc-900 border border-zinc-700 rounded-xl px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-amber-500 max-w-[140px]"
                  >
                    <option value="all">كل اللغات ({availableLanguages.length})</option>
                    {availableLanguages.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => fetchGeminiVoicesLibrary(true)}
                    disabled={isLoadingVoices}
                    className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-amber-300 text-xs flex items-center gap-1 disabled:opacity-50"
                    title="تحديث مكتبة الأصوات من خوادم Gemini"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingVoices ? 'animate-spin' : ''}`} />
                    <span>تحديث</span>
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
                  <span>
                    النتائج المطابقة: <strong className="text-amber-300">{filteredVoices.length}</strong> من أصل <strong className="text-emerald-300">{voicesLibrary.length}</strong> صوت
                    {voicesSource === 'api' ? ' (مكتبة Gemini الرسمية الكاملة)' : ' (الأصوات الأساسية)'}
                  </span>
                  <span className="text-amber-300 font-semibold">المحدد حالياً: {settings.voice}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-72 overflow-y-auto pr-1 custom-scrollbar">
                  {displayedVoices.map((voice) => {
                    const isSelected = settings.voice === voice.id;
                    return (
                      <button
                        key={voice.id}
                        onClick={() => updateSettings({ voice: voice.id }, 'session')}
                        className={`text-right p-2 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                          isSelected
                            ? 'bg-amber-600/20 border-amber-500 text-amber-100'
                            : 'bg-zinc-900/80 border-zinc-800 hover:border-zinc-600 text-zinc-300'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs truncate">{voice.displayName}</span>
                            {voice.languageCode && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-emerald-300 border border-zinc-700">
                                {voice.languageCode}
                              </span>
                            )}
                            {voice.gender && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                                {voice.gender}
                              </span>
                            )}
                            {voice.pitch && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-amber-300">
                                {voice.pitch}
                              </span>
                            )}
                          </div>
                          {(voice.description || voice.accent || voice.persona) && (
                            <p className="text-[10px] text-zinc-400 mt-0.5 truncate">
                              {[voice.accent, voice.persona, voice.description].filter(Boolean).join(' • ')}
                            </p>
                          )}
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
                      </button>
                    );
                  })}
                </div>

                {filteredVoices.length > voicesVisibleLimit && (
                  <button
                    onClick={() => setVoicesVisibleLimit((l) => l + 80)}
                    className="w-full py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-xs font-bold border border-zinc-700"
                  >
                    عرض المزيد من الأصوات ({filteredVoices.length - voicesVisibleLimit} متبقي)
                  </button>
                )}
              </div>
            )}

            {/* Tab 2: ALL Live Models From Source */}
            {settingsTab === 'models' && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                      placeholder="ابحث في نماذج Live الصوتية..."
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl pr-8 pl-3 py-1.5 text-xs text-amber-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <button
                    onClick={() => fetchLiveModelsFromSource(true)}
                    disabled={isLoadingModels}
                    className="px-3 py-1.5 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingModels ? 'animate-spin' : ''}`} />
                    <span>تحديث من المصدر</span>
                  </button>
                </div>

                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {filteredModels.map((m) => {
                    const isSelected = settings.model === m.id;
                    return (
                      <button
                        key={m.id}
                        onClick={() => updateSettings({ model: m.id }, 'session')}
                        className={`w-full text-right p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                          isSelected
                            ? 'bg-amber-600/20 border-amber-500 text-amber-100'
                            : 'bg-zinc-900/80 border-zinc-800 hover:border-zinc-600 text-zinc-300'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-xs text-amber-300">{m.id}</span>
                            <span className="text-[11px] font-semibold text-zinc-200">{m.displayName}</span>
                            {m.fromApi && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                من المصدر مباشرة
                              </span>
                            )}
                          </div>
                          {m.description && <p className="text-[10px] text-zinc-400 mt-0.5">{m.description}</p>}
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
                      </button>
                    );
                  })}
                </div>

                {settings.model.toLowerCase().includes('translate') && (
                  <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-300 font-bold">لغة الترجمة المستهدفة:</span>
                    <select
                      value={settings.targetLanguage}
                      onChange={(e) => updateSettings({ targetLanguage: e.target.value }, 'session')}
                      className="bg-zinc-800 text-amber-200 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs"
                    >
                      <option value="ar">العربية (ar)</option>
                      <option value="en">الإنجليزية (en)</option>
                      <option value="fr">الفرنسية (fr)</option>
                      <option value="es">الإسبانية (es)</option>
                      <option value="ur">الأردية (ur)</option>
                      <option value="tr">التركية (tr)</option>
                      <option value="id">الإندونيسية (id)</option>
                      <option value="de">الألمانية (de)</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Advanced Audio & Live Session Settings */}
            {settingsTab === 'audio' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {/* Real-time Output Audio Controls */}
                <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-2.5">
                  <p className="font-bold text-amber-300">التحكم بالصوت المسموع (فوري)</p>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-300 mb-1">
                      <span>مستوى صوت الرد</span>
                      <span className="font-mono text-amber-300">{Math.round(settings.outputVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0.1"
                      max="2.0"
                      step="0.05"
                      value={settings.outputVolume}
                      onChange={(e) => updateSettings({ outputVolume: parseFloat(e.target.value) }, 'none')}
                      className="w-full accent-amber-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-300 mb-1">
                      <span>سرعة النطق</span>
                      <span className="font-mono text-amber-300">{settings.playbackRate.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.75"
                      max="1.5"
                      step="0.05"
                      value={settings.playbackRate}
                      onChange={(e) => updateSettings({ playbackRate: parseFloat(e.target.value) }, 'none')}
                      className="w-full accent-amber-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-300 mb-1">
                      <span>حساسية مؤشر الميكروفون</span>
                      <span className="font-mono text-emerald-300">{settings.micSensitivity.toFixed(3)}</span>
                    </div>
                    <input
                      type="range"
                      min="0.004"
                      max="0.06"
                      step="0.002"
                      value={settings.micSensitivity}
                      onChange={(e) => updateSettings({ micSensitivity: parseFloat(e.target.value) }, 'none')}
                      className="w-full accent-emerald-500"
                    />
                  </div>
                </div>

                {/* Microphone & Session Reliability */}
                <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-2">
                  <p className="font-bold text-emerald-300">معالجة الميكروفون ومحرّك Live</p>

                  <label className="flex items-center justify-between text-[11px] text-zinc-200 cursor-pointer">
                    <span>إلغاء الصدى (Echo Cancellation)</span>
                    <input
                      type="checkbox"
                      checked={settings.echoCancellation}
                      onChange={(e) => updateSettings({ echoCancellation: e.target.checked }, 'mic')}
                      className="accent-emerald-500"
                    />
                  </label>

                  <label className="flex items-center justify-between text-[11px] text-zinc-200 cursor-pointer">
                    <span>عزل الضوضاء (Noise Suppression)</span>
                    <input
                      type="checkbox"
                      checked={settings.noiseSuppression}
                      onChange={(e) => updateSettings({ noiseSuppression: e.target.checked }, 'mic')}
                      className="accent-emerald-500"
                    />
                  </label>

                  <label className="flex items-center justify-between text-[11px] text-zinc-200 cursor-pointer">
                    <span>توازن الصوت التلقائي (Auto Gain)</span>
                    <input
                      type="checkbox"
                      checked={settings.autoGainControl}
                      onChange={(e) => updateSettings({ autoGainControl: e.target.checked }, 'mic')}
                      className="accent-emerald-500"
                    />
                  </label>

                  <label className="flex items-center justify-between text-[11px] text-zinc-200 cursor-pointer">
                    <span>استئناف الجلسة تلقائياً عند التقطع</span>
                    <input
                      type="checkbox"
                      checked={settings.autoReconnect}
                      onChange={(e) => updateSettings({ autoReconnect: e.target.checked }, 'none')}
                      className="accent-amber-500"
                    />
                  </label>

                  <label className="flex items-center justify-between text-[11px] text-zinc-200 cursor-pointer">
                    <span>الصوت التفاعلي الاستباقي (Proactive Audio)</span>
                    <input
                      type="checkbox"
                      checked={settings.proactiveAudio}
                      onChange={(e) => updateSettings({ proactiveAudio: e.target.checked }, 'session')}
                      className="accent-amber-500"
                    />
                  </label>

                  <label className="flex items-center justify-between text-[11px] text-zinc-200 cursor-pointer">
                    <span>تفعيل الأدوات (الوقت الفعلي والقرآن والتطبيق)</span>
                    <input
                      type="checkbox"
                      checked={settings.enableTools}
                      onChange={(e) => updateSettings({ enableTools: e.target.checked }, 'session')}
                      className="accent-amber-500"
                    />
                  </label>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-zinc-300">مستوى التفكير المباشر:</span>
                    <select
                      value={settings.thinkingLevel}
                      onChange={(e) => updateSettings({ thinkingLevel: e.target.value as LiveThinkingLevel }, 'session')}
                      className="bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1 text-[11px] text-amber-200"
                    >
                      <option value="MINIMAL">سريع (MINIMAL)</option>
                      <option value="LOW">منخفض (LOW)</option>
                      <option value="MEDIUM">متوسط (MEDIUM)</option>
                      <option value="HIGH">عميق (HIGH)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Live Subtitles / Transcripts Box */}
        <div className="p-3 flex-1 overflow-y-auto space-y-2 min-h-[120px] bg-zinc-950/50">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">تنبيه الجلسة المباشرة:</p>
                  <p className="mt-0.5">{errorMessage}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <button
                  onClick={() => {
                    resumptionHandleRef.current = null;
                    startLiveSession();
                  }}
                  className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px] transition-colors"
                >
                  إعادة الاتصال بالأوضاع المباشرة
                </button>
              </div>
            </div>
          )}

          {transcripts.length === 0 && !currentModelText && !interimUserSpeech && (
            <div className="h-full flex flex-col items-center justify-center text-center p-5 text-zinc-500">
              <Waves className="w-8 h-8 text-amber-500/40 mb-2" />
              <p className="text-xs">تحدث مباشرة مع «مداد الرحمن» بصوتك أو اكتب سؤالك بالأسفل. الجلسة تدعم الاستمرار والاستئناف التلقائي.</p>
            </div>
          )}

          {transcripts.map((t, idx) => (
            <div key={idx} className={`flex flex-col ${t.sender === 'user' ? 'items-start' : 'items-end'}`}>
              <div className={`p-3 rounded-2xl max-w-[85%] text-xs leading-relaxed ${t.sender === 'user' ? 'bg-emerald-950/60 text-emerald-100 border border-emerald-800/40' : 'bg-amber-950/60 text-amber-100 border border-amber-800/40 font-serif'}`}>
                <span className="font-bold text-[10px] block opacity-70 mb-0.5">{t.sender === 'user' ? 'أنت' : 'مداد الرحمن (Gemini Live)'} • {t.time}</span>
                <p>{t.text}</p>
              </div>
            </div>
          ))}

          {interimUserSpeech && (
            <div className="flex flex-col items-start animate-fade-in">
              <div className="p-3 rounded-2xl max-w-[85%] text-xs leading-relaxed bg-emerald-900/40 text-emerald-200 border border-emerald-700/50 italic">
                <span className="font-bold text-[10px] block text-emerald-400 mb-0.5">أنت (تتحدث الآن...)</span>
                <p>{interimUserSpeech}</p>
              </div>
            </div>
          )}

          {currentModelText && (
            <div className="flex flex-col items-end animate-fade-in">
              <div className="p-3 rounded-2xl max-w-[85%] text-xs leading-relaxed bg-amber-900/40 text-amber-100 border border-amber-700/50 font-serif">
                <span className="font-bold text-[10px] block text-amber-400 mb-0.5">مداد الرحمن (يتحدث الآن...)</span>
                <p>{currentModelText}</p>
              </div>
            </div>
          )}
        </div>

        {/* Quick Text Input for Live Communication */}
        <div className="px-4 py-2 bg-zinc-900/90 border-t border-zinc-800 flex items-center gap-2 shrink-0">
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendTextPrompt()}
            placeholder="أدخل رسالتك المباشرة هنا للتحدث مع مداد الرحمن..."
            className="flex-1 bg-zinc-950 text-amber-100 placeholder-zinc-500 border border-zinc-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
          />
          <button
            onClick={() => handleSendTextPrompt()}
            className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-colors flex items-center gap-1 shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>إرسال</span>
          </button>
        </div>

        {/* Control Action Buttons */}
        <div className="p-2 bg-zinc-900 border-t border-zinc-800 flex items-center justify-center gap-1.5 flex-wrap shrink-0">
          <button
            onClick={toggleMic}
            className={`p-2.5 rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition-all ${isMicActive ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-400 border border-zinc-700'}`}
          >
            {isMicActive ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            <span>{isMicActive ? 'نشط' : 'مكتوم'}</span>
          </button>

          <button
            onClick={() => {
              const nextMute = !isMuted;
              setIsMuted(nextMute);
              if (nextMute && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
                setIsSpeaking(false);
              }
            }}
            className={`p-2.5 rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition-all ${!isMuted ? 'bg-amber-600/20 text-amber-300 border border-amber-500/30' : 'bg-rose-950/50 text-rose-300 border border-rose-800/40'}`}
          >
            {!isMuted ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{!isMuted ? 'صوت' : 'صامت'}</span>
          </button>

          {(connectionState === 'connected' || connectionState === 'connecting' || connectionState === 'reconnecting') && (
            <button
              onClick={isScreenSharing ? stopScreenSharing : startScreenSharing}
              disabled={connectionState !== 'connected'}
              className={`p-2.5 rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition-all border ${isScreenSharing ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-zinc-800 text-indigo-400 border-indigo-900/50 hover:bg-zinc-700'} ${connectionState !== 'connected' ? 'opacity-50' : ''}`}
            >
              {isScreenSharing ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
              <span>{isScreenSharing ? 'إيقاف' : 'شاشة'}</span>
            </button>
          )}

          <button
            onClick={() => handleSendTextPrompt('يا مداد، ما هي الأدوات التي يمكنك التحكم بها في التطبيق؟')}
            className="p-2.5 rounded-xl bg-zinc-800 text-zinc-300 border border-zinc-700 hover:bg-zinc-700 transition-all font-bold text-[10px] flex items-center gap-1.5"
          >
            <Info className="w-4 h-4" />
            <span>الأدوات</span>
          </button>

          {onSendToChat && transcripts.length > 0 && (
            <button
              onClick={() => {
                const summaryText = transcripts.map((t) => `${t.sender === 'user' ? 'المستخدم' : 'مداد'}: ${t.text}`).join('\n');
                onSendToChat(`تفاصيل الجلسة الصوتية المباشرة (Gemini Live):\n\n${summaryText}`);
                onClose();
              }}
              className="p-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 text-white font-bold text-[10px] shadow-md flex items-center gap-1.5 transition-all"
            >
              <MessageSquare className="w-4 h-4" />
              <span>حفظ</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
