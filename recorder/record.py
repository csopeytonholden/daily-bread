"""Record the KJV as one MP3 per chapter, with the start time of each verse.
Run by .github/workflows/record.yml: python recorder/record.py <shard> <shards> <minutes>
Finished files go to the "audio" branch: <voice>/<book number>/<chapter>.mp3 and .json"""
import json,re,sys,os,subprocess,time,random,numpy as np
import onnxruntime as ort
from kokoro_onnx import Kokoro
VOICES={'hannah':('af_nicole',.95),'samuel':('am_michael',.86),'elijah':('am_onyx',.88)}
SRC=os.environ.get('KJV','kjv'); MODEL=os.environ.get('MODEL','.')
NAMES=json.loads(re.search(r'const NAMES=(\[.*?\]);',open(os.path.join(SRC,'..','data.js')).read())[1])
SAY={18:'Psalm',8:'First Samuel',9:'Second Samuel',10:'First Kings',11:'Second Kings',12:'First Chronicles',13:'Second Chronicles',45:'First Corinthians',46:'Second Corinthians',51:'First Thessalonians',52:'Second Thessalonians',53:'First Timothy',54:'Second Timothy',59:'First Peter',60:'Second Peter',61:'First John',62:'Second John',63:'Third John'}
def clean(t): return re.sub(r'\s+',' ',re.sub(r'[¶{}\[\]]','',t).replace('’',"'").replace("LORD'S","Lord's").replace('LORD','Lord').replace('GOD','God')).strip()
def chapter(k,voice,b,c,out):
    v,speed=VOICES[voice]; d=json.load(open(f'{SRC}/{b}.json')); vs=d['c'][c-1]; sr=24000
    gap=lambda s:np.zeros(int(sr*s),dtype=np.float32)
    say=lambda t:k.create(t,voice=v,speed=speed,lang='en-us')[0].astype(np.float32)
    name=SAY.get(b,NAMES[b]); parts=[say(f"{name}{'' if len(d['c'])==1 else (' ' if b==18 else ', chapter ')+str(c)}."),gap(.8)]
    n=sum(map(len,parts)); starts=[]
    for x in vs: a=say(clean(x)); g=gap(.5); starts.append(round(n/sr,2)); parts+=[a,g]; n+=len(a)+len(g)
    a=np.concatenate(parts); a=a*min(.07/np.sqrt(np.mean(a**2)),.95/np.abs(a).max())
    os.makedirs(f'{out}/{voice}/{b}',exist_ok=True); f=f'{out}/{voice}/{b}/{c}'
    p=subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','24000','-ac','1','-i','-','-c:a','libmp3lame','-b:a','32k',f+'.part.mp3'],input=a.tobytes(),check=True)
    json.dump({'v':starts,'len':round(n/sr,2)},open(f+'.json','w')); os.replace(f+'.part.mp3',f+'.mp3'); return n/sr

def sh(*a,inp=None): return subprocess.run(a,input=inp,check=True,capture_output=True,text=True).stdout.strip()
def tip():
    """The newest commit on the audio branch. Two recorders share a checkout, so each uses its own name for it."""
    mine=f'refs/recorder/{os.getpid()}'
    for n in range(8):
        try:
            if not sh('git','ls-remote','origin','refs/heads/audio'): return None      # really not there yet
            sh('git','fetch','-q','--depth','1','--filter=blob:none','--no-write-fetch-head','origin',f'+refs/heads/audio:{mine}'); return sh('git','rev-parse',mine)
        except subprocess.CalledProcessError as e: print('fetch failed, trying again:',(e.stderr or '')[-200:],flush=True); time.sleep(random.uniform(2,8))
    raise SystemExit('could not read the audio branch')                                  # never guess that nothing is done
def done():
    t=tip(); return set(x[:-4] for x in sh('git','ls-tree','-r','--name-only',t).split() if x.endswith('.mp3')) if t else set()
def publish(files):
    """Add files to the audio branch without checking it out, so many recorders can share it."""
    env={**os.environ,'GIT_INDEX_FILE':f'/tmp/idx{os.getpid()}'}
    blobs=[(sh('git','hash-object','-w','audio/'+f),f) for f in files]
    for n in range(40):
        t=tip()
        if os.path.exists(env['GIT_INDEX_FILE']): os.remove(env['GIT_INDEX_FILE'])
        if t: subprocess.run(['git','read-tree',t],check=True,env=env)
        subprocess.run(['git','update-index','--add','--index-info'],input=''.join(f'100644 {b}\t{f}\n' for b,f in blobs),text=True,check=True,env=env)
        tree=subprocess.run(['git','write-tree','--missing-ok'],check=True,env=env,capture_output=True,text=True).stdout.strip()
        c=sh('git','commit-tree',tree,*(['-p',t] if t else []),'-m',f'Add {len(files)//2} recorded chapters')
        r=subprocess.run(['git','push','-q','origin',f'{c}:refs/heads/audio'],capture_output=True,text=True)
        if r.returncode==0: return print('saved',len(files)//2,flush=True)
        time.sleep(random.uniform(1,6+n))
    raise SystemExit('could not save: '+r.stderr)
def order():
    """Chapters in the order the one-year plan first needs them, each in every voice."""
    m=json.loads(re.search(r'const MCH=(.*);',open(os.path.join(SRC,'..','data.js')).read())[1]); seen=[]; s=set()
    for d in m:
        for t in d:
            for x in t:
                if (x[0],x[1]) not in s: s.add((x[0],x[1])); seen.append((x[0],x[1]))
    return [(v,b,c) for b,c in seen for v in VOICES]
if __name__=='__main__':
    shard,shards,mins=map(int,sys.argv[1:4]); t0=time.time(); have=done(); todo=[x for x in order() if '%s/%d/%d'%x not in have][shard::shards]   # share out only what is left
    print('finished already',len(have),'| to record',len(todo),flush=True)
    o=ort.SessionOptions(); o.intra_op_num_threads=int(os.environ.get('THREADS','2')); o.inter_op_num_threads=1
    k=Kokoro.from_session(ort.InferenceSession(f'{MODEL}/kokoro-v1.0.onnx',o,providers=['CPUExecutionProvider']),f'{MODEL}/voices-v1.0.bin')
    new=[]; last=time.time(); bad=0
    for v,b,c in todo:
        if time.time()-t0>mins*60: break
        try: s=chapter(k,v,b,c,'audio'); print(v,NAMES[b],c,f'{s:.0f}s',flush=True); new+=[f'{v}/{b}/{c}.mp3',f'{v}/{b}/{c}.json']
        except Exception as e: bad+=1; print('FAILED',v,NAMES[b],c,repr(e),flush=True)
        if new and time.time()-last>900: publish(new); new=[]; last=time.time()
    if new: publish(new)
    if bad: raise SystemExit(f'{bad} chapters failed')
