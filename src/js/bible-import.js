(function () {
  "use strict";

  const BOOKS = SP.store.BOOKS;

  const USFM_CODES = {
    GEN: 1, EXO: 2, LEV: 3, NUM: 4, DEU: 5, JOS: 6, JDG: 7, RUT: 8,
    "1SA": 9, "2SA": 10, "1KI": 11, "2KI": 12, "1CH": 13, "2CH": 14,
    EZR: 15, NEH: 16, EST: 17, JOB: 18, PSA: 19, PRO: 20, ECC: 21, SNG: 22,
    ISA: 23, JER: 24, LAM: 25, EZK: 26, DAN: 27, HOS: 28, JOL: 29, AMO: 30,
    OBA: 31, JON: 32, MIC: 33, NAM: 34, HAB: 35, ZEP: 36, HAG: 37, ZEC: 38,
    MAL: 39, MAT: 40, MRK: 41, LUK: 42, JHN: 43, ACT: 44, ROM: 45, "1CO": 46,
    "2CO": 47, GAL: 48, EPH: 49, PHP: 50, COL: 51, "1TH": 52, "2TH": 53,
    "1TI": 54, "2TI": 55, TIT: 56, PHM: 57, HEB: 58, JAS: 59, "1PE": 60,
    "2PE": 61, "1JN": 62, "2JN": 63, "3JN": 64, JUD: 65, REV: 66
  };

  const OSIS_CODES = {
    Gen: 1, Exod: 2, Lev: 3, Num: 4, Deut: 5, Josh: 6, Judg: 7, Ruth: 8,
    "1Sam": 9, "2Sam": 10, "1Kgs": 11, "2Kgs": 12, "1Chr": 13, "2Chr": 14,
    Ezra: 15, Neh: 16, Est: 17, Job: 18, Ps: 19, Prov: 20, Eccl: 21, Song: 22,
    Isa: 23, Jer: 24, Lam: 25, Ezek: 26, Dan: 27, Hos: 28, Joel: 29, Amos: 30,
    Obad: 31, Jonah: 32, Mic: 33, Nah: 34, Hab: 35, Zeph: 36, Hag: 37, Zech: 38,
    Mal: 39, Matt: 40, Mark: 41, Luke: 42, John: 43, Acts: 44, Rom: 45,
    "1Cor": 46, "2Cor": 47, Gal: 48, Eph: 49, Phil: 50, Col: 51, "1Thess": 52,
    "2Thess": 53, "1Tim": 54, "2Tim": 55, Titus: 56, Phlm: 57, Heb: 58, Jas: 59,
    "1Pet": 60, "2Pet": 61, "1John": 62, "2John": 63, "3John": 64, Jude: 65, Rev: 66
  };

  function bookIndex(name) {
    if (!name) return 0;
    if (/^\d+$/.test(String(name))) {
      const n = parseInt(name, 10);
      return n >= 1 && n <= 66 ? n : 0;
    }
    const key = String(name).toLowerCase().replace(/[^a-z0-9]/g, "");
    const osis = Object.keys(OSIS_CODES).find(
      (k) => k.toLowerCase().replace(/[^a-z0-9]/g, "") === key
    );
    if (osis) return OSIS_CODES[osis];
    for (let i = 0; i < BOOKS.length; i++) {
      if (BOOKS[i].toLowerCase().replace(/[^a-z0-9]/g, "") === key) return i + 1;
    }
    return 0;
  }

  function normalizeText(t) {
    return String(t || "")
      .replace(/\s+/g, " ")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[ \t]+$/g, "")
      .trim();
  }

  function parseFlatMap(obj, translation) {
    const rows = [];
    for (const bookName of Object.keys(obj)) {
      const b = bookIndex(bookName);
      if (!b) continue;
      const chapters = obj[bookName];
      if (typeof chapters !== "object" || chapters === null) continue;
      for (const cKey of Object.keys(chapters)) {
        const ch = parseInt(cKey, 10);
        if (!ch) continue;
        const verses = chapters[cKey];
        if (Array.isArray(verses)) {
          verses.forEach((text, i) => {
            rows.push({ translation, book: b, chapter: ch, verse: i + 1, text: normalizeText(text) });
          });
        } else if (typeof verses === "object") {
          for (const vKey of Object.keys(verses)) {
            const v = parseInt(vKey, 10);
            if (!v) continue;
            rows.push({ translation, book: b, chapter: ch, verse: v, text: normalizeText(verses[vKey]) });
          }
        }
      }
    }
    return rows;
  }

  function parseVerseObjects(arr, translation) {
    const rows = [];
    for (const item of arr) {
      if (!item || !item.text) continue;
      const b = item.book !== undefined ? bookIndex(item.book) : 0;
      if (!b) continue;
      const ch = parseInt(item.chapter ?? item.chap ?? item.c, 10) || 0;
      const v = parseInt(item.verse ?? item.versenum ?? item.v, 10) || 0;
      if (!ch || !v) continue;
      rows.push({ translation, book: b, chapter: ch, verse: v, text: normalizeText(item.text) });
    }
    return rows;
  }

  function parseVerseTuples(arr, translation) {
    const rows = [];
    for (const item of arr) {
      if (Array.isArray(item)) {
        const b = bookIndex(item[0]);
        const ch = parseInt(item[1], 10) || 0;
        const v = parseInt(item[2], 10) || 0;
        const text = normalizeText(item[3]);
        if (b && ch && v && text) {
          rows.push({ translation, book: b, chapter: ch, verse: v, text });
        }
      } else if (item && typeof item === "object" && (item.text !== undefined || item.t !== undefined)) {
        const b = bookIndex(
          item.book ?? item.b ?? item.bookId ?? item.bookNumber ?? item.bookNr ?? item.book_name
        );
        const ch = parseInt(item.chapter ?? item.chap ?? item.c, 10) || 0;
        const v = parseInt(item.verse ?? item.versenum ?? item.verseNumber ?? item.v, 10) || 0;
        const text = normalizeText(item.text ?? item.t ?? "");
        if (b && ch && v && text) {
          rows.push({ translation, book: b, chapter: ch, verse: v, text });
        }
      }
    }
    return rows;
  }

  function parseJson(content, translation) {
    const data = JSON.parse(content);
    const rows = [];

    // Common "flat" shape: { verses: [[book, chapter, verse, text], ...] }
    // or { verses: [{ book, chapter, verse, text }, ...] }.
    if (data && !Array.isArray(data) && Array.isArray(data.verses)) {
      return parseVerseTuples(data.verses, translation);
    }

    if (Array.isArray(data)) {
      if (data.length && Array.isArray(data[0])) {
        return parseVerseTuples(data, translation);
      }
      if (data.length && data[0] && data[0].text !== undefined) {
        return parseVerseObjects(data, translation);
      }
      for (const book of data) {
        const b = bookIndex(book.abbrev || book.name || book.nr);
        if (!b || !book.chapters) continue;
        for (const chapter of book.chapters) {
          const ch = parseInt(chapter.chapter ?? chapter.ch ?? chapter.c, 10) || 0;
          if (!ch) continue;
          const verses = chapter.verses || [];
          verses.forEach((vv, i) => {
            if (typeof vv === "string") {
              rows.push({ translation, book: b, chapter: ch, verse: i + 1, text: normalizeText(vv) });
            } else if (vv && vv.text) {
              rows.push({
                translation,
                book: b,
                chapter: ch,
                verse: parseInt(vv.verse ?? vv.v ?? i + 1, 10) || i + 1,
                text: normalizeText(vv.text)
              });
            }
          });
        }
      }
      return rows;
    }

    if (data && data.books && Array.isArray(data.books)) {
      for (const book of data.books) {
        const b = bookIndex(book.nr || book.name);
        if (!b || !book.chapters) continue;
        for (const chapter of book.chapters) {
          const ch = parseInt(chapter.chapter ?? chapter.ch ?? chapter.c, 10) || 0;
          if (!ch) continue;
          const verses = chapter.verses || [];
          for (const vv of verses) {
            if (!vv || !vv.text) continue;
            const v = parseInt(vv.verse ?? vv.v, 10) || 0;
            if (!v) continue;
            rows.push({ translation, book: b, chapter: ch, verse: v, text: normalizeText(vv.text) });
          }
        }
      }
      return rows;
    }

    return parseFlatMap(data, translation);
  }

  function stripMarkup(text) {
    return normalizeText(text.replace(/<[^>]+>/g, " "));
  }

  function parseZefania(xml, translation) {
    const rows = [];
    const books = xml.getElementsByTagName("BIBLEBOOK");
    for (const book of books) {
      const b = parseInt(book.getAttribute("bnumber"), 10);
      if (!b || b < 1 || b > 66) continue;
      const chapters = book.getElementsByTagName("CHAPTER");
      for (const chapter of chapters) {
        const ch = parseInt(chapter.getAttribute("cnumber"), 10);
        if (!ch) continue;
        const verses = chapter.getElementsByTagName("VERS");
        for (const verse of verses) {
          const v = parseInt(verse.getAttribute("vnumber"), 10);
          if (!v) continue;
          rows.push({ translation, book: b, chapter: ch, verse: v, text: stripMarkup(verse.textContent) });
        }
      }
    }
    return rows;
  }

  function parseOsis(xml, translation) {
    const rows = [];
    const bookDivs = xml.getElementsByTagName("div");
    for (const div of bookDivs) {
      if (div.getAttribute("type") !== "book") continue;
      const b = bookIndex(div.getAttribute("osisID") || div.getAttribute("id"));
      if (!b) continue;
      const chapters = div.getElementsByTagName("chapter");
      for (const chapter of chapters) {
        const ch = parseInt(chapter.getAttribute("chapterNumber"), 10);
        if (!ch) continue;
        const verses = chapter.getElementsByTagName("verse");
        for (const verse of verses) {
          const osis = (verse.getAttribute("osisID") || "").split(".");
          const v = osis.length >= 3 ? parseInt(osis[2], 10) : 0;
          if (!v) continue;
          rows.push({ translation, book: b, chapter: ch, verse: v, text: stripMarkup(verse.textContent) });
        }
      }
    }
    return rows;
  }

  function parseXml(content, translation) {
    const doc = new DOMParser().parseFromString(content, "application/xml");
    const zef = doc.getElementsByTagName("BIBLEBOOK");
    if (zef.length) return parseZefania(doc, translation);
    return parseOsis(doc, translation);
  }

  function parseUsfm(content, translation) {
    const rows = [];
    const lines = content.split(/\r?\n/);
    let book = 0;
    let chapter = 0;
    let pending = null;

    const strip = (t) =>
      t
        .replace(/\\[a-zA-Z0-9]+\*?/g, " ")
        .replace(/[{}]/g, " ");

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      let m = line.match(/^\\id\s+(\S+)/);
      if (m) {
        const code = m[1].toUpperCase();
        book = USFM_CODES[code] || (parseInt(code, 10) || 0);
        continue;
      }
      m = line.match(/^\\c\s+(\d+)/);
      if (m) {
        chapter = parseInt(m[1], 10);
        continue;
      }
      m = line.match(/^\\v\s+(\d+)\s*(.*)$/);
      if (m) {
        if (pending && pending.text) {
          rows.push(pending);
        }
        pending = {
          translation,
          book,
          chapter,
          verse: parseInt(m[1], 10),
          text: normalizeText(strip(m[2]))
        };
        continue;
      }
      if (pending && book && chapter) {
        pending.text += " " + normalizeText(strip(line));
      }
    }
    if (pending && pending.text) {
      rows.push(pending);
    }
    return rows;
  }

  async function parseSqlite(fileName, translation) {
    const out = await SP.comms.invoke("parse_sqlite_bible", { path: fileName });
    return (out || []).map((r) => ({
      translation,
      book: r.b,
      chapter: r.c,
      verse: r.v,
      text: normalizeText(r.t)
    }));
  }

  function extOf(name) {
    const i = name.lastIndexOf(".");
    return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
  }

  async function parseFile(fileName, content, translation) {
    const ext = extOf(fileName);
    if (ext === "json") return parseJson(content, translation);
    if (ext === "xml") return parseXml(content, translation);
    if (ext === "usfm" || ext === "txt") return parseUsfm(content, translation);
    if (ext === "sqlite" || ext === "sqlite3" || ext === "db") {
      return parseSqlite(fileName, translation);
    }
    throw new Error("Unsupported file type: " + ext);
  }

  window.SP = window.SP || {};
  window.SP.bibleImport = { parseFile, bookIndex };
})();
