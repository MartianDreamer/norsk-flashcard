import { matchesCalculatedImperative } from './imperative.ts';
import type { Category } from './models.ts';

interface GeminiResponse {
  error?: { message?: string };
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

interface GeneratedWord {
  category: Category;
  fields: string[];
  imperative?: string;
}

const keyName = 'norsk_flashkort_gemini_key';
const modelsUrl = 'https://generativelanguage.googleapis.com/v1beta/models';

function saveApiKey(key: string) {
  localStorage.setItem(keyName, key);
  sessionStorage.removeItem(keyName);
}

function readApiKey() {
  const savedKey = localStorage.getItem(keyName);
  if (savedKey) return savedKey;

  // Keep keys from sessions that were still open when the app updated.
  const sessionKey = sessionStorage.getItem(keyName);
  if (sessionKey) saveApiKey(sessionKey);
  return sessionKey;
}

export class GeminiClient {
  static async check(apiKey: string | null) {
    if (!apiKey) return { configured: false, valid: false, masked: '' };
    const response = await fetch(modelsUrl + '?pageSize=1', {
      headers: { 'x-goog-api-key': apiKey }
    });
    const masked = '••••' + apiKey.slice(-4);
    return { configured: true, valid: response.ok, masked };
  }

  static async getApiKeyStatus() {
    return GeminiClient.check(readApiKey());
  }

  static async rotateApiKey(newKey: string) {
    const key = newKey.trim();
    const status = await GeminiClient.check(key);
    if (!status.valid) throw new Error('Could not validate this Gemini API key.');
    saveApiKey(key);
    return status;
  }

  static buildPrompt(query: string) {
    return [
      'You are a Norwegian Bokmål lexicographer creating vocabulary flashcards.',
      `Analyze the input: "${query}" (which may be in English or Norwegian Bokmål).`,
      'Choose the best category from: "noun", "verb", "adjective", "misc".',
      'For a verb, return its Bokmål command form in the separate "imperative" property, for example "kom" for "å komme". Include particles and use " / " between valid variants. Use an empty string if there is no imperative. Keep the fields array in the order below.',
      'For the Example field in EVERY category, format it as TWO lines separated by \\n: Line 1 is a natural Norwegian Bokmål sentence, and Line 2 is its English translation.',
      'Follow these exact formatting styles and examples:',
      '- noun (7 strings): [English, Indefinite Singular (with en/ei/et — if the noun is feminine, prioritize the feminine form with "ei" and "-a" definite ending), Definite Singular, Indefinite Plural (e.g. "byer" or "postkontor / postkontorer"), Definite Plural, Pronunciation (IPA + phonetic hint in parentheses), "Norwegian Bokmål example\\nEnglish translation"]',
      '  Examples: ["post office", "et postkontor", "postkontoret", "postkontor / postkontorer", "postkontorene", "/ˈpɔst.kʊnˌtuːr/ (POST-koon-toor)", "Jeg skal hente en pakke på postkontoret.\\nI am going to pick up a package at the post office."], ["girl", "ei jente", "jenta", "jenter", "jentene", "/ˈjɛn.tə/ (YEN-tuh)", "Ei jente leser en bok.\\nA girl is reading a book."], or ["city", "en by", "byen", "byer", "byene", "/byː/ (boo, with rounded lips)", "Oslo er en stor og fin by.\\nOslo is a big and nice city."]',
      '- verb (7 strings): [English (with "to ..."), Infinitive (with "å ..."), Present, Past, Present Perfect (with "har ..."), Pronunciation (IPA + phonetic hint), "Norwegian Bokmål example\\nEnglish translation"]',
      '  Example: ["to come", "å komme", "kommer", "kom", "har kommet", "/oː ˈkɔm.mə/ (oh KOM-muh)", "Han kommer til Norge i morgen.\\nHe is coming to Norway tomorrow."]',
      '- adjective (7 strings): [English, Base (m/f), Neuter (-t), Plural/Definite (-e), Comparative / Superlative, Pronunciation (IPA + phonetic hint), "Norwegian Bokmål example\\nEnglish translation"]',
      '  Example: ["small", "liten", "lite", "små/lille", "mindre / minst", "/ˈliː.tən/ (LEE-ten)", "Vi har en liten hage bak huset.\\nWe have a small garden behind the house."]',
      '- misc (6 strings): [English, Norwegian Bokmål, Category / Usage (e.g. Preposition, Politeness, Affirmation, Negation, Adverb), "Norwegian Bokmål example\\nEnglish translation", Pronunciation (IPA + phonetic hint), Note (brief usage note or context when helpful, e.g. "Used for seasons", or empty string if none)]',
      '  Examples: ["maybe", "Kanskje", "Adverb", "Kanskje vi kan møtes i morgen?\\nMaybe we can meet tomorrow?", "/ˈkɑn.ʃə/ (KAHN-sheh)", ""] or ["in", "om", "Preposition", "Om vinteren er det kaldt i Norge.\\nIn the winter it is cold in Norway.", "/ɔm/ (ohm)", "Used for seasons (e.g. om vinteren)"]'
    ].join('\n');
  }

  static async generateWord(inputText: string) {
    const query = String(inputText ?? '').trim();
    if (!query) throw new Error('Enter a Norwegian or English word/phrase first.');

    const apiKey = readApiKey();
    if (!apiKey) {
      throw new Error('Enter your Gemini API key in Settings to use auto-fill.');
    }

    const prompt = GeminiClient.buildPrompt(query);
    const url = modelsUrl + '/gemini-3.5-flash-lite:generateContent';
    const payload = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 384,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            category: { type: 'STRING', enum: ['noun', 'verb', 'adjective', 'misc'] },
            imperative: { type: 'STRING' },
            fields: {
              type: 'ARRAY',
              items: { type: 'STRING' }
            }
          },
          required: ['category', 'fields']
        }
      }
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(payload)
    });
    const body = await response.json() as GeminiResponse;
    if (!response.ok) throw new Error(body.error?.message || 'Gemini request failed.');
    const raw = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) throw new Error('Gemini returned no word.');
    const parsed = JSON.parse(raw) as GeneratedWord;
    const expectedLen = parsed.category === 'misc' ? 6 : 7;
    parsed.fields = (parsed.fields ?? []).slice(0, expectedLen);
    while (parsed.fields.length < expectedLen) parsed.fields.push('');
    if (parsed.category === 'verb' && typeof parsed.imperative === 'string'
        && matchesCalculatedImperative(parsed.imperative, parsed.fields[1])) {
      delete parsed.imperative;
    }
    return parsed;
  }
}
