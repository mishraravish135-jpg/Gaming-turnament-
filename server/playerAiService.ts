import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface PlayerAiChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface PlayerAiGroundingSource {
  title: string;
  url: string;
}

export interface PlayerAiDistilledLearning {
  topic: string;
  languageDetected: string;
  playerIntent: string;
  communicationPattern: string;
  learnedStrategy: string;
  summaryForMasterAi: string;
}

export interface PlayerAiRunInput {
  playerUid: string;
  playerIgn: string;
  message: string;
  history: PlayerAiChatTurn[];
  platformContext: {
    tournamentsSummary: string;
    supportSummary: string;
    learnedKnowledgeSummary: string;
  };
}

export interface PlayerAiRunOutput {
  reply: string;
  groundingSources: PlayerAiGroundingSource[];
  learning: PlayerAiDistilledLearning;
}

const MODEL_ID = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildConversationContents(history: PlayerAiChatTurn[], latestMessage: string) {
  const cleaned: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const turn of history.slice(-10)) {
    const text = String(turn.text || '').trim().slice(0, 1500);
    if (!text) continue;
    const role: 'user' | 'model' = turn.role === 'assistant' ? 'model' : 'user';
    if (cleaned.length === 0 && role === 'model') continue;
    if (cleaned.length > 0 && cleaned[cleaned.length - 1].role === role) {
      cleaned[cleaned.length - 1].parts[0].text += `\n${text}`;
    } else {
      cleaned.push({ role, parts: [{ text }] });
    }
  }
  const latestTrimmed = latestMessage.trim().slice(0, 1500);
  if (cleaned.length > 0 && cleaned[cleaned.length - 1].role === 'user') {
    cleaned[cleaned.length - 1].parts[0].text += `\n${latestTrimmed}`;
  } else {
    cleaned.push({ role: 'user', parts: [{ text: latestTrimmed }] });
  }
  return cleaned;
}

function extractGroundingSources(response: unknown): PlayerAiGroundingSource[] {
  const respObj = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const chunks = respObj?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const seen = new Set<string>();
  const sources: PlayerAiGroundingSource[] = [];
  for (const chunk of chunks) {
    const url = chunk?.web?.uri?.trim();
    if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    sources.push({
      title: (chunk.web?.title || url).trim().slice(0, 120),
      url: url.slice(0, 300),
    });
    if (sources.length >= 6) break;
  }
  return sources;
}

