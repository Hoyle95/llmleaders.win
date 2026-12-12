import test from 'node:test';
import assert from 'node:assert/strict';
import { looseKey, buildResolver, displayName } from '../scripts/lib/names.mjs';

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
    { name: 'Tencent Hy4', versions: ['hy4-fp8-modal_high'] },
    { name: 'Tencent Hy4 preview', versions: ['hy4-preview_unknown'] },
    { name: 'GPT-3.5 Turbo Instruct', versions: ['gpt-3.5-turbo-instruct'] },
    { name: 'GPT-5', versions: ['gpt-5'] },
  ]);
  assert.equal(r('Qwen2.5 72B Instruct'), r('Qwen2.5-72B'));
  assert.notEqual(r('Qwen2.5 VL 72B Instruct'), r('Qwen2.5-72B'));
  assert.equal(r('Qwen2.5 VL 72B Instruct'), r('Qwen2.5-VL-72B-Instruct'));
  assert.equal(r('Hy4 preview'), r('Tencent Hy4 preview'));
  assert.notEqual(r('Hy4'), r('Tencent Hy4 preview'));
  assert.equal(r('tencent/hy4'), r('Tencent Hy4'));
  assert.equal(r('hy4'), r('Tencent Hy4'));
  assert.notEqual(r('hy4-flash'), r('Tencent Hy4'));
  assert.notEqual(r('gpt-3.5-turbo'), r('GPT-3.5 Turbo Instruct'));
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

test('a plus sign is part of the name', () => {
  const r = buildResolver([
    { name: 'Command R+', versions: ['c4ai-command-r-plus-08-2024'] },
    { name: 'Cohere Command A', versions: ['c4ai-command-a-03-2025'] },
    { name: 'Command A+', versions: ['command-a-plus-05-2026'] },
  ]);
  assert.notEqual(r('Command R'), r('Command R+'));
  assert.equal(r('command-r-plus'), r('Command R+'));
  assert.equal(r('Command R+ (08-2024)'), r('Command R+'));
  assert.notEqual(r('Command R (08-2024)'), r('Command R+'));
  assert.equal(r('Command A (03-2025)'), r('Cohere Command A'));
  assert.equal(r('Command A'), r('Cohere Command A'));
  assert.notEqual(r('Command A+'), r('Cohere Command A'));
});

test('thinking on or off, and how the weights are stored, are settings of one model', () => {
  const r = buildResolver([
    { name: 'DeepSeek-V3.2', versions: ['deepseek-chat'] },
    { name: 'Grok 4 Fast', versions: ['grok-4-fast'] },
    { name: 'Phi-4', versions: ['phi-4'] },
    { name: 'Phi-4 Reasoning', versions: ['phi-4-reasoning'] },
    { name: 'Nemotron 3 Ultra', versions: ['nemotron-3-ultra'] },
    { name: 'Qwen3-30B-A3B', versions: ['qwen3-30b-a3b'] },
    { name: 'Qwen3-30B-A3B-Thinking (Jul 2025)', versions: ['qwen3-30b-a3b-thinking-2507'] },
    { name: 'DeepSeek V4.1 Flash 1017', versions: ['deepseek-v4.1-flash-1017'] },
  ]);
  assert.equal(r('DeepSeek-v3.2 (Think)'), r('DeepSeek-V3.2'));
  assert.equal(r('deepseek-v3.2-thinking'), r('DeepSeek-V3.2'));
  assert.equal(r('grok-4-fast-reasoning'), r('Grok 4 Fast'));
  assert.equal(r('grok-4-fast-non-reasoning'), r('Grok 4 Fast'));
  assert.notEqual(r('phi-4-reasoning'), r('Phi-4'));
  assert.equal(r('Gemma 4 31B (off)'), r('Gemma 4 31B'));
  assert.equal(r('Llama 3.1 405B Instruct (BF16)'), r('Llama 3.1 405B Instruct (FP8)'));
  assert.equal(r('NVIDIA-Nemotron-3-Ultra-550B-A55B (NVFP4)'), r('Nemotron 3 Ultra'));
  assert.equal(r('nemotron-3-ultra-550b-a55b'), r('Nemotron 3 Ultra'));
  assert.equal(r('Qwen3-30B-A3B-2507-Think'), r('Qwen3-30B-A3B-Thinking (Jul 2025)'));
  assert.notEqual(r('Qwen3-30B-A3B-2507-Think'), r('Qwen3-30B-A3B'));
  assert.equal(r('DeepSeek-V4.1-Flash-1017 (max, DSH)'), r('DeepSeek V4.1 Flash 1017'));
});

test('the name shown keeps what matters in brackets', () => {
  assert.equal(displayName('Claude Opus 5.5 (High)'), 'Claude Opus 5.5');
  assert.equal(displayName('GPT-5.6 Sol (xHigh, Codex Harness)'), 'GPT-5.6 Sol (Codex Harness)');
  assert.equal(displayName('Kimi K2.5 (Instant)'), 'Kimi K2.5 (Instant)');
  assert.equal(displayName('Gemma 4 31B (off)'), 'Gemma 4 31B');
});
