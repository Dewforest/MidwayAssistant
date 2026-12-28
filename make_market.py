"""Build item names, recipe links and 10x8 numeric fingerprints from MidwayGuidebook assets."""
from pathlib import Path
import json, base64, sys
from PIL import Image

root = Path(__file__).resolve().parent
assets = Path(sys.argv[1]) if len(sys.argv)>1 else root.parent/'guide/app/src/main/assets'
atlas = json.loads((assets/'atlas.json').read_text(encoding='utf-8'))
def canonical(k):
    return atlas['aliases'].get(k,k)
market = {'items':{},'aliases':atlas['aliases']}
features = {}
for key, g in atlas['gear'].items():
    if not g.get('icon'):
        continue
    img = Image.open(assets/g['icon']).convert('RGB')
    rgb = bytearray()
    for row in range(8):
        for col in range(10):
            pts=[img.getpixel((int((.12+.76*(col*3+u+.5)/30)*img.width),
                               int((.16+.74*(row*3+v+.5)/24)*img.height))) for u in range(3) for v in range(3)]
            rgb.extend(round(sum(channel)/9) for channel in zip(*pts))
    features[key]=base64.b64encode(rgb).decode()
    market['items'][key]={'name':g['name'],'cost':g['cost'], 'parts':sorted({canonical(k) for formula in g.get('recipes',[]) for k in formula['parts']})}
for name, data in [('market.json',market),('market_features.json',features)]:
    (root/name).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'),sort_keys=True),encoding='utf-8')
print(len(features),'gear descriptors')
