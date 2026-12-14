# Desenha o ícone do EstudaAí (livro aberto + check) em assets/
import os
from PIL import Image, ImageDraw
S = 1024
AZUL = (31, 58, 95, 255)
def icone(fundo=True):
    im = Image.new('RGBA', (S, S), AZUL if fundo else (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = S // 2
    d.polygon([(c, 330), (c - 250, 280), (c - 250, 640), (c, 690)], fill=(255, 255, 255, 255))
    d.polygon([(c, 330), (c + 250, 280), (c + 250, 640), (c, 690)], fill=(228, 235, 243, 255))
    for i in range(4):
        y = 370 + i * 60
        d.line([(c - 200, y - 20), (c - 50, y + 15)], fill=(45, 90, 140, 255), width=16)
    d.ellipse([c + 90, 520, c + 330, 760], fill=(30, 142, 90, 255))
    d.line([(c + 150, 640), (c + 195, 690), (c + 275, 590)], fill=(255, 255, 255, 255), width=30, joint='curve')
    return im
os.makedirs('assets', exist_ok=True)
icone().save('assets/icon-only.png')
icone(False).save('assets/icon-foreground.png')
Image.new('RGBA', (S, S), AZUL).save('assets/icon-background.png')
pequeno = icone(False).resize((800, 800))
sp = Image.new('RGBA', (2732, 2732), AZUL)
sp.paste(pequeno, (966, 966), pequeno)
sp.save('assets/splash.png')
sp.save('assets/splash-dark.png')
