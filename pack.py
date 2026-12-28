from pathlib import Path
from base64 import b64encode
import json
root=Path(__file__).resolve().parent
def read(name):
    return (root/name).read_text(encoding="utf-8")
page=read("view.html")
model=(root/'ocr/rec.onnx').read_bytes()
offset=model.rindex(b'character\x12')+13
assert len(model[offset:].decode().split('\n'))==6623
worker=read('ocr/ort.js')+'\n'+read('ocr-worker.js')
worker=worker.replace('@@WASM@@', b64encode((root/'ocr/ort.wasm').read_bytes()).decode())
worker=worker.replace('@@REC@@', b64encode(model).decode()).replace('@@DICT@@',str(offset))
page=page.replace('@@WORKER@@',worker)
for key,name in [("ICON","mark.svg"),("STYLE","style.css"),("DATA","data.json"),("ENGINE","engine.js"),("APP","ui.js")]:
    value=read(name)
    if key=="ENGINE":
        for const,source in [('StrategyData','strategy'),('MarketData','market')]:
            data=read(source+'.json')
            json.loads(data)
            value+='\nconst '+const+'='+data.replace('<','\\u003c')+';\n'
        for source in ['choices.js','strategy.js','hud.js','market.js']:
            value+='\n'+read(source)+'\n'
    if key=="STYLE":
        value+='\n'+read('coach.css')
    if key=="ICON":
        value=b64encode(value.encode()).decode()
    if key=="DATA":
        json.loads(value)
        value=value.replace('<','\\u003c')
    if key=="APP":
        value=value.replace('@@SESSION@@',read('session.js')).replace('@@COACH@@',read('coach.js'))
        value="const thirdParty=@@LICENSE@@;\n"+value.replace('@@LIVE@@',read('live.js')).replace('@@FEEDS@@',read('feeds.js'))
        value=value.replace('@@MARK@@',read('mark.svg').strip()).replace('@@LICENSE@@',json.dumps(read("NOTICE.txt"),ensure_ascii=False).replace('<','\\u003c'))
    page=page.replace("@@"+key+"@@",value)
assert "@@" not in page
(root/"index.html").write_bytes(page.encode("utf-8"))
print('index.html',len(page.encode()),'bytes')
