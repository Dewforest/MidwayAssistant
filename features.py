"""Generate local avatar, ability and souvenir descriptors. Requires Pillow."""
import base64, io, json
from pathlib import Path
from PIL import Image

root=Path(__file__).resolve().parent
data=json.loads((root/'data.json').read_text(encoding='utf-8'))
samples=[]
def add(key,**fields):
    img=Image.open(io.BytesIO(base64.b64decode(data['images'][key]))).convert('RGB')
    y0,y1=(.14,.74) if fields.get('face') else (.16,.90)
    rgb=bytearray()
    for row in range(8):
        for col in range(10):
            points=[img.getpixel((int((.12+.76*(col*3+u+.5)/30)*img.width),
                         int((y0+(y1-y0)*(row*3+v+.5)/24)*img.height))) for u in range(3) for v in range(3)]
            rgb.extend(round(sum(channel)/9) for channel in zip(*points))
    samples.append(dict(rgb=base64.b64encode(rgb).decode(),**fields))
for slug,h in data['heroes'].items():
    add(h['icon'],hero=slug,face=True)
    for name,s in h['skills'].items():
        add(s['icon'],hero=slug,skill=name,bar=s['role'] in ('basic','ultimate'))
for rid,r in data['relics'].items():
    add(r['icon'],relic=rid,pool=[k for k,h in data['heroes'].items() if rid in h['pool']])
(root/'features.json').write_text(json.dumps(samples,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
print(len(samples),'reference patches')
