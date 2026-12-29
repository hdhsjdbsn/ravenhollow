# publish the game to GitHub: game files first, then the manifest that points at that commit
import hashlib, json, os, subprocess, sys, time, urllib.parse
R='/home/claude/ravenhollow'; os.chdir(R)
run=lambda *a: subprocess.run(a,check=True,capture_output=True,text=True).stdout.strip()
TR="\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_016pcUSEpFhvC67ZhspsFvwM"
ver=time.strftime('%Y.%m.%d-%H%M%S',time.gmtime())
open('game/version.txt','w').write(ver+'\n' if open('game/version.txt').read().endswith('\n') else ver)
old=json.load(open('manifest.json')); run('git','add','-A','game','README.md')
run('git','commit','-m',f'Ravenhollow {ver}: game files part 1'+TR); c=run('git','rev-parse','HEAD')
files={}
for d,_,fs in os.walk('game'):
    for f in fs:
        p=os.path.join(d,f); k=os.path.relpath(p,'game')
        if '__pycache__' in p: continue
        b=open(p,'rb').read(); files[k]=(hashlib.sha256(b).hexdigest(),len(b))
gone=set(old['files'])-set(files); new=set(files)-set(old['files']); chg=[k for k in files if k in old['files'] and old['files'][k]['sha256']!=files[k][0]]
print('new',new,'changed',chg,'gone',gone)
def ent(k):
    s,n=files[k]
    return {'sha256':s,'size':n,'url':f'https://raw.githubusercontent.com/hdhsjdbsn/ravenhollow/{c}/game/'+urllib.parse.quote(k)}
m={'version':ver,'commit':c,'files':{k:ent(k) for k in sorted(files)}}
open('manifest.json','w').write(json.dumps(m,indent=0)+('\n' if open('manifest.json').read().endswith('\n') else ''))
run('git','add','manifest.json'); run('git','commit','-m',f'Ravenhollow {ver}'+TR)
print(ver,c)
