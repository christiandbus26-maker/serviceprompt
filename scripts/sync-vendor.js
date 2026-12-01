const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const vendorDir = path.join(root, "src", "vendor");
const fontsDir = path.join(root, "src", "assets", "fonts");
const iconsDir = path.join(root, "src", "assets", "icons");

const copies = [
  { from: path.join(root, "node_modules", "dexie", "dist", "dexie.min.js"), to: path.join(vendorDir, "dexie.min.js") },
  { from: path.join(root, "node_modules", "jquery", "dist", "jquery.min.js"), to: path.join(vendorDir, "jquery.min.js") }
];

const fontWeights = ["400", "500", "600", "700", "800"];
const fonts = fontWeights.map((w) => ({
  from: path.join(root, "node_modules", "@fontsource", "montserrat", "files", "montserrat-latin-" + w + "-normal.woff2"),
  to: path.join(fontsDir, "montserrat-latin-" + w + "-normal.woff2")
}));

const iconNames = [
  "help-circle",
  "settings",
  "player-play",
  "eraser",
  "clock",
  "stopwatch",
  "chevron-right",
  "music",
  "book",
  "speakerphone",
  "list-check",
  "search",
  "eye",
  "send",
  "playlist-add",
  "plus",
  "upload",
  "download",
  "list",
  "device-floppy",
  "device-desktop",
  "keyboard",
  "align-left",
  "align-center",
  "align-right",
  "photo",
  "folder-open",
  "pencil",
  "trash",
  "x",
  "grip-vertical",
  "copy",
  "square",
  "circle-x",
  "check",
  "info-circle"
];

const icons = iconNames.map((name) => ({
  from: path.join(root, "node_modules", "@tabler", "icons", "icons", "outline", name + ".svg"),
  to: path.join(iconsDir, name + ".svg")
}));

fs.mkdirSync(vendorDir, { recursive: true });
fs.mkdirSync(fontsDir, { recursive: true });
fs.mkdirSync(iconsDir, { recursive: true });

let copied = 0;
const all = copies.concat(fonts, icons);
for (const c of all) {
  if (fs.existsSync(c.from)) {
    fs.copyFileSync(c.from, c.to);
    copied++;
  } else {
    console.warn("sync-vendor: missing " + c.from + " (run npm install)");
  }
}
console.log("sync-vendor: " + copied + "/" + all.length + " vendor assets bundled locally");
