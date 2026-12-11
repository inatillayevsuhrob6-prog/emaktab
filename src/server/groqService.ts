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

export const BUILT_IN_GEMINI_MODEL = 'gemini-4-hydrogen';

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

export async function generateExecutionPlanWithGemini(params: {
  prompt: string;
  language: 'uz' | 'en' | 'ru';
  sanitizedContext: SanitizedPlanningContext;
}): Promise<GeneratedExecutionPlan> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Built-in Gemini AI engine is not configured on the server.');
  }

  const systemPrompt = buildPlannerSystemPrompt(params.language);
  const userContent = JSON.stringify({
    command: params.prompt,
    accountContext: params.sanitizedContext,
  });

  const response = await ai.models.generateContent({
    model: BUILT_IN_GEMINI_MODEL,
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
  });

  const rawContent = response.text;
  if (!rawContent) {
    throw new Error('Built-in AI returned an empty planning response.');
  }

  return normalizeParsedPlan(rawContent, params.language, params.sanitizedContext);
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
        const plan = await generateExecutionPlanWithGemini({
          prompt: params.prompt,
          language: params.language,
          sanitizedContext: params.sanitizedContext,
        });
        const reason = groqErr instanceof Error ? groqErr.message : 'Groq unavailable';
        return {
          plan,
          engineModel: `${BUILT_IN_GEMINI_MODEL} (Built-in)`,
          fallbackNotice: `Groq fallback (${reason.slice(0, 120)}) -> switched automatically to Built-in AI.`,
        };
      }
      throw groqErr;
    }
  }

  const plan = await generateExecutionPlanWithGemini({
    prompt: params.prompt,
    language: params.language,
    sanitizedContext: params.sanitizedContext,
  });
  return {
    plan,
    engineModel: `${BUILT_IN_GEMINI_MODEL} (Built-in)`,
  };
}

function getFallbackReportMessage(language: 'uz' | 'en' | 'ru'): string {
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
    return getFallbackReportMessage(params.language);
  }

  try {
    const response = await ai.models.generateContent({
      model: BUILT_IN_GEMINI_MODEL,
      contents: JSON.stringify({
        command: params.prompt,
        observations: params.observations,
      }),
      config: {
        systemInstruction: buildReportSystemInstruction(params.language),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    return response.text?.trim() || getFallbackReportMessage(params.language);
  } catch {
    return getFallbackReportMessage(params.language);
  }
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
