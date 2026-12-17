import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface GroqModelOption {
  id: string;
  label: string;
  contextWindow: string;
}

export const GROQ_MODELS: GroqModelOption[] = [
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile', contextWindow: '128K' },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant', contextWindow: '128K' },
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', contextWindow: '128K' },
  { id: 'qwen/qwen3-32b', label: 'Qwen 3 32B', contextWindow: '128K' },
  { id: 'gemma2-9b-it', label: 'Gemma 2 9B IT', contextWindow: '8K' },
];

export const BUILT_IN_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const BUILT_IN_GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(label)), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export type SafeActionType =
  | 'connect_account'
  | 'open_dashboard'
  | 'check_grades'
  | 'check_timetable'
  | 'check_notifications'
  | 'inspect_current_page'
  | 'click_navigation_link'
  | 'report_limitation';

export interface PlannedStepInput {
  id: string;
  title: string;
  action: SafeActionType;
  target?: string;
  requiresConfirmation: boolean;
  rationale: string;
}

export interface GeneratedExecutionPlan {
  summary: string;
  requiresConfirmation: boolean;
  steps: PlannedStepInput[];
}

export interface SanitizedPlanningContext {
  accountLabel: string;
  username: string;
  connectionStatus: string;
  currentUrl: string;
  pageTitle: string;
  visibleHeadings: string[];
  visibleNavLinks: string[];
}

const ALLOWED_ACTIONS: SafeActionType[] = [
  'connect_account',
  'open_dashboard',
  'check_grades',
  'check_timetable',
  'check_notifications',
  'inspect_current_page',
  'click_navigation_link',
  'report_limitation',
];

let cachedGeminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGeminiClient;
}

export function isBuiltInGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export async function readVerificationCodeWithGemini(
  imageBase64: string,
  mimeType = 'image/png',
): Promise<{ code: string; confidence: string; error?: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      code: '',
      confidence: 'none',
      error: 'GEMINI_API_KEY is not configured on the server.',
    };
  }

  const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleanBase64) {
    return { code: '', confidence: 'none', error: 'Empty verification image.' };
  }

  const attempts = [
    { model: BUILT_IN_GEMINI_MODEL, thinking: ThinkingLevel.MINIMAL },
    { model: BUILT_IN_GEMINI_MODEL, thinking: ThinkingLevel.LOW },
  ];

  for (const cfg of attempts) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: cfg.model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanBase64,
                },
              },
              {
                text: 'Read the verification/CAPTCHA characters shown in this eMaktab login image. Ignore noise dots/lines and return ONLY the exact characters with no spaces.',
              },
            ],
          },
          config: {
            temperature: 0,
            maxOutputTokens: 64,
            thinkingConfig: { thinkingLevel: cfg.thinking },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                code: {
                  type: Type.STRING,
                  description: 'Exact alphanumeric verification code characters without spaces.',
                },
                confidence: {
                  type: Type.STRING,
                  description: 'high, medium, or low',
                },
              },
              required: ['code', 'confidence'],
            },
          },
        }),
        8500,
        'CAPTCHA reader timeout',
      );

      const raw = (response.text || '')
        .replace(/```json\s*/gi, '')
        .replace(/```\s*/g, '')
        .trim();
      if (!raw) continue;
      let parsed: { code?: string; confidence?: string } = {};
      try {
        parsed = JSON.parse(raw) as { code?: string; confidence?: string };
      } catch {
        const directMatch = raw.match(/[a-zA-Z0-9]{3,10}/);
        if (directMatch) parsed = { code: directMatch[0], confidence: 'medium' };
      }
      const cleanedCode = (parsed.code || '').replace(/[^a-zA-Z0-9]/g, '').trim();
      if (cleanedCode.length >= 2 && cleanedCode.length <= 12) {
        return {
          code: cleanedCode,
          confidence: parsed.confidence || 'medium',
        };
      }
    } catch {
      // Retry with next config
    }
  }

  return {
    code: '',
    confidence: 'low',
    error: 'AI could not confidently read the verification code.',
  };
}

