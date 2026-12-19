(function () {
  "use strict";

  const BOOKS = [
    "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth",
    "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah",
    "Esther", "Job", "Psalms", "Proverbs", "Ecclesiastes", "Song of Solomon", "Isaiah", "Jeremiah",
    "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah",
    "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi", "Matthew", "Mark", "Luke",
    "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians",
    "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy", "2 Timothy",
    "Titus", "Philemon", "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John",
    "Jude", "Revelation"
  ];

  const db = new Dexie("ServicePrompt");
  db.version(1).stores({
    songs: "++id, title, updatedAt",
    services: "++id, name, date, updatedAt",
    scriptures: "[translation+book+chapter+verse], translation, book, chapter",
    settings: "key",
    media: "key"
  });

  function makeId() {
    return (
      Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
    );
  }

  const BIBLE_SEED_FILES = [
    { code: "KJV", file: "kjv.json", name: "King James Version" },
    { code: "WEB", file: "web.json", name: "World English Bible" },
    { code: "NKJV", file: "NKJV.xml", name: "New King James Version" },
    { code: "NIV", file: "NIV.xml", name: "New International Version" },
    { code: "ESV", file: "ESV.xml", name: "English Standard Version" },
    { code: "NASB", file: "NASB.xml", name: "New American Standard Bible" },
    { code: "NLT", file: "NLT.xml", name: "New Living Translation" },
    { code: "AMP", file: "AMP_2001.xml", name: "Amplified Bible" },
    { code: "MSG", file: "MSG.xml", name: "The Message" },
    { code: "NIRV", file: "NIRV.xml", name: "New International Reader's Version" },
    { code: "ADB", file: "ANG DATING BIBLIA.xml", name: "Ang Dating Biblia" },
    { code: "ASND", file: "ASND_Ang Salita ng Diyos.xml", name: "Ang Salita ng Diyos" },
    { code: "MBB", file: "MBBTAGALOG.xml", name: "Magandang Balita Biblia" }
  ];

  async function parseSeedFile(entry) {
    const url = "assets/bibles/" + encodeURIComponent(entry.file);
    const res = await fetch(url);
    if (!res.ok) throw new Error("fetch failed for " + entry.file);
    await new Promise((r) => setTimeout(r, 0));
    const ext = entry.file.split(".").pop().toLowerCase();
    if (ext === "json") {
      const data = await res.json();
      return data.verses.map((v) => ({
        translation: entry.code,
        book: v[0],
        chapter: v[1],
        verse: v[2],
        text: v[3]
      }));
    }
    if (SP.bibleImport && SP.bibleImport.parseFile) {
      const content = await res.text();
      return await SP.bibleImport.parseFile(entry.file, content, entry.code);
    }
    throw new Error("XML parser unavailable");
  }

  async function isBibleSeeded() {
    const flag = await db.settings.get("bible-seeded");
    if (flag && flag.value === true) return true;
    const codes = await db.settings.get("bible-seeded-codes");
    const have = Array.isArray(codes && codes.value) ? codes.value : [];
    return BIBLE_SEED_FILES.every((f) => have.includes(f.code));
  }

  async function ensureBibleSeed(onProgress) {
    // onProgress(value, text, meta): value is a 0..1 fraction for this run.
    // meta.overall is the 0..1 fraction including any fresher import that is
    // already ahead of the seed, so callers can show one continuous bar.
    const report = typeof onProgress === "function" ? onProgress : function () {};
    const files = BIBLE_SEED_FILES;
    const flag = await db.settings.get("bible-seeded");
    if (flag && flag.value === true) {
      report(1, "Bible library ready", { overall: 1 });
      return { seeded: true };
    }
    const result = {};
    const doneFlag = (await db.settings.get("bible-seeded-codes")) || { key: "bible-seeded-codes", value: [] };
    const done = new Set(Array.isArray(doneFlag.value) ? doneFlag.value : []);
    for (let ci = 0; ci < files.length; ci++) {
      const entry = files[ci];
      if (done.has(entry.code)) {
        const value = ci / files.length;
        report(value, entry.name + " ready", { overall: value });
        continue;
      }
      try {
        const value = ci / files.length;
        report(value, "Loading " + entry.name + "...", { overall: value });
        const verses = await parseSeedFile(entry);
        const CHUNK = 5000;
        for (let i = 0; i < verses.length; i += CHUNK) {
          await db.scriptures.bulkPut(verses.slice(i, i + CHUNK));
          const doneCount = Math.min(verses.length, i + CHUNK);
          const chunkValue = (ci + doneCount / (verses.length || 1)) / files.length;
          report(
            chunkValue,
            "Saving " + entry.code + " (" + doneCount + "/" + verses.length + ")",
            { overall: chunkValue }
          );
          await new Promise((r) => setTimeout(r, 0));
        }
        result[entry.code] = verses.length;
        done.add(entry.code);
        await db.settings.put({ key: "bible-seeded-codes", value: Array.from(done) });
      } catch (e) {
        console.error("bible seed failed for " + entry.code, e);
      }
    }
    await db.settings.put({ key: "bible-seeded", value: true });
    report(1, "Bible library ready", { overall: 1 });
    return result;
  }

  async function listTranslations() {
    const rows = await db.scriptures
      .orderBy("translation")
      .uniqueKeys();
    return rows;
  }

  async function getVerses(translation, book, chapter, from, to) {
    if (book === undefined || book === null) return [];
    const where = {
      translation: String(translation),
      book: Number(book)
    };
    if (chapter !== undefined && chapter !== null && chapter !== "") {
      where.chapter = Number(chapter);
    }
    let q = db.scriptures.where(where);
    if (from !== undefined && from !== "") {
      q = q.and((r) => r.verse >= Number(from));
    }
    if (to !== undefined && to !== "") {
      q = q.and((r) => r.verse <= Number(to));
    }
    const rows = await q.sortBy("verse");
    return rows;
  }

  async function maxChapter(translation, book) {
    const keys = await db.scriptures
      .where({ translation: String(translation), book: Number(book) })
      .primaryKeys();
    let max = 0;
    for (const k of keys) {
      if (k[2] > max) max = k[2];
    }
    return max;
  }

  async function maxVerse(translation, book, chapter) {
    const keys = await db.scriptures
      .where({ translation: String(translation), book: Number(book), chapter: Number(chapter) })
      .primaryKeys();
    let max = 0;
    for (const k of keys) {
      if (k[3] > max) max = k[3];
    }
    return max;
  }

  async function importVerses(translation, rows) {
    const CHUNK = 4000;
    for (let i = 0; i < rows.length; i += CHUNK) {
      await db.scriptures.bulkPut(rows.slice(i, i + CHUNK));
    }
    return rows.length;
  }

  async function getLogo() {
    return await db.media.get("logo");
  }

  async function setLogo(dataUrl) {
    await db.media.put({ key: "logo", dataUrl, updatedAt: Date.now() });
  }

  async function clearLogo() {
    await db.media.delete("logo");
  }

  window.SP = window.SP || {};
  window.SP.store = {
    db,
    BOOKS,
    makeId,
    isBibleSeeded,
    ensureBibleSeed,
    listTranslations,
    getVerses,
    maxChapter,
    maxVerse,
    importVerses,
    getLogo,
    setLogo,
    clearLogo
  };
})();
