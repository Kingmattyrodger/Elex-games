import random, itertools
MOV = {'atk1':('atk',2,4),'atk2':('atk',2,5),'sh':('sup','shield'),'bo':('sup','boost'),'he':('heal',2,5),'sp':('special',5,9)}
def deck(luck=0): return ['atk1']*3+['atk2']+['sh']*2+['bo']*2+['he']*2 + ['bo']*0
BEATS={'water':['fire','lava'],'fire':['plant','ice'],'plant':['rock','water'],'rock':['spark'],'spark':['water'],'lava':['plant']}
def fight(el='fire',stage=2,scarf=0,bandana=0,hearty=0,cookie=0,spoon=0,p=.8,H=40,moves=((4,),(3,),(5,),(0,)),grab=3,tries=0,enr=0.5):
    me=20+4*(stage-1)+3*scarf+5*hearty+min(9,3*tries); stars=bandana+2*cookie
    foe=H; sh=0; boost=0; d=deck(); random.shuffle(d); hand=[d.pop() for _ in range(5)]; ft=0; turns=0; sp=spoon
    while True:
        turns+=1
        # pick
        if 'sp' in hand: i=hand.index('sp')
        elif me<=8 and 'he' in hand: i=hand.index('he')
        elif any(c in ('atk1','atk2') for c in hand): i=[k for k,c in enumerate(hand) if c in('atk1','atk2')][0]
        elif 'bo' in hand: i=hand.index('bo')
        elif 'sh' in hand: i=hand.index('sh')
        else: i=0
        c=hand.pop(i); m=MOV[c]; ok=random.random()<p
        if ok and stars<5: stars+=1
        if m[0]=='special': stars=0
        if m[0] in('atk','special'):
            dmg=(m[2] if ok else m[1])+(stage-1)+boost; boost=0
            if 'water' in BEATS.get(el,[]): dmg+=2
            elif el in BEATS['water']: dmg=max(1,dmg-1)
            foe-=dmg
        elif m[1]=='shield': sh=99 if ok else 2
        elif m[1]=='boost': boost=4 if ok else 1
        else: me=min(me+ (m[2] if ok else m[1]), 999)
        if not d: d=deck(); random.shuffle(d)
        hand.append('sp' if stars>=5 and 'sp' not in hand else d.pop())
        if foe<=0: return True,turns
        ft+=1
        if grab and ft%grab==0:
            if random.random()<p: foe-=3
            else:
                dm=4; b=min(dm,sh); sh=0 if sh>=99 else max(0,sh-dm); me-=dm-b
            if foe<=0: return True,turns
        else:
            mv=random.choice(moves)[0]
            if foe<=H*enr: mv=mv+1 if mv else 0
            if sp and mv>=4: sp=0; mv=0
            b=min(mv,sh); sh=0 if sh>=99 else max(0,sh-mv); me-=mv-b
        if me<=0: return False,turns
def rate(n=4000,**k):
    r=[fight(**k) for _ in range(n)]; w=sum(x[0] for x in r)/n; t=sum(x[1] for x in r)/n; return round(w*100),round(t,1)
import sys
H=int(sys.argv[1]) if len(sys.argv)>1 else 40
for name,kw in [('fire s2 none',dict(el='fire',stage=2)),('lava s3 none',dict(el='lava',stage=3)),('spark s2 none',dict(el='spark',stage=2)),('spark s3 none',dict(el='spark',stage=3)),('plant s3 none',dict(el='plant',stage=3)),
 ('fire s2 scarf+band',dict(el='fire',stage=2,scarf=1,bandana=1)),('fire s2 all',dict(el='fire',stage=2,scarf=1,bandana=1,hearty=1,cookie=1,spoon=1)),
 ('spark s2 scarf+band',dict(el='spark',stage=2,scarf=1,bandana=1)),('spark s2 all',dict(el='spark',stage=2,scarf=1,bandana=1,hearty=1,cookie=1,spoon=1)),
 ('fire s2 none p.65',dict(el='fire',stage=2,p=.65)),('fire s2 none try2',dict(el='fire',stage=2,tries=1)),('fire s2 none try3',dict(el='fire',stage=2,tries=2)),('spark s2 none p.65',dict(el='spark',stage=2,p=.65))]:
    print(f"{name:22s}", rate(H=H,**kw))