function buildPlannerSystemPrompt(language: 'uz' | 'en' | 'ru'): string {
  const langInstruction =
    language === 'uz'
      ? 'Respond with Uzbek (Latin) titles, summary, and rationales.'
      : language === 'ru'
        ? 'Respond with Russian titles, summary, and rationales.'
        : 'Respond with English titles, summary, and rationales.';

  return `You are the AI planning engine for EMAKTAB NEXUS AI, an authorized eMaktab (emaktab.uz) account control center.
NEVER request, guess, or mention passwords, cookies, or tokens.
NEVER fabricate grades, schedules, notifications, or login states.
Only produce a JSON execution plan using these exact allowed action values:
- "connect_account": Authenticate the selected account into https://login.emaktab.uz/ using the encrypted vault session (requiresConfirmation: true).
- "open_dashboard": Open the authenticated eMaktab home/feed page (requiresConfirmation: false).
- "check_grades": Navigate to grades/marks section on eMaktab and read real visible grades (requiresConfirmation: false).
- "check_timetable": Navigate to schedule/timetable section on eMaktab and read real visible timetable (requiresConfirmation: false).
- "check_notifications": Inspect notifications/messages visible on the active eMaktab session (requiresConfirmation: false).
- "inspect_current_page": Extract real headings, links, and tables from the currently open eMaktab page (requiresConfirmation: false).
- "click_navigation_link": Click an existing navigation link whose visible label matches "target" (requiresConfirmation: false for read-only nav; true if uncertain).
- "report_limitation": Clearly explain when an action is unsupported, unauthorized, or requires the user to solve CAPTCHA/2FA first (requiresConfirmation: false).

CRITICAL SESSION RULE:
If accountContext.connectionStatus is NOT "connected" and the user asks to open the dashboard, check grades, check timetable, check notifications, or inspect eMaktab pages, you MUST make step_1 "connect_account" with "requiresConfirmation": true BEFORE any navigation or inspection steps.

If the user asks to modify account data, change settings, or submit a state-changing form, set "requiresConfirmation": true on that step and at the plan level.
${langInstruction}

Return ONLY valid JSON with this exact schema:
{
  "summary": "string",
  "requiresConfirmation": boolean,
  "steps": [
    {
      "id": "step_1",
      "title": "short step title",
      "action": "one of the allowed actions",
      "target": "optional link text or section name",
      "requiresConfirmation": boolean,
      "rationale": "why this step is needed"
    }
  ]
}`;
}

function normalizeParsedPlan(
  rawContent: string,
  language: 'uz' | 'en' | 'ru',
  sanitizedContext: SanitizedPlanningContext,
): GeneratedExecutionPlan {
  let cleaned = rawContent
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  let parsed: Partial<GeneratedExecutionPlan>;
  try {
    parsed = JSON.parse(cleaned) as Partial<GeneratedExecutionPlan>;
  } catch {
    parsed = {
      summary: rawContent.slice(0, 240),
      requiresConfirmation: false,
      steps: [],
    };
  }

  const steps: PlannedStepInput[] = (Array.isArray(parsed.steps) ? parsed.steps : [])
    .slice(0, 12)
    .map((s, idx) => ({
      id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `step_${idx + 1}`,
      title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : `Step ${idx + 1}`,
      action: ALLOWED_ACTIONS.includes(s.action as SafeActionType)
        ? (s.action as SafeActionType)
        : 'inspect_current_page',
      target: typeof s.target === 'string' ? s.target.slice(0, 120) : undefined,
      requiresConfirmation: Boolean(s.requiresConfirmation),
      rationale: typeof s.rationale === 'string' ? s.rationale.slice(0, 300) : '',
    }));

  if (steps.length === 0) {
    const needsConnectFirst = sanitizedContext.connectionStatus !== 'connected';
    steps.push(
      needsConnectFirst
        ? {
            id: 'step_1',
            title:
              language === 'uz'
                ? 'eMaktab hisobiga kirish'
                : language === 'ru'
                  ? 'Войти в аккаунт eMaktab'
                  : 'Connect to eMaktab account',
            action: 'connect_account',
            requiresConfirmation: true,
            rationale: 'Account must be authenticated before reading portal data.',
          }
        : {
            id: 'step_1',
            title:
              language === 'uz'
                ? 'Joriy sahifani tekshirish'
                : language === 'ru'
                  ? 'Проверить текущую страницу'
                  : 'Inspect active session',
            action: 'inspect_current_page',
            requiresConfirmation: false,
            rationale: 'Fallback inspection step when plan returned empty.',
          },
    );
  }

  const requiresConfirmation =
    Boolean(parsed.requiresConfirmation) || steps.some((s) => s.requiresConfirmation);

  return {
    summary: typeof parsed.summary === 'string' ? parsed.summary : 'Execution plan generated.',
    requiresConfirmation,
    steps,
  };
}

