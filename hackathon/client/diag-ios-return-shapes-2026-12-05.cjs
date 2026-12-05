// Bench record of the iOS return hunt, 2026-12-05: extracts
// collectHandshakeParams and stripHandshakeParams from the
// real src/lib/phantomLink.js and runs every return shape
// Phantom can produce. Before the repair, the two anchorless
// fragment shapes lost their first pair (in Phantom's answer
// order, phantom_encryption_public_key) and a complete iOS
// connect reply read as "incomplete"; after it, every shape
// collects whole and strips clean.
const fs = require("fs");
const src = fs.readFileSync(process.argv[2], "utf8");
const keys = src.match(/const HANDSHAKE_KEYS = \[[\s\S]*?\];/)[0];
const collect = eval(
  keys + "\n" + src.match(/function collectHandshakeParams\(url\) \{[\s\S]*?\n\}/)[0] + "\ncollectHandshakeParams;"
);
const strip = eval(
  keys + "\n" + src.match(/function stripHandshakeParams\(url\) \{[\s\S]*?\n\}/)[0] + "\nstripHandshakeParams;"
);
const QS = "phantom_encryption_public_key=PK&nonce=NN&data=DD";
const shapes = [
  `https://viewmintapp.vercel.app/predict?${QS}#market-M1`,
  `https://viewmintapp.vercel.app/predict#market-M1?${QS}`,
  `https://viewmintapp.vercel.app/predict#market-M1&${QS}`,
  `https://viewmintapp.vercel.app/predict#${QS}`,
  "https://viewmintapp.vercel.app/predict#data=DD&nonce=NN&phantom_encryption_public_key=PK",
];
let fail = 0;
for (const href of shapes) {
  const found = collect(new URL(href));
  const whole = ["phantom_encryption_public_key", "nonce", "data"].every((k) => found.has(k));
  const stripped = strip(new URL(href)).toString();
  const clean = !/phantom_encryption_public_key|nonce=|data=|errorCode/.test(stripped);
  if (!whole || !clean) fail++;
  console.log(`${whole && clean ? "OK     " : "BROKEN "} ${href} -> ${stripped}`);
}
console.log(fail ? `${fail} shape(s) broken` : "all shapes whole and stripped clean");
process.exit(fail ? 1 : 0);
