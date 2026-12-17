'use strict';

const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 6;
const requestTimes = new Map();

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

function readJson(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 6000) {
        reject(Object.assign(new Error('Request is too large.'), { status: 413 }));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { reject(Object.assign(new Error('Request must contain valid JSON.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function validateSuggestions(value, previous) {
  if (!value || !Array.isArray(value.suggestions) || value.suggestions.length < 2 || value.suggestions.length > 3) {
    throw new Error('The AI did not return two or three mixture ideas. Please try again.');
  }
  const seen = new Set(previous.map(text => text.toLowerCase().replace(/\s+/g, ' ').trim()));
  const suggestions = value.suggestions.map((item, index) => {
    const fields = ['name', 'composition', 'mixtureBasis', 'designQuestion', 'whyExplore', 'unknowns'];
    for (const field of fields) {
      if (typeof item?.[field] !== 'string' || !item[field].trim()) throw new Error(`The AI response is missing ${field} for idea ${index + 1}.`);
    }
    if (!Array.isArray(item.validationChecks) || item.validationChecks.length < 2 || item.validationChecks.length > 5) {
      throw new Error(`The AI response did not include a usable validation plan for idea ${index + 1}.`);
    }
    const composition = item.composition.trim().slice(0, 700);
    const normalized = composition.toLowerCase().replace(/\s+/g, ' ').trim();
    if (seen.has(normalized)) throw new Error('The AI repeated a previously saved composition. Please try again.');
    seen.add(normalized);
    return {
      name: item.name.trim().slice(0, 140),
      composition,
      mixtureBasis: item.mixtureBasis.trim().slice(0, 260),
      designQuestion: item.designQuestion.trim().slice(0, 360),
      whyExplore: item.whyExplore.trim().slice(0, 500),
      unknowns: item.unknowns.trim().slice(0, 500),
      validationChecks: item.validationChecks.filter(x => typeof x === 'string' && x.trim()).slice(0, 5).map(x => x.trim().slice(0, 240))
    };
  });
  return suggestions;
}

module.exports = async function aiMixturesHandler(req, res) {
  if (req.method === 'GET') {
    return sendJson(res, 200, { configured: Boolean(process.env.GROQ_API_KEY), provider: 'Groq' });
  }
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Use GET for status or POST to request mixture ideas.' });
  if (!process.env.GROQ_API_KEY) {
    return sendJson(res, 503, { error: 'Groq is not configured for this deployment. Add GROQ_API_KEY in Vercel Environment Variables, then redeploy.' });
  }

  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = forwarded || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (requestTimes.get(ip) || []).filter(time => now - time < RATE_WINDOW_MS);
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) return sendJson(res, 429, { error: 'Too many idea requests. Please wait a minute and try again.' });
  recent.push(now);
  requestTimes.set(ip, recent);

  try {
    const body = await readJson(req);
    const goal = typeof body.goal === 'string' ? body.goal.trim().slice(0, 280) : 'Explore space solar-cell mixtures that could reduce reliance on gallium or germanium while preserving useful photovoltaic behavior.';
    const previous = Array.isArray(body.previousCompositions)
      ? body.previousCompositions.filter(x => typeof x === 'string').slice(0, 12).map(x => x.slice(0, 700))
      : [];
    const schemaHint = {
      suggestions: [{
        name: 'short name', composition: 'explicit proposed material formulas and proportions', mixtureBasis: 'state whether values are mol%, site fraction, volume fraction, or layer thickness; never imply wt% unless that is the basis',
        designQuestion: 'one testable research question', whyExplore: 'qualitative reason only; no performance prediction', unknowns: 'what is not known or verified',
        validationChecks: ['specific experiment or characterization step', 'specific device or stability measurement']
      }]
    };
    const previousText = previous.length ? `Avoid repeating these saved ideas and propose materially different compositions: ${previous.join(' | ')}` : 'This is the first suggestion batch.';
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
        temperature: 0.65,
        max_tokens: 2200,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You are a materials-science brainstorming assistant for space photovoltaics. Suggest 2 or 3 clearly hypothetical composition or stack ideas that a researcher could investigate. You may propose unvalidated combinations, but never claim they are synthesized, stable, efficient, radiation resistant, or better. Do not give efficiency, mass, retention, lifetime, watt, or probability numbers. Do not invent citations or say literature supports the suggestion. Give explicit composition and ratio basis; if a proportion is speculative, label it as a starting hypothesis. Identify key unknowns and a validation plan. Include handling and waste controls if a proposal contains lead or other hazardous elements. Return only a JSON object matching the requested fields.' },
          { role: 'user', content: `Generate a fresh batch of hypothetical space solar-cell composition ideas for this goal: ${goal}\n${previousText}\nReturn exactly 3 ideas in JSON. Required shape: ${JSON.stringify(schemaHint)}` }
        ]
      }),
      signal: AbortSignal.timeout(45_000)
    });
    const raw = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = raw?.error?.message || `Groq request failed (${response.status}).`;
      return sendJson(res, 502, { error: message.slice(0, 300) });
    }
    const text = raw?.choices?.[0]?.message?.content;
    if (typeof text !== 'string') throw new Error('Groq returned no mixture ideas. Please try again.');
    let parsed;
    try { parsed = JSON.parse(text); }
    catch { throw new Error('Groq returned an unreadable response. Please try again.'); }
    const suggestions = validateSuggestions(parsed, previous);
    return sendJson(res, 200, {
      suggestions,
      generatedAt: new Date().toISOString(),
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
      disclaimer: 'AI-generated research hypotheses only. No composition, property, or performance has been experimentally verified or calculated.'
    });
  } catch (error) {
    return sendJson(res, error.status || 502, { error: String(error.message || 'Could not generate mixture ideas.').slice(0, 400) });
  }
};
