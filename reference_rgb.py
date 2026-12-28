from PIL import Image
from pathlib import Path
import io,base64,json,sys
source=json.loads(Path("data.json").read_text(encoding="utf-8"))
for h in source["heroes"].values():
    img=Image.open(io.BytesIO(base64.b64decode(source["images"][h["icon"]])))
    if img.size!=(256,144):img=img.resize((256,144))
    sys.stdout.buffer.write(img.convert("RGB").tobytes())
