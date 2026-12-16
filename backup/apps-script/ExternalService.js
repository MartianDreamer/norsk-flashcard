class TtsClient {
  static getNorwegianAudioBase64(text) {
    const clean = String(text ?? '').trim();
    if (!clean) return '';

    const cache = CacheService.getScriptCache();
    const cacheKey = `nb_tts_${Utilities.base64EncodeWebSafe(clean).slice(0, 200)}`;
    const cached = cache.get(cacheKey);
    if (cached) return cached;

    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=nb&q=${encodeURIComponent(clean)}`;
    const response = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true,
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });

    if (response.getResponseCode() !== 200) {
      throw new Error(`TTS HTTP ${response.getResponseCode()}`);
    }

    const base64 = Utilities.base64Encode(response.getContent());
    const dataUri = `data:audio/mpeg;base64,${base64}`;
    try {
      cache.put(cacheKey, dataUri, TtsClient.CACHE_TTL);
    } catch (_) {}
    return dataUri;
  }
}

TtsClient.CACHE_TTL = 21600; // 6 hours

class GeminiClient {
  static getStoredApiKey(props = PropertiesService.getScriptProperties()) {
    return String(
      props.getProperty(GeminiClient.PRIMARY_PROP) ||
      props.getProperty(GeminiClient.LEGACY_PROP) ||
      ''
    ).trim();
  }

  static maskKey(apiKey) {
    const suffix = apiKey.length >= 4 ? apiKey.slice(-4) : apiKey;
    return `••••${suffix}`;
  }

  static validateApiKey(apiKey) {
    try {
      const res = UrlFetchApp.fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
        {
          method: 'get',
          headers: { 'x-goog-api-key': apiKey },
          muteHttpExceptions: true
        }
      );
      const code = res.getResponseCode();
      if (code === 200) {
        return { valid: true, error: '' };
      }
      let body = null;
      try { body = JSON.parse(res.getContentText()); } catch (_) {}
      const errMsg = body?.error?.message ?? `HTTP ${code}`;
      return { valid: false, error: errMsg };
    } catch (e) {
      return { valid: false, error: e?.message || 'Validation request failed.' };
    }
  }

  static getApiKeyStatus() {
    const apiKey = GeminiClient.getStoredApiKey();
    if (!apiKey) {
      return { configured: false, valid: false, masked: '' };
    }
    const check = GeminiClient.validateApiKey(apiKey);
    return {
      configured: true,
      valid: check.valid,
      masked: GeminiClient.maskKey(apiKey),
      error: check.error || ''
    };
  }

  static rotateApiKey(newApiKey) {
    const trimmed = String(newApiKey ?? '').trim();
    if (!trimmed) {
      throw new Error('Enter a Gemini API key first.');
    }
    const check = GeminiClient.validateApiKey(trimmed);
    if (!check.valid) {
      throw new Error(`Invalid API key: ${check.error}`);
    }
    const props = PropertiesService.getScriptProperties();
    props.setProperty(GeminiClient.PRIMARY_PROP, trimmed);
    props.deleteProperty(GeminiClient.LEGACY_PROP);
    return {
      ok: true,
      configured: true,
      valid: true,
      masked: GeminiClient.maskKey(trimmed)
    };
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

  static generateWord(inputText) {
    const query = String(inputText ?? '').trim();
    if (!query) throw new Error('Enter a Norwegian or English word/phrase first.');

    const apiKey = GeminiClient.getStoredApiKey();
    if (!apiKey) {
      throw new Error('Property "Gemini API Key" was not found in Script Properties.');
    }

    const prompt = GeminiClient.buildPrompt(query);
    let lastError = null;

    for (const model of GeminiClient.MODELS) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const payload = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 320,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              category: { type: 'STRING', enum: ['noun', 'verb', 'adjective', 'misc'] },
              fields: {
                type: 'ARRAY',
                items: { type: 'STRING' }
              }
            },
            required: ['category', 'fields']
          }
        }
      };

      const res = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });

      const code = res.getResponseCode();
      let body = null;
      try { body = JSON.parse(res.getContentText()); } catch (_) {}

      const rawJson = body?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (code === 200 && rawJson) {
        const parsed = JSON.parse(rawJson);
        const expectedLen = parsed.category === 'misc' ? 6 : 7;
        parsed.fields = (parsed.fields ?? []).slice(0, expectedLen);
        while (parsed.fields.length < expectedLen) parsed.fields.push('');
        return parsed;
      }

      const errMsg = body?.error?.message ?? `HTTP ${code}`;
      lastError = new Error(`Gemini (${model}): ${errMsg}`);
      if (!GeminiClient.RETRYABLE_STATUSES.has(code)) {
        throw lastError;
      }
    }

    throw lastError || new Error('Gemini request failed.');
  }
}

GeminiClient.PRIMARY_PROP = 'Gemini API Key';
GeminiClient.LEGACY_PROP = 'GEMINI_API_KEY';
GeminiClient.MODELS = ['gemini-3.5-flash-lite'];
GeminiClient.RETRYABLE_STATUSES = new Set([400, 404, 429, 503]);