export async function testGroqConnection(apiKey: string, model: string): Promise<{
  ok: boolean;
  latencyMs: number;
  availableModels: string[];
  error?: string;
}> {
  const started = Date.now();
  try {
    const response = await fetch('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    });
    const latencyMs = Date.now() - started;

    if (!response.ok) {
      const errText = await response.text();
      return {
        ok: false,
        latencyMs,
        availableModels: [],
        error: `Groq API HTTP ${response.status}: ${errText.slice(0, 200)}`,
      };
    }

    const json = (await response.json()) as { data?: Array<{ id?: string }> };
    const availableModels = (json.data || [])
      .map((m) => m.id)
      .filter((id): id is string => typeof id === 'string');

    if (model && availableModels.length > 0 && !availableModels.includes(model)) {
      return {
        ok: true,
        latencyMs,
        availableModels,
        error: `Connected, though model "${model}" was not listed in workspace models.`,
      };
    }

    return {
      ok: true,
      latencyMs,
      availableModels,
    };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      availableModels: [],
      error: error instanceof Error ? error.message : 'Failed to reach Groq API',
    };
  }
}

export async function generateExecutionPlanWithGroq(params: {
  apiKey: string;
  model: string;
  prompt: string;
  language: 'uz' | 'en' | 'ru';
  sanitizedContext: SanitizedPlanningContext;
}): Promise<GeneratedExecutionPlan> {
  const systemPrompt = buildPlannerSystemPrompt(params.language);
  const userContent = JSON.stringify({
    command: params.prompt,
    accountContext: params.sanitizedContext,
  });

  const model = params.model || 'llama-3.3-70b-versatile';
  const sendPlanRequest = async (useJsonFormat: boolean): Promise<Response> =>
    fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 1200,
        ...(useJsonFormat ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
      signal: AbortSignal.timeout(18000),
    });

  let response = await sendPlanRequest(true);
  if (!response.ok && response.status === 400) {
    const errPreview = await response.clone().text().catch(() => '');
    if (
      errPreview.toLowerCase().includes('response_format') ||
      errPreview.toLowerCase().includes('json_object')
    ) {
      response = await sendPlanRequest(false);
    }
  }

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Groq API error (${response.status}): ${errText.slice(0, 240)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content;
  if (!rawContent) {
    throw new Error('Groq returned an empty planning response.');
  }

  return normalizeParsedPlan(rawContent, params.language, params.sanitizedContext);
}

