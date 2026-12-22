"""mlx_lm lora with `trainable_layers` (recipe A′ of #3294, 2048 tokens on 24 GB).

Why. The memory of one 2048-token step is set by the depth of the backward pass: the linear layers (Gated DeltaNet) run on a path
without a Metal kernel and keep per-token state for the backward. LoRA on six layers (26-31) reaches back through four of them and
does not fit (README → «Кандидат v10 и v11», probes of 13.12); LoRA on layers 29-31 reaches back through two and does.
`num_layers: 3` alone would not do for a run that continues the six-layer adapter of the line: mlx_lm 0.32.2 builds LoRA modules on the
last `num_layers` layers and loads `resume_adapter_file` with `model.load_weights(..., strict=False)` (mlx_lm/lora.py:259), so the
weights of layers 26-28 are dropped WITHOUT an error, the forward pass runs without them, and the saved adapter has three layers.

What this does. The config keeps `num_layers: 6` (LoRA modules on the same six layers as the adapter, every weight loaded) and adds
`trainable_layers: 3`: the LoRA of the first `num_layers - trainable_layers` of them is frozen (it takes part in the forward pass, no
gradient), the last `trainable_layers` train. mlx_lm saves only `model.trainable_parameters()`; the saved file (every checkpoint and the
final one) is completed with the frozen weights, so the file holds all six layers and merge_lora.py / export_gguf.sh / mlx_lm.load work
unchanged. The installed mlx_lm is not modified.

Resuming after a crash. `resume_adapter_file` (a checkpoint holds all six layers) restores the WEIGHTS only: mlx_lm 0.32.2 starts
the step counter at 1, the LR schedule (warmup, then cosine over `iters`), fresh AdamW moments and the data order of `seed` from the
beginning (tuner/trainer.py: no optimizer or step state is saved). A checkpoint run with the same config is a second epoch over the
same first examples with a fresh warmup, not a continuation; to finish an interrupted run, set the config key `start_step` to the
checkpoint step (README: «Продолжение после падения»), or restart the run from the adapter of the line.

Usage (train.sh reaches it through prepare_training_data.py when the config has `trainable_layers`):
  python scripts/ai-train/train_lora.py -c <config.yaml> [mlx_lm lora args, except the recipe: --num-layers, --resume-adapter-file]
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

LAYER_RE = re.compile(r"(?:^|\.)layers\.(\d+)\.")
RECIPE_FLAGS = ("--num-layers", "--resume-adapter-file", "--trainable-layers")


def layer_of(key: str) -> int | None:
    found = LAYER_RE.search(key)
    return int(found.group(1)) if found else None


def check_counts(num_layers: int, trainable_layers: int, total_layers: int | None = None) -> None:
    for name, value in (("num_layers", num_layers), ("trainable_layers", trainable_layers)):
        if isinstance(value, bool) or not isinstance(value, int) or value < 1:
            raise ValueError(f"{name} must be a positive integer, got {value!r}")
    if trainable_layers > num_layers:
        raise ValueError(f"trainable_layers ({trainable_layers}) is more than num_layers ({num_layers})")
    if total_layers is not None and num_layers > total_layers:
        raise ValueError(f"num_layers ({num_layers}) is more than the model has ({total_layers})")


def frozen_indices(total_layers: int, num_layers: int, trainable_layers: int) -> list[int]:
    """Indices of the layers whose LoRA is loaded and forwarded but not trained: the first of the `num_layers` last layers."""
    check_counts(num_layers, trainable_layers, total_layers)
    return list(range(total_layers - num_layers, total_layers - trainable_layers))


def split_flat(params: dict, frozen: list[int]) -> tuple[dict, dict]:
    """(frozen, trainable) halves of a flat name → array dict by the layer in the name."""
    cold = {k: v for k, v in params.items() if layer_of(k) in frozen}
    return cold, {k: v for k, v in params.items() if k not in cold}


def complete(saved: dict, frozen_weights: dict) -> dict:
    """What goes to disk: the frozen weights plus the trained ones. A name in both is a bug (a frozen weight was trained)."""
    clash = sorted(set(saved) & set(frozen_weights))
    if clash:
        raise ValueError(f"frozen LoRA weights appear among the trained ones: {clash[:3]}")
    return {**frozen_weights, **saved}


def check_resume(model_keys: set[str], frozen_keys: set[str], file_keys: set[str]) -> None:
    """The resume file was loaded whole and covers every frozen LoRA weight. mlx_lm loads it with strict=False, so a name the model
    lacks is dropped silently, and a frozen weight missing from the file keeps its random/zero init and is then written as the line."""
    dropped = sorted(file_keys - model_keys)
    if dropped:
        raise ValueError(f"resume_adapter_file has weights the model has no LoRA for (dropped by strict=False): {dropped[:3]}")
    missing = sorted(frozen_keys - file_keys)
    if missing:
        raise ValueError(f"frozen LoRA weights are not in resume_adapter_file (they would stay initialised): {missing[:3]}")


def install(model, mx, trainable_layers: int, num_layers: int, resume: str | None) -> list[int]:
    """Freeze the LoRA of the first layers and make mx.save_safetensors write the complete adapter. Returns the frozen indices."""
    from mlx.utils import tree_flatten

    frozen = frozen_indices(len(model.layers), num_layers, trainable_layers)
    if frozen and not resume:
        raise ValueError("trainable_layers < num_layers needs resume_adapter_file: the frozen layers carry the weights of the line")
    cold, _ = split_flat(dict(tree_flatten(model.parameters())), frozen)
    cold = {k: v for k, v in cold.items() if "lora_" in k}
    if frozen and not cold:
        raise ValueError("no LoRA weights on the frozen layers")
    if resume:
        lora_keys = {k for k, _ in tree_flatten(model.parameters()) if "lora_" in k}
        check_resume(lora_keys, set(cold), set(mx.load(resume).keys()))
    for index in frozen:
        model.layers[index].freeze()
    hot = [k for k, _ in tree_flatten(model.trainable_parameters())]
    if any(layer_of(k) in frozen for k in hot) or not hot:
        raise ValueError("freezing failed: trainable parameters on frozen layers, or none left")
    original = mx.save_safetensors

    def save(path, weights, *args, **kwargs):
        return original(path, complete(dict(weights), cold), *args, **kwargs)

    mx.save_safetensors = save
    print(f"train_lora: LoRA on layers {sorted({layer_of(k) for k in cold} | {layer_of(k) for k in hot})}; frozen {frozen} "
          f"({len(cold)} tensors, written into every saved adapter), trainable {len(hot)} tensors", flush=True)
    return frozen


def check_start_step(value) -> int:
    if value is None:
        return 0
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError(f"start_step must be a non-negative integer, got {value!r}")
    return value


def shifted(schedule, start: int):
    """The learning-rate schedule of a run continued after `start` finished steps: step n of the new run is step n + start of the
    original (warm-up and cosine decay carry on). `iters` of the continued run is the remainder; the schedule length in the config
    (`lr_schedule.arguments`) stays that of the whole run. Known differences from an unbroken run: AdamW moments start from zero and
    the data order is drawn again (mlx_lm restores weights only)."""
    if start == 0:
        return schedule
    return lambda step: schedule(step + start)


def config_path(argv: list[str]) -> str | None:
    """The config of the run; refuses the recipe given as flags. mlx_lm prefers a flag over the yaml, while check_counts, check_resume
    and install read the yaml, so the checks would describe another run than the trained one. Parsed with argparse like mlx_lm does,
    so `--flag=value`, abbreviations (`--num-l`) and `--config=` are seen too."""
    parser = argparse.ArgumentParser(prog="train_lora.py", add_help=False)
    parser.add_argument("-c", "--config")
    parser.add_argument("--train", action="store_true")  # mlx_lm's own flag, not an abbreviation of --trainable-layers
    for flag in RECIPE_FLAGS:
        parser.add_argument(flag)
    args, _ = parser.parse_known_args(argv)
    given = [flag for flag in RECIPE_FLAGS if getattr(args, flag[2:].replace("-", "_")) is not None]
    if given:
        raise SystemExit(f"train_lora.py: {', '.join(given)} cannot be a command-line flag; set it in the config (-c), which the checks read")
    return args.config


def config_value(path: str | None, key: str):
    import yaml

    if path is None:
        return None
    return (yaml.safe_load(Path(path).read_text(encoding="utf-8")) or {}).get(key)


def main() -> None:
    argv = sys.argv[1:]
    config = config_path(argv)  # first: a refusal needs neither mlx nor the model
    import mlx.core as mx
    import mlx_lm.lora as lora

    trainable = config_value(config, "trainable_layers")
    num_layers = config_value(config, "num_layers")
    resume = config_value(config, "resume_adapter_file")
    if trainable is None:
        raise SystemExit("train_lora.py: the config has no trainable_layers; run `python -m mlx_lm lora` instead")
    check_counts(num_layers, trainable)
    start = check_start_step(config_value(config, "start_step"))
    if start and not resume:
        raise SystemExit("train_lora.py: start_step needs resume_adapter_file (the checkpoint to continue from)")
    train = lora.train
    if start:
        build = lora.build_schedule
        lora.build_schedule = lambda cfg: shifted(build(cfg), start)
        print(f"train_lora: continuing after {start} finished steps: learning-rate schedule shifted, AdamW moments and data order start anew", flush=True)

    def patched(model, *args, **kwargs):
        install(model, mx, trainable, num_layers, resume)
        return train(model, *args, **kwargs)

    lora.train = patched
    sys.argv = ["mlx_lm.lora", *argv]
    lora.main()


if __name__ == "__main__":
    main()
