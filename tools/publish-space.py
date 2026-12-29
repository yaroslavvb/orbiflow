#!/usr/bin/env python3
# publish.py <repository> <label>: docs/index.html, docs/orbiflow-coi-sw.js and docs/films/*.bin to the Spacesheep space in one version, what is there besides staying.  python3 tools/publish-space.py . "Build <sha>: ..."
import json, os, re, subprocess, sys, urllib.parse
root, label = sys.argv[1], sys.argv[2]
space, docs = '@yaroslavvb/orbiflow', os.path.join(root, 'docs')
paths = ['index.html', 'orbiflow-coi-sw.js'] + sorted('films/' + f for f in os.listdir(os.path.join(docs, 'films')) if f.endswith('.bin'))
run = lambda *a: subprocess.run(a, check=True, capture_output=True, text=True).stdout
parent = re.search(r'[0-9a-f]{12}', run('spacesheep', 'versions', space)).group(0)
sizes = [{'path': p, 'size': os.path.getsize(os.path.join(docs, p))} for p in paths]
url = json.loads(run('spacesheep', 'call', 'create_upload', f'space={space}', 'title=Orbiflow', 'files:=' + json.dumps(sizes)))['upload']['upload_url']
files = []
for p in paths:
    got = json.loads(run('curl', '-fsS', '-X', 'PUT', '--data-binary', '@' + os.path.join(docs, p), f'{url}?path={urllib.parse.quote(p)}'))
    files.append({'path': p, 'staged_sha': got.get('sha') or got['file']['sha']})
said = json.loads(run('spacesheep', 'call', 'create_version', f'space={space}', 'files:=' + json.dumps(files), f'label={label}', f'parent={parent}', 'keep_others:=true'))
print(len(files), 'files;', said.get('outcome'), said.get('version', {}).get('id') or said.get('head'))
