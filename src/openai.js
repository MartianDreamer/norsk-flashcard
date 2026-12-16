const keyName = 'norsk_flashkort_openai_key';
const modelsUrl = 'https://api.openai.com/v1/models';

export class OpenAIClient {
  static async check(apiKey) {
    if (!apiKey) return { configured: false, valid: false, masked: '' };
    const response = await fetch(modelsUrl, {
      headers: { Authorization: 'Bearer ' + apiKey }
    });
    const masked = '••••' + apiKey.slice(-4);
    return { configured: true, valid: response.ok, masked };
  }

  static async getApiKeyStatus() {
    return OpenAIClient.check(sessionStorage.getItem(keyName));
  }

  static async rotateApiKey(newKey) {
    const key = newKey.trim();
    const status = await OpenAIClient.check(key);
    if (!status.valid) throw new Error('Could not validate this OpenAI API key.');
    sessionStorage.setItem(keyName, key);
    return status;
  }

  static buildPrompt(query) {
    return [
      'You are a Norwegian Bokmål lexicographer creating vocabulary flashcards.',
      `Analyze the input: "${query}" (which may be in English or Norwegian Bokmål).`,
      'Choose the best category from: "noun", "verb", "adjective", "misc".',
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

  static async generateWord(inputText) {
    const query = String(inputText ?? '').trim();
    if (!query) throw new Error('Enter a Norwegian or English word/phrase first.');

    const apiKey = sessionStorage.getItem(keyName);
    if (!apiKey) {
      throw new Error('Enter your OpenAI API key in Settings to use auto-fill.');
    }

    const prompt = OpenAIClient.buildPrompt(query);

    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        input: prompt,
        max_output_tokens: 800,
        text: { format: {
          type: 'json_schema', name: 'flashcard', strict: true,
          schema: {
            type: 'object',
            properties: {
              category: { type: 'string', enum: ['noun', 'verb', 'adjective', 'misc'] },
              fields: { type: 'array', items: { type: 'string' } }
            },
            required: ['category', 'fields'],
            additionalProperties: false
          }
        }}
      })
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message || 'OpenAI request failed.');
    if (body.status !== 'completed') throw new Error('OpenAI returned an incomplete response.');
    const parts = (body.output ?? []).flatMap(item => item.content ?? []);
    const refusal = parts.find(part => part.type === 'refusal');
    if (refusal) throw new Error(refusal.refusal || 'OpenAI declined the request.');
    const raw = parts.find(part => part.type === 'output_text')?.text;
    if (!raw) throw new Error('OpenAI returned no word.');
    const parsed = JSON.parse(raw);
    if (!['noun', 'verb', 'adjective', 'misc'].includes(parsed.category) ||
        !Array.isArray(parsed.fields) || !parsed.fields.every(field => typeof field === 'string')) {
      throw new Error('OpenAI returned an invalid flashcard.');
    }
    const expectedLen = parsed.category === 'misc' ? 6 : 7;
    parsed.fields = parsed.fields.slice(0, expectedLen);
    while (parsed.fields.length < expectedLen) parsed.fields.push('');
    return parsed;
  }
}
