/* global Buffer */
const ts = require(process.argv[2] + '/node_modules/typescript');
const fs = require('fs'), path = require('path');
const root = process.argv[2] + '/src';
const out = new Set();
const isUi = (s) => {
  const t = s.trim();
  if (t.length < 2 || !/\p{L}/u.test(t)) return false;
  if (/^(https?:|\/|@|#|\.|mailto:|tel:|data:|rgba?\(|bitiki_)/i.test(t)) return false;
  if (/^[a-z0-9_\-.:\/]+$/.test(t)) return false; // identifiants, routes, clés
  if (/^[A-Z0-9_]+$/.test(t) && t.length > 4) return false; // CONSTANTES
  if (/^[a-z]+[A-Z]\w*$/.test(t)) return false; // camelCase
  return /\s/.test(t) || /[^\x00-\x7F]/.test(t) || /^[A-Z][a-zà-ÿ]+$/.test(t) || /[a-z]{3,}/.test(t) && /^[A-Z]/.test(t);
};
const add = (s) => { s = s.replace(/\s+/g, ' ').trim(); if (isUi(s.replace(/\{\d+\}/g, ''))) out.add(s); };
function jsxClean(text) {
  const lines = text.split(/\r\n|\n|\r/);
  let last = 0; lines.forEach((l, i) => { if (/[^ \t]/.test(l)) last = i; });
  let str = '';
  lines.forEach((line, i) => {
    let t = line.replace(/\t/g, ' ');
    if (i !== 0) t = t.replace(/^[ ]+/, '');
    if (i !== lines.length - 1) t = t.replace(/[ ]+$/, '');
    if (t) { if (i !== last) t += ' '; str += t; }
  });
  return str;
}
function visit(n, sf) {
  if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
    const p = n.parent;
    if (p && (ts.isPropertyAssignment(p) && p.name === n)) return;
    if (p && ts.isCallExpression(p) && /require|import/.test(p.expression.getText(sf))) return;
    add(n.text);
  } else if (ts.isTemplateExpression(n)) {
    let s = n.head.text; n.templateSpans.forEach((sp, i) => { s += `{${i}}` + sp.literal.text; }); add(s);
  } else if (ts.isJsxElement(n)) {
    const kids = n.children.filter((c) => !(ts.isJsxText(c) && c.containsOnlyTriviaWhiteSpaces));
    const hasText = kids.some((c) => ts.isJsxText(c));
    const allSimple = kids.every((c) => ts.isJsxText(c) || ts.isJsxExpression(c));
    if (hasText && allSimple && kids.length > 1) {
      let s = '', k = 0;
      for (const c of n.children) {
        if (ts.isJsxText(c)) s += jsxClean(c.text);
        else if (ts.isJsxExpression(c) && c.expression) {
          if (ts.isStringLiteral(c.expression)) s += c.expression.text; else s += `{${k++}}`;
        }
      }
      add(s);
    } else for (const c of kids) if (ts.isJsxText(c)) add(jsxClean(c.text));
  }
  ts.forEachChild(n, (c) => visit(c, sf));
}
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f) && !/knowledge\.ts$/.test(f)) {
      const sf = ts.createSourceFile(p, fs.readFileSync(p, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      visit(sf, sf);
    }
  }
})(root);
const arr = [...out].sort();
fs.writeFileSync(process.argv[3], JSON.stringify(arr));
console.log(arr.length, arr.reduce((a, s) => a + s.length, 0));
// Usage : node scripts/i18n-extract.js $PWD src/i18n/strings.json  puis régénérer allowed.ts :
const h = (s) => { let x = 0x811c9dc5; for (const c of Buffer.from(s, 'utf8')) x = Math.imul(x ^ c, 0x01000193) >>> 0; return x.toString(36); };
const drop = new Set(['Français', 'English', 'Português', 'Español', 'العربية', '中文']);
const final = arr.filter((s) => !drop.has(s));
fs.writeFileSync(process.argv[3], JSON.stringify(final));
fs.writeFileSync(path.join(process.argv[2], '../../supabase/functions/translate/allowed.ts'), "// Empreintes (FNV-1a) des textes de l'application : seuls ces textes sont traduits.\nexport const ALLOWED = \"" + final.map(h).join(' ') + '";\n');
