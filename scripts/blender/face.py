# Step 2 of the models, between dump_bodies.py and build_store.py: python face.py
# Puts a portrait on a MakeHuman head: the mesh takes the portrait's proportions, the skin picture takes its skin.
# Landmarks: x and depth below the crown in cm on the "normal" body, against pixels in the portrait at 600 px (the files are 1200).
import numpy as np,cv2,sys,os,shutil
HERE=os.path.dirname(os.path.abspath(__file__))
V3=os.path.expanduser('~/Downloads/glb-models/v3/');SRC=V3+'bodies-plain/';OUT=V3+'bodies/' # the plain heads are kept, so running it again starts from them
if not os.path.isdir(SRC):shutil.copytree(OUT,SRC)
def lr(x,z,l,r):return [((-x,z),l),((x,z),r)]
M={'male':[*lr(3.15,10.95,(240,329),(380,323)),*lr(4.3,10.95,(204,323),(417,322)),*lr(1.95,11.1,(274,336),(348,333)),*lr(3.1,10.45,(240,316),(381,311)),*lr(3.1,11.3,(240,341),(381,336)),
 *lr(1.75,14.8,(272,418),(358,414)),((0,15.5),(317,440)),((0,11),(309,330)),*lr(2.4,17.9,(256,484),(378,478)),((0,17.9),(318,483)),((0,17.0),(316,468)),((0,19.15),(318,511)),((0,22.5),(312,592)),
 *lr(6.0,17.9,(171,482),(456,476)),*lr(6.95,15.5,(163,424),(458,417)),*lr(4.9,20.5,(212,550),(412,545)),*lr(8.9,11.3,(113,322),(502,316)),*lr(7.8,15.5,(160,428),(465,414)),*lr(7.6,9,(153,285),(457,279)),((0,0),(302,45)),*lr(6.7,4,(134,160),(468,155))],
'female':[*lr(3.0,11.65,(210,360),(371,355)),*lr(4.5,11.6,(170,362),(408,358)),*lr(1.6,11.9,(249,372),(331,368)),*lr(3,11.1,(212,343),(370,339)),*lr(3,12.2,(210,376),(371,371)),
 *lr(1.35,15.1,(252,470),(331,466)),((0,15.6),(291,484)),((0,11.5),(291,360)),*lr(2.15,17.65,(236,532),(355,528)),((0,17.75),(297,532)),((0,16.9),(296,512)),((0,19.0),(298,560)),((0,21.5),(301,624)),
 *lr(5.75,17.65,(163,528),(456,522)),*lr(6.7,15.5,(143,462),(463,456)),*lr(4.4,19.8,(200,588),(418,583)),*lr(8.4,11.5,(110,352),(480,346)),*lr(7.7,16.2,(130,468),(478,460)),*lr(7.4,9.5,(122,300),(463,296)),((0,0),(293,58)),*lr(6.6,5,(130,185),(455,180))]}
