import test from 'node:test';
import assert from 'node:assert/strict';
import { looseKey, buildResolver } from '../scripts/lib/names.mjs';

test('spellings of one model share a key', () => {
  for (const n of ['Claude Opus 5.5 (High)', 'claude-opus-5-5_max', 'claude-opus-5.5', 'anthropic/claude-opus-5.5'])
    assert.equal(looseKey(n), 'claudeopus5-5', n);
  for (const n of ['claude-opus-4-5-20251101-thinking-64k-high-effort', 'Claude Opus 4.5 (High, 32K, 20251101)'])
    assert.equal(looseKey(n), looseKey('Claude Opus 4.5'), n);
});

test('different models keep different keys', () => {
  assert.notEqual(looseKey('Qwen3.8-Max'), looseKey('Qwen3.8'));
  assert.notEqual(looseKey('GPT-6.2 Astra Pro'), looseKey('GPT-6.2 Astra'));
  assert.notEqual(looseKey('Gemini 3 Flash'), looseKey('Gemini 3 Flash-Lite'));
});

test('resolver prefers exact matches', () => {
  const r = buildResolver([
    { name: 'GPT-4o (Nov 2024)', versions: ['gpt-4o-2024-11-20'] },
    { name: 'GPT-4o (Aug 2024)', versions: ['gpt-4o-2024-08-06'] },
    { name: 'o1-preview', versions: ['o1-preview-2024-09-12'] },
    { name: 'o1', versions: ['o1-2024-12-17', ''] },
    { name: 'DeepSeek-V4-Pro', versions: ['deepseek-v4-pro'] },
    { name: 'DeepSeek V4 Pro 0813', versions: ['deepseek-v4-pro-0813'] },
  ]);
  assert.equal(r('GPT-4o (2024-08-06)'), r('GPT-4o (Aug 2024)'));
  assert.notEqual(r('GPT-4o (2024-08-06)'), r('GPT-4o (Nov 2024)'));
  assert.notEqual(r('o1-preview'), r('o1'));
  assert.equal(r('o1 (2024-12-17)'), r('o1'));
  assert.equal(r('DeepSeek-V4-Pro (High, 20260813)'), r('DeepSeek V4 Pro 0813'));
  assert.equal(r('DeepSeek-V4-Pro Preview (High)'), r('DeepSeek-V4-Pro'));
});

test('separate models stay apart even when Epoch groups them', () => {
  const r = buildResolver([
    { name: 'Qwen2.5-72B', versions: ['Qwen2.5-72B', 'qwen2.5-72b-instruct', 'Qwen2.5-VL-72B-Instruct'] },
    { name: 'Tencent Hy4 preview', versions: ['hy4-preview_unknown'] },
    { name: 'GPT-5', versions: ['gpt-5'] },
  ]);
  assert.equal(r('Qwen2.5 72B Instruct'), r('Qwen2.5-72B'));
  assert.notEqual(r('Qwen2.5 VL 72B Instruct'), r('Qwen2.5-72B'));
  assert.equal(r('Qwen2.5 VL 72B Instruct'), r('Qwen2.5-VL-72B-Instruct'));
  assert.equal(r('Hy4 preview'), r('Tencent Hy4 preview'));
  assert.notEqual(r('Hy4'), r('Tencent Hy4 preview'));
  assert.equal(r('tencent/hy4'), r('Hy4'));
  assert.equal(r('GPT-5 (High)'), r('GPT-5'));
  assert.notEqual(r('GPT-5 Chat'), r('GPT-5'));
});

test('Pro mode is its own model, even when Epoch files it under the normal one', () => {
  const r = buildResolver([{ name: 'GPT-5.6 Sol', versions: ['gpt-5.6-sol_xhigh', 'gpt-5.6-sol_promax', 'gpt-5.6-sol_prounknown'] }]);
  assert.equal(r('gpt-5.6-sol_xhigh'), r('GPT-5.6 Sol'));
  assert.notEqual(r('gpt-5.6-sol_promax'), r('GPT-5.6 Sol'));
  assert.equal(r('gpt-5.6-sol_promax'), r('GPT-5.6 Sol Pro'));
  assert.equal(r('gpt-5.6-sol_prounknown'), r('GPT-5.6 Sol Pro'));
  assert.equal(r('openai/gpt-5.6-sol-pro'), r('GPT-5.6 Sol Pro'));
});

test('names other sources use for Epoch models', () => {
  const r = buildResolver([{ name: 'Amazon Ergo', versions: ['Ergo'] }, { name: 'Grok 4.20', versions: ['grok-4-20', 'grok-4.20-0309-reasoning'] }]);
  assert.equal(r('ergo-1.0'), r('Amazon Ergo'));
  assert.equal(r('Grok 4.20 Beta (Reasoning, 0309)'), r('Grok 4.20'));
  assert.notEqual(r('Grok 4.20 Multi-Agent Beta (0309)'), r('Grok 4.20'));
});
