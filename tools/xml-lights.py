# Dump UseTemplate blocks (NODE_ID/ID + SEQx_CODE + TOGGLE vars) from FBW behavior XML.
import re, sys, json, glob
out = []
for f in sorted(glob.glob(sys.argv[1] + '/*.xml')):
    s = open(f, encoding='utf-8', errors='ignore').read()
    for m in re.finditer(r'<UseTemplate Name="([^"]+)">(.*?)</UseTemplate>', s, re.S):
        body = m.group(2)
        def g(tag):
            mm = re.search(r'<%s>(.*?)</%s>' % (tag, tag), body, re.S)
            return re.sub(r'\s+', ' ', mm.group(1)).strip() if mm else None
        d = {'file': f.split('/')[-1], 'line': s[:m.start()].count('\n') + 1, 'template': m.group(1)}
        for t in ['NODE_ID', 'ID', 'TYPE', 'SEQ1_CODE', 'SEQ2_CODE', 'SEQ_POWERED', 'SEQ1_POWERED', 'SEQ2_POWERED', 'TOGGLE_SIMVAR', 'SIMVAR', 'LEFT_SINGLE_CODE', 'DOWN_CODE', 'SWITCH_POSITION_VAR', 'STATE0_CODE','POTENTIOMETER']:
            v = g(t)
            if v: d[t] = v[:400]
        if any(k in d for k in ['SEQ1_CODE', 'SEQ2_CODE', 'TOGGLE_SIMVAR', 'SIMVAR']):
            out.append(d)
json.dump(out, open(sys.argv[2], 'w'), indent=1)
print(len(out))
