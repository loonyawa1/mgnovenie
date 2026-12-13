// настройки расчёта по местам: солнце сцены, солнце на снимке, растяжение высот, что растёт и лежит
export const C={
 bai:{N:4096,az:262,hr:[-3,15],s2:[163,34],ys:1.3,ero:1,kind:'steppe',maxH:2300,view:[600,600,3.0]},
 ter:{N:4096,az:250,hr:[-3,24],s2:[175,20],ys:1.6,ero:.8,kind:'tundra',maxH:420,far:['terf'],view:[300,500,2.6]},
 terf:{N:2048,az:250,hr:[-3,24],s2:[175,20],ys:1.6,ero:0,kind:'tundra',maxH:500,view:[300,600,1.3]},
 altn:{haze:[150,240,112],N:2048,az:128,hr:[-3,27],s2:[159,48],ys:1.3,ero:.3,kind:'steppe',maxH:4600,far:['alt','altf'],view:[0,0,2]},
 alt:{haze:[150,240,112],N:4096,az:128,hr:[-3,27],s2:[159,48],ys:1.3,ero:1,kind:'alpine',maxH:4600,far:['altf'],view:[1000,600,2.6]},
 altf:{haze:[150,240,112],N:1024,az:128,hr:[-3,27],s2:[159,48],ys:1.3,ero:0,kind:'alpine',maxH:4600,view:[100,100,.8]},
 gey:{haze:[54,90,11],N:4096,az:278,hr:[-3,38],s2:[168,40],ys:1.25,ero:.55,kind:'green',maxH:1900,far:['geym','geyf2'],view:[1400,1500,1.2]},
 geym:{haze:[54,90,11],N:2048,az:278,hr:[-3,38],s2:[168,40],ys:1.25,ero:.7,kind:'green',maxH:2600,far:['geyf2'],view:[400,500,1.2]},
 geyf2:{haze:[54,90,11],N:1024,az:278,hr:[-3,38],s2:[168,40],ys:1.25,ero:0,kind:'green',maxH:4600,view:[0,0,1]}
};
