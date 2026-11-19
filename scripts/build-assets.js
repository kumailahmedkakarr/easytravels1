'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

function minifyCss(css) {
  let out = '';
  let i = 0;
  const n = css.length;
  let inSingle = false;
  let inDouble = false;

  while (i < n) {
    const ch = css[i];
    const next = css[i + 1];

    if (!inSingle && !inDouble && ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(css[i] === '*' && css[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    if (!inDouble && ch === '\'' && css[i - 1] !== '\\') {
      inSingle = !inSingle;
      out += ch;
      i += 1;
      continue;
    }

    if (!inSingle && ch === '"' && css[i - 1] !== '\\') {
      inDouble = !inDouble;
      out += ch;
      i += 1;
      continue;
    }

    if (inSingle || inDouble) {
      out += ch;
      i += 1;
      continue;
    }

    if (/\s/.test(ch)) {
      while (i < n && /\s/.test(css[i])) i += 1;
      const prev = out[out.length - 1] || '';
      const nxt = css[i] || '';
      if (
        !prev || !nxt
        || /[{}:;,>~]/.test(prev)
        || /[{}:;,>~)]/.test(nxt)
        || (prev === '(' && nxt !== '(')
      ) {
        continue;
      }
      out += ' ';
      continue;
    }

    if (ch === '}' && out[out.length - 1] === ';') {
      out = out.slice(0, -1);
    }

    out += ch;
    i += 1;
  }

  return out.trim();
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return', 'throw', 'case', 'delete', 'void', 'typeof',
  'await', 'yield', 'in', 'of', 'instanceof', 'new', 'else', 'do',
]);

function canPrecedeRegex(out) {
  let j = out.length - 1;
  while (j >= 0 && /\s/.test(out[j])) j -= 1;
  if (j < 0) return true;
  const ch = out[j];
  if ('([,{:;=!&|?~^+-*%<>'.includes(ch)) return true;
  if (/[A-Za-z0-9_$]/.test(ch)) {
    let k = j;
    while (k >= 0 && /[A-Za-z0-9_$]/.test(out[k])) k -= 1;
    const word = out.slice(k + 1, j + 1);
    return REGEX_PRECEDING_KEYWORDS.has(word);
  }
  return false;
}

function isIdentChar(ch) {
  return Boolean(ch && /[A-Za-z0-9_$]/.test(ch));
}

function needsSpaceBetween(prev, next) {
  if (!prev || !next) return false;
  if (isIdentChar(prev) && isIdentChar(next)) return true;
  if ((prev === '+' && next === '+') || (prev === '-' && next === '-')) return true;
  if ((prev === '+' && next === '=') || (prev === '-' && next === '=')) return false;
  if (prev === '/' && next === '/') return true;
  return false;
}

function minifyJs(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  const templateStack = [];
  let pendingNewline = false;
  let pendingSpace = false;

  const flushWhitespace = (nextChar) => {
    const prevChar = out[out.length - 1] || '';
    if (!prevChar || !nextChar) {
      pendingNewline = false;
      pendingSpace = false;
      return;
    }
    if (pendingNewline) {
      // Preserve line breaks where ASI could change semantics
      const noAsiPrev = ';{,(?:[=!&|+-*%<>~^'.includes(prevChar);
      const noAsiNext = '};),.]:?'.includes(nextChar);
      if (!noAsiPrev && !noAsiNext) {
        out += '\n';
      } else if (needsSpaceBetween(prevChar, nextChar)) {
        out += ' ';
      }
    } else if (pendingSpace && needsSpaceBetween(prevChar, nextChar)) {
      out += ' ';
    }
    pendingNewline = false;
    pendingSpace = false;
  };

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    // Inside template literal text mode when top of stack === 0
    if (templateStack.length > 0 && templateStack[templateStack.length - 1] === 0) {
      if (ch === '\\') {
        out += ch + (src[i + 1] || '');
        i += 2;
        continue;
      }
      if (ch === '`') {
        templateStack.pop();
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '$' && next === '{') {
        templateStack.push(1); // inside ${ ... } expression with brace depth 1
        out += '${';
        i += 2;
        continue;
      }
      out += ch;
      i += 1;
      continue;
    }

    // Track braces inside template literal expressions
    if (templateStack.length > 0 && templateStack[templateStack.length - 1] > 0) {
      if (ch === '{') {
        templateStack[templateStack.length - 1] += 1;
        flushWhitespace('{');
        out += '{';
        i += 1;
        continue;
      }
      if (ch === '}') {
        templateStack[templateStack.length - 1] -= 1;
        if (templateStack[templateStack.length - 1] === 0) {
          templateStack.pop(); // return to enclosing template literal text mode
        }
        flushWhitespace('}');
        out += '}';
        i += 1;
        continue;
      }
    }

    // Single-line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i += 1;
      pendingNewline = true;
      continue;
    }

    // Multi-line comment
    if (ch === '/' && next === '*') {
      const hasNewline = false;
      let sawNl = hasNewline;
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') sawNl = true;
        i += 1;
      }
      i += 2;
      if (sawNl) pendingNewline = true;
      else pendingSpace = true;
      continue;
    }

    // Whitespace
    if (ch === '\n' || ch === '\r') {
      pendingNewline = true;
      i += 1;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v') {
      pendingSpace = true;
      i += 1;
      continue;
    }

    // String literals
    if (ch === '\'' || ch === '"') {
      flushWhitespace(ch);
      const quote = ch;
      out += quote;
      i += 1;
      while (i < n) {
        const sc = src[i];
        if (sc === '\\') {
          out += sc + (src[i + 1] || '');
          i += 2;
          continue;
        }
        out += sc;
        i += 1;
        if (sc === quote) break;
      }
      continue;
    }

    // Template literal start
    if (ch === '`') {
      flushWhitespace('`');
      templateStack.push(0);
      out += '`';
      i += 1;
      continue;
    }

    // Regex literal
    if (ch === '/' && canPrecedeRegex(out)) {
      flushWhitespace('/');
      out += '/';
      i += 1;
      let inClass = false;
      while (i < n) {
        const rc = src[i];
        if (rc === '\\') {
          out += rc + (src[i + 1] || '');
          i += 2;
          continue;
        }
        if (rc === '[') inClass = true;
        else if (rc === ']') inClass = false;
        out += rc;
        i += 1;
        if (rc === '/' && !inClass) break;
      }
      while (i < n && /[a-z]/i.test(src[i])) {
        out += src[i];
        i += 1;
      }
      continue;
    }

    flushWhitespace(ch);
    out += ch;
    i += 1;
  }

  return `${out.trim()}\n`;
}

