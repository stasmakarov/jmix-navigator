import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { discoverSkills, loadSkill, parseSkillMarkdown } from '../src/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const temps: string[] = [];

function makeWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-skills-'));
  temps.push(dir);
  return dir;
}

function writeFile(root: string, rel: string, content: string | Buffer): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('parseSkillMarkdown', () => {
  it('reads YAML frontmatter fields safely', () => {
    const parsed = parseSkillMarkdown(
      [
        '---',
        'name: demo-skill',
        'description: Demo description',
        'tags: [alpha, beta]',
        'version: 1.2.0',
        'alwaysApply: true',
        '---',
        '',
        '# Heading',
        '',
        'Body text.',
      ].join('\n'),
      'fallback-slug',
    );
    expect(parsed.name).toBe('demo-skill');
    expect(parsed.description).toBe('Demo description');
    expect(parsed.tags).toEqual(['alpha', 'beta']);
    expect(parsed.version).toBe('1.2.0');
    expect(parsed.alwaysApply).toBe(true);
    expect(parsed.body).toContain('Body text.');
    expect(parsed.body).not.toContain('name: demo-skill');
  });

  it('falls back to slug and first heading when frontmatter is absent', () => {
    const parsed = parseSkillMarkdown('# Composite builds\n\nIntro paragraph.\n', 'dir-slug');
    expect(parsed.hadFrontmatter).toBe(false);
    expect(parsed.name).toBe('dir-slug');
    expect(parsed.description).toBe('Composite builds');
    expect(parsed.body).toContain('Intro paragraph.');
  });

  it('falls back when YAML is invalid', () => {
    const parsed = parseSkillMarkdown('---\n: : not yaml [\n---\n# After\n', 'broken');
    expect(parsed.name).toBe('broken');
    expect(parsed.description).toBe('After');
  });
});

describe('discoverSkills', () => {
  it('returns an empty list when no skill directories exist', () => {
    const root = makeWorkspace();
    expect(discoverSkills(root)).toEqual([]);
  });

  it('discovers skills across standard workspace locations', () => {
    const root = makeWorkspace();
    writeFile(
      root,
      '.cursor/skills/cursor-skill/SKILL.md',
      '---\nname: cursor-skill\ndescription: From cursor\n---\n# Cursor\n',
    );
    writeFile(
      root,
      '.claude/skills/claude-skill/SKILL.md',
      '---\nname: claude-skill\ndescription: From claude\n---\n# Claude\n',
    );
    writeFile(
      root,
      '.agents/skills/agents-skill/SKILL.md',
      '---\nname: agents-skill\ndescription: From agents\n---\n# Agents\n',
    );
    writeFile(
      root,
      'skills/repo-skill/SKILL.md',
      '---\nname: repo-skill\ndescription: From skills\n---\n# Repo\n',
    );

    const listed = discoverSkills(root);
    expect(listed.map((s) => s.id)).toEqual([
      'agents-skill',
      'claude-skill',
      'cursor-skill',
      'repo-skill',
    ]);
    expect(listed.find((s) => s.id === 'cursor-skill')?.source).toBe('.cursor/skills');
    expect(listed.find((s) => s.id === 'repo-skill')?.path).toBe('skills/repo-skill/SKILL.md');
  });

  it('deduplicates by slug with .cursor/skills winning over skills/', () => {
    const root = makeWorkspace();
    writeFile(
      root,
      'skills/shared/SKILL.md',
      '---\nname: shared\ndescription: lower precedence\n---\n# Skills copy\n',
    );
    writeFile(
      root,
      '.cursor/skills/shared/SKILL.md',
      '---\nname: shared\ndescription: higher precedence\n---\n# Cursor copy\n',
    );

    const listed = discoverSkills(root);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.source).toBe('.cursor/skills');
    expect(listed[0]?.description).toBe('higher precedence');
    expect(listed[0]?.path).toBe('.cursor/skills/shared/SKILL.md');
  });

  it('lists helper files and skips hidden, binary, and ignored files', () => {
    const root = makeWorkspace();
    writeFile(root, 'skills/demo/SKILL.md', '---\nname: demo\ndescription: Demo\n---\n# Demo\n');
    writeFile(root, 'skills/demo/reference/guide.md', '# Guide\n');
    writeFile(root, 'skills/demo/examples/sample.md', '# Sample\n');
    writeFile(root, 'skills/demo/.hidden.md', 'secret helper\n');
    writeFile(root, 'skills/demo/logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));
    writeFile(root, 'skills/demo/reference/ignored.md', 'do not expose\n');
    writeFile(root, '.cursorignore', 'skills/demo/reference/ignored.md\n');

    const listed = discoverSkills(root);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.files).toEqual(['examples/sample.md', 'reference/guide.md']);
  });

  it('excludes skills matched by .cursorignore', () => {
    const root = makeWorkspace();
    writeFile(root, 'skills/visible/SKILL.md', '---\nname: visible\ndescription: ok\n---\n# V\n');
    writeFile(root, 'skills/hidden/SKILL.md', '---\nname: hidden\ndescription: no\n---\n# H\n');
    writeFile(root, '.cursorignore', 'skills/hidden/\n');

    const listed = discoverSkills(root);
    expect(listed.map((s) => s.id)).toEqual(['visible']);
    expect(JSON.stringify(listed)).not.toContain('hidden');
  });

  it('never returns absolute workspace paths', () => {
    const root = makeWorkspace();
    writeFile(root, 'skills/demo/SKILL.md', '---\nname: demo\ndescription: Demo\n---\n# Demo\n');
    const listed = discoverSkills(root);
    const json = JSON.stringify(listed);
    expect(json).not.toContain(root);
    expect(listed[0]?.path.startsWith('/')).toBe(false);
    expect(listed[0]?.provenance.file).toBe('skills/demo/SKILL.md');
  });

  it('discovers repository skills/ catalog', () => {
    const listed = discoverSkills(REPO_ROOT);
    expect(listed.some((s) => s.id === 'jmix-composite-addon-modules')).toBe(true);
    expect(listed.every((s) => !path.isAbsolute(s.path))).toBe(true);
  });
});

