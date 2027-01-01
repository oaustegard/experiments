import json
json.dump([dict(name="bwv614",piece="bwv614"),dict(name="bwv615",piece="bwv615")],open("/home/user/experiments/all-the-stops/run/sound/pieces.json","w"))
ev=[[.2,"on",1,k] for k in (55,62,67,71)]+[[1,"stop","hw-princ8",True],[1.7,"stop","hw-rohr8",False],[2.4,"stop","hw-mix",True],[3,"stop","hw-mix",False],[3.6,"stop","ow-princ4",True],[3.6,"stop","couple",True],[4.2,"stop","couple",False]]+[[5,"off",1,k] for k in (55,62,67,71)]
flute=[[.2+i*.25,"on",2,60+2*i] for i in range(12)]+[[.2+i*.25+.2,"off",2,60+2*i] for i in range(12)]
json.dump([dict(name="clicks",seconds=5.5,tap="dry",stops=["hw-rohr8"],events=ev),dict(name="flute_dry",seconds=4,tap="dry",stops=["ow-ged8"],events=flute),
 dict(name="flute_wet",seconds=7,stops=["ow-ged8"],events=flute),
 dict(name="fl441",seconds=4,rate=44100,tap="dry",stops=["ow-ged8"],events=flute)],open("/home/user/experiments/all-the-stops/run/sound/clicks.json","w"))
