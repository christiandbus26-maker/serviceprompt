const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "src", "assets", "bibles");

function normalize(rawPath, code, outPath) {
  const raw = JSON.parse(fs.readFileSync(path.join(dir, rawPath), "utf8"));
  const verses = [];
  const books = [];
  for (const book of raw.books) {
    books.push({ nr: book.nr, name: book.name });
    for (const chapter of book.chapters) {
      for (const verse of chapter.verses) {
        verses.push([book.nr, chapter.chapter, verse.verse, verse.text.trim()]);
      }
    }
  }
  const out = { code, name: raw.translation, books, verses };
  fs.writeFileSync(path.join(dir, outPath), JSON.stringify(out));
  console.log(code + ": " + verses.length + " verses, " + books.length + " books");
}

normalize("kjv.raw.json", "KJV", "kjv.json");
normalize("web.raw.json", "WEB", "web.json");
fs.unlinkSync(path.join(dir, "kjv.raw.json"));
fs.unlinkSync(path.join(dir, "web.raw.json"));
