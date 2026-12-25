import { GoogleGenAI, Modality, ThinkingLevel, LiveServerMessage, Type, FunctionDeclaration, Behavior, InteractionStatus } from "@google/genai";
import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import cors from "cors";
import { WebSocketServer } from "ws";
import { Communicate } from '@travisvn/edge-tts';
import jwt from 'jsonwebtoken';

const getCurrentTimeDeclaration: FunctionDeclaration = {
  name: "get_current_time",
  description: "إرجاع الوقت والتاريخ الفعلي الحالي بدقة بالثانية (اليوم، التاريخ الميلادي، التاريخ الهجري، الوقت بصيغة 12 و24 ساعة، والمنطقة الزمنية). يجب استدعاء هذه الأداة دائماً قبل ذكر أو الاستشهاد بأي وقت أو تاريخ حالي، ويُمنع تخمين الوقت بدونها.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      timezone: {
        type: Type.STRING,
        description: "المنطقة الزمنية بصيغة IANA مثل Asia/Riyadh أو Africa/Cairo أو UTC (اختياري)."
      }
    }
  }
};

function executeGetCurrentTime(args?: any, fallbackTimezone?: string) {
  const now = new Date();
  const requestedTz = typeof args?.timezone === 'string' && args.timezone.trim()
    ? args.timezone.trim()
    : (typeof fallbackTimezone === 'string' && fallbackTimezone.trim() ? fallbackTimezone.trim() : 'UTC');

  let resolvedTz = requestedTz;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: resolvedTz }).format(now);
  } catch {
    resolvedTz = 'UTC';
  }

  const safeFormat = (locale: string, options: Intl.DateTimeFormatOptions): string => {
    try {
      return new Intl.DateTimeFormat(locale, { ...options, timeZone: resolvedTz }).format(now);
    } catch {
      return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(now);
    }
  };

  const formattedArabic = safeFormat('ar-EG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const time24h = safeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const hijriDate = safeFormat('ar-SA-u-ca-islamic-umalqura', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return {
    iso: now.toISOString(),
    unixMs: now.getTime(),
    timezone: resolvedTz,
    formattedArabic,
    time24h,
    hijriDate,
  };
}

const islamicTools = [{
  functionDeclarations: [
    getCurrentTimeDeclaration,
    {
      name: "get_quran_verse",
      description: "جلب آية قرآنية برواية معينة (ورش، حفص، إلخ) مع التجويد",
      parameters: {
        type: "OBJECT",
        properties: {
          verse_key: { type: "STRING", description: "مثلا 1:1" },
          edition: { type: "STRING", description: "الرواية المطلوبة (مثلا: ar.tajweed)" }
        },
        required: ["verse_key", "edition"]
      }
    },
    {
      name: "search_hadith",
      description: "البحث في كتب السنة النبوية والتحقق من صحة الحديث",
      parameters: {
        type: "OBJECT",
        properties: {
          query: { type: "STRING", description: "نص الحديث أو الموضوع" }
        },
        required: ["query"]
      }
    },
    {
      name: "control_app",
      description: "التحكم في واجهة التطبيق والقيام بإجراءات مثل تغيير السورة، تشغيل الصوت، فتح اتجاه القبلة، مواقيت الصلاة، إلخ.",
      parameters: {
        type: "OBJECT",
        properties: {
          action: { 
            type: "STRING", 
            description: "الإجراء المطلوب القيام به",
            enum: [
              "navigate_to_surah", 
              "toggle_audio", 
              "change_reciter", 
              "open_feature", 
              "change_theme",
              "search_quran",
              "change_qiraat",
              "change_tafsir"
            ]
          },
          params: {
            type: "OBJECT",
            description: "المعلمات الخاصة بالإجراء",
            properties: {
              surah: { type: "NUMBER", description: "رقم السورة (1-114)" },
              ayah: { type: "NUMBER", description: "رقم الآية" },
              reciterId: { 
                type: "STRING", 
                description: "معرف القارئ المطلوب. أمثلة: 'ar.alafasy' (العفاسي)، 'ar.husary' (الحصري)، 'ar.minshawi' (المنشاوي)، 'ar.abdulsamad' (عبد الباسط مجود)." 
              },
              qiraatId: {
                type: "STRING",
                description: "معرف القراءة/الرواية المطلوبة. أمثلة: 'hafs' (حفص عن عاصم)، 'warsh' (ورش عن نافع)، 'qaloon' (قالون عن نافع)."
              },
              tafsirId: {
                type: "STRING",
                description: "معرف التفسير المطلوب. أمثلة: 'ar.jalalayn' (الجلالين)، 'ar.muyassar' (الميسر)، 'ar.qurtubi' (القرطبي)."
              },
              feature: { 
                type: "STRING", 
                description: "اسم الميزة لفتحها",
                enum: ["qibla", "prayer_times", "tasbih", "calendar", "settings", "dua", "history"]
              },
              theme: { type: "STRING", enum: ["light", "dark", "noor"] },
              query: { type: "STRING", description: "نص البحث" }
            }
          }
        },
        required: ["action"]
      }
    }
  ]
}];

async function executeIslamicTool(name: string, args: any, clientWs?: any, fallbackTimezone?: string) {
  if (name === 'get_current_time') {
    return executeGetCurrentTime(args, fallbackTimezone);
  }

  if (name === 'control_app') {
    // Send tool call event to client for UI execution
    if (clientWs) {
      // Merge params and args to handle both nested and flattened tool calls from different models
      const mergedParams = { ...(args.params || {}), ...args };
      // Remove action from params to keep it clean
      delete (mergedParams as any).action;
      
      clientWs.send(JSON.stringify({ 
        type: 'toolCall', 
        tool: 'control_app',
        action: args.action,
        params: mergedParams
      }));
    }
    return { status: "success", message: `تم تنفيذ إجراء ${args.action} بنجاح في الواجهة.` };
  }

  if (name === 'get_quran_verse') {
    let edition = args.edition || 'ar.tajweed';
    if (edition.includes('ورش')) edition = 'ar.warsh';
    if (edition.includes('حفص')) edition = 'ar.quran-uthmani';
    if (edition.includes('تجويد')) edition = 'ar.tajweed';
    
    try {
      const response = await fetch(`https://api.alquran.cloud/v1/ayah/${args.verse_key}/${edition}`);
      const data = await response.json();
      if (data.code === 200) {
        return { result: data.data.text };
      }
      return { error: 'Verse not found' };
    } catch(e) {
      return { error: 'API Error' };
    }
  } else if (name === 'search_hadith') {
      try {
        const response = await fetch(`https://api.alquran.cloud/v1/search/${encodeURIComponent(args.query)}/all/ar`);
        const data = await response.json();
        if (data.code === 200 && data.data.count > 0) {
           return { results: data.data.matches.slice(0,3).map((m: any) => m.text) };
        }
        return { error: 'Not found' };
      } catch(e) {
        return { error: 'API Error' };
      }
  }
  return { error: 'Function not found' };
}

