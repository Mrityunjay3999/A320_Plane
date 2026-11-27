#!/usr/bin/env python3
"""Turn apps/web/dist into an artifact folder: index.html content (no skeleton),
inline CSS, bundle/worker/wasm/fonts as published files under assets/."""
import glob, os, re, shutil, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
dist = os.path.join(root, 'apps/web/dist')
out = sys.argv[1]
shutil.rmtree(out, ignore_errors=True)
os.makedirs(os.path.join(out, 'assets'))
html = open(os.path.join(dist, 'index.html')).read()
js = re.search(r'src="\./(assets/[^"]+\.js)"', html).group(1)
css_file = re.search(r'href="\./(assets/[^"]+\.css)"', html).group(1)
css = open(os.path.join(dist, css_file)).read().replace('url(./', 'url(assets/')
for f in glob.glob(os.path.join(dist, 'assets/*')):
    if not f.endswith('.css'):
        shutil.copy(f, os.path.join(out, 'assets'))
page = f'''<title>A320 Procedure Trainer</title>
<meta name="theme-color" content="#2b3036">
<style>{css}</style>
<div id="root"></div>
<script type="module" src="{js}"></script>
'''
open(os.path.join(out, 'index.html'), 'w').write(page)
print('\n'.join(sorted(os.listdir(os.path.join(out, 'assets')))))
