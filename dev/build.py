# dev/engine.js + dev/ui.js + assets/*.png → src/frontend.js 로 합친다 (python3 dev/build.py)
import base64, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
imgs = {k: 'data:image/png;base64,' + base64.b64encode((root / 'assets' / f'{k}.png').read_bytes()).decode() for k in ('base', 'happy', 'sad')}
eng = (root / 'dev/engine.js').read_text().replace('export function generatePuzzle', 'function generatePuzzle').replace('export { solve };', '')
ui = (root / 'dev/ui.js').read_text()
(root / 'src/frontend.js').write_text('// 햄도쿠 (Hamdoku) — Lumiverse 확장 frontend (dev/build.py로 생성)\n' + eng + '\nconst IMGS = ' + json.dumps(imgs) + ';\n' + ui)
print('built src/frontend.js')