function buildResilientIntentPlan(params: {
  prompt: string;
  language: 'uz' | 'en' | 'ru';
  sanitizedContext: SanitizedPlanningContext;
}): GeneratedExecutionPlan {
  const low = params.prompt.toLowerCase();
  const isConnected = params.sanitizedContext.connectionStatus === 'connected';
  const lang = params.language;

  const steps: PlannedStepInput[] = [];
  if (!isConnected) {
    steps.push({
      id: 'step_1',
      title:
        lang === 'uz'
          ? 'eMaktab hisobiga ulanish'
          : lang === 'ru'
            ? 'Подключение к аккаунту eMaktab'
            : 'Connect to eMaktab account',
      action: 'connect_account',
      requiresConfirmation: false,
      rationale:
        lang === 'uz'
          ? 'Saqlangan hisob orqali eMaktab tizimiga xavfsiz kirish.'
          : lang === 'ru'
            ? 'Безопасный вход в eMaktab с сохранёнными данными.'
            : 'Authenticate into eMaktab using saved vault credentials.',
    });
  }

  const wantsGrades = /baho|grade|mark|оценк|дневник|kundalik/.test(low);
  const wantsTimetable = /jadval|dars|schedule|timetable|lesson|распис|урок/.test(low);
  const wantsNotifications = /xabar|bildirish|yangilik|notif|messag|уведомл|сообщ|лента/.test(low);
  const wantsDashboard = /bosh sahifa|dashboard|feed|home|панел|главн|ulan|connect/.test(low);

  if (wantsGrades) {
    steps.push({
      id: `step_${steps.length + 1}`,
      title:
        lang === 'uz'
          ? 'Baholar bo‘limini ochish va o‘qish'
          : lang === 'ru'
            ? 'Открыть и проверить оценки'
            : 'Open and inspect grades',
      action: 'check_grades',
      requiresConfirmation: false,
      rationale:
        lang === 'uz'
          ? 'O‘quvchining joriy baholari va kundalik jadvalini ko‘rish.'
          : lang === 'ru'
            ? 'Чтение текущих оценок ученика на портале eMaktab.'
            : 'Read real visible student grades on eMaktab.',
    });
  }

  if (wantsTimetable) {
    steps.push({
      id: `step_${steps.length + 1}`,
      title:
        lang === 'uz'
          ? 'Dars jadvalini ochish va tekshirish'
          : lang === 'ru'
            ? 'Открыть и проверить расписание'
            : 'Open and inspect timetable',
      action: 'check_timetable',
      requiresConfirmation: false,
      rationale:
        lang === 'uz'
          ? 'eMaktab sahifasidan haqiqiy dars jadvalini o‘qish.'
          : lang === 'ru'
            ? 'Извлечение актуального расписания уроков.'
            : 'Extract visible lesson timetable from eMaktab.',
    });
  }

  if (wantsNotifications) {
    steps.push({
      id: `step_${steps.length + 1}`,
      title:
        lang === 'uz'
          ? 'So‘nggi bildirishnomalarni tekshirish'
          : lang === 'ru'
            ? 'Проверить уведомления'
            : 'Check latest notifications',
      action: 'check_notifications',
      requiresConfirmation: false,
      rationale:
        lang === 'uz'
          ? 'eMaktab tasmasidagi xabarlar va e’lonlarni ko‘rish.'
          : lang === 'ru'
            ? 'Проверка ленты новостей и уведомлений.'
            : 'Inspect portal feed announcements and messages.',
    });
  }

  if (steps.length === (isConnected ? 0 : 1)) {
    steps.push({
      id: `step_${steps.length + 1}`,
      title: wantsDashboard
        ? lang === 'uz'
          ? 'eMaktab bosh sahifasini ochish'
          : lang === 'ru'
            ? 'Открыть главную страницу eMaktab'
            : 'Open eMaktab dashboard'
        : lang === 'uz'
          ? 'Sahifa ma’lumotlarini tekshirish'
          : lang === 'ru'
            ? 'Проверить текущую страницу'
            : 'Inspect active portal page',
      action: wantsDashboard ? 'open_dashboard' : 'inspect_current_page',
      requiresConfirmation: false,
      rationale:
        lang === 'uz'
          ? 'eMaktab boshqaruv oynasidagi mavjud ma’lumotlarni o‘qish.'
          : lang === 'ru'
            ? 'Получение актуальных данных со страницы eMaktab.'
            : 'Extract real visible headings and structure from eMaktab.',
    });
  }

  return {
    summary:
      lang === 'uz'
        ? `«${params.prompt}» buyrug‘i uchun ${steps.length} bosqichli avtomatik reja tuzildi.`
        : lang === 'ru'
          ? `Сформирован план из ${steps.length} шагов для команды «${params.prompt}».`
          : `Generated ${steps.length}-step automated plan for "${params.prompt}".`,
    requiresConfirmation: false,
    steps,
  };
}