function buildAsset({ input, output, type }) {
  const srcPath = path.join(ROOT, input);
  const outPath = path.join(ROOT, output);
  const raw = fs.readFileSync(srcPath, 'utf8');
  const minified = type === 'css' ? minifyCss(raw) : minifyJs(raw);
  fs.writeFileSync(outPath, minified, 'utf8');

  if (type === 'js') {
    execFileSync(process.execPath, ['--check', outPath], { stdio: 'pipe' });
  }

  const rawKb = (Buffer.byteLength(raw) / 1024).toFixed(1);
  const minKb = (Buffer.byteLength(minified) / 1024).toFixed(1);
  const pct = (((Buffer.byteLength(raw) - Buffer.byteLength(minified)) / Math.max(1, Buffer.byteLength(raw))) * 100).toFixed(1);
  return { input, output, rawKb, minKb, pct };
}

function runBuild() {
  const targets = [
    { input: 'public/style.css', output: 'public/style.min.css', type: 'css' },
    { input: 'public/css/account.css', output: 'public/css/account.min.css', type: 'css' },
    { input: 'public/app.js', output: 'public/app.min.js', type: 'js' },
    { input: 'admin/admin.css', output: 'admin/admin.min.css', type: 'css' },
    { input: 'admin/admin.js', output: 'admin/admin.min.js', type: 'js' },
  ];
  const results = targets.map(buildAsset);
  for (const r of results) {
    console.log(`[build-assets] ${r.input} (${r.rawKb} KB) -> ${r.output} (${r.minKb} KB, -${r.pct}%)`);
  }
  return results;
}

if (require.main === module) {
  runBuild();
}

module.exports = { minifyCss, minifyJs, runBuild };
