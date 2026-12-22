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

  // Подделки model и mx: install() проверяется без mlx и GPU, параметры — плоский словарь «имя → значение».
  const FAKES = `import types
mlx = types.ModuleType('mlx'); utils = types.ModuleType('mlx.utils')
utils.tree_flatten = lambda tree: list(tree.items())
sys.modules.update({'mlx': mlx, 'mlx.utils': utils})
name = lambda i, ab: 'layers.%d.self_attn.q_proj.lora_%s' % (i, ab)
class Layer:
    frozen = False
    def freeze(self): self.frozen = True
class Model:
    def __init__(self): self.layers = [Layer() for _ in range(8)]
    def parameters(self):
        return {**{name(i, ab): 'line%d%s' % (i, ab) for i in range(2, 8) for ab in 'ab'}, 'layers.7.weight': 'base'}
    def trainable_parameters(self):
        return {k: v for k, v in self.parameters().items() if 'lora_' in k and not self.layers[t.layer_of(k)].frozen}
class MX:
    def __init__(self, file_keys): self.files, self.disk, self.save_safetensors = file_keys, {}, self.write
    def load(self, path): return dict.fromkeys(self.files)
    def write(self, path, weights, metadata=None): self.disk[path] = dict(weights)
def refused(call):
    try:
        call()
    except ValueError as error:
        return str(error)
    raise SystemExit('accepted')
`;

  it('install() freezes the first layers and every saved adapter holds the frozen weights of the line', () => {
    const r = py(`${FAKES}
model = Model(); mx = MX([name(i, ab) for i in range(2, 8) for ab in 'ab'])
assert t.install(model, mx, 3, 6, 'line.safetensors') == [2, 3, 4]
assert [i for i, l in enumerate(model.layers) if l.frozen] == [2, 3, 4]
trained = {k: 'new' for k in model.trainable_parameters()}
assert sorted({t.layer_of(k) for k in trained}) == [5, 6, 7]
mx.save_safetensors('step', list(trained.items()))
saved = mx.disk['step']
assert set(saved) == set(mx.files), sorted(saved)
assert saved[name(2, 'a')] == 'line2a' and saved[name(7, 'b')] == 'new'
refused(lambda: mx.save_safetensors('bad', {**trained, name(3, 'a'): 'trained'}))
assert 'bad' not in mx.disk
print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim().split('\n').pop()).toBe('ok');
  });

  it('install() refuses an extra trainable parameter on a frozen layer and a resume file that does not match', () => {
    const r = py(`${FAKES}
keys = [name(i, ab) for i in range(2, 8) for ab in 'ab']
class Leaky(Model):
    def trainable_parameters(self):
        return {**super().trainable_parameters(), name(3, 'a'): 'still trainable'}
mx = MX(keys)
assert 'freezing failed' in refused(lambda: t.install(Leaky(), mx, 3, 6, 'line'))
assert mx.save_safetensors == mx.write, 'a refused install must not wrap saving'
assert 'dropped' in refused(lambda: t.install(Model(), MX(keys + [name(1, 'a')]), 3, 6, 'line'))
assert 'not in resume_adapter_file' in refused(lambda: t.install(Model(), MX(keys[2:]), 3, 6, 'line'))
assert 'needs resume_adapter_file' in refused(lambda: t.install(Model(), MX(keys), 3, 6, None))
print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  // mlx_lm предпочитает флаг значению yaml, а проверки читают yaml — отказ до импорта mlx и загрузки модели.
  it.each([
    [['--num-layers', '3'], '--num-layers'],
    [['--num-l=3'], '--num-layers'],
    [['--resume-adapter-file', 'other.safetensors'], '--resume-adapter-file'],
    [['--trainable-layers=1'], '--trainable-layers'],
  ])('refuses the recipe given as a flag: %j', (flags, named) => {
    const r = runCli('python3', ['-I', path.join(DIR, 'train_lora.py'), '-c', path.join(DIR, 'lora-qwen3.5-4b-v11.yaml'), ...flags]);
    expect(r.status).toBe(1);
    expect(r.stderr.trim()).toBe(`train_lora.py: ${named} cannot be a command-line flag; set it in the config (-c), which the checks read`);
  });

  it('lets the other mlx_lm flags through and finds the config in every spelling', () => {
    const r = py(`for argv in (['-c', 'a.yaml', '--train', '--iters', '12', '--adapter-path', 'p'], ['--config=a.yaml'], ['-ca.yaml']):
    assert t.config_path(argv) == 'a.yaml', argv
print('ok')`);
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('ok');
  });

  it('v10 config and prepare_training_data.py name the wrapper (source check, not a launch)', () => {
    const fs = require('fs');
    const prep = fs.readFileSync(path.join(DIR, 'prepare_training_data.py'), 'utf8');
    expect(prep).toContain('train_lora.py');
    expect(prep).toContain('trainable_layers needs resume_adapter_file');
    const v10 = fs.readFileSync(path.join(DIR, 'lora-qwen3.5-4b-v10.yaml'), 'utf8');
    expect(v10).toMatch(/^num_layers: 6$/m);
    expect(v10).toMatch(/^trainable_layers: 3(\s|$)/m);
  });
});
