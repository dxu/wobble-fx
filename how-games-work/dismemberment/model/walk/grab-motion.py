# Gets the zombie walk out of the 100STYLE archive without downloading all of it: python grab-motion.py URL_OF_THE_ZIP
import urllib.request, zipfile, io, sys
U=sys.argv[1]; H={}; got=0
def rng(a,b):
    global got; d=urllib.request.urlopen(urllib.request.Request(U,headers={**H,'Range':f'bytes={a}-{b}'}),timeout=25); r=d.read(); got+=len(r); return r,d
r,d=rng(0,0); size=int(d.headers['Content-Range'].split('/')[1]); print('size',size)
class R(io.RawIOBase):
    def __init__(s): s.p=0; s.c={}
    def seekable(s): return True
    def readable(s): return True
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else size+o; return s.p
    def tell(s): return s.p
    def read(s,n=-1):
        n=size-s.p if n<0 else min(n,size-s.p); out=b''; B=1<<17
        while n>0:
            k=s.p//B
            if k not in s.c: s.c[k]=rng(k*B,min(size,(k+1)*B)-1)[0]
            q=s.c[k][s.p-k*B:][:n]; out+=q; s.p+=len(q); n-=len(q)
        return out
z=zipfile.ZipFile(R()); L=z.infolist(); print(len(L),'entries; read KB',got//1024)
import os
want=[i for i in L if i.filename.endswith('/Zombie/Zombie_FW.bvh') and not i.filename.startswith('__MACOSX')]; os.makedirs('clips',exist_ok=True)
for i in want:
    p='clips/'+os.path.basename(i.filename)
    if not os.path.exists(p): open(p,'wb').write(z.read(i))
    print(p,round(i.file_size/1e6,1),'MB')
print('downloaded MB',round(got/1e6,1))
