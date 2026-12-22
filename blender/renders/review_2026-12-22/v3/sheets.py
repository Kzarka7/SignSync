import imageio_ffmpeg as ff,sys,os
from PIL import Image
os.chdir(os.path.dirname(__file__)+'/final')
for name in sys.argv[1:]:
 stream=ff.read_frames(name+'_review.mp4')
 meta=next(stream);print(meta['size'],meta['fps'])
 w,h=meta['size'];w//=2
 sheet=Image.new('RGB',(1200,2600))
 for n,buf in enumerate(stream):
  im=Image.frombytes('RGB',(w*2,h),buf)
  for j in range(2):
   x=int(w*(.5+j-(-.09 if j else 0)))
   tile=im.crop((x-h//2,0,x+h//2,h)).resize((100,100))
   sheet.paste(tile,(200*(n%6)+100*j,100*(n//6)))
 print(name,n+1)
 sheet.crop((0,0,1200,100*(n//6+1))).resize((768,64*(n//6+1))).save(name+'.jpg',quality=91)


