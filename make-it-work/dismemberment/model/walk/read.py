# Reads a motion file (.bvh): the turn and the place of every joint in every frame
import numpy as np, re
def load(p):
    L=open(p,encoding='latin1').read().replace('\r','').split('\n'); names=[];par=[];off=[];st=[];i=0
    while not L[i].startswith('MOTION'):
        t=L[i].split()
        if t and t[0] in('ROOT','JOINT','End'): names.append(t[1] if t[0]!='End' else names[st[-1]]+'_end'); par.append(st[-1] if st else -1); cur=len(names)-1
        elif t and t[0]=='{': st.append(cur)
        elif t and t[0]=='}': st.pop()
        elif t and t[0]=='OFFSET': off.append([float(a) for a in t[1:4]])
        i+=1
    M=np.array([[float(a) for a in l.split()] for l in L[i+3:] if l.strip()]); return names,np.array(par),np.array(off),M
def mul(a,b): x,y,z,w=np.moveaxis(a,-1,0); X,Y,Z,W=np.moveaxis(b,-1,0); return np.stack([w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z],-1)
def rot(q,v): u=q[...,:3]; w=q[...,3:]; t=2*np.cross(u,v); return v+w*t+np.cross(u,t)
def ax(a,k): q=np.zeros(a.shape+(4,)); q[...,k]=np.sin(a/2); q[...,3]=np.cos(a/2); return q
def solve(p):
    n,par,off,M=load(p); F=len(M); Q=np.zeros((F,len(n),4)); Q[...,3]=1; P=np.zeros((F,len(n),3)); c=3
    for j,a in enumerate(n):
        l=np.zeros((F,4)); l[:,3]=1
        if not a.endswith('_end'): r=np.radians(M[:,c:c+3]); c+=3; l=mul(mul(ax(r[:,0],1),ax(r[:,1],0)),ax(r[:,2],2))
        if par[j]<0: Q[:,j]=l; P[:,j]=M[:,:3]
        else: Q[:,j]=mul(Q[:,par[j]],l); P[:,j]=P[:,par[j]]+rot(Q[:,par[j]],off[j][None].repeat(F,0))
    return n,par,Q,P/100