# the part of the portrait that is bare face: no hair, no ears, no backdrop
FACE={'male':[(212,216),(262,198),(330,192),(400,200),(430,218),(440,262),(446,300),(452,345),(450,420),(446,470),(430,512),(398,548),(355,578),(312,586),(268,574),(226,543),(192,505),(178,460),(170,410),(166,350),(164,300),(172,262),(180,235)],
'female':[(200,232),(235,212),(290,206),(345,210),(376,228),(388,262),(398,300),(416,332),(428,380),(430,440),(424,490),(408,540),(395,580),(370,596),(232,596),(205,578),(175,535),(158,490),(150,440),(152,390),(160,335),(172,295),(180,255)]}
def tps(A,B,soft):
    A,B=np.float64(A),np.float64(B);n=len(A);m=A.mean(0);s=A.std();A=(A-m)/s;U=lambda r2:np.where(r2>0,r2*np.log(r2+1e-12),0)
    K=U(((A[:,None]-A[None])**2).sum(-1))+np.eye(n)*soft;P=np.c_[np.ones(n),A];q=P.shape[1];W=np.linalg.solve(np.block([[K,P],[P.T,np.zeros((q,q))]]),np.r_[B,np.zeros((q,B.shape[1]))])
    def f(X):
        X=(np.float64(X)-m)/s;return np.c_[U(((X[:,None]-A[None])**2).sum(-1)),np.ones(len(X)),X]@W
    return f
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def main(sex):
    b=dict(np.load(SRC+sex+'-normal.npz'));P=b['base'];ok=b['skin'][b['faces']].all(1);F,UV=b['faces'][ok],b['uv'][ok];used=np.unique(F);top=P[used][:,2].max()
    pts=np.array([m for m,_ in M[sex]],float);pho=np.array([p for _,p in M[sex]],float);xz=np.c_[pts[:,0]/100,top-pts[:,1]/100]
    # straighten the portrait (eyes level, nose line on x = 0), to metres on the scale of the eyes, and even out left and right
    e=pho[0],pho[1];ang=np.arctan2(e[1][1]-e[0][1],e[1][0]-e[0][0]);R=np.array([[np.cos(ang),np.sin(ang)],[-np.sin(ang),np.cos(ang)]]);q=(pho-(e[0]+e[1])/2)@R.T;k=(xz[1,0]-xz[0,0])/(q[1,0]-q[0,0]);q=np.c_[q[:,0]*k,xz[0,1]-q[:,1]*k]
    t=q.copy();i=0
    while i<len(pts):
        if pts[i,0]==0:t[i,0]=0;i+=1
        else:w=(q[i+1,0]-q[i,0])/2;z=(q[i,1]+q[i+1,1])/2;t[i]=-w,z;t[i+1]=w,z;i+=2
    d=t-xz;print(sex,'moves mm',np.round(np.abs(d).max(0)*1000,1),np.round(np.abs(d).mean(0)*1000,1))
    front=used[P[used][:,1]<P[used][P[used][:,2]>top-.2][:,1].mean()+.03];near=np.array([front[np.argmin(((P[front][:,[0,2]]-p)**2).sum(1))] for p in xz])
    to_photo=tps(xz,pho,.002)
    for f in sorted(os.listdir(SRC)):
        if not f.startswith(sex):continue
        c=dict(np.load(SRC+f))
        for s in('base','heavy','thin'):
            V=c[s].copy();A=V[near][:,[0,2]]+(xz-P[near][:,[0,2]]);g=tps(A,d,.01);chin=V[near[[j for j in range(len(pts)) if pts[j,0]==0 and pts[j,1]>20][0]],2]
            hot=np.nonzero(V[:,2]>chin-.05)[0];w=ss(chin-.045,chin+.01,V[hot,2])*(np.abs(V[hot,0])<.16);V[hot[:,None],[0,2]]+=g(V[hot][:,[0,2]])*w[:,None];c[s]=V.astype(c[s].dtype)
        np.savez(OUT+f,**c)
    # skin: every pixel of the skin picture asks where it sits on the head, then where that is in the portrait
    N=3072;tex=cv2.resize(cv2.imread(f'{HERE}/faces/skin-{sex}-plain.webp'),(N,N),interpolation=cv2.INTER_CUBIC).astype(np.float32);tri=np.r_[F[:,[0,1,2]],F[:,[0,2,3]]];tuv=np.r_[UV[:,[0,1,2]],UV[:,[0,2,3]]]
    head=P[tri][:,:,2].min(1)>top-.27;tri,tuv=tri[head],tuv[head];nor=np.zeros_like(P,dtype=float);fn=np.cross(P[tri[:,1]]-P[tri[:,0]],P[tri[:,2]]-P[tri[:,0]]);[np.add.at(nor,tri[:,j],fn) for j in range(3)];nor/=np.linalg.norm(nor,axis=1,keepdims=True)+1e-12
    if nor[near[0]][1]>0:nor=-nor
    ph=to_photo(P[:,[0,2]]);at=np.zeros((N,N,4),np.float32);have=np.zeros((N,N),bool);val=np.c_[ph,-nor[:,1],P[:,1]]
    for a,u in zip(tri,tuv):
        x,y=u[:,0]*N,(1-u[:,1])*N;ar=(x[1]-x[0])*(y[2]-y[0])-(y[1]-y[0])*(x[2]-x[0])
        if abs(ar)<1e-6:continue
        X,Y=np.meshgrid(np.arange(int(x.min())-1,int(x.max())+3),np.arange(int(y.min())-1,int(y.max())+3));w1=((X+.5-x[0])*(y[2]-y[0])-(Y+.5-y[0])*(x[2]-x[0]))/ar;w2=((x[1]-x[0])*(Y+.5-y[0])-(y[1]-y[0])*(X+.5-x[0]))/ar;w0=1-w1-w2;k=(np.minimum(np.minimum(w0,w1),w2)>-.12)&(X>=0)&(Y>=0)&(X<N)&(Y<N)
        k&=~(have[np.clip(Y,0,N-1),np.clip(X,0,N-1)]&(np.minimum(np.minimum(w0,w1),w2)<0));at[Y[k],X[k]]=(w0[...,None]*val[a[0]]+w1[...,None]*val[a[1]]+w2[...,None]*val[a[2]])[k];have[Y[k],X[k]]=True
    hi=cv2.imread(f'{HERE}/faces/{sex}.png')[...,:3];por=cv2.resize(hi,(600,600),interpolation=cv2.INTER_AREA);mk=np.zeros(por.shape[:2],np.uint8);cv2.fillPoly(mk,[np.array(FACE[sex])],255);mk[582:]=0;inner=cv2.erode(mk,np.ones((9,9)))
    big=cv2.resize(hi,(2400,2400),interpolation=cv2.INTER_LANCZOS4);big=cv2.addWeighted(big,1.3,cv2.GaussianBlur(big,(0,0),1.8),-.3,0)
    # tone of plain skin: cheeks and forehead, the middle of it
    lab=cv2.cvtColor(por,cv2.COLOR_BGR2LAB).astype(np.float32);skin=(inner>0)&(lab[...,0]>np.percentile(lab[...,0][inner>0],35));tone=np.median(por[skin],0)
    m=at[...,:2].astype(np.float32);wt=cv2.remap(cv2.GaussianBlur(mk,(0,0),7).astype(np.float32)/255,m[...,0],m[...,1],cv2.INTER_LINEAR,borderValue=0);wt=ss(.35,.95,wt)*ss(.12,.5,at[...,2])*have
    pic=cv2.remap(big,m[...,0]*4,m[...,1]*4,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    # half of the studio light in the portrait is taken out: the shop has its own
    lum=cv2.cvtColor(por,cv2.COLOR_BGR2GRAY).astype(np.float32);sk=(cv2.erode(mk,np.ones((5,5)))>0)&(lum>70);l=cv2.GaussianBlur(lum*sk,(0,0),26)/(cv2.GaussianBlur(sk.astype(np.float32),(0,0),26)+1e-3);l=np.where(mk>0,l,np.median(l[sk]));gain=(np.median(l[sk])/np.clip(l,40,255))**.6
    pic*=cv2.remap(cv2.GaussianBlur(gain,(0,0),4).astype(np.float32),m[...,0],m[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)[...,None]
    old=np.median(tex[(wt>.9)&(tex.sum(2)>330)],0);body=tex*(tone/old);print('tone',tone,'was',old)
    # the seam: whatever the portrait's edge is off from the skin around it is taken out there, less and less towards the middle of the face
    m8=lambda a:cv2.resize(a.astype(np.float32),(512,512),interpolation=cv2.INTER_AREA);bs,ps,ws=m8(body),m8(pic),m8(wt);good=(ws>.02)&(ws<.75)&(ps.mean(2)>78)&(ps[...,2]<1.75*ps[...,1])&(bs[...,2]<1.75*bs[...,1]);D=np.log((bs+4)/(ps+4))*good[...,None];acc=np.zeros_like(D);tot=np.zeros(D.shape[:2],np.float32)
    for g,a in((5,1.),(12,.08),(30,.004)):acc+=a*cv2.GaussianBlur(D,(0,0),g);tot+=a*cv2.GaussianBlur(good.astype(np.float32),(0,0),g)
    D=acc/(tot[...,None]+1e-6);D=np.clip(cv2.GaussianBlur(D,(0,0),4),-.4,.5);far=lambda m,r:np.exp(-(cv2.distanceTransform(m.astype(np.uint8),cv2.DIST_L2,5)/r)**1.4)[...,None];up=lambda a:cv2.resize(cv2.GaussianBlur(a,(0,0),2),(N,N),interpolation=cv2.INTER_CUBIC)
    pic=(pic+4)*np.exp(up(D*.55*far(ws>.4,8)))-4;body=(body+4)*np.exp(up(-D*.45*far((ws<=.4),14)))-4
    o=body*(1-wt[...,None])+pic*wt[...,None];cv2.imwrite(f'{HERE}/../../public/looks/skin-{sex}.webp',o.clip(0,255).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,92])
for s in sys.argv[1:] or('male','female'):main(s)
