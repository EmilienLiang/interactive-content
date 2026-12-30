# 把几张截图拼成一排，方便一起看：python sheet.py 输出.png 图1 图2 …
import sys
from PIL import Image
ims=[Image.open(f).convert('RGB') for f in sys.argv[2:]]; H=1000
ims=[m.resize((round(m.width*H/m.height),H),Image.LANCZOS) for m in ims]
w=Image.new('RGB',(sum(m.width+10 for m in ims)-10,H),'#e020c0'); x=0
for m in ims: w.paste(m,(x,0)); x+=m.width+10
w.save(sys.argv[1])