export async function runPlayerCommunicationAi(input: PlayerAiRunInput): Promise<PlayerAiRunOutput> {
  const ai = getGeminiClient();

  const systemInstruction = [
    'You are BOOYAH ARENA Player Guide — a friendly, helpful esports assistant built exclusively for BOOYAH ARENA tournament players.',
    'COMMUNICATION RULES:',
    '- Always reply in the exact language & style the player uses (Hindi in Devanagari, Hinglish in Roman script, or English). Keep tone respectful, gamer-friendly, clear, and concise.',
    '- Learn natural conversational patterns and communication clarity from player queries. You can use Google Search when players ask about Free Fire esports tips, character combinations, weapons, sensitivity, custom room tactics, or tournament etiquette.',
    '- Help players clearly with: tournament registration slots, QR / Google Pay / PhonePe / Paytm UPI payments & 12-digit UTR submission, Room ID & Password release timing (released strictly to confirmed bookings 10-15 mins before match start), kill rewards & Booyah points, and wallet withdrawals.',
    '- STRICT PRIVACY & SAFETY BOUNDARY:',
    '  1. NEVER disclose private Admin data, other players PII, UTR numbers, or Room ID/Password in this chat — tell players to view verified Room credentials inside their Player Dashboard -> My Tournaments & Matches.',
    '  2. NEVER invent fake tournaments or guarantee refunds/approvals; explain clearly how Admin verification works.',
    '  3. NEVER pretend you ran auto-repair or changed backend database records.',
    '',
    'LIVE PLATFORM TOURNAMENTS CONTEXT:',
    input.platformContext.tournamentsSummary || 'No active tournament summary available.',
    '',
    'SUPPORT & PAYMENT GUIDANCE:',
    input.platformContext.supportSummary || 'Players verify UTR inside Squad Registration or Player Dashboard.',
    '',
    'RECENT MASTER AI LEARNED COMMUNICATION INSIGHTS:',
    input.platformContext.learnedKnowledgeSummary || 'Building fresh communication insights from live player conversations.',
  ].join('\n');

  const contents = buildConversationContents(input.history, input.message);

  const modelsToTry = [MODEL_ID, 'gemini-3.1-flash-lite', 'gemini-4-neon'];
  let chatResponse: any = null;
  let lastError: unknown = null;

  if (ai) {
    for (const modelName of modelsToTry) {
      let attempts = 0;
      while (attempts < 2) {
        attempts++;
        try {
          chatResponse = await ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              tools: [{ googleSearch: {} }],
            },
          });
          if (chatResponse && (chatResponse.text || '').trim()) {
            break;
          }
        } catch (err: unknown) {
          lastError = err;
          const errStr = String(err || '').toLowerCase();
          const isRateLimit = errStr.includes('429') || errStr.includes('resource_exhausted') || errStr.includes('quota');
          if (isRateLimit && attempts < 2) {
            await new Promise((r) => setTimeout(r, 1000 * attempts));
            continue;
          }
          break;
        }
      }
      if (chatResponse && (chatResponse.text || '').trim()) {
        break;
      }
    }
  }

  let replyText = '';
  if (chatResponse && (chatResponse.text || '').trim()) {
    replyText = chatResponse.text.trim();
  } else {
    // Graceful deterministic fallback response when API quota is exhausted
    const userMsgLower = input.message.toLowerCase();
    if (userMsgLower.includes('room') || userMsgLower.includes('id') || userMsgLower.includes('password')) {
      replyText = 'Room ID & Passwords are published in your Player Dashboard -> My Tournaments & Matches 10–15 minutes before match start for confirmed slot holders.';
    } else if (userMsgLower.includes('pay') || userMsgLower.includes('utr') || userMsgLower.includes('withdraw')) {
      replyText = 'To verify payments, submit your 12-digit UTR after paying via UPI. For withdrawals, request any available balance directly in your Wallet Center.';
    } else {
      replyText = 'Welcome to BOOYAH ARENA! You can register for Solo, Duo, and Squad tournaments, verify your Free Fire UIDs, and track live leaderboards in your Player Dashboard.';
    }
  }

  const groundingSources = extractGroundingSources(chatResponse);

  // Call 2: Structured Learning Extraction to teach Master AI (Learning-Only Vault)
  let learning: PlayerAiDistilledLearning = {
    topic: input.message.trim().slice(0, 80) || 'Player Query',
    languageDetected: /[\u0900-\u097F]/.test(input.message) ? 'Hindi' : 'Hinglish / English',
    playerIntent: 'Tournament or gameplay guidance',
    communicationPattern: `Direct player question by ${input.playerIgn}`,
    learnedStrategy: replyText.slice(0, 320),
    summaryForMasterAi: `Player (${input.playerIgn}) asked: "${input.message.slice(0, 180)}". AI replied clearly with ${groundingSources.length} web source(s).`,
  };

  if (ai) {
    try {
      const distillPrompt = [
        'Analyze this single player-AI conversation turn so the BOOYAH ARENA Master AI can learn communication skills, common player confusion points, and useful Free Fire esports knowledge WITHOUT taking any autonomous action.',
        `Player IGN: ${input.playerIgn}`,
        `Player Message: ${input.message.slice(0, 1200)}`,
        `AI Reply: ${replyText.slice(0, 1800)}`,
        groundingSources.length > 0
          ? `Web Sources Used: ${groundingSources.map((s) => `${s.title} (${s.url})`).join(' | ')}`
          : 'Web Sources Used: None',
      ].join('\n');

      const distillResponse = await ai.models.generateContent({
        model: MODEL_ID,
        contents: distillPrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              topic: {
                type: Type.STRING,
                description: 'Short category/topic title under 80 chars.',
              },
              languageDetected: {
                type: Type.STRING,
                description: 'One of: Hindi, Hinglish, English, or Mixed.',
              },
              playerIntent: {
                type: Type.STRING,
                description: 'Concise intent label under 120 chars.',
              },
              communicationPattern: {
                type: Type.STRING,
                description: 'Observed phrasing/tone pattern & how AI should communicate warmly with similar players (under 240 chars).',
              },
              learnedStrategy: {
                type: Type.STRING,
                description: 'Key answer or internet-grounded insight learned for future responses (under 400 chars).',
              },
              summaryForMasterAi: {
                type: Type.STRING,
                description: 'Actionable passive training takeaway for Master AI Learning Vault (under 600 chars).',
              },
            },
            required: [
              'topic',
              'languageDetected',
              'playerIntent',
              'communicationPattern',
              'learnedStrategy',
              'summaryForMasterAi',
            ],
          },
        },
      });

      const rawJson = (distillResponse.text || '').trim();
      if (rawJson) {
        const parsed = JSON.parse(rawJson) as Partial<PlayerAiDistilledLearning>;
        learning = {
          topic: String(parsed.topic || learning.topic).slice(0, 120),
          languageDetected: String(parsed.languageDetected || learning.languageDetected).slice(0, 32),
          playerIntent: String(parsed.playerIntent || learning.playerIntent).slice(0, 160),
          communicationPattern: String(parsed.communicationPattern || learning.communicationPattern).slice(0, 300),
          learnedStrategy: String(parsed.learnedStrategy || learning.learnedStrategy).slice(0, 500),
          summaryForMasterAi: String(parsed.summaryForMasterAi || learning.summaryForMasterAi).slice(0, 800),
        };
      }
    } catch {
      // Keep safe structured fallback extracted directly from the real Gemini response above
    }
  }

  return {
    reply: replyText.slice(0, 3900),
    groundingSources,
    learning,
  };
}
