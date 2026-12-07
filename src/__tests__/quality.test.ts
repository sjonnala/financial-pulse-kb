import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const SRC = join(ROOT, 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const sourceFiles = [...walk(SRC), join(ROOT, 'index.html')].filter((f) => /\.(tsx?|css|json|html)$/.test(f));

describe('content quality', () => {
  it('contains zero emoji in source, styles and data', () => {
    const emoji = /\p{Extended_Pictographic}/u;
    const offenders = sourceFiles.filter((f) => emoji.test(readFileSync(f, 'utf8'))).map((f) => relative(ROOT, f));
    expect(offenders).toEqual([]);
  });
});

describe('tokens-only CSS', () => {
  const cssFiles = walk(join(SRC, 'styles')).filter((f) => f.endsWith('.css'));
  const rawColor = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|lab|lch)\(|:\s*(white|black|red|blue|green|gray|grey)\b/;

  it('keeps raw color values inside tokens.css only', () => {
    const offenders = cssFiles
      .filter((f) => !f.endsWith('tokens.css'))
      .filter((f) => rawColor.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')))
      .map((f) => relative(ROOT, f));
    expect(offenders).toEqual([]);
  });

  it('keeps inline styles out of components', () => {
    const tsx = walk(SRC).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
    const offenders = tsx.filter((f) => /style=\{\{/.test(readFileSync(f, 'utf8'))).map((f) => relative(ROOT, f));
    expect(offenders).toEqual([]);
  });

  it('has no fixed widths wider than a 360px phone, so nothing forces horizontal overflow', () => {
    const offenders: string[] = [];
    for (const f of cssFiles) {
      const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of css.matchAll(/(^|[;{\s])(width|min-width|flex-basis)\s*:\s*([^;]+);/g)) {
        const value = m[3];
        for (const n of value.matchAll(/(\d+(?:\.\d+)?)(px|rem)\b/g)) {
          const px = Number(n[1]) * (n[2] === 'rem' ? 16 : 1);
          if (px > 360) offenders.push(`${relative(ROOT, f)}: ${m[2]}: ${value}`);
        }
      }
      for (const m of css.matchAll(/minmax\(([^,]+),/g)) {
        const min = m[1].trim();
        const px = /^(\d+)px$/.exec(min);
        if (px && Number(px[1]) > 360) offenders.push(`${relative(ROOT, f)}: minmax(${min}, ...) without min(100%, ...)`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('wraps every data table in a horizontal scroll container', () => {
    const tsx = walk(SRC).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
    for (const f of tsx) {
      const src = readFileSync(f, 'utf8');
      const tables = (src.match(/<table\b/g) ?? []).length;
      const wrapped = (src.match(/<div className="table-scroll">\s*<table\b/g) ?? []).length;
      expect(wrapped, relative(ROOT, f)).toBe(tables);
    }
  });

  it('defines the same color tokens for Archival Light and Obsidian Dark', () => {
    const css = readFileSync(join(SRC, 'styles', 'tokens.css'), 'utf8');
    const block = (marker: string) => {
      const start = css.indexOf(marker);
      const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
      return new Set([...body.matchAll(/(--color-[a-z-]+)\s*:/g)].map((m) => m[1]));
    };
    const light = block("/* Archival Light */");
    const dark = block("/* Obsidian Dark */");
    expect(light.size).toBeGreaterThan(10);
    expect([...light].sort()).toEqual([...dark].sort());
  });
});
