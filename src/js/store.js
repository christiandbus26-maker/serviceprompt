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

  async function ensureBibleSeed(onProgress) {
    const report = typeof onProgress === "function" ? onProgress : function () {};
    const flag = await db.settings.get("bible-seeded");
    if (flag && flag.value === true) {
      report(1, "Bible library ready");
      return { seeded: true };
    }
    const codes = ["KJV", "WEB"];
    const result = { kjv: 0, web: 0 };
    for (let ci = 0; ci < codes.length; ci++) {
      const code = codes[ci];
      try {
        report(ci / codes.length, "Loading " + code + " Bible...");
        const res = await fetch("assets/bibles/" + code.toLowerCase() + ".json");
        if (!res.ok) throw new Error("fetch failed");
        // Yield so the startup progress bar can render before the parse.
        await new Promise((r) => setTimeout(r, 0));
        const data = await res.json();
        const verses = data.verses.map((v) => ({
          translation: code,
          book: v[0],
          chapter: v[1],
          verse: v[2],
          text: v[3]
        }));
        const CHUNK = 5000;
        for (let i = 0; i < verses.length; i += CHUNK) {
          await db.scriptures.bulkPut(verses.slice(i, i + CHUNK));
          const done = Math.min(verses.length, i + CHUNK);
          report((ci + done / verses.length) / codes.length, "Saving " + code + " (" + done + "/" + verses.length + ")");
          await new Promise((r) => setTimeout(r, 0));
        }
        result[code.toLowerCase()] = verses.length;
      } catch (e) {
        console.error("bible seed failed for " + code, e);
      }
    }
    await db.settings.put({ key: "bible-seeded", value: true });
    report(1, "Bible library ready");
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