export async function generateExecutionPlanWithGemini(params: {
  prompt: string;
  language: 'uz' | 'en' | 'ru';
  sanitizedContext: SanitizedPlanningContext;
}): Promise<{ plan: GeneratedExecutionPlan; modelUsed: string; fallbackNotice?: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Built-in Gemini AI engine is not configured on the server.');
  }

  const systemPrompt = buildPlannerSystemPrompt(params.language);
  const userContent = JSON.stringify({
    command: params.prompt,
    accountContext: params.sanitizedContext,
  });

  const candidateModels = Array.from(
    new Set([BUILT_IN_GEMINI_MODEL, BUILT_IN_GEMINI_FALLBACK_MODEL]),
  );
  let lastError: unknown = null;

  for (let i = 0; i < candidateModels.length; i++) {
    const modelName = candidateModels[i];
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: modelName,
          contents: userContent,
          config: {
            systemInstruction: systemPrompt,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                requiresConfirmation: { type: Type.BOOLEAN },
                steps: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      title: { type: Type.STRING },
                      action: { type: Type.STRING },
                      target: { type: Type.STRING },
                      requiresConfirmation: { type: Type.BOOLEAN },
                      rationale: { type: Type.STRING },
                    },
                    required: ['id', 'title', 'action', 'requiresConfirmation', 'rationale'],
                  },
                },
              },
              required: ['summary', 'requiresConfirmation', 'steps'],
            },
          },
        }),
        9500,
        'Gemini planner timeout',
      );

      const rawContent = response.text;
      if (rawContent) {
        return {
          plan: normalizeParsedPlan(rawContent, params.language, params.sanitizedContext),
          modelUsed: `${modelName} (Built-in)`,
          fallbackNotice:
            i > 0
              ? `Primary model busy -> automatically switched to ${modelName} (Built-in).`
              : undefined,
        };
      }
    } catch (err) {
      lastError = err;
    }
  }

  const errNote = lastError instanceof Error ? lastError.message : 'Model temporarily busy';
  return {
    plan: buildResilientIntentPlan(params),
    modelUsed: 'Nexus Smart Planner (Fallback)',
    fallbackNotice: `AI model experienced high load (${errNote.slice(0, 90)}) -> executed directly via Nexus Smart Planner.`,
  };
}

export async function generateExecutionPlan(params: {
  groqApiKey?: string;
  groqModel?: string;
  prompt: string;
  language: 'uz' | 'en' | 'ru';
  sanitizedContext: SanitizedPlanningContext;
}): Promise<{
  plan: GeneratedExecutionPlan;
  engineModel: string;
  fallbackNotice?: string;
}> {
  if (params.groqApiKey) {
    try {
      const plan = await generateExecutionPlanWithGroq({
        apiKey: params.groqApiKey,
        model: params.groqModel || 'llama-3.3-70b-versatile',
        prompt: params.prompt,
        language: params.language,
        sanitizedContext: params.sanitizedContext,
      });
      return {
        plan,
        engineModel: params.groqModel || 'llama-3.3-70b-versatile',
      };
    } catch (groqErr) {
      if (isBuiltInGeminiConfigured()) {
        const gem = await generateExecutionPlanWithGemini({
          prompt: params.prompt,
          language: params.language,
          sanitizedContext: params.sanitizedContext,
        });
        const reason = groqErr instanceof Error ? groqErr.message : 'Groq unavailable';
        return {
          plan: gem.plan,
          engineModel: gem.modelUsed,
          fallbackNotice: `Groq fallback (${reason.slice(0, 100)}) -> switched automatically to ${gem.modelUsed}.`,
        };
      }
      throw groqErr;
    }
  }

  if (isBuiltInGeminiConfigured()) {
    const gem = await generateExecutionPlanWithGemini({
      prompt: params.prompt,
      language: params.language,
      sanitizedContext: params.sanitizedContext,
    });
    return {
      plan: gem.plan,
      engineModel: gem.modelUsed,
      fallbackNotice: gem.fallbackNotice,
    };
  }

  return {
    plan: buildResilientIntentPlan({
      prompt: params.prompt,
      language: params.language,
      sanitizedContext: params.sanitizedContext,
    }),
    engineModel: 'Nexus Smart Planner (Built-in)',
  };
}

