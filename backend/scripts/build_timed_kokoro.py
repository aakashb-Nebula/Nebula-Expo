"""Write kokoro-v1.0-timed.onnx: the installed Kokoro model plus its own duration predictor as an output.

Nothing is retrained or downloaded. Kokoro already predicts how many frames every phoneme lasts; this only exposes
that tensor (named "duration", which kokoro_onnx understands), so narration carries the model's exact speech timings
for captions, scene beats and lip sync. The original model file is not changed, and the service falls back to it.

    pip install onnx           (only needed to run this script)
    python backend/scripts/build_timed_kokoro.py
"""
import sys
from pathlib import Path

import onnx
from onnx import TensorProto, helper

MODELS = Path(__file__).resolve().parents[1] / "storage" / "models" / "kokoro"
SRC = MODELS / "kokoro-v1.0.onnx"
DST = MODELS / "kokoro-v1.0-timed.onnx"
NODE = "/encoder/Clip_output_0"  # round(sum(sigmoid(duration_proj)) / speed), clipped to >= 1 frame


def main() -> int:
    model = onnx.load(str(SRC))
    if not any(NODE in n.output for n in model.graph.node):
        print(f"duration tensor {NODE} not found in {SRC.name}")
        return 1
    model.graph.node.append(helper.make_node("Cast", [NODE], ["duration"], name="expose_duration", to=TensorProto.INT64))
    model.graph.output.append(helper.make_tensor_value_info("duration", TensorProto.INT64, None))
    onnx.save(model, str(DST))
    print(f"wrote {DST} ({DST.stat().st_size / 1e6:.0f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
