const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const Module = require("node:module");

const project = path.resolve(__dirname, "..");
const sourcePath = path.join(project, "app", "scenarios.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const scenarioModule = new Module(sourcePath, module);
scenarioModule.filename = sourcePath;
scenarioModule.paths = Module._nodeModulePaths(path.dirname(sourcePath));
scenarioModule._compile(compiled, sourcePath);

const { allAudioPaths, audioPaths, scenarios, stripForSpeech, posSpeech } = scenarioModule.exports;
const manifest = JSON.parse(
  fs.readFileSync(path.join(__dirname, "audio-manifest.json"), "utf8"),
);
const report = JSON.parse(
  fs.readFileSync(path.join(project, "public", "audio", "audio-report.json"), "utf8"),
);
const alphabetSources = JSON.parse(
  fs.readFileSync(
    path.join(project, "public", "audio", "alphabet-audio-sources.json"),
    "utf8",
  ),
);
const kokoroSources = JSON.parse(
  fs.readFileSync(
    path.join(project, "public", "audio", "kokoro-audio-sources.json"),
    "utf8",
  ),
);

assert.equal(allAudioPaths.length, 804);
assert.equal(new Set(allAudioPaths).size, 804);
for (const publicPath of allAudioPaths) {
  const file = path.join(project, "public", publicPath.replace(/^\//, ""));
  assert.ok(fs.existsSync(file), `Missing audio: ${publicPath}`);
  assert.ok(fs.statSync(file).size > 500, `Audio is unexpectedly small: ${publicPath}`);
}

assert.deepEqual(manifest.voices, {
  english: {
    reader: "kokoro-v1.0/am_fenrir",
    librarian: "kokoro-v1.1-zh/af_maple",
    explainer: "kokoro-v1.0/am_puck",
  },
  chinese: {
    reader: "kokoro-v1.1-zh/zm_010",
    librarian: "kokoro-v1.1-zh/zm_010",
    explainer: "kokoro-v1.1-zh/zm_010",
  },
});
assert.equal(manifest.entries.length, 804);

const visitorLesson = scenarios.find((scenario) => scenario.id === 11);
assert.equal(visitorLesson.dialogue[5].en, "The card is for entry and reading only, and you must return it on the same day to avoid a late fee or a lost-card handling [ˋhændlɪŋ] charge.");
assert.equal(visitorLesson.dialogue[5].zh, "這張證只供入館閱覽，必須當天歸還，以免產生逾期費用或遺失處理費。");
assert.equal(visitorLesson.vocabulary[5].word, "eligible");
assert.equal(visitorLesson.vocabulary[5].meaning, "符合資格的");
assert.equal(visitorLesson.vocabulary.length, 7);

const recallLesson = scenarios.find((scenario) => scenario.id === 2);
assert.equal(recallLesson.dialogue[3].en, "If more than fourteen days remain [rɪˋmen], the new due date is fourteen days from the recall request.");
assert.equal(recallLesson.dialogue[3].zh, "如果原本剩餘超過十四天，新到期日就是從召回申請日起算十四天。");
assert.equal(recallLesson.dialogue[4].en, "What happens if fourteen days or fewer remain?");
assert.equal(recallLesson.dialogue[4].zh, "如果剩十四天或更少，會怎麼處理？");
assert.equal(recallLesson.dialogue[5].en, "The original [əˋrɪdʒənəl] due date stays the same. Please check your account regularly [ˋrɛgjəlɚlɪ], because notification emails are only reminders.");
assert.equal(recallLesson.dialogue[5].zh, "原到期日維持不變。請定期查看個人借閱狀況，因為通知郵件僅供提醒。");
assert.equal(recallLesson.vocabulary.length, 7);
assert.deepEqual(recallLesson.vocabulary.find((item) => item.word === "recall"), {
  word: "recall", kk: "rɪˋkɔl", meaning: "召回", pos: "n.",
});

// Detect text edits that have not been reflected in the approved speech inventory.
const expectedTranscripts = new Map();
const addTranscript = (publicPath, text) => expectedTranscripts.set(path.basename(publicPath), text);
for (const scenario of scenarios) {
  scenario.dialogue.forEach((turn, index) => {
    addTranscript(audioPaths.dialogue(scenario.id, index, "en"), stripForSpeech(turn.en));
    addTranscript(audioPaths.dialogue(scenario.id, index, "zh"), turn.zh);
  });
  scenario.patterns.forEach((pattern, index) => {
    addTranscript(audioPaths.pattern(scenario.id, index, "en"), stripForSpeech(pattern.example));
    addTranscript(audioPaths.pattern(scenario.id, index, "zh"), pattern.explanation);
  });
  scenario.grammar.forEach((grammar, index) => {
    addTranscript(audioPaths.grammar(scenario.id, index), `${grammar.title}。${grammar.explanation}`);
  });
  scenario.vocabulary.forEach((item, index) => {
    addTranscript(audioPaths.vocabWord(scenario.id, index), stripForSpeech(item.word));
    addTranscript(audioPaths.vocabMeaning(scenario.id, index), `${item.meaning}，${posSpeech[item.pos]}`);
  });
}
assert.equal(expectedTranscripts.size, 778);
for (const entry of manifest.entries.filter((item) => item.kind !== "letter")) {
  assert.equal(entry.text, expectedTranscripts.get(entry.file), `Speech text differs from lesson: ${entry.file}`);
}

assert.equal(report.clip_count, 804);
assert.equal(report.english_long_count, 207);
assert.equal(report.english_wpm_target, 120);
assert.ok(report.english_wpm_min >= 115);
assert.ok(report.english_wpm_max <= 125);
assert.deepEqual(report.outside_115_125, []);
assert.equal(report.synthetic_clip_count, 778);
assert.equal(report.alphabet_clip_count, 26);
assert.ok(report.loudness_min_lufs >= -23.3);
assert.ok(report.loudness_max_lufs <= -21.3);
assert.ok(report.maximum_true_peak_dbfs <= -3);

assert.equal(kokoroSources.status, "approved-production");
assert.equal(kokoroSources.license, "Apache-2.0");
assert.equal(kokoroSources.clip_count, 778);
assert.equal(kokoroSources.unique_sha256_count, 778);
assert.equal(kokoroSources.records.length, 778);
assert.equal(kokoroSources.models["v1.0"].revision, "f3ff3571791e39611d31c381e3a41a3af07b4987");
assert.equal(kokoroSources.models["v1.1-zh"].revision, "8913be6a3a2d1b410c83c24fb7b8821a8843b0c5");
assert.equal(new Set(kokoroSources.records.map((record) => record.sha256)).size, 778);

const kokoroRecords = new Map(
  kokoroSources.records.map((record) => [record.file, record]),
);
for (const entry of manifest.entries.filter((item) => item.kind !== "letter")) {
  const record = kokoroRecords.get(entry.file);
  assert.ok(record, `Missing Kokoro source record: ${entry.file}`);
  if (record.text !== undefined) {
    assert.equal(record.text, entry.text, `Generated speech text differs from inventory: ${entry.file}`);
  }
  assert.equal(entry.voice, `kokoro-${record.model}/${record.voice}`);
  assert.equal(entry.speed, record.speed);
  assert.equal(entry.phonemes, record.phonemes);
  assert.equal(entry.voice_key, record.voice_key);
  assert.deepEqual(entry.source_segment, record.source_segment);
  assert.deepEqual(entry.synthesis_context, record.synthesis_context);
  assert.equal(entry.model, record.model);
  if (entry.source_segment) {
    const segment = entry.source_segment;
    assert.equal(entry.kind, "word");
    assert.equal(entry.language, "en");
    assert.equal(entry.phonemes, undefined, "Derived words must not silently use isolated phonemes");
    const reference = kokoroRecords.get(segment.file);
    assert.ok(reference, `Missing contextual source: ${entry.file}`);
    assert.notEqual(segment.file, entry.file);
    assert.equal(segment.sha256, reference.sha256);
    assert.equal(segment.text, entry.text);
    assert.equal(record.model, reference.model);
    assert.equal(record.voice, reference.voice);
    assert.ok(Number.isFinite(segment.start_seconds) && segment.start_seconds >= 0);
    assert.ok(Number.isFinite(segment.end_seconds) && segment.end_seconds > segment.start_seconds);
    assert.ok(segment.end_seconds <= reference.technical.duration_seconds);
  }
  if (entry.synthesis_context) {
    assert.equal(entry.kind, "word");
    assert.equal(entry.language, "en");
    const isPrivilege = entry.file === "s13-v05-word.mp3";
    assert.equal(record.voice, isPrivilege ? "am_fenrir" : "am_puck");
    if (isPrivilege) assert.equal(entry.voice_key, "reader-en");
    assert.equal(record.speed, 0.75);
    assert.equal(entry.synthesis_context.method, "aligned-carrier-v1");
    assert.equal(entry.synthesis_context.text, `Please say: ${entry.text}.`);
    const extracted = record.context_extraction;
    assert.equal(extracted.method, "aligned-carrier-v1");
    assert.equal(extracted.target, entry.text);
    assert.equal(extracted.text, entry.synthesis_context.text);
    assert.equal(extracted.target_phonemes, entry.phonemes);
    assert.match(extracted.context_pcm_sha256, /^[0-9a-f]{64}$/);
    const limits = [extracted.crop_start_seconds, extracted.word_start_seconds, extracted.word_end_seconds, extracted.crop_end_seconds, extracted.context_duration_seconds];
    assert.ok(limits.every(Number.isFinite) && limits[0] >= 0);
    assert.ok(limits.slice(1).every((n, i) => i === 3 ? n >= limits[i] : n > limits[i]));
    assert.ok(extracted.leading_margin_seconds >= 0.02 && extracted.trailing_margin_seconds >= 0.02);
    const targets = extracted.tokens.filter((token) => token.text.toLowerCase() === entry.text.toLowerCase());
    assert.equal(targets.length, 1);
    assert.equal(targets[0].phonemes, entry.phonemes);
  }
  if (entry.target_wpm !== undefined) {
    assert.equal(entry.kind, "english_long");
    assert.ok(entry.target_wpm >= 115 && entry.target_wpm <= 125);
    assert.equal(record.timing.target_wpm, entry.target_wpm);
    assert.ok(Math.abs(record.timing.verified_wpm - entry.target_wpm) < 1);
  }
  assert.equal(record.technical.codec, "mp3");
  assert.equal(record.technical.sample_rate, 24000);
  assert.equal(record.technical.channels, 1);
  assert.ok(Math.abs(record.loudness.integrated_lufs - -22.3) <= 1);
  assert.ok(record.loudness.true_peak_dbfs <= -3);
  const file = path.join(project, "public", "audio", entry.file);
  const digest = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  assert.equal(digest, record.sha256, `Unapproved Kokoro audio: ${entry.file}`);
}

assert.equal(alphabetSources.status, "approved-production");
assert.equal(alphabetSources.speaker_policy, "single speaker only");
assert.equal(alphabetSources.author, "Brannon Wyndesor");
assert.equal(alphabetSources.license, "CC BY-SA 3.0");
assert.equal(alphabetSources.records.length, 26);
assert.equal(new Set(alphabetSources.records.map((record) => record.candidate_sha256)).size, 26);

const letterEntries = manifest.entries.filter((entry) => entry.kind === "letter");
assert.equal(letterEntries.length, 26);
for (let index = 0; index < 26; index += 1) {
  const letter = String.fromCharCode(65 + index);
  const entry = letterEntries[index];
  const sourceRecord = alphabetSources.records[index];
  assert.equal(entry.file, `alphabet-${letter.toLowerCase()}.mp3`);
  assert.equal(entry.text, letter);
  assert.equal(entry.voice, "human-Brannon-Wyndesor");
  assert.equal(entry.rate, 0);
  assert.equal(sourceRecord.letter, letter);
  assert.equal(sourceRecord.candidate_file, entry.file);
  const file = path.join(project, "public", "audio", entry.file);
  const digest = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  assert.equal(digest, sourceRecord.candidate_sha256, `Unapproved alphabet audio: ${entry.file}`);
}

for (const entry of manifest.entries) {
  const contextualWords = {
    "s13-v05-word.mp3": "pɹˈɪvəlɪʤ",
    "s13-v07-word.mp3": "ʧˈɑɹʤ",
  };
  if (entry.file in contextualWords) {
    assert.equal(entry.phonemes, contextualWords[entry.file]);
    assert.equal(entry.synthesis_context?.method, "aligned-carrier-v1");
  }
  if (entry.file === "s08-v01-word.mp3") {
    assert.equal(entry.source_segment?.file, "s08-t01-en.mp3", "thesis must retain its approved dialogue pronunciation");
    assert.equal(entry.voice_key, "reader-en");
    assert.notEqual(kokoroRecords.get(entry.file).sha256,
      "c3fda662136576862b234ad918929f70e2a55436d4b5bafc1f8c35d5c9d9076a",
      "Do not restore the unclear isolated thesis clip");
  }
  if (entry.kind === "word" && entry.text === "present") {
    assert.match(entry.phonemes ?? "", /pɹɪzˈɛnt/, `Present must use the verb stress: ${entry.file}`);
  }
  if (entry.file === "s10-p01-zh.mp3") {
    assert.match(entry.phonemes ?? "", /ㄍ万3ㄕㄜ4/, "館舍 must use guan3 she4");
    assert.match(entry.phonemes ?? "", /ㄒ阳3ㄑ言2王3/, "Keep 想前往 in one spoken phrase");
    assert.match(entry.phonemes ?? "", /ㄉㄧ4ㄉ言3/, "地點 must use di4 dian3, not de5 dian3");
  }
  if (entry.file === "s15-t04-zh.mp3") {
    assert.match(entry.phonemes ?? "", /ㄍ为4ㄊㄞ2/, "Keep 櫃檯 together");
    assert.match(entry.phonemes ?? "", /ㄊ言2ㄒㄝ2ㄍ万3ㄘㄤ2/, "Keep 填寫館藏 in one spoken phrase");
  }
  if (["s15-p03-zh.mp3", "s15-g02-zh.mp3"].includes(entry.file)) {
    assert.match(entry.phonemes ?? "", /ㄏㄡ4ㄒㄩ4/, "Keep 後續 together within one word");
  }
  if (entry.file === "s12-v03-meaning.mp3") {
    assert.match(entry.phonemes ?? "", /言2ㄔㄤ2/, "延長 must use yan2 chang2");
  }
  if (["s17-t04-zh.mp3", "s17-v06-meaning.mp3"].includes(entry.file)) {
    assert.match(entry.phonemes ?? "", /ㄔㄤ2/, "最長、延長必須使用 chang2");
    assert.doesNotMatch(entry.phonemes ?? "", /ㄓㄤ3/, "最長、延長不可使用 zhang3");
  }
  if (entry.file === "s20-p01-zh.mp3") {
    assert.match(entry.phonemes ?? "", /ㄉㄞ4为2/, "代為必須使用 dai4 wei2");
    assert.match(entry.phonemes ?? "", /ㄔㄨ2ㄌㄧ3/, "處理保留第三聲連讀變調");
  }
  if (entry.file === "s20-g02-zh.mp3") {
    assert.match(entry.phonemes ?? "", /^ㄐ言4ㄐㄝ1/, "間接必須使用 jian4 jie1");
  }
  const derivedWordSources = {
    "s17-v05-word.mp3": "s08-p02-en.mp3",
    "s02-v01-word.mp3": "s15-t05-en.mp3",
    "s02-v06-word.mp3": "s02-t04-en.mp3",
  };
  if (Object.hasOwn(derivedWordSources, entry.file)) {
    assert.equal(entry.source_segment?.file, derivedWordSources[entry.file],
      `Keep the base-form lesson audio for ${entry.file}`);
    assert.equal(entry.synthesis_context, undefined, "Do not reuse the old carrier phrase");
    const reference = manifest.entries.find((item) => item.file === entry.source_segment.file);
    assert.ok(reference.text.toLowerCase().split(/[^a-z]+/).includes(entry.text.toLowerCase()),
      `The source must contain the complete base form: ${entry.file}`);
  }
  if (entry.file === "s13-v02-word.mp3") {
    assert.equal(entry.phonemes, "fˈi");
    assert.equal(entry.synthesis_context?.method, "aligned-carrier-v1");
  }
  if (entry.file === "s16-t02-zh.mp3") {
    assert.match(entry.phonemes, /^ㄗ中3ㄊㄨ2/, "總圖 must retain zong3 tu2");
    assert.match(entry.phonemes, /ㄩ4月1ㄕㄨ1/, "預約書 must retain yue1 and shu1");
  }
  if (entry.file === "s16-v02-meaning.mp3") {
    assert.match(entry.phonemes, /^ㄩ4月1/, "預約 must retain yu4 yue1");
  }
  if (entry.file === "s17-p02-en.mp3") {
    assert.equal(entry.target_wpm, 116.0, "保留已採納的句型略放慢設定");
  }
  if (entry.language === "zh") {
    if (/^s21-(?:g02|p03|t05)-zh\.mp3$/.test(entry.file)) {
      assert.match(entry.phonemes ?? "", /ㄑㄧ2ㄐ言1/, `期間 must use qi2 jian1: ${entry.file}`);
    }
    if (/^s(?:02|11)-/.test(entry.file)) {
      const periods = entry.text.split("期").length - 1;
      if (periods > 0) {
        assert.ok(entry.phonemes, `Period tone is not pinned: ${entry.file}`);
        assert.equal((entry.phonemes.match(/ㄑㄧ2/g) ?? []).length, periods,
          `期 must use qi2: ${entry.file}`);
        assert.doesNotMatch(entry.phonemes, /ㄑㄧ1/, `Wrong first tone: ${entry.file}`);
      }
      if (entry.text.includes("處理")) {
        assert.match(entry.phonemes ?? "", /ㄔㄨ[23]ㄌㄧ3/,
          `Processing must use the third-tone base or its second-tone sandhi: ${entry.file}`);
      }
    }

    // A return transaction must not use the pronunciation for "still".
    const returned = [...entry.text.matchAll(/(?<=歸|返|交|償)還|還(?=書|款|清)/gu)].length;
    if (returned > 0) {
      assert.ok(entry.phonemes, `Return pronunciation is not pinned: ${entry.file}`);
      assert.equal((entry.phonemes.match(/ㄏ万2/g) ?? []).length, returned,
        `Return must use huan2: ${entry.file}`);
      const still = entry.text.split("還").length - 1 - returned;
      assert.equal((entry.phonemes.match(/ㄏㄞ2/g) ?? []).length, still,
        `Preserve hai2 only for the remaining contexts: ${entry.file}`);
    }
  }

  assert.doesNotMatch(entry.text, /\[[^\]]*]/, `KK entered speech: ${entry.file}`);
  assert.doesNotMatch(entry.text, /[*\/-]/, `Forbidden symbol entered speech: ${entry.file}`);
  assert.doesNotMatch(entry.text, /\bNTHU\b/, `NTHU was not expanded: ${entry.file}`);
  assert.doesNotMatch(
    entry.text,
    /\b(?:n|v|adj|adv|prep|conj|phr)\./i,
    `POS abbreviation entered speech: ${entry.file}`,
  );

  const language = entry.language === "zh" ? "chinese" : "english";
  if (entry.kind !== "letter") {
    let expectedVoice = manifest.voices[language][entry.role];
    if (entry.voice_key !== undefined) {
      assert.equal(entry.language, "en", `Voice override must be English: ${entry.file}`);
      assert.equal(entry.kind, "word", `Voice override must be a word: ${entry.file}`);
      const wordVoices = {
        "reader-en": manifest.voices.english.reader,
        "librarian-en": manifest.voices.english.librarian,
        "explainer-en": manifest.voices.english.explainer,
      };
      assert.ok(Object.hasOwn(wordVoices, entry.voice_key), `Unknown word voice: ${entry.file}`);
      expectedVoice = wordVoices[entry.voice_key];
    }
    assert.equal(entry.voice, expectedVoice, `Wrong ${language} voice: ${entry.file}`);
  }
  if (entry.language === "zh") {
    assert.equal(entry.voice, "kokoro-v1.1-zh/zm_010", `Wrong Chinese voice: ${entry.file}`);
  }
}

console.log(
  `Audio validation passed: ${report.clip_count} clips, ` +
    `${report.english_long_count} English clips at ` +
    `${report.english_wpm_min}-${report.english_wpm_max} WPM; ` +
    `all 778 synthetic clips match the approved Kokoro hashes.`,
);