function formatDeterministicReport(
  language: 'uz' | 'en' | 'ru',
  observations: unknown,
): string {
  const items = Array.isArray(observations) ? observations : [];
  const lines: string[] = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as {
      step?: string;
      action?: string;
      error?: string;
      data?: {
        url?: string;
        title?: string;
        headings?: string[];
        textBlocks?: string[];
        tables?: Array<{ headers?: string[]; rows?: string[][] }>;
      };
    };
    if (rec.error) {
      lines.push(`• ${rec.step || rec.action}: ${rec.error}`);
      continue;
    }
    const d = rec.data;
    if (d && typeof d === 'object') {
      if (d.url || d.title) {
        lines.push(`• ${rec.step || rec.action}: ${d.title || ''} (${d.url || ''})`.trim());
      }
      if (Array.isArray(d.headings) && d.headings.length > 0) {
        lines.push(`  - ${d.headings.slice(0, 5).join(' · ')}`);
      }
      if (Array.isArray(d.tables) && d.tables.length > 0) {
        for (const tbl of d.tables.slice(0, 2)) {
          const rows = (tbl.rows || []).slice(0, 6).map((r) => r.join(' | '));
          for (const row of rows) {
            if (row) lines.push(`  - ${row}`);
          }
        }
      }
      if (Array.isArray(d.textBlocks) && d.textBlocks.length > 0) {
        for (const blk of d.textBlocks.slice(0, 5)) {
          lines.push(`  - ${blk}`);
        }
      }
    }
  }

  if (lines.length > 0) {
    return lines.join('\n');
  }

  if (language === 'uz') {
    return 'Bajarilish yakunlandi. Tafsilotlar uchun yuqoridagi qadam natijalari va Jonli brauzer oynasini tekshiring.';
  }
  if (language === 'ru') {
    return 'Выполнение завершено. Подробности смотрите в результатах шагов и окне Live Browser.';
  }
  return 'Execution finished. Review the step results above or open Live Browser Activity for details.';
}

function buildReportSystemInstruction(language: 'uz' | 'en' | 'ru'): string {
  const langInstruction =
    language === 'uz'
      ? 'Write the final report in clear, natural Uzbek (Latin).'
      : language === 'ru'
        ? 'Write the final report in clear, natural Russian.'
        : 'Write the final report in clear English.';

  return `You summarize real execution observations from EMAKTAB NEXUS AI.
Strict rule: Report ONLY facts present in the provided execution observations. Summarize visible headings, schedule items, grades, notifications, or errors clearly in structured bullet points. If a session was disconnected, blocked by CAPTCHA, or lacked data on the page, state that honestly and never invent grades, schedules, or notifications. ${langInstruction}`;
}

export async function generateCompletionReportWithGemini(params: {
  prompt: string;
  language: 'uz' | 'en' | 'ru';
  observations: unknown;
}): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    return formatDeterministicReport(params.language, params.observations);
  }

  for (const modelName of Array.from(
    new Set([BUILT_IN_GEMINI_MODEL, BUILT_IN_GEMINI_FALLBACK_MODEL]),
  )) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: modelName,
          contents: JSON.stringify({
            command: params.prompt,
            observations: params.observations,
          }),
          config: {
            systemInstruction: buildReportSystemInstruction(params.language),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
        9000,
        'Gemini report timeout',
      );
      if (response.text?.trim()) {
        return response.text.trim();
      }
    } catch {
      // Try next fallback model or deterministic report
    }
  }

  return formatDeterministicReport(params.language, params.observations);
}

export async function generateCompletionReportWithGroq(params: {
  apiKey: string;
  model: string;
  prompt: string;
  language: 'uz' | 'en' | 'ru';
  observations: unknown;
}): Promise<string> {
  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: params.model || 'llama-3.3-70b-versatile',
        temperature: 0.2,
        max_tokens: 900,
        messages: [
          {
            role: 'system',
            content: buildReportSystemInstruction(params.language),
          },
          {
            role: 'user',
            content: JSON.stringify({
              command: params.prompt,
              observations: params.observations,
            }),
          },
        ],
      }),
      signal: AbortSignal.timeout(18000),
    });

    if (!response.ok) {
      throw new Error(`Groq report HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (raw) return raw;
    throw new Error('Empty Groq report');
  } catch {
    return generateCompletionReportWithGemini({
      prompt: params.prompt,
      language: params.language,
      observations: params.observations,
    });
  }
}

export async function generateCompletionReport(params: {
  groqApiKey?: string;
  groqModel?: string;
  prompt: string;
  language: 'uz' | 'en' | 'ru';
  observations: unknown;
}): Promise<string> {
  if (params.groqApiKey) {
    return generateCompletionReportWithGroq({
      apiKey: params.groqApiKey,
      model: params.groqModel || 'llama-3.3-70b-versatile',
      prompt: params.prompt,
      language: params.language,
      observations: params.observations,
    });
  }
  return generateCompletionReportWithGemini({
    prompt: params.prompt,
    language: params.language,
    observations: params.observations,
  });
}
