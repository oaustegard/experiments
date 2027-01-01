from PIL import Image
import numpy as np
from scipy.ndimage import label
for n in 'shade0 shade1 crest0 crest1 wing star'.split():
    a=np.array(Image.open(n+'.png'));m=a[...,3]>0;l,k=label(m,np.ones((3,3)));print(n,sorted(map(int,np.bincount(l.ravel())[1:]))[::-1][:5],'%.2f'%m.mean())
im=Image.new('RGB',(1700,1024))
im.paste(Image.open('shade0_gold.png'),(0,0));im.paste(Image.open('shade1_gold.png'),(0,512));im.paste(Image.open('crest0_gold.png').crop((480,120,800,420)).resize((640,600),3),(1040,0))
im.paste(Image.open('crest1_gold.png').resize((546,410),1),(1040,610));im.save('s5.png')
