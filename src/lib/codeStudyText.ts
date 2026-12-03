// Code study, part 2: reading the text of one file. Pure logic. Repository text is untrusted data: it is never run, and
// every quoted line is redacted before it is shown. See .kiro/specs/code-study.

import { languageOf } from "./codeStudyPaths";

const MAX_QUOTE = 160;
const MAX_LINE_FOR_REDACTION = 2_000;
const MAX_SYMBOLS_PER_FILE = 30;
const LICENSE_HEAD = 20_000;

/** Token shapes that are secrets wherever they appear. */
const SECRET_TOKENS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}\b/g,
];
/** A quoted value assigned to a name that suggests a secret, such as password = "...". */
const SECRET_ASSIGNMENT = /((?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|auth)[\w-]*\s*[:=]\s*)(["'`])([^"'`\n]{6,})\2/gi;

/** Removes anything in a line that looks like a secret. The line is shown without it. */
export function redactLine(line: string): string {
  let out = line;
  for (const pattern of SECRET_TOKENS) out = out.replace(pattern, "[redacted]");
  return out.replace(SECRET_ASSIGNMENT, (_match: string, head: string, quote: string) => `${head}${quote}[redacted]${quote}`);
}

/** One line of a file, ready to show as plain text: control characters removed, secrets redacted, cut to 160 characters. */
export function quoteOf(line: string): string {
  let clean = "";
  for (const char of line) {
    const code = char.charCodeAt(0);
    if (code >= 32 && code !== 127) clean += char;
  }
  const redacted = redactLine(clean.trim().slice(0, MAX_LINE_FOR_REDACTION));
  return redacted.length > MAX_QUOTE ? `${redacted.slice(0, MAX_QUOTE - 3)}...` : redacted;
}

/** A file is treated as binary when its first 8,000 characters contain a NUL character. */
export function isBinaryText(text: string): boolean {
  return text.slice(0, 8000).includes("\u0000");
}

export function countLines(text: string): number {
  if (text === "") return 0;
  let n = 1;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return text.endsWith("\n") ? n - 1 : n;
}

// ---- Symbols: top-level exports and definitions, found by line patterns. Approximate: not a parser. ----

export type SymbolKind = "function" | "class" | "value" | "type";
export type CodeSymbol = { line: number; kind: SymbolKind; name: string; quote: string };

const JS_PATTERNS: [RegExp, SymbolKind][] = [
  [/^export\s+(?:default\s+)?(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)/, "function"],
  [/^export\s+(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, "class"],
  [/^export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/, "value"],
  [/^export\s+(?:type|interface|enum)\s+([A-Za-z_$][\w$]*)/, "type"],
];
const PY_PATTERNS: [RegExp, SymbolKind][] = [
  [/^(?:async\s+)?def\s+([A-Za-z_]\w*)/, "function"],
  [/^class\s+([A-Za-z_]\w*)/, "class"],
];

/** Symbols the file defines at its top level. Only TypeScript, JavaScript and Python are read; other files give none. */
export function symbolsOf(path: string, text: string): CodeSymbol[] {
  const language = languageOf(path);
  const patterns = language === "Python" ? PY_PATTERNS : language === "TypeScript" || language === "JavaScript" ? JS_PATTERNS : null;
  if (patterns === null) return [];
  const out: CodeSymbol[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length && out.length < MAX_SYMBOLS_PER_FILE; i++) {
    const line = lines[i] ?? "";
    for (const [pattern, kind] of patterns) {
      const match = pattern.exec(line);
      if (match?.[1]) {
        out.push({ line: i + 1, kind, name: match[1], quote: quoteOf(line) });
        break;
      }
    }
  }
  return out;
}

// ---- License identifier, from the license file's own text. ----

const LICENSE_PATTERNS: [RegExp, string][] = [
  [/GNU AFFERO GENERAL PUBLIC LICENSE/i, "AGPL-3.0"],
  [/GNU LESSER GENERAL PUBLIC LICENSE/i, "LGPL"],
  [/GNU GENERAL PUBLIC LICENSE\s+Version 3/i, "GPL-3.0"],
  [/GNU GENERAL PUBLIC LICENSE\s+Version 2/i, "GPL-2.0"],
  [/Apache License,?\s+Version 2\.0/i, "Apache-2.0"],
  [/Mozilla Public License,?\s+(?:Version\s+)?2\.0/i, "MPL-2.0"],
  [/Permission to use, copy, modify, and\/or distribute this software for any purpose with or without fee/i, "ISC"],
  [/This is free and unencumbered software released into the public domain/i, "Unlicense"],
  [/Redistribution and use in source and binary forms[\s\S]*Neither the name/i, "BSD-3-Clause"],
  [/Redistribution and use in source and binary forms/i, "BSD-2-Clause"],
  [/MIT License|Permission is hereby granted, free of charge/i, "MIT"],
];

/** The license identifier the text matches, or "unrecognised". The text is never trusted to name a license by itself. */
export function licenseIdentifier(text: string): string {
  const head = text.slice(0, LICENSE_HEAD);
  for (const [pattern, identifier] of LICENSE_PATTERNS) if (pattern.test(head)) return identifier;
  return "unrecognised";
}
