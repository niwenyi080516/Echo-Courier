// 夜班密件 • compact hand-authored dispatch maps. a/A = I, b/B = II.
export const nightLevels=[
 {name:'末班交接',subtitle:'借用一个只亮一拍的信号。',hint:'先录一段走到 Ⅰ 号踏钮的路线。封带后，等回声踩住它，再从南侧穿闸；红框是邮车下一格。',night:true,
 grid:['#########','#a..S...#','####.####','#*..A..E#','#..#.#..#','#########'],
 carts:[[[6,3],[6,4],[7,4],[6,4]]], tape:'LLL', play:'WWDDWWLLLRRRRRR', par:18},
 {name:'双联电报',subtitle:'一段录音，同时给两道闸送电。',hint:'在上层先踩 Ⅰ，再踩 Ⅱ，录入同一条带。下层的出口在右，第一枚星钥却在左。',night:true,
 grid:['###########','#a.S...b..#','###.#######','#*.A..B.*E#','###########'],
 carts:[], tape:'LLRRRRRR', play:'WDDWWWWWLLRRWWWRRRRRR', par:29},
 {name:'岔道会车',subtitle:'两班邮车借用同一个路口。',hint:'右侧没有贯通的直道；留意邮车下一站。先让回声在 Ⅰ、Ⅱ 两个踏钮之间循环。',night:true,
 grid:['###########','#a...b#####','###.#######','#*.S.A....#','########.*#','#...E.B...#','###########'],
 carts:[[[7,3],[8,3],[9,3],[9,4],[9,3],[8,3]],[[7,5],[8,5],[9,5],[8,5]]],tape:'UULLWRRRR', play:'LLRRRRWWWWWRRRDRLDLLLL', par:31},
 {name:'错印退件',subtitle:'出去的闸和回来的闸不是同一扇。',hint:'中间是调度间。Ⅰ 管左道和南梯，Ⅱ 管右道与地下分拣线；每次进入支廊前，先找一格能等下一班信号的空地。',night:true,
 grid:['###########','###a...b###','#####.#####','#*.A.S.B.*#','##.##A#..##','###*.B..E##','###########'],
 carts:[[[7,5],[8,5],[7,5],[6,5]],[[2,3],[2,4],[2,4],[2,3]]],tape:'UULLRRRR', play:'WWWLLWWWWLLWRRRRRRWRRLDLDLLWWWWWLLRRWWWRRURD', par:52},
 {name:'午夜总局',subtitle:'三份散件，一条反复调度的录音。',hint:'东侧星钥要穿过两道相邻的异号闸。可以在已经通过的闸格上等另一盏灯；优先找能避开邮车的停步点。',night:true,
 grid:['#############','#a....b######','###.#########','#*.S.AB...*.#','#.#####.#.#.#','#..B.*#A#...#','####..A..E###','#############'],
 carts:[[[8,3],[9,3],[10,3],[9,3]],[[5,5],[5,6],[4,6],[4,5]],[[8,6],[9,6],[9,5],[9,6]]],tape:'UULLWWWRRRRR', play:'WWWWWWWLLDDRRWWRRDRRUWUURRDURRWDDLLD', par:48},
];
