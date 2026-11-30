/**
 * Discovery and Parsing module.
 * FR-101: Locate README case-insensitively (.md, .markdown, or none).
 * FR-102: Parse with CommonMark-compliant parser (mdast), no regex for block finding.
 * FR-103: Extract fenced code blocks labelled bash, sh, shell, console, zsh, or unlabelled.
 * FR-104: Record language label and start/end line numbers.
 * FR-105: Ignore indented code blocks and inline code.
 * FR-106: Skip blocks preceded by <!-- readme-exam: skip -->.
 * FR-107: If no README or no runnable block, report clearly and exit code 2.
 */
import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Code, Root, RootContent } from 'mdast';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Block, SHELL_LANGUAGES } from '../types.js';

/** README file name candidates, in priority order. */
const README_NAMES = ['README.md', 'README.markdown', 'README'];

/**
 * FR-101: Locate a README in the target directory, case-insensitively.
 */
export function findReadme(dir: string): string | null {
  let entries: string[];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return null;
  }

  for (const candidate of README_NAMES) {
    const match = entries.find(
      (e) => e.toLowerCase() === candidate.toLowerCase()
    );
    if (match) {
      return path.join(dir, match);
    }
  }
  return null;
}

/**
 * FR-102 to FR-106: Parse a README and extract shell code blocks.
 * Uses mdast (CommonMark-compliant AST parser), not regex.
 */
export function parseReadme(
  content: string,
  allowedLanguages: string[] = [...SHELL_LANGUAGES]
): Block[] {
  const tree: Root = fromMarkdown(content);
  const lines = content.split('\n');
  const blocks: Block[] = [];

  // FR-106: Identify lines with skip markers.
  const skipLineSet = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    if (/<!--\s*readme-exam:\s*skip\s*-->/i.test(lines[i].trim())) {
      skipLineSet.add(i + 1); // 1-based
    }
  }

  function walk(nodes: RootContent[]) {
    for (const node of nodes) {
      if (node.type === 'code') {
        const codeNode = node as Code;
        const lang = (codeNode.lang ?? '').toLowerCase();

        // FR-103: Only extract blocks with allowed language labels.
        if (!allowedLanguages.includes(lang)) continue;

        const startLine = codeNode.position?.start.line ?? 0;
        const endLine = codeNode.position?.end.line ?? 0;
        if (startLine === 0) continue;

        // FR-105: Check the opening line is fenced (``` or ~~~), not indented.
        const openingLine = lines[startLine - 1] ?? '';
        const isFenced = /^\s*(`{3,}|~{3,})/.test(openingLine);
        if (!isFenced) continue;

        // FR-106: Check if preceded by skip marker.
        const skip = skipLineSet.has(startLine - 1);

        blocks.push({
          language: lang,
          content: codeNode.value,
          startLine,
          endLine,
          skip,
        });
      }

      // Recurse into children.
      if ('children' in node && Array.isArray((node as any).children)) {
        walk((node as any).children);
      }
    }
  }

  walk(tree.children);
  return blocks;
}
