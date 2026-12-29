import sys,json,subprocess,glob,numpy as np,os
i=sys.argv[1]; D=os.path.dirname(os.path.abspath(__file__)); o=f'{D}/{i}'
r=subprocess.run(['python3','scripts/gpu_bridge.py','fetch',i,'--out',o],cwd=os.path.expanduser(os.environ.get('HUB','~/claude-workspace')),capture_output=True,text=True)
print(r.stdout[-1500:],r.stderr[-800:])
fs=sorted(glob.glob(o+'/f*.npy'),key=lambda p:int(os.path.basename(p)[1:-4]))
for p in fs: open(p[:-4]+'.jpg','wb').write(np.load(p).tobytes())
if fs:
    n=len(fs); cols=int(sys.argv[2]) if len(sys.argv)>2 else 2
    subprocess.run(['montage',*[p[:-4]+'.jpg' for p in fs],'-tile',f'{cols}x','-geometry',f'{1920//cols}x+4+4',o+'/sheet.jpg'])
