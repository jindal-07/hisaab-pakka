'use strict';
/**
 * Optional: Claude-based parsing when ANTHROPIC_API_KEY is set.
 * Any error, refusal or timeout returns null and the caller falls back to the rule-based parser.
 */
const { z } = require('zod');

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
let client = null;
let zodOutputFormat = null;

function enabled() { return Boolean(process.env.ANTHROPIC_API_KEY); }

function getClient() {
  if (!client) {
    const Anthropic = require('@anthropic-ai/sdk').default || require('@anthropic-ai/sdk');
    ({ zodOutputFormat } = require('@anthropic-ai/sdk/helpers/zod'));
    client = new Anthropic({ timeout: 10000, maxRetries: 1 });
  }
  return client;
}

const Parsed = z.object({
  intent: z.enum(['log', 'payment', 'balance', 'weekly', 'days', 'case', 'help', 'confirm_yes', 'confirm_no', 'unknown']),
  employer: z.string().nullable(),
  site: z.string().nullable(),
  date_offset_days: z.number().int().nullable(),
  hours: z.number().nullable(),
  agreed_rate: z.number().nullable(),
  paid: z.number().nullable(),
  advance: z.number().nullable(),
  half_day: z.boolean(),
});

const SYSTEM = `You extract structured data from one spoken sentence by an Indian daily-wage worker (Hindi, Hinglish, Devanagari or Roman script, possibly misheard by speech recognition).
Intents: log = describing a day of work; payment = employer paid money without a new work day; balance = asking how much is owed; weekly = asking this week's earnings; days = asking how many days worked; case = asking to make a complaint/claim ("case banao"); help; confirm_yes / confirm_no = short yes/no; unknown.
Fields: employer = the thekedar/malik/seth's name only (e.g. "Sharma"), keep the script the worker used; if it matches one of the known employers, return that exact spelling. site = work location like "Sector 62". date_offset_days: 0 for aaj/today, -1 for kal, -2 for parson. agreed_rate = rupees agreed per day ("tay hua"). paid = rupees received today ("mila/diya"). advance = rupees taken as advance/peshgi/udhaar. Hindi number words: sau=100, hazaar=1000, saade=+0.5, dhai=2.5, dedh=1.5. Use null when a field is not said. Never guess amounts.`;

async function parseWithClaude(text, knownEmployers) {
  if (!enabled()) return null;
  try {
    const c = getClient();
    const response = await c.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      system: SYSTEM,
      output_config: { effort: 'low', format: zodOutputFormat(Parsed) },
      messages: [{ role: 'user', content: `Known employers: ${JSON.stringify(knownEmployers)}\nSentence: ${text}` }],
    });
    if (response.stop_reason === 'refusal' || !response.parsed_output) return null;
    return response.parsed_output;
  } catch (e) {
    console.warn('Claude parse failed, using rule-based parser:', e.message);
    return null;
  }
}

module.exports = { enabled, parseWithClaude, MODEL };
