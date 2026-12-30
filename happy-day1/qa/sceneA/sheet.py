# 把几张截图拼成一张方便一起看：python3 sheet.py 输出 图1 图2 …
import sys
from PIL import Image
ims=[Image.open(f).convert('RGB') for f in sys.argv[2:]]; w=390
ims=[i.resize((w,int(i.height*w/i.width))) for i in ims]
W=Image.new('RGB',((w+10)*len(ims),ims[0].height),(90,90,90))
for k,i in enumerate(ims): W.paste(i,(k*(w+10),0))
W.save(sys.argv[1])
