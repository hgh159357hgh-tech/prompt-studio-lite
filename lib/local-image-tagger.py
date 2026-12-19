
import csv, io, json, sys
from pathlib import Path

mode, raw_dir, deps, pixel_limit = sys.argv[1:]
if mode == "fine" and deps:
    sys.path.insert(0, deps)
from PIL import Image, ImageOps
folder = Path(raw_dir)
try:
    raw = sys.stdin.buffer.read(10 * 1024 * 1024 + 1)
    if len(raw) > 10 * 1024 * 1024:
        raise ValueError("image too large")
    with Image.open(io.BytesIO(raw)) as source:
        if source.width * source.height > int(pixel_limit):
            raise ValueError("image pixel limit")
        im = ImageOps.exif_transpose(source).convert("RGB")
except Exception:
    sys.exit(2)

if mode in ("standard", "fast"):
    import numpy as np
    import onnxruntime as ort
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    model = ort.InferenceSession(str(folder / "model.onnx"), sess_options=options, providers=["CPUExecutionProvider"])
    port = model.get_inputs()[0]
    size = int(port.shape[1])
    w, h = im.size
    side = max(w, h)
    if side > 2048:
        im.thumbnail((2048, 2048))
        w, h = im.size
        side = max(w, h)
    bg = Image.new("RGB", (side, side), "white")
    bg.paste(im, ((side - w)//2, (side - h)//2))
    arr = np.asarray(bg.resize((size,size), Image.BICUBIC), dtype=np.float32)
    scores = model.run(None, {port.name: np.ascontiguousarray(arr[None,:,:,::-1])})[0][0]
    with (folder / "selected_tags.csv").open(encoding="utf-8") as f:
        tags = [(r["name"],float(p)) for r,p in zip(csv.DictReader(f),scores)
                if (r["category"]=="0" and p >= .5296) or (r["category"]=="4" and p >= .85)]
elif mode == "fine":
    import torch
    from transformers import pipeline
    torch.set_num_threads(4)
    model = pipeline(model=str(folder), image_processor=str(folder), trust_remote_code=True, device="cpu")
    tags = list(model(im)["results"]["general"].items())
else:
    raise ValueError("unknown mode")
tags.sort(key=lambda x:-x[1])
print(json.dumps([t.replace("_"," ") for t,_ in tags[:28]], ensure_ascii=True))