describe('loadSkill', () => {
  it('loads SKILL.md body without frontmatter', () => {
    const root = makeWorkspace();
    writeFile(
      root,
      'skills/demo/SKILL.md',
      '---\nname: demo\ndescription: Demo skill\n---\n# Title\n\nUse this skill.\n',
    );
    const loaded = loadSkill(root, 'demo');
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) {
      return;
    }
    expect(loaded.skill.file).toBe('SKILL.md');
    expect(loaded.skill.content).toContain('Use this skill.');
    expect(loaded.skill.content).not.toContain('description: Demo skill');
    expect(loaded.skill.path).toBe('skills/demo/SKILL.md');
    expect(loaded.skill.truncated).toBe(false);
  });

  it('loads a helper file inside the skill folder', () => {
    const root = makeWorkspace();
    writeFile(root, 'skills/demo/SKILL.md', '---\nname: demo\ndescription: Demo\n---\n# Demo\n');
    writeFile(root, 'skills/demo/reference/guide.md', 'Helper body\n');
    const loaded = loadSkill(root, 'demo', { file: 'reference/guide.md' });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) {
      return;
    }
    expect(loaded.skill.file).toBe('reference/guide.md');
    expect(loaded.skill.content).toBe('Helper body\n');
    expect(loaded.skill.availableFiles).toContain('reference/guide.md');
  });

  it('truncates content when maxChars is exceeded', () => {
    const root = makeWorkspace();
    writeFile(root, 'skills/demo/SKILL.md', `# Title\n\n${'x'.repeat(80)}\n`);
    const loaded = loadSkill(root, 'demo', { maxChars: 20 });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) {
      return;
    }
    expect(loaded.skill.truncated).toBe(true);
    expect(loaded.skill.content.length).toBe(20);
  });

  it('rejects unknown ids', () => {
    const root = makeWorkspace();
    const loaded = loadSkill(root, 'missing-skill');
    expect(loaded).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('rejects path traversal in id and file', () => {
    const root = makeWorkspace();
    writeFile(root, 'skills/demo/SKILL.md', '---\nname: demo\ndescription: Demo\n---\n# Demo\n');
    writeFile(root, 'outside.md', 'should not leak\n');

    expect(loadSkill(root, '../demo')).toMatchObject({
      ok: false,
      code: 'INVALID_ARGUMENT',
    });
    expect(loadSkill(root, 'demo', { file: '../outside.md' })).toMatchObject({
      ok: false,
      code: 'INVALID_ARGUMENT',
    });
    expect(loadSkill(root, 'demo', { file: '/etc/passwd' })).toMatchObject({
      ok: false,
      code: 'INVALID_ARGUMENT',
    });
    expect(loadSkill(root, 'demo', { file: 'reference/../../outside.md' })).toMatchObject({
      ok: false,
      code: 'INVALID_ARGUMENT',
    });
  });

  it('rejects symlink escapes from the skill directory', () => {
    const root = makeWorkspace();
    writeFile(root, 'skills/demo/SKILL.md', '---\nname: demo\ndescription: Demo\n---\n# Demo\n');
    const outside = path.join(root, 'secret.txt');
    fs.writeFileSync(outside, 'escaped secret\n');
    fs.symlinkSync(outside, path.join(root, 'skills/demo/leak.md'));

    const listed = discoverSkills(root);
    expect(listed[0]?.files).not.toContain('leak.md');

    const loaded = loadSkill(root, 'demo', { file: 'leak.md' });
    expect(loaded.ok).toBe(false);
    if (loaded.ok) {
      return;
    }
    expect(['INVALID_ARGUMENT', 'NOT_FOUND']).toContain(loaded.code);
    expect(loaded.message).not.toContain(root);
    expect(JSON.stringify(loaded)).not.toContain('escaped secret');
  });

  it('does not leak absolute paths in results or errors', () => {
    const root = makeWorkspace();
    writeFile(root, 'skills/demo/SKILL.md', '---\nname: demo\ndescription: Demo\n---\n# Demo\n');
    const ok = loadSkill(root, 'demo');
    const missing = loadSkill(root, 'nope');
    expect(JSON.stringify(ok)).not.toContain(root);
    expect(JSON.stringify(missing)).not.toContain(root);
  });

  it('refuses ignored helper files', () => {
    const root = makeWorkspace();
    writeFile(root, 'skills/demo/SKILL.md', '---\nname: demo\ndescription: Demo\n---\n# Demo\n');
    writeFile(root, 'skills/demo/secret.md', 'classified\n');
    writeFile(root, '.cursorignore', 'skills/demo/secret.md\n');
    const loaded = loadSkill(root, 'demo', { file: 'secret.md' });
    expect(loaded).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(JSON.stringify(loaded)).not.toContain('classified');
  });
});
