# Joins the straightest stretches of the recording into one loop: python loop.py, next to clips/. Writes walk-motion.bin and walk-motion.json.
import numpy as np, json; from read import *
n,par,Q,P=solve('clips/Zombie_FW.bvh'); Q=Q[413:10051]; P=P[413:10051]; keep=[i for i,a in enumerate(n) if not a.endswith('_end')]; I=lambda a:n.index(a); h=P[:,0]
Y=lambda a: np.stack([0*a,np.sin(a/2),0*a,np.cos(a/2)],-1); W=250; cand=[]
fw=rot(Q[:,0],np.array([0,0,1.])[None].repeat(len(Q),0)); yaw=np.unwrap(np.arctan2(fw[:,0],fw[:,2])); ys=np.convolve(np.pad(yaw,60,'edge'),np.ones(121)/121,'valid')
for s in range(0,len(Q)-W,10):
    d=h[s+W]-h[s]; L=np.hypot(d[0],d[2]); path=np.linalg.norm(np.diff(h[s:s+W:10][:,[0,2]],axis=0),axis=1).sum(); cand.append((np.ptp(ys[s:s+W])+ (path-L)*2,s,L/W*60))
cand.sort(); pick=[]
for c in cand:
    if all(abs(c[1]-p[1])>W+20 for p in pick): pick.append(c)
    if len(pick)==6: break
print([(round(float(a),2),s,round(float(v),2)) for a,s,v in pick]); segs=[]
for _,s,_ in pick:
    d=h[s+W]-h[s]; a=np.arctan2(d[0],d[2]); r=Y(np.array([-a])); q=mul(r.repeat(W,0)[:,None].repeat(len(n),1),Q[s:s+W]); p=rot(r.repeat(W,0)[:,None].repeat(len(n),1),P[s:s+W]); segs.append((q,p))
def feat(p): r=p-p[:,:1]*np.array([1,0,1]); v=np.gradient(r,axis=0)*8; return np.concatenate([r[:,keep].reshape(len(p),-1),v[:,keep].reshape(len(p),-1)],1)
Fe=[feat(p) for q,p in segs]; B=26; order=[0]; left=set(range(1,len(segs))); cuts=[]
def best(a,b): # leave a late, enter b early
    A=Fe[a][150:W-B]; C=Fe[b][4:95]; D=((A[:,None]-C[None])**2).sum(2); i=np.unravel_index(D.argmin(),D.shape); return float(D.min()),150+int(i[0]),4+int(i[1])
while left: c=min(((best(order[-1],b),b) for b in left)); order.append(c[1]); left.remove(c[1]); cuts.append(c[0])
cuts.append(best(order[-1],order[0])); print('order',order,'joins',[(round(d,2),i,j) for d,i,j in cuts])
qo=[];po=[];pos=np.zeros(3); start=cuts[-1][2]+B
for k,s in enumerate(order):
    q,p=segs[s]; end=cuts[k][1]; q2,p2=segs[order[(k+1)%len(order)]]; j=cuts[k][2]; v=np.diff(p[:,0],axis=0,append=p[-1:,0]); v[-1]=v[-2]; v2=np.diff(p2[:,0],axis=0,append=p2[-1:,0])
    for t in range(start,end+B):
        w=0 if t<end else (t-end+1)/(B+1); w=w*w*(3-2*w); qa=q[t]; y=p[t,0,1]; dv=v[t]
        if w>0: qb=q2[j+t-end]; sg=np.sign((qa*qb).sum(-1,keepdims=True)); qa=qa*(1-w)+qb*sg*w; qa/=np.linalg.norm(qa,axis=-1,keepdims=True); y=y*(1-w)+p2[j+t-end,0,1]*w; dv=dv*(1-w)+v2[j+t-end]*w
        qo.append(qa); po.append([pos[0],y,pos[2]]); pos=pos+np.array([dv[0],0,dv[2]])
    start=j+B
qo=np.array(qo); po=np.array(po); T=len(qo); po[:,0]-=np.linspace(0,1,T)*po[-1,0]; wob=np.convolve(np.pad(po[:,0],150,'wrap'),np.ones(301)/301,'valid'); po[:,0]-=wob; print('frames',T,'seconds',round(T/60,1),'travel',po[-1,2].round(2),'speed',round(po[-1,2]/T*60,3))
for a in range(1,T): s=np.sign((qo[a]*qo[a-1]).sum(-1,keepdims=True)); qo[a]*=np.where(s==0,1,s)
qi=qo[::2][:,keep]; pi=po[::2]; blob=np.round(qi*32767).astype('<i2').tobytes()+pi.astype('<f4').tobytes(); open('walk-motion.bin','wb').write(blob); json.dump(dict(names=[n[i] for i in keep],frames=len(qi),fps=30,travel=float(po[-1,2]*T/(T-1))),open('walk-motion.json','w')); print(len(blob),'bytes',len(qi))