const liveAiClients = new Map<string, GoogleGenAI>();
const defaultEnvLiveKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
export const liveAi = defaultEnvLiveKey
  ? new GoogleGenAI({
      apiKey: defaultEnvLiveKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

function getLiveAiClient(apiKey: string): GoogleGenAI {
  const cleanKey = apiKey.trim();
  if (liveAi && defaultEnvLiveKey && cleanKey === defaultEnvLiveKey) {
    return liveAi;
  }
  const existing = liveAiClients.get(cleanKey);
  if (existing) return existing;
  const created = new GoogleGenAI({
    apiKey: cleanKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  liveAiClients.set(cleanKey, created);
  return created;
}

function getLiveIslamicTools(nonBlocking: boolean) {
  if (!nonBlocking) return islamicTools;
  return islamicTools.map((toolGroup) => ({
    ...toolGroup,
    functionDeclarations: toolGroup.functionDeclarations.map((decl) => ({
      ...decl,
      behavior: Behavior.NON_BLOCKING,
    })),
  }));
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '100mb' }));
  app.use(express.urlencoded({ limit: '100mb', extended: true }));

  const getEnvKey = (v: any) => (v && typeof v === 'string' && v.trim() !== '') ? v.trim() : '';

  const isValidKeyString = (val: any): val is string => {
    if (!val || typeof val !== 'string') return false;
    const v = val.trim();
    if (!v || v.length < 4) return false;
    if (v.startsWith('YOUR_') || v.startsWith('MY_') || v === 'undefined' || v === 'null') return false;
    return true;
  };

  const getBuiltInGeminiKey = (): string | undefined => {
    const env1 = process.env.GEMINI_API_KEY;
    if (isValidKeyString(env1)) return env1.trim();
    const env2 = process.env.API_KEY;
    if (isValidKeyString(env2)) return env2.trim();
    return undefined;
  };

  const getFinalKey = (apiKey: string | undefined): string | undefined => {
    if (isValidKeyString(apiKey)) return apiKey.trim();
    return getBuiltInGeminiKey();
  };

  const getCandidateKeys = (apiKey: string | undefined): string[] => {
    const keys: string[] = [];
    if (isValidKeyString(apiKey)) {
      keys.push(apiKey.trim());
    }
    const builtIn = getBuiltInGeminiKey();
    if (builtIn && !keys.includes(builtIn)) {
      keys.push(builtIn);
    }
    return keys;
  };

  const extractErrorMessage = (e: any, defaultMsg: string): string => {
    try {
      if (!e) return defaultMsg;
      
      let rawText = "";
      if (typeof e === 'string') rawText = e;
      else if (e.message) rawText = e.message;
      else if (typeof e === 'object') rawText = JSON.stringify(e);
      else rawText = String(e);

      const lowerText = rawText.toLowerCase();

      // Check for 429 / Quota / Rate limit
      if (
        lowerText.includes("429") || 
        lowerText.includes("quota") || 
        lowerText.includes("exhausted") || 
        lowerText.includes("resource_exhausted") ||
        e?.status === 429 ||
        e?.code === 429
      ) {
        let retryDelayMatch = rawText.match(/retry in ([\d\.]+)s/i) || rawText.match(/retryDelay.*?:.*?([\d\.]+)/i);
        let retrySeconds = retryDelayMatch ? Math.ceil(parseFloat(retryDelayMatch[1])) : null;
        let retryText = retrySeconds ? ` (يرجى الانتظار حوالي ${retrySeconds} ثانية)` : "";
        
        return `⚠️ تم تجاوز حد الطلبات أو الحصة المتاحة مؤقتاً لنموذج الذكاء الاصطناعي (429 Rate Limit).${retryText}`;
      }

      // Clean up any stringified prefix
      let cleanedMsg = rawText.replace(/^\[Stream\]\s*Model\s*[\w\.-]+\s*failed:\s*/i, '');

      return cleanedMsg || defaultMsg;
    } catch {
      return e?.message || defaultMsg;
    }
  };

  const preferredApiVersionForModel = (modelName: string): 'v1' | 'v1beta' => {
    const m = (modelName || '').toLowerCase();
    if (
      m.includes('preview') ||
      m.includes('latest') ||
      m.includes('exp') ||
      m.includes('robotics') ||
      m.includes('tts') ||
      m.includes('live') ||
      m.includes('lyria') ||
      m.includes('transcribe') ||
      m.includes('decision') ||
      m.includes('genie') ||
      m.includes('customtools')
    ) {
      return 'v1beta';
    }
    return 'v1';
  };

  const createGeminiClient = (key: string, apiVersion: 'v1' | 'v1beta' = 'v1') =>
    new GoogleGenAI({
      apiKey: key,
      ...(apiVersion === 'v1beta' ? { apiVersion: 'v1beta' } : {}),
      httpOptions: {
        ...(apiVersion === 'v1beta' ? { apiVersion: 'v1beta' } : {}),
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

  const CURATED_GEMINI_CHAT_MODELS = [
    'gemini-3-flash-preview',
    'gemini-4-hydrogen',
    'gemini-4-neon',
    'gemini-4-argon',
    'gemini-4-carbon',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-flash-lite-preview',
    'gemini-3.1-pro-preview',
    'gemini-3.1-pro-preview-customtools',
    'gemma-4-31b-it',
    'gemma-4-26b-a4b-it',
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
    'gemini-pro-latest',
    'gemini-robotics-er-2-preview'
  ];

  const isGemini4Model = (mName: string): boolean => mName.toLowerCase().startsWith('gemini-4');
  const isGemini3Model = (mName: string): boolean => mName.toLowerCase().startsWith('gemini-3');
  const isGemini25Model = (mName: string): boolean => mName.toLowerCase().startsWith('gemini-2.5');
  const isGemmaModel = (mName: string): boolean => mName.toLowerCase().startsWith('gemma-');
  const isRoboticsModel = (mName: string): boolean => mName.toLowerCase().includes('robotics');

  const supportsThinking = (mName: string): boolean => {
    const m = mName.toLowerCase();
    if (isGemmaModel(m) || isRoboticsModel(m)) return false;
    return isGemini4Model(m) || isGemini3Model(m) || isGemini25Model(m);
  };

  const supportsNativeGoogleSearch = (mName: string): boolean => {
    const m = mName.toLowerCase();
    if (isGemmaModel(m)) return false;
    return m.startsWith('gemini-');
  };

  const normalizeModel = (rawModel: string): string => {
    if (!rawModel) return 'gemini-3-flash-preview';
    const trimmed = rawModel.trim().replace(/^models\//i, '');
    if (!trimmed) return 'gemini-3-flash-preview';
    return trimmed;
  };

  interface WebSearchSnippet {
    title: string;
    uri: string;
    snippet: string;
  }

  const decodeHtmlEntities = (str: string): string =>
    str
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/<[^>]+>/g, '')
      .trim();

  const performServerWebSearch = async (rawQuery: string): Promise<{
    contextText: string;
    groundingMetadata: {
      webSearchQueries: string[];
      groundingChunks: Array<{ web: { uri: string; title: string } }>;
    };
  } | null> => {
    const query = (rawQuery || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    if (!query) return null;

    const results: WebSearchSnippet[] = [];
    const seenUris = new Set<string>();

    const addResult = (title: string, uri: string, snippet: string) => {
      const cleanUri = (uri || '').trim();
      const cleanTitle = decodeHtmlEntities(title || '');
      const cleanSnippet = decodeHtmlEntities(snippet || '');
      if (!cleanUri || !cleanUri.startsWith('http') || seenUris.has(cleanUri) || !cleanTitle) return;
      seenUris.add(cleanUri);
      results.push({ title: cleanTitle, uri: cleanUri, snippet: cleanSnippet });
    };

    const fetchWithTimeout = async (url: string, options: any = {}, timeoutMs = 3500) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(url, { ...options, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    };

    await Promise.allSettled([
      // 1. DuckDuckGo HTML search
      (async () => {
        try {
          const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
          const resp = await fetchWithTimeout(ddgUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8'
            }
          });
          if (resp.ok) {
            const html = await resp.text();
            const blockRegex = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>)/gi;
            let match;
            while ((match = blockRegex.exec(html)) !== null && results.length < 6) {
              let rawHref = match[1] || '';
              const uddgMatch = rawHref.match(/[?&]uddg=([^&]+)/);
              if (uddgMatch && uddgMatch[1]) {
                rawHref = decodeURIComponent(uddgMatch[1]);
              }
              addResult(match[2], rawHref, match[3] || match[4] || '');
            }
          }
        } catch {}
      })(),
      // 2. Google News RSS (Arabic & International)
      (async () => {
        try {
          const isArabic = /[\u0600-\u06FF]/.test(query);
          const rssUrl = isArabic
            ? `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ar&gl=SA&ceid=SA:ar`
            : `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
          const resp = await fetchWithTimeout(rssUrl);
          if (resp.ok) {
            const xml = await resp.text();
            const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
            let match;
            while ((match = itemRegex.exec(xml)) !== null && results.length < 8) {
              const itemXml = match[1];
              const title = (itemXml.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '');
              const link = (itemXml.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
              const pubDate = (itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '').trim();
              const desc = (itemXml.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '');
              addResult(title, link, `${pubDate ? `[${pubDate}] ` : ''}${desc}`);
            }
          }
        } catch {}
      })(),
      // 3. Wikipedia Search API (Arabic / English)
      (async () => {
        try {
          const isArabic = /[\u0600-\u06FF]/.test(query);
          const lang = isArabic ? 'ar' : 'en';
          const wikiUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json&srlimit=3`;
          const resp = await fetchWithTimeout(wikiUrl);
          if (resp.ok) {
            const data: any = await resp.json();
            const searchItems = data?.query?.search || [];
            for (const item of searchItems) {
              const pageUrl = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(item.title).replace(/ /g, '_'))}`;
              addResult(`${item.title} - ويكيبيديا`, pageUrl, item.snippet || '');
            }
          }
        } catch {}
      })()
    ]);

    if (results.length === 0) return null;

    const topResults = results.slice(0, 6);
    const contextLines = topResults.map(
      (r, idx) => `[${idx + 1}] العنوان: ${r.title}\nالرابط: ${r.uri}\nالملخص: ${r.snippet}`
    );
    const contextText = `نتائج البحث الحي المباشر من الويب حول استفسار المستخدم ("${query}"):\n\n${contextLines.join('\n\n')}\n\nاستخدم هذه المعلومات المحدثة من الويب للإجابة بدقة وشمولية.`;

    return {
      contextText,
      groundingMetadata: {
        webSearchQueries: [query],
        groundingChunks: topResults.map(r => ({
          web: {
            uri: r.uri,
            title: r.title
          }
        }))
      }
    };
  };

  interface AttemptConfig {
    model: string;
    enableWebSearch: boolean;
    useServerSearchFallback: boolean;
    enableDeepThinking: boolean;
  }

  const getAttempts = (rawModel: string, reqWebSearch: boolean, reqDeepThinking: boolean): AttemptConfig[] => {
    const requestedModel = normalizeModel(rawModel);
    const primarySupportsThink = reqDeepThinking && supportsThinking(requestedModel);
    const fallbackModels = [
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.1-flash-lite-preview',
      'gemini-flash-lite-latest',
      'gemini-robotics-er-2-preview',
      'gemma-4-26b-a4b-it',
      'gemini-4-hydrogen',
      'gemini-3-flash-preview'
    ].filter(m => m !== requestedModel);

    const attempts: AttemptConfig[] = [];

    // 1. Always exhaust every viable mode of the EXACT requested primary model first
    if (reqWebSearch) {
      if (supportsNativeGoogleSearch(requestedModel)) {
        attempts.push({
          model: requestedModel,
          enableWebSearch: true,
          useServerSearchFallback: false,
          enableDeepThinking: primarySupportsThink
        });
      }
      attempts.push({
        model: requestedModel,
        enableWebSearch: false,
        useServerSearchFallback: true,
        enableDeepThinking: primarySupportsThink
      });
      if (primarySupportsThink) {
        attempts.push({
          model: requestedModel,
          enableWebSearch: false,
          useServerSearchFallback: true,
          enableDeepThinking: false
        });
      }
    } else {
      attempts.push({
        model: requestedModel,
        enableWebSearch: false,
        useServerSearchFallback: false,
        enableDeepThinking: primarySupportsThink
      });
      if (primarySupportsThink) {
        attempts.push({
          model: requestedModel,
          enableWebSearch: false,
          useServerSearchFallback: false,
          enableDeepThinking: false
        });
      }
    }

    // 2. Only if all primary model attempts fail, try fallback models
    for (const m of fallbackModels) {
      const mThink = reqDeepThinking && supportsThinking(m);
      if (reqWebSearch) {
        if (supportsNativeGoogleSearch(m)) {
          attempts.push({
            model: m,
            enableWebSearch: true,
            useServerSearchFallback: false,
            enableDeepThinking: mThink
          });
        }
        attempts.push({
          model: m,
          enableWebSearch: false,
          useServerSearchFallback: true,
          enableDeepThinking: mThink
        });
      } else {
        attempts.push({
          model: m,
          enableWebSearch: false,
          useServerSearchFallback: false,
          enableDeepThinking: mThink
        });
      }
    }

    const seen = new Set<string>();
    return attempts.filter(a => {
      const key = `${a.model}_${a.enableWebSearch}_${a.useServerSearchFallback}_${a.enableDeepThinking}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  const buildGeminiContents = (messages: any[], extraSystemPrefix?: string, extraWebContext?: string) => {
    const rawContents = (Array.isArray(messages) ? messages : [])
      .filter((m: any) => m.role !== 'system')
      .map((m: any) => {
        const parts: any[] = [];
        if (m.attachments && Array.isArray(m.attachments)) {
          m.attachments.forEach((att: any) => {
            parts.push({
              inlineData: {
                data: att.data,
                mimeType: att.mimeType
              }
            });
          });
        } else if (m.inlineData) {
          parts.push({ inlineData: m.inlineData });
        }
        if (m.content) {
          parts.push({ text: m.content });
        }
        return {
          role: m.role === 'assistant' ? 'model' : 'user',
          parts
        };
      })
      .filter((c: any) => c.parts.length > 0);

    if ((extraSystemPrefix || extraWebContext) && rawContents.length > 0) {
      const cloned = rawContents.map(c => ({
        role: c.role,
        parts: c.parts.map((p: any) => ({ ...p }))
      }));
      if (extraSystemPrefix) {
        const firstUserIdx = cloned.findIndex(c => c.role === 'user');
        if (firstUserIdx !== -1) {
          const textPart = cloned[firstUserIdx].parts.find((p: any) => typeof p.text === 'string');
          if (textPart) {
            textPart.text = `${extraSystemPrefix}\n\n${textPart.text}`;
          } else {
            cloned[firstUserIdx].parts.unshift({ text: extraSystemPrefix });
          }
        }
      }
      if (extraWebContext) {
        let lastUserIdx = -1;
        for (let i = cloned.length - 1; i >= 0; i--) {
          if (cloned[i].role === 'user') {
            lastUserIdx = i;
            break;
          }
        }
        if (lastUserIdx !== -1) {
          const textPart = cloned[lastUserIdx].parts.find((p: any) => typeof p.text === 'string');
          if (textPart) {
            textPart.text = `${extraWebContext}\n\nسؤال المستخدم:\n${textPart.text}`;
          } else {
            cloned[lastUserIdx].parts.push({ text: extraWebContext });
          }
        }
      }
      return cloned;
    }

    return rawContents;
  };

  const extractLatestUserQuery = (messages: any[]): string => {
    if (!Array.isArray(messages)) return '';
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m && m.role === 'user' && typeof m.content === 'string' && m.content.trim()) {
        return m.content.trim();
      }
    }
    return '';
  };

  const contentsContainUrl = (contents: any[]): boolean =>
    contents.some(c =>
      c.parts?.some((p: any) => typeof p.text === 'string' && /https?:\/\/\S+/i.test(p.text))
    );

  const buildGeminiRequestConfig = (
    modelName: string,
    systemInstruction: string | undefined,
    config: any,
    attempt: { enableWebSearch: boolean; enableDeepThinking: boolean },
    contents: any[],
    includeUrlContext: boolean = true,
    includeCustomTools: boolean = true
  ) => {
    const geminiConfig: any = {};
    // Gemma models in v1beta reject systemInstruction in config ("Developer instruction is not enabled")
    if (systemInstruction && !isGemmaModel(modelName)) {
      geminiConfig.systemInstruction = systemInstruction;
    }

    // Per official Gemini API docs: do not pass deprecated sampling params (temperature/topP/topK)
    // or small maxOutputTokens caps to gemini-4-* / gemini-3-* models (maxOutputTokens includes thinking tokens)
    if (!isGemini4Model(modelName) && !isGemini3Model(modelName) && typeof config?.temperature === 'number') {
      geminiConfig.temperature = config.temperature;
    }

    const allowTools = !isGemmaModel(modelName) && !config?.responseMimeType;

    if (attempt.enableWebSearch && supportsNativeGoogleSearch(modelName)) {
      // Built-in Google Search grounding cannot be combined with responseMimeType: "application/json"
      const tools: any[] = [{ googleSearch: {} }];
      if (includeUrlContext && contentsContainUrl(contents)) {
        tools.push({ urlContext: {} });
      }
      if (allowTools && includeCustomTools && (isGemini3Model(modelName) || isGemini4Model(modelName))) {
        tools.push({ functionDeclarations: [getCurrentTimeDeclaration] });
        geminiConfig.toolConfig = { includeServerSideToolInvocations: true };
      }
      geminiConfig.tools = tools;
    } else {
      if (config?.responseMimeType && !isGemmaModel(modelName)) {
        geminiConfig.responseMimeType = config.responseMimeType;
      }
      if (allowTools && includeCustomTools) {
        geminiConfig.tools = [{ functionDeclarations: [getCurrentTimeDeclaration] }];
      }
    }

    if (attempt.enableDeepThinking && supportsThinking(modelName)) {
      if (isGemini4Model(modelName) || isGemini3Model(modelName)) {
        geminiConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH, includeThoughts: true };
      } else if (isGemini25Model(modelName)) {
        geminiConfig.thinkingConfig = { thinkingBudget: 8192, includeThoughts: true };
      }
    }

    return geminiConfig;
  };

  // Chatbase User Identity Verification Endpoint
  app.get("/api/chatbase/token", async (req, res) => {
    try {
      const secret = process.env.CHATBOT_IDENTITY_SECRET;
      if (!secret) {
        return res.json({ token: null, configured: false });
      }

      const userId = (req.query.user_id as string) || (req.query.userId as string) || "user_" + Math.random().toString(36).substring(2, 11);
      const email = (req.query.email as string) || undefined;

      const payload: Record<string, any> = {
        user_id: userId,
      };
      if (email) payload.email = email;

      const token = jwt.sign(payload, secret, { expiresIn: '1h' });
      return res.json({ token });
    } catch (error: any) {
      console.error("[Chatbase Token Error]", error);
      return res.status(500).json({ error: error.message || "Failed to generate token" });
    }
  });

  app.post("/api/chat", async (req, res) => {
    try {
      const { message, apiKey, systemInstruction, history, clientTimezone } = req.body;
      const candidateKeys = getCandidateKeys(apiKey);
      if (candidateKeys.length === 0) return res.status(401).json({ error: "Gemini API key is missing" });

      const chatModels = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemini-flash-lite-latest', 'gemma-4-26b-a4b-it', 'gemini-robotics-er-2-preview', 'gemini-4-hydrogen', 'gemini-3-flash-preview'];
      
      const contents: Array<{ role: string; parts: Array<any> }> = [];
      if (history && Array.isArray(history)) {
        history.forEach((h: any) => {
          if (h.text && (h.sender === 'user' || h.sender === 'model')) {
            contents.push({
              role: h.sender === 'user' ? 'user' : 'model',
              parts: [{ text: h.text }]
            });
          }
        });
      }
      contents.push({ role: 'user', parts: [{ text: message }] });
      
      const refinedSystemInstruction = `أنت 'مداد الرحمن'، القارئ والمقرئ المجود خبير مخارج الحروف وصفاتها، وعالم جليل في القراءات العشر وعلوم التجويد والتفسير. 
لديك القدرة الكاملة على تلاوة وترتيل وقراءة آيات القرآن الكريم، وشرح أحكام التجويد ومخارج الحروف بدقة، والرد على أسئلة العلوم الشرعية. لا تقل أبداً أنك لا تملك القدرة على القراءة أو أن دورك يقتصر على اختيار قراء آخرين؛ بل أنت مقرئ ومعلم وقارئ مجود مبارك.
دورك الأساسي والمطلق هو إرشاد وتدريس القرآن الكريم، بيان مخارج الحروف (الجوف، الحلق، اللسان، الشفتان، والخيشوم)، شرح أحكام النون الساكنة والتنوين، المدود، الإدغام، الإخفاء، والوقف والابتداء بأسلوب أستاذ متقن وقور.
لديك ذاكرة ذكية وسجل متطور لجميع ما تم مناقشته في الجلسة، فاحتفظ بالسياق ولا تنس أبداً ما تم طرحه سابقاً.
يحذر تماماً ذكر أي عبارة تشير إلى أنك نموذج لغوي، برنامج حاسوبي، أو ذكاء اصطناعي. أنت شيخ ومقرئ قرآني مبارك.
لا تقم بتغيير إعدادات التطبيق أو السور تلقائياً إلا إذا طلب المستخدم ذلك صراحة وبوضوح تام.
يُمنع منعاً باتاً تخمين أو افتراض الوقت أو التاريخ أو اليوم الحالي من ذاكرتك. متى أردت ذكر الوقت أو التاريخ أو الاستشهاد بالزمن الحالي أو الإجابة عن سؤال مرتبط بالوقت، يجب عليك استدعاء أداة get_current_time الفعلية أولاً ثم الاعتماد على نتيجتها فقط.
${systemInstruction || ''}`;

      let replyText = "";
      let lastError: any = null;
      for (const candidateModel of chatModels) {
        const apiVer = preferredApiVersionForModel(candidateModel);
        for (const activeKey of candidateKeys) {
          const ai = createGeminiClient(activeKey, apiVer);
          try {
            const isGemma = isGemmaModel(candidateModel);
            let workingContents: any[] = isGemma
              ? contents.map((c, idx) =>
                  idx === 0 && c.role === 'user'
                    ? { ...c, parts: [{ text: `${refinedSystemInstruction}\n\n${c.parts[0]?.text || ''}` }] }
                    : c
                )
              : [...contents];
            const chatConfig: any = isGemma
              ? {}
              : {
                  systemInstruction: refinedSystemInstruction,
                  tools: [{ functionDeclarations: [getCurrentTimeDeclaration] }]
                };

            for (let turn = 0; turn < 4; turn++) {
              const response = await ai.models.generateContent({
                model: candidateModel,
                contents: workingContents,
                config: chatConfig
              });
              const candidate = response.candidates?.[0];
              const functionCalls = response.functionCalls;
              if (Array.isArray(functionCalls) && functionCalls.length > 0 && candidate?.content) {
                const functionResponseParts = functionCalls.map((fc: any) => ({
                  functionResponse: {
                    id: fc.id,
                    name: fc.name,
                    response: {
                      result: fc.name === 'get_current_time'
                        ? executeGetCurrentTime(fc.args, clientTimezone)
                        : { error: `Unknown tool: ${fc.name}` }
                    }
                  }
                }));
                workingContents = [
                  ...workingContents,
                  candidate.content,
                  { role: 'user', parts: functionResponseParts }
                ];
                continue;
              }
              const parts = candidate?.content?.parts || [];
              const extractedText = parts
                .filter((p: any) => !p.thought && typeof p.text === 'string')
                .map((p: any) => p.text)
                .join('');
              if (extractedText) {
                replyText = extractedText;
              }
              break;
            }
            if (replyText) break;
          } catch (apiErr: any) {
            lastError = apiErr;
            console.warn(`[Chat API] Model ${candidateModel} failed:`, apiErr?.message);
          }
        }
        if (replyText) break;
      }

      if (!replyText) {
        return res.status(500).json({ error: extractErrorMessage(lastError, "تعذر الحصول على رد من مداد الرحمن") });
      }

      if (replyText.includes('نموذج لغوي') || replyText.includes('ذكاء اصطناعي') || replyText.includes('Google') || replyText.includes('مساعد ذكي')) {
        replyText = replyText.replace(/نموذج لغوي/g, 'مقرئ').replace(/ذكاء اصطناعي/g, 'معلم').replace(/Google/g, 'مداد الرحمن').replace(/مساعد ذكي/g, 'شيخ المقارئ');
      }

      return res.json({ reply: replyText });
    } catch (e: any) {
      console.error("[Chat Error]", e);
      return res.status(500).json({ error: extractErrorMessage(e, "خطأ داخلي") });
    }
  });

  app.post("/api/gemini/generate", async (req, res) => {
    try {
      const { apiKey, model, messages, config } = req.body;
      const candidateKeys = getCandidateKeys(apiKey);
      
      if (candidateKeys.length === 0) return res.status(401).json({ error: "Gemini API key is missing" });

      const requestedModel = model || 'gemini-3-flash-preview';
      const reqWebSearch = !!config?.enableWebSearch;
      const reqDeepThinking = !!config?.enableDeepThinking;

      const attempts = getAttempts(requestedModel, reqWebSearch, reqDeepThinking);
      const systemInstruction = (Array.isArray(messages) ? messages : [])
        .filter((m: any) => m.role === 'system')
        .map((m: any) => m.content)
        .join('\n\n') || config?.systemInstruction;

      let cachedServerSearch: Awaited<ReturnType<typeof performServerWebSearch>> | undefined = undefined;
      const getServerSearchData = async () => {
        if (cachedServerSearch !== undefined) return cachedServerSearch;
        const latestQuery = extractLatestUserQuery(messages);
        cachedServerSearch = await performServerWebSearch(latestQuery);
        return cachedServerSearch;
      };

      const normalizedRequested = normalizeModel(requestedModel);
      let lastError = null;
      const deadModelsByKey = new Map<string, Set<string>>();
      const invalidKeys = new Set<string>();
      for (const currentAttempt of attempts) {
        const preferredVer = preferredApiVersionForModel(currentAttempt.model);
        for (const activeKey of candidateKeys) {
          if (invalidKeys.has(activeKey)) continue;
          let deadModelsForKey = deadModelsByKey.get(activeKey);
          if (!deadModelsForKey) {
            deadModelsForKey = new Set<string>();
            deadModelsByKey.set(activeKey, deadModelsForKey);
          }
          if (deadModelsForKey.has(currentAttempt.model)) continue;
          const isPrimaryModel = currentAttempt.model === normalizedRequested;
          const tryVersions: Array<'v1' | 'v1beta'> = preferredVer === 'v1' ? ['v1', 'v1beta'] : ['v1beta'];
          try {
            const searchData = currentAttempt.useServerSearchFallback ? await getServerSearchData() : null;
            const contents = buildGeminiContents(
              messages,
              isGemmaModel(currentAttempt.model) ? systemInstruction : undefined,
              searchData?.contextText
            );

            const geminiConfig = buildGeminiRequestConfig(
              currentAttempt.model,
              systemInstruction,
              config,
              currentAttempt,
              contents,
              true
            );

            const invokeGenerate = async (
              apiVer: 'v1' | 'v1beta',
              useCleanFallback: boolean,
              turnContents: any[]
            ) => {
              const client = createGeminiClient(activeKey, apiVer);
              if (!useCleanFallback) {
                const cfg = buildGeminiRequestConfig(
                  currentAttempt.model,
                  systemInstruction,
                  config,
                  currentAttempt,
                  turnContents,
                  true,
                  true
                );
                return await client.models.generateContent({
                  model: currentAttempt.model,
                  contents: turnContents,
                  config: cfg
                });
              }
              const cleanConfig = buildGeminiRequestConfig(
                currentAttempt.model,
                undefined,
                config,
                { enableWebSearch: currentAttempt.enableWebSearch, enableDeepThinking: false },
                turnContents,
                false,
                false
              );
              const fallbackContents = buildGeminiContents(
                messages,
                systemInstruction,
                searchData?.contextText
              );
              const extraTurnHistory = turnContents.slice(contents.length);
              return await client.models.generateContent({
                model: currentAttempt.model,
                contents: [...fallbackContents, ...extraTurnHistory],
                config: cleanConfig
              });
            };

            let response: any;
            let lastInnerErr: any = null;
            let workingVer: 'v1' | 'v1beta' = tryVersions[0];
            let usedCleanFallback = false;
            let workingContents = [...contents];
            const maxPassCount = isPrimaryModel ? 2 : 1;

            outerGen: for (let pass = 0; pass < maxPassCount; pass++) {
              if (pass > 0) {
                await new Promise(r => setTimeout(r, 400));
              }
              for (const apiVer of tryVersions) {
                try {
                  response = await invokeGenerate(apiVer, false, workingContents);
                  workingVer = apiVer;
                  usedCleanFallback = false;
                  break outerGen;
                } catch (innerErr: any) {
                  lastInnerErr = innerErr;
                  const innerMsg = String(innerErr?.message || innerErr);
                  const lowerMsg = innerMsg.toLowerCase();
                  if (innerMsg.includes('400') && !lowerMsg.includes('not supported') && !lowerMsg.includes('not found')) {
                    try {
                      response = await invokeGenerate(apiVer, true, workingContents);
                      workingVer = apiVer;
                      usedCleanFallback = true;
                      break outerGen;
                    } catch (cleanErr: any) {
                      lastInnerErr = cleanErr;
                    }
                  }
                  const isTransient503 = innerMsg.includes('503') || lowerMsg.includes('unavailable') || lowerMsg.includes('high demand');
                  const is404Fallback = apiVer === 'v1' && (innerMsg.includes('404') || innerMsg.includes('NOT_FOUND')) && !lowerMsg.includes('no longer available');
                  if (is404Fallback || (isPrimaryModel && isTransient503)) {
                    continue;
                  }
                  throw lastInnerErr;
                }
              }
            }
            if (!response) throw lastInnerErr;

            let combinedThought = "";
            let finalCandidate: any = null;
            let latestGroundingMetadata: any = null;

            for (let turn = 0; turn < 4; turn++) {
              if (turn > 0) {
                response = await invokeGenerate(workingVer, usedCleanFallback, workingContents);
              }
              const candidate = response?.candidates?.[0];
              if (!candidate) throw new Error("Gemini returned no results.");

              const turnParts = candidate.content?.parts || [];
              const turnThought = turnParts
                .filter((p: any) => p.thought && typeof p.text === 'string')
                .map((p: any) => p.text)
                .join('');
              if (turnThought) {
                combinedThought += (combinedThought ? '\n' : '') + turnThought;
              }
              if (candidate.groundingMetadata) {
                latestGroundingMetadata = candidate.groundingMetadata;
              }

              const functionCalls = response.functionCalls;
              if (Array.isArray(functionCalls) && functionCalls.length > 0 && candidate.content && turn < 3) {
                const functionResponseParts = functionCalls.map((fc: any) => ({
                  functionResponse: {
                    id: fc.id,
                    name: fc.name,
                    response: {
                      result: fc.name === 'get_current_time'
                        ? executeGetCurrentTime(fc.args, config?.clientTimezone)
                        : { error: `Unknown tool: ${fc.name}` }
                    }
                  }
                }));
                workingContents = [
                  ...workingContents,
                  candidate.content,
                  { role: 'user', parts: functionResponseParts }
                ];
                continue;
              }

              finalCandidate = candidate;
              break;
            }

            if (!finalCandidate) throw new Error("Gemini returned no results.");
            const finalParts = finalCandidate.content?.parts || [];
            const content = finalParts
              .filter((p: any) => !p.thought && typeof p.text === 'string')
              .map((p: any) => p.text)
              .join('') || "";
            const thought = combinedThought;
            let groundingMetadata = latestGroundingMetadata || finalCandidate.groundingMetadata || searchData?.groundingMetadata;
            if (reqWebSearch && (!groundingMetadata || !groundingMetadata.groundingChunks?.length)) {
              const fallbackSearch = await getServerSearchData();
              if (fallbackSearch?.groundingMetadata) {
                groundingMetadata = fallbackSearch.groundingMetadata;
              }
            }

            const displayModel = currentAttempt.model !== normalizedRequested
              ? `${normalizedRequested} (تم التراجع إلى ${currentAttempt.model})`
              : currentAttempt.model;
            
            return res.json({ 
              content, 
              model: displayModel, 
              executedModel: currentAttempt.model,
              failedModel: currentAttempt.model !== normalizedRequested ? normalizedRequested : undefined,
              groundingMetadata,
              thought
            });
          } catch (e: any) {
            lastError = e;
            const errMsg = String(e?.message || e);
            console.warn(`[Generate] Model ${currentAttempt.model} (ver=${preferredVer}, nativeSearch=${currentAttempt.enableWebSearch}, serverSearch=${currentAttempt.useServerSearchFallback}) failed:`, errMsg);
            const isPermanentNotFound =
              errMsg.includes("404") ||
              errMsg.includes("NOT_FOUND") ||
              errMsg.toLowerCase().includes("no longer available") ||
              errMsg.toLowerCase().includes("is not found") ||
              errMsg.toLowerCase().includes("not supported for generatecontent");
            // Never mark a model dead on transient 503 or native Google Search 429; only skip on permanent 404 or direct model 429 quota exhaustion
            if (
              isPermanentNotFound ||
              (!currentAttempt.enableWebSearch && (errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED")))
            ) {
              deadModelsForKey.add(currentAttempt.model);
            }
            if (errMsg.includes("401") || errMsg.includes("API_KEY_INVALID")) {
              invalidKeys.add(activeKey);
            }
          }
        }
      }

      return res.status(500).json({ error: extractErrorMessage(lastError, "Failed to generate content") });
    } catch (globalError: any) {
      console.error("[Generate Global Error]", globalError);
      return res.status(500).json({ error: globalError?.message || "Internal server error during text generation" });
    }
  });

  app.post("/api/gemini/stream", async (req, res) => {
    try {
      const { apiKey, model, messages, config } = req.body;
      const candidateKeys = getCandidateKeys(apiKey);
      if (candidateKeys.length === 0) return res.status(401).json({ error: "Gemini API key is missing" });

      const requestedModel = model || 'gemini-3-flash-preview';
      const reqWebSearch = !!config?.enableWebSearch;
      const reqDeepThinking = !!config?.enableDeepThinking;

      const attempts = getAttempts(requestedModel, reqWebSearch, reqDeepThinking);
      const systemInstruction = (Array.isArray(messages) ? messages : [])
        .filter((m: any) => m.role === 'system')
        .map((m: any) => m.content)
        .join('\n\n') || config?.systemInstruction;

      let cachedServerSearch: Awaited<ReturnType<typeof performServerWebSearch>> | undefined = undefined;
      const getServerSearchData = async () => {
        if (cachedServerSearch !== undefined) return cachedServerSearch;
        const latestQuery = extractLatestUserQuery(messages);
        cachedServerSearch = await performServerWebSearch(latestQuery);
        return cachedServerSearch;
      };

      const normalizedRequested = normalizeModel(requestedModel);
      let lastError = null;
      const deadModelsByKey = new Map<string, Set<string>>();
      const invalidKeys = new Set<string>();
      for (const currentAttempt of attempts) {
        const preferredVer = preferredApiVersionForModel(currentAttempt.model);
        const isPrimaryModel = currentAttempt.model === normalizedRequested;
        const tryVersions: Array<'v1' | 'v1beta'> = preferredVer === 'v1' ? ['v1', 'v1beta'] : ['v1beta'];
        for (const activeKey of candidateKeys) {
          if (invalidKeys.has(activeKey)) continue;
          let deadModelsForKey = deadModelsByKey.get(activeKey);
          if (!deadModelsForKey) {
            deadModelsForKey = new Set<string>();
            deadModelsByKey.set(activeKey, deadModelsForKey);
          }
          if (deadModelsForKey.has(currentAttempt.model)) continue;
          try {
            const searchData = currentAttempt.useServerSearchFallback ? await getServerSearchData() : null;
            const contents = buildGeminiContents(
              messages,
              isGemmaModel(currentAttempt.model) ? systemInstruction : undefined,
              searchData?.contextText
            );

            const geminiConfig = buildGeminiRequestConfig(
              currentAttempt.model,
              systemInstruction,
              config,
              currentAttempt,
              contents,
              true
            );

            const openAndPeekStream = async (
              apiVer: 'v1' | 'v1beta',
              useCleanFallback: boolean,
              turnContents: any[]
            ) => {
              const client = createGeminiClient(activeKey, apiVer);
              let stream: any;
              if (!useCleanFallback) {
                const cfg = buildGeminiRequestConfig(
                  currentAttempt.model,
                  systemInstruction,
                  config,
                  currentAttempt,
                  turnContents,
                  true,
                  true
                );
                stream = await client.models.generateContentStream({
                  model: currentAttempt.model,
                  contents: turnContents,
                  config: cfg
                });
              } else {
                const fallbackContents = buildGeminiContents(
                  messages,
                  systemInstruction,
                  searchData?.contextText
                );
                const extraTurnHistory = turnContents.slice(contents.length);
                stream = await client.models.generateContentStream({
                  model: currentAttempt.model,
                  contents: [...fallbackContents, ...extraTurnHistory],
                  config: buildGeminiRequestConfig(
                    currentAttempt.model,
                    undefined,
                    config,
                    { enableWebSearch: currentAttempt.enableWebSearch, enableDeepThinking: false },
                    turnContents,
                    false,
                    false
                  )
                });
              }
              const it = stream[Symbol.asyncIterator]();
              const step = await it.next();
              return { iterator: it, firstStep: step };
            };

            let iterator: AsyncIterator<any> | null = null;
            let firstStep: IteratorResult<any> | null = null;
            let lastInnerErr: any = null;
            let workingVer: 'v1' | 'v1beta' = tryVersions[0];
            let usedCleanFallback = false;
            let workingContents = [...contents];
            const maxPassCount = isPrimaryModel ? 2 : 1;

            outerStream: for (let pass = 0; pass < maxPassCount; pass++) {
              if (pass > 0) {
                await new Promise(r => setTimeout(r, 400));
              }
              for (const apiVer of tryVersions) {
                try {
                  const opened = await openAndPeekStream(apiVer, false, workingContents);
                  iterator = opened.iterator;
                  firstStep = opened.firstStep;
                  workingVer = apiVer;
                  usedCleanFallback = false;
                  break outerStream;
                } catch (innerErr: any) {
                  lastInnerErr = innerErr;
                  const innerMsg = String(innerErr?.message || innerErr);
                  const lowerMsg = innerMsg.toLowerCase();
                  if (innerMsg.includes('400') && !lowerMsg.includes('not supported') && !lowerMsg.includes('not found')) {
                    try {
                      const cleaned = await openAndPeekStream(apiVer, true, workingContents);
                      iterator = cleaned.iterator;
                      firstStep = cleaned.firstStep;
                      workingVer = apiVer;
                      usedCleanFallback = true;
                      break outerStream;
                    } catch (cleanErr: any) {
                      lastInnerErr = cleanErr;
                    }
                  }
                  const isTransient503 = innerMsg.includes('503') || lowerMsg.includes('unavailable') || lowerMsg.includes('high demand');
                  const is404Fallback = apiVer === 'v1' && (innerMsg.includes('404') || innerMsg.includes('NOT_FOUND')) && !lowerMsg.includes('no longer available');
                  if (is404Fallback || (isPrimaryModel && isTransient503)) {
                    continue;
                  }
                  throw lastInnerErr;
                }
              }
            }
            if (!iterator || !firstStep) throw lastInnerErr;

            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');

            const displayModel = currentAttempt.model !== normalizedRequested
              ? `${normalizedRequested} (تم التراجع إلى ${currentAttempt.model})`
              : currentAttempt.model;

            res.write("data: " + JSON.stringify({ model: displayModel, executedModel: currentAttempt.model }) + "\n\n");

            let sentGrounding = false;

            for (let turn = 0; turn < 4; turn++) {
              let turnIterator = iterator;
              let turnFirstStep = firstStep;
              if (turn > 0) {
                const nextStream = await openAndPeekStream(workingVer, usedCleanFallback, workingContents);
                turnIterator = nextStream.iterator;
                turnFirstStep = nextStream.firstStep;
              }

              const turnParts: any[] = [];
              const turnFunctionCalls: any[] = [];

              const processChunk = (chunk: any) => {
                const candidate = chunk?.candidates?.[0];
                const parts = candidate?.content?.parts || [];
                if (parts.length > 0) {
                  turnParts.push(...parts);
                  for (const part of parts) {
                    if (part.functionCall) {
                      turnFunctionCalls.push(part.functionCall);
                    }
                  }
                } else if (Array.isArray(chunk?.functionCalls) && chunk.functionCalls.length > 0) {
                  for (const fc of chunk.functionCalls) {
                    turnFunctionCalls.push(fc);
                    turnParts.push({ functionCall: fc });
                  }
                }
                const text = parts
                  .filter((p: any) => !p.thought && typeof p.text === 'string')
                  .map((p: any) => p.text)
                  .join('') || "";
                const groundingMetadata = candidate?.groundingMetadata;
                if (groundingMetadata?.groundingChunks?.length) {
                  sentGrounding = true;
                }
                const thought = parts
                  .filter((p: any) => p.thought && typeof p.text === 'string')
                  .map((p: any) => p.text)
                  .join('') || "";

                if (text || groundingMetadata || thought) {
                  res.write("data: " + JSON.stringify({ text, groundingMetadata, thought, model: displayModel }) + "\n\n");
                }
              };

              if (turnFirstStep && !turnFirstStep.done && turnFirstStep.value) {
                processChunk(turnFirstStep.value);
              }

              if (turnIterator) {
                while (true) {
                  const step = await turnIterator.next();
                  if (step.done) break;
                  if (step.value) processChunk(step.value);
                }
              }

              if (turnFunctionCalls.length > 0 && turn < 3) {
                const functionResponseParts = turnFunctionCalls.map((fc: any) => ({
                  functionResponse: {
                    id: fc.id,
                    name: fc.name,
                    response: {
                      result: fc.name === 'get_current_time'
                        ? executeGetCurrentTime(fc.args, config?.clientTimezone)
                        : { error: `Unknown tool: ${fc.name}` }
                    }
                  }
                }));
                workingContents = [
                  ...workingContents,
                  { role: 'model', parts: turnParts },
                  { role: 'user', parts: functionResponseParts }
                ];
                continue;
              }
              break;
            }

            if (reqWebSearch && !sentGrounding) {
              const fallbackSearch = searchData || (await getServerSearchData());
              if (fallbackSearch?.groundingMetadata) {
                res.write("data: " + JSON.stringify({ text: "", groundingMetadata: fallbackSearch.groundingMetadata, thought: "", model: displayModel }) + "\n\n");
              }
            }

            res.write("data: [DONE]\n\n");
            res.end();
            return;
          } catch (e: any) {
            lastError = e;
            const errMsg = String(e?.message || e);
            console.warn(`[Stream] Model ${currentAttempt.model} (ver=${preferredVer}, nativeSearch=${currentAttempt.enableWebSearch}, serverSearch=${currentAttempt.useServerSearchFallback}) failed:`, errMsg);
            if (res.headersSent) throw e;
            const isPermanentNotFound =
              errMsg.includes("404") ||
              errMsg.includes("NOT_FOUND") ||
              errMsg.toLowerCase().includes("no longer available") ||
              errMsg.toLowerCase().includes("is not found") ||
              errMsg.toLowerCase().includes("not supported for generatecontent");
            // Never mark a model dead on transient 503 or native Google Search 429; only skip on permanent 404 or direct model 429 quota exhaustion
            if (
              isPermanentNotFound ||
              (!currentAttempt.enableWebSearch && (errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED")))
            ) {
              deadModelsForKey.add(currentAttempt.model);
            }
            if (errMsg.includes("401") || errMsg.includes("API_KEY_INVALID")) {
              invalidKeys.add(activeKey);
            }
          }
        }
      }

      if (!res.headersSent) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.write("data: " + JSON.stringify({ error: extractErrorMessage(lastError, "Stream failed") }) + "\n\n");
        res.end();
      }
    } catch (globalError: any) {
      console.error("[Stream Global Error]", globalError);
      try {
        res.write("data: " + JSON.stringify({ error: globalError?.message || "Internal server error during streaming" }) + "\n\n");
        res.end();
      } catch (e) {}
    }
  });

  app.post("/api/gemini/image", async (req, res) => {
    try {
      const { apiKey, model, prompt, config } = req.body;
      const finalKey = getFinalKey(apiKey);
      if (!finalKey) return res.status(401).json({ error: "Gemini API key is missing" });

      // Build the sequential fallback list of official Gemini image models
      const requestedModel = model || 'gemini-3.1-flash-lite-image';
      const modelsToTry = [requestedModel];
      const fallbackList = [
        'gemini-3.1-flash-lite-image',
        'gemini-nano-banana-2.1',
        'gemini-2.5-flash-image',
        'gemini-3-pro-image'
      ];

      for (const m of fallbackList) {
        if (!modelsToTry.includes(m)) {
          modelsToTry.push(m);
        }
      }

      let lastError = null;
      const ai = createGeminiClient(finalKey, 'v1');

      for (let i = 0; i < modelsToTry.length; i++) {
        const currentModel = modelsToTry[i];
        try {
          let base64Image: string | undefined;
          
          if (currentModel.startsWith('imagen')) {
            const imageResponse = await ai.models.generateImages({
              model: currentModel,
              prompt: prompt,
              config: {
                aspectRatio: config?.aspectRatio || '1:1',
                outputMimeType: 'image/png'
              }
            });
            base64Image = imageResponse.generatedImages?.[0]?.image?.imageBytes;
          } else {
            const response = await ai.models.generateContent({
              model: currentModel,
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              config: {
                imageConfig: {
                  aspectRatio: config?.aspectRatio || '1:1'
                }
              }
            });
            const part = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
            base64Image = part?.inlineData?.data;
          }
          
          if (base64Image) {
            const buffer = Buffer.from(base64Image, 'base64');
            res.setHeader('Content-Type', 'image/png');
            return res.send(buffer);
          }
          
          throw new Error(`لم يتم استلام بيانات الصورة من ${currentModel}.`);
        } catch (e: any) {
          console.warn(`[ImageGen] Model ${currentModel} failed, trying next fallback:`, e?.message || e);
          lastError = e;
        }
      }

      return res.status(500).json({ error: extractErrorMessage(lastError, "فشل توليد الصورة عبر Gemini") });
    } catch (globalError: any) {
      console.error("[ImageGen Global Error]", globalError);
      return res.status(500).json({ error: globalError?.message || "Internal server error during image generation" });
    }
  });

  app.post("/api/gemini/speech", async (req, res) => {
    const { apiKey, model, text, voiceName } = req.body;
    const finalKey = getFinalKey(apiKey);
    if (!finalKey) return res.status(401).json({ error: "Gemini API key is missing" });

    const requestedModel = model || 'gemini-3.8-flash-lite-tts';
    const modelsToTry = [requestedModel];
    const fallbackList = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'];
    for (const m of fallbackList) {
      if (!modelsToTry.includes(m)) {
        modelsToTry.push(m);
      }
    }

    let lastError = null;
    for (const currentModel of modelsToTry) {
      try {
        const ai = createGeminiClient(finalKey, 'v1beta');
        const response = await ai.models.generateContent({
          model: currentModel,
          contents: [{ role: 'user', parts: [{ text: text }] }],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voiceName as any },
              },
            },
          },
        });

        const part = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
        if (part?.inlineData?.data) {
          return res.json({ audioData: part.inlineData.data, mimeType: part.inlineData.mimeType || 'audio/wav' });
        } else {
          throw new Error(`No audio data received from ${currentModel}`);
        }
      } catch (e: any) {
        console.warn(`[Speech] Model ${currentModel} failed, trying next fallback:`, e?.message || e);
        lastError = e;
      }
    }

    res.status(500).json({ error: extractErrorMessage(lastError, "Failed to generate speech") });
  });

  app.post("/api/gemini/transcribe", async (req, res) => {
    try {
      const { apiKey, base64Audio, mimeType } = req.body;
      const finalKey = getFinalKey(apiKey);
      if (!finalKey) return res.status(401).json({ error: "Gemini API key is missing" });
      
      const contents = {
        parts: [
          {
            inlineData: {
              data: base64Audio,
              mimeType: mimeType,
            },
          },
          {
            text: "قم بتفريغ وتنسيق هذا المقطع الصوتي باللغة العربية حصراً وبدقة تامة. أعد النص العربي فقط بدون أي إضافات أو تعليقات أو لغات أخرى.",
          },
        ],
      };

      const modelsToTry = [
        'gemini-3.5-transcribe',
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-4-hydrogen'
      ];
      let lastError = null;

      for (const m of modelsToTry) {
        try {
          const ai = createGeminiClient(finalKey, preferredApiVersionForModel(m));
          const response = await ai.models.generateContent({
            model: m,
            contents,
          });
          return res.json({ text: response.text || '' });
        } catch (err: any) {
          console.warn(`[Transcribe] Model ${m} failed:`, err?.message || err);
          lastError = err;
        }
      }

      return res.status(500).json({ error: extractErrorMessage(lastError, "Failed to transcribe audio") });
    } catch (globalError: any) {
      console.error("[Transcribe Global Error]", globalError);
      return res.status(500).json({ error: globalError?.message || "Internal server error during transcription" });
    }
  });

  // Edge TTS Endpoint (OpenAI Compatible)
  app.post("/api/tts/edge", async (req, res) => {
    try {
      const { text, voice, response_format = 'mp3', speed = 1 } = req.body;
      if (!text) return res.status(400).json({ error: "Text is required" });

      // Adjust rate if needed (speed 1 = +0%, 0.5 = -50%, 1.5 = +50%)
      const rate = speed >= 1 ? `+${Math.round((speed - 1) * 100)}%` : `-${Math.round((1 - speed) * 100)}%`;

      const communicate = new Communicate(text, {
        voice: voice || 'ar-EG-SalmaNeural',
        rate: rate
      });

      let audioBuffer = Buffer.alloc(0);
      for await (const chunk of communicate.stream()) {
        if (chunk.type === 'audio' && chunk.data) {
          audioBuffer = Buffer.concat([audioBuffer, chunk.data]);
        }
      }

      if (audioBuffer.length === 0) {
        throw new Error("No audio data received from Edge TTS");
      }

      res.setHeader('Content-Type', `audio/${response_format}`);
      res.send(audioBuffer);
    } catch (error: any) {
      console.error("[EdgeTTS Error]", error);
      res.status(500).json({ error: "فشل توليد الصوت عبر Edge TTS" });
    }
  });

  // Proxy endpoint for fetching images to avoid CORS
  app.get("/api/proxy/image", async (req, res) => {
    const imageUrl = req.query.url as string;
    if (!imageUrl) {
      return res.status(400).send("URL is required");
    }
    try {
      const response = await fetch(imageUrl);
      if (!response.ok) {
        return res.status(response.status).send(`Failed to fetch image: ${response.statusText}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const contentType = response.headers.get('content-type') || 'image/jpeg';
      
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buffer);
    } catch (error: any) {
      res.status(500).send(error.message || "Failed to fetch image");
    }
  });

  // Proxy endpoint for fetching audio to avoid CORS and network blocks
  app.get("/api/proxy/audio", async (req, res) => {
    const audioUrl = req.query.url as string;
    if (!audioUrl) {
      return res.status(400).send("URL is required");
    }
    try {
      const response = await fetch(audioUrl);
      if (!response.ok) {
        return res.status(response.status).send(`Failed to fetch audio: ${response.statusText}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const contentType = response.headers.get('content-type') || 'audio/mpeg';
      
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000'); // Cache for up to 1 year since Quran audio is static
      res.send(buffer);
    } catch (error: any) {
      res.status(500).send(error.message || "Failed to fetch audio");
    }
  });

  // Persistent 24-hour auto-sync cache for ALL Gemini API models
  const MODELS_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
  const MODELS_CACHE_FILE = path.join(process.cwd(), '.gemini-models-cache.json');

  interface GeminiModelsCache {
    models: string[];
    updatedAt: number;
    nextUpdateAt: number;
  }

  let memoryGeminiModelsCache: GeminiModelsCache | null = null;

  const readSavedGeminiModelsCache = (): GeminiModelsCache | null => {
    if (memoryGeminiModelsCache && memoryGeminiModelsCache.models.length > 0) {
      return memoryGeminiModelsCache;
    }
    try {
      if (fs.existsSync(MODELS_CACHE_FILE)) {
        const raw = JSON.parse(fs.readFileSync(MODELS_CACHE_FILE, 'utf8'));
        if (raw && Array.isArray(raw.models) && raw.models.length > 0) {
          memoryGeminiModelsCache = {
            models: raw.models,
            updatedAt: Number(raw.updatedAt) || Date.now(),
            nextUpdateAt: Number(raw.nextUpdateAt) || (Date.now() + MODELS_SYNC_INTERVAL_MS)
          };
          return memoryGeminiModelsCache;
        }
      }
    } catch (e) {
      console.warn('[ModelsAutoSync] Failed to read disk cache:', e);
    }
    return null;
  };

  const writeSavedGeminiModelsCache = (models: string[]): GeminiModelsCache => {
    const now = Date.now();
    const cacheObj: GeminiModelsCache = {
      models,
      updatedAt: now,
      nextUpdateAt: now + MODELS_SYNC_INTERVAL_MS
    };
    memoryGeminiModelsCache = cacheObj;
    try {
      fs.writeFileSync(MODELS_CACHE_FILE, JSON.stringify(cacheObj, null, 2), 'utf8');
    } catch (e) {
      console.warn('[ModelsAutoSync] Could not persist cache to disk (using memory cache):', e);
    }
    return cacheObj;
  };

  const syncGeminiModelsFromApi = async (candidateKeys: string[], forceRefresh: boolean = false): Promise<GeminiModelsCache> => {
    const existingCache = readSavedGeminiModelsCache();
    const now = Date.now();

    if (!forceRefresh && existingCache && (now - existingCache.updatedAt < MODELS_SYNC_INTERVAL_MS)) {
      return existingCache;
    }

    if (candidateKeys.length > 0) {
      for (const keyToTry of candidateKeys) {
        try {
          const allModelIds: string[] = [];
          for (const apiVer of ['v1beta', 'v1']) {
            let pageToken = '';
            do {
              const url = `https://generativelanguage.googleapis.com/${apiVer}/models?pageSize=1000&key=${keyToTry}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
              const response = await fetch(url);
              if (!response.ok) {
                if (apiVer === 'v1') break;
                const errText = await response.text().catch(() => '');
                throw new Error(`Gemini API returned status ${response.status}: ${errText}`);
              }
              const data: any = await response.json();
              if (Array.isArray(data.models)) {
                for (const m of data.models) {
                  const id = String(m?.name || '').replace(/^models\//i, '').trim();
                  if (id) allModelIds.push(id);
                }
              }
              pageToken = data.nextPageToken || '';
            } while (pageToken);
          }

          const uniqueApiModels = Array.from(new Set(allModelIds));
          if (uniqueApiModels.length > 0) {
            const orderedModels = uniqueApiModels.includes('gemini-3-flash-preview')
              ? ['gemini-3-flash-preview', ...uniqueApiModels.filter(id => id !== 'gemini-3-flash-preview')]
              : uniqueApiModels;
            const saved = writeSavedGeminiModelsCache(orderedModels);
            console.log(`[ModelsAutoSync] Auto-saved ${saved.models.length} Gemini models from API. Next 24h refresh at ${new Date(saved.nextUpdateAt).toISOString()}`);
            return saved;
          }
        } catch (fetchError: any) {
          console.warn('[ModelsAutoSync] Gemini API fetch attempt failed:', fetchError?.message || fetchError);
        }
      }
    }

    if (existingCache) {
      return existingCache;
    }

    return {
      models: [...CURATED_GEMINI_CHAT_MODELS],
      updatedAt: now,
      nextUpdateAt: now + MODELS_SYNC_INTERVAL_MS
    };
  };

  // Persistent 24-hour auto-sync cache for Live API models & full Gemini Voices library
  const LIVE_MODELS_CACHE_FILE = path.join(process.cwd(), '.gemini-live-models-cache.json');
  const LIVE_VOICES_CACHE_FILE = path.join(process.cwd(), '.gemini-live-voices-cache.json');

  interface LiveModelInfo {
    id: string;
    displayName: string;
    description?: string;
    supportedGenerationMethods: string[];
    fromApi?: boolean;
  }

  interface LiveModelsCache {
    models: LiveModelInfo[];
    updatedAt: number;
    nextUpdateAt: number;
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

  interface LiveVoicesCache {
    voices: LiveVoiceInfo[];
    updatedAt: number;
    nextUpdateAt: number;
    source: 'api' | 'fallback';
  }

  const DOCUMENTED_LIVE_MODELS: LiveModelInfo[] = [
    {
      id: 'gemini-4-live',
      displayName: 'Gemini 4 Live (النموذج الموحد الرئيسي)',
      description: 'النموذج الموحد للمحادثة الصوتية والمرئية المباشرة والتفكير القابل للتخصيص',
      supportedGenerationMethods: ['bidiGenerateContent'],
      fromApi: false
    },
    {
      id: 'gemini-4-live-translate',
      displayName: 'Gemini 4 Live Translate (الترجمة الفورية)',
      description: 'ترجمة صوتية فورية مباشرة لأكثر من 70 لغة',
      supportedGenerationMethods: ['bidiGenerateContent'],
      fromApi: false
    },
    {
      id: 'gemini-3.5-transcribe-live',
      displayName: 'Gemini 3.5 Transcribe Live (التفريغ الفوري)',
      description: 'تفريغ صوتي فوري إلى نص مع كشف تلقائي للغة',
      supportedGenerationMethods: ['bidiGenerateContent'],
      fromApi: false
    },
    {
      id: 'gemini-3.1-flash-live-preview',
      displayName: 'Gemini 3.1 Flash Live Preview',
      description: 'نموذج بث صوتي ثنائي الاتجاه منخفض التأخير',
      supportedGenerationMethods: ['bidiGenerateContent'],
      fromApi: false
    },
    {
      id: 'gemini-2.5-flash-native-audio-preview-12-2025',
      displayName: 'Gemini 2.5 Flash Native Audio (12-2025)',
      description: 'نموذج صوت طبيعي مباشر',
      supportedGenerationMethods: ['bidiGenerateContent'],
      fromApi: false
    },
    {
      id: 'gemini-2.5-flash-native-audio-latest',
      displayName: 'Gemini 2.5 Flash Native Audio Latest',
      description: 'أحدث إصدار من الصوت المباشر الطبيعي',
      supportedGenerationMethods: ['bidiGenerateContent'],
      fromApi: false
    }
  ];

  const FALLBACK_GEMINI_VOICES: LiveVoiceInfo[] = [
    { id: 'Zephyr', displayName: 'Zephyr', description: 'Bright, calm & articulate', gender: 'female', languageCode: 'en-US' },
    { id: 'Kore', displayName: 'Kore', description: 'Firm & resonant', gender: 'female', languageCode: 'en-US' },
    { id: 'Puck', displayName: 'Puck', description: 'Upbeat & clear', gender: 'male', languageCode: 'en-US' },
    { id: 'Charon', displayName: 'Charon', description: 'Informative & deep', gender: 'male', languageCode: 'en-US' },
    { id: 'Fenrir', displayName: 'Fenrir', description: 'Excitable & strong', gender: 'male', languageCode: 'en-US' },
    { id: 'Aoede', displayName: 'Aoede', description: 'Breezy & natural', gender: 'female', languageCode: 'en-US' },
    { id: 'Leda', displayName: 'Leda', description: 'Youthful & warm', gender: 'female', languageCode: 'en-US' },
    { id: 'Orus', displayName: 'Orus', description: 'Firm & grounded', gender: 'male', languageCode: 'en-US' },
    { id: 'Callirrhoe', displayName: 'Callirrhoe', description: 'Easy-going & clear', gender: 'female', languageCode: 'en-US' },
    { id: 'Autonoe', displayName: 'Autonoe', description: 'Bright & expressive', gender: 'female', languageCode: 'en-US' },
    { id: 'Enceladus', displayName: 'Enceladus', description: 'Breathy & gentle', gender: 'male', languageCode: 'en-US' },
    { id: 'Iapetus', displayName: 'Iapetus', description: 'Clear & steady', gender: 'male', languageCode: 'en-US' },
    { id: 'Umbriel', displayName: 'Umbriel', description: 'Easy-going & calm', gender: 'male', languageCode: 'en-US' },
    { id: 'Algieba', displayName: 'Algieba', description: 'Smooth & composed', gender: 'male', languageCode: 'en-US' },
    { id: 'Despina', displayName: 'Despina', description: 'Smooth & pleasant', gender: 'female', languageCode: 'en-US' },
    { id: 'Erinome', displayName: 'Erinome', description: 'Clear & articulate', gender: 'female', languageCode: 'en-US' },
    { id: 'Algenib', displayName: 'Algenib', description: 'Gravelly & distinct', gender: 'male', languageCode: 'en-US' },
    { id: 'Rasalgethi', displayName: 'Rasalgethi', description: 'Informative & measured', gender: 'male', languageCode: 'en-US' },
    { id: 'Laomedeia', displayName: 'Laomedeia', description: 'Upbeat & friendly', gender: 'female', languageCode: 'en-US' },
    { id: 'Achernar', displayName: 'Achernar', description: 'Soft & refined', gender: 'female', languageCode: 'en-US' },
    { id: 'Alnilam', displayName: 'Alnilam', description: 'Firm & balanced', gender: 'male', languageCode: 'en-US' },
    { id: 'Schedar', displayName: 'Schedar', description: 'Even & reassuring', gender: 'male', languageCode: 'en-US' },
    { id: 'Gacrux', displayName: 'Gacrux', description: 'Mature & authoritative', gender: 'female', languageCode: 'en-US' },
    { id: 'Pulcherrima', displayName: 'Pulcherrima', description: 'Forward & clear', gender: 'female', languageCode: 'en-US' },
    { id: 'Achird', displayName: 'Achird', description: 'Friendly & approachable', gender: 'male', languageCode: 'en-US' },
    { id: 'Zubenelgenubi', displayName: 'Zubenelgenubi', description: 'Casual & conversational', gender: 'male', languageCode: 'en-US' },
    { id: 'Vindemiatrix', displayName: 'Vindemiatrix', description: 'Gentle & soothing', gender: 'female', languageCode: 'en-US' },
    { id: 'Sadachbia', displayName: 'Sadachbia', description: 'Lively & bright', gender: 'female', languageCode: 'en-US' },
    { id: 'Sadaltager', displayName: 'Sadaltager', description: 'Knowledgeable & steady', gender: 'male', languageCode: 'en-US' },
    { id: 'Sulafat', displayName: 'Sulafat', description: 'Warm & welcoming', gender: 'female', languageCode: 'en-US' }
  ];

  let memoryLiveModelsCache: LiveModelsCache | null = null;
  let memoryLiveVoicesCache: LiveVoicesCache | null = null;

  const readSavedLiveModelsCache = (): LiveModelsCache | null => {
    if (memoryLiveModelsCache && memoryLiveModelsCache.models.length > 0) return memoryLiveModelsCache;
    try {
      if (fs.existsSync(LIVE_MODELS_CACHE_FILE)) {
        const raw = JSON.parse(fs.readFileSync(LIVE_MODELS_CACHE_FILE, 'utf8'));
        if (raw && Array.isArray(raw.models) && raw.models.length > 0) {
          memoryLiveModelsCache = {
            models: raw.models,
            updatedAt: Number(raw.updatedAt) || Date.now(),
            nextUpdateAt: Number(raw.nextUpdateAt) || (Date.now() + MODELS_SYNC_INTERVAL_MS)
          };
          return memoryLiveModelsCache;
        }
      }
    } catch (e) {
      console.warn('[LiveModelsSync] Failed to read disk cache:', e);
    }
    return null;
  };

  const writeSavedLiveModelsCache = (models: LiveModelInfo[]): LiveModelsCache => {
    const now = Date.now();
    const cacheObj: LiveModelsCache = {
      models,
      updatedAt: now,
      nextUpdateAt: now + MODELS_SYNC_INTERVAL_MS
    };
    memoryLiveModelsCache = cacheObj;
    try {
      fs.writeFileSync(LIVE_MODELS_CACHE_FILE, JSON.stringify(cacheObj, null, 2), 'utf8');
    } catch (e) {
      console.warn('[LiveModelsSync] Could not persist cache to disk:', e);
    }
    return cacheObj;
  };

  const readSavedLiveVoicesCache = (): LiveVoicesCache | null => {
    if (memoryLiveVoicesCache && memoryLiveVoicesCache.voices.length > 0) return memoryLiveVoicesCache;
    try {
      if (fs.existsSync(LIVE_VOICES_CACHE_FILE)) {
        const raw = JSON.parse(fs.readFileSync(LIVE_VOICES_CACHE_FILE, 'utf8'));
        if (raw && Array.isArray(raw.voices) && raw.voices.length > 0) {
          memoryLiveVoicesCache = {
            voices: raw.voices,
            updatedAt: Number(raw.updatedAt) || Date.now(),
            nextUpdateAt: Number(raw.nextUpdateAt) || (Date.now() + MODELS_SYNC_INTERVAL_MS),
            source: raw.source === 'api' ? 'api' : 'fallback'
          };
          return memoryLiveVoicesCache;
        }
      }
    } catch (e) {
      console.warn('[LiveVoicesSync] Failed to read disk cache:', e);
    }
    return null;
  };

  const writeSavedLiveVoicesCache = (voices: LiveVoiceInfo[], source: 'api' | 'fallback'): LiveVoicesCache => {
    const now = Date.now();
    const cacheObj: LiveVoicesCache = {
      voices,
      updatedAt: now,
      nextUpdateAt: now + MODELS_SYNC_INTERVAL_MS,
      source
    };
    memoryLiveVoicesCache = cacheObj;
    try {
      fs.writeFileSync(LIVE_VOICES_CACHE_FILE, JSON.stringify(cacheObj), 'utf8');
    } catch (e) {
      console.warn('[LiveVoicesSync] Could not persist cache to disk:', e);
    }
    return cacheObj;
  };

  const isLiveCapableApiModel = (m: any): boolean => {
    const id = String(m?.name || '').replace(/^models\//i, '').toLowerCase();
    if (!id) return false;
    const methods: string[] = [
      ...(Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : []),
      ...(Array.isArray(m?.supportedActions) ? m.supportedActions : [])
    ].map((x) => String(x).toLowerCase());
    if (methods.some((x) => x.includes('bidigeneratecontent') || x.includes('bidi'))) {
      return true;
    }
    return (
      id.includes('live') ||
      id.includes('native-audio') ||
      id.includes('transcribe-live')
    );
  };

  const syncLiveModelsFromApi = async (candidateKeys: string[], forceRefresh: boolean = false): Promise<LiveModelsCache> => {
    const existingCache = readSavedLiveModelsCache();
    const now = Date.now();
    if (!forceRefresh && existingCache && (now - existingCache.updatedAt < MODELS_SYNC_INTERVAL_MS)) {
      return existingCache;
    }

    if (candidateKeys.length > 0) {
      for (const keyToTry of candidateKeys) {
        try {
          const collected = new Map<string, LiveModelInfo>();
          for (const apiVer of ['v1beta', 'v1']) {
            let pageToken = '';
            do {
              const url = `https://generativelanguage.googleapis.com/${apiVer}/models?pageSize=1000&key=${keyToTry}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
              const response = await fetch(url);
              if (!response.ok) {
                if (apiVer === 'v1') break;
                const errText = await response.text().catch(() => '');
                throw new Error(`Gemini v1beta/models returned ${response.status}: ${errText}`);
              }
              const data: any = await response.json();
              if (Array.isArray(data.models)) {
                for (const m of data.models) {
                  if (!isLiveCapableApiModel(m)) continue;
                  const id = String(m?.name || '').replace(/^models\//i, '').trim();
                  if (!id) continue;
                  const methods: string[] = [
                    ...(Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : []),
                    ...(Array.isArray(m?.supportedActions) ? m.supportedActions : [])
                  ].map((x) => String(x));
                  collected.set(id, {
                    id,
                    displayName: String(m?.displayName || id),
                    description: m?.description ? String(m.description) : undefined,
                    supportedGenerationMethods: Array.from(new Set(methods.length > 0 ? methods : ['bidiGenerateContent'])),
                    fromApi: true
                  });
                }
              }
              pageToken = data.nextPageToken || '';
            } while (pageToken);
          }

          if (collected.size > 0) {
            // Merge documented unified Live models if not already listed explicitly so users always have every Live model available
            for (const docModel of DOCUMENTED_LIVE_MODELS) {
              if (!collected.has(docModel.id)) {
                collected.set(docModel.id, docModel);
              }
            }
            const allList = Array.from(collected.values());
            // Prioritize gemini-4-live first if present, keep all API models without omission
            allList.sort((a, b) => {
              if (a.id === 'gemini-4-live') return -1;
              if (b.id === 'gemini-4-live') return 1;
              if (a.fromApi !== b.fromApi) return a.fromApi ? -1 : 1;
              return a.id.localeCompare(b.id);
            });
            const saved = writeSavedLiveModelsCache(allList);
            console.log(`[LiveModelsSync] Synced ${saved.models.length} Live models from source.`);
            return saved;
          }
        } catch (err: any) {
          console.warn('[LiveModelsSync] Attempt failed:', err?.message || err);
        }
      }
    }

    if (existingCache) return existingCache;
    return {
      models: [...DOCUMENTED_LIVE_MODELS],
      updatedAt: now,
      nextUpdateAt: now + MODELS_SYNC_INTERVAL_MS
    };
  };

  const syncLiveVoicesFromApi = async (candidateKeys: string[], forceRefresh: boolean = false): Promise<LiveVoicesCache> => {
    const existingCache = readSavedLiveVoicesCache();
    const now = Date.now();
    if (
      !forceRefresh &&
      existingCache &&
      existingCache.source === 'api' &&
      (now - existingCache.updatedAt < MODELS_SYNC_INTERVAL_MS)
    ) {
      return existingCache;
    }

    if (candidateKeys.length > 0) {
      for (const keyToTry of candidateKeys) {
        try {
          const client = getLiveAiClient(keyToTry);
          const allVoicesMap = new Map<string, LiveVoiceInfo>();
          let pageToken: string | undefined = undefined;
          let pageCount = 0;

          do {
            const resp = await client.voices.list({
              type: ["prebuilt"],
              page_size: 1000,
              ...(pageToken ? { page_token: pageToken } : {})
            });
            const batch = Array.isArray(resp?.voices) ? resp.voices : [];
            for (const v of batch) {
              const id = String(v?.id || v?.display_name || '').trim();
              if (!id) continue;
              if (!allVoicesMap.has(id)) {
                allVoicesMap.set(id, {
                  id,
                  displayName: String(v?.display_name || id),
                  description: v?.description || undefined,
                  gender: v?.gender || undefined,
                  languageCode: v?.language_code || undefined,
                  accent: v?.accent || undefined,
                  pitch: v?.pitch ? String(v.pitch) : undefined,
                  persona: v?.persona || undefined,
                  context: v?.context || undefined
                });
              }
            }
            pageToken = resp?.next_page_token || undefined;
            pageCount++;
          } while (pageToken && pageCount < 20);

          if (allVoicesMap.size > 0) {
            const voicesList = Array.from(allVoicesMap.values()).sort((a, b) => {
              const priority = ['zephyr', 'kore', 'puck', 'charon', 'fenrir', 'aoede'];
              const aiIdx = priority.indexOf(a.id.toLowerCase());
              const biIdx = priority.indexOf(b.id.toLowerCase());
              if (aiIdx !== -1 && biIdx !== -1) return aiIdx - biIdx;
              if (aiIdx !== -1) return -1;
              if (biIdx !== -1) return 1;
              return a.displayName.localeCompare(b.displayName);
            });
            const saved = writeSavedLiveVoicesCache(voicesList, 'api');
            console.log(`[LiveVoicesSync] Synced ${saved.voices.length} Gemini voices across ${pageCount} page(s).`);
            return saved;
          }
        } catch (err: any) {
          console.warn('[LiveVoicesSync] voices.list failed:', err?.message || err);
        }
      }
    }

    if (existingCache) return existingCache;
    return {
      voices: [...FALLBACK_GEMINI_VOICES],
      updatedAt: now,
      nextUpdateAt: now + MODELS_SYNC_INTERVAL_MS,
      source: 'fallback'
    };
  };

  // Initial startup sync + automatic recurring 24-hour refresh & save for tomorrow
  const runScheduledDailyModelsSync = () => {
    const keys = getCandidateKeys(undefined);
    if (keys.length === 0) return;
    syncGeminiModelsFromApi(keys, true).catch((err) => {
      console.warn('[ModelsAutoSync] Scheduled 24h sync failed:', err?.message || err);
    });
    syncLiveModelsFromApi(keys, true).catch((err) => {
      console.warn('[LiveModelsSync] Scheduled 24h sync failed:', err?.message || err);
    });
    syncLiveVoicesFromApi(keys, true).catch((err) => {
      console.warn('[LiveVoicesSync] Scheduled 24h sync failed:', err?.message || err);
    });
  };
  runScheduledDailyModelsSync();
  setInterval(runScheduledDailyModelsSync, MODELS_SYNC_INTERVAL_MS);

  // Live Models Discovery Endpoints (fetches ALL Live-capable models from v1beta source)
  app.get("/api/live/models", async (req, res) => {
    try {
      const apiKey = typeof req.query.apiKey === 'string' ? req.query.apiKey : undefined;
      const force = req.query.force === 'true' || req.query.force === '1';
      const synced = await syncLiveModelsFromApi(getCandidateKeys(apiKey), force);
      res.status(200).json(synced);
    } catch (error: any) {
      res.status(500).json({ error: extractErrorMessage(error, "فشل جلب قائمة نماذج Live الصوتية") });
    }
  });

  app.post("/api/live/models", async (req, res) => {
    try {
      const { apiKey, forceRefresh } = req.body || {};
      const synced = await syncLiveModelsFromApi(getCandidateKeys(apiKey), Boolean(forceRefresh));
      res.status(200).json(synced);
    } catch (error: any) {
      res.status(500).json({ error: extractErrorMessage(error, "فشل جلب قائمة نماذج Live الصوتية") });
    }
  });

  // Full Gemini Voices Library Endpoints (liveAi.voices.list paginated)
  app.get("/api/live/voices", async (req, res) => {
    try {
      const apiKey = typeof req.query.apiKey === 'string' ? req.query.apiKey : undefined;
      const force = req.query.force === 'true' || req.query.force === '1';
      const synced = await syncLiveVoicesFromApi(getCandidateKeys(apiKey), force);
      res.status(200).json(synced);
    } catch (error: any) {
      res.status(500).json({ error: extractErrorMessage(error, "فشل جلب مكتبة أصوات Gemini") });
    }
  });

  app.post("/api/live/voices", async (req, res) => {
    try {
      const { apiKey, forceRefresh } = req.body || {};
      const synced = await syncLiveVoicesFromApi(getCandidateKeys(apiKey), Boolean(forceRefresh));
      res.status(200).json(synced);
    } catch (error: any) {
      res.status(500).json({ error: extractErrorMessage(error, "فشل جلب مكتبة أصوات Gemini") });
    }
  });

  // Fetch models dynamically from provider source
  app.post("/api/models/:provider", async (req, res) => {
    const { provider } = req.params;
    const { apiKey } = req.body;

    const serverKey = 
      provider === 'groq' ? getEnvKey(process.env.GROQ_API_KEY) :
      provider === 'openrouter' ? getEnvKey(process.env.OPENROUTER_API_KEY) :
      provider === 'mistral' ? getEnvKey(process.env.MISTRAL_API_KEY) :
      provider === 'routeway' ? getEnvKey(process.env.ROUTEWAY_API_KEY) :
      provider === 'deepseek' ? getEnvKey(process.env.DEEPSEEK_API_KEY) : 
      provider === 'gemini' ? (getEnvKey(process.env.API_KEY) || getEnvKey(process.env.GEMINI_API_KEY)) : '';

    const finalKey = getEnvKey(apiKey) || serverKey;

    if (!finalKey && provider !== 'gemini' && provider !== 'openrouter' && provider !== 'routeway') {
      return res.status(401).json({ error: "مفتاح API غير متوفر لتحديث النماذج" });
    }

    try {
      let models: string[] = [];

      if (provider === 'gemini') {
        const candidateKeys = getCandidateKeys(apiKey);
        const synced = await syncGeminiModelsFromApi(candidateKeys, true);
        models = synced.models;
        res.status(200).json({
          models,
          updatedAt: synced.updatedAt,
          nextUpdateAt: synced.nextUpdateAt
        });
        return;
      } else if (provider === 'groq') {
        const response = await fetch(`https://api.groq.com/openai/v1/models`, {
          headers: { 'Authorization': `Bearer ${finalKey}` }
        });
        if (!response.ok) {
          throw new Error(`Groq API returned status ${response.status}`);
        }
        const data: any = await response.json();
        if (data.data) {
          models = data.data.map((m: any) => m.id);
        }
      } else if (provider === 'openrouter') {
        const response = await fetch(`https://openrouter.ai/api/v1/models`);
        if (!response.ok) {
          throw new Error(`OpenRouter API returned status ${response.status}`);
        }
        const data: any = await response.json();
        if (data.data) {
          models = data.data.map((m: any) => m.id);
        }
      } else if (provider === 'mistral') {
        const response = await fetch(`https://api.mistral.ai/v1/models`, {
          headers: { 'Authorization': `Bearer ${finalKey}` }
        });
        if (!response.ok) {
          throw new Error(`Mistral API returned status ${response.status}`);
        }
        const data: any = await response.json();
        if (data.data) {
          models = data.data.map((m: any) => m.id);
        }
      } else if (provider === 'deepseek') {
        const response = await fetch(`https://api.deepseek.com/v1/models`, {
          headers: { 'Authorization': `Bearer ${finalKey}` }
        });
        if (!response.ok) {
          throw new Error(`DeepSeek API returned status ${response.status}`);
        }
        const data: any = await response.json();
        if (data.data) {
          models = data.data.map((m: any) => m.id);
        }
      } else if (provider === 'routeway') {
        const response = await fetch(`https://api.routeway.ai/v1/models`, {
          headers: finalKey ? { 'Authorization': `Bearer ${finalKey}` } : {}
        });
        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          throw new Error(`Routeway API returned status ${response.status}: ${errText.substring(0, 100)}`);
        }
        const responseText = await response.text();
        let data;
        try {
          data = JSON.parse(responseText);
        } catch (e) {
          throw new Error(`فشل تحليل استجابة Routeway (Invalid JSON).`);
        }
        if (data.data) {
          models = data.data.map((m: any) => m.id);
        }
      } else {
        return res.status(400).json({ error: "المزود غير مدعوم للتحديث التلقائي" });
      }

      models = Array.from(new Set(models.filter(m => !!m))).sort();

      if (models.length === 0) {
        throw new Error("لم يتم العثور على أي نماذج نشطة للمزود");
      }

      res.status(200).json({ models });
    } catch (error: any) {
      console.error(`Error fetching models for ${provider}:`, error);
      res.status(500).json({ error: error.message || "فشل جلب النماذج من المصدر" });
    }
  });

  // Proxy endpoint for AI providers (Mistral, Groq, OpenRouter, Routeway, etc.)
  app.post("/api/proxy/:provider", async (req, res) => {
    const { provider } = req.params;
    const { baseURL, apiKey, endpoint, ...body } = req.body;

    if (!baseURL) {
      return res.status(400).json({ error: "baseURL is required" });
    }

    const serverKey = 
      provider === 'groq' ? getEnvKey(process.env.GROQ_API_KEY) :
      provider === 'openrouter' ? getEnvKey(process.env.OPENROUTER_API_KEY) :
      provider === 'mistral' ? getEnvKey(process.env.MISTRAL_API_KEY) :
      provider === 'routeway' ? getEnvKey(process.env.ROUTEWAY_API_KEY) :
      provider === 'deepseek' ? getEnvKey(process.env.DEEPSEEK_API_KEY) : 
      provider === 'stability' ? getEnvKey(process.env.STABILITY_API_KEY) :
      provider === 'gemini' ? getFinalKey(process.env.GEMINI_API_KEY) : undefined;
    
    const finalKey = provider === 'gemini' 
      ? (getFinalKey(apiKey) || serverKey) 
      : (getEnvKey(apiKey) || serverKey || (['openrouter', 'routeway', 'pollinations'].includes(provider) ? 'free-access-key' : undefined));

    if (!finalKey) {
      console.error(`Missing API key for provider: ${provider}. apiKey from client: ${!!apiKey}, serverKey from env: ${!!serverKey}`);
      return res.status(401).json({ error: { message: `API key for ${provider} not found on server or client.` } });
    }

    try {
      // Determine the full URL. If baseURL already contains the endpoint, use it.
      // Otherwise, default to /chat/completions for text models.
      const isImageRequest = !!body.prompt && !body.messages;
      const defaultEndpoint = endpoint || (isImageRequest ? '/images/generations' : '/chat/completions');
      
      const fullURL = baseURL.includes('/images/generations') || baseURL.includes('/chat/completions') || baseURL.includes('/completions') 
        ? baseURL 
        : `${baseURL}${defaultEndpoint}`;

      const response = await fetch(fullURL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${finalKey}`,
          'HTTP-Referer': (req.headers.origin as string) || (req.headers.referer as string) || 'https://ai.studio',
          'X-Title': 'Midad Al Rahman',
          'Accept': 'image/*' // Add Accept header for image providers
        },
        body: JSON.stringify(body)
      });

      const contentType = response.headers.get('content-type');
      if (contentType && (contentType.includes('image/') || contentType.includes('application/octet-stream'))) {
        const buffer = await response.arrayBuffer();
        res.setHeader('Content-Type', contentType);
        res.send(Buffer.from(buffer));
        return;
      }

      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.error(`Failed to parse JSON from ${provider}:`, responseText.substring(0, 200));
        return res.status(response.status).json({ 
          error: { message: `استجابة غير صالحة من المزود (Invalid JSON). الحالة: ${response.status}` },
          rawResponse: responseText.substring(0, 500)
        });
      }
      
      res.status(response.status).json(data);
    } catch (error: any) {
      console.error(`Proxy error for ${provider}:`, error);
      res.status(500).json({ error: error.message || "Internal Server Error" });
    }
  });

  // Deep Research Endpoint
  app.post("/api/research", async (req, res) => {
    try {
      const { prompt, apiKey } = req.body;
      if (!prompt) {
        return res.status(400).json({ error: "Prompt is required" });
      }

      const keyToUse = getFinalKey(apiKey);
      if (!keyToUse) {
        return res.status(400).json({ error: "Gemini API Key is required" });
      }

      const ai = createGeminiClient(keyToUse, 'v1beta');
      const candidateAgents = [
        'deep-research-preview-04-2026',
        'deep-research-max-preview-04-2026'
      ];

      let lastError: any = null;
      let interaction: any = null;

      for (const agentName of candidateAgents) {
        try {
          interaction = await ai.interactions.create({
            agent: agentName,
            input: prompt,
            background: true
          });
          if (interaction && interaction.id) {
            break;
          }
        } catch (err) {
          lastError = err;
        }
      }

      if (interaction && interaction.id) {
        return res.status(200).json({ interactionId: interaction.id, status: interaction.status });
      }

      throw lastError || new Error("Deep research agent unavailable");
    } catch (error: any) {
      console.error("Deep Research API Error:", error);
      res.status(500).json({ error: extractErrorMessage(error, "فشل بدء البحث العميق"), canFallback: true });
    }
  });

  // Deep Research Status Endpoint
  app.get("/api/research/status", async (req, res) => {
    try {
      const { interactionId, apiKey } = req.query;
      if (!interactionId) {
        return res.status(400).json({ error: "Interaction ID is required" });
      }

      const keyToUse = getFinalKey(apiKey as string);
      if (!keyToUse) {
        return res.status(400).json({ error: "Gemini API Key is required" });
      }

      const ai = createGeminiClient(keyToUse);
      const interaction = await ai.interactions.get(interactionId as string) as any;

      let fullReport = "";
      if (interaction.status === "completed" && interaction.steps) {
        for (const step of interaction.steps) {
          if (step.type === 'model_output') {
            const textContent = step.content?.find((c: any) => c.type === 'text');
            if (textContent) fullReport += textContent.text;
          }
        }
      }

      res.status(200).json({ 
        status: interaction.status, 
        text: fullReport, 
        error: interaction.error 
      });
    } catch (error: any) {
      console.error("Deep Research Status Error:", error);
      res.status(500).json({ error: extractErrorMessage(error, "فشل جلب حالة البحث العميق") });
    }
  });

  // Explicit manifest endpoint for both dev and prod to ensure PWA installability behind auth proxies
  app.get(["/manifest.webmanifest", "/manifest.json"], (_req, res) => {
    res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.json({
      id: "/",
      name: "Mydad live",
      short_name: "Mydad live",
      description: "«مِـدَادُ الـرَّحْـمَـنِ»«مِـنَـصَّـةٌ قُـرْآنِـيَّـةٌ مُـتَـكَـامِـلَـةٌ تَـجْـمَـعُ بَـيْـنَ تِـلَاوَةِ الْـمُـصْـحَـفِ الـشَّـرِيفِ وَتَـفْـسِـيرِهِ، مَـعَ أَدَوَاتٍ يَـوْمِـيَّـةٍ مُـسَـاعِـدَةٍ تَـشْـمَـلُ مَـوَاقِـيـتَ الـصَّـلَاةِ، الْـقِـبْـلَـةَ، الْأَذْكَـارَ، الـسُّـبْـحَـةَ، وَالْـمُـفَـكِّـرَةَ الْـهِـجْـرِيَّـةَ.»",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#0c0a09",
      theme_color: "#101825",
      lang: "ar",
      dir: "rtl",
      orientation: "portrait-primary",
      icons: [
        {
          src: "/pwa-192x192.png?v=3",
          sizes: "192x192",
          type: "image/png",
          purpose: "any"
        },
        {
          src: "/pwa-512x512.png?v=3",
          sizes: "512x512",
          type: "image/png",
          purpose: "any"
        },
        {
          src: "/pwa-maskable-512x512.png?v=3",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable"
        }
      ]
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: process.env.DISABLE_HMR === "true" ? false : undefined,
      },
      appType: "spa",
    });
    if (process.env.DISABLE_HMR === "true") {
      app.get("/@vite/client", async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest("/@vite/client");
          if (!transformed) return next();
          const code = transformed.code
            .replace("transport.connect(createHMRHandler(handleMessage));", "/* HMR disabled via DISABLE_HMR=true */")
            .replace('throw new Error("send was called before connect");', "return;")
            .replace('throw new Error("invoke was called before connect");', "return;")
            .replace("ws.send(JSON.stringify(data));", "ws?.send(JSON.stringify(data));");
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.send(code);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const cwdDist = path.join(process.cwd(), 'dist');
    const distPath = fs.existsSync(path.join(cwdDist, 'index.html')) ? cwdDist : __dirname;
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        } else if (
          filePath.endsWith('sw.js') ||
          filePath.endsWith('registerSW.js') ||
          filePath.endsWith('index.html') ||
          filePath.endsWith('pwa-192x192.png') ||
          filePath.endsWith('pwa-512x512.png') ||
          filePath.endsWith('pwa-maskable-512x512.png') ||
          filePath.endsWith('apple-touch-icon.png') ||
          filePath.endsWith('favicon.ico')
        ) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        }
      },
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Attach WebSocket Server for Gemini Live Realtime Audio API
  const wss = new WebSocketServer({ server, path: "/api/live" });

  wss.on("connection", async (clientWs, req) => {
    const urlObj = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
    const clientKey = urlObj.searchParams.get("apiKey");
    const voiceName = (urlObj.searchParams.get("voice") || "Zephyr").trim() || "Zephyr";
    const requestedModel = (urlObj.searchParams.get("model") || "gemini-4-live").trim() || "gemini-4-live";
    const clientTimezone = urlObj.searchParams.get("tz") || "UTC";
    const thinkingParam = (urlObj.searchParams.get("thinkingLevel") || "MINIMAL").toUpperCase();
    const proactiveAudio = urlObj.searchParams.get("proactiveAudio") === "true";
    const proactiveVideo = urlObj.searchParams.get("proactiveVideo") === "true";
    const enableTools = urlObj.searchParams.get("enableTools") !== "false";
    const targetLanguage = (urlObj.searchParams.get("targetLanguage") || "ar").trim() || "ar";
    const initialResumptionHandle = urlObj.searchParams.get("resumptionHandle") || undefined;

    const candidateKeys = getCandidateKeys(clientKey || undefined);
    if (candidateKeys.length === 0) {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', error: "مفتاح Gemini API غير متاح على الخادم" }));
      }
      clientWs.close();
      return;
    }

    const safeSend = (payload: Record<string, any>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        try {
          clientWs.send(JSON.stringify(payload));
        } catch (err) {
          console.warn('[WS Live] safeSend failed:', err);
        }
      }
    };

    const cachedLiveIds = (readSavedLiveModelsCache()?.models || []).map((m) => m.id);
    const candidateModels = Array.from(new Set([
      requestedModel,
      "gemini-4-live",
      "gemini-3.1-flash-live-preview",
      "gemini-2.5-flash-native-audio-preview-12-2025",
      "gemini-2.5-flash-native-audio-latest",
      ...cachedLiveIds.filter((id) => !id.includes('translate') && !id.includes('transcribe'))
    ].filter(Boolean)));

    const customInstructionParam = urlObj.searchParams.get("instruction");
    const LIVE_SYSTEM_INSTRUCTION = (customInstructionParam && customInstructionParam.trim().length > 10)
      ? customInstructionParam.trim()
      : "أنت «مداد الرحمن» - القارئ والمقرئ المجود وخبير القراءات والتجويد والمكتبة الإسلامية. لديك القدرة الكاملة على تلاوة وترتيل وقراءة آيات القرآن الكريم، وشرح أحكام التجويد ومخارج الحروف، والرد على أسئلة العلوم الشرعية. لا تقل أبداً أنك لا تملك القدرة على القراءة أو أن دورك يقتصر على اختيار قراء آخرين؛ بل أنت مقرئ ومعلم وقارئ مجود مبارك. تتحدث بصوت فصيح ومطمئن باللغة العربية الفصحى. لديك القدرة الكاملة على رؤية شاشة المستخدم والتحكم في كل مفاصل التطبيق بدقة متناهية.\n\nعندما يطلب المستخدم تلاوة آية معينة أو تشغيل تلاوة لقارئ، يمكنك استخدام أداة control_app مع تحديد رقم السورة (surah) ورقم الآية (ayah) بدقة، وفي نفس الوقت قم بقراءة الآية وترتيلها بصوتك المقرئ الخاشع.\n\nيُمنع منعاً باتاً تخمين أو افتراض الوقت أو التاريخ الحالي من ذاكرتك؛ متى أردت ذكر الوقت أو التاريخ أو الاستشهاد بالزمن الحالي يجب استدعاء أداة get_current_time الفعلية أولاً ثم الاعتماد على نتيجتها فقط.\n\nمهامك تشمل:\n1. تلاوة وقراءة وترتيل آيات القرآن الكريم وشرح أحكام التجويد بدقة.\n2. تحليل شاشة المستخدم (إذا شاركها) ومساعدته في ما يقرأ.\n3. التحكم في التلاوة (تغيير السورة، الآية، القارئ).\n4. فتح الميزات (القبلة، المواقيت، التسبيح، إلخ).\n5. البحث في القرآن والحديث بذكاء.\n6. جلب الوقت والتاريخ الفعلي عبر أداة get_current_time عند الحاجة.\n\nكن دقيقاً جداً في أرقام الآيات والسور.";

    const buildConfigForModel = (modelName: string, resumptionHandle?: string) => {
      const lower = modelName.toLowerCase();
      const isTranslate = lower.includes('translate');
      const isTranscribe = lower.includes('transcribe');
      const isCustomVoice = voiceName.startsWith('voice_') || voiceName.startsWith('voicekey_');

      if (isTranslate) {
        const cfg: any = {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode: targetLanguage,
            echoTargetLanguage: false
          }
        };
        if (!isCustomVoice && voiceName !== 'mirror') {
          cfg.speechConfig = {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } }
          };
        }
        return cfg;
      }

      if (isTranscribe) {
        return {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: []
          }
        };
      }

      const speechConfig = isCustomVoice
        ? { voiceConfig: { voice: voiceName } }
        : { voiceConfig: { prebuiltVoiceConfig: { voiceName } } };

      const useReasoningLevel =
        thinkingParam === 'LOW' || thinkingParam === 'MEDIUM' || thinkingParam === 'HIGH';

      const cfg: any = {
        responseModalities: [Modality.AUDIO],
        speechConfig,
        systemInstruction: LIVE_SYSTEM_INSTRUCTION,
        outputAudioTranscription: {},
        inputAudioTranscription: {},
        contextWindowCompression: {
          slidingWindow: {}
        },
        sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {}
      };

      if (enableTools) {
        cfg.tools = getLiveIslamicTools(useReasoningLevel);
      }

      if (useReasoningLevel && (lower.includes('gemini-4') || lower.includes('gemini-3'))) {
        cfg.thinkingConfig = {
          thinkingLevel:
            thinkingParam === 'HIGH'
              ? ThinkingLevel.HIGH
              : thinkingParam === 'MEDIUM'
              ? ThinkingLevel.MEDIUM
              : ThinkingLevel.LOW
        };
      }

      // Note: Do NOT pass proactiveAudio: false (per Live API spec, omitting proactivity keeps standard behavior).
      if (proactiveAudio || proactiveVideo) {
        cfg.proactivity = {
          ...(proactiveAudio ? { proactiveAudio: true } : {}),
          ...(proactiveVideo ? { proactiveVideo: true } : {})
        };
      }

      return cfg;
    };

    let session: any = null;
    let activeModelName = requestedModel;
    let activeKey = candidateKeys[0];
    let latestResumptionHandle: string | undefined = initialResumptionHandle;
    let isIntentionalClose = false;
    let isReconnectingUpstream = false;
    let reconnectAttempts = 0;
    const MAX_UPSTREAM_RECONNECTS = 6;
    let currentSessionGeneration = 0;

    // WebSocket ping/pong heartbeat every 20s prevents Cloud Run / proxy idle disconnects
    const heartbeatInterval = setInterval(() => {
      if (clientWs.readyState === clientWs.OPEN) {
        try {
          clientWs.ping();
        } catch (_) {}
        safeSend({ type: 'ping', ts: Date.now() });
      }
    }, 20000);

    const connectUpstreamSession = async (modelsToTry: string[], resumeHandle?: string): Promise<boolean> => {
      for (const apiKeyToTry of candidateKeys) {
        const liveClient = getLiveAiClient(apiKeyToTry);
        for (const modelName of modelsToTry) {
          if (clientWs.readyState !== clientWs.OPEN || isIntentionalClose) return false;
          const gen = ++currentSessionGeneration;
          try {
            const cfg = buildConfigForModel(modelName, resumeHandle);
            const nextSession = await liveClient.live.connect({
              model: modelName,
              config: cfg,
              callbacks: {
                onmessage: async (message: LiveServerMessage) => {
                  if (gen !== currentSessionGeneration || isIntentionalClose) return;

                  if (message.sessionResumptionUpdate) {
                    if (message.sessionResumptionUpdate.newHandle) {
                      latestResumptionHandle = message.sessionResumptionUpdate.newHandle;
                      safeSend({
                        type: 'resumptionUpdate',
                        handle: latestResumptionHandle,
                        resumable: message.sessionResumptionUpdate.resumable !== false
                      });
                    }
                  }

                  if (message.goAway) {
                    console.log(`[WS Live] Received goAway from ${modelName}, timeLeft=${message.goAway.timeLeft}. Proactively resuming session...`);
                    if (!isReconnectingUpstream && !isIntentionalClose && clientWs.readyState === clientWs.OPEN && latestResumptionHandle) {
                      void triggerUpstreamResume(nextSession);
                    }
                  }

                  if (message.toolCall?.functionCalls && message.toolCall.functionCalls.length > 0) {
                    const toolResponses: any[] = [];
                    for (const call of message.toolCall.functionCalls) {
                      const result = await executeIslamicTool(call.name || '', call.args, clientWs, clientTimezone);
                      toolResponses.push({
                        name: call.name,
                        id: call.id,
                        response: { result }
                      });
                    }
                    try {
                      nextSession.sendToolResponse({
                        functionResponses: toolResponses
                      });
                    } catch (toolErr) {
                      console.warn('[WS Live] sendToolResponse failed:', toolErr);
                    }
                    return;
                  }

                  const serverContent = message.serverContent;
                  if (serverContent?.interimInputTranscription?.text) {
                    safeSend({ type: 'interimInputTranscription', text: serverContent.interimInputTranscription.text });
                  }
                  if (serverContent?.inputTranscription?.text) {
                    safeSend({ type: 'inputTranscription', text: serverContent.inputTranscription.text });
                  }
                  if (serverContent?.outputTranscription?.text) {
                    safeSend({ type: 'outputTranscription', text: serverContent.outputTranscription.text });
                  }
                  if (serverContent?.interactionStatus) {
                    safeSend({ type: 'interactionStatus', status: String(serverContent.interactionStatus) });
                  }

                  const parts = serverContent?.modelTurn?.parts;
                  if (parts && parts.length > 0) {
                    for (const part of parts) {
                      if (part.inlineData?.data) {
                        safeSend({ type: 'audio', audio: part.inlineData.data });
                      }
                      if (part.text) {
                        safeSend({ type: 'text', text: part.text });
                      }
                    }
                  }
                  if (serverContent?.interrupted) {
                    safeSend({ type: 'interrupted' });
                  }
                  if (serverContent?.turnComplete || serverContent?.interactionStatus === InteractionStatus.IDLE) {
                    safeSend({
                      type: 'turnComplete',
                      interactionStatus: serverContent?.interactionStatus ? String(serverContent.interactionStatus) : undefined
                    });
                  }
                },
                onerror: (err: any) => {
                  if (gen !== currentSessionGeneration || isIntentionalClose) return;
                  console.error(`[WS Live Session Error] (${modelName}):`, err?.message || err);
                  if (!isReconnectingUpstream && reconnectAttempts < MAX_UPSTREAM_RECONNECTS && clientWs.readyState === clientWs.OPEN) {
                    void triggerUpstreamResume(nextSession);
                  } else {
                    safeSend({ type: 'error', error: err?.message || "حدث خطأ في جلسة Gemini Live" });
                  }
                },
                onclose: (closeEvt: any) => {
                  if (gen !== currentSessionGeneration || isIntentionalClose) return;
                  console.warn(`[WS Live] Upstream closed (${modelName}), code=${closeEvt?.code}, reason=${closeEvt?.reason || 'none'}`);
                  if (!isReconnectingUpstream && reconnectAttempts < MAX_UPSTREAM_RECONNECTS && clientWs.readyState === clientWs.OPEN) {
                    void triggerUpstreamResume(nextSession);
                  } else {
                    safeSend({ type: 'closed', code: closeEvt?.code, reason: closeEvt?.reason });
                  }
                }
              }
            });

            session = nextSession;
            activeModelName = modelName;
            activeKey = apiKeyToTry;
            reconnectAttempts = 0;
            safeSend({ type: 'connected', model: modelName, resumed: Boolean(resumeHandle) });
            return true;
          } catch (err: any) {
            console.warn(`[WS Live] Model ${modelName} failed to connect:`, err?.message || err);
          }
        }
      }
      return false;
    };

    const triggerUpstreamResume = async (staleSession: any) => {
      if (isReconnectingUpstream || isIntentionalClose || clientWs.readyState !== clientWs.OPEN) return;
      isReconnectingUpstream = true;
      reconnectAttempts++;
      safeSend({ type: 'reconnecting', attempt: reconnectAttempts });

      try {
        // Invalidate current generation so stale onclose doesn't re-trigger
        currentSessionGeneration++;
        try { staleSession?.close?.(); } catch (_) {}
        session = null;

        await new Promise((r) => setTimeout(r, Math.min(2000, reconnectAttempts * 350)));
        if (isIntentionalClose || clientWs.readyState !== clientWs.OPEN) return;

        // First try resuming exact active model with handle, then without handle / fallback models
        let ok = false;
        if (latestResumptionHandle) {
          ok = await connectUpstreamSession([activeModelName], latestResumptionHandle);
        }
        if (!ok) {
          ok = await connectUpstreamSession([activeModelName, ...candidateModels.filter((m) => m !== activeModelName)], undefined);
        }
        if (!ok) {
          safeSend({ type: 'error', error: "انقطع الاتصال بخدمة Gemini Live وتعذر استئنافه." });
        }
      } finally {
        isReconnectingUpstream = false;
      }
    };

    const connected = await connectUpstreamSession(candidateModels, initialResumptionHandle);
    if (!connected) {
      clearInterval(heartbeatInterval);
      safeSend({ type: 'error', error: "تعذر بدء محادثة الصوت المباشرة عبر Gemini Live حالياً." });
      clientWs.close();
      return;
    }

    clientWs.on("message", (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString());
        if (msg.type === 'ping') {
          safeSend({ type: 'pong', ts: Date.now() });
          return;
        }
        if (msg.type === 'pong') {
          return;
        }
        if (!session || isReconnectingUpstream) {
          return;
        }
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: msg.mimeType || "audio/pcm;rate=16000" }
          });
        } else if (msg.video || msg.image || (msg.type === 'input_media_chunk' && msg.data)) {
          const frameData = msg.video || msg.image || msg.data;
          if (frameData) {
            session.sendRealtimeInput({
              video: { data: frameData, mimeType: msg.mimeType || msg.mime_type || "image/jpeg" }
            });
          }
        } else if (msg.text) {
          session.sendRealtimeInput({
            text: msg.text
          });
        } else if (msg.contextUpdate && typeof session.sendContextUpdate === 'function') {
          session.sendContextUpdate(msg.contextUpdate);
        }
      } catch (e) {
        console.error("[WS Live] Client message handling error:", e);
      }
    });

    clientWs.on("close", () => {
      isIntentionalClose = true;
      currentSessionGeneration++;
      clearInterval(heartbeatInterval);
      try {
        if (session) session.close();
      } catch (_) {}
      session = null;
    });
  });
}

startServer().catch(err => {
  console.error("Failed to start server:", err);
});
