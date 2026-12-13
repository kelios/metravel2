import path from 'path';
import { runCli } from './cli-test-utils';

// #3294 рецепт A′: LoRA на 6 слоях линии загружена целиком, обучаются последние `trainable_layers`; сохраняются все 6 слоёв.
// Логика (какие слои заморожены, какие веса дописываются при сохранении) — без mlx и GPU, на именах параметров.
const DIR = path.resolve(process.cwd(), 'scripts/ai-train');
const py = (code: string) => runCli('python3', ['-I', '-c', `import sys\nsys.path.insert(0, ${JSON.stringify(DIR)})\nimport train_lora as t\n${code}`]);

describe('ai-train train_lora (recipe A′, #3294)', () => {
  it('freezes the first of the last num_layers layers and trains the last trainable_layers', () => {
    const r = py(`assert t.frozen_indices(32, 6, 3) == [26, 27, 28]
assert t.frozen_indices(32, 6, 6) == []
assert t.frozen_indices(32, 6, 1) == [26, 27, 28, 29, 30]
print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  it('refuses counts that would silently change the recipe', () => {
    const r = py(`for args in ((6, 7), (0, 0), (6, 0), (True, 1), (6, 2.0), (40, 3, 32)):
    try:
        t.check_counts(*args)
    except ValueError:
        continue
    raise SystemExit('accepted ' + repr(args))
print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  it('splits adapter names by the layer number, not by a substring', () => {
    const r = py(`names = ['language_model.model.layers.%d.self_attn.q_proj.lora_a' % i for i in (2, 26, 28, 29, 31)] + ['language_model.model.layers.126.mlp.up_proj.lora_b']
cold, hot = t.split_flat({n: 1 for n in names}, [26, 27, 28])
assert sorted(t.layer_of(k) for k in cold) == [26, 28], cold
assert sorted(t.layer_of(k) for k in hot) == [2, 29, 31, 126], hot
assert t.layer_of('lm_head.weight') is None
print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  it('completes every saved file with the frozen weights and refuses a trained frozen weight', () => {
    const r = py(`frozen = {'layers.26.a': 'old26', 'layers.28.a': 'old28'}
saved = {'layers.29.a': 'new29', 'layers.31.a': 'new31'}
out = t.complete(saved, frozen)
assert out == {'layers.26.a': 'old26', 'layers.28.a': 'old28', 'layers.29.a': 'new29', 'layers.31.a': 'new31'}, out
assert saved == {'layers.29.a': 'new29', 'layers.31.a': 'new31'}
try:
    t.complete({'layers.26.a': 'x'}, frozen)
except ValueError:
    print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  it('refuses a resume file that strict=False would load partly: dropped weights or frozen weights left initialised', () => {
    const r = py(`model = {'l.26.lora_a', 'l.26.lora_b', 'l.29.lora_a', 'l.29.lora_b'}
frozen = {'l.26.lora_a', 'l.26.lora_b'}
t.check_resume(model, frozen, set(model))
for file_keys in (model | {'l.25.lora_a'}, {'l.29.lora_a', 'l.29.lora_b'}):
    try:
        t.check_resume(model, frozen, file_keys)
    except ValueError:
        continue
    raise SystemExit('accepted ' + repr(sorted(file_keys)))
print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  it('continues a broken run on the same learning-rate schedule (start_step)', () => {
    const r = py(`import math
def cosine(step):
    return 1.5e-5 * 0.5 * (1 + math.cos(math.pi * min(step, 1000) / 1000))
def full(step):  # warm-up 50 + cosine, like mlx_lm join_schedules
    return 1e-6 + (1.5e-5 - 1e-6) * step / 50 if step < 50 else cosine(step - 50)
cont = t.shifted(full, 300)
assert [cont(n) for n in (0, 1, 250, 699)] == [full(n + 300) for n in (0, 1, 250, 699)]
assert t.shifted(full, 0) is full
assert t.check_start_step(None) == 0 and t.check_start_step(300) == 300
for bad in (-1, 1.5, True, '10'):
    try:
        t.check_start_step(bad)
    except ValueError:
        continue
    raise SystemExit('accepted ' + repr(bad))
print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  it('check_resume refuses a resume file the model cannot take whole and a frozen weight missing from it', () => {
    const r = py(`t.check_resume({'a', 'b'}, {'a'}, {'a', 'b'})
for args in (({'a'}, {'a'}, {'a', 'zz'}), ({'a', 'b'}, {'a', 'b'}, {'a'})):
    try:
        t.check_resume(*args)
    except ValueError:
        continue
    raise SystemExit('accepted ' + repr(args))
print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  it('is wired in: prepare_training_data.py launches it for trainable_layers and mlx_lm still loads the resume file with strict=False (the reason for the wrapper)', () => {
    const fs = require('fs');
    const prep = fs.readFileSync(path.join(DIR, 'prepare_training_data.py'), 'utf8');
    expect(prep).toContain('train_lora.py');
    expect(prep).toContain('trainable_layers needs resume_adapter_file');
    const v10 = fs.readFileSync(path.join(DIR, 'lora-qwen3.5-4b-v10.yaml'), 'utf8');
    expect(v10).toMatch(/^num_layers: 6$/m);
    expect(v10).toMatch(/^trainable_layers: 3(\s|$)/m);
  });
});
