from ksim import *
import ksim
def run(H,moves,gd):
    def fight2(**k):
        return ksim.fight(H=H,moves=moves,**k)
    out=[]
    for name,kw in [('fire2 none',dict(el='fire',stage=2)),('fire2 scarf+band',dict(el='fire',stage=2,scarf=1,bandana=1)),('fire2 all',dict(el='fire',stage=2,scarf=1,bandana=1,hearty=1,cookie=1,spoon=1)),
      ('spark2 none',dict(el='spark',stage=2)),('spark2 s+b',dict(el='spark',stage=2,scarf=1,bandana=1)),('spark3 none',dict(el='spark',stage=3)),('plant3 none',dict(el='plant',stage=3)),('lava3 none',dict(el='lava',stage=3)),
      ('fire2 p.65',dict(el='fire',stage=2,p=.65)),('fire2 p.65 all',dict(el='fire',stage=2,p=.65,scarf=1,bandana=1,hearty=1,cookie=1,spoon=1)),('fire2 try3',dict(el='fire',stage=2,tries=2)),('fire2 try4',dict(el='fire',stage=2,tries=3))]:
        r=[fight2(**kw) for _ in range(3000)]
        out.append(f"{name}:{round(100*sum(x[0] for x in r)/3000)}%/{sum(x[1] for x in r)/3000:.0f}")
    print(H,moves,' | '.join(out))
run(50,((4,),(5,),(6,),(0,)),5)
run(54,((4,),(5,),(6,),(0,)),5)
run(50,((5,),(5,),(6,),(0,)),5)
run(56,((4,),(5,),(5,),(0,)),5)
