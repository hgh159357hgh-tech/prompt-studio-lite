# Optional local image tagging

- Launching Lite never downloads model weights. No weights, API keys, account files, or workspace history are included.
- Without a model, PNGs with embedded generation parameters can still be read. Prompt editing and ComfyUI generation do not depend on the tagger.
- Open the **本机打标设置** control under **参考图打标**. Pick a supported model, copy the full local folder path from File Explorer, then click **检查并保存**. Just unlinking a folder in Lite does not delete the model.
- For **WD 快速版**, download the matching `model.onnx` and `selected_tags.csv` from [WD v3](https://huggingface.co/SmilingWolf/wd-vit-tagger-v3/tree/main). For **WD 大版**, use the two matching files from [WD EVA02-Large](https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3/tree/main). Do not mix models and label lists. In the Python environment used for local tagging, install Pillow, NumPy and ONNX Runtime. A Windows Python on PATH is detected; an advanced installation can set `PROMPT_STUDIO_LITE_TAGGER_PYTHON` to a local Python executable.
- **PixAI 精细版** is optional. Use the [official PixAI Tagger folder](https://huggingface.co/pixai-labs/pixai-tagger-v1.0/tree/main) with its configuration and modeling code. Use an environment with Pillow, PyTorch and Transformers. Use only official or otherwise trusted model folders. Lite uses the installed files offline.
