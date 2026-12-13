var canvas=document.getElementById("serverFrames");
var ctx=canvas.getContext("2d");
enhanceContext(ctx);
var ctrans = new cxform(0,0,0,0,255,255,255,255);

var scalingGrids = {};
var boundRects = {};
function shape1(ctx,ctrans,frame,ratio,time){
    var pathData="M 3352 -205 Q 3360 -101 3288 -16 1653 52 17 13 L 14 10 Q -18 -82 13 -176 L 3352 -205";
    ctx.fillStyle=tocolor(ctrans.apply([115,115,115,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -290 -534 L 3049 -564 3352 -205 13 -176 -290 -534";
    ctx.fillStyle=tocolor(ctrans.apply([153,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 14 10 Q -164 -112 -271 -271 -317 -430 -290 -534 L 13 -176 Q -18 -82 14 10";
    ctx.fillStyle=tocolor(ctrans.apply([102,102,102,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3352 -205 Q 3360 -101 3288 -16 1653 52 17 13 L 14 10 Q -164 -112 -271 -271 -317 -430 -290 -534 L 3049 -564 3352 -205 13 -176 Q -18 -82 14 10 M 13 -176 L -290 -534";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1915 -188 L 1929 -165 1940 -139 1934 -113 2045 -119 2153 -123 2151 -129 Q 2148 -141 2151 -153 2149 -176 2177 -175 L 2186 -153 2179 -133 2178 -126 2250 -134 2393 -137 Q 2389 -156 2392 -170 2389 -179 2402 -178 L 2418 -162 2424 -144 2426 -137 2590 -134 2609 -133 2606 -134 Q 2609 -156 2617 -171 2613 -175 2617 -173 L 2618 -175 2624 -175 2638 -161 2643 -150 2633 -137 2628 -131 2796 -129 2796 -137 2792 -160 Q 2797 -177 2815 -174 2813 -174 2818 -164 L 2821 -156 2820 -130 3005 -130 Q 3006 -140 3017 -156 3030 -177 3036 -175 L 3041 -165 3036 -142 3031 -131 3191 -133 3197 -152 Q 3199 -174 3211 -170 L 3215 -147 Q 3211 -144 3209 -133 3207 -136 3208 -132 L 3280 -124 Q 3280 -118 3204 -110 L 3127 -104 3130 -98 3113 -70 3094 -55 2906 -45 2649 -52 2626 -54 2626 -51 2615 -39 2587 -29 Q 2585 -35 2583 -31 2586 -44 2597 -48 L 2607 -54 Q 2496 -60 2427 -53 L 2389 -52 Q 2377 -12 2353 -17 L 2345 -18 Q 2342 -17 2343 -22 2343 -33 2351 -37 2360 -48 2372 -49 L 2310 -48 2132 -42 2126 -34 2113 -21 2194 -24 2015 -12 1798 -9 Q 1628 0 1476 -2 L 1185 -3 1180 -4 1297 -8 Q 1295 -15 1310 -26 L 1322 -35 1090 -27 1079 -25 1084 -19 1089 -9 1079 -6 1070 -15 Q 1061 -24 1063 -24 L 1063 -26 817 -23 820 -15 Q 817 -12 828 -5 L 826 -3 817 0 805 -8 802 -17 802 -22 769 -22 625 -17 627 -15 633 -7 621 -5 614 -11 Q 610 -14 611 -18 L 370 -12 197 -18 152 -29 154 -35 238 -29 262 -27 256 -36 247 -57 Q 245 -67 249 -71 L 104 -85 81 -94 76 -97 77 -104 77 -105 87 -104 211 -91 339 -92 Q 339 -98 346 -106 L 356 -130 Q 351 -142 354 -148 352 -161 366 -160 L 366 -159 363 -153 Q 361 -152 369 -127 370 -104 373 -99 L 368 -92 584 -98 585 -100 591 -131 596 -167 Q 629 -166 634 -138 L 631 -106 626 -98 734 -102 816 -104 811 -112 821 -155 Q 820 -165 834 -168 L 844 -142 849 -115 Q 851 -108 846 -107 L 1020 -112 1019 -114 1035 -125 1058 -144 1060 -159 Q 1063 -171 1071 -173 1079 -161 1079 -143 L 1052 -110 1220 -112 1321 -109 Q 1332 -135 1337 -136 L 1333 -157 1328 -176 Q 1327 -181 1331 -179 L 1333 -179 Q 1355 -176 1366 -149 L 1374 -122 1366 -108 1588 -103 1588 -107 Q 1586 -111 1603 -133 1614 -160 1617 -181 L 1614 -186 1617 -190 1633 -186 1644 -174 1647 -149 1642 -121 1633 -103 1824 -105 1892 -110 1888 -114 1904 -169 Q 1901 -178 1904 -178 1904 -186 1910 -188 L 1915 -188 M 1828 -90 L 1743 -82 1743 -81 Q 1743 -74 1731 -58 L 1721 -47 1932 -55 2021 -57 2021 -68 Q 2018 -81 2025 -88 L 2030 -100 1925 -95 1828 -90 M 1853 -21 L 1999 -22 2087 -22 Q 2085 -26 2102 -38 2106 -38 2108 -41 L 2054 -39 1853 -36 1854 -32 1853 -22 1853 -21 M 1833 -28 L 1838 -37 1634 -39 1566 -39 1568 -27 1563 -16 Q 1740 -17 1773 -20 L 1828 -21 1833 -28 M 2058 -58 L 2257 -66 2269 -67 2270 -68 Q 2267 -71 2275 -89 L 2279 -113 2116 -104 2063 -100 2065 -87 2056 -61 2058 -58 M 2309 -101 L 2302 -81 2289 -68 2528 -73 Q 2525 -91 2529 -100 2532 -114 2545 -114 L 2388 -118 2299 -115 2309 -101 M 2559 -89 L 2551 -73 2728 -75 2739 -87 2738 -104 Q 2734 -110 2738 -112 L 2599 -114 2558 -114 2560 -111 2559 -89 M 2752 -112 L 2752 -110 2745 -83 2741 -75 2889 -72 2893 -73 Q 2906 -91 2910 -93 2911 -107 2919 -114 L 2805 -113 2752 -112 M 929 -90 L 752 -84 757 -64 748 -35 919 -37 917 -43 929 -90 M 943 -90 L 948 -46 948 -39 1142 -42 Q 1141 -50 1155 -54 L 1173 -72 1178 -91 1031 -94 943 -90 M 1202 -86 L 1190 -56 1182 -44 1240 -46 1427 -50 1437 -87 1202 -90 1202 -86 M 1317 -10 L 1458 -13 1538 -14 1543 -23 1553 -39 1386 -36 1342 -35 Q 1338 -35 1341 -32 L 1329 -16 1317 -10 M 1465 -60 L 1462 -51 1692 -49 1709 -69 1719 -82 1462 -86 1465 -60 M 2934 -79 Q 2931 -76 2931 -70 L 3075 -62 Q 3076 -74 3097 -86 L 3112 -104 3003 -108 2938 -112 2940 -110 2934 -79 M 318 -27 L 471 -32 512 -35 505 -46 499 -66 501 -73 Q 374 -68 294 -71 L 276 -69 285 -55 295 -27 318 -27 M 530 -36 L 697 -37 715 -37 714 -38 Q 714 -75 726 -83 L 518 -73 524 -63 533 -41 530 -36";
    ctx.fillStyle=tocolor(ctrans.apply([98,98,98,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2134 -503 L 2131 -501 2098 -536 Q 2112 -535 2123 -524 2135 -516 2135 -508 L 2134 -503 M 2178 -490 L 2120 -483 2065 -485 Q 2075 -498 2122 -497 L 2178 -490 M 2397 -541 L 2398 -543 Q 2413 -542 2427 -529 L 2438 -510 2433 -506 2421 -522 2397 -541 M 1841 -486 L 1791 -481 1729 -481 1725 -480 1724 -485 1756 -491 1841 -486 M 1741 -532 L 1744 -533 1767 -518 Q 1775 -511 1775 -504 L 1773 -497 1771 -497 1741 -532 M 2021 -403 L 2016 -404 2015 -406 2069 -412 2160 -411 2171 -410 2173 -408 2155 -404 2072 -407 2041 -405 2021 -403 M 2006 -345 L 2070 -353 2139 -345 2078 -341 Q 2040 -347 2012 -341 L 2006 -345 M 1674 -399 L 1751 -409 1850 -404 1774 -398 1682 -395 1674 -399 M 1682 -346 L 1691 -348 1772 -341 1772 -342 1777 -338 Q 1756 -322 1740 -325 L 1757 -316 1770 -301 1767 -299 1751 -311 1739 -325 1729 -328 Q 1702 -345 1673 -337 1668 -337 1667 -339 L 1682 -346 M 1767 -264 L 1649 -259 1661 -252 1677 -230 1676 -227 1671 -226 Q 1662 -227 1636 -258 L 1639 -260 1608 -260 1495 -264 1373 -265 Q 1395 -261 1408 -247 1423 -231 1419 -218 L 1415 -215 Q 1407 -220 1407 -228 L 1402 -242 1387 -252 1368 -265 1369 -265 1209 -263 1176 -262 1196 -254 Q 1217 -242 1217 -231 L 1210 -222 1190 -242 Q 1177 -255 1159 -261 L 1057 -258 Q 781 -281 509 -271 L 149 -257 149 -261 386 -278 373 -292 351 -313 352 -315 377 -298 395 -278 513 -281 631 -284 583 -335 583 -337 Q 605 -332 621 -315 639 -299 639 -288 L 639 -283 844 -284 835 -296 802 -326 Q 826 -321 840 -304 L 854 -284 1028 -275 Q 1679 -270 1738 -276 L 1817 -287 1907 -292 2136 -283 2253 -282 Q 2207 -260 2076 -263 L 2080 -261 Q 2112 -247 2112 -236 L 2111 -231 2103 -229 2042 -264 1895 -276 1835 -271 1846 -264 1865 -245 1862 -242 1847 -259 1831 -271 1822 -270 1767 -264 M 2462 -426 L 2446 -443 2432 -460 2433 -461 Q 2464 -440 2465 -431 L 2464 -427 2462 -426 M 2367 -411 L 2334 -408 2312 -404 2307 -406 2304 -406 2303 -410 2374 -418 2486 -409 2445 -410 2367 -411 M 2358 -484 Q 2358 -493 2416 -496 L 2496 -496 2497 -496 2497 -493 2449 -495 Q 2393 -495 2363 -480 L 2359 -481 2358 -484 M 2324 -345 L 2323 -345 2322 -349 2366 -354 2387 -353 2411 -348 Q 2395 -337 2378 -342 L 2349 -347 2330 -344 2324 -345 M 2386 -325 L 2398 -321 2407 -314 2406 -311 Q 2399 -312 2386 -325 M 2101 -314 Q 2086 -326 2071 -326 L 2070 -333 2104 -322 2124 -299 2122 -297 2101 -314 M 2452 -282 Q 2470 -283 2493 -262 2513 -243 2513 -237 L 2512 -233 2509 -233 Q 2468 -273 2451 -281 L 2452 -282 M 2316 -262 Q 2327 -264 2347 -246 2365 -231 2365 -222 L 2361 -212 2346 -234 Q 2334 -250 2316 -262 M 2338 -288 L 2746 -311 2714 -339 2715 -343 2753 -325 2759 -312 2927 -312 2922 -318 Q 2904 -333 2863 -345 2899 -342 2923 -323 L 2935 -312 3190 -309 Q 3180 -316 3172 -331 L 3151 -365 3113 -394 Q 3102 -403 3102 -417 3102 -429 3122 -426 L 3123 -426 3124 -422 3119 -419 3113 -416 Q 3113 -404 3139 -391 L 3171 -362 Q 3175 -350 3189 -333 3207 -315 3222 -312 L 3223 -313 3223 -310 3239 -309 3240 -307 3222 -306 3216 -305 3207 -304 3198 -304 3077 -291 2864 -283 2877 -275 Q 2894 -260 2892 -253 L 2891 -250 2890 -249 2872 -267 Q 2860 -278 2844 -282 L 2664 -286 2674 -281 Q 2714 -261 2714 -237 L 2712 -234 Q 2710 -231 2707 -231 L 2683 -254 Q 2659 -277 2636 -280 2633 -280 2633 -285 2387 -290 2339 -283 L 2338 -288 M 1383 -492 L 1384 -496 1392 -497 1436 -496 1512 -496 1502 -509 1494 -523 1495 -524 Q 1514 -513 1516 -497 L 1530 -496 1535 -493 1457 -487 1384 -490 1383 -492 M 1382 -536 L 1383 -538 Q 1396 -534 1404 -523 L 1415 -504 1408 -503 1396 -520 1382 -536 M 811 -511 L 828 -494 825 -491 Q 811 -502 796 -524 L 811 -511 M 877 -484 L 847 -480 827 -483 Q 825 -482 825 -487 825 -490 831 -491 L 848 -490 874 -487 877 -484 M 1126 -489 L 1120 -506 1100 -526 1100 -527 1126 -512 1131 -492 1131 -489 1184 -484 1118 -480 1047 -472 1044 -473 1043 -476 Q 1043 -483 1097 -489 L 1126 -489 M 1126 -437 L 1117 -446 1134 -444 Q 1150 -434 1149 -426 L 1143 -425 1126 -437 M 1032 -410 Q 1053 -420 1081 -423 L 1174 -416 Q 1129 -419 1089 -415 L 1034 -408 1032 -410 M 1087 -395 Q 1109 -391 1125 -376 1140 -363 1140 -353 L 1136 -349 1116 -371 1086 -394 1087 -395 M 989 -413 L 968 -434 968 -436 984 -427 993 -413 989 -413 M 1055 -278 L 1030 -309 Q 1040 -309 1050 -298 1063 -287 1059 -279 L 1055 -278 M 1108 -339 L 992 -330 868 -324 674 -339 Q 549 -351 500 -338 L 496 -338 540 -351 Q 587 -356 678 -349 L 664 -367 637 -391 638 -391 Q 668 -386 685 -348 L 745 -344 Q 768 -340 872 -343 L 864 -352 846 -371 847 -373 Q 859 -373 872 -360 L 884 -342 914 -343 982 -345 970 -356 958 -371 959 -372 985 -345 1107 -341 1108 -339 M 794 -411 L 924 -407 868 -403 794 -411 M 829 -415 L 815 -433 791 -453 792 -455 Q 803 -454 816 -440 L 832 -418 829 -415 M 790 -215 L 756 -243 728 -266 729 -266 729 -267 Q 798 -242 798 -221 794 -217 790 -215 M 992 -235 L 978 -257 Q 993 -257 1002 -243 L 1007 -224 1007 -216 1002 -214 992 -235 M 1502 -412 Q 1493 -402 1439 -406 L 1341 -413 1340 -416 1418 -419 1502 -412 M 1487 -345 L 1403 -342 1316 -337 1313 -338 1312 -341 Q 1312 -348 1368 -351 L 1486 -346 1487 -345 M 1419 -322 Q 1434 -321 1447 -306 1460 -294 1460 -286 L 1459 -284 1455 -281 1444 -301 1417 -322 1419 -322 M 2967 -539 L 2972 -526 Q 2972 -521 2964 -517 2949 -528 2949 -548 2949 -552 2952 -552 L 2967 -539 M 3043 -524 L 3054 -523 3060 -520 3037 -517 3015 -515 3055 -483 3102 -454 3103 -453 3082 -451 Q 3062 -454 3031 -485 L 3002 -516 Q 3002 -523 3020 -523 L 3043 -524 M 2701 -509 L 2818 -517 2809 -524 Q 2798 -532 2793 -542 2802 -544 2816 -532 L 2828 -516 2974 -511 2842 -509 2830 -509 2828 -509 2705 -508 Q 2701 -505 2701 -509 M 2821 -441 L 2879 -444 Q 2923 -448 2976 -445 L 2966 -462 Q 2953 -477 2928 -484 L 2928 -486 2932 -486 Q 2955 -483 2970 -470 2983 -459 2983 -449 L 2984 -444 3053 -435 3051 -432 3042 -431 2984 -434 2917 -434 2898 -434 2841 -429 2820 -426 Q 2693 -438 2605 -424 2602 -426 2601 -427 2606 -436 2657 -442 2710 -446 2769 -442 L 2804 -441 2769 -474 Q 2791 -476 2807 -462 L 2821 -441 M 2722 -402 L 2738 -401 Q 2752 -400 2770 -370 L 2769 -367 2769 -365 2900 -368 2903 -368 2870 -396 Q 2876 -405 2892 -392 2910 -379 2910 -368 3068 -369 3140 -362 L 3141 -360 3044 -356 2895 -359 2766 -359 2727 -353 2697 -348 2693 -350 2692 -351 Q 2703 -360 2764 -365 2759 -366 2746 -380 L 2722 -401 2722 -402 M 2647 -442 L 2643 -442 2617 -470 Q 2627 -472 2638 -462 L 2648 -446 2647 -442 M 3037 -334 L 3051 -317 3049 -314 3043 -313 3031 -331 3004 -348 3007 -349 Q 3023 -349 3037 -334 M 3023 -247 L 3020 -243 3000 -260 2979 -280 Q 2996 -278 3007 -268 L 3023 -247 M 3145 -290 Q 3163 -305 3188 -281 3211 -259 3211 -242 L 3202 -234 3182 -261 Q 3168 -281 3145 -290 M 428 -486 L 406 -507 Q 426 -506 435 -491 L 443 -474 564 -467 571 -466 560 -486 536 -512 Q 550 -510 564 -495 576 -482 576 -473 L 575 -466 574 -465 649 -472 738 -469 739 -467 640 -455 527 -461 369 -460 246 -454 Q 167 -459 95 -454 L 13 -439 12 -440 Q 40 -466 113 -466 L 167 -469 148 -486 Q 132 -500 112 -507 146 -508 173 -469 L 310 -470 297 -496 299 -498 300 -499 314 -483 321 -469 352 -469 429 -474 436 -474 428 -486 M 667 -521 Q 685 -521 697 -508 705 -499 705 -487 L 705 -480 Q 703 -476 698 -475 L 686 -495 667 -521 M 0 -503 Q 9 -505 20 -496 L 29 -482 Q 26 -479 22 -479 L 0 -503 M 324 -337 L 226 -343 132 -339 78 -329 73 -332 72 -334 Q 72 -339 112 -345 L 158 -354 244 -352 341 -349 327 -344 324 -337 M 304 -400 L 336 -410 390 -419 495 -415 640 -410 773 -411 746 -407 706 -402 649 -404 550 -404 409 -409 Q 347 -409 309 -392 304 -395 304 -400 M 9 -284 L 42 -285 44 -281 -12 -278 -12 -281 9 -284 M -71 -361 Q -84 -359 -86 -352 L -87 -352 -90 -360 Q -90 -372 -60 -373 -28 -374 -3 -357 L -14 -354 -50 -362 -71 -361 M 8 -369 Q -42 -446 -141 -497 -55 -475 23 -373 L 101 -249 98 -242 88 -241 44 -305 8 -369 M 116 -217 L 104 -230 Q 104 -234 110 -233 127 -230 130 -210 L 126 -206 Q 119 -207 116 -217 M 243 -255 Q 276 -254 288 -241 L 299 -218 294 -217 280 -237 Q 268 -249 243 -255 M 642 -440 L 658 -422 643 -433 626 -450 642 -440 M 541 -415 L 536 -414 521 -432 504 -449 Q 513 -448 527 -437 L 543 -421 541 -415 M 418 -403 Q 451 -410 471 -365 L 466 -362 Q 459 -365 449 -384 439 -398 418 -403 M 501 -267 Q 539 -253 554 -243 572 -233 572 -218 L 571 -211 566 -210 Q 559 -210 553 -223 L 545 -240 519 -252 Q 502 -258 501 -267 M -107 -446 L -134 -444 -145 -440 -126 -452 Q -109 -459 -93 -447 L -94 -445 -107 -446";
    ctx.fillStyle=tocolor(ctrans.apply([179,179,179,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -230 -442 Q -237 -429 -236 -407 L -234 -372 -176 -307 -174 -327 -166 -349 -157 -346 -161 -336 -165 -325 -159 -297 -153 -284 Q -110 -240 -54 -197 L -55 -192 Q -56 -189 -62 -189 -90 -189 -145 -237 L -202 -295 Q -277 -396 -277 -418 L -276 -425 -275 -428 -271 -428 -246 -390 -247 -398 -245 -423 Q -242 -439 -230 -442 M -205 -280 L -192 -232 -196 -228 -204 -246 -209 -266 -209 -290 -202 -292 -203 -287 -205 -280 M -152 -186 Q -129 -168 -57 -128 L -65 -120 -82 -118 Q -101 -117 -131 -150 L -155 -184 -152 -186 M -64 -74 L -40 -63 -19 -46 Q -19 -42 -26 -42 L -49 -58 -66 -71 -64 -74";
    ctx.fillStyle=tocolor(ctrans.apply([115,115,115,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3276 -261 L 763 -337 574 -505 3020 -546 3276 -261";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,0.3019608]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1512 -860 Q 1427 -1014 1281 -1021 1129 -1030 1022 -852 L 1024 -842 Q 1128 -1007 1279 -1012 1417 -1013 1512 -860";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1024 -842 L 1030 -819 Q 1137 -1006 1281 -998 1416 -995 1509 -819 L 1519 -846 1512 -860 Q 1417 -1013 1279 -1012 1128 -1007 1024 -842";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1024 -842 L 1030 -819 Q 1137 -1006 1281 -998 1416 -995 1509 -819 L 1519 -846 1512 -860 Q 1427 -1014 1281 -1021 1129 -1030 1022 -852 L 1024 -842 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2044 -859 Q 1959 -1013 1813 -1020 1661 -1029 1554 -851 L 1556 -841 Q 1660 -1006 1811 -1011 1949 -1012 2044 -859";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1556 -841 L 1562 -818 Q 1669 -1005 1813 -997 1948 -994 2041 -818 L 2051 -845 2044 -859 Q 1949 -1012 1811 -1011 1660 -1006 1556 -841";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1556 -841 L 1562 -818 Q 1669 -1005 1813 -997 1948 -994 2041 -818 L 2051 -845 2044 -859 Q 1959 -1013 1813 -1020 1661 -1029 1554 -851 L 1556 -841 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2145 -240 L 2034 -240 1971 -305 2017 -306 2060 -264 2145 -240";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2017 -306 L 2125 -305 2185 -241 2145 -240 2060 -264 2017 -306";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2145 -240 L 2034 -240 1971 -305 2017 -306 2125 -305 2185 -241 2145 -240";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2145 -240 L 2060 -264 2017 -306";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2049 -263 L 2009 -300 2030 -730 2052 -727 2049 -263";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2052 -727 L 2102 -723 2137 -262 2049 -263 2052 -727";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2049 -263 L 2009 -300 2030 -730 2052 -727 2102 -723 2137 -262 2049 -263 2052 -727";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2097 -743 L 2080 -747 2020 -752 Q 2013 -746 2015 -738 2106 -723 2092 -742 L 2097 -743";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2015 -738 L 2020 -729 2048 -722 2107 -717 Q 2118 -726 2107 -741 L 2097 -743 2092 -742 Q 2106 -723 2015 -738";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2015 -738 L 2020 -729 2048 -722 2107 -717 Q 2118 -726 2107 -741 L 2097 -743 2080 -747 2020 -752 Q 2013 -746 2015 -738 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2035 -981 L 2036 -749 2082 -742 Q 2071 -966 2035 -981";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2082 -742 L 2094 -742 2093 -986 2035 -993 2035 -981 Q 2071 -966 2082 -742";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2082 -742 L 2094 -742 2093 -986 2035 -993 2035 -981 2036 -749 2082 -742 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1621 -240 L 1510 -240 1447 -305 1493 -306 1536 -264 1621 -240";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1493 -306 L 1601 -305 1661 -241 1621 -240 1536 -264 1493 -306";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1493 -306 L 1601 -305 1661 -241 1621 -240 1510 -240 1447 -305 1493 -306";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1493 -306 L 1536 -264 1621 -240";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1526 -263 L 1486 -300 1507 -730 1529 -727 1526 -263";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1529 -727 L 1579 -723 1614 -262 1526 -263 1529 -727";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1529 -727 L 1579 -723 1614 -262 1526 -263 1486 -300 1507 -730 1529 -727 1526 -263";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1573 -743 L 1556 -747 1496 -752 Q 1489 -746 1491 -738 1582 -723 1568 -742 L 1573 -743";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1491 -738 L 1496 -729 1524 -722 1583 -717 Q 1594 -726 1583 -741 L 1573 -743 1568 -742 Q 1582 -723 1491 -738";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1491 -738 L 1496 -729 1524 -722 1583 -717 Q 1594 -726 1583 -741 L 1573 -743 1556 -747 1496 -752 Q 1489 -746 1491 -738 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1511 -981 L 1512 -749 1558 -742 Q 1547 -966 1511 -981";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1558 -742 L 1570 -742 1569 -986 1511 -993 1511 -981 Q 1547 -966 1558 -742";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1558 -742 L 1570 -742 1569 -986 1511 -993 1511 -981 1512 -749 1558 -742 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2022 -995 Q 2010 -1006 2022 -1016 L 2108 -1005 2112 -997 2022 -995 M 2551 -999 Q 2539 -1010 2551 -1020 L 2637 -1009 2641 -1001 2551 -999 M 3139 -1005 L 3049 -1003 Q 3037 -1014 3049 -1024 L 3135 -1013 3139 -1005 M 2096 -844 L 2093 -854 Q 2198 -1032 2345 -1023 2488 -1016 2570 -862 2479 -1015 2344 -1014 2197 -1009 2096 -844 M 963 -994 Q 951 -1005 963 -1015 L 1049 -1004 1053 -996 963 -994 M 1588 -997 L 1498 -995 Q 1486 -1006 1498 -1016 L 1584 -1005 1588 -997";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2112 -997 Q 2114 -990 2108 -984 L 2022 -995 2112 -997 M 2551 -999 L 2641 -1001 Q 2643 -994 2637 -988 L 2551 -999 M 3049 -1003 L 3139 -1005 Q 3141 -998 3135 -992 L 3049 -1003 M 2570 -862 L 2577 -848 2567 -821 Q 2477 -997 2345 -1000 2206 -1008 2101 -821 L 2096 -844 Q 2197 -1009 2344 -1014 2479 -1015 2570 -862 M 963 -994 L 1053 -996 Q 1055 -989 1049 -983 L 963 -994 M 1498 -995 L 1588 -997 Q 1590 -990 1584 -984 L 1498 -995";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2112 -997 Q 2114 -990 2108 -984 L 2022 -995 Q 2010 -1006 2022 -1016 L 2108 -1005 2112 -997 M 2641 -1001 L 2637 -1009 2551 -1020 Q 2539 -1010 2551 -999 L 2637 -988 Q 2643 -994 2641 -1001 M 3139 -1005 L 3135 -1013 3049 -1024 Q 3037 -1014 3049 -1003 L 3135 -992 Q 3141 -998 3139 -1005 M 2570 -862 L 2577 -848 2567 -821 Q 2477 -997 2345 -1000 2206 -1008 2101 -821 L 2096 -844 2093 -854 Q 2198 -1032 2345 -1023 2488 -1016 2570 -862 M 1053 -996 L 1049 -1004 963 -1015 Q 951 -1005 963 -994 L 1049 -983 Q 1055 -989 1053 -996 M 1588 -997 L 1584 -1005 1498 -1016 Q 1486 -1006 1498 -995 L 1584 -984 Q 1590 -990 1588 -997 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 3074 -861 Q 2995 -1015 2859 -1023 2718 -1031 2619 -853 L 2621 -843 Q 2718 -1008 2858 -1014 2986 -1014 3074 -861";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2621 -843 L 2626 -820 Q 2726 -1007 2859 -1000 2985 -996 3071 -820 L 3081 -847 3074 -861 Q 2986 -1014 2858 -1014 2718 -1008 2621 -843";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2621 -843 L 2626 -820 Q 2726 -1007 2859 -1000 2985 -996 3071 -820 L 3081 -847 3074 -861 Q 2995 -1015 2859 -1023 2718 -1031 2619 -853 L 2621 -843 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 3172 -248 L 3061 -248 2998 -313 3044 -314 3087 -272 3172 -248";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3044 -314 L 3152 -313 3212 -249 3172 -248 3087 -272 3044 -314";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3044 -314 L 3152 -313 3212 -249 3172 -248 3061 -248 2998 -313 3044 -314";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 3044 -314 L 3087 -272 3172 -248";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 3077 -271 L 3037 -308 3058 -738 3080 -735 3077 -271";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3080 -735 L 3130 -731 3165 -270 3077 -271 3080 -735";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3080 -735 L 3130 -731 3165 -270 3077 -271 3037 -308 3058 -738 3080 -735 3077 -271";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 3124 -751 L 3107 -755 3047 -760 Q 3040 -754 3042 -746 3133 -731 3119 -750 L 3124 -751";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3042 -746 L 3047 -737 3075 -730 3134 -725 Q 3145 -734 3134 -749 L 3124 -751 3119 -750 Q 3133 -731 3042 -746";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3042 -746 L 3047 -737 3075 -730 3134 -725 Q 3145 -734 3134 -749 L 3124 -751 3107 -755 3047 -760 Q 3040 -754 3042 -746 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 3108 -750 L 3063 -758 3063 -989 Q 3099 -974 3108 -750";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3063 -989 L 3063 -1002 3120 -994 3120 -750 3108 -750 Q 3099 -974 3063 -989";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3108 -750 L 3063 -758 3063 -989 3063 -1002 3120 -994 3120 -750 3108 -750 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2673 -245 L 2562 -245 2499 -310 2545 -311 2588 -269 2673 -245";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2545 -311 L 2653 -310 2713 -246 2673 -245 2588 -269 2545 -311";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2673 -245 L 2562 -245 2499 -310 2545 -311 2653 -310 2713 -246 2673 -245";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2673 -245 L 2588 -269 2545 -311";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2578 -268 L 2538 -305 2559 -735 2581 -732 2578 -268";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2581 -732 L 2631 -728 2666 -267 2578 -268 2581 -732";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2578 -268 L 2538 -305 2559 -735 2581 -732 2631 -728 2666 -267 2578 -268 2581 -732";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2626 -747 L 2609 -751 2549 -756 Q 2542 -750 2544 -742 2635 -727 2621 -746 L 2626 -747";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2544 -742 L 2549 -733 2577 -726 2636 -721 Q 2647 -730 2636 -745 L 2626 -747 2621 -746 Q 2635 -727 2544 -742";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2544 -742 L 2549 -733 2577 -726 2636 -721 Q 2647 -730 2636 -745 L 2626 -747 2609 -751 2549 -756 Q 2542 -750 2544 -742 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2564 -985 L 2565 -753 2611 -746 Q 2600 -970 2564 -985";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2611 -746 L 2623 -746 2622 -990 2564 -997 2564 -985 Q 2600 -970 2611 -746";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2611 -746 L 2623 -746 2622 -990 2564 -997 2564 -985 2565 -753 2611 -746 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1086 -239 L 975 -239 912 -304 958 -305 1001 -263 1086 -239";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 958 -305 L 1066 -304 1126 -240 1086 -239 1001 -263 958 -305";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1086 -239 L 975 -239 912 -304 958 -305 1066 -304 1126 -240 1086 -239";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1086 -239 L 1001 -263 958 -305";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 990 -262 L 950 -299 971 -729 993 -726 990 -262";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 993 -726 L 1043 -722 1078 -261 990 -262 993 -726";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 990 -262 L 950 -299 971 -729 993 -726 1043 -722 1078 -261 990 -262 993 -726";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1038 -742 L 1021 -746 961 -751 Q 954 -745 956 -737 1047 -722 1033 -741 L 1038 -742";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 956 -737 L 961 -728 989 -721 1048 -716 Q 1059 -725 1048 -740 L 1038 -742 1033 -741 Q 1047 -722 956 -737";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 956 -737 L 961 -728 989 -721 1048 -716 Q 1059 -725 1048 -740 L 1038 -742 1021 -746 961 -751 Q 954 -745 956 -737 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 976 -980 L 977 -748 1023 -741 Q 1012 -965 976 -980";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1023 -741 L 1035 -741 1034 -985 976 -992 976 -980 Q 1012 -965 1023 -741";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1023 -741 L 1035 -741 1034 -985 976 -992 976 -980 977 -748 1023 -741 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1300 -1057 Q 1215 -1211 1069 -1218 917 -1227 810 -1049 L 812 -1039 Q 916 -1204 1067 -1209 1205 -1210 1300 -1057";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 812 -1039 L 818 -1016 Q 925 -1203 1069 -1195 1204 -1192 1297 -1016 L 1307 -1043 1300 -1057 Q 1205 -1210 1067 -1209 916 -1204 812 -1039";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 812 -1039 L 818 -1016 Q 925 -1203 1069 -1195 1204 -1192 1297 -1016 L 1307 -1043 1300 -1057 Q 1215 -1211 1069 -1218 917 -1227 810 -1049 L 812 -1039 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1832 -1056 Q 1747 -1210 1601 -1217 1449 -1226 1342 -1048 L 1344 -1038 Q 1448 -1203 1599 -1208 1737 -1209 1832 -1056";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1344 -1038 L 1350 -1015 Q 1457 -1202 1601 -1194 1736 -1191 1829 -1015 L 1839 -1042 1832 -1056 Q 1737 -1209 1599 -1208 1448 -1203 1344 -1038";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1344 -1038 L 1350 -1015 Q 1457 -1202 1601 -1194 1736 -1191 1829 -1015 L 1839 -1042 1832 -1056 Q 1747 -1210 1601 -1217 1449 -1226 1342 -1048 L 1344 -1038 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1933 -437 L 1822 -437 1759 -502 1805 -503 1848 -461 1933 -437";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1805 -503 L 1913 -502 1973 -438 1933 -437 1848 -461 1805 -503";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1805 -503 L 1913 -502 1973 -438 1933 -437 1822 -437 1759 -502 1805 -503";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1805 -503 L 1848 -461 1933 -437";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1837 -460 L 1797 -497 1818 -927 1840 -924 1837 -460";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1840 -924 L 1890 -920 1925 -459 1837 -460 1840 -924";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1840 -924 L 1890 -920 1925 -459 1837 -460 1797 -497 1818 -927 1840 -924 1837 -460";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1885 -940 L 1868 -944 1808 -949 Q 1801 -943 1803 -935 1894 -920 1880 -939 L 1885 -940";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1803 -935 L 1808 -926 1836 -919 1895 -914 Q 1906 -923 1895 -938 L 1885 -940 1880 -939 Q 1894 -920 1803 -935";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1803 -935 L 1808 -926 1836 -919 1895 -914 Q 1906 -923 1895 -938 L 1885 -940 1868 -944 1808 -949 Q 1801 -943 1803 -935 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1823 -1178 L 1824 -946 1870 -939 Q 1859 -1163 1823 -1178";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1870 -939 L 1882 -939 1881 -1183 1823 -1190 1823 -1178 Q 1859 -1163 1870 -939";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1870 -939 L 1882 -939 1881 -1183 1823 -1190 1823 -1178 1824 -946 1870 -939 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1409 -437 L 1298 -437 1235 -502 1281 -503 1324 -461 1409 -437";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1281 -503 L 1389 -502 1449 -438 1409 -437 1324 -461 1281 -503";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1409 -437 L 1298 -437 1235 -502 1281 -503 1389 -502 1449 -438 1409 -437";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1409 -437 L 1324 -461 1281 -503";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1314 -460 L 1274 -497 1295 -927 1317 -924 1314 -460";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1317 -924 L 1367 -920 1402 -459 1314 -460 1317 -924";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1314 -460 L 1274 -497 1295 -927 1317 -924 1367 -920 1402 -459 1314 -460 1317 -924";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1361 -940 L 1344 -944 1284 -949 Q 1277 -943 1279 -935 1370 -920 1356 -939 L 1361 -940";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1279 -935 L 1284 -926 1312 -919 1371 -914 Q 1382 -923 1371 -938 L 1361 -940 1356 -939 Q 1370 -920 1279 -935";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1279 -935 L 1284 -926 1312 -919 1371 -914 Q 1382 -923 1371 -938 L 1361 -940 1344 -944 1284 -949 Q 1277 -943 1279 -935 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1299 -1178 L 1300 -946 1346 -939 Q 1335 -1163 1299 -1178";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1346 -939 L 1358 -939 1357 -1183 1299 -1190 1299 -1178 Q 1335 -1163 1346 -939";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1346 -939 L 1358 -939 1357 -1183 1299 -1190 1299 -1178 1300 -946 1346 -939 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2339 -1196 Q 2327 -1207 2339 -1217 L 2425 -1206 2429 -1198 2339 -1196 M 1810 -1192 Q 1798 -1203 1810 -1213 L 1896 -1202 1900 -1194 1810 -1192 M 2837 -1200 Q 2825 -1211 2837 -1221 L 2923 -1210 2927 -1202 2837 -1200 M 1884 -1041 L 1881 -1051 Q 1986 -1229 2133 -1220 2276 -1213 2358 -1059 2267 -1212 2132 -1211 1985 -1206 1884 -1041 M 751 -1191 Q 739 -1202 751 -1212 L 837 -1201 841 -1193 751 -1191 M 1286 -1192 Q 1274 -1203 1286 -1213 L 1372 -1202 1376 -1194 1286 -1192";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2339 -1196 L 2429 -1198 Q 2431 -1191 2425 -1185 L 2339 -1196 M 1900 -1194 Q 1902 -1187 1896 -1181 L 1810 -1192 1900 -1194 M 2837 -1200 L 2927 -1202 Q 2929 -1195 2923 -1189 L 2837 -1200 M 2358 -1059 L 2365 -1045 2355 -1018 Q 2265 -1194 2133 -1197 1994 -1205 1889 -1018 L 1884 -1041 Q 1985 -1206 2132 -1211 2267 -1212 2358 -1059 M 751 -1191 L 841 -1193 Q 843 -1186 837 -1180 L 751 -1191 M 1286 -1192 L 1376 -1194 Q 1378 -1187 1372 -1181 L 1286 -1192";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2429 -1198 L 2425 -1206 2339 -1217 Q 2327 -1207 2339 -1196 L 2425 -1185 Q 2431 -1191 2429 -1198 M 1810 -1192 Q 1798 -1203 1810 -1213 L 1896 -1202 1900 -1194 Q 1902 -1187 1896 -1181 L 1810 -1192 M 2927 -1202 L 2923 -1210 2837 -1221 Q 2825 -1211 2837 -1200 L 2923 -1189 Q 2929 -1195 2927 -1202 M 1884 -1041 L 1881 -1051 Q 1986 -1229 2133 -1220 2276 -1213 2358 -1059 L 2365 -1045 2355 -1018 Q 2265 -1194 2133 -1197 1994 -1205 1889 -1018 L 1884 -1041 M 841 -1193 L 837 -1201 751 -1212 Q 739 -1202 751 -1191 L 837 -1180 Q 843 -1186 841 -1193 M 1376 -1194 L 1372 -1202 1286 -1213 Q 1274 -1203 1286 -1192 L 1372 -1181 Q 1378 -1187 1376 -1194 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2862 -1058 Q 2783 -1212 2647 -1220 2506 -1228 2407 -1050 L 2409 -1040 Q 2506 -1205 2646 -1211 2774 -1211 2862 -1058";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2409 -1040 L 2414 -1017 Q 2514 -1204 2647 -1197 2773 -1193 2859 -1017 L 2869 -1044 2862 -1058 Q 2774 -1211 2646 -1211 2506 -1205 2409 -1040";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2409 -1040 L 2414 -1017 Q 2514 -1204 2647 -1197 2773 -1193 2859 -1017 L 2869 -1044 2862 -1058 Q 2783 -1212 2647 -1220 2506 -1228 2407 -1050 L 2409 -1040 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2960 -445 L 2849 -445 2786 -510 2832 -511 2875 -469 2960 -445";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2832 -511 L 2940 -510 3000 -446 2960 -445 2875 -469 2832 -511";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2960 -445 L 2849 -445 2786 -510 2832 -511 2940 -510 3000 -446 2960 -445";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2960 -445 L 2875 -469 2832 -511";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2865 -468 L 2825 -505 2846 -935 2868 -932 2865 -468";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2868 -932 L 2918 -928 2953 -467 2865 -468 2868 -932";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2865 -468 L 2825 -505 2846 -935 2868 -932 2918 -928 2953 -467 2865 -468 2868 -932";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2912 -948 L 2895 -952 2835 -957 Q 2828 -951 2830 -943 2921 -928 2907 -947 L 2912 -948";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2830 -943 L 2835 -934 2863 -927 2922 -922 Q 2933 -931 2922 -946 L 2912 -948 2907 -947 Q 2921 -928 2830 -943";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2830 -943 L 2835 -934 2863 -927 2922 -922 Q 2933 -931 2922 -946 L 2912 -948 2895 -952 2835 -957 Q 2828 -951 2830 -943 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2896 -947 L 2851 -955 2851 -1186 Q 2887 -1171 2896 -947";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2851 -1186 L 2851 -1199 2908 -1191 2908 -947 2896 -947 Q 2887 -1171 2851 -1186";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2851 -1186 L 2851 -1199 2908 -1191 2908 -947 2896 -947 2851 -955 2851 -1186 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2461 -442 L 2350 -442 2287 -507 2333 -508 2376 -466 2461 -442";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2333 -508 L 2441 -507 2501 -443 2461 -442 2376 -466 2333 -508";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2333 -508 L 2441 -507 2501 -443 2461 -442 2350 -442 2287 -507 2333 -508";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2333 -508 L 2376 -466 2461 -442";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2366 -465 L 2326 -502 2347 -932 2369 -929 2366 -465";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2369 -929 L 2419 -925 2454 -464 2366 -465 2369 -929";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2369 -929 L 2419 -925 2454 -464 2366 -465 2326 -502 2347 -932 2369 -929 2366 -465";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2414 -944 L 2397 -948 2337 -953 Q 2330 -947 2332 -939 2423 -924 2409 -943 L 2414 -944";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2332 -939 L 2337 -930 2365 -923 2424 -918 Q 2435 -927 2424 -942 L 2414 -944 2409 -943 Q 2423 -924 2332 -939";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2332 -939 L 2337 -930 2365 -923 2424 -918 Q 2435 -927 2424 -942 L 2414 -944 2397 -948 2337 -953 Q 2330 -947 2332 -939 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2352 -1182 L 2353 -950 2399 -943 Q 2388 -1167 2352 -1182";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2399 -943 L 2411 -943 2410 -1187 2352 -1194 2352 -1182 Q 2388 -1167 2399 -943";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2399 -943 L 2411 -943 2410 -1187 2352 -1194 2352 -1182 2353 -950 2399 -943 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 874 -436 L 763 -436 700 -501 746 -502 789 -460 874 -436";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 746 -502 L 854 -501 914 -437 874 -436 789 -460 746 -502";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 746 -502 L 854 -501 914 -437 874 -436 763 -436 700 -501 746 -502";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 746 -502 L 789 -460 874 -436";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([60,98,102,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 778 -459 L 738 -496 759 -926 781 -923 778 -459";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 781 -923 L 831 -919 866 -458 778 -459 781 -923";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 781 -923 L 831 -919 866 -458 778 -459 738 -496 759 -926 781 -923 778 -459";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 826 -939 L 809 -943 749 -948 Q 742 -942 744 -934 835 -919 821 -938 L 826 -939";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 744 -934 L 749 -925 777 -918 836 -913 Q 847 -922 836 -937 L 826 -939 821 -938 Q 835 -919 744 -934";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 744 -934 L 749 -925 777 -918 836 -913 Q 847 -922 836 -937 L 826 -939 809 -943 749 -948 Q 742 -942 744 -934 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 764 -1177 L 765 -945 811 -938 Q 800 -1162 764 -1177";
    ctx.fillStyle=tocolor(ctrans.apply([102,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 811 -938 L 823 -938 822 -1182 764 -1189 764 -1177 Q 800 -1162 811 -938";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 811 -938 L 823 -938 822 -1182 764 -1189 764 -1177 765 -945 811 -938 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1295 -952 L 1295 -954 1363 -954 1363 -944 1372 -943 1375 -941 1382 -924 Q 1382 -916 1374 -910 L 1374 -909 1405 -492 1453 -441 1454 -438 1453 -434 1449 -433 1412 -433 1412 -432 1408 -432 1404 -433 1298 -432 1295 -433 1232 -498 1230 -502 1232 -505 1235 -507 1270 -508 1290 -919 1283 -921 1280 -923 1275 -933 1274 -934 Q 1271 -945 1281 -953 L 1283 -954 1285 -954 1295 -952 M 750 -953 L 760 -951 760 -1102 828 -1102 828 -1083 841 -1102 848 -1102 848 -1054 828 -1021 828 -943 837 -942 840 -940 847 -923 Q 847 -915 839 -909 L 838 -908 869 -493 918 -440 919 -437 918 -433 914 -432 877 -432 877 -431 873 -431 870 -432 763 -431 760 -432 697 -497 695 -501 697 -504 700 -506 734 -507 754 -918 747 -920 745 -922 740 -932 739 -933 Q 736 -944 746 -952 L 748 -953 750 -953 M 2913 -982 L 2913 -953 2923 -951 2926 -949 2933 -932 Q 2933 -924 2925 -918 L 2925 -917 2956 -500 3004 -449 3005 -446 3004 -442 3000 -441 2963 -441 2963 -440 2959 -440 2955 -441 2849 -440 2846 -441 2783 -506 2781 -510 2783 -513 2786 -515 2821 -516 2841 -927 2834 -929 2831 -931 2826 -941 2825 -942 Q 2822 -953 2832 -961 L 2834 -962 2836 -962 2846 -960 2846 -982 2913 -982 M 2348 -956 L 2348 -970 2416 -970 2416 -948 2425 -947 2428 -945 2435 -928 Q 2435 -920 2427 -914 L 2426 -913 2457 -497 2505 -446 2506 -443 2505 -439 2501 -438 2464 -438 2464 -437 2460 -437 2456 -438 2350 -437 2347 -438 2284 -503 2282 -507 2284 -510 2287 -512 2322 -513 2342 -923 2335 -925 2333 -927 2328 -937 2327 -938 Q 2324 -949 2334 -957 L 2336 -958 2338 -958 2348 -956 M 1896 -943 L 1899 -941 1906 -924 Q 1906 -916 1898 -910 L 1897 -909 1928 -494 1977 -441 1978 -438 1977 -434 1973 -433 1936 -433 1936 -432 1932 -432 1929 -433 1822 -432 1819 -433 1756 -498 1754 -502 1756 -505 1759 -507 1793 -508 1813 -919 1806 -921 1804 -923 1799 -933 1798 -934 Q 1795 -945 1805 -953 L 1807 -954 1809 -954 1819 -952 1819 -966 1887 -966 1887 -944 1896 -943";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,0.3019608]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 755 -1276 L 816 -1356 Q 1743 -1411 2970 -1400 3042 -1399 3102 -1310 1868 -1328 755 -1276 M 3148 -1167 Q 3167 -1094 3159 -990 L 1048 -938 854 -1164 Q 2027 -1098 3148 -1167";
    ctx.fillStyle=tocolor(ctrans.apply([153,204,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3102 -1310 Q 3129 -1253 3148 -1167 2027 -1098 854 -1164 L 755 -1276 Q 1868 -1328 3102 -1310";
    ctx.fillStyle=tocolor(ctrans.apply([189,236,2,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 755 -1276 L 816 -1356 Q 1743 -1411 2970 -1400 3042 -1399 3102 -1310 3129 -1253 3148 -1167 3167 -1094 3159 -990 L 1048 -938 854 -1164 755 -1276 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([0,153,51,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1046 -936 Q 874 -1039 701 -1143 720 -1387 863 -1350 1021 -1276 1046 -936";
    ctx.fillStyle=tocolor(ctrans.apply([175,194,95,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1046 -936 Q 874 -1039 701 -1143 720 -1387 863 -1350 1021 -1276 1046 -936 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([0,153,51,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1274 -1376 L 1272 -1378 1410 -1383 Q 1448 -1353 1478 -1295 1537 -1183 1557 -1016 L 1562 -953 1562 -951 1522 -949 1522 -950 Q 1508 -1151 1443 -1276 1382 -1390 1289 -1372 1281 -1371 1274 -1376 M 1124 -1371 L 1117 -1371 1131 -1372 1124 -1371 M 1092 -1369 Q 1123 -1341 1148 -1292 1218 -1160 1232 -950 L 1232 -943 1193 -941 1192 -947 Q 1178 -1148 1113 -1273 1073 -1349 1018 -1366 L 1092 -1369 M 2598 -1286 Q 2554 -1367 2518 -1387 L 2487 -1404 2552 -1403 2565 -1393 Q 2603 -1363 2633 -1305 2700 -1178 2716 -979 L 2676 -978 Q 2660 -1167 2598 -1286 M 2730 -1395 Q 2768 -1364 2798 -1306 2865 -1180 2881 -983 L 2841 -982 Q 2825 -1169 2764 -1285 2712 -1383 2668 -1395 L 2664 -1403 2719 -1403 2730 -1395 M 2892 -1402 L 2900 -1396 Q 2938 -1366 2968 -1308 3034 -1183 3051 -987 L 3011 -986 Q 2994 -1171 2933 -1289 2895 -1360 2854 -1390 2833 -1391 2824 -1403 L 2892 -1402 M 1155 -1373 L 1251 -1377 Q 1285 -1347 1313 -1293 1383 -1161 1397 -951 L 1397 -946 1358 -946 1357 -949 Q 1343 -1150 1278 -1274 1227 -1369 1155 -1373 M 1893 -1396 L 1905 -1388 Q 1943 -1357 1973 -1299 2042 -1169 2057 -963 L 2017 -962 Q 2002 -1157 1938 -1280 1902 -1349 1875 -1375 1864 -1396 1842 -1396 L 1893 -1396 M 1511 -1386 L 1570 -1389 1575 -1385 Q 1603 -1361 1629 -1321 L 1643 -1296 Q 1713 -1164 1727 -954 L 1687 -954 Q 1673 -1143 1615 -1264 L 1608 -1277 Q 1572 -1347 1535 -1374 L 1511 -1386 M 2070 -1389 Q 2108 -1358 2138 -1301 2206 -1171 2222 -967 L 2182 -966 Q 2166 -1160 2121 -1252 2077 -1344 2051 -1369 2025 -1394 1999 -1398 L 2056 -1400 2070 -1389 M 1773 -1278 Q 1736 -1350 1704 -1378 1693 -1390 1678 -1392 L 1731 -1393 1740 -1386 Q 1778 -1355 1808 -1298 1877 -1166 1892 -958 L 1852 -958 Q 1837 -1155 1773 -1278 M 2400 -1392 Q 2438 -1361 2468 -1304 2536 -1175 2551 -975 L 2511 -974 Q 2496 -1165 2433 -1284 2387 -1370 2344 -1389 L 2313 -1402 2385 -1403 2400 -1392 M 2268 -1283 Q 2232 -1350 2200 -1377 2187 -1395 2161 -1401 L 2220 -1401 2235 -1391 Q 2273 -1360 2303 -1302 2371 -1174 2387 -971 L 2346 -970 Q 2331 -1162 2268 -1283";
    ctx.fillStyle=tocolor(ctrans.apply([0,153,51,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 619 -1558 L 637 -1548 638 -1547 Q 654 -1531 654 -1510 L 654 -350 Q 654 -329 638 -313 L 619 -299 615 -298 601 -297 596 -297 592 -297 577 -303 564 -313 Q 548 -329 548 -350 L 548 -1510 Q 548 -1531 564 -1547 L 566 -1549 577 -1556 591 -1560 601 -1562 619 -1558";
    ctx.fillStyle=tocolor(ctrans.apply([102,51,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 611 -1540 L 624 -1533 Q 634 -1523 634 -1510 L 634 -350 Q 634 -337 624 -327 L 611 -318 611 -1540";
    ctx.fillStyle=tocolor(ctrans.apply([102,102,102,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 586 -321 L 578 -327 Q 568 -337 568 -350 L 568 -1510 Q 568 -1523 578 -1533 L 586 -1538 586 -321";
    ctx.fillStyle=tocolor(ctrans.apply([132,132,132,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 611 -318 L 601 -317 596 -317 586 -321 586 -1538 596 -1541 601 -1542 611 -1540 611 -318";
    ctx.fillStyle=tocolor(ctrans.apply([145,145,145,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape2(ctx,ctrans,frame,ratio,time){
    var pathData="M 638 -420 L 638 -192 Q 634 0 438 0 L -438 0 Q -634 0 -638 -192 L -638 -420 Q -634 -613 -448 -630 L 438 -630 Q 634 -613 638 -420";
    ctx.fillStyle=tocolor(ctrans.apply([145,145,145,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -638 -420 L -638 -475 Q -638 -675 -438 -675 L 438 -675 Q 638 -675 638 -475 L 638 -420 Q 634 -613 438 -630 L -448 -630 Q -634 -613 -638 -420";
    ctx.fillStyle=tocolor(ctrans.apply([170,170,170,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -638 -420 L -638 -475 Q -638 -675 -438 -675 L 438 -675 Q 638 -675 638 -475 L 638 -420 638 -192 Q 634 0 438 0 L -438 0 Q -634 0 -638 -192 L -638 -420 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -338 -59 Q -306 -158 -262 -248 -217 -341 -161 -430 L -79 -558 -422 -558 Q -583 -558 -586 -405 L -586 -450 Q -586 -609 -422 -609 L 418 -609 Q 582 -609 582 -450 L 582 -212 Q 579 -59 418 -59 L -338 -59";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -586 -405 Q -583 -558 -422 -558 L -79 -558 -161 -430 Q -217 -341 -262 -248 -306 -158 -338 -59 L -422 -59 Q -583 -59 -586 -212 L -586 -405";
    ctx.fillStyle=tocolor(ctrans.apply([38,38,38,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape3(ctx,ctrans,frame,ratio,time){
    var pathData="M 58 -323 Q 79 -315 92 -302 L 114 -275 126 -242 Q 135 -206 135 -167 135 -80 105 -39 75 1 1 1 -41 1 -66 -11 -92 -24 -108 -49 -120 -67 -126 -98 -133 -129 -133 -166 -133 -258 -99 -295 -66 -331 3 -331 L 58 -323 M 0 -272 Q -23 -272 -33 -249 -43 -227 -43 -166 -43 -105 -32 -82 -21 -60 1 -60 14 -60 25 -69 35 -79 40 -99 L 44 -164 Q 44 -228 33 -250 22 -272 0 -272";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape4(ctx,ctrans,frame,ratio,time){
    var pathData="M 81 -329 L 81 -2 -12 -2 -12 -217 Q -34 -200 -55 -190 -76 -179 -108 -170 L -108 -243 Q -61 -258 -35 -278 -9 -299 5 -329 L 81 -329";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape5(ctx,ctrans,frame,ratio,time){
    var pathData="M 87 -323 Q 114 -312 129 -289 145 -267 145 -240 145 -210 127 -183 109 -157 63 -125 L 26 -98 4 -79 147 -79 147 -6 -127 -6 Q -122 -46 -98 -81 -74 -116 -9 -163 L 42 -208 Q 54 -223 54 -237 54 -251 43 -262 31 -272 15 -272 -3 -272 -14 -261 -25 -251 -29 -223 L -120 -231 Q -115 -268 -100 -289 -86 -311 -60 -322 L 12 -333 87 -323";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape6(ctx,ctrans,frame,ratio,time){
    var pathData="M 119 -249 Q 119 -228 107 -211 95 -194 72 -181 L 101 -171 126 -145 Q 135 -128 135 -106 135 -78 120 -52 105 -26 77 -12 49 1 3 1 L -68 -9 Q -94 -19 -110 -39 -127 -59 -136 -89 L -45 -101 Q -39 -74 -28 -63 -17 -53 1 -53 19 -53 31 -66 44 -79 44 -101 44 -124 32 -136 20 -148 0 -148 L -30 -143 -25 -207 -13 -206 Q 5 -206 17 -217 29 -228 29 -244 29 -258 20 -267 11 -276 -5 -276 -21 -276 -31 -266 -41 -257 -45 -233 L -131 -248 Q -120 -288 -90 -310 -59 -331 -3 -331 61 -331 90 -308 119 -284 119 -249";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape7(ctx,ctrans,frame,ratio,time){
    var pathData="M 103 -331 L 103 -134 144 -134 144 -64 103 -64 103 -4 24 -4 24 -64 -143 -64 -143 -138 24 -331 103 -331 M 24 -235 L -64 -134 24 -134 24 -235";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape8(ctx,ctrans,frame,ratio,time){
    var pathData="M 105 -191 Q 136 -162 136 -118 136 -86 120 -58 104 -29 76 -14 46 1 1 1 L -54 -4 Q -78 -11 -94 -22 L -120 -50 Q -130 -65 -137 -87 L -45 -97 Q -41 -76 -29 -64 -17 -53 0 -53 19 -53 32 -67 44 -81 44 -109 44 -138 32 -152 19 -165 -2 -165 L -27 -159 -47 -142 -125 -153 -96 -326 120 -326 120 -255 -26 -255 -34 -206 -4 -217 25 -220 Q 75 -220 105 -191";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape9(ctx,ctrans,frame,ratio,time){
    var pathData="M 70 -322 Q 93 -314 108 -296 123 -279 131 -253 L 40 -242 Q 37 -261 28 -269 20 -276 7 -276 -15 -276 -27 -255 -36 -239 -40 -187 -24 -203 -7 -211 11 -219 33 -219 77 -219 108 -188 138 -157 138 -110 138 -78 123 -52 107 -26 80 -12 53 1 12 1 -38 1 -67 -15 -97 -31 -115 -67 -133 -104 -133 -163 -133 -250 -95 -291 -58 -331 8 -331 L 70 -322 M 39 -149 Q 26 -163 8 -163 -11 -163 -24 -150 -37 -136 -37 -110 -37 -84 -24 -69 -10 -54 9 -54 27 -54 39 -68 51 -81 51 -108 51 -135 39 -149";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape10(ctx,ctrans,frame,ratio,time){
    var pathData="M 32 -102 Q 19 -61 15 -4 L -76 -4 Q -66 -83 -42 -136 -19 -190 31 -250 L -132 -250 -132 -326 135 -326 135 -266 Q 100 -235 77 -199 48 -156 32 -102";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape11(ctx,ctrans,frame,ratio,time){
    var pathData="M 0 -277 Q -16 -277 -27 -267 -37 -257 -37 -240 -37 -224 -27 -213 -16 -203 2 -203 17 -203 27 -213 37 -223 37 -239 37 -256 27 -266 16 -277 0 -277 M 112 -204 L 82 -177 Q 109 -165 122 -144 135 -123 135 -98 135 -74 124 -53 113 -32 96 -21 80 -9 55 -4 L 3 1 -77 -11 Q -105 -23 -119 -46 -133 -70 -133 -99 -133 -127 -120 -147 -106 -166 -78 -177 -100 -188 -110 -202 -123 -221 -123 -246 -123 -286 -84 -312 -54 -331 -4 -331 61 -331 93 -307 124 -282 124 -245 124 -223 112 -204 M 0 -150 Q -17 -150 -29 -137 -42 -124 -42 -102 -42 -80 -29 -67 -16 -53 1 -53 18 -53 31 -67 44 -81 44 -102 44 -123 31 -137 17 -150 0 -150";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape12(ctx,ctrans,frame,ratio,time){
    var pathData="M 39 -220 Q 39 -246 25 -261 12 -276 -7 -276 -25 -276 -37 -262 -49 -249 -49 -222 -49 -195 -37 -181 -25 -166 -6 -166 13 -166 26 -180 39 -194 39 -220 M 9 -119 L -31 -111 Q -75 -111 -106 -142 -136 -173 -136 -220 -136 -252 -121 -278 -105 -304 -78 -318 -51 -331 -10 -331 39 -331 69 -315 99 -298 117 -262 134 -226 134 -167 134 -80 97 -39 60 1 -7 1 L -68 -7 -106 -33 Q -121 -51 -129 -76 L -38 -87 Q -35 -69 -26 -61 -18 -53 -6 -53 16 -53 29 -75 38 -91 42 -143 L 9 -119";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function sprite13(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 10;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape3",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 1:
            place("shape4",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 2:
            place("shape5",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 3:
            place("shape6",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 4:
            place("shape7",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 5:
            place("shape8",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 6:
            place("shape9",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 7:
            place("shape10",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 8:
            place("shape11",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 9:
            place("shape12",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
    }
}

function sprite14(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 1;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape2",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            place("sprite13",canvas,ctx,[1.0,0.0,0.0,1.0,-326.0,-173.0],ctrans,1,(0+time)%10,0,time);
            place("sprite13",canvas,ctx,[1.0,0.0,0.0,1.0,-12.0,-173.0],ctrans,1,(0+time)%10,0,time);
            place("sprite13",canvas,ctx,[1.0,0.0,0.0,1.0,301.0,-173.0],ctrans,1,(0+time)%10,0,time);
            break;
    }
}

function shape15(ctx,ctrans,frame,ratio,time){
    var pathData="M 493 646 Q 423 680 389 650 355 619 375 540 397 461 461 381 526 301 596 267 666 233 701 263 735 295 714 373 693 452 629 532 564 612 493 646";
    ctx.fillStyle=tocolor(ctrans.apply([51,51,51,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 271 -160 L 298 -167 299 -166 Q 333 -168 362 -140 L 557 32 572 52 Q 591 86 571 123 L 532 197 523 218 514 229 452 345 464 346 Q 472 351 471 361 L 483 362 Q 491 367 490 378 L 490 380 Q 512 358 538 348 576 334 599 353 623 371 618 411 611 449 584 487 555 524 518 538 480 551 456 533 433 515 439 475 443 443 463 413 L 463 411 463 410 453 407 452 407 Q 446 402 446 393 L 434 392 429 387 427 390 427 391 399 417 389 424 388 424 366 435 197 516 193 518 191 518 166 522 153 522 151 521 Q 126 518 106 498 L 84 479 -38 524 -79 523 -78 503 -78 504 -76 497 -77 495 -77 494 -137 333 -138 333 Q -146 308 -142 294 L -143 296 -133 277 Q -141 251 -124 222 L -22 15 0 -20 Q 29 -57 71 -72 L 271 -160 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 451 489 Q 450 463 460 461 457 477 464 492 473 512 493 508 L 491 527 Q 480 533 466 523 453 513 451 489 M 514 529 Q 547 515 576 480 603 445 607 409 612 375 592 361 L 541 358 Q 508 371 481 405 453 440 449 477 444 510 463 525 L 514 529 M 515 415 L 510 387 509 381 Q 533 361 561 356 L 550 408 Q 536 456 529 452 520 448 517 436 L 515 415";
    ctx.fillStyle=tocolor(ctrans.apply([236,28,36,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 515 415 L 517 436 Q 520 448 529 452 536 456 550 408 L 561 356 Q 533 361 509 381 L 510 387 515 415";
    ctx.fillStyle=tocolor(ctrans.apply([144,17,22,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 451 489 Q 453 513 466 523 480 533 491 527 L 493 508 Q 473 512 464 492 457 477 460 461 450 463 451 489";
    ctx.fillStyle=tocolor(ctrans.apply([243,113,118,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 514 529 L 463 525 Q 444 510 449 477 453 440 481 405 508 371 541 358 L 592 361 Q 612 375 607 409 603 445 576 480 547 515 514 529 M 456 533 Q 480 551 518 538 555 524 584 487 611 449 618 411 623 371 599 353 576 334 538 348 501 362 473 399 444 436 439 475 433 515 456 533";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 497 436 L 508 428 511 416 510 409 503 409 494 418 488 430 490 437 497 436";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 486 411 L 485 412 Q 479 420 478 430 478 440 484 445 L 501 446 516 434 521 416 Q 523 406 515 401 L 515 400 Q 509 396 499 400 L 486 411 M 497 436 L 490 437 488 430 494 418 503 409 510 409 511 416 508 428 497 436";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 492 408 L 497 397 495 391 488 391 478 399 Q 473 404 473 411 L 475 417 475 418 482 418 492 409 492 408";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 463 411 L 463 410 Q 462 422 469 426 L 486 427 500 415 Q 507 407 506 397 507 387 500 382 L 484 381 Q 475 384 469 393 L 463 411 M 492 408 L 492 409 482 418 475 418 475 417 473 411 Q 473 404 478 399 L 488 391 495 391 497 397 492 408";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 458 399 L 466 399 475 391 480 378 481 377 477 371 472 372 Q 465 374 461 380 L 457 392 458 398 458 399";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 453 374 Q 446 382 446 392 L 446 391 Q 445 401 452 407 L 453 407 470 408 484 396 490 378 Q 491 367 483 362 476 358 468 362 L 453 374 M 458 399 L 458 398 457 392 461 380 Q 465 374 472 372 L 477 371 481 377 480 378 475 391 466 399 458 399";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 452 356 Q 446 358 442 365 L 438 376 439 383 446 382 457 374 461 361 458 355 452 356";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 452 356 L 458 355 461 361 457 374 446 382 439 383 438 376 442 365 Q 446 358 452 356 M 464 346 Q 457 342 448 346 440 349 434 358 427 367 427 376 L 427 375 Q 426 386 434 392 L 451 391 450 392 465 379 471 362 Q 472 351 464 346";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 391 409 L 393 408 418 385 562 118 Q 579 86 564 56 L 550 40 356 -133 Q 330 -156 300 -156 L 299 -156 274 -151 75 -62 Q 35 -48 8 -13 L -13 19 -13 20 -115 228 Q -134 259 -117 286 L -113 293 -114 293 -113 293 97 203 111 185 Q 128 171 143 182 L 391 409 M 190 508 L 191 507 191 503 190 508 M 156 168 L 144 157 298 -124 156 168";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 156 168 L 298 -124 144 157 156 168";
    ctx.fillStyle=tocolor(ctrans.apply([254,230,162,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -113 293 L -97 308 -96 308 113 490 Q 130 507 152 512 L 156 512 166 512 187 509 190 508 191 503 191 507 361 426 362 426 382 416 383 415 391 409 143 182 Q 128 171 111 185 L 97 203 -113 293";
    ctx.fillStyle=tocolor(ctrans.apply([217,158,40,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -113 293 L -114 293 -113 293 -117 286 Q -134 259 -115 228 L -13 20 -13 19 8 -13 Q 35 -48 75 -62 L 274 -151 299 -156 300 -156 Q 330 -156 356 -133 L 550 40 564 56 Q 579 86 562 118 L 418 385 393 408 391 409 383 415 382 416 362 426 361 426 191 507 190 508 187 509 166 512 156 512 152 512 Q 130 507 113 490 L -96 308 -97 308 -113 293 M 71 -72 Q 29 -57 0 -20 L -22 15 -124 222 Q -146 260 -126 292 L -122 299 -121 299 -102 317 106 498 Q 126 518 151 521 L 153 522 166 522 191 518 193 518 197 516 366 435 388 424 389 424 399 417 427 391 427 390 571 123 Q 591 86 572 52 L 557 32 362 -140 Q 333 -168 299 -166 L 298 -167 271 -160 71 -72";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 482 83 Q 483 96 493 104 502 114 514 115 L 534 108 541 88 Q 540 76 531 67 522 57 509 56 498 55 490 63 482 71 482 83";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 386 -45 Q 380 -41 383 -29 L 393 -3 395 -1 398 -1 399 -2 398 -6 390 -30 390 -42 399 -43 401 -44 403 -46 403 -48 400 -50 Q 390 -52 386 -45";
    ctx.fillStyle=tocolor(ctrans.apply([49,29,16,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 225 214 L 227 215 231 215 233 213 Q 234 202 251 197 L 279 198 281 198 284 196 284 194 282 191 Q 270 184 250 191 228 196 225 211 L 225 214";
    ctx.fillStyle=tocolor(ctrans.apply([49,29,16,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 210 493 Q 259 469 309 446 L 150 188 133 461 210 493";
    ctx.fillStyle=tocolor(ctrans.apply([158,109,41,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 214 381 L 212 376 144 206 143 206 Q 136 183 118 181 L 92 184 -97 266 Q -128 277 -133 297 -135 308 -129 329 L -68 489 -67 494 214 381";
    ctx.fillStyle=tocolor(ctrans.apply([253,190,16,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -67 494 L -65 496 -68 507 -70 519 -70 518 -42 514 -41 514 184 430 184 431 208 409 Q 216 394 214 382 L 214 381 -67 494";
    ctx.fillStyle=tocolor(ctrans.apply([193,146,12,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -101 256 Q -137 270 -143 296 L -142 294 Q -146 308 -138 333 L -137 333 -77 494 -77 495 -76 497 -78 504 -78 503 -79 523 -38 524 188 440 Q 207 432 217 413 228 394 222 377 L 223 376 222 375 221 374 153 202 Q 144 174 119 170 104 167 89 175 L -101 256 M -67 494 L -68 489 -129 329 Q -135 308 -133 297 -128 277 -97 266 L 92 184 118 181 Q 136 183 143 206 L 144 206 212 376 214 381 214 382 Q 216 394 208 409 L 184 431 184 430 -41 514 -42 514 -70 518 -70 519 -68 507 -65 496 -67 494";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 455 232 L 456 253 469 242 455 232";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 511 170 L 525 179 546 138 539 132 511 170";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 521 215 Q 530 201 528 185 525 169 509 165 L 453 254 Q 469 253 490 240 L 521 215";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 448 252 L 446 256 448 259 453 261 492 246 523 218 Q 534 203 531 186 528 165 508 161 L 504 162 503 166 503 168 506 171 Q 519 174 522 187 524 200 515 212 L 486 237 451 250 Q 448 249 448 252";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 439 236 L 437 239 436 242 438 246 449 258 450 259 449 274 448 277 451 281 455 281 458 279 Q 465 266 459 255 455 243 444 237 L 439 236";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 388 261 Q 374 261 366 270 358 280 360 293 361 306 372 315 383 326 396 325 409 326 417 316 426 307 425 294 423 281 412 272 401 263 388 261";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function sprite16(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 1;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape15",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
    }
}

function shape17(ctx,ctrans,frame,ratio,time){
    var pathData="M -153 -146 Q -87 -113 -8 -104 127 -89 240 -151 L 281 2 -186 8 -153 -146";
    ctx.fillStyle=tocolor(ctrans.apply([153,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -164 -740 L -130 -592 -205 -585 -140 -482 -199 -378 -121 -285 -97 -423 -118 -476 -70 -533 -109 -575 -68 -671 -45 -648 9 -638 0 -614 -86 -593 -63 -554 2 -540 -8 -514 -89 -499 -58 -276 -20 -305 -7 -342 49 -392 71 -370 34 -305 116 -340 220 -280 Q 125 -210 6 -223 -119 -238 -198 -335 -277 -431 -262 -553 -250 -667 -164 -740 M -151 -751 Q -53 -828 70 -813 195 -799 274 -702 L 275 -702 Q 351 -606 339 -484 328 -390 268 -323 L 227 -286 221 -281 290 -504 201 -517 196 -549 185 -558 293 -562 271 -608 209 -619 197 -645 288 -664 262 -704 213 -710 173 -765 123 -703 86 -702 68 -740 38 -766 -5 -700 -59 -691 -160 -744 -151 -751 M 149 -394 L 186 -357 106 -345 149 -394 M 180 -471 L 221 -461 198 -419 151 -437 180 -471 M -28 -457 L 17 -459 -7 -388 -28 -457 M 135 -564 L 111 -520 75 -525 62 -559 135 -564 M 79 -474 L 126 -469 94 -420 59 -437 79 -474 M 130 -616 L 71 -609 72 -649 135 -650 130 -616";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -164 -740 Q -250 -667 -262 -553 -277 -431 -198 -335 -119 -238 6 -223 125 -210 220 -280 L 116 -340 34 -305 71 -370 49 -392 -7 -342 -20 -305 -58 -276 -89 -499 -8 -514 2 -540 -63 -554 -86 -593 0 -614 9 -638 -45 -648 -68 -671 -109 -575 -70 -533 -118 -476 -97 -423 -121 -285 -199 -378 -140 -482 -205 -585 -130 -592 -164 -740 M -151 -751 L -160 -744 -59 -691 -5 -700 38 -766 68 -740 86 -702 123 -703 173 -765 213 -710 262 -704 288 -664 197 -645 209 -619 271 -608 293 -562 185 -558 196 -549 201 -517 290 -504 221 -281 227 -286 268 -323 Q 328 -390 339 -484 351 -606 275 -702 L 274 -702 Q 195 -799 70 -813 -53 -828 -151 -751 M -153 -146 Q -231 -186 -291 -259 -401 -395 -381 -566 L -381 -567 Q -363 -739 -225 -846 -89 -952 84 -932 257 -913 368 -778 L 368 -777 Q 476 -642 458 -470 442 -338 358 -243 L 357 -241 301 -192 Q 271 -169 240 -151 127 -89 -8 -104 -87 -113 -153 -146 M 130 -616 L 135 -650 72 -649 71 -609 130 -616 M 79 -474 L 59 -437 94 -420 126 -469 79 -474 M 135 -564 L 62 -559 75 -525 111 -520 135 -564 M -28 -457 L -7 -388 17 -459 -28 -457 M 180 -471 L 151 -437 198 -419 221 -461 180 -471 M 149 -394 L 106 -345 186 -357 149 -394";
    ctx.fillStyle=tocolor(ctrans.apply([242,51,4,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 240 -151 Q 271 -169 301 -192 L 357 -241 358 -243 Q 442 -338 458 -470 476 -642 368 -777 L 368 -778 Q 257 -913 84 -932 -89 -952 -225 -846 -363 -739 -381 -567 L -381 -566 Q -401 -395 -291 -259 -231 -186 -153 -146 -87 -113 -8 -104 127 -89 240 -151 L 281 2 -186 8 -153 -146";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function sprite18(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 1;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape17",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
    }
}

function shape19(ctx,ctrans,frame,ratio,time){
    var pathData="M -240 -346 L -255 -360 Q -285 -392 -239 -405 L -239 -406 -97 -425 -46 -551 6 -552 62 -415 206 -403 Q 248 -389 222 -357 L 221 -356 196 -334 Q -37 -477 -240 -346 M -25 -506 L -51 -435 -25 -506";
    ctx.fillStyle=tocolor(ctrans.apply([242,51,4,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -121 -116 L -144 -102 Q -179 -89 -180 -127 L -181 -128 -178 -145 -147 -179 -106 -150 -42 -210 -84 -248 -83 -248 -125 -323 -37 -333 -30 -371 -27 -362 Q -23 -356 -22 -347 L -20 -338 -18 -335 47 -342 98 -276 85 -167 -14 -199 -121 -116 M 57 -275 L 55 -292 55 -304 54 -315 Q 46 -330 21 -325 L 16 -324 Q -12 -319 -17 -329 L -20 -338 -17 -329 Q -12 -319 16 -324 L 21 -325 Q 46 -330 54 -315 L 55 -304 55 -292 57 -275";
    ctx.fillStyle=tocolor(ctrans.apply([254,126,95,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 196 -334 L 111 -260 139 -134 Q 138 -97 102 -100 L 101 -99 -13 -176 -121 -116 -14 -199 85 -167 98 -276 47 -342 -18 -335 -20 -338 -22 -347 Q -23 -356 -27 -362 L -30 -371 -37 -333 -125 -323 -83 -248 -84 -248 -96 -258 -147 -179 -178 -145 -156 -277 -240 -346 Q -37 -477 196 -334 M -30 -371 L -40 -377 -65 -374 -81 -363 -65 -374 -40 -377 -30 -371";
    ctx.fillStyle=tocolor(ctrans.apply([253,92,53,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -147 -179 L -96 -258 -84 -248 -42 -210 -106 -150 -147 -179";
    ctx.fillStyle=tocolor(ctrans.apply([255,204,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -240 -346 L -255 -360 Q -285 -392 -239 -405 L -239 -406 -97 -425 -46 -551 6 -552 62 -415 206 -403 Q 248 -389 222 -357 L 221 -356 196 -334 111 -260 139 -134 Q 138 -97 102 -100 L 101 -99 -13 -176 -121 -116 -144 -102 Q -179 -89 -180 -127 L -181 -128 -178 -145 -156 -277 -240 -346";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -20 -338 L -17 -329 Q -12 -319 16 -324 L 21 -325 Q 46 -330 54 -315 L 55 -304 55 -292 57 -275 M -81 -363 L -65 -374 -40 -377 -30 -371 -27 -362 Q -23 -356 -22 -347 L -20 -338";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([254,171,171,1]));
    ctx.lineWidth=3.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -51 -435 L -25 -506";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([254,130,78,1]));
    ctx.lineWidth=3.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function sprite20(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 1;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape19",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
    }
}

function shape21(ctx,ctrans,frame,ratio,time){
    var pathData="M -2242 -1296 L 1654 -1296 1654 403 -2242 403 -2242 -1296";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function button22(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 4;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            break;
    }
}

function sprite23(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 1;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape1",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            place("sprite14",canvas,ctx,[1.0,0.0,0.0,1.0,194.0,-800.0],ctrans,1,(0+time)%1,0,time);
            place("sprite16",canvas,ctx,[-0.3497772216796875,0.4104156494140625,0.4104156494140625,0.3497772216796875,1802.0,-775.0],ctrans,1,(0+time)%1,0,time);
            place("sprite16",canvas,ctx,[-0.3497772216796875,0.4104156494140625,0.4104156494140625,0.3497772216796875,2313.0,-768.0],ctrans,1,(0+time)%1,0,time);
            place("sprite16",canvas,ctx,[-0.3497772216796875,0.4104156494140625,0.4104156494140625,0.3497772216796875,2839.0,-775.0],ctrans,1,(0+time)%1,0,time);
            place("sprite16",canvas,ctx,[-0.3497772216796875,0.4104156494140625,0.4104156494140625,0.3497772216796875,1252.0,-775.0],ctrans,1,(0+time)%1,0,time);
            place("sprite18",canvas,ctx,[0.9992828369140625,0.0,0.0,0.9985504150390625,1893.0,-215.0],ctrans,1,(0+time)%1,0,time);
            place("sprite20",canvas,ctx,[1.0,0.0,0.0,1.0,248.0,-205.0],ctrans,1,(0+time)%1,0,time);
            place("button22",canvas,ctx,[1.0,0.0,0.0,1.0,1745.0,-318.0],ctrans,1,0,0,time);
            break;
    }
}

var imageObj24 = document.createElement("img");
imageObj24.src="data:image/PNG;base64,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";
function image24(ctx,ctrans,frame,ratio,time){
    var pathData="M 0 0 L 0 2360 1840 2360 1840 0 0 0";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,0,0);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj24);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
}

function shape25(ctx,ctrans,frame,ratio,time){
    var pathData="M 18378 11314 L -173 11314 -173 -42 18378 -42 18378 11314";
    ctx.fillStyle=tocolor(ctrans.apply([171,216,245,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1230 7801 Q 1272 7764 1332 7764 1392 7764 1434 7801 1463 7826 1472 7859 1531 7821 1609 7821 L 1674 7829 1705 7839 1735 7853 1771 7878 1786 7893 Q 1818 7925 1830 7964 L 1832 7972 1837 8009 1845 8002 Q 1897 7957 1970 7957 2042 7957 2094 8002 2145 8048 2145 8112 2145 8176 2094 8221 L 2081 8232 2100 8238 Q 2123 8247 2142 8264 L 2152 8274 2159 8283 Q 2159 8247 2179 8218 L 2202 8193 2202 8192 Q 2244 8155 2304 8155 L 2345 8160 2346 8160 2365 8166 2370 8168 2387 8151 2388 8151 Q 2455 8095 2550 8095 L 2615 8102 2645 8112 2676 8126 2711 8151 2727 8166 Q 2758 8198 2770 8237 L 2772 8245 2778 8288 2778 8296 2778 8297 2770 8341 Q 2828 8343 2870 8380 2897 8404 2908 8433 2915 8454 2915 8477 2915 8501 3006 8995 L -88 8995 -88 8337 Q -88 8257 -24 8200 40 8144 131 8144 L 203 8154 Q 204 8103 234 8062 248 8042 269 8024 L 270 8023 Q 337 7967 431 7967 L 496 7974 497 7974 527 7984 558 7998 593 8023 609 8038 Q 637 8067 650 8102 688 8075 739 8075 L 780 8080 800 8087 819 8096 814 8063 Q 814 8010 857 7973 899 7936 959 7936 1019 7936 1062 7973 1092 8000 1100 8034 L 1104 8031 Q 1147 7994 1206 7994 L 1262 8003 1230 7981 Q 1187 7944 1187 7891 1187 7838 1230 7801 M 2184 8354 L 2184 8360 2187 8358 2184 8354 M 1066 8152 L 1065 8150 1062 8153 1066 8152";
    var grd=ctx.createLinearGradient(1416.0,8133.0,1416.0,8357.0);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.0])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3126 8284 Q 3085 8284 3055 8258 3026 8232 3026 8195 3026 8159 3055 8133 3085 8107 3126 8107 3168 8107 3197 8133 3227 8159 3227 8195 3227 8232 3197 8258 3168 8284 3126 8284";
    var grd=ctx.createLinearGradient(1388.0,7977.0,1388.0,8201.0);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.5019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3909 9365 Q 3946 9373 3981 9388 4019 9402 4054 9422 4098 9448 4138 9482 L 4176 9517 Q 4251 9593 4279 9687 L 4284 9705 Q 4295 9748 4297 9795 L 4315 9777 Q 4438 9669 4612 9669 4785 9669 4909 9777 5031 9885 5031 10039 5031 10192 4909 10299 L 4877 10325 4923 10340 Q 4977 10361 5023 10401 L 5047 10424 5064 10445 Q 5064 10360 5111 10291 5132 10259 5165 10231 L 5165 10230 Q 5266 10141 5409 10141 L 5507 10153 5508 10154 5553 10168 5565 10173 5607 10133 5609 10132 Q 5768 9997 5993 9997 6076 9997 6148 10015 L 6149 10015 Q 6187 10024 6221 10038 6259 10053 6295 10073 L 6379 10132 6416 10167 Q 6491 10244 6519 10337 L 6524 10355 Q 6537 10404 6537 10458 L 6537 10478 6537 10479 Q 6534 10534 6518 10584 6657 10590 6757 10678 6820 10734 6846 10803 6865 10853 6865 10909 6865 10965 6846 11014 7021 11218 7020 11408 L -402 11408 -288 10577 -288 10574 Q -288 10384 -135 10249 17 10115 233 10115 324 10115 405 10140 409 10018 478 9920 512 9871 563 9828 L 564 9827 Q 723 9692 948 9692 1031 9692 1104 9710 L 1105 9710 1177 9733 Q 1215 9748 1250 9768 L 1334 9827 1371 9862 Q 1439 9932 1469 10016 1560 9951 1682 9951 L 1780 9963 Q 1804 9969 1826 9978 L 1873 10001 Q 1861 9964 1861 9922 1861 9796 1962 9707 2063 9619 2206 9619 2349 9619 2450 9707 2522 9771 2542 9854 L 2551 9846 Q 2652 9757 2795 9757 2866 9757 2927 9780 2886 9759 2850 9727 2749 9638 2749 9512 2749 9387 2850 9298 2951 9209 3093 9209 3236 9209 3337 9298 3407 9359 3428 9437 3568 9346 3753 9346 3835 9346 3908 9364 L 3909 9365 M 5123 10616 L 5123 10629 5123 10630 5130 10625 5123 10616 M 2460 10135 L 2459 10129 2450 10137 2460 10135";
    var grd=ctx.createLinearGradient(3241.0,9409.0,3241.0,10591.0);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(0.803921568627451,tocolor(ctrans.apply([255,255,255,0.0])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 7606 10238 Q 7606 10325 7536 10387 7466 10448 7367 10448 7268 10448 7198 10387 7128 10325 7128 10238 7128 10150 7198 10089 7268 10027 7367 10027 7466 10027 7536 10089 7606 10150 7606 10238";
    var grd=ctx.createLinearGradient(3241.0,9409.0,3241.0,10591.0);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.5019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 13642 7299 Q 13816 7452 13816 7667 13816 7883 13642 8036 13580 8091 13509 8126 13613 8087 13737 8087 13982 8087 14156 8240 L 14172 8253 Q 14207 8111 14331 8002 14505 7849 14751 7849 14997 7849 15171 8002 15344 8154 15344 8370 15344 8442 15325 8506 15364 8484 15406 8467 15443 8451 15484 8441 L 15485 8441 Q 15564 8420 15654 8420 15864 8420 16020 8531 16072 8388 16189 8268 16219 8237 16254 8207 16323 8150 16398 8106 16459 8071 16524 8046 16584 8022 16648 8007 L 16650 8006 Q 16775 7976 16917 7976 17305 7976 17579 8207 L 17582 8209 Q 17668 8283 17727 8366 17847 8535 17853 8743 18224 8626 18399 8865 L 18399 11310 6038 11523 Q 6012 10494 6758 10243 6726 10158 6726 10062 6726 9966 6758 9882 6803 9763 6912 9667 7085 9516 7324 9506 7296 9420 7291 9325 L 7291 9323 7291 9290 Q 7291 9197 7313 9113 L 7321 9083 Q 7370 8922 7499 8790 L 7564 8730 Q 7633 8673 7708 8629 7769 8594 7835 8569 7894 8545 7959 8530 L 7960 8529 Q 8085 8499 8227 8499 8615 8499 8890 8730 L 8892 8732 8965 8801 8986 8793 Q 9023 8777 9064 8767 L 9065 8767 Q 9144 8746 9234 8746 9480 8746 9654 8899 L 9655 8900 Q 9710 8949 9747 9003 9828 9121 9828 9267 L 9858 9232 9899 9192 Q 9977 9123 10070 9086 10109 9070 10149 9060 L 10096 9017 Q 9885 8833 9885 8570 9885 8307 10096 8121 10308 7936 10606 7936 10906 7936 11117 8121 L 11150 8152 Q 11153 8071 11172 7997 L 11180 7967 Q 11229 7806 11358 7675 L 11423 7614 Q 11492 7556 11567 7513 11628 7478 11694 7453 11753 7429 11818 7414 L 11819 7413 Q 11944 7382 12086 7382 12405 7382 12646 7538 12683 7404 12802 7299 12977 7147 13222 7147 13468 7147 13642 7299 M 14316 8725 L 14314 8735 14331 8738 14316 8725 M 7998 10059 L 7998 10062 7999 10059 7998 10059 M 9727 9584 L 9727 9582 9726 9560 9714 9575 9727 9584";
    var grd=ctx.createLinearGradient(12991.0,8019.25,12991.0,8934.75);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.3019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 6153 8656 Q 6273 8762 6273 8911 6273 9061 6153 9167 6032 9273 5861 9273 5691 9273 5570 9167 5449 9061 5449 8911 5449 8762 5570 8656 5691 8550 5861 8550 6032 8550 6153 8656";
    var grd=ctx.createLinearGradient(12991.0,8019.25,12991.0,8934.75);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.5019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 13973 10794 L 13974 10795 14019 10809 14031 10814 14073 10774 14075 10773 Q 14234 10638 14459 10638 14542 10638 14614 10656 L 14615 10656 14687 10679 14761 10714 14845 10773 14882 10808 Q 14957 10885 14985 10978 L 14990 10996 Q 15003 11045 15003 11099 L 15003 11119 15003 11120 Q 15000 11175 14984 11225 15123 11231 15223 11319 L 15263 11360 8159 11360 8178 11218 8178 11215 Q 8178 11025 8331 10890 8483 10756 8699 10756 8790 10756 8871 10781 8875 10659 8944 10561 8978 10512 9029 10469 L 9030 10468 Q 9189 10333 9414 10333 9497 10333 9570 10351 L 9571 10351 Q 9608 10360 9643 10374 9681 10389 9716 10409 9759 10435 9800 10468 L 9837 10503 Q 9905 10573 9935 10657 10026 10592 10148 10592 L 10246 10604 10292 10619 10339 10642 Q 10327 10605 10327 10563 10327 10437 10428 10348 10529 10260 10672 10260 10815 10260 10916 10348 10988 10412 11008 10495 L 11017 10487 Q 11118 10398 11261 10398 11332 10398 11393 10421 11352 10400 11316 10368 11215 10279 11215 10153 11215 10028 11316 9939 11417 9850 11559 9850 11702 9850 11803 9939 11873 10000 11894 10078 12034 9987 12219 9987 12301 9987 12374 10005 L 12375 10006 Q 12412 10014 12447 10029 12485 10043 12520 10063 L 12604 10123 12642 10158 Q 12717 10234 12745 10328 L 12750 10346 Q 12761 10389 12763 10436 L 12781 10418 Q 12904 10310 13078 10310 13251 10310 13375 10418 13497 10526 13497 10680 13497 10833 13375 10940 L 13343 10966 13389 10981 Q 13443 11002 13489 11042 L 13513 11065 13530 11086 Q 13530 11001 13577 10932 13598 10900 13631 10872 L 13631 10871 Q 13732 10782 13875 10782 L 13973 10794 M 13589 11257 L 13589 11270 13589 11271 13596 11266 13589 11257 M 15833 10668 Q 15932 10668 16002 10730 16072 10791 16072 10879 16072 10966 16002 11028 15932 11089 15833 11089 15734 11089 15664 11028 15594 10966 15594 10879 15594 10791 15664 10730 15734 10668 15833 10668 M 10916 10778 L 10926 10776 10925 10770 10916 10778";
    var grd=ctx.createLinearGradient(11694.0,10359.25,11694.0,10892.75);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.5019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 15406 627 L 15436 637 15467 651 15502 676 15518 691 Q 15549 723 15561 762 L 15563 770 15569 813 15569 821 15569 822 15561 866 Q 15619 868 15661 905 15688 929 15699 958 15706 979 15706 1002 15706 1026 15797 1520 L 12703 1520 12703 862 Q 12703 782 12767 725 12831 669 12922 669 L 12994 679 Q 12995 628 13025 587 13039 567 13060 549 L 13061 548 Q 13128 492 13222 492 L 13287 499 13288 499 13318 509 13349 523 13384 548 13400 563 Q 13428 592 13441 627 13479 600 13530 600 L 13571 605 13591 612 13610 621 13605 588 Q 13605 535 13648 498 13690 461 13750 461 13810 461 13853 498 13883 525 13891 559 L 13895 556 Q 13938 519 13997 519 L 14053 528 14021 506 Q 13978 469 13978 416 13978 363 14021 326 14063 289 14123 289 14183 289 14225 326 14254 351 14263 384 14322 346 14400 346 L 14465 354 14496 364 14526 378 14562 403 14577 418 Q 14609 450 14621 489 L 14623 497 14628 534 14636 527 Q 14688 482 14761 482 14833 482 14885 527 14936 573 14936 637 14936 701 14885 746 L 14872 757 14891 763 14933 789 14943 799 14950 808 Q 14950 772 14970 743 L 14993 718 14993 717 Q 15035 680 15095 680 L 15136 685 15137 685 15156 691 15161 693 15178 676 15179 676 Q 15246 620 15341 620 L 15406 627 M 14978 883 L 14975 879 14975 885 14978 883 M 13853 678 L 13857 677 13856 675 13853 678";
    var grd=ctx.createLinearGradient(14207.0,658.0,14207.0,882.0);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.0])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 15817 720 Q 15817 684 15846 658 15876 632 15917 632 15959 632 15988 658 16018 684 16018 720 16018 757 15988 783 15959 809 15917 809 15876 809 15846 783 15817 757 15817 720";
    var grd=ctx.createLinearGradient(14179.0,502.0,14179.0,726.0);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.5019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 16837 8527 L 18677 8527 18677 10887 16837 10887 16837 8527";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,16837,8527);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj24);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
    var pathData="M 5930 769 Q 5889 810 5831 810 L 4611 810 Q 4553 810 4512 769 4471 728 4471 670 L 4471 540 Q 4471 482 4512 441 4553 400 4611 400 L 5831 400 Q 5889 400 5930 441 5971 482 5971 540 L 5971 670 Q 5971 728 5930 769";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function font26(ctx,ch,textColor){
    defaultFill = textColor;
    switch(ch){
        case "况":
            var pathData="M 3040 -15840 Q 2480 -15440 1680 -14720 3440 -12880 4400 -11040 5040 -11600 5920 -12160 5120 -13280 4320 -14280 3520 -15280 3040 -15840 M 6480 -7040 Q 5920 -7360 5120 -8000 2560 -3120 960 -960 1680 -560 2480 0 3040 -880 4320 -3200 5600 -5520 6480 -7040 M 15680 -8880 L 9120 -8880 9120 -14320 15680 -14320 15680 -8880 M 17440 -15600 L 7440 -15600 Q 7520 -14480 7520 -11760 7520 -9120 7440 -7600 L 9600 -7600 Q 9600 -1200 4080 480 4880 1200 5120 2000 11200 -480 11120 -7600 L 13120 -7600 13120 -640 Q 13120 960 14200 1160 15280 1360 16560 1320 17840 1280 18480 920 19120 560 19680 -1920 18720 -2160 17840 -2640 17760 -1120 17600 -600 17440 -80 16640 -40 15840 0 15240 -80 14640 -160 14640 -1280 L 14640 -7600 17440 -7600 Q 17360 -9120 17360 -11760 17360 -14400 17440 -15600";
            ctx.fillStyle=defaultFill;
            drawPath(ctx,pathData,false);
            ctx.fill("evenodd");
            break;
        case "台":
            var pathData="M 15200 -880 L 5360 -880 5360 -4960 15200 -4960 15200 -880 M 10400 -15680 Q 9600 -16000 8480 -16880 6960 -14080 5080 -12160 3200 -10240 2080 -9920 2560 -9360 2880 -7840 4400 -8400 8280 -8680 12160 -8960 16160 -9200 16800 -8640 17520 -7520 18160 -8240 19040 -8720 16720 -11360 13680 -14480 13040 -13680 12400 -13280 14400 -11520 15040 -10560 11760 -10320 9520 -10200 7280 -10080 5120 -10000 7360 -12320 8560 -13760 9760 -15200 10400 -15680 M 16960 -6480 L 3600 -6480 Q 3680 -4400 3680 -1840 3680 640 3600 1840 L 5360 1840 5360 640 15200 640 15200 1760 16960 1760 Q 16880 320 16880 -2320 16880 -5040 16960 -6480";
            ctx.fillStyle=defaultFill;
            drawPath(ctx,pathData,false);
            ctx.fill("evenodd");
            break;
        case "在":
            var pathData="M 11840 -7200 L 10320 -7200 Q 8880 -7200 7520 -7280 L 7520 -5760 Q 8880 -5840 10320 -5840 L 11840 -5840 11840 -480 10000 -480 Q 7920 -480 6720 -560 L 6720 880 Q 7920 800 10000 800 L 16480 800 Q 18000 800 19200 880 L 19200 -560 Q 18000 -480 16480 -480 L 13440 -480 13440 -5840 15280 -5840 Q 16720 -5840 17920 -5760 L 17920 -7280 Q 16720 -7200 15280 -7200 L 13440 -7200 13440 -8320 Q 13440 -9920 13520 -10880 L 11760 -10880 Q 11840 -9920 11840 -8320 L 11840 -7200 M 7760 -13440 L 5360 -13440 Q 3520 -13440 2000 -13520 L 2000 -12000 Q 3440 -12080 5360 -12080 L 7280 -12080 Q 6960 -11280 6520 -10480 6080 -9680 5520 -9040 L 4240 -9040 Q 4320 -8320 4320 -7600 3520 -6560 2560 -5760 1600 -4960 640 -4400 1440 -3920 2000 -3200 3040 -4000 4320 -5200 L 4320 -1040 Q 4320 560 4240 2080 L 5920 2080 Q 5840 560 5840 -1040 L 5840 -6640 Q 7040 -8240 7800 -9600 8560 -10960 9040 -12080 L 16000 -12080 Q 17680 -12080 19040 -12000 L 19040 -13520 Q 17680 -13440 16000 -13440 L 9520 -13440 Q 9920 -14640 10080 -15080 10240 -15520 10640 -16320 9760 -16560 8640 -16800 8560 -16000 8320 -15240 8080 -14480 7760 -13440";
            ctx.fillStyle=defaultFill;
            drawPath(ctx,pathData,false);
            ctx.fill("evenodd");
            break;
        case "已":
            var pathData="M 16880 -15120 L 6160 -15120 Q 4400 -15120 2080 -15200 L 2080 -13600 Q 4400 -13680 6240 -13680 L 15120 -13680 15120 -8640 4640 -8640 Q 4640 -9760 4720 -10880 L 2800 -10880 Q 2880 -8720 2880 -7920 L 2880 -1040 Q 2720 1520 5600 1440 L 16320 1440 Q 17440 1360 18040 600 18640 -160 19120 -2320 18000 -2640 17120 -3200 16880 -960 16360 -480 15840 0 14480 -80 L 6560 -80 Q 4400 0 4560 -1920 L 4560 -7280 15120 -7280 15120 -6080 16880 -6080 Q 16800 -7680 16800 -9360 L 16800 -12320 Q 16800 -13680 16880 -15120";
            ctx.fillStyle=defaultFill;
            drawPath(ctx,pathData,false);
            ctx.fill("evenodd");
            break;
        case "情":
            var pathData="M 6320 -10000 Q 6960 -10240 7840 -10480 7520 -11360 7040 -13040 6240 -12800 5680 -12720 6160 -10960 6320 -10000 M 3360 -12480 Q 2560 -12560 1840 -12720 1360 -8800 800 -7600 1600 -7520 2320 -7280 3200 -11760 3360 -12480 M 16400 -5440 L 10320 -5440 10320 -6880 16400 -6880 16400 -5440 M 16400 -2720 L 10320 -2720 10320 -4240 16400 -4240 16400 -2720 M 5360 -16720 L 3680 -16720 Q 3840 -15440 3840 -13840 L 3840 -1360 Q 3840 320 3680 1920 L 5360 1920 Q 5280 320 5280 -1360 L 5280 -14080 Q 5280 -15360 5360 -16720 M 7600 -10400 L 7600 -9040 Q 9120 -9120 11200 -9120 L 16480 -9120 Q 18480 -9120 19680 -9040 L 19680 -10400 Q 18480 -10320 16560 -10320 L 14240 -10320 14240 -11600 15760 -11600 Q 16960 -11600 18400 -11520 L 18400 -12880 Q 17040 -12800 15760 -12800 L 14240 -12800 14240 -13920 16400 -13920 Q 17760 -13920 18960 -13840 L 18960 -15200 Q 17760 -15120 16400 -15120 L 14240 -15120 Q 14240 -15920 14320 -16720 L 12640 -16720 Q 12720 -15920 12720 -15120 L 11040 -15120 Q 9840 -15120 7920 -15200 L 7920 -13840 Q 9760 -13920 11040 -13920 L 12720 -13920 12720 -12800 11200 -12800 Q 9840 -12800 8400 -12880 L 8400 -11520 Q 9840 -11600 11200 -11600 L 12720 -11600 12720 -10320 11120 -10320 Q 9520 -10320 7600 -10400 M 8880 -4720 L 8880 -1200 Q 8880 160 8800 2000 L 10320 2000 10320 -1520 16480 -1520 Q 16480 0 16320 240 16160 480 15040 480 15520 1280 15600 2000 16560 1840 17200 1600 17840 1360 17840 480 L 17840 -5520 Q 17840 -6720 17920 -8080 L 8800 -8080 Q 8880 -6560 8880 -4720";
            ctx.fillStyle=defaultFill;
            drawPath(ctx,pathData,false);
            ctx.fill("evenodd");
            break;
        case "满":
            var pathData="M 11520 -9600 L 13760 -9600 13760 -7600 11520 -7600 11520 -9600 M 1680 -11040 Q 1360 -10480 720 -9760 1680 -9280 2320 -8840 2960 -8400 3600 -7920 4080 -8800 4560 -9280 3920 -9680 3120 -10160 2320 -10640 1680 -11040 M 2640 -15920 Q 2240 -15440 1600 -14560 2400 -14080 3120 -13600 3840 -13120 4480 -12480 4960 -13360 5680 -13760 4800 -14400 4000 -14960 3200 -15520 2640 -15920 M 5520 -5840 Q 4800 -6320 4240 -6800 3920 -5920 3080 -4280 2240 -2640 1800 -1920 1360 -1200 720 -560 1600 0 2320 720 2720 -320 3560 -2040 4400 -3760 4760 -4480 5120 -5200 5520 -5840 M 9600 -14560 L 8640 -14560 Q 7920 -14560 6080 -14640 L 6080 -13200 Q 7920 -13280 8640 -13280 L 9600 -13280 Q 9600 -12720 9520 -11600 L 11040 -11600 11040 -13280 14160 -13280 14160 -11600 15760 -11600 Q 15680 -12800 15680 -13280 L 16560 -13280 Q 17840 -13280 19280 -13200 L 19280 -14640 Q 17840 -14560 16640 -14560 L 15680 -14560 15680 -15040 Q 15680 -15920 15760 -16640 L 14080 -16640 Q 14160 -15840 14160 -15040 L 14160 -14560 11040 -14560 11040 -15200 Q 11040 -15920 11120 -16640 L 9520 -16640 Q 9600 -15840 9600 -15120 L 9600 -14560 M 8720 -9600 L 10160 -9600 10160 -7600 6240 -7600 Q 6320 -6160 6320 -4960 L 6320 -880 Q 6320 400 6240 1920 L 7840 1920 7840 -6320 10080 -6320 Q 10000 -5200 9480 -4000 8960 -2800 8080 -1600 8960 -1280 9520 -800 10080 -1680 10400 -2440 10720 -3200 10960 -3840 11600 -3200 12240 -2480 12640 -3120 12960 -3680 12480 -4240 11280 -5120 11440 -5840 11520 -6320 L 13680 -6320 Q 13520 -4480 13000 -3240 12480 -2000 11520 -960 12400 -560 12880 0 13600 -1040 14480 -3040 15360 -2160 16000 -1200 16640 -1840 17120 -2240 16480 -2960 14880 -4400 15040 -5440 15120 -6320 L 17440 -6320 17440 -480 Q 17440 -160 17200 80 16960 320 15040 400 15680 1360 15920 2080 17920 1760 18440 1320 18960 880 18960 80 L 18960 -5280 Q 18960 -6480 19040 -7600 L 15200 -7600 15200 -9600 16960 -9600 Q 18160 -9600 19360 -9520 L 19360 -10960 Q 18160 -10880 16960 -10880 L 8640 -10880 Q 7440 -10880 5920 -10960 L 5920 -9520 Q 7440 -9600 8720 -9600";
            ctx.fillStyle=defaultFill;
            drawPath(ctx,pathData,false);
            ctx.fill("evenodd");
            break;
        case "站":
            var pathData="M 4880 -12960 Q 5760 -13200 6400 -13520 5680 -15600 4960 -16640 4240 -16240 3600 -16000 4560 -14320 4880 -12960 M 3440 -9440 Q 2560 -9200 1920 -8960 3120 -5520 3440 -3600 4160 -3760 4960 -4000 4720 -5280 3440 -9440 M 6080 -12400 L 4480 -12400 Q 3200 -12400 1200 -12480 L 1200 -10960 Q 3200 -11040 4480 -11040 L 6080 -11040 Q 7200 -11040 9440 -10960 L 9440 -12480 Q 7200 -12400 6080 -12400 M 8720 -9200 Q 7840 -9360 6960 -9680 6800 -7360 6360 -5320 5920 -3280 5600 -2240 4480 -1920 1040 -1440 1600 -480 1760 320 3280 -240 5080 -680 6880 -1120 9360 -1680 9200 -2320 9200 -2960 8560 -2800 7040 -2480 7440 -4240 7840 -6120 8240 -8000 8720 -9200 M 16560 -1120 L 11200 -1120 11200 -6000 16560 -6000 16560 -1120 M 14240 -12560 L 14240 -14720 Q 14240 -15200 14320 -16720 L 12640 -16720 Q 12720 -15280 12720 -14560 L 12720 -7280 9680 -7280 Q 9680 -5920 9760 -4880 L 9760 -640 Q 9680 480 9680 1920 L 11200 1920 11200 160 16560 160 16560 1840 18240 1840 Q 18160 320 18160 -1120 L 18160 -5040 Q 18160 -6080 18240 -7280 L 14240 -7280 14240 -11200 16560 -11200 Q 17840 -11200 19360 -11120 L 19360 -12640 Q 17840 -12560 16560 -12560 L 14240 -12560";
            ctx.fillStyle=defaultFill;
            drawPath(ctx,pathData,false);
            ctx.fill("evenodd");
            break;
        case "线":
            var pathData="M 15520 -12880 Q 16080 -13360 16880 -13680 15600 -15200 15280 -15600 L 14000 -14960 Q 14960 -13760 15520 -12880 M 8240 -2800 Q 5440 -2160 4240 -1960 3040 -1760 800 -1520 1440 -640 1680 240 3040 -240 4640 -640 6240 -1040 8240 -1440 8160 -1920 8240 -2800 M 6240 -15600 Q 5200 -15920 4400 -16480 3600 -14320 2640 -12680 1680 -11040 640 -10320 1120 -9440 1360 -8560 2080 -9040 4720 -9200 3840 -7600 3040 -6560 2240 -5520 1280 -5280 1680 -4400 1760 -3600 2960 -3920 4880 -4120 6800 -4320 7360 -4320 7360 -4880 7600 -5680 5920 -5520 3760 -5360 5840 -8640 6680 -10000 7520 -11360 8320 -12160 7360 -12480 6560 -13040 6000 -11600 5280 -10400 4560 -10400 2640 -10320 3920 -12240 4680 -13560 5440 -14880 6240 -15600 M 11040 -13760 L 11040 -11200 Q 8720 -10720 7920 -10720 L 8240 -9200 Q 9040 -9440 11200 -9920 11200 -9040 11360 -7760 9040 -7280 8080 -7280 L 8320 -5760 Q 9280 -6080 11680 -6480 12000 -4320 12720 -2720 11280 -1520 10160 -880 9040 -240 7440 320 8240 960 8640 1760 10240 960 11320 200 12400 -560 13520 -1440 15280 1040 16880 1720 18480 2400 19840 -1120 18880 -1440 18160 -2000 17920 -720 17600 -320 17280 80 16520 -360 15760 -800 14800 -2400 16160 -3680 16760 -4280 17360 -4880 18400 -5360 17760 -5680 16560 -6640 16000 -5760 15320 -5040 14640 -4320 13920 -3760 13280 -5120 13120 -6720 L 16240 -7280 Q 17840 -7600 19280 -7840 L 19040 -9360 Q 17600 -8880 16000 -8560 L 12880 -8000 Q 12720 -8960 12720 -10240 L 15600 -10800 Q 17040 -11040 18400 -11200 L 18080 -12720 Q 16720 -12320 15360 -12000 L 12640 -11520 Q 12560 -13520 12640 -14600 12720 -15680 12960 -16160 11840 -16320 10800 -16400 11040 -14960 11040 -13760";
            ctx.fillStyle=defaultFill;
            drawPath(ctx,pathData,false);
            ctx.fill("evenodd");
            break;
    }
}

function text27(ctx,ctrans,frame,ratio,time){
    var textColor = tocolor(ctrans.apply([0,0,0,1]));
    ctx.save();
    ctx.transform(0.013671875,0.0,0.0,0.013671875,0.0,240.0);
    font26(ctx,"在",textColor);
    ctx.restore();
    ctx.save();
    ctx.transform(0.013671875,0.0,0.0,0.013671875,280.0,240.0);
    font26(ctx,"线",textColor);
    ctx.restore();
    ctx.save();
    ctx.transform(0.013671875,0.0,0.0,0.013671875,560.0,240.0);
    font26(ctx,"情",textColor);
    ctx.restore();
    ctx.save();
    ctx.transform(0.013671875,0.0,0.0,0.013671875,840.0,240.0);
    font26(ctx,"况",textColor);
    ctx.restore();
}

function shape28(ctx,ctrans,frame,ratio,time){
    var pathData="M 4212 394 L 4196 405 4196 406 Q 4180 422 4182 451 L 4185 630 4189 647 Q 4198 673 4226 679 L 4283 691 4298 696 4308 697 4397 716 4391 722 4396 733 4392 740 Q 4390 747 4397 751 L 4398 752 Q 4377 754 4359 762 4335 776 4335 797 4334 818 4357 833 4380 847 4412 849 L 4468 838 Q 4492 823 4494 802 4494 782 4471 767 4452 755 4428 752 L 4427 752 4426 751 4429 745 4430 744 4424 734 4430 728 4429 723 4432 723 4432 724 4459 720 4466 718 4466 717 4482 711 4601 659 4604 658 4605 657 4618 645 4624 638 4624 637 Q 4634 622 4632 603 L 4632 582 4711 538 Q 4734 526 4729 517 L 4718 508 4719 508 Q 4715 507 4714 506 L 4713 505 4712 505 4655 401 4656 401 4637 380 4638 381 4624 377 Q 4613 362 4590 358 L 4436 319 4408 314 Q 4375 312 4348 329 L 4212 394 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([255,255,255,1]));
    ctx.lineWidth=5.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 4212 394 L 4196 405 4196 406 Q 4180 422 4182 451 L 4185 630 4189 647 Q 4198 673 4226 679 L 4283 691 4298 696 4308 697 4397 716 4391 722 4396 733 4392 740 Q 4390 747 4397 751 L 4398 752 Q 4377 754 4359 762 4335 776 4335 797 4334 818 4357 833 4380 847 4412 849 L 4468 838 Q 4492 823 4494 802 4494 782 4471 767 4452 755 4428 752 L 4427 752 4426 751 4429 745 4430 744 4424 734 4430 728 4429 723 4432 723 4432 724 4459 720 4466 718 4466 717 4482 711 4601 659 4604 658 4605 657 4618 645 4624 638 4624 637 Q 4634 622 4632 603 L 4632 582 4711 538 Q 4734 526 4729 517 L 4718 508 4719 508 Q 4715 507 4714 506 L 4713 505 4712 505 4655 401 4656 401 4637 380 4638 381 4624 377 Q 4613 362 4590 358 L 4436 319 4408 314 Q 4375 312 4348 329 L 4212 394 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 4472 779 Q 4460 767 4454 772 L 4469 787 Q 4475 801 4465 810 L 4476 818 Q 4483 814 4484 802 4485 790 4472 779 M 4466 830 Q 4443 842 4412 840 4382 839 4361 826 4341 812 4342 795 4342 779 4364 768 4386 756 4416 757 4447 758 4467 772 4487 785 4487 802 4486 819 4466 830 M 4405 780 L 4394 764 4391 761 Q 4369 765 4353 777 L 4386 794 Q 4418 809 4419 803 L 4415 790 4405 780";
    ctx.fillStyle=tocolor(ctrans.apply([236,28,36,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4405 780 L 4415 790 4419 803 Q 4418 809 4386 794 L 4353 777 Q 4369 765 4391 761 L 4394 764 4405 780";
    ctx.fillStyle=tocolor(ctrans.apply([144,17,22,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4472 779 Q 4485 790 4484 802 4483 814 4476 818 L 4465 810 Q 4475 801 4469 787 L 4454 772 Q 4460 767 4472 779";
    ctx.fillStyle=tocolor(ctrans.apply([243,113,118,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4466 830 Q 4486 819 4487 802 4487 785 4467 772 4447 758 4416 757 4386 756 4364 768 4342 779 4342 795 4341 812 4361 826 4382 839 4412 840 4443 842 4466 830 M 4494 802 Q 4494 823 4468 836 4445 849 4412 847 4380 846 4358 831 4334 816 4335 795 4335 775 4360 761 4384 748 4416 750 4449 752 4472 766 4494 782 4494 802";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4424 781 L 4415 781 4407 778 4404 774 4407 771 4417 769 4425 773 4428 777 4424 781";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4417 762 L 4418 762 4430 767 4435 777 4428 787 4415 788 4403 783 Q 4397 780 4397 774 L 4397 773 4405 765 4417 762 M 4424 781 L 4428 777 4425 773 4417 769 4407 771 4404 774 4407 778 4415 781 4424 781";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4413 765 L 4405 762 4402 758 4405 754 4414 753 4423 756 4425 760 4422 763 4413 765";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4427 751 L 4426 751 Q 4433 755 4432 761 L 4425 770 4412 772 4400 767 Q 4394 763 4395 757 4396 751 4402 748 L 4414 746 4427 751 M 4413 765 L 4422 763 4425 760 4423 756 4414 753 4405 754 4402 758 4405 762 4413 765";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4422 742 L 4419 746 4410 747 4402 744 4401 744 4399 740 4402 737 4411 735 4420 738 4422 742";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4412 728 Q 4419 729 4424 733 L 4423 732 Q 4430 737 4429 743 L 4429 744 4423 752 4410 755 4397 750 Q 4391 746 4392 739 L 4399 731 4411 728 4412 728 M 4422 742 L 4420 738 4411 735 4402 737 4399 740 4401 744 4402 744 4410 747 4419 746 4422 742";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4402 720 L 4411 718 4420 721 4422 725 4419 728 4419 729 4410 730 4401 727 4399 723 4402 720";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4402 720 L 4399 723 4401 727 4410 730 4419 729 4419 728 4422 725 4420 721 4411 718 4402 720 M 4397 732 Q 4391 728 4392 722 L 4399 713 4412 711 Q 4419 711 4424 716 L 4423 715 Q 4430 721 4429 727 L 4422 735 4409 737 4397 732";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4458 712 L 4457 712 4433 715 4228 672 Q 4203 665 4195 644 L 4192 630 4188 450 Q 4187 426 4201 410 L 4202 410 4216 399 4352 334 Q 4376 320 4408 321 L 4434 324 4590 364 Q 4614 369 4621 389 L 4623 395 4623 394 4623 395 4482 465 4466 464 Q 4451 466 4450 479 L 4458 712 M 4600 651 L 4599 651 4597 649 4600 651 M 4437 480 L 4436 468 4220 424 4437 480";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4437 480 L 4220 424 4436 468 4437 480";
    ctx.fillStyle=tocolor(ctrans.apply([254,230,162,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4623 395 L 4624 409 4624 410 4625 602 Q 4627 619 4619 632 L 4617 634 4613 640 4602 650 4600 651 4597 649 4599 651 4480 704 4479 704 4466 711 4465 711 4458 712 4450 479 Q 4451 466 4466 464 L 4482 465 4623 395";
    ctx.fillStyle=tocolor(ctrans.apply([217,158,40,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4623 395 L 4623 394 4623 395 4621 389 Q 4614 369 4590 364 L 4434 324 4408 321 Q 4376 320 4352 334 L 4216 399 4202 410 4201 410 Q 4187 426 4188 450 L 4192 630 4195 644 Q 4203 665 4228 672 L 4433 715 4457 712 4458 712 4465 711 4466 711 4479 704 4480 704 4599 651 4600 651 4602 650 4613 640 4617 634 4619 632 Q 4627 619 4625 602 L 4624 410 4624 409 4623 395 M 4348 328 Q 4375 312 4408 314 L 4436 317 4591 357 Q 4621 362 4628 387 L 4630 392 4630 393 4631 411 4633 602 Q 4633 621 4624 636 L 4624 637 4623 638 4618 644 4605 656 4604 657 4601 658 4483 711 4468 718 4466 718 4459 720 4432 722 4226 679 Q 4198 672 4188 647 L 4185 630 4181 450 Q 4181 422 4196 405 L 4197 404 4212 393 4348 328";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4245 613 L 4252 628 4248 644 4235 652 Q 4227 653 4221 647 L 4214 632 Q 4213 623 4218 616 4223 609 4230 609 L 4245 613";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4221 504 L 4231 510 4240 528 4240 530 4239 530 4237 530 4236 529 4228 513 4221 509 4217 513 4216 514 4214 514 4212 512 4213 510 Q 4216 503 4221 504";
    ctx.fillStyle=tocolor(ctrans.apply([49,29,16,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4429 538 L 4429 540 4428 540 4426 539 4409 543 4397 557 4396 559 4394 559 4393 558 4392 557 Q 4394 547 4406 539 4419 530 4428 536 L 4429 538";
    ctx.fillStyle=tocolor(ctrans.apply([49,29,16,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4583 654 L 4514 685 4450 486 4601 600 4583 654";
    ctx.fillStyle=tocolor(ctrans.apply([158,109,41,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4523 605 L 4521 603 4462 490 Q 4454 476 4460 465 4465 458 4474 453 L 4602 390 Q 4621 380 4635 386 L 4649 402 4707 506 4708 509 4523 605";
    ctx.fillStyle=tocolor(ctrans.apply([253,190,16,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4708 509 L 4709 510 4716 514 4723 518 4707 531 4562 613 4540 615 Q 4528 613 4523 606 L 4523 605 4708 509";
    ctx.fillStyle=tocolor(ctrans.apply([193,146,12,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4599 384 Q 4622 372 4638 380 L 4637 380 4656 399 4655 399 4713 503 4713 504 4715 505 4719 508 4718 508 Q 4727 510 4729 515 4734 525 4711 537 L 4566 619 4538 622 Q 4523 619 4516 609 L 4516 608 4515 607 4456 494 Q 4445 476 4454 461 L 4471 447 4599 384 M 4708 509 L 4707 506 4649 402 4635 386 Q 4621 380 4602 390 L 4474 453 Q 4465 458 4460 465 4454 476 4462 490 L 4521 603 4523 605 4523 606 Q 4528 613 4540 615 L 4562 613 4707 531 4723 518 4716 514 4709 510 4708 509";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4335 667 L 4346 676 4334 678 4335 667";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4278 668 L 4276 680 4245 672 4245 665 4278 668";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4297 693 Q 4286 693 4278 684 4271 675 4276 665 L 4348 675 Q 4340 683 4324 688 L 4297 693";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4350 671 L 4352 672 4353 674 4352 677 4327 691 4298 695 Q 4285 694 4278 685 4268 674 4275 662 L 4277 660 4280 661 4281 663 4281 665 Q 4277 673 4283 681 4289 688 4299 688 L 4325 684 4347 672 Q 4348 670 4350 671";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4345 659 L 4348 659 4350 660 4351 663 4352 674 4352 675 4361 681 4363 683 4364 686 4362 687 4360 688 Q 4350 686 4346 678 L 4343 662 4345 659";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 4381 644 Q 4388 637 4396 636 4404 637 4410 644 L 4417 660 4412 677 4397 684 4383 678 4376 661 Q 4376 651 4381 644";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 3960 769 Q 3919 810 3861 810 L 2641 810 Q 2583 810 2542 769 2501 728 2501 670 L 2501 540 Q 2501 482 2542 441 2583 400 2641 400 L 3861 400 Q 3919 400 3960 441 4001 482 4001 540 L 4001 670 Q 4001 728 3960 769";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2694 369 L 2694 370 Q 2774 470 2761 597 2749 694 2687 764 L 2686 766 2645 802 2600 832 Q 2516 878 2416 867 2358 861 2309 836 2252 807 2207 753 2126 652 2141 526 L 2141 525 Q 2154 398 2256 319 2356 240 2484 255 2612 269 2694 369";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2694 369 Q 2612 269 2484 255 2356 240 2256 319 2154 398 2141 525 L 2141 526 Q 2126 652 2207 753 2252 807 2309 836 2358 861 2416 867 2516 878 2600 832 L 2645 802 2686 766 2687 764 Q 2749 694 2761 597 2774 470 2694 370 L 2694 369 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([255,255,255,1]));
    ctx.lineWidth=5.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 2450 378 L 2419 427 2379 433 2304 394 2311 389 Q 2383 332 2474 343 2566 354 2625 425 L 2626 425 Q 2682 496 2673 586 2665 656 2620 705 L 2590 733 2586 736 2637 572 2571 562 2567 538 2559 532 2639 529 2623 495 2577 487 2568 467 2635 453 2616 424 2580 419 2550 379 2513 424 2486 425 2473 397 2450 378 M 2504 560 L 2478 556 2468 531 2522 527 2504 560 M 2522 464 L 2518 489 2475 494 2475 464 2522 464 M 2372 448 L 2389 465 2429 473 2422 490 2359 506 2376 535 2424 545 2416 564 2356 575 2379 740 2407 719 2417 691 2458 654 2475 671 2447 719 2508 693 2585 737 Q 2515 789 2427 779 2334 768 2276 696 2218 626 2229 535 2238 451 2301 397 L 2326 507 2271 512 2319 588 2275 665 2333 733 2351 631 2335 592 2371 550 2342 519 2372 448 M 2417 657 L 2402 606 2435 605 2417 657 M 2560 680 L 2501 689 2532 653 2560 680 M 2466 621 L 2481 594 2515 597 2492 634 2466 621 M 2569 634 L 2534 621 2555 596 2586 603 2569 634";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2450 378 L 2473 397 2486 425 2513 424 2550 379 2580 419 2616 424 2635 453 2568 467 2577 487 2623 495 2639 529 2559 532 2567 538 2571 562 2637 572 2586 736 2590 733 2620 705 Q 2665 656 2673 586 2682 496 2626 425 L 2625 425 Q 2566 354 2474 343 2383 332 2311 389 L 2304 394 2379 433 2419 427 2450 378 M 2372 448 L 2342 519 2371 550 2335 592 2351 631 2333 733 2275 665 2319 588 2271 512 2326 507 2301 397 Q 2238 451 2229 535 2218 626 2276 696 2334 768 2427 779 2515 789 2585 737 L 2508 693 2447 719 2475 671 2458 654 2417 691 2407 719 2379 740 2356 575 2416 564 2424 545 2376 535 2359 506 2422 490 2429 473 2389 465 2372 448 M 2522 464 L 2475 464 2475 494 2518 489 2522 464 M 2504 560 L 2522 527 2468 531 2478 556 2504 560 M 2141 526 L 2141 525 Q 2154 398 2256 319 2356 240 2484 255 2612 269 2694 369 L 2694 370 Q 2774 470 2761 597 2749 694 2687 764 L 2686 766 2645 802 2600 832 Q 2516 878 2416 867 2358 861 2309 836 2252 807 2207 753 2126 652 2141 526 M 2569 634 L 2586 603 2555 596 2534 621 2569 634 M 2466 621 L 2492 634 2515 597 2481 594 2466 621 M 2560 680 L 2532 653 2501 689 2560 680 M 2417 657 L 2435 605 2402 606 2417 657";
    ctx.fillStyle=tocolor(ctrans.apply([242,51,4,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 2141 526 Q 2126 652 2207 753 2252 807 2309 836 2358 861 2416 867 2516 878 2600 832 L 2645 802 2686 766 2687 764 Q 2749 694 2761 597 2774 470 2694 370 L 2694 369 Q 2612 269 2484 255 2356 240 2256 319 2154 398 2141 525 L 2141 526 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function text29(ctx,ctrans,frame,ratio,time){
    var textColor = tocolor(ctrans.apply([0,0,0,1]));
    ctx.save();
    ctx.transform(0.013671875,0.0,0.0,0.013671875,0.0,240.0);
    font26(ctx,"站",textColor);
    ctx.restore();
    ctx.save();
    ctx.transform(0.013671875,0.0,0.0,0.013671875,280.0,240.0);
    font26(ctx,"台",textColor);
    ctx.restore();
    ctx.save();
    ctx.transform(0.013671875,0.0,0.0,0.013671875,560.0,240.0);
    font26(ctx,"已",textColor);
    ctx.restore();
    ctx.save();
    ctx.transform(0.013671875,0.0,0.0,0.013671875,840.0,240.0);
    font26(ctx,"满",textColor);
    ctx.restore();
}

function shape30(ctx,ctrans,frame,ratio,time){
    var pathData="M 18756 9584 L 18756 11944 16916 11944 16916 9584 18756 9584";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,16916,9584);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj24);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
    var pathData="M 17408 11787 L 15568 11787 15568 9427 17408 9427 17408 11787";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,15568,9427);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj24);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
    var pathData="M 10989 3097 Q 11343 2925 11795 3097 12347 2818 12583 3277 12601 3683 12308 3787 12320 3821 12320 3861 12320 3900 12308 3934 12290 3983 12247 4023 12178 4085 12085 4089 12095 4124 12097 4163 L 12097 4165 12097 4178 Q 12097 4216 12089 4251 L 12086 4263 Q 12066 4329 12015 4384 L 11990 4408 11933 4450 Q 11909 4465 11882 4474 L 11833 4490 11833 4491 11729 4504 Q 11574 4504 11466 4408 L 11466 4407 11438 4379 11429 4383 11398 4393 11397 4393 11331 4401 Q 11234 4401 11165 4339 L 11129 4296 Q 11096 4248 11096 4188 L 11084 4202 11068 4218 Q 11039 4246 11002 4262 L 10970 4273 10992 4290 Q 11074 4366 11074 4474 11074 4583 10992 4660 10907 4735 10790 4735 10671 4735 10588 4660 L 10576 4646 10567 4710 10563 4723 Q 10544 4789 10493 4842 L 10467 4867 10411 4910 Q 10386 4924 10361 4934 L 10312 4950 10206 4963 Q 10080 4963 9985 4899 9970 4953 9924 4997 9854 5059 9758 5059 9660 5059 9593 4997 9524 4934 9524 4846 9524 4757 9593 4694 9618 4672 9645 4657 9604 4673 9556 4673 9459 4673 9389 4610 L 9383 4605 Q 9370 4663 9321 4708 9251 4771 9156 4771 9057 4771 8990 4708 8921 4645 8921 4557 8921 4527 8928 4501 L 8896 4517 8866 4528 8799 4536 Q 8716 4536 8654 4490 8634 4549 8587 4599 L 8562 4623 8505 4664 8456 4690 8407 4706 8406 4706 8300 4719 Q 8148 4719 8040 4623 L 8039 4623 Q 8005 4593 7981 4558 7934 4489 7932 4404 7785 4451 7716 4354 7208 4335 7397 3795 7156 3394 7716 3348 L 7930 3209 Q 8099 2970 8622 2969 9238 2999 9722 3280 L 10989 3097 M 11137 4059 L 11137 4067 11143 4061 11137 4057 11137 4059 M 9327 4411 L 9327 4407 9321 4405 9327 4411";
    var grd=ctx.createLinearGradient(9920.25,5120.5,9773.75,3897.5);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.3019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 11116 3916 L 11116 3917 Q 11116 3997 11057 4054 10998 4111 10915 4111 L 10849 4100 Q 10847 4152 10821 4193 L 10788 4232 10787 4232 Q 10726 4289 10639 4289 L 10579 4281 10551 4272 10523 4257 10491 4232 10476 4217 Q 10450 4188 10438 4152 10403 4180 10356 4180 L 10319 4175 10301 4168 10283 4159 10287 4192 Q 10287 4245 10248 4283 10209 4320 10154 4320 10099 4320 10060 4283 10032 4256 10025 4221 L 10021 4224 Q 9982 4261 9927 4261 L 9876 4252 Q 9892 4261 9906 4274 9945 4312 9945 4365 9945 4417 9906 4455 9867 4492 9812 4492 9757 4492 9718 4455 9691 4429 9683 4396 9629 4435 9558 4435 L 9498 4427 9497 4427 9470 4417 9442 4403 9409 4377 9395 4363 Q 9366 4331 9355 4291 L 9353 4283 9348 4245 9341 4253 Q 9293 4299 9226 4299 9160 4299 9112 4253 9065 4208 9065 4143 9065 4078 9112 4033 L 9124 4022 9106 4016 Q 9086 4007 9068 3990 L 9059 3981 9052 3972 Q 9052 4007 9034 4037 L 9013 4062 Q 8974 4100 8919 4100 L 8881 4095 8881 4094 8863 4088 8859 4086 8843 4103 8842 4104 Q 8781 4160 8694 4160 L 8634 4153 8606 4143 8577 4128 8545 4104 8531 4089 Q 8502 4056 8491 4017 L 8489 4010 8484 3966 8484 3958 8484 3957 Q 8485 3934 8491 3913 8438 3911 8399 3874 8375 3850 8365 3821 8358 3800 8358 3776 8358 3753 8365 3732 8297 3646 8298 3566 L 11160 3566 11116 3916 M 9029 3900 L 9029 3894 9027 3896 9029 3900 M 10057 4105 L 10060 4101 10056 4102 10057 4105";
    var grd=ctx.createLinearGradient(9755.0,4408.0,9755.0,3910.0);
    grd.addColorStop(0.00784313725490196,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.0])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 8256 4059 Q 8256 4096 8229 4122 8202 4148 8164 4148 8126 4148 8099 4122 8072 4096 8072 4059 8072 4022 8099 3996 8126 3970 8164 3970 8202 3970 8229 3996 8256 4022 8256 4059";
    var grd=ctx.createLinearGradient(9755.0,4408.0,9755.0,3910.0);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.5019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 8469 3956 L 8469 3957 Q 8469 4037 8410 4094 8352 4151 8268 4151 L 8202 4140 Q 8200 4192 8174 4233 L 8141 4272 Q 8079 4329 7992 4329 L 7932 4321 7904 4312 7876 4297 7844 4272 7829 4257 Q 7803 4228 7792 4192 7756 4220 7709 4220 L 7672 4215 7654 4208 7636 4199 7640 4232 Q 7640 4285 7601 4323 7562 4360 7507 4360 7452 4360 7413 4323 7385 4296 7378 4261 L 7374 4264 Q 7335 4301 7280 4301 L 7229 4292 7259 4314 Q 7298 4352 7298 4405 7298 4457 7259 4495 7220 4532 7165 4532 7110 4532 7071 4495 7044 4469 7036 4436 6982 4475 6911 4475 L 6851 4467 6823 4457 6795 4443 6762 4417 6748 4403 Q 6719 4371 6708 4331 L 6706 4323 Q 6702 4305 6701 4285 L 6694 4293 Q 6647 4339 6579 4339 6513 4339 6465 4293 6418 4248 6418 4183 6418 4118 6465 4073 L 6477 4062 6460 4056 Q 6439 4047 6421 4030 L 6412 4021 6405 4012 Q 6405 4048 6387 4077 L 6366 4102 Q 6327 4140 6272 4140 L 6234 4135 6234 4134 6217 4128 6212 4126 6196 4143 6195 4144 Q 6134 4200 6047 4200 L 5987 4193 5959 4183 5930 4168 5898 4144 5884 4129 Q 5855 4096 5844 4057 L 5842 4050 5837 4006 5837 3998 5837 3997 Q 5838 3974 5844 3953 5791 3951 5752 3914 L 5737 3896 Q 5613 3667 5869 3571 5754 3416 5899 3342 5914 3144 6489 3123 7064 3101 8476 3896 L 8469 3956 M 7410 4145 L 7413 4141 7409 4142 7410 4145 M 6382 3934 L 6380 3936 6382 3940 6382 3934";
    var grd=ctx.createLinearGradient(7113.0,4317.25,7113.0,4092.75);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.5019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 5517 3914 Q 5555 3914 5582 3940 5609 3966 5609 4003 5609 4040 5582 4066 5555 4092 5517 4092 5479 4092 5452 4066 5425 4040 5425 4003 5425 3966 5452 3940 5479 3914 5517 3914";
    var grd=ctx.createLinearGradient(7113.0,4221.25,7113.0,3996.75);
    grd.addColorStop(0.0,tocolor(ctrans.apply([255,255,255,1])));
    grd.addColorStop(1.0,tocolor(ctrans.apply([255,255,255,0.5019608])));
    ctx.fillStyle = grd;
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape31(ctx,ctrans,frame,ratio,time){
    var pathData="M -383 -687 Q -319 -629 -280 -580 -131 -728 71 -665 252 -608 351 -455 L 359 -443 Q 422 -341 374 -250 404 -214 408 -160 422 53 262 179 179 244 79 271 160 199 213 135 293 38 312 -41 342 -174 326 -289 325 -348 277 -400 229 -453 134 -499 -50 -588 -230 -490 L -398 -673 -383 -687";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 79 271 Q -3 292 -95 288 -309 280 -391 90 -417 28 -404 -29 -534 -38 -566 -181 -617 -414 -410 -470 -466 -537 -513 -659 -547 -750 -605 -859 L -583 -875 -398 -673 -230 -490 Q -50 -588 134 -499 229 -453 277 -400 325 -348 326 -289 342 -174 312 -41 293 38 213 135 160 199 79 271 M -404 -29 L -370 -102 Q -396 -67 -404 -29 M -94 -99 Q -237 -283 -370 -102 -237 -283 -94 -99";
    ctx.fillStyle=tocolor(ctrans.apply([204,204,204,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -383 -687 Q -319 -629 -280 -580 -131 -728 71 -665 252 -608 351 -455 L 359 -443 Q 422 -341 374 -250 404 -214 408 -160 422 53 262 179 179 244 79 271 -3 292 -95 288 -309 280 -391 90 -417 28 -404 -29 -534 -38 -566 -181 -617 -414 -410 -470 -466 -537 -513 -659 -547 -750 -605 -859 L -650 -940 -583 -875 -624 -929 M -404 -29 Q -396 -67 -370 -102 -237 -283 -94 -99 M -583 -875 L -383 -687";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([153,153,153,1]));
    ctx.lineWidth=2.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape32(ctx,ctrans,frame,ratio,time){
    var pathData="M -438 14 L -428 20 -429 21 -438 14";
    ctx.fillStyle=tocolor(ctrans.apply([176,230,203,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 123 -494 L 123 -496 123 -499 Q 485 -623 509 -225 L 504 -219 Q 592 -133 609 -18 624 86 577 192 533 291 451 358 366 426 275 430 L 265 436 Q 157 507 8 514 -139 520 -253 464 -376 403 -406 293 -440 169 -342 12 -385 297 -229 407 -153 474 -38 451 73 429 96 353 342 434 467 129 535 -169 365 -184 430 -307 358 -396 288 -484 123 -494 M -490 -148 Q -433 -188 -395 -123 -377 -47 -428 20 L -438 14 Q -432 -100 -530 -137 L -492 -137 -490 -148";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 109 -495 L 123 -494 Q 288 -484 358 -396 430 -307 365 -184 535 -169 467 129 342 434 96 353 73 429 -38 451 -153 474 -229 407 -385 297 -342 12 L -340 7 Q -342 -39 -292 -64 -242 -88 -205 -64 -115 59 -2 54 210 5 138 -214 20 -414 109 -495 M -530 -137 Q -432 -100 -438 14 L -429 21 -430 22 -489 77 Q -586 145 -566 -9 -634 -41 -600 -94 -576 -131 -530 -137";
    ctx.fillStyle=tocolor(ctrans.apply([204,204,204,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 123 -499 L 122 -499 109 -495 123 -494 M -428 20 L -429 21 -438 14";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,204,153,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 123 -499 Q 485 -623 509 -225 M 504 -219 Q 592 -133 609 -18 624 86 577 192 533 291 451 358 366 426 275 430 M 265 436 Q 157 507 8 514 -139 520 -253 464 -376 403 -406 293 -440 169 -342 12 L -340 7 Q -342 -39 -292 -64 -242 -88 -205 -64 -115 59 -2 54 210 5 138 -214 20 -414 109 -495 M -428 20 Q -377 -47 -395 -123 -433 -188 -490 -148 M -492 -137 L -530 -137 Q -576 -131 -600 -94 -634 -41 -566 -9 -586 145 -489 77 L -430 22 -429 21";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([153,153,153,1]));
    ctx.lineWidth=2.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape33(ctx,ctrans,frame,ratio,time){
    var pathData="M 493 -1 Q 688 -226 422 -333 L 422 -334 Q 459 -533 194 -561 L 192 -572 Q 452 -621 500 -386 L 510 -378 Q 706 -315 643 -79 596 1 493 -1 M -455 318 Q -243 572 -70 414 L -60 412 Q 116 531 241 331 504 390 463 54 516 97 553 180 L 556 192 Q 605 326 493 415 386 500 281 448 L 273 441 Q 103 670 -58 505 -204 589 -336 514 -437 454 -455 318 M -520 -50 Q -400 -29 -446 64 -487 111 -521 125 -445 6 -520 -50";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 194 -561 L 192 -561 192 -572 194 -561";
    ctx.fillStyle=tocolor(ctrans.apply([176,230,203,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 192 -561 L 194 -561 Q 459 -533 422 -334 L 422 -333 Q 688 -226 493 -1 L 468 -3 Q 342 -15 340 -127 351 -275 252 -298 103 -330 76 -395 34 -545 169 -563 L 191 -561 192 -561 M 463 54 Q 504 390 241 331 116 531 -60 412 L -70 414 Q -243 572 -455 318 L -457 305 Q -472 158 -370 124 -169 43 -91 322 L -90 321 Q -47 275 48 304 28 103 183 43 356 -33 463 54 M -110 351 L -91 322 -110 351 M -521 125 Q -561 140 -592 111 -680 97 -655 17 -599 -103 -526 -51 L -520 -50 Q -445 6 -521 125";
    ctx.fillStyle=tocolor(ctrans.apply([204,204,204,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 192 -561 L 191 -561 169 -563 Q 34 -545 76 -395 103 -330 252 -298 351 -275 340 -127 342 -15 468 -3 L 493 -1 Q 596 1 643 -79 706 -315 510 -378 M 500 -386 Q 452 -621 192 -572 M -455 318 Q -437 454 -336 514 -204 589 -58 505 103 670 273 441 M 281 448 Q 386 500 493 415 605 326 556 192 M 553 180 Q 516 97 463 54 356 -33 183 43 28 103 48 304 -47 275 -90 321 L -91 322 -110 351 M -521 125 Q -561 140 -592 111 -680 97 -655 17 -599 -103 -526 -51 L -520 -50 Q -400 -29 -446 64 -487 111 -521 125 M -91 322 Q -169 43 -370 124 -472 158 -457 305 L -455 318";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([153,153,153,1]));
    ctx.lineWidth=2.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape34(ctx,ctrans,frame,ratio,time){
    var pathData="M 474 -706 L 474 -713 476 -713 474 -706 M 519 -491 L 518 -490 514 -496 519 -491 M -253 480 L -268 478 -260 478 -253 480";
    ctx.fillStyle=tocolor(ctrans.apply([176,230,203,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 473 -713 L 474 -706 459 -711 473 -713 M 476 -713 Q 607 -723 590 -590 575 -529 519 -491 L 514 -496 Q 587 -631 474 -706 L 476 -713 M 518 -490 L 509 -484 514 -496 518 -490 M 611 -504 Q 647 -537 698 -523 L 722 -525 Q 857 -529 882 -380 L 884 -366 881 -362 Q 885 -309 843 -263 L 826 -339 Q 783 -479 672 -489 L 615 -486 611 -504 M 134 292 Q 395 458 497 292 559 132 407 34 L 409 25 Q 539 25 606 164 L 608 172 Q 651 261 543 375 447 435 335 433 224 431 194 370 107 356 134 292 M 13 287 Q 48 323 71 384 L 74 395 Q 111 547 -107 601 L -115 602 Q -314 630 -268 478 L -253 480 Q -47 527 13 287 M 189 358 L 194 370 189 358";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 509 -484 Q 365 -466 382 -587 305 -608 315 -648 370 -776 459 -711 L 474 -706 Q 587 -631 514 -496 L 509 -484 M 843 -263 L 802 -228 Q 698 -190 675 -230 663 -251 673 -292 L 665 -296 Q 617 -300 592 -337 569 -370 573 -416 L 573 -424 Q 577 -457 592 -481 L 611 -504 615 -486 672 -489 Q 783 -479 826 -339 L 843 -263 M 407 25 L 407 34 Q 559 132 497 292 395 458 134 292 L 135 289 136 288 Q 70 153 157 72 237 -4 343 27 L 407 25 M -268 478 Q -447 473 -387 334 -293 185 -206 244 -66 207 13 287 -47 527 -253 480 L -260 478 -268 478 M -246 256 L -206 244 -246 256 M -641 140 Q -698 71 -613 9 -561 -14 -526 -3 -489 9 -477 58 -462 121 -529 158 -596 195 -641 140";
    ctx.fillStyle=tocolor(ctrans.apply([204,204,204,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 474 -713 L 473 -713 459 -711 M 474 -713 L 476 -713 M 519 -491 L 518 -490 509 -484 M 518 -490 L 514 -496 M 409 25 L 407 25 M -268 478 L -260 478 -253 480 M 194 370 L 189 358";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,204,153,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 476 -713 Q 607 -723 590 -590 575 -529 519 -491 M 509 -484 Q 365 -466 382 -587 305 -608 315 -648 370 -776 459 -711 M 611 -504 Q 647 -537 698 -523 L 722 -525 Q 857 -529 882 -380 L 884 -366 M 881 -362 Q 885 -309 843 -263 L 802 -228 Q 698 -190 675 -230 663 -251 673 -292 L 665 -296 Q 617 -300 592 -337 569 -370 573 -416 L 573 -424 Q 577 -457 592 -481 L 611 -504 M 407 25 L 343 27 Q 237 -4 157 72 70 153 136 288 L 135 289 134 292 Q 107 356 194 370 224 431 335 433 447 435 543 375 651 261 608 172 M 606 164 Q 539 25 409 25 M 13 287 Q 48 323 71 384 L 74 395 Q 111 547 -107 601 L -115 602 Q -314 630 -268 478 -447 473 -387 334 -293 185 -206 244 -66 207 13 287 M -206 244 L -246 256 M -641 140 Q -596 195 -529 158 -462 121 -477 58 -489 9 -526 -3 -561 -14 -613 9 -698 71 -641 140 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([153,153,153,1]));
    ctx.lineWidth=2.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape35(ctx,ctrans,frame,ratio,time){
    var pathData="M 548 80 L 561 78 588 83 603 95 Q 648 126 660 181 L 662 202 661 222 Q 659 259 637 287 L 631 294 Q 604 315 569 321 537 327 504 322 L 495 320 484 319 463 318 462 322 454 335 420 358 Q 393 373 363 376 L 280 372 263 366 Q 237 361 219 345 L 229 335 288 332 310 329 Q 343 317 371 295 393 278 387 254 L 404 254 Q 444 259 480 240 L 504 230 Q 539 218 557 187 570 165 569 141 567 107 548 80 M 475 275 L 463 318 475 275 M -240 584 Q -221 572 -209 559 -191 541 -193 519 L -173 520 -159 522 Q -123 519 -94 498 -66 477 -65 444 L -67 426 -70 391 -54 407 Q -34 430 -36 461 L -45 494 -76 549 -89 562 -110 581 -124 592 -147 605 -179 616 Q -206 622 -228 604 L -236 593 -240 584 M -633 100 L -627 98 -565 101 Q -536 113 -529 139 -522 166 -541 191 -560 217 -593 226 L -606 229 Q -632 220 -642 197 L -646 185 -649 154 Q -650 124 -633 100";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 219 345 L 205 328 Q 185 296 182 260 L 178 234 Q 171 205 183 178 196 149 220 130 238 117 259 122 L 272 128 278 113 Q 306 58 368 46 L 385 44 Q 427 44 463 66 L 492 95 Q 516 83 546 80 L 548 80 Q 567 107 569 141 570 165 557 187 539 218 504 230 L 480 240 Q 444 259 404 254 L 387 254 Q 393 278 371 295 343 317 310 329 L 288 332 229 335 219 345 M 252 220 Q 252 185 262 152 L 272 128 262 152 Q 252 185 252 220 M -240 584 L -244 573 Q -252 542 -242 511 L -242 502 -249 488 -257 478 -268 451 -275 418 Q -279 386 -257 365 -232 339 -201 352 L -182 361 Q -167 368 -161 382 L -141 371 -132 369 Q -97 368 -70 391 L -67 426 -65 444 Q -66 477 -94 498 -123 519 -159 522 L -173 520 -193 519 Q -191 541 -209 559 -221 572 -240 584 M -172 390 L -161 382 -172 390 M -633 100 Q -650 124 -649 154 L -646 185 -642 197 Q -632 220 -606 229 L -655 222 Q -683 210 -690 184 -697 157 -679 132 -662 109 -633 100";
    ctx.fillStyle=tocolor(ctrans.apply([204,204,204,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -161 382 L -172 390";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,204,153,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 548 80 L 561 78 588 83 603 95 Q 648 126 660 181 L 662 202 661 222 Q 659 259 637 287 L 631 294 Q 604 315 569 321 537 327 504 322 L 495 320 484 319 463 318 462 322 454 335 420 358 Q 393 373 363 376 L 280 372 263 366 Q 237 361 219 345 L 205 328 Q 185 296 182 260 L 178 234 Q 171 205 183 178 196 149 220 130 238 117 259 122 M 272 128 L 278 113 Q 306 58 368 46 L 385 44 Q 427 44 463 66 L 492 95 Q 516 83 546 80 L 548 80 M 463 318 L 475 275 M 272 128 L 262 152 Q 252 185 252 220 M -161 382 Q -167 368 -182 361 L -201 352 Q -232 339 -257 365 -279 386 -275 418 L -268 451 -257 478 -249 488 -242 502 -242 511 Q -252 542 -244 573 L -240 584 -236 593 -228 604 Q -206 622 -179 616 L -147 605 -124 592 -110 581 -89 562 -76 549 -45 494 -36 461 Q -34 430 -54 407 L -70 391 Q -97 368 -132 369 L -141 371 -161 382 M -606 229 L -593 226 Q -560 217 -541 191 -522 166 -529 139 -536 113 -565 101 L -627 98 -633 100 Q -662 109 -679 132 -697 157 -690 184 -683 210 -655 222 L -606 229 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([153,153,153,1]));
    ctx.lineWidth=2.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape36(ctx,ctrans,frame,ratio,time){
    var pathData="M -283 433 Q -275 461 -290 486 -304 512 -332 519 -360 527 -386 512 -411 498 -419 470 -426 442 -412 416 -397 391 -369 383 -341 376 -316 390 -290 405 -283 433 M 41 203 Q 60 170 97 160 134 150 166 169 198 189 208 225 218 262 199 294 181 327 144 337 107 347 74 328 42 309 32 273 22 236 41 203 M 355 37 Q 360 56 343 75 326 94 297 101 269 109 245 101 222 93 217 74 212 55 228 36 245 17 273 9 L 326 10 Q 350 18 355 37 M 345 -524 L 382 -519 Q 400 -509 405 -490 410 -470 400 -452 391 -434 371 -429 351 -423 333 -434 315 -444 310 -464 305 -483 315 -501 325 -518 345 -524";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 345 -524 Q 325 -518 315 -501 305 -483 310 -464 315 -444 333 -434 351 -423 371 -429 391 -434 400 -452 410 -470 405 -490 400 -509 382 -519 L 345 -524 M 355 37 Q 350 18 326 10 L 273 9 Q 245 17 228 36 212 55 217 74 222 93 245 101 269 109 297 101 326 94 343 75 360 56 355 37 M 41 203 Q 22 236 32 273 42 309 74 328 107 347 144 337 181 327 199 294 218 262 208 225 198 189 166 169 134 150 97 160 60 170 41 203 M -283 433 Q -290 405 -316 390 -341 376 -369 383 -397 391 -412 416 -426 442 -419 470 -411 498 -386 512 -360 527 -332 519 -304 512 -290 486 -275 461 -283 433 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([153,153,153,1]));
    ctx.lineWidth=2.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function sprite37(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 22;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape31",canvas,ctx,[0.519622802734375,0.0,0.0,0.519622802734375,716.0,1539.0],ctrans,1,0,0,time);
            break;
        case 1:
            place("shape31",canvas,ctx,[0.639129638671875,-0.0223236083984375,0.0223236083984375,0.639129638671875,922.0,1762.0],ctrans,1,0,0,time);
            break;
        case 2:
            place("shape31",canvas,ctx,[0.7575531005859375,-0.0529937744140625,0.0529937744140625,0.7575531005859375,1135.0,1981.0],ctrans,1,0,0,time);
            break;
        case 3:
            place("shape31",canvas,ctx,[0.8744354248046875,-0.0919647216796875,0.0919647216796875,0.8744354248046875,1352.0,2191.0],ctrans,1,0,0,time);
            break;
        case 4:
            place("shape31",canvas,ctx,[0.98980712890625,-0.13922119140625,0.13922119140625,0.98980712890625,1577.0,2399.0],ctrans,1,0,0,time);
            break;
        case 5:
            place("shape31",canvas,ctx,[0.98980712890625,-0.13922119140625,0.13922119140625,0.98980712890625,1577.0,2399.0],ctrans,1,0,0,time);
            break;
        case 6:
            place("shape32",canvas,ctx,[1.0,0.0,0.0,1.0,1546.0,2211.0],ctrans,1,0,0,time);
            break;
        case 7:
            place("shape32",canvas,ctx,[1.0,0.0,0.0,1.0,1546.0,2211.0],ctrans,1,0,0,time);
            break;
        case 8:
            place("shape32",canvas,ctx,[1.0,0.0,0.0,1.0,1546.0,2211.0],ctrans,1,0,0,time);
            break;
        case 9:
            place("shape33",canvas,ctx,[1.0,0.0,0.0,1.0,1744.0,2141.0],ctrans,1,0,0,time);
            break;
        case 10:
            place("shape33",canvas,ctx,[1.0,0.0,0.0,1.0,1744.0,2141.0],ctrans,1,0,0,time);
            break;
        case 11:
            place("shape33",canvas,ctx,[1.0,0.0,0.0,1.0,1744.0,2141.0],ctrans,1,0,0,time);
            break;
        case 12:
            place("shape34",canvas,ctx,[1.0,0.0,0.0,1.0,1640.0,2238.0],ctrans,1,0,0,time);
            break;
        case 13:
            place("shape34",canvas,ctx,[1.0,0.0,0.0,1.0,1640.0,2238.0],ctrans,1,0,0,time);
            break;
        case 14:
            place("shape34",canvas,ctx,[1.0,0.0,0.0,1.0,1640.0,2238.0],ctrans,1,0,0,time);
            break;
        case 15:
            place("shape35",canvas,ctx,[1.0,0.0,0.0,1.0,1908.0,2044.0],ctrans,1,0,0,time);
            break;
        case 16:
            place("shape35",canvas,ctx,[1.0,0.0,0.0,1.0,1908.0,2044.0],ctrans,1,0,0,time);
            break;
        case 17:
            place("shape35",canvas,ctx,[1.0,0.0,0.0,1.0,1908.0,2044.0],ctrans,1,0,0,time);
            break;
        case 18:
            place("shape36",canvas,ctx,[1.0,0.0,0.0,1.0,1986.0,2284.0],ctrans,1,0,0,time);
            break;
        case 19:
            place("shape36",canvas,ctx,[1.0,0.0,0.0,1.0,1986.0,2284.0],ctrans,1,0,0,time);
            break;
        case 20:
            place("shape36",canvas,ctx,[1.0,0.0,0.0,1.0,1986.0,2284.0],ctrans,1,0,0,time);
            break;
        case 21:
            break;
    }
}

function sprite38(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 1;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("sprite37",canvas,ctx,[-0.350860595703125,-0.4823455810546875,-0.4823455810546875,0.350860595703125,13681.0,3082.0],ctrans,1,(0+time)%22,0,time);
            break;
    }
}

var imageObj49 = document.createElement("img");
imageObj49.src="data:image/PNG;base64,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";
function image49(ctx,ctrans,frame,ratio,time){
    var pathData="M 0 0 L 0 2360 1840 2360 1840 0 0 0";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,0,0);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj49);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
}

function shape50(ctx,ctrans,frame,ratio,time){
    var pathData="M 8 336 L 1848 336 1848 2696 8 2696 8 336";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,8,336);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj49);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
}

function shape51(ctx,ctrans,frame,ratio,time){
    var pathData="M 0 326 L -284 326 -284 0 0 0 0 326";
    ctx.fillStyle=tocolor(ctrans.apply([1,1,1,0.0]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function sprite52(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 1;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape51",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
    }
}

function morphshape53(ctx,ctrans,frame,ratio,time){
    var pathData="M -276 -371 103 103 Q -276 -371 276 319 -165 -233 398 471 -53 -93 519 623 103 103 519 623 260 299 519 623 371 437 398 471 481 575 278 321 483 577 108 109 L 483 577 105 105 Q 483 577 -68 -111 371 437 -189 -263 L 367 433 -193 -267 Q 259 297 -311 -415 103 103 -311 -415 -53 -93 -311 -415 -165 -233 -189 -263 -276 -371 -68 -111 -276 -371 103 103";
    drawMorphPath(ctx,pathData,ratio,false);
    ctx.fillStyle=tocolor(ctrans.apply([Math.round(255+ratio*(0)/65535),Math.round(153+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(0+ratio*(0)/65535))/255)]));
    ctx.fill("evenodd");
    ctx.save();
    ctx.clip();
    ctx.transform(0.026763916015625+ratio*(0.006683349609375)/65535,0.0+ratio*(0)/65535,0.0+ratio*(0)/65535,0.026763916015625+ratio*(0.006683349609375)/65535,103.0+ratio*(0)/65535,103.0+ratio*(0)/65535);
    var grd=ctx.createRadialGradient(0.0+ratio*(0)/65535,0,0,0,0,16384);
    var s = 0.2901960784313726+ratio*(-0.12941176470588237)/65535;
    if(s<0) s = 0;
    if(s>1) s = 1;
    grd.addColorStop(s,tocolor(ctrans.apply([Math.round(255+ratio*(0)/65535),Math.round(21+ratio*(0)/65535),Math.round(21+ratio*(1)/65535),((Math.round(255+ratio*(-119)/65535))/255)])));
    var s = 0.8509803921568627+ratio*(0)/65535;
    if(s<0) s = 0;
    if(s>1) s = 1;
    grd.addColorStop(s,tocolor(ctrans.apply([Math.round(255+ratio*(0)/65535),Math.round(153+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(0+ratio*(0)/65535))/255)])));
    ctx.fillStyle = grd;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
    var pathData="M -276 -371 103 103 Q -276 -371 -68 -111 -165 -233 -189 -263 -53 -93 -311 -415 103 103 -311 -415 259 297 -311 -415 367 433 -193 -267 L 371 437 -189 -263 Q 483 577 -68 -111 483 577 105 105 L 483 577 108 109 Q 481 575 278 321 371 437 398 471 260 299 519 623 103 103 519 623 -53 -93 519 623 -165 -233 398 471 -276 -371 276 319 -276 -371 103 103";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([Math.round(0+ratio*(0)/65535),Math.round(0+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(0+ratio*(0)/65535))/255)]));
    ctx.lineWidth=0.0+ratio*(0)/65535;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawMorphPath(ctx,pathData,ratio,true,scaleMode);

}

function morphshape54(ctx,ctrans,frame,ratio,time){
    var pathData="M 0 0 107 107 Q 0 0 151 151 31 31 182 182 63 63 214 214 107 107 214 214 151 151 214 214 182 182 182 182 214 214 151 151 214 214 107 107 214 214 63 63 182 182 31 31 151 151 0 0 107 107 0 0 63 63 0 0 31 31 31 31 0 0 63 63 0 0 107 107";
    ctx.fillStyle=tocolor(ctrans.apply([Math.round(255+ratio*(0)/65535),Math.round(0+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(255+ratio*(-109)/65535))/255)]));
    drawMorphPath(ctx,pathData,ratio,false);

    ctx.fill("evenodd");
    var pathData="M 0 0 107 107 Q 0 0 63 63 31 31 31 31 63 63 0 0 107 107 0 0 151 151 0 0 182 182 31 31 214 214 63 63 214 214 107 107 214 214 151 151 182 182 182 182 151 151 214 214 107 107 214 214 63 63 214 214 31 31 182 182 0 0 151 151 0 0 107 107 0 0 63 63 31 31 31 31 63 63 0 0 107 107 0 0 151 151 0 0 182 182 31 31 214 214 63 63 214 214 107 107 214 214 151 151 182 182 182 182 151 151 214 214 107 107 214 214 63 63 214 214 31 31 182 182 0 0 151 151 0 0 107 107";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([Math.round(102+ratio*(0)/65535),Math.round(51+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(255+ratio*(0)/65535))/255)]));
    ctx.lineWidth=1.0+ratio*(0)/65535;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawMorphPath(ctx,pathData,ratio,true,scaleMode);

}

function morphshape55(ctx,ctrans,frame,ratio,time){
    var pathData="M -371 -285 103 103 Q -371 -285 319 280 -233 -171 471 405 -93 -57 623 528 103 103 623 528 299 264 623 528 437 377 471 405 575 490 321 282 577 492 109 108 L 577 492 105 105 Q 577 492 -111 -72 437 377 -263 -196 L 433 373 -267 -200 Q 297 262 -415 -320 103 103 -415 -320 -93 -57 -415 -320 -233 -171 -263 -196 -371 -285 -111 -72 -371 -285 103 103";
    drawMorphPath(ctx,pathData,ratio,false);
    ctx.fillStyle=tocolor(ctrans.apply([Math.round(255+ratio*(0)/65535),Math.round(153+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(0+ratio*(0)/65535))/255)]));
    ctx.fill("evenodd");
    ctx.save();
    ctx.clip();
    ctx.transform(0.033447265625+ratio*(-0.006072998046875)/65535,0.0+ratio*(0)/65535,0.0+ratio*(0)/65535,0.033447265625+ratio*(-0.006072998046875)/65535,103.0+ratio*(0)/65535,103.0+ratio*(0)/65535);
    var grd=ctx.createRadialGradient(0.0+ratio*(0)/65535,0,0,0,0,16384);
    var s = 0.1607843137254902+ratio*(0.11764705882352941)/65535;
    if(s<0) s = 0;
    if(s>1) s = 1;
    grd.addColorStop(s,tocolor(ctrans.apply([Math.round(255+ratio*(0)/65535),Math.round(21+ratio*(0)/65535),Math.round(21+ratio*(1)/65535),((Math.round(136+ratio*(108)/65535))/255)])));
    var s = 0.8509803921568627+ratio*(0)/65535;
    if(s<0) s = 0;
    if(s>1) s = 1;
    grd.addColorStop(s,tocolor(ctrans.apply([Math.round(255+ratio*(0)/65535),Math.round(153+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(0+ratio*(0)/65535))/255)])));
    ctx.fillStyle = grd;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
    var pathData="M -371 -285 103 103 Q -371 -285 -111 -72 -233 -171 -263 -196 -93 -57 -415 -320 103 103 -415 -320 297 262 -415 -320 433 373 -267 -200 L 437 377 -263 -196 Q 577 492 -111 -72 577 492 105 105 L 577 492 109 108 Q 575 490 321 282 437 377 471 405 299 264 623 528 103 103 623 528 -93 -57 623 528 -233 -171 471 405 -371 -285 319 280 -371 -285 103 103";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([Math.round(0+ratio*(0)/65535),Math.round(0+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(0+ratio*(0)/65535))/255)]));
    ctx.lineWidth=0.0+ratio*(0)/65535;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawMorphPath(ctx,pathData,ratio,true,scaleMode);

}

function morphshape56(ctx,ctrans,frame,ratio,time){
    var pathData="M 0 0 107 107 Q 0 0 151 151 31 31 182 182 63 63 214 214 107 107 214 214 151 151 214 214 182 182 182 182 214 214 151 151 214 214 107 107 214 214 63 63 182 182 31 31 151 151 0 0 107 107 0 0 63 63 0 0 31 31 31 31 0 0 63 63 0 0 107 107";
    ctx.fillStyle=tocolor(ctrans.apply([Math.round(255+ratio*(0)/65535),Math.round(0+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(146+ratio*(99)/65535))/255)]));
    drawMorphPath(ctx,pathData,ratio,false);

    ctx.fill("evenodd");
    var pathData="M 0 0 107 107 Q 0 0 63 63 31 31 31 31 63 63 0 0 107 107 0 0 151 151 0 0 182 182 31 31 214 214 63 63 214 214 107 107 214 214 151 151 182 182 182 182 151 151 214 214 107 107 214 214 63 63 214 214 31 31 182 182 0 0 151 151 0 0 107 107 0 0 63 63 31 31 31 31 63 63 0 0 107 107 0 0 151 151 0 0 182 182 31 31 214 214 63 63 214 214 107 107 214 214 151 151 182 182 182 182 151 151 214 214 107 107 214 214 63 63 214 214 31 31 182 182 0 0 151 151 0 0 107 107";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([Math.round(102+ratio*(0)/65535),Math.round(51+ratio*(0)/65535),Math.round(0+ratio*(1)/65535),((Math.round(255+ratio*(0)/65535))/255)]));
    ctx.lineWidth=1.0+ratio*(0)/65535;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawMorphPath(ctx,pathData,ratio,true,scaleMode);

}

function shape57(ctx,ctrans,frame,ratio,time){
    var pathData="M 373 -200 L 377 -196 Q 492 -72 492 105 L 492 108 Q 490 282 377 405 264 528 103 528 -57 528 -171 405 -285 280 -285 103 -285 -72 -171 -196 -57 -320 103 -320 262 -320 373 -200";
    drawPath(ctx,pathData,false);
    ctx.fillStyle=tocolor(ctrans.apply([255,153,0,0.0]));
    ctx.fill("evenodd");
    ctx.save();
    ctx.clip();
    ctx.transform(0.027374267578125,0,0,0.027374267578125,103,103);
    var grd=ctx.createRadialGradient(0.0,0,0,0,0,16384);
    grd.addColorStop(0.2784313725490196,tocolor(ctrans.apply([255,21,21,0.95686275])));
    grd.addColorStop(0.8509803921568627,tocolor(ctrans.apply([255,153,0,0.0])));
    ctx.fillStyle = grd;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
    var pathData="M 31 31 Q 63 0 107 0 151 0 182 31 214 63 214 107 214 151 182 182 151 214 107 214 63 214 31 182 0 151 0 107 0 63 31 31";
    ctx.fillStyle=tocolor(ctrans.apply([255,0,0,0.9607843]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 31 31 Q 63 0 107 0 151 0 182 31 214 63 214 107 214 151 182 182 151 214 107 214 63 214 31 182 0 151 0 107 0 63 31 31 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function sprite58(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 22;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 1:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,5958,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,5958,time);
            break;
        case 2:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,11916,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,11916,time);
            break;
        case 3:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,17873,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,17873,time);
            break;
        case 4:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,23831,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,23831,time);
            break;
        case 5:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,29789,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,29789,time);
            break;
        case 6:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,35747,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,35747,time);
            break;
        case 7:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,41705,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,41705,time);
            break;
        case 8:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,47663,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,47663,time);
            break;
        case 9:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,53620,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,53620,time);
            break;
        case 10:
            place("morphshape53",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,59578,time);
            place("morphshape54",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,59578,time);
            break;
        case 11:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 12:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,6554,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,6554,time);
            break;
        case 13:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,13107,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,13107,time);
            break;
        case 14:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,19661,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,19661,time);
            break;
        case 15:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,26214,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,26214,time);
            break;
        case 16:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,32768,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,32768,time);
            break;
        case 17:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,39322,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,39322,time);
            break;
        case 18:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,45875,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,45875,time);
            break;
        case 19:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,52429,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,52429,time);
            break;
        case 20:
            place("morphshape55",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,58982,time);
            place("morphshape56",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,58982,time);
            break;
        case 21:
            place("shape57",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
    }
}

function shape59(ctx,ctrans,frame,ratio,time){
    var pathData="M -615 -1244 L -521 -1239 Q -477 -1227 -477 -1206 L -478 -1194 -482 -1194 Q -494 -1220 -549 -1220 -604 -1220 -615 -1244 M -332 -1380 L -345 -1375 -404 -1392 Q -447 -1401 -447 -1416 L -446 -1424 -444 -1426 Q -378 -1428 -357 -1413 L -332 -1380 M -198 -1524 L -197 -1532 Q -195 -1532 -193 -1534 -176 -1535 -152 -1509 -129 -1486 -129 -1472 -129 -1466 -144 -1452 -157 -1460 -179 -1491 L -198 -1524 M -427 -1126 L -426 -1133 -418 -1183 Q -390 -1276 -279 -1348 -141 -1440 49 -1444 239 -1450 369 -1366 458 -1307 481 -1229 492 -1196 490 -1158 488 -1121 475 -1088 443 -1008 344 -944 205 -852 15 -847 -175 -842 -303 -926 -429 -1008 -427 -1126 M 303 -1452 Q 303 -1470 331 -1499 363 -1530 390 -1524 381 -1503 313 -1441 301 -1441 307 -1443 L 305 -1443 Q 303 -1444 303 -1452 M 68 -1565 L 69 -1516 Q 67 -1485 52 -1475 L 34 -1490 33 -1506 50 -1555 Q 68 -1596 68 -1565 M 508 -1308 L 507 -1316 Q 517 -1342 571 -1357 625 -1373 641 -1349 L 556 -1313 523 -1301 Q 511 -1301 508 -1308 M 754 -1144 L 755 -1154 755 -1157 Q 736 -1363 552 -1482 368 -1600 67 -1598 -234 -1597 -452 -1454 -670 -1311 -681 -1117 -684 -1067 -673 -1022 L -671 -1013 -668 -1004 Q -630 -883 -489 -791 -287 -660 11 -667 309 -676 527 -818 700 -932 742 -1077 L 754 -1144 M 533 -1161 Q 525 -1161 524 -1164 L 525 -1170 Q 531 -1190 593 -1199 659 -1207 683 -1173 671 -1174 661 -1181 L 648 -1188 533 -1161 M 535 -995 Q 493 -1003 493 -1022 L 494 -1029 496 -1030 Q 535 -1036 578 -1019 620 -1003 620 -986 620 -975 616 -980 L 535 -995 M 37 -814 L 40 -817 69 -789 71 -757 71 -735 Q 68 -714 57 -714 44 -714 45 -719 L 36 -806 37 -814 M 363 -802 L 358 -798 Q 334 -807 302 -843 273 -876 273 -886 L 277 -893 286 -894 Q 366 -846 366 -812 L 363 -802 M -332 -894 Q -372 -876 -435 -821 -448 -821 -447 -825 L -394 -865 -332 -898 -332 -894 M -145 -819 Q -145 -803 -157 -764 -172 -712 -192 -712 -204 -712 -198 -715 L -200 -719 -202 -730 Q -202 -751 -174 -806 -145 -861 -145 -819 M -545 -1073 Q -462 -1093 -462 -1058 -462 -1047 -464 -1049 L -490 -1044 -570 -1031 Q -603 -1019 -617 -1019 L -632 -1023 -638 -1030 Q -625 -1053 -545 -1073";
    ctx.fillStyle=tocolor(ctrans.apply([153,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -668 -1003 Q -594 -728 -476 -607 -327 -445 -85 -414 413 -383 577 -615 738 -844 754 -1144 L 742 -1077 Q 700 -932 527 -818 309 -676 11 -667 -287 -660 -489 -791 -630 -883 -668 -1004 L -668 -1003 M 148 -501 Q 268 -509 344 -527 363 -568 364 -609 269 -572 160 -565 L 163 -549 Q 163 -535 148 -501 M 147 -564 L 108 -563 -73 -567 -66 -540 -63 -500 -63 -498 -37 -496 137 -501 Q 146 -536 147 -564 M 593 -803 Q 634 -847 663 -856 L 666 -855 Q 641 -789 523 -699 452 -645 371 -612 L 378 -582 373 -547 369 -533 427 -557 Q 450 -569 486 -603 512 -628 545 -635 509 -560 357 -517 L 351 -515 350 -515 337 -511 Q 198 -475 38 -475 -76 -475 -186 -505 -245 -522 -317 -551 L -313 -554 -176 -521 -85 -502 -88 -547 -81 -567 -211 -579 Q -315 -592 -370 -621 -406 -638 -444 -670 L -499 -718 Q -497 -718 -495 -720 -446 -683 -394 -659 L -400 -695 -398 -705 -395 -705 -386 -673 -379 -652 -371 -650 Q -313 -626 -217 -614 L -219 -628 Q -219 -664 -199 -656 L -198 -612 26 -602 33 -602 30 -613 Q 30 -630 37 -648 L 40 -648 50 -619 55 -602 262 -621 Q 270 -649 270 -668 L 266 -680 263 -690 Q 276 -686 281 -661 L 285 -633 282 -624 Q 406 -651 487 -705 L 500 -747 498 -766 Q 510 -763 512 -747 L 511 -726 510 -721 593 -803";
    ctx.fillStyle=tocolor(ctrans.apply([111,111,111,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -198 -1524 L -179 -1491 Q -157 -1460 -144 -1452 -129 -1466 -129 -1472 -129 -1486 -152 -1509 -176 -1535 -193 -1534 -195 -1532 -197 -1532 L -198 -1524 M -332 -1380 L -357 -1413 Q -378 -1428 -444 -1426 L -446 -1424 -447 -1416 Q -447 -1401 -404 -1392 L -345 -1375 -332 -1380 M -615 -1244 Q -604 -1220 -549 -1220 -494 -1220 -482 -1194 L -478 -1194 -477 -1206 Q -477 -1227 -521 -1239 L -615 -1244 M 508 -1308 Q 511 -1301 523 -1301 L 556 -1313 641 -1349 Q 625 -1373 571 -1357 517 -1342 507 -1316 L 508 -1308 M 68 -1565 Q 68 -1596 50 -1555 L 33 -1506 34 -1490 52 -1475 Q 67 -1485 69 -1516 L 68 -1565 M 303 -1452 Q 303 -1444 305 -1443 L 307 -1443 Q 301 -1441 313 -1441 381 -1503 390 -1524 363 -1530 331 -1499 303 -1470 303 -1452 M 363 -802 L 366 -812 Q 366 -846 286 -894 L 277 -893 273 -886 Q 273 -876 302 -843 334 -807 358 -798 L 363 -802 M 37 -814 L 36 -806 45 -719 Q 44 -714 57 -714 68 -714 71 -735 L 71 -757 69 -789 40 -817 37 -814 M 535 -995 L 616 -980 Q 620 -975 620 -986 620 -1003 578 -1019 535 -1036 496 -1030 L 494 -1029 493 -1022 Q 493 -1003 535 -995 M 533 -1161 L 648 -1188 661 -1181 Q 671 -1174 683 -1173 659 -1207 593 -1199 531 -1190 525 -1170 L 524 -1164 Q 525 -1161 533 -1161 M -545 -1073 Q -625 -1053 -638 -1030 L -632 -1023 -617 -1019 Q -603 -1019 -570 -1031 L -490 -1044 -464 -1049 Q -462 -1047 -462 -1058 -462 -1093 -545 -1073 M -145 -819 Q -145 -861 -174 -806 -202 -751 -202 -730 L -200 -719 -198 -715 Q -204 -712 -192 -712 -172 -712 -157 -764 -145 -803 -145 -819 M -332 -894 L -332 -898 -394 -865 -447 -825 Q -448 -821 -435 -821 -372 -876 -332 -894";
    ctx.fillStyle=tocolor(ctrans.apply([179,179,179,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 593 -803 L 510 -721 511 -726 512 -747 Q 510 -763 498 -766 L 500 -747 487 -705 Q 406 -651 282 -624 L 285 -633 281 -661 Q 276 -686 263 -690 L 266 -680 270 -668 Q 270 -649 262 -621 L 55 -602 50 -619 40 -648 37 -648 Q 30 -630 30 -613 L 33 -602 26 -602 -198 -612 -199 -656 Q -219 -664 -219 -628 L -217 -614 Q -313 -626 -371 -650 L -379 -652 -386 -673 -395 -705 -398 -705 -400 -695 -394 -659 Q -446 -683 -495 -720 -497 -718 -499 -718 L -444 -670 Q -406 -638 -370 -621 -315 -592 -211 -579 L -81 -567 -88 -547 -85 -502 -176 -521 -313 -554 -317 -551 Q -245 -522 -186 -505 -76 -475 38 -475 198 -475 337 -511 L 350 -515 351 -515 357 -517 Q 509 -560 545 -635 512 -628 486 -603 450 -569 427 -557 L 369 -533 373 -547 378 -582 371 -612 Q 452 -645 523 -699 641 -789 666 -855 L 663 -856 Q 634 -847 593 -803 M 147 -564 Q 146 -536 137 -501 L -37 -496 -63 -498 -63 -500 -66 -540 -73 -567 108 -563 147 -564 M 148 -501 Q 163 -535 163 -549 L 160 -565 Q 269 -572 364 -609 363 -568 344 -527 268 -509 148 -501";
    ctx.fillStyle=tocolor(ctrans.apply([98,98,98,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 475 -1088 Q 488 -1121 490 -1158 492 -1196 481 -1229 458 -1307 369 -1366 239 -1450 49 -1444 -141 -1440 -279 -1348 -390 -1276 -418 -1183 L -426 -1133 -427 -1126 Q -210 -1373 83 -1356 389 -1348 475 -1088 M -18 -1132 Q -141 -1142 -145 -1110 -149 -1079 -111 -1032 -73 -986 38 -974 150 -964 208 -1006 252 -1038 252 -1063 252 -1087 227 -1101 203 -1115 170 -1115 L 138 -1119 -18 -1132";
    ctx.fillStyle=tocolor(ctrans.apply([97,52,22,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -427 -1126 Q -429 -1008 -303 -926 -175 -842 15 -847 205 -852 344 -944 443 -1008 475 -1088 389 -1348 83 -1356 -210 -1373 -427 -1126 M -18 -1132 L 138 -1119 170 -1115 Q 203 -1115 227 -1101 252 -1087 252 -1063 252 -1038 208 -1006 150 -964 38 -974 -73 -986 -111 -1032 -149 -1079 -145 -1110 -141 -1142 -18 -1132";
    ctx.fillStyle=tocolor(ctrans.apply([137,74,33,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 475 -1088 Q 488 -1121 490 -1158 492 -1196 481 -1229 458 -1307 369 -1366 239 -1450 49 -1444 -141 -1440 -279 -1348 -390 -1276 -418 -1183 L -426 -1133 -427 -1126 Q -429 -1008 -303 -926 -175 -842 15 -847 205 -852 344 -944 443 -1008 475 -1088 M 754 -1144 L 755 -1154 755 -1157 Q 736 -1363 552 -1482 368 -1600 67 -1598 -234 -1597 -452 -1454 -670 -1311 -681 -1117 -684 -1067 -673 -1022 L -671 -1013 -668 -1003 Q -594 -728 -476 -607 -327 -445 -85 -414 413 -383 577 -615 738 -844 754 -1144 L 742 -1077 Q 700 -932 527 -818 309 -676 11 -667 -287 -660 -489 -791 -630 -883 -668 -1004 L -671 -1013";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 119 -1579 L 107 -1577 Q 98 -1577 63 -1611 L 27 -1645 Q -2 -1645 -36 -1621 L -37 -1621 -87 -1088 Q 27 -980 163 -1076 L 119 -1579";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -37 -1621 L -36 -1621 Q -2 -1645 27 -1645 L 63 -1611 Q 98 -1577 107 -1577 L 119 -1579 114 -1635 113 -1657 112 -1658 102 -1783 -21 -1783 -37 -1621 M 114 -1635 L 112 -1658 114 -1635";
    ctx.fillStyle=tocolor(ctrans.apply([54,90,90,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 119 -1579 L 163 -1076 Q 27 -980 -87 -1088 L -37 -1621 -21 -1783 102 -1783 112 -1658 114 -1635 119 -1579 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -396 -2455 Q -434 -2484 -434 -2491 -423 -2531 -398 -2531 -350 -2531 -329 -2496 -318 -2477 -318 -2453 -318 -2447 -323 -2440 -330 -2427 -346 -2427 -358 -2427 -396 -2455 M -799 -2014 L -827 -2047 Q -862 -2099 -862 -2123 -862 -2194 -684 -2334 -517 -2466 -505 -2429 -479 -2435 -437 -2416 -400 -2396 -385 -2378 -371 -2359 -340 -2353 L -171 -2345 Q 62 -2345 71 -2349 L 222 -2354 425 -2358 557 -2364 578 -2367 Q 662 -2367 697 -2287 716 -2242 716 -2191 L 716 -2166 Q 713 -2141 697 -2141 L 694 -2141 694 -1901 694 -1862 Q 698 -1735 572 -1750 L -443 -1842 -443 -1817 -445 -1804 Q -457 -1682 -589 -1799 L -760 -1970 -772 -1981 -799 -2014 M -440 -2379 L -439 -2378 -444 -2389 -440 -2379 M -621 -1695 Q -571 -1681 -509 -1678 -446 -1675 -397 -1732 -349 -1791 -276 -1791 L 81 -1746 Q 409 -1701 560 -1701 703 -1701 761 -1719 L 801 -1746 835 -1780 864 -1814 915 -1902 917 -1903 912 -2234 Q 906 -2480 681 -2484 210 -2475 -242 -2404 -327 -2653 -538 -2531 L -881 -2231 Q -1030 -2083 -861 -1916 L -621 -1695 M 689 -2400 Q 689 -2463 766 -2430 842 -2398 842 -2337 L 839 -2311 Q 830 -2287 817 -2281 805 -2276 779 -2297 L 733 -2339 702 -2372 Q 689 -2383 689 -2400 M 496 -2422 Q 505 -2447 574 -2447 645 -2447 645 -2415 645 -2405 629 -2401 L 550 -2398 Q 489 -2398 496 -2422";
    ctx.fillStyle=tocolor(ctrans.apply([62,176,96,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -396 -2455 Q -358 -2427 -346 -2427 -330 -2427 -323 -2440 -318 -2447 -318 -2453 -318 -2477 -329 -2496 -350 -2531 -398 -2531 -423 -2531 -434 -2491 -434 -2484 -396 -2455 M 496 -2422 Q 489 -2398 550 -2398 L 629 -2401 Q 645 -2405 645 -2415 645 -2447 574 -2447 505 -2447 496 -2422 M 689 -2400 Q 689 -2383 702 -2372 L 733 -2339 779 -2297 Q 805 -2276 817 -2281 830 -2287 839 -2311 L 842 -2337 Q 842 -2398 766 -2430 689 -2463 689 -2400";
    ctx.fillStyle=tocolor(ctrans.apply([111,204,138,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 694 -2141 L 697 -2141 Q 713 -2141 716 -2166 L 716 -2191 Q 716 -2242 697 -2287 662 -2367 578 -2367 L 557 -2364 425 -2358 222 -2354 71 -2349 Q 62 -2345 -171 -2345 L -340 -2353 Q -371 -2359 -385 -2378 -400 -2396 -437 -2416 -479 -2435 -505 -2429 -517 -2466 -684 -2334 -862 -2194 -862 -2123 -862 -2099 -827 -2047 L -799 -2014 -808 -2026 Q -831 -2069 -820 -2107 -809 -2141 -775 -2173 L -561 -2370 -544 -2384 Q -498 -2422 -470 -2415 L -445 -2392 -444 -2390 -444 -2389 -439 -2378 -440 -2379 Q -431 -2356 -430 -2320 L -429 -2319 -430 -2319 -429 -2294 560 -2313 Q 657 -2320 683 -2240 693 -2212 694 -2172 L 694 -2141 M 917 -1903 L 915 -1902 864 -1814 835 -1780 801 -1746 761 -1719 Q 703 -1701 560 -1701 409 -1701 81 -1746 L -276 -1791 Q -349 -1791 -397 -1732 -446 -1675 -509 -1678 -571 -1681 -621 -1695 L -605 -1681 -601 -1678 -563 -1653 -555 -1647 -554 -1647 Q -340 -1519 -260 -1727 331 -1628 709 -1612 910 -1617 918 -1826 L 917 -1846 917 -1854 917 -1903 M -563 -1653 L -554 -1647 -563 -1653";
    ctx.fillStyle=tocolor(ctrans.apply([51,145,79,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -674 -2087 L -640 -2104 Q -490 -2174 -264 -2174 L 187 -2151 Q 473 -2123 552 -2070 L 585 -2047 581 -2092 Q 566 -2179 399 -2208 232 -2237 -35 -2238 L -488 -2214 Q -663 -2190 -674 -2087";
    ctx.fillStyle=tocolor(ctrans.apply([2,219,219,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -674 -2087 L -674 -2073 Q -674 -1959 -494 -1920 -313 -1881 101 -1859 515 -1837 555 -1921 586 -1983 585 -2047 L 552 -2070 Q 473 -2123 187 -2151 L -264 -2174 Q -490 -2174 -640 -2104 L -674 -2087";
    ctx.fillStyle=tocolor(ctrans.apply([36,253,253,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -772 -1981 L -760 -1970 -589 -1799 Q -457 -1682 -445 -1804 L -443 -1817 -443 -1842 572 -1750 Q 698 -1735 694 -1862 L 694 -1901 686 -1901 Q 666 -1901 654 -1934 L 642 -1986 Q 633 -2011 585 -2047 586 -1983 555 -1921 515 -1837 101 -1859 -313 -1881 -494 -1920 -674 -1959 -674 -2073 L -674 -2087 Q -762 -2038 -772 -1981";
    ctx.fillStyle=tocolor(ctrans.apply([2,236,236,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -799 -2014 L -772 -1981 Q -762 -2038 -674 -2087 -663 -2190 -488 -2214 L -35 -2238 Q 232 -2237 399 -2208 566 -2179 581 -2092 L 585 -2047 Q 633 -2011 642 -1986 L 654 -1934 Q 666 -1901 686 -1901 L 694 -1901 694 -2141 694 -2172 Q 693 -2212 683 -2240 657 -2320 560 -2313 L -429 -2294 -430 -2319 -430 -2320 Q -431 -2356 -440 -2379 L -444 -2389 -444 -2390 -445 -2392 -470 -2415 Q -498 -2422 -544 -2384 L -561 -2370 -775 -2173 Q -809 -2141 -820 -2107 -831 -2069 -808 -2026 L -799 -2014";
    ctx.fillStyle=tocolor(ctrans.apply([3,192,191,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -799 -2014 L -772 -1981 -760 -1970 -589 -1799 Q -457 -1682 -445 -1804 L -443 -1817 -443 -1842 572 -1750 Q 698 -1735 694 -1862 L 694 -1901 694 -2141 694 -2172 Q 693 -2212 683 -2240 657 -2320 560 -2313 L -429 -2294 -430 -2319 -430 -2320 Q -431 -2356 -440 -2379 L -444 -2389 -444 -2390 -445 -2392 -470 -2415 Q -498 -2422 -544 -2384 L -561 -2370 -775 -2173 Q -809 -2141 -820 -2107 -831 -2069 -808 -2026 M -621 -1695 L -861 -1916 Q -1030 -2083 -881 -2231 L -538 -2531 Q -327 -2653 -242 -2404 210 -2475 681 -2484 906 -2480 912 -2234 L 917 -1903 917 -1854 M 917 -1846 L 918 -1826 Q 910 -1617 709 -1612 331 -1628 -260 -1727 -340 -1519 -554 -1647 L -563 -1653 -601 -1678 -605 -1681 -621 -1695";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function font60(ctx,ch,textColor){
    defaultFill = textColor;
    switch(ch){
    }
}

function text61(ctx,ctrans,frame,ratio,time){
    var textColor = tocolor(ctrans.apply([0,0,0,1]));
}

function shape62(ctx,ctrans,frame,ratio,time){
    var pathData="M -615 -1244 L -521 -1239 Q -477 -1227 -477 -1206 L -478 -1194 -482 -1194 Q -494 -1220 -549 -1220 -604 -1220 -615 -1244 M -332 -1380 L -345 -1375 -404 -1392 Q -447 -1401 -447 -1416 L -446 -1424 -444 -1426 Q -378 -1428 -357 -1413 L -332 -1380 M -198 -1524 L -197 -1532 Q -195 -1532 -193 -1534 -176 -1535 -152 -1509 -129 -1486 -129 -1472 -129 -1466 -144 -1452 -157 -1460 -179 -1491 L -198 -1524 M -427 -1126 L -426 -1133 -418 -1183 Q -390 -1276 -279 -1348 -141 -1440 49 -1444 239 -1450 369 -1366 458 -1307 481 -1229 492 -1196 490 -1158 488 -1121 475 -1088 443 -1008 344 -944 205 -852 15 -847 -175 -842 -303 -926 -429 -1008 -427 -1126 M 303 -1452 Q 303 -1470 331 -1499 363 -1530 390 -1524 381 -1503 313 -1441 301 -1441 307 -1443 L 305 -1443 Q 303 -1444 303 -1452 M 50 -1555 Q 68 -1596 68 -1565 L 69 -1516 Q 67 -1485 52 -1475 L 34 -1490 33 -1506 50 -1555 M 523 -1301 Q 511 -1301 508 -1308 L 507 -1316 Q 517 -1342 571 -1357 625 -1373 641 -1349 L 556 -1313 523 -1301 M 754 -1144 L 755 -1154 755 -1157 Q 736 -1363 552 -1482 368 -1600 67 -1598 -234 -1597 -452 -1454 -670 -1311 -681 -1117 -684 -1067 -673 -1022 L -671 -1013 -668 -1004 Q -630 -883 -489 -791 -287 -660 11 -667 309 -676 527 -818 700 -932 742 -1077 L 754 -1144 M 535 -995 Q 493 -1003 493 -1022 L 494 -1029 496 -1030 Q 535 -1036 578 -1019 620 -1003 620 -986 620 -975 616 -980 L 535 -995 M 533 -1161 Q 525 -1161 524 -1164 L 525 -1170 Q 531 -1190 593 -1199 659 -1207 683 -1173 671 -1174 661 -1181 L 648 -1188 533 -1161 M 37 -814 L 40 -817 69 -789 71 -757 71 -735 Q 68 -714 57 -714 44 -714 45 -719 L 36 -806 37 -814 M 363 -802 L 358 -798 Q 334 -807 302 -843 273 -876 273 -886 L 277 -893 286 -894 Q 366 -846 366 -812 L 363 -802 M -332 -898 L -332 -894 Q -372 -876 -435 -821 -448 -821 -447 -825 L -394 -865 -332 -898 M -174 -806 Q -145 -861 -145 -819 -145 -803 -157 -764 -172 -712 -192 -712 -204 -712 -198 -715 L -200 -719 -202 -730 Q -202 -751 -174 -806 M -545 -1073 Q -462 -1093 -462 -1058 -462 -1047 -464 -1049 L -490 -1044 -570 -1031 Q -603 -1019 -617 -1019 L -632 -1023 -638 -1030 Q -625 -1053 -545 -1073";
    ctx.fillStyle=tocolor(ctrans.apply([153,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -668 -1003 Q -594 -728 -476 -607 -327 -445 -85 -414 413 -383 577 -615 738 -844 754 -1144 L 742 -1077 Q 700 -932 527 -818 309 -676 11 -667 -287 -660 -489 -791 -630 -883 -668 -1004 L -668 -1003 M 148 -501 Q 268 -509 344 -527 363 -568 364 -609 269 -572 160 -565 L 163 -549 Q 163 -535 148 -501 M 147 -564 L 108 -563 -73 -567 -66 -540 -63 -500 -63 -498 -37 -496 137 -501 Q 146 -536 147 -564 M 593 -803 Q 634 -847 663 -856 L 666 -855 Q 641 -789 523 -699 452 -645 371 -612 L 378 -582 373 -547 369 -533 427 -557 Q 450 -569 486 -603 512 -628 545 -635 509 -560 357 -517 L 351 -515 350 -515 337 -511 Q 198 -475 38 -475 -76 -475 -186 -505 -245 -522 -317 -551 L -313 -554 -176 -521 -85 -502 -88 -547 -81 -567 -211 -579 Q -315 -592 -370 -621 -406 -638 -444 -670 L -499 -718 Q -497 -718 -495 -720 -446 -683 -394 -659 L -400 -695 -398 -705 -395 -705 -386 -673 -379 -652 -371 -650 Q -313 -626 -217 -614 L -219 -628 Q -219 -664 -199 -656 L -198 -612 26 -602 33 -602 30 -613 Q 30 -630 37 -648 L 40 -648 50 -619 55 -602 262 -621 Q 270 -649 270 -668 L 266 -680 263 -690 Q 276 -686 281 -661 L 285 -633 282 -624 Q 406 -651 487 -705 L 500 -747 498 -766 Q 510 -763 512 -747 L 511 -726 510 -721 593 -803";
    ctx.fillStyle=tocolor(ctrans.apply([111,111,111,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -198 -1524 L -179 -1491 Q -157 -1460 -144 -1452 -129 -1466 -129 -1472 -129 -1486 -152 -1509 -176 -1535 -193 -1534 -195 -1532 -197 -1532 L -198 -1524 M -332 -1380 L -357 -1413 Q -378 -1428 -444 -1426 L -446 -1424 -447 -1416 Q -447 -1401 -404 -1392 L -345 -1375 -332 -1380 M -615 -1244 Q -604 -1220 -549 -1220 -494 -1220 -482 -1194 L -478 -1194 -477 -1206 Q -477 -1227 -521 -1239 L -615 -1244 M 523 -1301 L 556 -1313 641 -1349 Q 625 -1373 571 -1357 517 -1342 507 -1316 L 508 -1308 Q 511 -1301 523 -1301 M 50 -1555 L 33 -1506 34 -1490 52 -1475 Q 67 -1485 69 -1516 L 68 -1565 Q 68 -1596 50 -1555 M 303 -1452 Q 303 -1444 305 -1443 L 307 -1443 Q 301 -1441 313 -1441 381 -1503 390 -1524 363 -1530 331 -1499 303 -1470 303 -1452 M 363 -802 L 366 -812 Q 366 -846 286 -894 L 277 -893 273 -886 Q 273 -876 302 -843 334 -807 358 -798 L 363 -802 M 37 -814 L 36 -806 45 -719 Q 44 -714 57 -714 68 -714 71 -735 L 71 -757 69 -789 40 -817 37 -814 M 533 -1161 L 648 -1188 661 -1181 Q 671 -1174 683 -1173 659 -1207 593 -1199 531 -1190 525 -1170 L 524 -1164 Q 525 -1161 533 -1161 M 535 -995 L 616 -980 Q 620 -975 620 -986 620 -1003 578 -1019 535 -1036 496 -1030 L 494 -1029 493 -1022 Q 493 -1003 535 -995 M -545 -1073 Q -625 -1053 -638 -1030 L -632 -1023 -617 -1019 Q -603 -1019 -570 -1031 L -490 -1044 -464 -1049 Q -462 -1047 -462 -1058 -462 -1093 -545 -1073 M -174 -806 Q -202 -751 -202 -730 L -200 -719 -198 -715 Q -204 -712 -192 -712 -172 -712 -157 -764 -145 -803 -145 -819 -145 -861 -174 -806 M -332 -898 L -394 -865 -447 -825 Q -448 -821 -435 -821 -372 -876 -332 -894 L -332 -898";
    ctx.fillStyle=tocolor(ctrans.apply([179,179,179,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 593 -803 L 510 -721 511 -726 512 -747 Q 510 -763 498 -766 L 500 -747 487 -705 Q 406 -651 282 -624 L 285 -633 281 -661 Q 276 -686 263 -690 L 266 -680 270 -668 Q 270 -649 262 -621 L 55 -602 50 -619 40 -648 37 -648 Q 30 -630 30 -613 L 33 -602 26 -602 -198 -612 -199 -656 Q -219 -664 -219 -628 L -217 -614 Q -313 -626 -371 -650 L -379 -652 -386 -673 -395 -705 -398 -705 -400 -695 -394 -659 Q -446 -683 -495 -720 -497 -718 -499 -718 L -444 -670 Q -406 -638 -370 -621 -315 -592 -211 -579 L -81 -567 -88 -547 -85 -502 -176 -521 -313 -554 -317 -551 Q -245 -522 -186 -505 -76 -475 38 -475 198 -475 337 -511 L 350 -515 351 -515 357 -517 Q 509 -560 545 -635 512 -628 486 -603 450 -569 427 -557 L 369 -533 373 -547 378 -582 371 -612 Q 452 -645 523 -699 641 -789 666 -855 L 663 -856 Q 634 -847 593 -803 M 147 -564 Q 146 -536 137 -501 L -37 -496 -63 -498 -63 -500 -66 -540 -73 -567 108 -563 147 -564 M 148 -501 Q 163 -535 163 -549 L 160 -565 Q 269 -572 364 -609 363 -568 344 -527 268 -509 148 -501";
    ctx.fillStyle=tocolor(ctrans.apply([98,98,98,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 475 -1088 Q 488 -1121 490 -1158 492 -1196 481 -1229 458 -1307 369 -1366 239 -1450 49 -1444 -141 -1440 -279 -1348 -390 -1276 -418 -1183 L -426 -1133 -427 -1126 Q -210 -1373 83 -1356 389 -1348 475 -1088 M -18 -1132 Q -141 -1142 -145 -1110 -149 -1079 -111 -1032 -73 -986 38 -974 150 -964 208 -1006 252 -1038 252 -1063 252 -1087 227 -1101 203 -1115 170 -1115 L 138 -1119 -18 -1132";
    ctx.fillStyle=tocolor(ctrans.apply([97,52,22,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -427 -1126 Q -429 -1008 -303 -926 -175 -842 15 -847 205 -852 344 -944 443 -1008 475 -1088 389 -1348 83 -1356 -210 -1373 -427 -1126 M -18 -1132 L 138 -1119 170 -1115 Q 203 -1115 227 -1101 252 -1087 252 -1063 252 -1038 208 -1006 150 -964 38 -974 -73 -986 -111 -1032 -149 -1079 -145 -1110 -141 -1142 -18 -1132";
    ctx.fillStyle=tocolor(ctrans.apply([137,74,33,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 475 -1088 Q 488 -1121 490 -1158 492 -1196 481 -1229 458 -1307 369 -1366 239 -1450 49 -1444 -141 -1440 -279 -1348 -390 -1276 -418 -1183 L -426 -1133 -427 -1126 Q -429 -1008 -303 -926 -175 -842 15 -847 205 -852 344 -944 443 -1008 475 -1088 M 754 -1144 L 755 -1154 755 -1157 Q 736 -1363 552 -1482 368 -1600 67 -1598 -234 -1597 -452 -1454 -670 -1311 -681 -1117 -684 -1067 -673 -1022 L -671 -1013 -668 -1003 Q -594 -728 -476 -607 -327 -445 -85 -414 413 -383 577 -615 738 -844 754 -1144 L 742 -1077 Q 700 -932 527 -818 309 -676 11 -667 -287 -660 -489 -791 -630 -883 -668 -1004 L -671 -1013";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 119 -1579 L 107 -1577 Q 98 -1577 63 -1611 L 27 -1645 Q -2 -1645 -36 -1621 L -37 -1621 -87 -1088 Q 27 -980 163 -1076 L 119 -1579";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -37 -1621 L -36 -1621 Q -2 -1645 27 -1645 L 63 -1611 Q 98 -1577 107 -1577 L 119 -1579 114 -1635 113 -1657 112 -1658 102 -1783 -21 -1783 -37 -1621 M 114 -1635 L 112 -1658 114 -1635";
    ctx.fillStyle=tocolor(ctrans.apply([54,90,90,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 119 -1579 L 163 -1076 Q 27 -980 -87 -1088 L -37 -1621 -21 -1783 102 -1783 112 -1658 114 -1635 119 -1579 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -396 -2455 Q -434 -2484 -434 -2491 -423 -2531 -398 -2531 -350 -2531 -329 -2496 -318 -2477 -318 -2453 -318 -2447 -323 -2440 -330 -2427 -346 -2427 -358 -2427 -396 -2455 M -799 -2014 L -827 -2047 Q -862 -2099 -862 -2123 -862 -2194 -684 -2334 -517 -2466 -505 -2429 -479 -2435 -437 -2416 -400 -2396 -385 -2378 -371 -2359 -340 -2353 L -171 -2345 Q 62 -2345 71 -2349 L 222 -2354 425 -2358 557 -2364 578 -2367 Q 662 -2367 697 -2287 716 -2242 716 -2191 L 716 -2166 Q 713 -2141 697 -2141 L 694 -2141 694 -1901 694 -1862 Q 698 -1735 572 -1750 L -443 -1842 -443 -1817 -445 -1804 Q -457 -1682 -589 -1799 L -760 -1970 -772 -1981 -799 -2014 M -440 -2379 L -439 -2378 -444 -2389 -440 -2379 M -621 -1695 Q -571 -1681 -509 -1678 -446 -1675 -397 -1732 -349 -1791 -276 -1791 L 81 -1746 Q 409 -1701 560 -1701 703 -1701 761 -1719 L 801 -1746 835 -1780 864 -1814 915 -1902 917 -1903 912 -2234 Q 906 -2480 681 -2484 210 -2475 -242 -2404 -327 -2653 -538 -2531 L -881 -2231 Q -1030 -2083 -861 -1916 L -621 -1695 M 689 -2400 Q 689 -2463 766 -2430 842 -2398 842 -2337 L 839 -2311 Q 830 -2287 817 -2281 805 -2276 779 -2297 L 733 -2339 702 -2372 Q 689 -2383 689 -2400 M 496 -2422 Q 505 -2447 574 -2447 645 -2447 645 -2415 645 -2405 629 -2401 L 550 -2398 Q 489 -2398 496 -2422";
    ctx.fillStyle=tocolor(ctrans.apply([62,176,96,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -396 -2455 Q -358 -2427 -346 -2427 -330 -2427 -323 -2440 -318 -2447 -318 -2453 -318 -2477 -329 -2496 -350 -2531 -398 -2531 -423 -2531 -434 -2491 -434 -2484 -396 -2455 M 496 -2422 Q 489 -2398 550 -2398 L 629 -2401 Q 645 -2405 645 -2415 645 -2447 574 -2447 505 -2447 496 -2422 M 689 -2400 Q 689 -2383 702 -2372 L 733 -2339 779 -2297 Q 805 -2276 817 -2281 830 -2287 839 -2311 L 842 -2337 Q 842 -2398 766 -2430 689 -2463 689 -2400";
    ctx.fillStyle=tocolor(ctrans.apply([111,204,138,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 694 -2141 L 697 -2141 Q 713 -2141 716 -2166 L 716 -2191 Q 716 -2242 697 -2287 662 -2367 578 -2367 L 557 -2364 425 -2358 222 -2354 71 -2349 Q 62 -2345 -171 -2345 L -340 -2353 Q -371 -2359 -385 -2378 -400 -2396 -437 -2416 -479 -2435 -505 -2429 -517 -2466 -684 -2334 -862 -2194 -862 -2123 -862 -2099 -827 -2047 L -799 -2014 -808 -2026 Q -831 -2069 -820 -2107 -809 -2141 -775 -2173 L -561 -2370 -544 -2384 Q -498 -2422 -470 -2415 L -445 -2392 -444 -2390 -444 -2389 -439 -2378 -440 -2379 Q -431 -2356 -430 -2320 L -429 -2319 -430 -2319 -429 -2294 560 -2313 Q 657 -2320 683 -2240 693 -2212 694 -2172 L 694 -2141 M 917 -1903 L 915 -1902 864 -1814 835 -1780 801 -1746 761 -1719 Q 703 -1701 560 -1701 409 -1701 81 -1746 L -276 -1791 Q -349 -1791 -397 -1732 -446 -1675 -509 -1678 -571 -1681 -621 -1695 L -605 -1681 -601 -1678 -563 -1653 -555 -1647 -554 -1647 Q -340 -1519 -260 -1727 331 -1628 709 -1612 910 -1617 918 -1826 L 917 -1846 917 -1854 917 -1903 M -563 -1653 L -554 -1647 -563 -1653";
    ctx.fillStyle=tocolor(ctrans.apply([51,145,79,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -674 -2087 L -674 -2073 Q -674 -1959 -494 -1920 -313 -1881 101 -1859 515 -1837 555 -1921 586 -1983 585 -2047 L 552 -2070 Q 473 -2123 187 -2151 L -264 -2174 Q -490 -2174 -640 -2104 L -674 -2087";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -674 -2087 L -640 -2104 Q -490 -2174 -264 -2174 L 187 -2151 Q 473 -2123 552 -2070 L 585 -2047 581 -2092 Q 566 -2179 401 -2217 237 -2256 -31 -2254 -299 -2253 -481 -2221 -663 -2190 -674 -2087";
    ctx.fillStyle=tocolor(ctrans.apply([253,202,2,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -772 -1981 L -760 -1970 -589 -1799 Q -457 -1682 -445 -1804 L -443 -1817 -443 -1842 572 -1750 Q 698 -1735 694 -1862 L 694 -1901 642 -1986 Q 633 -2011 585 -2047 586 -1983 555 -1921 515 -1837 101 -1859 -313 -1881 -494 -1920 -674 -1959 -674 -2073 L -674 -2087 Q -762 -2038 -772 -1981";
    ctx.fillStyle=tocolor(ctrans.apply([255,230,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -799 -2014 L -772 -1981 Q -762 -2038 -674 -2087 -663 -2190 -481 -2221 -299 -2253 -31 -2254 237 -2256 401 -2217 566 -2179 581 -2092 L 585 -2047 Q 633 -2011 642 -1986 L 694 -1901 694 -2141 694 -2172 Q 693 -2212 683 -2240 657 -2320 560 -2313 L -429 -2294 -430 -2319 -430 -2320 Q -431 -2356 -440 -2379 L -444 -2389 -444 -2390 -445 -2392 -470 -2415 Q -498 -2422 -544 -2384 L -561 -2370 -775 -2173 Q -809 -2141 -820 -2107 -831 -2069 -808 -2026 L -799 -2014";
    ctx.fillStyle=tocolor(ctrans.apply([230,160,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -799 -2014 L -772 -1981 -760 -1970 -589 -1799 Q -457 -1682 -445 -1804 L -443 -1817 -443 -1842 572 -1750 Q 698 -1735 694 -1862 L 694 -1901 694 -2141 694 -2172 Q 693 -2212 683 -2240 657 -2320 560 -2313 L -429 -2294 -430 -2319 -430 -2320 Q -431 -2356 -440 -2379 L -444 -2389 -444 -2390 -445 -2392 -470 -2415 Q -498 -2422 -544 -2384 L -561 -2370 -775 -2173 Q -809 -2141 -820 -2107 -831 -2069 -808 -2026 M -621 -1695 L -861 -1916 Q -1030 -2083 -881 -2231 L -538 -2531 Q -327 -2653 -242 -2404 210 -2475 681 -2484 906 -2480 912 -2234 L 917 -1903 917 -1854 M 917 -1846 L 918 -1826 Q 910 -1617 709 -1612 331 -1628 -260 -1727 -340 -1519 -554 -1647 L -563 -1653 -601 -1678 -605 -1681 -621 -1695";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape63(ctx,ctrans,frame,ratio,time){
    var pathData="M -1023 -2735 L 1007 -2735 1007 35 -1023 35 -1023 -2735";
    ctx.fillStyle=tocolor(ctrans.apply([62,176,96,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function button64(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 4;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("sprite58",canvas,ctx,[-1.0,0.0,0.0,1.0,146.0,-519.0],ctrans.merge(new cxform(0,0,0,0,256,256,256,256)),1,(0+time)%22,0,time);
            place("shape59",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans.merge(new cxform(0,0,0,0,256,256,256,256)),1,0,0,time);
            place("text61",canvas,ctx,[1.0,0.0,0.0,1.0,-2322.0,-2210.0],ctrans.merge(new cxform(0,0,0,0,256,256,256,256)),1,0,0,time);
            break;
    }
}

function shape65(ctx,ctrans,frame,ratio,time){
    var pathData="M 599 -1244 L 505 -1239 Q 461 -1227 461 -1206 L 462 -1194 466 -1194 Q 478 -1220 533 -1220 588 -1220 599 -1244 M 316 -1380 Q 321 -1377 329 -1375 L 388 -1392 Q 431 -1401 431 -1416 L 430 -1424 428 -1426 Q 362 -1428 341 -1413 L 316 -1380 M 182 -1524 L 181 -1532 Q 179 -1532 177 -1534 160 -1535 136 -1509 113 -1486 113 -1472 113 -1466 128 -1452 141 -1460 163 -1491 L 182 -1524 M 411 -1126 L 410 -1133 402 -1183 Q 374 -1276 263 -1348 125 -1440 -65 -1444 -255 -1450 -385 -1366 -474 -1307 -497 -1229 -508 -1196 -506 -1158 -504 -1121 -491 -1088 -459 -1008 -360 -944 -221 -852 -31 -847 159 -842 287 -926 413 -1008 411 -1126 M -319 -1452 Q -319 -1470 -347 -1499 -379 -1530 -406 -1524 -397 -1503 -329 -1441 -317 -1441 -323 -1443 L -321 -1443 Q -319 -1444 -319 -1452 M -49 -1506 L -66 -1555 Q -84 -1596 -84 -1565 L -85 -1516 Q -83 -1485 -68 -1475 -53 -1483 -50 -1490 L -49 -1506 M -572 -1313 L -539 -1301 Q -527 -1301 -524 -1308 L -523 -1316 Q -533 -1342 -587 -1357 -641 -1373 -657 -1349 L -572 -1313 M -770 -1144 L -771 -1154 -771 -1157 Q -752 -1363 -568 -1482 -384 -1600 -83 -1598 218 -1597 436 -1454 654 -1311 665 -1117 668 -1067 657 -1022 L 655 -1013 652 -1004 Q 614 -883 473 -791 271 -660 -27 -667 -325 -676 -543 -818 -716 -932 -758 -1077 L -770 -1144 M -549 -1161 Q -541 -1161 -540 -1164 L -541 -1170 Q -547 -1190 -609 -1199 -675 -1207 -699 -1173 -687 -1174 -677 -1181 L -664 -1188 -549 -1161 M -551 -995 Q -509 -1003 -509 -1022 L -510 -1029 -512 -1030 Q -551 -1036 -594 -1019 -636 -1003 -636 -986 -636 -975 -632 -980 L -551 -995 M -53 -814 L -56 -817 -85 -789 -87 -757 -87 -735 Q -84 -714 -73 -714 -60 -714 -61 -719 L -52 -806 -53 -814 M -379 -802 L -374 -798 Q -350 -807 -318 -843 -289 -876 -289 -886 L -293 -893 -302 -894 Q -382 -846 -382 -812 L -379 -802 M 378 -865 L 316 -898 316 -894 Q 356 -876 419 -821 L 431 -825 378 -865 M 129 -819 Q 129 -803 141 -764 156 -712 176 -712 188 -712 182 -715 L 184 -719 186 -730 Q 186 -751 158 -806 129 -861 129 -819 M 529 -1073 Q 446 -1093 446 -1058 446 -1047 448 -1049 L 474 -1044 554 -1031 601 -1019 616 -1023 622 -1030 Q 609 -1053 529 -1073";
    ctx.fillStyle=tocolor(ctrans.apply([153,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 652 -1003 Q 578 -728 460 -607 311 -445 69 -414 -429 -383 -593 -615 -754 -844 -770 -1144 L -758 -1077 Q -716 -932 -543 -818 -325 -676 -27 -667 271 -660 473 -791 614 -883 652 -1004 L 652 -1003 M -164 -501 Q -284 -509 -360 -527 -379 -568 -380 -609 -285 -572 -176 -565 L -179 -549 Q -179 -535 -164 -501 M -163 -564 L -124 -563 57 -567 50 -540 47 -500 47 -498 21 -496 -153 -501 Q -162 -536 -163 -564 M -609 -803 Q -650 -847 -679 -856 L -682 -855 Q -657 -789 -539 -699 -468 -645 -387 -612 L -394 -582 -389 -547 -385 -533 Q -419 -544 -443 -557 -466 -569 -502 -603 -528 -628 -561 -635 -525 -560 -373 -517 L -367 -515 -366 -515 -353 -511 Q -214 -475 -54 -475 60 -475 170 -505 L 301 -551 297 -554 160 -521 69 -502 72 -547 65 -567 195 -579 Q 299 -592 354 -621 390 -638 428 -670 L 483 -718 Q 481 -718 479 -720 430 -683 378 -659 L 384 -695 382 -705 379 -705 370 -673 363 -652 355 -650 Q 297 -626 201 -614 L 203 -628 Q 203 -664 183 -656 L 182 -612 -42 -602 -49 -602 Q -46 -608 -46 -613 -46 -630 -53 -648 L -56 -648 -66 -619 -71 -602 -278 -621 Q -286 -649 -286 -668 L -282 -680 -279 -690 Q -292 -686 -297 -661 L -301 -633 -298 -624 Q -422 -651 -503 -705 L -516 -747 -514 -766 Q -526 -763 -528 -747 L -527 -726 -526 -721 -609 -803";
    ctx.fillStyle=tocolor(ctrans.apply([111,111,111,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 182 -1524 L 163 -1491 Q 141 -1460 128 -1452 113 -1466 113 -1472 113 -1486 136 -1509 160 -1535 177 -1534 179 -1532 181 -1532 L 182 -1524 M 316 -1380 L 341 -1413 Q 362 -1428 428 -1426 L 430 -1424 431 -1416 Q 431 -1401 388 -1392 L 329 -1375 Q 321 -1377 316 -1380 M 599 -1244 Q 588 -1220 533 -1220 478 -1220 466 -1194 L 462 -1194 461 -1206 Q 461 -1227 505 -1239 L 599 -1244 M -572 -1313 L -657 -1349 Q -641 -1373 -587 -1357 -533 -1342 -523 -1316 L -524 -1308 Q -527 -1301 -539 -1301 L -572 -1313 M -49 -1506 L -50 -1490 Q -53 -1483 -68 -1475 -83 -1485 -85 -1516 L -84 -1565 Q -84 -1596 -66 -1555 L -49 -1506 M -319 -1452 Q -319 -1444 -321 -1443 L -323 -1443 Q -317 -1441 -329 -1441 -397 -1503 -406 -1524 -379 -1530 -347 -1499 -319 -1470 -319 -1452 M -379 -802 L -382 -812 Q -382 -846 -302 -894 L -293 -893 -289 -886 Q -289 -876 -318 -843 -350 -807 -374 -798 L -379 -802 M -53 -814 L -52 -806 -61 -719 Q -60 -714 -73 -714 -84 -714 -87 -735 L -87 -757 -85 -789 -56 -817 -53 -814 M -551 -995 L -632 -980 Q -636 -975 -636 -986 -636 -1003 -594 -1019 -551 -1036 -512 -1030 L -510 -1029 -509 -1022 Q -509 -1003 -551 -995 M -549 -1161 L -664 -1188 -677 -1181 Q -687 -1174 -699 -1173 -675 -1207 -609 -1199 -547 -1190 -541 -1170 L -540 -1164 Q -541 -1161 -549 -1161 M 529 -1073 Q 609 -1053 622 -1030 L 616 -1023 601 -1019 554 -1031 474 -1044 448 -1049 Q 446 -1047 446 -1058 446 -1093 529 -1073 M 129 -819 Q 129 -861 158 -806 186 -751 186 -730 L 184 -719 182 -715 Q 188 -712 176 -712 156 -712 141 -764 129 -803 129 -819 M 378 -865 L 431 -825 419 -821 Q 356 -876 316 -894 L 316 -898 378 -865";
    ctx.fillStyle=tocolor(ctrans.apply([179,179,179,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -609 -803 L -526 -721 -527 -726 -528 -747 Q -526 -763 -514 -766 L -516 -747 -503 -705 Q -422 -651 -298 -624 L -301 -633 -297 -661 Q -292 -686 -279 -690 L -282 -680 -286 -668 Q -286 -649 -278 -621 L -71 -602 -66 -619 -56 -648 -53 -648 Q -46 -630 -46 -613 -46 -608 -49 -602 L -42 -602 182 -612 183 -656 Q 203 -664 203 -628 L 201 -614 Q 297 -626 355 -650 L 363 -652 370 -673 379 -705 382 -705 384 -695 378 -659 Q 430 -683 479 -720 481 -718 483 -718 L 428 -670 Q 390 -638 354 -621 299 -592 195 -579 L 65 -567 72 -547 69 -502 160 -521 297 -554 301 -551 170 -505 Q 60 -475 -54 -475 -214 -475 -353 -511 L -366 -515 -367 -515 -373 -517 Q -525 -560 -561 -635 -528 -628 -502 -603 -466 -569 -443 -557 -419 -544 -385 -533 L -389 -547 -394 -582 -387 -612 Q -468 -645 -539 -699 -657 -789 -682 -855 L -679 -856 Q -650 -847 -609 -803 M -163 -564 Q -162 -536 -153 -501 L 21 -496 47 -498 47 -500 50 -540 57 -567 -124 -563 -163 -564 M -164 -501 Q -179 -535 -179 -549 L -176 -565 Q -285 -572 -380 -609 -379 -568 -360 -527 -284 -509 -164 -501";
    ctx.fillStyle=tocolor(ctrans.apply([98,98,98,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -491 -1088 Q -504 -1121 -506 -1158 -508 -1196 -497 -1229 -474 -1307 -385 -1366 -255 -1450 -65 -1444 125 -1440 263 -1348 374 -1276 402 -1183 L 410 -1133 411 -1126 Q 194 -1373 -99 -1356 -405 -1348 -491 -1088 M 2 -1132 Q 125 -1142 129 -1110 133 -1079 95 -1032 57 -986 -54 -974 -166 -964 -224 -1006 -268 -1038 -268 -1063 -268 -1087 -243 -1101 -219 -1115 -186 -1115 L -154 -1119 2 -1132";
    ctx.fillStyle=tocolor(ctrans.apply([97,52,22,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 411 -1126 Q 413 -1008 287 -926 159 -842 -31 -847 -221 -852 -360 -944 -459 -1008 -491 -1088 -405 -1348 -99 -1356 194 -1373 411 -1126 M 2 -1132 L -154 -1119 -186 -1115 Q -219 -1115 -243 -1101 -268 -1087 -268 -1063 -268 -1038 -224 -1006 -166 -964 -54 -974 57 -986 95 -1032 133 -1079 129 -1110 125 -1142 2 -1132";
    ctx.fillStyle=tocolor(ctrans.apply([137,74,33,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -491 -1088 Q -504 -1121 -506 -1158 -508 -1196 -497 -1229 -474 -1307 -385 -1366 -255 -1450 -65 -1444 125 -1440 263 -1348 374 -1276 402 -1183 L 410 -1133 411 -1126 Q 413 -1008 287 -926 159 -842 -31 -847 -221 -852 -360 -944 -459 -1008 -491 -1088 M -770 -1144 L -771 -1154 -771 -1157 Q -752 -1363 -568 -1482 -384 -1600 -83 -1598 218 -1597 436 -1454 654 -1311 665 -1117 668 -1067 657 -1022 L 655 -1013 652 -1003 Q 578 -728 460 -607 311 -445 69 -414 -429 -383 -593 -615 -754 -844 -770 -1144 L -758 -1077 Q -716 -932 -543 -818 -325 -676 -27 -667 271 -660 473 -791 614 -883 652 -1004 L 655 -1013";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -135 -1579 L -123 -1577 Q -114 -1577 -79 -1611 L -43 -1645 Q -14 -1645 20 -1621 L 21 -1621 71 -1088 Q -43 -980 -179 -1076 L -135 -1579";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 21 -1621 L 20 -1621 Q -14 -1645 -43 -1645 L -79 -1611 Q -114 -1577 -123 -1577 L -135 -1579 -130 -1635 -129 -1657 -128 -1658 -118 -1783 5 -1783 21 -1621 M -130 -1635 L -128 -1658 -130 -1635";
    ctx.fillStyle=tocolor(ctrans.apply([54,90,90,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -135 -1579 L -179 -1076 Q -43 -980 71 -1088 L 21 -1621 5 -1783 -118 -1783 -128 -1658 -130 -1635 -135 -1579 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 382 -2531 Q 334 -2531 313 -2496 302 -2477 302 -2453 302 -2447 307 -2440 314 -2427 330 -2427 L 380 -2455 Q 418 -2484 418 -2491 407 -2531 382 -2531 M 783 -2014 L 811 -2047 Q 846 -2099 846 -2123 846 -2194 668 -2334 501 -2466 489 -2429 463 -2435 421 -2416 384 -2396 369 -2378 355 -2359 324 -2353 L 155 -2345 Q -78 -2345 -87 -2349 L -238 -2354 -441 -2358 -573 -2364 -594 -2367 Q -678 -2367 -713 -2287 -732 -2242 -732 -2191 L -732 -2166 Q -729 -2141 -713 -2141 L -710 -2141 -710 -1901 -710 -1862 Q -714 -1735 -588 -1750 L 427 -1842 427 -1817 429 -1804 Q 441 -1682 573 -1799 L 744 -1970 756 -1981 783 -2014 M 424 -2379 L 423 -2378 428 -2389 424 -2379 M -933 -1903 L -928 -2234 Q -922 -2480 -697 -2484 -226 -2475 226 -2404 311 -2653 522 -2531 L 865 -2231 Q 1014 -2083 845 -1916 L 605 -1695 Q 555 -1681 493 -1678 430 -1675 381 -1732 333 -1791 260 -1791 L -97 -1746 Q -425 -1701 -576 -1701 -719 -1701 -777 -1719 -794 -1725 -817 -1746 L -851 -1780 -880 -1814 -931 -1902 -933 -1903 M -512 -2422 Q -521 -2447 -590 -2447 -661 -2447 -661 -2415 -661 -2405 -645 -2401 L -566 -2398 Q -505 -2398 -512 -2422 M -858 -2337 L -855 -2311 Q -846 -2287 -833 -2281 -821 -2276 -795 -2297 -770 -2316 -749 -2339 L -718 -2372 Q -705 -2383 -705 -2400 -705 -2463 -782 -2430 -858 -2398 -858 -2337";
    ctx.fillStyle=tocolor(ctrans.apply([62,176,96,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 382 -2531 Q 407 -2531 418 -2491 418 -2484 380 -2455 L 330 -2427 Q 314 -2427 307 -2440 302 -2447 302 -2453 302 -2477 313 -2496 334 -2531 382 -2531 M -858 -2337 Q -858 -2398 -782 -2430 -705 -2463 -705 -2400 -705 -2383 -718 -2372 L -749 -2339 Q -770 -2316 -795 -2297 -821 -2276 -833 -2281 -846 -2287 -855 -2311 L -858 -2337 M -512 -2422 Q -505 -2398 -566 -2398 L -645 -2401 Q -661 -2405 -661 -2415 -661 -2447 -590 -2447 -521 -2447 -512 -2422";
    ctx.fillStyle=tocolor(ctrans.apply([111,204,138,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -710 -2141 L -713 -2141 Q -729 -2141 -732 -2166 L -732 -2191 Q -732 -2242 -713 -2287 -678 -2367 -594 -2367 L -573 -2364 -441 -2358 -238 -2354 -87 -2349 Q -78 -2345 155 -2345 L 324 -2353 Q 355 -2359 369 -2378 384 -2396 421 -2416 463 -2435 489 -2429 501 -2466 668 -2334 846 -2194 846 -2123 846 -2099 811 -2047 L 783 -2014 792 -2026 Q 815 -2069 804 -2107 793 -2141 759 -2173 L 545 -2370 528 -2384 Q 482 -2422 454 -2415 L 429 -2392 428 -2390 428 -2389 423 -2378 424 -2379 Q 415 -2356 414 -2320 L 413 -2319 414 -2319 413 -2294 -576 -2313 Q -673 -2320 -699 -2240 -709 -2212 -710 -2172 L -710 -2141 M -933 -1903 L -931 -1902 -880 -1814 -851 -1780 -817 -1746 Q -794 -1725 -777 -1719 -719 -1701 -576 -1701 -425 -1701 -97 -1746 L 260 -1791 Q 333 -1791 381 -1732 430 -1675 493 -1678 555 -1681 605 -1695 L 589 -1681 585 -1678 546 -1652 539 -1647 538 -1647 Q 324 -1519 244 -1727 -347 -1628 -725 -1612 -926 -1617 -934 -1826 L -933 -1846 -933 -1854 -933 -1903 M 538 -1647 L 546 -1652 538 -1647";
    ctx.fillStyle=tocolor(ctrans.apply([51,145,79,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 658 -2087 L 624 -2104 Q 474 -2174 248 -2174 L -203 -2151 Q -489 -2123 -568 -2070 L -601 -2047 -597 -2092 Q -582 -2179 -415 -2208 -248 -2237 19 -2238 L 472 -2214 Q 647 -2190 658 -2087";
    ctx.fillStyle=tocolor(ctrans.apply([2,219,219,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 658 -2087 L 658 -2073 Q 658 -1959 478 -1920 297 -1881 -117 -1859 -531 -1837 -571 -1921 -602 -1983 -601 -2047 L -568 -2070 Q -489 -2123 -203 -2151 L 248 -2174 Q 474 -2174 624 -2104 L 658 -2087";
    ctx.fillStyle=tocolor(ctrans.apply([36,253,253,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 756 -1981 L 744 -1970 573 -1799 Q 441 -1682 429 -1804 L 427 -1817 427 -1842 -588 -1750 Q -714 -1735 -710 -1862 L -710 -1901 -702 -1901 Q -682 -1901 -670 -1934 L -658 -1986 Q -649 -2011 -601 -2047 -602 -1983 -571 -1921 -531 -1837 -117 -1859 297 -1881 478 -1920 658 -1959 658 -2073 L 658 -2087 Q 746 -2038 756 -1981";
    ctx.fillStyle=tocolor(ctrans.apply([2,236,236,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 783 -2014 L 756 -1981 Q 746 -2038 658 -2087 647 -2190 472 -2214 L 19 -2238 Q -248 -2237 -415 -2208 -582 -2179 -597 -2092 L -601 -2047 Q -649 -2011 -658 -1986 L -670 -1934 Q -682 -1901 -702 -1901 L -710 -1901 -710 -2141 -710 -2172 Q -709 -2212 -699 -2240 -673 -2320 -576 -2313 L 413 -2294 414 -2319 414 -2320 Q 415 -2356 424 -2379 L 428 -2389 428 -2390 429 -2392 454 -2415 Q 482 -2422 528 -2384 L 545 -2370 759 -2173 Q 793 -2141 804 -2107 815 -2069 792 -2026 L 783 -2014";
    ctx.fillStyle=tocolor(ctrans.apply([3,192,191,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 783 -2014 L 756 -1981 744 -1970 573 -1799 Q 441 -1682 429 -1804 L 427 -1817 427 -1842 -588 -1750 Q -714 -1735 -710 -1862 L -710 -1901 -710 -2141 -710 -2172 Q -709 -2212 -699 -2240 -673 -2320 -576 -2313 L 413 -2294 414 -2319 414 -2320 Q 415 -2356 424 -2379 L 428 -2389 428 -2390 429 -2392 454 -2415 Q 482 -2422 528 -2384 L 545 -2370 759 -2173 Q 793 -2141 804 -2107 815 -2069 792 -2026 M 605 -1695 L 845 -1916 Q 1014 -2083 865 -2231 L 522 -2531 Q 311 -2653 226 -2404 -226 -2475 -697 -2484 -922 -2480 -928 -2234 L -933 -1903 -933 -1854 M 605 -1695 L 589 -1681 585 -1678 546 -1652 538 -1647 Q 324 -1519 244 -1727 -347 -1628 -725 -1612 -926 -1617 -934 -1826 L -933 -1846";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function text66(ctx,ctrans,frame,ratio,time){
    var textColor = tocolor(ctrans.apply([0,0,0,1]));
}

function shape67(ctx,ctrans,frame,ratio,time){
    var pathData="M 599 -1244 L 505 -1239 Q 461 -1227 461 -1206 L 462 -1194 466 -1194 Q 478 -1220 533 -1220 588 -1220 599 -1244 M 316 -1380 Q 321 -1377 329 -1375 L 388 -1392 Q 431 -1401 431 -1416 L 430 -1424 428 -1426 Q 362 -1428 341 -1413 L 316 -1380 M 182 -1524 L 181 -1532 Q 179 -1532 177 -1534 160 -1535 136 -1509 113 -1486 113 -1472 113 -1466 128 -1452 141 -1460 163 -1491 L 182 -1524 M 411 -1126 L 410 -1133 402 -1183 Q 374 -1276 263 -1348 125 -1440 -65 -1444 -255 -1450 -385 -1366 -474 -1307 -497 -1229 -508 -1196 -506 -1158 -504 -1121 -491 -1088 -459 -1008 -360 -944 -221 -852 -31 -847 159 -842 287 -926 413 -1008 411 -1126 M -319 -1452 Q -319 -1470 -347 -1499 -379 -1530 -406 -1524 -397 -1503 -329 -1441 -317 -1441 -323 -1443 L -321 -1443 Q -319 -1444 -319 -1452 M -50 -1490 L -49 -1506 -66 -1555 Q -84 -1596 -84 -1565 L -85 -1516 Q -83 -1485 -68 -1475 -53 -1483 -50 -1490 M -657 -1349 L -572 -1313 -539 -1301 Q -527 -1301 -524 -1308 L -523 -1316 Q -533 -1342 -587 -1357 -641 -1373 -657 -1349 M -770 -1144 L -771 -1154 -771 -1157 Q -752 -1363 -568 -1482 -384 -1600 -83 -1598 218 -1597 436 -1454 654 -1311 665 -1117 668 -1067 657 -1022 L 655 -1013 652 -1004 Q 614 -883 473 -791 271 -660 -27 -667 -325 -676 -543 -818 -716 -932 -758 -1077 L -770 -1144 M -551 -995 Q -509 -1003 -509 -1022 L -510 -1029 -512 -1030 Q -551 -1036 -594 -1019 -636 -1003 -636 -986 -636 -975 -632 -980 L -551 -995 M -549 -1161 Q -541 -1161 -540 -1164 L -541 -1170 Q -547 -1190 -609 -1199 -675 -1207 -699 -1173 -687 -1174 -677 -1181 L -664 -1188 -549 -1161 M -53 -814 L -56 -817 -85 -789 -87 -757 -87 -735 Q -84 -714 -73 -714 -60 -714 -61 -719 L -52 -806 -53 -814 M -379 -802 L -374 -798 Q -350 -807 -318 -843 -289 -876 -289 -886 L -293 -893 -302 -894 Q -382 -846 -382 -812 L -379 -802 M 316 -894 Q 356 -876 419 -821 L 431 -825 378 -865 316 -898 316 -894 M 158 -806 Q 129 -861 129 -819 129 -803 141 -764 156 -712 176 -712 188 -712 182 -715 L 184 -719 186 -730 Q 186 -751 158 -806 M 529 -1073 Q 446 -1093 446 -1058 446 -1047 448 -1049 L 474 -1044 554 -1031 601 -1019 616 -1023 622 -1030 Q 609 -1053 529 -1073";
    ctx.fillStyle=tocolor(ctrans.apply([153,153,153,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 652 -1003 Q 578 -728 460 -607 311 -445 69 -414 -429 -383 -593 -615 -754 -844 -770 -1144 L -758 -1077 Q -716 -932 -543 -818 -325 -676 -27 -667 271 -660 473 -791 614 -883 652 -1004 L 652 -1003 M -164 -501 Q -284 -509 -360 -527 -379 -568 -380 -609 -285 -572 -176 -565 L -179 -549 Q -179 -535 -164 -501 M -163 -564 L -124 -563 57 -567 50 -540 47 -500 47 -498 21 -496 -153 -501 Q -162 -536 -163 -564 M -609 -803 Q -650 -847 -679 -856 L -682 -855 Q -657 -789 -539 -699 -468 -645 -387 -612 L -394 -582 -389 -547 -385 -533 Q -419 -544 -443 -557 -466 -569 -502 -603 -528 -628 -561 -635 -525 -560 -373 -517 L -367 -515 -366 -515 -353 -511 Q -214 -475 -54 -475 60 -475 170 -505 L 301 -551 297 -554 160 -521 69 -502 72 -547 65 -567 195 -579 Q 299 -592 354 -621 390 -638 428 -670 L 483 -718 Q 481 -718 479 -720 430 -683 378 -659 L 384 -695 382 -705 379 -705 370 -673 363 -652 355 -650 Q 297 -626 201 -614 L 203 -628 Q 203 -664 183 -656 L 182 -612 -42 -602 -49 -602 Q -46 -608 -46 -613 -46 -630 -53 -648 L -56 -648 -66 -619 -71 -602 -278 -621 Q -286 -649 -286 -668 L -282 -680 -279 -690 Q -292 -686 -297 -661 L -301 -633 -298 -624 Q -422 -651 -503 -705 L -516 -747 -514 -766 Q -526 -763 -528 -747 L -527 -726 -526 -721 -609 -803";
    ctx.fillStyle=tocolor(ctrans.apply([111,111,111,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 182 -1524 L 163 -1491 Q 141 -1460 128 -1452 113 -1466 113 -1472 113 -1486 136 -1509 160 -1535 177 -1534 179 -1532 181 -1532 L 182 -1524 M 316 -1380 L 341 -1413 Q 362 -1428 428 -1426 L 430 -1424 431 -1416 Q 431 -1401 388 -1392 L 329 -1375 Q 321 -1377 316 -1380 M 599 -1244 Q 588 -1220 533 -1220 478 -1220 466 -1194 L 462 -1194 461 -1206 Q 461 -1227 505 -1239 L 599 -1244 M -657 -1349 Q -641 -1373 -587 -1357 -533 -1342 -523 -1316 L -524 -1308 Q -527 -1301 -539 -1301 L -572 -1313 -657 -1349 M -50 -1490 Q -53 -1483 -68 -1475 -83 -1485 -85 -1516 L -84 -1565 Q -84 -1596 -66 -1555 L -49 -1506 -50 -1490 M -319 -1452 Q -319 -1444 -321 -1443 L -323 -1443 Q -317 -1441 -329 -1441 -397 -1503 -406 -1524 -379 -1530 -347 -1499 -319 -1470 -319 -1452 M -379 -802 L -382 -812 Q -382 -846 -302 -894 L -293 -893 -289 -886 Q -289 -876 -318 -843 -350 -807 -374 -798 L -379 -802 M -53 -814 L -52 -806 -61 -719 Q -60 -714 -73 -714 -84 -714 -87 -735 L -87 -757 -85 -789 -56 -817 -53 -814 M -549 -1161 L -664 -1188 -677 -1181 Q -687 -1174 -699 -1173 -675 -1207 -609 -1199 -547 -1190 -541 -1170 L -540 -1164 Q -541 -1161 -549 -1161 M -551 -995 L -632 -980 Q -636 -975 -636 -986 -636 -1003 -594 -1019 -551 -1036 -512 -1030 L -510 -1029 -509 -1022 Q -509 -1003 -551 -995 M 529 -1073 Q 609 -1053 622 -1030 L 616 -1023 601 -1019 554 -1031 474 -1044 448 -1049 Q 446 -1047 446 -1058 446 -1093 529 -1073 M 158 -806 Q 186 -751 186 -730 L 184 -719 182 -715 Q 188 -712 176 -712 156 -712 141 -764 129 -803 129 -819 129 -861 158 -806 M 316 -894 L 316 -898 378 -865 431 -825 419 -821 Q 356 -876 316 -894";
    ctx.fillStyle=tocolor(ctrans.apply([179,179,179,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -609 -803 L -526 -721 -527 -726 -528 -747 Q -526 -763 -514 -766 L -516 -747 -503 -705 Q -422 -651 -298 -624 L -301 -633 -297 -661 Q -292 -686 -279 -690 L -282 -680 -286 -668 Q -286 -649 -278 -621 L -71 -602 -66 -619 -56 -648 -53 -648 Q -46 -630 -46 -613 -46 -608 -49 -602 L -42 -602 182 -612 183 -656 Q 203 -664 203 -628 L 201 -614 Q 297 -626 355 -650 L 363 -652 370 -673 379 -705 382 -705 384 -695 378 -659 Q 430 -683 479 -720 481 -718 483 -718 L 428 -670 Q 390 -638 354 -621 299 -592 195 -579 L 65 -567 72 -547 69 -502 160 -521 297 -554 301 -551 170 -505 Q 60 -475 -54 -475 -214 -475 -353 -511 L -366 -515 -367 -515 -373 -517 Q -525 -560 -561 -635 -528 -628 -502 -603 -466 -569 -443 -557 -419 -544 -385 -533 L -389 -547 -394 -582 -387 -612 Q -468 -645 -539 -699 -657 -789 -682 -855 L -679 -856 Q -650 -847 -609 -803 M -163 -564 Q -162 -536 -153 -501 L 21 -496 47 -498 47 -500 50 -540 57 -567 -124 -563 -163 -564 M -164 -501 Q -179 -535 -179 -549 L -176 -565 Q -285 -572 -380 -609 -379 -568 -360 -527 -284 -509 -164 -501";
    ctx.fillStyle=tocolor(ctrans.apply([98,98,98,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -491 -1088 Q -504 -1121 -506 -1158 -508 -1196 -497 -1229 -474 -1307 -385 -1366 -255 -1450 -65 -1444 125 -1440 263 -1348 374 -1276 402 -1183 L 410 -1133 411 -1126 Q 194 -1373 -99 -1356 -405 -1348 -491 -1088 M 2 -1132 Q 125 -1142 129 -1110 133 -1079 95 -1032 57 -986 -54 -974 -166 -964 -224 -1006 -268 -1038 -268 -1063 -268 -1087 -243 -1101 -219 -1115 -186 -1115 L -154 -1119 2 -1132";
    ctx.fillStyle=tocolor(ctrans.apply([97,52,22,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 411 -1126 Q 413 -1008 287 -926 159 -842 -31 -847 -221 -852 -360 -944 -459 -1008 -491 -1088 -405 -1348 -99 -1356 194 -1373 411 -1126 M 2 -1132 L -154 -1119 -186 -1115 Q -219 -1115 -243 -1101 -268 -1087 -268 -1063 -268 -1038 -224 -1006 -166 -964 -54 -974 57 -986 95 -1032 133 -1079 129 -1110 125 -1142 2 -1132";
    ctx.fillStyle=tocolor(ctrans.apply([137,74,33,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -491 -1088 Q -504 -1121 -506 -1158 -508 -1196 -497 -1229 -474 -1307 -385 -1366 -255 -1450 -65 -1444 125 -1440 263 -1348 374 -1276 402 -1183 L 410 -1133 411 -1126 Q 413 -1008 287 -926 159 -842 -31 -847 -221 -852 -360 -944 -459 -1008 -491 -1088 M -770 -1144 L -771 -1154 -771 -1157 Q -752 -1363 -568 -1482 -384 -1600 -83 -1598 218 -1597 436 -1454 654 -1311 665 -1117 668 -1067 657 -1022 L 655 -1013 652 -1003 Q 578 -728 460 -607 311 -445 69 -414 -429 -383 -593 -615 -754 -844 -770 -1144 L -758 -1077 Q -716 -932 -543 -818 -325 -676 -27 -667 271 -660 473 -791 614 -883 652 -1004 L 655 -1013";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -135 -1579 L -123 -1577 Q -114 -1577 -79 -1611 L -43 -1645 Q -14 -1645 20 -1621 L 21 -1621 71 -1088 Q -43 -980 -179 -1076 L -135 -1579";
    ctx.fillStyle=tocolor(ctrans.apply([67,112,112,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 21 -1621 L 20 -1621 Q -14 -1645 -43 -1645 L -79 -1611 Q -114 -1577 -123 -1577 L -135 -1579 -130 -1635 -129 -1657 -128 -1658 -118 -1783 5 -1783 21 -1621 M -130 -1635 L -128 -1658 -130 -1635";
    ctx.fillStyle=tocolor(ctrans.apply([54,90,90,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -135 -1579 L -179 -1076 Q -43 -980 71 -1088 L 21 -1621 5 -1783 -118 -1783 -128 -1658 -130 -1635 -135 -1579 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 380 -2455 Q 418 -2484 418 -2491 407 -2531 382 -2531 334 -2531 313 -2496 302 -2477 302 -2453 302 -2447 307 -2440 314 -2427 330 -2427 L 380 -2455 M 783 -2014 L 811 -2047 Q 846 -2099 846 -2123 846 -2194 668 -2334 501 -2466 489 -2429 463 -2435 421 -2416 384 -2396 369 -2378 355 -2359 324 -2353 L 155 -2345 Q -78 -2345 -87 -2349 L -238 -2354 -441 -2358 -573 -2364 -594 -2367 Q -678 -2367 -713 -2287 -732 -2242 -732 -2191 L -732 -2166 Q -729 -2141 -713 -2141 L -710 -2141 -710 -1901 -710 -1862 Q -714 -1735 -588 -1750 L 427 -1842 427 -1817 429 -1804 Q 441 -1682 573 -1799 L 744 -1970 756 -1981 783 -2014 M 424 -2379 L 423 -2378 428 -2389 424 -2379 M 605 -1695 Q 555 -1681 493 -1678 430 -1675 381 -1732 333 -1791 260 -1791 L -97 -1746 Q -425 -1701 -576 -1701 -719 -1701 -777 -1719 -794 -1725 -817 -1746 L -851 -1780 -880 -1814 -931 -1902 -933 -1903 -928 -2234 Q -922 -2480 -697 -2484 -226 -2475 226 -2404 311 -2653 522 -2531 L 865 -2231 Q 1014 -2083 845 -1916 L 605 -1695 M -705 -2400 Q -705 -2463 -782 -2430 -858 -2398 -858 -2337 L -855 -2311 Q -846 -2287 -833 -2281 -821 -2276 -795 -2297 -770 -2316 -749 -2339 L -718 -2372 Q -705 -2383 -705 -2400 M -512 -2422 Q -521 -2447 -590 -2447 -661 -2447 -661 -2415 -661 -2405 -645 -2401 L -566 -2398 Q -505 -2398 -512 -2422";
    ctx.fillStyle=tocolor(ctrans.apply([62,176,96,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 380 -2455 L 330 -2427 Q 314 -2427 307 -2440 302 -2447 302 -2453 302 -2477 313 -2496 334 -2531 382 -2531 407 -2531 418 -2491 418 -2484 380 -2455 M -512 -2422 Q -505 -2398 -566 -2398 L -645 -2401 Q -661 -2405 -661 -2415 -661 -2447 -590 -2447 -521 -2447 -512 -2422 M -705 -2400 Q -705 -2383 -718 -2372 L -749 -2339 Q -770 -2316 -795 -2297 -821 -2276 -833 -2281 -846 -2287 -855 -2311 L -858 -2337 Q -858 -2398 -782 -2430 -705 -2463 -705 -2400";
    ctx.fillStyle=tocolor(ctrans.apply([111,204,138,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -710 -2141 L -713 -2141 Q -729 -2141 -732 -2166 L -732 -2191 Q -732 -2242 -713 -2287 -678 -2367 -594 -2367 L -573 -2364 -441 -2358 -238 -2354 -87 -2349 Q -78 -2345 155 -2345 L 324 -2353 Q 355 -2359 369 -2378 384 -2396 421 -2416 463 -2435 489 -2429 501 -2466 668 -2334 846 -2194 846 -2123 846 -2099 811 -2047 L 783 -2014 792 -2026 Q 815 -2069 804 -2107 793 -2141 759 -2173 L 545 -2370 528 -2384 Q 482 -2422 454 -2415 L 429 -2392 428 -2390 428 -2389 423 -2378 424 -2379 Q 415 -2356 414 -2320 L 413 -2319 414 -2319 413 -2294 -576 -2313 Q -673 -2320 -699 -2240 -709 -2212 -710 -2172 L -710 -2141 M -933 -1903 L -931 -1902 -880 -1814 -851 -1780 -817 -1746 Q -794 -1725 -777 -1719 -719 -1701 -576 -1701 -425 -1701 -97 -1746 L 260 -1791 Q 333 -1791 381 -1732 430 -1675 493 -1678 555 -1681 605 -1695 L 589 -1681 585 -1678 547 -1653 539 -1647 538 -1647 Q 324 -1519 244 -1727 -347 -1628 -725 -1612 -926 -1617 -934 -1826 L -933 -1846 -933 -1854 -933 -1903 M 547 -1653 L 538 -1647 547 -1653";
    ctx.fillStyle=tocolor(ctrans.apply([51,145,79,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 658 -2087 L 658 -2073 Q 658 -1959 478 -1920 297 -1881 -117 -1859 -531 -1837 -571 -1921 -602 -1983 -601 -2047 L -568 -2070 Q -489 -2123 -203 -2151 L 248 -2174 Q 474 -2174 624 -2104 L 658 -2087";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 658 -2087 L 624 -2104 Q 474 -2174 248 -2174 L -203 -2151 Q -489 -2123 -568 -2070 L -601 -2047 -597 -2092 Q -582 -2179 -417 -2217 -253 -2256 15 -2254 283 -2253 465 -2221 647 -2190 658 -2087";
    ctx.fillStyle=tocolor(ctrans.apply([253,202,2,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 756 -1981 L 744 -1970 573 -1799 Q 441 -1682 429 -1804 L 427 -1817 427 -1842 -588 -1750 Q -714 -1735 -710 -1862 L -710 -1901 -658 -1986 Q -649 -2011 -601 -2047 -602 -1983 -571 -1921 -531 -1837 -117 -1859 297 -1881 478 -1920 658 -1959 658 -2073 L 658 -2087 Q 746 -2038 756 -1981";
    ctx.fillStyle=tocolor(ctrans.apply([255,230,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 783 -2014 L 756 -1981 Q 746 -2038 658 -2087 647 -2190 465 -2221 283 -2253 15 -2254 -253 -2256 -417 -2217 -582 -2179 -597 -2092 L -601 -2047 Q -649 -2011 -658 -1986 L -710 -1901 -710 -2141 -710 -2172 Q -709 -2212 -699 -2240 -673 -2320 -576 -2313 L 413 -2294 414 -2319 414 -2320 Q 415 -2356 424 -2379 L 428 -2389 428 -2390 429 -2392 454 -2415 Q 482 -2422 528 -2384 L 545 -2370 759 -2173 Q 793 -2141 804 -2107 815 -2069 792 -2026 L 783 -2014";
    ctx.fillStyle=tocolor(ctrans.apply([230,160,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 783 -2014 L 756 -1981 744 -1970 573 -1799 Q 441 -1682 429 -1804 L 427 -1817 427 -1842 -588 -1750 Q -714 -1735 -710 -1862 L -710 -1901 -710 -2141 -710 -2172 Q -709 -2212 -699 -2240 -673 -2320 -576 -2313 L 413 -2294 414 -2319 414 -2320 Q 415 -2356 424 -2379 L 428 -2389 428 -2390 429 -2392 454 -2415 Q 482 -2422 528 -2384 L 545 -2370 759 -2173 Q 793 -2141 804 -2107 815 -2069 792 -2026 M 605 -1695 L 845 -1916 Q 1014 -2083 865 -2231 L 522 -2531 Q 311 -2653 226 -2404 -226 -2475 -697 -2484 -922 -2480 -928 -2234 L -933 -1903 -933 -1854 M -933 -1846 L -934 -1826 Q -926 -1617 -725 -1612 -347 -1628 244 -1727 324 -1519 538 -1647 L 547 -1653 585 -1678 589 -1681 605 -1695";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function button68(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 4;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("sprite58",canvas,ctx,[1.0,0.0,0.0,1.0,-162.0,-519.0],ctrans.merge(new cxform(0,0,0,0,256,256,256,256)),1,(0+time)%22,0,time);
            place("shape65",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans.merge(new cxform(0,0,0,0,256,256,256,256)),1,0,0,time);
            place("text66",canvas,ctx,[1.0,0.0,0.0,1.0,-2303.0,-2210.0],ctrans.merge(new cxform(0,0,0,0,256,256,256,256)),1,0,0,time);
            break;
    }
}

function shape69(ctx,ctrans,frame,ratio,time){
    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56";
    ctx.fillStyle=tocolor(ctrans.apply([255,77,77,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 7 -186 L -33 -116 Q -46 -88 -66 -82 -87 -77 -105 -97 -124 -116 -125 -150 -128 -184 -104 -216 -79 -247 -46 -256 -12 -265 11 -246 34 -228 7 -186";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 7 -186 L -33 -116 Q -46 -88 -66 -82 -87 -77 -105 -97 -124 -116 -125 -150 -128 -184 -104 -216 -79 -247 -46 -256 -12 -265 11 -246 34 -228 7 -186 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -44 69 Q -19 77 -1 106 19 134 14 174 8 213 -16 237 -41 262 -71 257 -99 252 -97 202 -94 152 -97 122 -101 92 -86 77 -70 61 -44 69";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -44 69 Q -19 77 -1 106 19 134 14 174 8 213 -16 237 -41 262 -71 257 -99 252 -97 202 -94 152 -97 122 -101 92 -86 77 -70 61 -44 69 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -39 -28 Q -32 -54 -5 -72 22 -89 59 -82 93 -75 115 -49 137 -23 131 7 125 37 80 32 L 7 29 Q -21 31 -35 15 -48 -2 -39 -28";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -39 -28 Q -32 -54 -5 -72 22 -89 59 -82 93 -75 115 -49 137 -23 131 7 125 37 80 32 L 7 29 Q -21 31 -35 15 -48 -2 -39 -28 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape70(ctx,ctrans,frame,ratio,time){
    var pathData="M -43 73 Q -25 89 -20 118 -16 148 -36 177 -56 206 -86 217 -116 227 -138 212 -161 198 -139 159 -116 121 -107 96 -97 70 -79 64 -60 57 -43 73";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -43 73 Q -25 89 -20 118 -16 148 -36 177 -56 206 -86 217 -116 227 -138 212 -161 198 -139 159 -116 121 -107 96 -97 70 -79 64 -60 57 -43 73 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56";
    ctx.fillStyle=tocolor(ctrans.apply([255,77,77,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 50 -144 L -11 -91 Q -33 -69 -54 -71 -76 -72 -85 -97 -96 -121 -87 -154 -78 -187 -45 -209 -12 -230 23 -227 58 -225 73 -199 88 -174 50 -144";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 50 -144 L -11 -91 Q -33 -69 -54 -71 -76 -72 -85 -97 -96 -121 -87 -154 -78 -187 -45 -209 -12 -230 23 -227 58 -225 73 -199 88 -174 50 -144 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -36 -18 Q -20 -40 10 -50 42 -59 73 -42 105 -24 118 8 130 39 116 66 102 92 59 74 17 55 -10 49 -37 42 -44 23 -52 3 -36 -18";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -36 -18 Q -20 -40 10 -50 42 -59 73 -42 105 -24 118 8 130 39 116 66 102 92 59 74 17 55 -10 49 -37 42 -44 23 -52 3 -36 -18 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape71(ctx,ctrans,frame,ratio,time){
    var pathData="M -56 62 Q -42 82 -45 110 -49 140 -77 163 -104 185 -138 188 -172 190 -191 171 -211 152 -178 120 -144 89 -129 67 -112 44 -92 43 -70 41 -56 62";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -56 62 Q -42 82 -45 110 -49 140 -77 163 -104 185 -138 188 -172 190 -191 171 -211 152 -178 120 -144 89 -129 67 -112 44 -92 43 -70 41 -56 62 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56";
    ctx.fillStyle=tocolor(ctrans.apply([255,77,77,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 70 -109 Q 26 -84 4 -65 -20 -45 -41 -49 -62 -53 -69 -79 -77 -105 -64 -136 -50 -168 -15 -185 21 -202 55 -195 89 -188 101 -161 114 -135 70 -109";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 70 -109 Q 26 -84 4 -65 -20 -45 -41 -49 -62 -53 -69 -79 -77 -105 -64 -136 -50 -168 -15 -185 21 -202 55 -195 89 -188 101 -161 114 -135 70 -109 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -22 5 L 34 2 Q 65 10 84 41 103 72 98 105 93 139 66 155 41 171 15 134 -12 95 -33 77 -53 57 -50 37 -47 16 -22 5";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -22 5 L 34 2 Q 65 10 84 41 103 72 98 105 93 139 66 155 41 171 15 134 -12 95 -33 77 -53 57 -50 37 -47 16 -22 5 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape72(ctx,ctrans,frame,ratio,time){
    var pathData="M -76 26 Q -67 49 -78 76 -90 104 -121 120 -153 135 -184 129 -215 123 -228 99 -240 76 -201 53 -162 31 -142 14 -121 -4 -102 -1 -82 3 -76 26";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -76 26 Q -67 49 -78 76 -90 104 -121 120 -153 135 -184 129 -215 123 -228 99 -240 76 -201 53 -162 31 -142 14 -121 -4 -102 -1 -82 3 -76 26 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56";
    ctx.fillStyle=tocolor(ctrans.apply([255,77,77,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 78 -64 L 1 -39 Q -27 -25 -46 -34 -65 -44 -65 -72 -67 -99 -45 -125 -24 -152 14 -160 54 -168 85 -152 116 -137 120 -107 125 -78 78 -64";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 78 -64 L 1 -39 Q -27 -25 -46 -34 -65 -44 -65 -72 -67 -99 -45 -125 -24 -152 14 -160 54 -168 85 -152 116 -137 120 -107 125 -78 78 -64 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -20 25 Q 7 20 35 36 64 51 74 87 83 121 70 152 56 184 28 192 -1 201 -18 158 -34 114 -49 92 -64 67 -56 48 -47 28 -20 25";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -20 25 Q 7 20 35 36 64 51 74 87 83 121 70 152 56 184 28 192 -1 201 -18 158 -34 114 -49 92 -64 67 -56 48 -47 28 -20 25 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape73(ctx,ctrans,frame,ratio,time){
    var pathData="M -119 -70 Q -146 -74 -170 -98 -193 -123 -195 -162 -197 -200 -177 -229 -158 -257 -129 -257 -99 -258 -93 -209 L -78 -130 Q -68 -101 -80 -84 -93 -66 -119 -70";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -119 -70 Q -146 -74 -170 -98 -193 -123 -195 -162 -197 -200 -177 -229 -158 -257 -129 -257 -99 -258 -93 -209 L -78 -130 Q -68 -101 -80 -84 -93 -66 -119 -70 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56";
    ctx.fillStyle=tocolor(ctrans.apply([255,77,77,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 83 -28 L 4 -15 Q -26 -7 -43 -20 -61 -33 -55 -59 -52 -86 -27 -110 -2 -132 39 -133 78 -133 106 -113 134 -92 133 -62 133 -32 83 -28";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 83 -28 L 4 -15 Q -26 -7 -43 -20 -61 -33 -55 -59 -52 -86 -27 -110 -2 -132 39 -133 78 -133 106 -113 134 -92 133 -62 133 -32 83 -28 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -22 47 Q 5 50 30 74 54 97 56 135 56 173 33 201 11 229 -21 230 -53 231 -58 184 -62 135 -70 107 -79 78 -66 61 -52 43 -22 47";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -22 47 Q 5 50 30 74 54 97 56 135 56 173 33 201 11 229 -21 230 -53 231 -58 184 -62 135 -70 107 -79 78 -66 61 -52 43 -22 47 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape74(ctx,ctrans,frame,ratio,time){
    var pathData="M -113 -81 Q -137 -94 -148 -127 -161 -158 -148 -195 -134 -231 -104 -249 -75 -268 -47 -255 -21 -244 -34 -197 L -51 -119 Q -55 -88 -73 -77 -91 -66 -113 -81";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -113 -81 Q -137 -94 -148 -127 -161 -158 -148 -195 -134 -231 -104 -249 -75 -268 -47 -255 -21 -244 -34 -197 L -51 -119 Q -55 -88 -73 -77 -91 -66 -113 -81 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56";
    ctx.fillStyle=tocolor(ctrans.apply([255,77,77,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -46 56 Q -60 81 -81 81 -102 81 -117 56 -131 31 -131 -4 -131 -39 -117 -64 -102 -89 -81 -89 -60 -89 -46 -64 -31 -39 -31 -4 -31 31 -46 56 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 78 0 L -2 -5 Q -33 -3 -47 -19 -61 -35 -51 -61 -41 -86 -12 -103 18 -120 57 -112 95 -105 118 -79 141 -52 134 -23 128 6 78 0";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 78 0 L -2 -5 Q -33 -3 -47 -19 -61 -35 -51 -61 -41 -86 -12 -103 18 -120 57 -112 95 -105 118 -79 141 -52 134 -23 128 6 78 0 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -29 61 Q 0 70 21 99 42 129 38 169 33 207 7 231 -20 255 -53 248 -85 242 -83 192 -80 141 -85 112 -90 80 -74 66 -57 51 -29 61";
    ctx.fillStyle=tocolor(ctrans.apply([174,157,157,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -29 61 Q 0 70 21 99 42 129 38 169 33 207 7 231 -20 255 -53 248 -85 242 -83 192 -80 141 -85 112 -90 80 -74 66 -57 51 -29 61 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function sprite75(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 12;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape69",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 1:
            place("shape69",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 2:
            place("shape70",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 3:
            place("shape70",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 4:
            place("shape71",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 5:
            place("shape71",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 6:
            place("shape72",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 7:
            place("shape72",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 8:
            place("shape73",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 9:
            place("shape73",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 10:
            place("shape74",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
        case 11:
            place("shape74",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            break;
    }
}

function shape76(ctx,ctrans,frame,ratio,time){
    var pathData="M 477 2064 Q 433 2031 372 2023 L 269 2026 Q 228 2037 238 2088 248 2138 289 2164 330 2189 388 2194 445 2200 482 2177 519 2155 520 2126 521 2097 477 2064";
    ctx.fillStyle=tocolor(ctrans.apply([105,50,14,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 477 2064 Q 433 2031 372 2023 L 269 2026 Q 228 2037 238 2088 248 2138 289 2164 330 2189 388 2194 445 2200 482 2177 519 2155 520 2126 521 2097 477 2064 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -1155 -1860 Q -824 -1729 -63 -1730 358 -1742 642 -1796 839 -1606 940 -1321 944 -1287 964 -1244 L 952 -1242 949 -1240 946 -1240 946 -1238 950 -1240 967 -1235 515 -1183 494 -1182 523 -1186 Q -980 -1040 -1546 -1294 L -1554 -1297 -1555 -1297 Q -1461 -1522 -1292 -1718 L -1229 -1787 -1155 -1860 M -1512 -37 L -1541 -98 -1458 -5 Q -1477 -23 -1512 -37 M 1008 -575 L 1019 -585 1007 -567 Q 829 -222 703 -110 577 2 488 58 L 336 151 Q -448 234 -990 156 -1112 88 -1224 -9 -1506 -252 -1604 -577 -728 -350 898 -552 L 916 -554 927 -555 940 -557 995 -566 1006 -567 1008 -575";
    ctx.fillStyle=tocolor(ctrans.apply([255,102,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -857 -2084 Q -638 -2174 -383 -2185 167 -2209 572 -1861 L 642 -1796 Q 358 -1742 -63 -1730 -824 -1729 -1155 -1860 -1015 -1991 -857 -2084 M -1653 -927 Q -1628 -1119 -1556 -1293 L -1555 -1297 -1546 -1294 Q -980 -1040 523 -1186 L 494 -1182 515 -1183 967 -1235 950 -1240 952 -1242 964 -1244 965 -1244 967 -1236 968 -1235 967 -1235 985 -1138 1004 -1016 1022 -815 Q 1032 -674 1008 -575 L 1006 -567 995 -566 940 -557 927 -555 916 -554 898 -552 Q -728 -350 -1604 -577 -1645 -719 -1652 -876 L -1653 -927 M -990 156 Q -448 234 336 151 65 300 -272 315 -668 333 -990 156";
    ctx.fillStyle=tocolor(ctrans.apply([255,26,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 642 -1796 L 572 -1861 Q 167 -2209 -383 -2185 -638 -2174 -857 -2084 -508 -2289 -70 -2308 255 -2322 538 -2230 L 557 -2225 Q 787 -2062 961 -1885 908 -1863 848 -1845 755 -1817 642 -1796 M -1664 -593 L -1666 -633 -1667 -644 Q -1671 -763 -1660 -877 L -1652 -876 Q -1645 -719 -1604 -577 L -1664 -593 M 967 -1235 L 968 -1235 967 -1236 965 -1244 Q 1193 -1283 1343 -1335 1483 -1020 1471 -670 1281 -610 1007 -567 L 1019 -585 1008 -575 Q 1032 -674 1022 -815 L 1004 -1016 985 -1138 967 -1235 M 952 -1242 L 950 -1240 946 -1238 946 -1240 949 -1240 952 -1242 M 336 151 L 790 92 791 88 Q 1094 47 1309 -19 1165 268 939 552 171 767 -614 646 L -876 596 Q -1258 254 -1412 58 L -1458 -5 -1448 5 -1344 79 Q -1181 128 -990 156 -668 333 -272 315 65 300 336 151";
    ctx.fillStyle=tocolor(ctrans.apply([202,21,2,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 642 -1796 Q 755 -1817 848 -1845 908 -1863 961 -1885 1215 -1624 1343 -1335 1193 -1283 965 -1244 L 964 -1244 Q 944 -1287 940 -1321 839 -1606 642 -1796 M -1541 -98 Q -1645 -337 -1664 -593 L -1604 -577 Q -1506 -252 -1224 -9 -1112 88 -990 156 -1181 128 -1344 79 L -1448 5 -1458 -5 -1541 -98 M 1007 -567 Q 1281 -610 1471 -670 1464 -445 1395 -207 1356 -113 1309 -19 1094 47 791 88 L 790 92 336 151 488 58 Q 577 2 703 -110 829 -222 1007 -567 M -876 596 L -614 646 Q 171 767 939 552 743 797 483 1039 54 1152 -422 1055 -456 986 -531 915 -710 745 -876 596";
    ctx.fillStyle=tocolor(ctrans.apply([210,85,2,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -1546 -1294 L -1555 -1297 -1554 -1297 -1546 -1294";
    ctx.fillStyle=tocolor(ctrans.apply([255,230,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -1660 -877 L -1653 -927 -1652 -876 -1660 -877";
    ctx.fillStyle=tocolor(ctrans.apply([230,160,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1071 -1941 L 1129 -1891 Q 1376 -1675 1510 -1407 1437 -1369 1343 -1335 1215 -1624 961 -1885 1023 -1912 1071 -1941 M 1668 -748 Q 1676 -420 1533 -106 1436 -58 1309 -19 1356 -113 1395 -207 1464 -445 1471 -670 1584 -706 1668 -748 M 1107 500 Q 852 769 671 979 578 1014 483 1039 743 797 939 552 L 1107 500 M -599 1012 Q -704 877 -874 715 L -1035 565 -1051 552 -876 596 Q -710 745 -531 915 -456 986 -422 1055 L -599 1012";
    ctx.fillStyle=tocolor(ctrans.apply([218,120,80,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 671 979 Q 528 1205 503 1338 426 1388 323 1415 L 432 1086 483 1039 Q 578 1014 671 979 M -310 1409 Q -379 1389 -424 1360 -448 1203 -599 1012 L -422 1055 Q -341 1217 -310 1409";
    ctx.fillStyle=tocolor(ctrans.apply([131,175,174,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 961 -1885 Q 787 -2062 557 -2225 661 -2190 759 -2141 923 -2062 1071 -1941 1023 -1912 961 -1885 M 1510 -1407 Q 1653 -1124 1668 -781 L 1668 -748 Q 1584 -706 1471 -670 1483 -1020 1343 -1335 1437 -1369 1510 -1407 M 1533 -106 Q 1396 198 1118 490 L 1107 500 939 552 Q 1165 268 1309 -19 1436 -58 1533 -106 M -1051 552 Q -1357 275 -1512 -37 -1477 -23 -1458 -5 L -1412 58 Q -1258 254 -876 596 L -1051 552";
    ctx.fillStyle=tocolor(ctrans.apply([192,97,107,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 323 1415 Q 189 1451 12 1448 -187 1444 -310 1409 -341 1217 -422 1055 54 1152 483 1039 L 432 1086 323 1415";
    ctx.fillStyle=tocolor(ctrans.apply([136,136,136,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -857 -2084 Q -1015 -1991 -1155 -1860 L -1229 -1787 -1292 -1718 Q -1461 -1522 -1555 -1297 L -1556 -1293 Q -1628 -1119 -1653 -927 L -1660 -877 Q -1671 -763 -1667 -644 L -1666 -633 -1664 -593 Q -1645 -337 -1541 -98 L -1512 -37 Q -1357 275 -1051 552 L -1035 565 -874 715 Q -704 877 -599 1012 L -422 1055 Q 54 1152 483 1039 578 1014 671 979 528 1205 503 1338 426 1388 323 1415 189 1451 12 1448 -187 1444 -310 1409 -379 1389 -424 1360 -448 1203 -599 1012 M 538 -2230 Q 255 -2322 -70 -2308 -508 -2289 -857 -2084 M 557 -2225 Q 661 -2190 759 -2141 923 -2062 1071 -1941 L 1129 -1891 Q 1376 -1675 1510 -1407 1653 -1124 1668 -781 L 1668 -748 Q 1676 -420 1533 -106 1396 198 1118 490 L 1107 500 Q 852 769 671 979";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1120 -1710 Q 1648 -1152 1488 -99 L 1470 6 Q 1282 262 1014 379 L 891 426 778 465 578 523 Q 435 560 298 581 L 288 583 Q -393 685 -939 403 -1068 336 -1189 248 -1359 123 -1515 -43 L -1541 -98 Q -1645 -337 -1664 -593 L -1666 -633 -1667 -644 Q -1671 -763 -1660 -877 L -1653 -927 Q -1628 -1119 -1556 -1293 L -1555 -1297 Q -1502 -1425 -1424 -1543 -156 -2100 1120 -1710 M 600 -259 L 317 -259 298 -260 288 -261 282 -261 -313 -261 -349 -259 -665 -259 Q -776 -259 -855 -188 -909 -137 -925 -74 -933 -46 -933 -15 L -933 36 Q -933 137 -855 209 -776 281 -665 281 L -339 281 -313 282 282 282 288 282 298 282 306 281 600 281 Q 711 281 790 209 869 137 869 36 L 869 -15 Q 869 -46 862 -74 845 -137 790 -188 711 -259 600 -259";
    ctx.fillStyle=tocolor(ctrans.apply([255,230,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1470 6 L 1501 -38 1502 -40 1501 -38 1468 24 Q 1340 254 1130 478 L 891 559 778 591 680 616 578 639 298 684 288 685 Q -233 742 -727 616 -834 589 -939 554 L -1122 485 -1189 417 Q -1395 200 -1512 -37 L -1515 -43 Q -1359 123 -1189 248 -1068 336 -939 403 -393 685 288 583 L 298 581 Q 435 560 578 523 L 778 465 891 426 1014 379 Q 1282 262 1470 6";
    ctx.fillStyle=tocolor(ctrans.apply([230,160,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1120 -1710 Q 1249 -1671 1378 -1622 1454 -1519 1510 -1407 1653 -1124 1668 -781 L 1668 -748 Q 1676 -420 1533 -106 L 1502 -40 1501 -38 1470 6 1488 -99 Q 1648 -1152 1120 -1710";
    ctx.fillStyle=tocolor(ctrans.apply([254,244,163,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1502 -40 L 1533 -106 Q 1676 -420 1668 -748 L 1668 -781 Q 1653 -1124 1510 -1407 1454 -1519 1378 -1622 1249 -1671 1120 -1710 -156 -2100 -1424 -1543 -1502 -1425 -1555 -1297 L -1556 -1293 Q -1628 -1119 -1653 -927 L -1660 -877 Q -1671 -763 -1667 -644 L -1666 -633 -1664 -593 Q -1645 -337 -1541 -98 L -1515 -43 -1512 -37 Q -1395 200 -1189 417 L -1122 485 -939 554 Q -834 589 -727 616 -233 742 288 685 L 298 684 578 639 680 616 778 591 891 559 1130 478 Q 1340 254 1468 24 L 1501 -38 1502 -40 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -948 197 L -942 187 -931 184 -921 190 -895 220 -864 247 -858 257 -861 268 -871 274 -882 271 -916 241 -945 208 -948 197 M -728 303 Q -722 304 -718 309 -714 314 -715 320 L -721 330 -732 333 Q -774 328 -812 312 L -820 304 -820 293 -811 284 -800 284 -728 303 M -545 321 L -549 332 Q -554 336 -560 336 L -640 336 Q -646 336 -650 332 L -655 321 -650 311 Q -646 306 -640 306 L -560 306 Q -554 306 -549 311 L -545 321 M -310 336 Q -316 336 -320 332 L -325 321 -320 311 Q -316 306 -310 306 L -230 306 Q -224 306 -219 311 L -215 321 -219 332 -230 336 -310 336 M -389 332 L -400 336 -480 336 Q -486 336 -490 332 L -495 321 -490 311 Q -486 306 -480 306 L -400 306 Q -394 306 -389 311 L -385 321 -389 332 M -150 336 Q -156 336 -160 332 L -165 321 -160 311 Q -156 306 -150 306 L -70 306 Q -64 306 -59 311 L -55 321 -59 332 -70 336 -150 336 M -229 -309 L -225 -299 -229 -288 -240 -284 -320 -284 Q -326 -284 -330 -288 L -335 -299 -330 -309 -320 -314 -240 -314 -229 -309 M -69 -309 L -65 -299 -69 -288 Q -74 -284 -80 -284 L -160 -284 Q -166 -284 -170 -288 L -175 -299 -170 -309 -160 -314 -80 -314 -69 -309 M -705 -299 L -702 -307 -702 -290 -705 -299 M -570 -314 L -559 -309 -555 -299 -559 -288 -570 -284 -650 -284 Q -656 -284 -660 -288 L -662 -290 -662 -307 -660 -309 -650 -314 -570 -314 M -500 -309 L -490 -314 -410 -314 -399 -309 -395 -299 -399 -288 -410 -284 -490 -284 Q -496 -284 -500 -288 L -505 -299 -500 -309 M -995 38 L -984 41 -978 51 -959 126 -959 137 -967 145 -979 145 -987 137 Q -1003 98 -1008 55 L -1005 44 -995 38 M -990 -107 L -982 -115 -970 -116 -962 -108 -962 -96 Q -975 -61 -979 -22 -980 -16 -984 -12 L -995 -9 Q -1002 -10 -1005 -14 L -1009 -25 Q -1005 -69 -990 -107 M -927 -162 L -937 -156 -948 -159 -954 -169 -951 -180 -916 -219 -891 -242 -880 -246 -870 -240 -867 -229 Q -868 -223 -872 -219 L -895 -198 -927 -162 M -819 -259 L -828 -267 -828 -278 -820 -287 Q -781 -304 -738 -310 L -727 -307 -721 -297 Q -720 -291 -724 -286 L -734 -280 Q -773 -274 -808 -259 L -819 -259 M 0 311 Q 4 306 10 306 L 90 306 101 311 105 321 101 332 90 336 10 336 0 332 -5 321 0 311 M 265 321 L 261 332 250 336 170 336 160 332 155 321 Q 155 315 160 311 164 306 170 306 L 250 306 261 311 265 321 M 415 321 L 411 332 400 336 320 336 310 332 305 321 Q 305 315 310 311 314 306 320 306 L 400 306 411 311 415 321 M 470 311 Q 474 306 480 306 L 560 306 571 311 575 321 571 332 560 336 480 336 470 332 465 321 Q 465 315 470 311 M 631 336 L 620 332 615 322 619 311 Q 623 306 630 306 L 703 294 714 295 722 304 720 315 712 323 631 336 M 848 216 L 852 226 848 237 844 241 Q 818 268 788 287 L 777 289 Q 771 287 768 282 764 277 766 271 L 772 262 822 220 823 220 827 216 Q 831 211 837 211 843 211 848 216 M 902 81 Q 903 75 908 72 L 920 70 929 76 931 88 Q 921 130 900 167 L 891 174 880 172 873 163 Q 871 157 874 152 893 118 902 81 M 922 -84 L 929 -74 Q 938 -36 939 7 L 935 18 925 22 Q 918 22 914 18 L 909 8 Q 908 -32 900 -67 L 901 -79 Q 904 -84 911 -85 L 922 -84 M 565 -299 L 561 -288 550 -284 470 -284 460 -288 455 -299 460 -309 470 -314 550 -314 561 -309 565 -299 M 713 -295 L 715 -284 708 -275 696 -273 620 -284 609 -288 605 -299 610 -310 621 -314 704 -302 713 -295 M 764 -263 Q 767 -268 773 -269 L 784 -267 843 -220 844 -219 Q 874 -189 895 -155 L 897 -143 890 -134 879 -132 Q 872 -134 869 -139 L 823 -198 822 -199 768 -242 762 -251 Q 760 -258 764 -263 M 95 -299 L 91 -288 80 -284 0 -284 Q -6 -284 -10 -288 L -15 -299 -10 -309 0 -314 80 -314 91 -309 95 -299 M 251 -309 L 255 -299 251 -288 240 -284 160 -284 150 -288 145 -299 150 -309 160 -314 240 -314 251 -309 M 390 -314 L 401 -309 405 -299 401 -288 390 -284 310 -284 300 -288 Q 295 -293 295 -299 L 300 -309 310 -314 390 -314";
    ctx.fillStyle=tocolor(ctrans.apply([204,122,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 356 2142 L 369 2144 464 2124 478 2117 485 2103 496 2015 Q 497 2003 491 1995 L 484 1989 422 1951 382 1945 307 1960 Q 299 1960 294 1967 L 291 1970 354 2018 362 2018 Q 369 2020 366 2026 L 356 2142 M 375 2026 L 375 2023 376 2023 480 2005 375 2029 375 2026";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 376 2023 L 375 2026 375 2029 480 2005 376 2023";
    ctx.fillStyle=tocolor(ctrans.apply([254,230,162,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 291 1970 Q 288 1975 288 1981 L 287 1990 280 2063 Q 277 2084 283 2089 L 356 2142 366 2026 Q 369 2020 362 2018 L 354 2018 291 1970";
    ctx.fillStyle=tocolor(ctrans.apply([217,158,40,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 356 2142 L 369 2144 464 2124 478 2117 485 2103 496 2015 Q 497 2003 491 1995 L 484 1989 422 1951 382 1945 307 1960 Q 299 1960 294 1967 L 291 1970 Q 288 1975 288 1981 L 287 1990 280 2063 Q 277 2084 283 2089 L 356 2142 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="butt";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 467 2092 L 460 2094 456 2100 458 2108 463 2113 470 2110 474 2103 473 2095 467 2092";
    ctx.fillStyle=tocolor(ctrans.apply([102,51,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 479 2045 Q 477 2040 472 2045 L 467 2053";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 391 2064 L 386 2056 377 2054";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 281 2070 Q 321 2113 332 2109 L 362 2025 284 2044 281 2070";
    ctx.fillStyle=tocolor(ctrans.apply([158,109,41,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 333 2087 L 358 2034 Q 363 2027 360 2020 L 354 2013 302 1972 Q 294 1965 287 1967 L 280 1975 257 2023 333 2087";
    ctx.fillStyle=tocolor(ctrans.apply([253,190,16,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 257 2023 Q 236 2017 252 2033 L 310 2084 324 2090 Q 332 2092 333 2087 L 257 2023";
    ctx.fillStyle=tocolor(ctrans.apply([193,146,12,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 333 2087 L 358 2034 Q 363 2027 360 2020 L 354 2013 302 1972 Q 294 1965 287 1967 L 280 1975 257 2023 Q 236 2017 252 2033 L 310 2084 324 2090 Q 332 2092 333 2087 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 415 2118 L 410 2122 415 2123 415 2118";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 458 2121 L 458 2119 442 2119 443 2125 458 2121";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 419 2128 L 432 2131 441 2127 Q 446 2122 443 2117 L 409 2122 419 2128";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 443 2118 L 441 2127 Q 438 2131 432 2131 L 420 2128 409 2122";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 410 2115 L 408 2122 402 2126";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 379 2121 L 386 2125 393 2123 396 2115 395 2107 388 2102 Q 384 2102 381 2105 L 377 2113 379 2121";
    ctx.fillStyle=tocolor(ctrans.apply([102,51,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 98 1966 L 99 1970 98 1974 93 1977 89 1974 87 1970 89 1966 93 1964 98 1966 M 19 1967 L 15 1970 11 1967 9 1964 11 1959 15 1957 19 1959 21 1964 19 1967 M 243 1821 L 248 1823 249 1827 248 1831 243 1833 239 1831 237 1827 239 1823 243 1821 M 235 1966 L 232 1962 235 1957 239 1956 243 1957 245 1962 243 1966 239 1968 235 1966 M 239 1892 L 235 1890 232 1886 235 1882 239 1880 243 1882 245 1886 243 1890 239 1892 M 278 2105 L 282 2104 286 2105 288 2110 286 2114 282 2116 278 2114 275 2110 278 2105 M 255 2045 L 254 2049 249 2051 246 2049 243 2045 246 2040 249 2039 254 2040 255 2045 M 150 2027 L 145 2030 141 2027 139 2023 141 2019 145 2017 150 2019 151 2023 150 2027 M 162 2105 L 163 2110 162 2114 157 2116 154 2114 151 2110 Q 151 2108 154 2105 L 157 2104 162 2105 M 158 2176 L 156 2172 158 2168 162 2166 167 2168 168 2172 167 2176 162 2178 158 2176 M -206 1882 L -208 1878 -206 1873 -202 1872 -198 1873 -196 1878 -198 1882 -202 1884 -206 1882 M -211 1929 L -206 1931 -204 1935 -206 1939 -211 1941 -214 1939 -217 1935 -214 1931 -211 1929 M -60 2063 L -56 2062 -51 2063 -50 2068 -51 2072 -56 2074 -60 2072 -62 2068 -60 2063 M -40 2008 L -43 2004 -40 2000 -37 1998 -32 2000 -30 2004 -32 2008 -37 2010 -40 2008 M -57 2143 L -62 2145 -66 2143 -68 2139 -66 2135 -62 2133 -57 2135 -56 2139 -57 2143 M -207 2128 L -208 2132 -213 2135 -217 2132 -219 2128 -217 2124 -213 2122 -208 2124 -207 2128 M -218 2070 L -221 2068 -224 2064 -221 2059 -218 2058 -213 2059 -211 2064 -213 2068 -218 2070 M -218 2012 L -221 2010 -224 2006 -221 2001 -218 2000 -213 2001 -211 2006 -213 2010 -218 2012";
    ctx.fillStyle=tocolor(ctrans.apply([2,68,219,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 19 1967 L 21 1964 19 1959 15 1957 11 1959 9 1964 11 1967 15 1970 19 1967 M 98 1966 L 93 1964 89 1966 87 1970 89 1974 93 1977 98 1974 99 1970 98 1966 M -191 1954 Q -90 1914 30 1921 L 26 1827 Q -103 1833 -185 1880 L -176 1836 -185 1880 Q -260 1924 -290 2008 -244 1974 -191 1954 -201 2072 -186 2171 -201 2072 -191 1954 M -83 2194 L -86 2194 -186 2171 Q -310 2134 -326 2060 -332 1927 -219 1859 -199 1846 -176 1836 -64 1787 117 1793 L 220 1800 Q 189 2049 277 2150 189 2049 220 1800 L 277 1808 Q 263 1892 266 1956 271 2070 328 2118 L 277 2150 Q 231 2174 179 2187 180 2124 170 2046 157 1944 54 1941 -48 1938 -70 2040 -86 2124 -83 2194 -86 2124 -70 2040 -48 1938 54 1941 157 1944 170 2046 180 2124 179 2187 L 138 2196 133 2083 Q 124 1987 53 1984 -17 1980 -32 2067 -44 2138 -41 2200 L -57 2198 -59 2198 -60 2198 -62 2197 -68 2197 -83 2194 M 243 1821 L 239 1823 237 1827 239 1831 243 1833 248 1831 249 1827 248 1823 243 1821 M 239 1892 L 243 1890 245 1886 243 1882 239 1880 235 1882 232 1886 235 1890 239 1892 M 235 1966 L 239 1968 243 1966 245 1962 243 1957 239 1956 235 1957 232 1962 235 1966 M 255 2045 L 254 2040 249 2039 246 2040 243 2045 246 2049 249 2051 254 2049 255 2045 M 278 2105 L 275 2110 278 2114 282 2116 286 2114 288 2110 286 2105 282 2104 278 2105 M 150 2027 L 151 2023 150 2019 145 2017 141 2019 139 2023 141 2027 145 2030 150 2027 M 162 2105 L 157 2104 154 2105 Q 151 2108 151 2110 L 154 2114 157 2116 162 2114 163 2110 162 2105 M 158 2176 L 162 2178 167 2176 168 2172 167 2168 162 2166 158 2168 156 2172 158 2176 M -206 1882 L -202 1884 -198 1882 -196 1878 -198 1873 -202 1872 -206 1873 -208 1878 -206 1882 M -40 2008 L -37 2010 -32 2008 -30 2004 -32 2000 -37 1998 -40 2000 -43 2004 -40 2008 M -60 2063 L -62 2068 -60 2072 -56 2074 -51 2072 -50 2068 -51 2063 -56 2062 -60 2063 M -57 2143 L -56 2139 -57 2135 -62 2133 -66 2135 -68 2139 -66 2143 -62 2145 -57 2143 M -218 2012 L -213 2010 -211 2006 -213 2001 -218 2000 -221 2001 -224 2006 -221 2010 -218 2012 M -218 2070 L -213 2068 -211 2064 -213 2059 -218 2058 -221 2059 -224 2064 -221 2068 -218 2070 M -207 2128 L -208 2124 -213 2122 -217 2124 -219 2128 -217 2132 -213 2135 -208 2132 -207 2128";
    ctx.fillStyle=tocolor(ctrans.apply([51,113,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -185 1880 Q -103 1833 26 1827 L 30 1921 Q -90 1914 -191 1954 L -185 1880 -191 1954 Q -244 1974 -290 2008 -260 1924 -185 1880 M -211 1929 L -214 1931 -217 1935 -214 1939 -211 1941 -206 1939 -204 1935 -206 1931 -211 1929";
    ctx.fillStyle=tocolor(ctrans.apply([95,142,254,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 277 1808 Q 377 1827 436 1869 537 1938 538 2056 539 2105 522 2145 L 495 2150 Q 473 1967 266 1956 263 1892 277 1808";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,0.3019608]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 456 2190 L 452 2192 448 2190 446 2186 448 2181 452 2180 456 2181 458 2186 456 2190 M 388 2189 L 384 2187 382 2183 384 2178 388 2177 393 2178 394 2183 393 2187 388 2189 M 338 2153 L 339 2158 338 2161 333 2164 329 2161 327 2158 329 2153 333 2151 338 2153 M -57 2199 L -56 2204 -57 2207 -62 2210 -66 2207 -68 2204 -66 2199 -62 2197 -60 2198 -59 2198 -57 2199 M -201 2185 L -199 2190 -201 2194 -205 2196 -209 2194 -211 2190 -209 2185 -205 2184 -203 2184 -201 2185 M -188 2231 L -187 2236 -188 2240 -193 2242 -197 2240 -199 2236 -197 2231 -193 2230 -191 2230 -188 2231";
    ctx.fillStyle=tocolor(ctrans.apply([22,1,109,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -186 2171 L -86 2194 -83 2194 -68 2197 -62 2197 -66 2199 -68 2204 -66 2207 -62 2210 -57 2207 -56 2204 -57 2199 -57 2198 -41 2200 -39 2224 -80 2224 -83 2194 -80 2224 -39 2224 -39 2225 137 2225 137 2224 138 2196 179 2187 Q 231 2174 277 2150 L 328 2118 Q 385 2167 495 2150 L 522 2145 Q 504 2187 466 2219 L 437 2240 Q 335 2305 128 2309 -10 2312 -108 2291 L -162 2276 -186 2268 -196 2263 Q -314 2211 -326 2071 L -326 2060 Q -310 2134 -186 2171 -178 2227 -162 2276 -178 2227 -186 2171 M 456 2190 L 458 2186 456 2181 452 2180 448 2181 446 2186 448 2190 452 2192 456 2190 M 338 2153 L 333 2151 329 2153 327 2158 329 2161 333 2164 338 2161 339 2158 338 2153 M 388 2189 L 393 2187 394 2183 393 2178 388 2177 384 2178 382 2183 384 2187 388 2189 M 466 2219 Q 341 2221 277 2150 341 2221 466 2219 M 179 2187 L 178 2224 137 2224 178 2224 179 2187 M -201 2185 L -203 2184 -205 2184 -209 2185 -211 2190 -209 2194 -205 2196 -201 2194 -199 2190 -201 2185 M -188 2231 L -191 2230 -193 2230 -197 2231 -199 2236 -197 2240 -193 2242 -188 2240 -187 2236 -188 2231";
    ctx.fillStyle=tocolor(ctrans.apply([2,72,236,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 79 2042 Q 91 2054 91 2072 91 2089 79 2102 67 2114 49 2114 32 2114 19 2102 7 2089 7 2072 7 2054 19 2042 32 2030 49 2030 67 2030 79 2042";
    ctx.fillStyle=tocolor(ctrans.apply([255,183,77,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 79 2042 Q 67 2030 49 2030 32 2030 19 2042 7 2054 7 2072 7 2089 19 2102 32 2114 49 2114 67 2114 79 2102 91 2089 91 2072 91 2054 79 2042 M 95 2132 L -3 2129 -3 2191 95 2191 95 2132 M 137 2224 L 137 2225 -39 2225 -39 2224 137 2224 -39 2224 -41 2200 Q -44 2138 -32 2067 -17 1980 53 1984 124 1987 133 2083 L 138 2196 137 2224";
    ctx.fillStyle=tocolor(ctrans.apply([123,123,123,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 95 2132 L 95 2191 -3 2191 -3 2129 95 2132";
    ctx.fillStyle=tocolor(ctrans.apply([111,111,111,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 266 1956 Q 473 1967 495 2150 385 2167 328 2118 271 2070 266 1956";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,0.101960786]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -57 2198 L -57 2199 -59 2198 -57 2198";
    ctx.fillStyle=tocolor(ctrans.apply([1,2,169,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 220 1800 L 117 1793 Q -64 1787 -176 1836 -199 1846 -219 1859 -332 1927 -326 2060 L -326 2071 Q -314 2211 -196 2263 L -186 2268 -162 2276 -108 2291 Q -10 2312 128 2309 335 2305 437 2240 L 466 2219 Q 504 2187 522 2145 539 2105 538 2056 537 1938 436 1869 377 1827 277 1808 263 1892 266 1956 271 2070 328 2118 385 2167 495 2150 L 522 2145 M 220 1800 L 277 1808 M 79 2042 Q 67 2030 49 2030 32 2030 19 2042 7 2054 7 2072 7 2089 19 2102 32 2114 49 2114 67 2114 79 2102 91 2089 91 2072 91 2054 79 2042 M -39 2224 L -39 2225 137 2225 137 2224 -39 2224 -41 2200 Q -44 2138 -32 2067 -17 1980 53 1984 124 1987 133 2083 L 138 2196 137 2224";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 277 2150 Q 341 2221 466 2219 M -83 2194 L -80 2224 -39 2224 M 137 2224 L 178 2224 179 2187 M -186 2171 Q -178 2227 -162 2276";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([22,1,109,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -185 1880 L -191 1954 Q -201 2072 -186 2171 M -83 2194 Q -86 2124 -70 2040 -48 1938 54 1941 157 1944 170 2046 180 2124 179 2187 M 277 2150 Q 189 2049 220 1800 M -176 1836 L -185 1880";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([2,68,219,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 81 1635 L 81 1633 Q 70 1619 41 1617 12 1615 -6 1633 26 1650 58 1644 L 81 1635";
    ctx.fillStyle=tocolor(ctrans.apply([255,132,51,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -85 1790 L -35 1747 -44 1726 Q -77 1750 -85 1790";
    ctx.fillStyle=tocolor(ctrans.apply([154,205,254,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 58 1644 Q 26 1650 -6 1633 -10 1656 -66 1714 -122 1769 -123 1832 -98 1866 -27 1875 50 1820 44 1761 38 1702 58 1644 M -85 1790 Q -77 1750 -44 1726 L -35 1747 -85 1790";
    ctx.fillStyle=tocolor(ctrans.apply([51,194,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 81 1635 L 58 1644 Q 38 1702 44 1761 50 1820 -27 1875 L 30 1878 Q 139 1874 190 1839 L 190 1836 Q 190 1771 136 1716 84 1662 81 1635";
    ctx.fillStyle=tocolor(ctrans.apply([0,155,221,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -6 1633 Q 12 1615 41 1617 70 1619 81 1633 L 81 1635 58 1644 Q 26 1650 -6 1633 -10 1656 -66 1714 -122 1769 -123 1832 -98 1866 -27 1875 L 30 1878 Q 139 1874 190 1839 L 190 1836 Q 190 1771 136 1716 84 1662 81 1635";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 327 1908 Q 313 2002 338 2047 L 380 2022 397 1951 Q 367 1920 327 1908";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,0.5019608]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 397 1156 L 229 1797";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -363 1143 L -159 1831";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 401 1162 Q 414 1162 422 1154 430 1146 430 1134 430 1122 422 1113 414 1106 401 1106 389 1106 382 1113 373 1122 373 1134 373 1146 382 1154 389 1162 401 1162";
    ctx.fillStyle=tocolor(ctrans.apply([0,155,221,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 401 1162 Q 414 1162 422 1154 430 1146 430 1134 430 1122 422 1113 414 1106 401 1106 389 1106 382 1113 373 1122 373 1134 373 1146 382 1154 389 1162 401 1162 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -341 1119 Q -341 1107 -349 1098 -357 1091 -370 1091 -382 1091 -389 1098 -398 1107 -398 1119 -398 1131 -389 1139 -382 1147 -370 1147 -357 1147 -349 1139 -341 1131 -341 1119";
    ctx.fillStyle=tocolor(ctrans.apply([0,155,221,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -341 1119 Q -341 1107 -349 1098 -357 1091 -370 1091 -382 1091 -389 1098 -398 1107 -398 1119 -398 1131 -389 1139 -382 1147 -370 1147 -357 1147 -349 1139 -341 1131 -341 1119 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -1090 439 L -1088 446 -1091 453 -1099 455 -1106 452 -1155 389 -1157 382 -1153 375 -1145 373 -1139 377 -1090 439 M -935 496 L -929 501 -928 508 -933 514 -941 515 -1021 490 -1027 485 -1027 477 -1022 471 -1015 471 -935 496 M -472 613 L -479 615 -559 602 -566 598 -568 591 -563 584 -556 582 -476 595 Q -472 596 -470 599 L -468 607 -472 613 M -785 536 L -779 540 -778 548 -783 554 -790 555 -866 536 -872 531 -873 524 -869 518 -861 517 -785 536 M -721 560 L -717 554 -709 553 -634 568 -628 573 -626 580 -630 586 -638 588 -714 572 -720 567 -721 560 M -404 608 L -397 606 -317 615 Q -313 615 -310 619 L -308 626 -311 633 -319 635 -399 626 -406 622 -408 615 -404 608 M -245 639 L -248 631 -244 625 -237 622 -157 627 Q -153 627 -150 631 L -148 638 -151 645 -158 647 -238 642 -245 639 M -1249 263 L -1251 255 -1246 249 -1239 247 -1233 252 -1187 315 -1185 323 -1189 329 -1196 331 -1203 327 -1249 263 M -1276 186 Q -1274 189 -1275 193 L -1279 200 -1287 201 -1293 197 -1335 129 -1336 122 -1332 116 -1324 115 -1318 119 -1276 186 M -1466 -166 L -1461 -161 -1429 -89 -1428 -81 -1433 -76 -1441 -75 -1447 -80 -1479 -153 -1479 -161 -1474 -166 -1466 -166 M -1401 -23 L -1395 -18 -1358 51 -1357 59 -1362 65 -1370 66 -1376 61 -1413 -9 -1413 -17 -1408 -23 -1401 -23 M -1517 -313 L -1512 -307 -1488 -233 -1489 -225 -1494 -220 -1502 -221 -1507 -226 -1531 -301 -1531 -308 -1525 -313 -1517 -313 M -1564 -468 L -1556 -466 -1552 -460 -1534 -382 Q -1533 -379 -1535 -375 L -1541 -370 -1549 -371 -1553 -377 -1572 -456 -1570 -463 -1564 -468 M -1594 -613 L -1591 -620 -1585 -624 -1577 -621 -1574 -615 -1565 -537 -1567 -530 -1573 -526 -1581 -528 -1585 -534 -1594 -613 M -1588 -783 L -1581 -780 -1578 -772 -1578 -693 -1581 -686 Q -1584 -683 -1588 -683 L -1595 -686 -1598 -692 -1598 -773 -1595 -780 -1588 -783 M -1581 -941 L -1573 -943 -1567 -939 -1565 -931 -1574 -852 Q -1574 -848 -1577 -845 L -1585 -843 Q -1589 -843 -1591 -846 L -1594 -853 -1585 -934 -1581 -941 M -1534 -1094 L -1533 -1086 -1551 -1009 -1555 -1002 -1563 -1001 -1569 -1005 -1571 -1013 -1552 -1091 -1548 -1097 -1540 -1098 -1534 -1094 M -1530 -1160 L -1530 -1168 -1504 -1244 -1499 -1250 -1491 -1250 -1486 -1245 -1485 -1237 -1511 -1162 -1516 -1156 -1524 -1155 -1530 -1160 M -1436 -1396 L -1428 -1396 -1423 -1390 Q -1422 -1386 -1424 -1382 L -1456 -1311 Q -1457 -1307 -1461 -1306 L -1469 -1306 -1474 -1311 -1474 -1319 -1442 -1391 -1436 -1396 M -1330 -1517 L -1322 -1518 -1316 -1514 -1315 -1506 -1320 -1500 -1382 -1463 -1387 -1453 -1393 -1448 -1400 -1449 -1405 -1455 -1405 -1462 -1399 -1474 -1395 -1478 -1330 -1517 M -1171 -1578 L -1177 -1573 -1249 -1538 -1257 -1537 -1263 -1542 -1263 -1550 -1258 -1556 -1185 -1591 -1177 -1591 -1172 -1586 -1171 -1578 M -75 -1800 Q -78 -1797 -82 -1797 L -162 -1796 -170 -1799 -173 -1806 -170 -1813 -163 -1816 -82 -1817 -75 -1814 -72 -1807 Q -72 -1803 -75 -1800 M -236 -1796 Q -239 -1793 -243 -1793 L -324 -1788 -331 -1790 -335 -1797 -332 -1804 -325 -1808 -244 -1813 -237 -1810 -234 -1803 -236 -1796 M -496 -1781 L -494 -1788 -487 -1792 -407 -1801 -399 -1798 -396 -1792 -398 -1784 Q -401 -1781 -405 -1781 L -485 -1772 -492 -1774 -496 -1781 M -653 -1760 L -647 -1765 -567 -1780 -560 -1778 -556 -1771 -558 -1764 -564 -1760 -643 -1745 -650 -1746 -655 -1753 -653 -1760 M -812 -1716 L -811 -1724 -805 -1728 -726 -1748 -718 -1746 -714 -1740 -715 -1732 -722 -1728 -800 -1709 -808 -1710 -812 -1716 M -954 -1662 L -961 -1663 -966 -1669 -966 -1676 -960 -1681 -883 -1706 -875 -1706 -870 -1700 Q -869 -1696 -871 -1692 L -877 -1687 -954 -1662 M -1036 -1654 L -1029 -1654 -1023 -1648 Q -1022 -1645 -1024 -1641 L -1029 -1635 -1104 -1606 -1111 -1605 -1117 -1611 -1117 -1618 -1112 -1624 -1036 -1654 M 321 614 L 328 616 332 623 330 630 323 634 243 642 236 640 232 633 235 626 Q 237 622 242 622 L 321 614 M 2 631 L 9 634 12 641 9 648 2 651 -78 650 -85 647 -88 640 -85 633 -77 630 2 631 M 162 627 Q 166 627 169 630 L 172 637 170 644 163 647 83 650 75 647 72 640 Q 72 636 75 633 78 630 82 630 L 162 627 M 479 593 L 487 595 491 601 489 609 483 613 403 625 396 623 392 616 394 609 Q 397 606 401 605 L 479 593 M 643 566 L 647 572 646 580 640 584 561 600 554 598 549 592 551 585 557 580 635 565 643 566 M 706 558 Q 704 553 707 550 L 713 546 789 526 797 527 802 532 801 540 795 545 718 565 710 564 706 558 M 871 522 L 863 521 859 515 860 507 Q 861 504 865 503 L 941 480 949 480 954 486 953 494 947 499 871 522 M 1091 428 L 1098 428 1104 434 1103 441 1098 447 1024 474 1016 473 1011 468 1011 460 1017 455 1091 428 M 1284 154 L 1290 149 1298 151 1302 157 1301 165 1254 232 1248 236 1241 234 1236 228 1238 220 1284 154 M 1369 16 Q 1371 13 1375 12 L 1382 13 1387 19 1386 26 1344 97 1337 101 1330 100 1326 93 Q 1324 89 1327 86 L 1369 16 M 1442 -125 L 1448 -130 1456 -130 1461 -124 1460 -116 1424 -44 1418 -39 1411 -40 1406 -46 1406 -53 1442 -125 M 1208 289 L 1206 296 1157 359 1150 362 1143 360 1139 353 1141 346 1190 284 Q 1192 281 1197 280 L 1204 282 1208 289 M 1506 -274 L 1511 -280 1519 -280 1524 -275 1525 -267 1494 -191 1489 -185 1481 -186 Q 1477 -187 1476 -191 L 1476 -199 1506 -274 M 1572 -430 L 1573 -422 1551 -344 1546 -338 1538 -337 1532 -342 1532 -350 1554 -427 1558 -433 1566 -434 1572 -430 M 1585 -586 L 1589 -593 1597 -595 1603 -591 1605 -583 1591 -503 1587 -496 1579 -495 1573 -499 1571 -507 1585 -586 M 1618 -744 L 1614 -664 1611 -657 1603 -655 Q 1599 -655 1597 -658 L 1594 -665 1598 -745 1601 -752 1608 -755 1615 -752 1618 -744 M 1594 -912 Q 1596 -916 1600 -916 L 1608 -913 1611 -907 1617 -826 1615 -819 Q 1612 -816 1608 -816 L 1601 -818 1597 -825 1591 -905 1594 -912 M 1581 -1072 L 1585 -1066 1600 -987 1598 -980 1592 -976 1584 -978 1580 -984 1566 -1061 Q 1564 -1066 1567 -1069 1569 -1073 1573 -1073 L 1581 -1072 M 1536 -1227 L 1541 -1221 1565 -1145 1564 -1137 1558 -1132 1550 -1133 1546 -1139 1522 -1215 1522 -1222 1528 -1227 1536 -1227 M 1475 -1374 L 1480 -1369 1513 -1296 1512 -1288 1507 -1282 1499 -1283 Q 1495 -1284 1494 -1288 L 1462 -1360 1462 -1368 1467 -1374 1475 -1374 M 1346 -1602 L 1352 -1598 1364 -1580 1365 -1573 1361 -1566 1353 -1565 1347 -1569 1337 -1584 1273 -1602 1267 -1607 Q 1264 -1611 1266 -1614 L 1270 -1620 1278 -1621 1346 -1602 M 1444 -1441 L 1445 -1434 1440 -1428 1432 -1427 1426 -1432 1389 -1502 Q 1386 -1506 1388 -1509 L 1392 -1515 1400 -1516 1406 -1512 1444 -1441 M 1107 -1654 L 1111 -1660 1119 -1661 1197 -1642 1203 -1638 1204 -1630 1199 -1624 1192 -1623 1114 -1642 1108 -1646 1107 -1654 M 958 -1679 L 952 -1684 Q 949 -1688 951 -1691 L 955 -1697 963 -1698 1040 -1680 1046 -1676 1047 -1668 1043 -1662 1035 -1661 958 -1679 M 802 -1711 L 796 -1715 794 -1723 799 -1729 806 -1731 884 -1716 891 -1711 892 -1704 888 -1697 880 -1696 802 -1711 M 644 -1739 Q 639 -1740 637 -1743 L 635 -1750 639 -1757 647 -1759 727 -1746 733 -1741 735 -1734 731 -1728 724 -1726 644 -1739 M 479 -1781 L 486 -1783 567 -1772 573 -1768 575 -1760 571 -1754 564 -1752 484 -1763 Q 480 -1764 477 -1767 L 475 -1774 479 -1781 M 316 -1784 L 313 -1792 317 -1798 324 -1801 405 -1792 412 -1788 414 -1781 410 -1774 403 -1772 322 -1781 Q 318 -1781 316 -1784 M 154 -1796 L 151 -1803 155 -1810 162 -1813 243 -1808 250 -1804 252 -1797 249 -1790 242 -1788 161 -1793 Q 156 -1793 154 -1796 M 80 -1816 L 87 -1813 90 -1806 87 -1799 80 -1796 -1 -1797 Q -5 -1797 -8 -1800 L -11 -1807 -8 -1814 -1 -1817 80 -1816";
    ctx.fillStyle=tocolor(ctrans.apply([204,122,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -321 -2064 Q -1181 -1701 -1312 -826 -890 -1488 -102 -1741 -261 -1864 -321 -2064";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,0.5019608]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1040 -1262 L 1090 -1262 1094 -1251 Q 1098 -1247 1105 -1247 L 1181 -1237 1192 -1239 1199 -1248 1199 -1249 1247 -1232 1246 -1221 1254 -1212 1319 -1170 Q 1323 -1166 1330 -1167 1336 -1168 1340 -1172 L 1349 -1164 1344 -1154 1349 -1143 1398 -1084 Q 1401 -1079 1407 -1077 L 1418 -1079 1441 -1033 1434 -1026 1433 -1015 1450 -938 1456 -928 1467 -925 1468 -892 1468 -879 1457 -875 1452 -865 Q 1449 -825 1439 -788 1437 -782 1440 -777 L 1449 -769 1428 -723 1418 -724 Q 1411 -723 1408 -717 1388 -684 1360 -653 L 1356 -642 1361 -632 1359 -631 1326 -601 1316 -607 1305 -604 1238 -565 1230 -556 1230 -545 1180 -530 1180 -531 1174 -540 1162 -542 1098 -537 1088 -537 1078 -532 1073 -522 1023 -522 1019 -532 1008 -537 928 -537 918 -532 913 -522 863 -522 859 -532 848 -537 768 -537 758 -532 753 -522 703 -522 699 -532 688 -537 608 -537 598 -532 593 -522 543 -522 539 -532 528 -537 448 -537 438 -532 433 -522 383 -522 379 -532 368 -537 288 -537 278 -532 273 -522 223 -522 219 -532 208 -537 128 -537 118 -532 113 -522 63 -522 59 -532 48 -537 -32 -537 -42 -532 -47 -522 -97 -522 -101 -532 -112 -537 -192 -537 -202 -532 -207 -522 -257 -522 -261 -532 -272 -537 -352 -537 -362 -532 -367 -522 -417 -522 -421 -532 -432 -537 -512 -537 -522 -532 -527 -522 -577 -522 -581 -532 -592 -537 -672 -537 -682 -532 -687 -522 -737 -522 -741 -532 -752 -537 -832 -537 -842 -532 -847 -522 -897 -522 -901 -532 -912 -537 -992 -537 -1002 -532 -1007 -522 -1057 -522 -1061 -532 -1072 -537 -1083 -537 -1148 -543 -1159 -540 -1165 -530 -1213 -544 -1213 -555 -1221 -564 Q -1255 -578 -1287 -601 L -1298 -604 -1308 -598 -1345 -631 -1348 -634 -1344 -644 -1348 -655 Q -1374 -684 -1392 -716 L -1401 -723 -1412 -722 -1432 -766 -1423 -774 Q -1421 -780 -1422 -785 -1434 -822 -1437 -861 L -1442 -871 -1452 -875 -1453 -892 -1451 -926 -1441 -929 -1435 -939 -1418 -1014 -1418 -1025 -1426 -1033 -1403 -1079 -1403 -1078 -1391 -1076 -1382 -1083 -1334 -1143 -1330 -1154 -1334 -1164 -1295 -1196 -1286 -1189 -1275 -1191 -1206 -1226 -1198 -1234 -1198 -1245 -1147 -1257 -1141 -1247 -1130 -1244 -1083 -1247 -1055 -1247 Q -1049 -1247 -1044 -1251 L -1040 -1262 -990 -1262 -985 -1251 -975 -1247 -895 -1247 -884 -1251 -880 -1262 -830 -1262 -825 -1251 -815 -1247 -735 -1247 -724 -1251 -720 -1262 -670 -1262 -665 -1251 -655 -1247 -575 -1247 -564 -1251 -560 -1262 -510 -1262 -505 -1251 -495 -1247 -415 -1247 -404 -1251 -400 -1262 -350 -1262 -345 -1251 -335 -1247 -255 -1247 Q -249 -1247 -244 -1251 L -240 -1262 -190 -1262 -185 -1251 -175 -1247 -95 -1247 Q -89 -1247 -84 -1251 L -80 -1262 -30 -1262 -25 -1251 -15 -1247 65 -1247 76 -1251 80 -1262 130 -1262 Q 130 -1256 135 -1251 139 -1247 145 -1247 L 225 -1247 236 -1251 240 -1262 290 -1262 295 -1251 Q 299 -1247 305 -1247 L 385 -1247 396 -1251 400 -1262 450 -1262 455 -1251 Q 459 -1247 465 -1247 L 545 -1247 556 -1251 560 -1262 610 -1262 Q 610 -1256 615 -1251 619 -1247 625 -1247 L 705 -1247 Q 711 -1247 716 -1251 L 720 -1262 770 -1262 775 -1251 Q 779 -1247 785 -1247 L 865 -1247 876 -1251 880 -1262 930 -1262 935 -1251 Q 939 -1247 945 -1247 L 1025 -1247 1036 -1251 1040 -1262";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1040 -1262 L 1036 -1251 1025 -1247 945 -1247 Q 939 -1247 935 -1251 L 930 -1262 935 -1272 945 -1277 1025 -1277 1036 -1272 1040 -1262 M 880 -1262 L 876 -1251 865 -1247 785 -1247 Q 779 -1247 775 -1251 L 770 -1262 775 -1272 785 -1277 865 -1277 876 -1272 880 -1262 M 720 -1262 L 716 -1251 Q 711 -1247 705 -1247 L 625 -1247 Q 619 -1247 615 -1251 610 -1256 610 -1262 L 615 -1272 625 -1277 705 -1277 716 -1272 720 -1262 M 560 -1262 L 556 -1251 545 -1247 465 -1247 Q 459 -1247 455 -1251 L 450 -1262 455 -1272 465 -1277 545 -1277 556 -1272 560 -1262 M 400 -1262 L 396 -1251 385 -1247 305 -1247 Q 299 -1247 295 -1251 L 290 -1262 295 -1272 305 -1277 385 -1277 396 -1272 400 -1262 M 240 -1262 L 236 -1251 225 -1247 145 -1247 Q 139 -1247 135 -1251 130 -1256 130 -1262 L 135 -1272 145 -1277 225 -1277 236 -1272 240 -1262 M 80 -1262 L 76 -1251 65 -1247 -15 -1247 -25 -1251 -30 -1262 -25 -1272 -15 -1277 65 -1277 76 -1272 80 -1262 M -80 -1262 L -84 -1251 Q -89 -1247 -95 -1247 L -175 -1247 -185 -1251 -190 -1262 -185 -1272 -175 -1277 -95 -1277 -84 -1272 -80 -1262 M -240 -1262 L -244 -1251 Q -249 -1247 -255 -1247 L -335 -1247 -345 -1251 -350 -1262 -345 -1272 -335 -1277 -255 -1277 -244 -1272 -240 -1262 M -400 -1262 L -404 -1251 -415 -1247 -495 -1247 -505 -1251 -510 -1262 -505 -1272 -495 -1277 -415 -1277 -404 -1272 -400 -1262 M -560 -1262 L -564 -1251 -575 -1247 -655 -1247 -665 -1251 -670 -1262 -665 -1272 -655 -1277 -575 -1277 -564 -1272 -560 -1262 M -720 -1262 L -724 -1251 -735 -1247 -815 -1247 -825 -1251 -830 -1262 -825 -1272 -815 -1277 -735 -1277 -724 -1272 -720 -1262 M -880 -1262 L -884 -1251 -895 -1247 -975 -1247 -985 -1251 -990 -1262 -985 -1272 -975 -1277 -895 -1277 -884 -1272 -880 -1262 M -1040 -1262 L -1044 -1251 Q -1049 -1247 -1055 -1247 L -1083 -1247 -1130 -1244 -1141 -1247 -1147 -1257 -1144 -1268 -1134 -1274 -1083 -1277 -1055 -1277 Q -1049 -1277 -1044 -1272 L -1040 -1262 M -1198 -1245 L -1198 -1234 -1206 -1226 -1275 -1191 -1286 -1189 -1295 -1196 -1297 -1207 -1291 -1216 Q -1256 -1239 -1217 -1254 L -1206 -1253 -1198 -1245 M -1334 -1164 L -1330 -1154 -1334 -1143 -1382 -1083 -1391 -1076 -1403 -1078 -1403 -1079 -1409 -1087 -1407 -1099 -1356 -1164 -1345 -1169 -1334 -1165 -1334 -1164 M -1426 -1033 L -1418 -1025 -1418 -1014 -1435 -939 -1441 -929 -1451 -926 -1452 -926 -1462 -932 -1465 -943 -1446 -1024 -1438 -1032 -1427 -1033 -1426 -1033 M -1452 -875 L -1442 -871 -1437 -861 Q -1434 -822 -1422 -785 -1421 -780 -1423 -774 L -1432 -766 -1444 -767 -1451 -776 Q -1464 -816 -1467 -859 L -1463 -870 -1453 -875 -1452 -875 M -1412 -722 L -1401 -723 -1392 -716 Q -1374 -684 -1348 -655 L -1344 -644 -1348 -634 -1349 -634 Q -1354 -630 -1360 -630 -1366 -630 -1370 -635 -1398 -666 -1418 -701 L -1419 -713 -1412 -722 M -1308 -598 L -1298 -604 -1287 -601 Q -1255 -578 -1221 -564 L -1213 -555 -1213 -544 -1221 -536 -1233 -536 Q -1271 -552 -1305 -577 L -1311 -586 -1308 -598 M -1165 -530 L -1159 -540 -1148 -543 -1083 -537 -1072 -537 -1061 -532 -1057 -522 -1061 -511 Q -1066 -507 -1072 -507 L -1083 -507 -1153 -513 -1163 -519 -1165 -530 M -1007 -522 L -1002 -532 -992 -537 -912 -537 -901 -532 -897 -522 -901 -511 Q -906 -507 -912 -507 L -992 -507 -1002 -511 -1007 -522 M -847 -522 L -842 -532 -832 -537 -752 -537 -741 -532 -737 -522 -741 -511 -752 -507 -832 -507 -842 -511 -847 -522 M -687 -522 L -682 -532 -672 -537 -592 -537 -581 -532 -577 -522 -581 -511 -592 -507 -672 -507 -682 -511 -687 -522 M -527 -522 L -522 -532 -512 -537 -432 -537 -421 -532 -417 -522 -421 -511 Q -426 -507 -432 -507 L -512 -507 -522 -511 -527 -522 M -367 -522 L -362 -532 -352 -537 -272 -537 -261 -532 -257 -522 -261 -511 Q -266 -507 -272 -507 L -352 -507 -362 -511 -367 -522 M -207 -522 L -202 -532 -192 -537 -112 -537 -101 -532 -97 -522 -101 -511 Q -106 -507 -112 -507 L -192 -507 -202 -511 -207 -522 M -47 -522 L -42 -532 -32 -537 48 -537 59 -532 63 -522 59 -511 48 -507 -32 -507 -42 -511 -47 -522 M 113 -522 L 118 -532 128 -537 208 -537 219 -532 223 -522 219 -511 208 -507 128 -507 118 -511 Q 113 -516 113 -522 M 273 -522 L 278 -532 288 -537 368 -537 379 -532 383 -522 379 -511 368 -507 288 -507 278 -511 Q 273 -516 273 -522 M 433 -522 L 438 -532 448 -537 528 -537 539 -532 543 -522 539 -511 528 -507 448 -507 438 -511 433 -522 M 593 -522 L 598 -532 608 -537 688 -537 699 -532 703 -522 699 -511 688 -507 608 -507 598 -511 Q 593 -516 593 -522 M 753 -522 L 758 -532 768 -537 848 -537 859 -532 863 -522 859 -511 848 -507 768 -507 758 -511 Q 753 -516 753 -522 M 913 -522 L 918 -532 928 -537 1008 -537 1019 -532 1023 -522 1019 -511 1008 -507 928 -507 918 -511 913 -522 M 1073 -522 L 1078 -532 1088 -537 1098 -537 1162 -542 1174 -540 1180 -531 1180 -530 1178 -519 1168 -513 1098 -507 1088 -507 1078 -511 Q 1073 -516 1073 -522 M 1230 -545 L 1230 -556 1238 -565 1305 -604 1316 -607 1326 -601 1329 -590 1323 -580 Q 1289 -554 1250 -537 L 1239 -537 1230 -545 M 1361 -632 L 1356 -642 1360 -653 Q 1388 -684 1408 -717 1411 -723 1418 -724 L 1428 -723 1429 -723 1436 -713 1434 -702 Q 1412 -666 1382 -633 1378 -628 1372 -628 1365 -628 1361 -632 M 1449 -769 L 1440 -777 Q 1437 -782 1439 -788 1449 -825 1452 -865 L 1457 -875 1468 -879 1479 -874 1482 -863 Q 1479 -819 1468 -780 1466 -774 1460 -771 L 1449 -769 M 1467 -925 L 1456 -928 1450 -938 1433 -1015 1434 -1026 1441 -1033 1442 -1034 1454 -1033 1461 -1025 Q 1475 -986 1480 -942 L 1477 -931 1467 -925 M 1418 -1079 L 1407 -1077 Q 1401 -1079 1398 -1084 L 1349 -1143 1344 -1154 1349 -1164 1359 -1169 1370 -1164 1423 -1100 1425 -1089 1418 -1079 M 1340 -1172 Q 1336 -1168 1330 -1167 1323 -1166 1319 -1170 L 1254 -1212 1246 -1221 1247 -1232 1255 -1240 1267 -1239 Q 1303 -1222 1338 -1193 L 1343 -1183 1340 -1172 M 1199 -1249 L 1199 -1248 1192 -1239 1181 -1237 1105 -1247 Q 1098 -1247 1094 -1251 L 1090 -1262 1095 -1273 1106 -1277 1188 -1266 1197 -1260 1199 -1249";
    ctx.fillStyle=tocolor(ctrans.apply([204,122,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape77(ctx,ctrans,frame,ratio,time){
    var pathData="M 477 2064 Q 433 2031 372 2023 L 269 2026 Q 228 2037 238 2088 248 2138 289 2164 330 2189 388 2194 445 2200 482 2177 519 2155 520 2126 521 2097 477 2064";
    ctx.fillStyle=tocolor(ctrans.apply([105,50,14,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 477 2064 Q 433 2031 372 2023 L 269 2026 Q 228 2037 238 2088 248 2138 289 2164 330 2189 388 2194 445 2200 482 2177 519 2155 520 2126 521 2097 477 2064 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -1512 -37 L -1541 -98 -1458 -5 Q -1477 -23 -1512 -37 M -1555 -1297 Q -1461 -1522 -1292 -1718 L -1229 -1787 -1155 -1860 Q -824 -1729 -63 -1730 358 -1742 642 -1796 839 -1606 940 -1321 944 -1287 964 -1244 L 952 -1242 949 -1240 946 -1240 946 -1238 950 -1240 967 -1235 515 -1183 494 -1182 523 -1186 Q -980 -1040 -1546 -1294 L -1554 -1297 -1555 -1297 M 1008 -575 L 1019 -585 1007 -567 Q 829 -222 703 -110 577 2 488 58 L 336 151 Q -448 234 -990 156 -1112 88 -1224 -9 -1506 -252 -1604 -577 -728 -350 898 -552 L 916 -554 927 -555 940 -557 995 -566 1006 -567 1008 -575";
    ctx.fillStyle=tocolor(ctrans.apply([255,102,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -1653 -927 Q -1628 -1119 -1556 -1293 L -1555 -1297 -1546 -1294 Q -980 -1040 523 -1186 L 494 -1182 515 -1183 967 -1235 950 -1240 952 -1242 964 -1244 965 -1244 967 -1236 968 -1235 967 -1235 985 -1138 1004 -1016 1022 -815 Q 1032 -674 1008 -575 L 1006 -567 995 -566 940 -557 927 -555 916 -554 898 -552 Q -728 -350 -1604 -577 -1645 -719 -1652 -876 L -1653 -927 M -1155 -1860 Q -1015 -1991 -857 -2084 -638 -2174 -383 -2185 167 -2209 572 -1861 L 642 -1796 Q 358 -1742 -63 -1730 -824 -1729 -1155 -1860 M 336 151 Q 65 300 -272 315 -668 333 -990 156 -448 234 336 151";
    ctx.fillStyle=tocolor(ctrans.apply([255,26,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -1664 -593 L -1666 -633 -1667 -644 Q -1671 -763 -1660 -877 L -1652 -876 Q -1645 -719 -1604 -577 L -1664 -593 M -857 -2084 Q -508 -2289 -70 -2308 255 -2322 538 -2230 L 557 -2225 Q 787 -2062 961 -1885 908 -1863 848 -1845 755 -1817 642 -1796 L 572 -1861 Q 167 -2209 -383 -2185 -638 -2174 -857 -2084 M 965 -1244 Q 1193 -1283 1343 -1335 1483 -1020 1471 -670 1281 -610 1007 -567 L 1019 -585 1008 -575 Q 1032 -674 1022 -815 L 1004 -1016 985 -1138 967 -1235 968 -1235 967 -1236 965 -1244 M 952 -1242 L 950 -1240 946 -1238 946 -1240 949 -1240 952 -1242 M 336 151 L 790 92 791 88 Q 1094 47 1309 -19 1165 268 939 552 171 767 -614 646 L -876 596 Q -1258 254 -1412 58 L -1458 -5 -1448 5 -1344 79 Q -1181 128 -990 156 -668 333 -272 315 65 300 336 151";
    ctx.fillStyle=tocolor(ctrans.apply([202,21,2,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -1541 -98 Q -1645 -337 -1664 -593 L -1604 -577 Q -1506 -252 -1224 -9 -1112 88 -990 156 -1181 128 -1344 79 L -1448 5 -1458 -5 -1541 -98 M 642 -1796 Q 755 -1817 848 -1845 908 -1863 961 -1885 1215 -1624 1343 -1335 1193 -1283 965 -1244 L 964 -1244 Q 944 -1287 940 -1321 839 -1606 642 -1796 M 1007 -567 Q 1281 -610 1471 -670 1464 -445 1395 -207 1356 -113 1309 -19 1094 47 791 88 L 790 92 336 151 488 58 Q 577 2 703 -110 829 -222 1007 -567 M -876 596 L -614 646 Q 171 767 939 552 743 797 483 1039 54 1152 -422 1055 -456 986 -531 915 -710 745 -876 596";
    ctx.fillStyle=tocolor(ctrans.apply([210,85,2,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -1546 -1294 L -1555 -1297 -1554 -1297 -1546 -1294";
    ctx.fillStyle=tocolor(ctrans.apply([255,230,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -1660 -877 L -1653 -927 -1652 -876 -1660 -877";
    ctx.fillStyle=tocolor(ctrans.apply([230,160,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1071 -1941 L 1129 -1891 Q 1376 -1675 1510 -1407 1437 -1369 1343 -1335 1215 -1624 961 -1885 1023 -1912 1071 -1941 M 1668 -748 Q 1676 -420 1533 -106 1436 -58 1309 -19 1356 -113 1395 -207 1464 -445 1471 -670 1584 -706 1668 -748 M 1107 500 Q 852 769 671 979 578 1014 483 1039 743 797 939 552 L 1107 500 M -599 1012 Q -704 877 -874 715 L -1035 565 -1051 552 -876 596 Q -710 745 -531 915 -456 986 -422 1055 L -599 1012";
    ctx.fillStyle=tocolor(ctrans.apply([218,120,80,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 671 979 Q 528 1205 503 1338 426 1388 323 1415 L 432 1086 483 1039 Q 578 1014 671 979 M -310 1409 Q -379 1389 -424 1360 -448 1203 -599 1012 L -422 1055 Q -341 1217 -310 1409";
    ctx.fillStyle=tocolor(ctrans.apply([131,175,174,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 557 -2225 Q 661 -2190 759 -2141 923 -2062 1071 -1941 1023 -1912 961 -1885 787 -2062 557 -2225 M 1510 -1407 Q 1653 -1124 1668 -781 L 1668 -748 Q 1584 -706 1471 -670 1483 -1020 1343 -1335 1437 -1369 1510 -1407 M 1533 -106 Q 1396 198 1118 490 L 1107 500 939 552 Q 1165 268 1309 -19 1436 -58 1533 -106 M -1051 552 Q -1357 275 -1512 -37 -1477 -23 -1458 -5 L -1412 58 Q -1258 254 -876 596 L -1051 552";
    ctx.fillStyle=tocolor(ctrans.apply([192,97,107,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 323 1415 Q 189 1451 12 1448 -187 1444 -310 1409 -341 1217 -422 1055 54 1152 483 1039 L 432 1086 323 1415";
    ctx.fillStyle=tocolor(ctrans.apply([136,136,136,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 557 -2225 Q 661 -2190 759 -2141 923 -2062 1071 -1941 L 1129 -1891 Q 1376 -1675 1510 -1407 1653 -1124 1668 -781 L 1668 -748 Q 1676 -420 1533 -106 1396 198 1118 490 L 1107 500 Q 852 769 671 979 528 1205 503 1338 426 1388 323 1415 189 1451 12 1448 -187 1444 -310 1409 -379 1389 -424 1360 -448 1203 -599 1012 -704 877 -874 715 L -1035 565 -1051 552 Q -1357 275 -1512 -37 L -1541 -98 Q -1645 -337 -1664 -593 L -1666 -633 -1667 -644 Q -1671 -763 -1660 -877 L -1653 -927 Q -1628 -1119 -1556 -1293 L -1555 -1297 Q -1461 -1522 -1292 -1718 L -1229 -1787 -1155 -1860 Q -1015 -1991 -857 -2084 -508 -2289 -70 -2308 255 -2322 538 -2230 M 483 1039 Q 578 1014 671 979 M -599 1012 L -422 1055 Q 54 1152 483 1039";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 1120 -1710 Q 1648 -1152 1488 -99 L 1470 6 Q 1282 262 1014 379 L 891 426 778 465 578 523 Q 435 560 298 581 L 288 583 Q -393 685 -939 403 -1068 336 -1189 248 -1359 123 -1515 -43 L -1541 -98 Q -1645 -337 -1664 -593 L -1666 -633 -1667 -644 Q -1671 -763 -1660 -877 L -1653 -927 Q -1628 -1119 -1556 -1293 L -1555 -1297 Q -1502 -1425 -1424 -1543 -156 -2100 1120 -1710 M 600 -259 L 317 -259 298 -260 288 -261 282 -261 -313 -261 -349 -259 -665 -259 Q -776 -259 -855 -188 -909 -137 -925 -74 -933 -46 -933 -15 L -933 36 Q -933 137 -855 209 -776 281 -665 281 L -339 281 -313 282 282 282 288 282 298 282 306 281 600 281 Q 711 281 790 209 869 137 869 36 L 869 -15 Q 869 -46 862 -74 845 -137 790 -188 711 -259 600 -259";
    ctx.fillStyle=tocolor(ctrans.apply([255,230,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1470 6 L 1501 -38 1502 -40 1501 -38 1468 24 Q 1340 254 1130 478 L 891 559 778 591 680 616 578 639 298 684 288 685 Q -233 742 -727 616 -834 589 -939 554 L -1122 485 -1189 417 Q -1395 200 -1512 -37 L -1515 -43 Q -1359 123 -1189 248 -1068 336 -939 403 -393 685 288 583 L 298 581 Q 435 560 578 523 L 778 465 891 426 1014 379 Q 1282 262 1470 6";
    ctx.fillStyle=tocolor(ctrans.apply([230,160,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1120 -1710 Q 1249 -1671 1378 -1622 1454 -1519 1510 -1407 1653 -1124 1668 -781 L 1668 -748 Q 1676 -420 1533 -106 L 1502 -40 1501 -38 1470 6 1488 -99 Q 1648 -1152 1120 -1710";
    ctx.fillStyle=tocolor(ctrans.apply([254,244,163,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1502 -40 L 1533 -106 Q 1676 -420 1668 -748 L 1668 -781 Q 1653 -1124 1510 -1407 1454 -1519 1378 -1622 1249 -1671 1120 -1710 -156 -2100 -1424 -1543 -1502 -1425 -1555 -1297 L -1556 -1293 Q -1628 -1119 -1653 -927 L -1660 -877 Q -1671 -763 -1667 -644 L -1666 -633 -1664 -593 Q -1645 -337 -1541 -98 L -1515 -43 -1512 -37 Q -1395 200 -1189 417 L -1122 485 -939 554 Q -834 589 -727 616 -233 742 288 685 L 298 684 578 639 680 616 778 591 891 559 1130 478 Q 1340 254 1468 24 L 1501 -38 1502 -40 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -948 197 L -942 187 -931 184 -921 190 -895 220 -864 247 -858 257 -861 268 -871 274 -882 271 -916 241 -945 208 -948 197 M -800 284 L -728 303 Q -722 304 -718 309 -714 314 -715 320 L -721 330 -732 333 Q -774 328 -812 312 L -820 304 -820 293 -811 284 -800 284 M -545 321 L -549 332 Q -554 336 -560 336 L -640 336 Q -646 336 -650 332 L -655 321 -650 311 Q -646 306 -640 306 L -560 306 Q -554 306 -549 311 L -545 321 M -385 321 L -389 332 -400 336 -480 336 Q -486 336 -490 332 L -495 321 -490 311 Q -486 306 -480 306 L -400 306 Q -394 306 -389 311 L -385 321 M -310 336 Q -316 336 -320 332 L -325 321 -320 311 Q -316 306 -310 306 L -230 306 Q -224 306 -219 311 L -215 321 -219 332 -230 336 -310 336 M -150 336 Q -156 336 -160 332 L -165 321 -160 311 Q -156 306 -150 306 L -70 306 Q -64 306 -59 311 L -55 321 -59 332 -70 336 -150 336 M -229 -309 L -225 -299 -229 -288 -240 -284 -320 -284 Q -326 -284 -330 -288 L -335 -299 -330 -309 -320 -314 -240 -314 -229 -309 M -69 -309 L -65 -299 -69 -288 Q -74 -284 -80 -284 L -160 -284 Q -166 -284 -170 -288 L -175 -299 -170 -309 -160 -314 -80 -314 -69 -309 M -705 -299 L -702 -307 -702 -290 -705 -299 M -570 -314 L -559 -309 -555 -299 -559 -288 -570 -284 -650 -284 Q -656 -284 -660 -288 L -662 -290 -662 -307 -660 -309 -650 -314 -570 -314 M -410 -284 L -490 -284 Q -496 -284 -500 -288 L -505 -299 -500 -309 -490 -314 -410 -314 -399 -309 -395 -299 -399 -288 -410 -284 M -995 38 L -984 41 -978 51 -959 126 -959 137 -967 145 -979 145 -987 137 Q -1003 98 -1008 55 L -1005 44 -995 38 M -990 -107 L -982 -115 -970 -116 -962 -108 -962 -96 Q -975 -61 -979 -22 -980 -16 -984 -12 L -995 -9 Q -1002 -10 -1005 -14 L -1009 -25 Q -1005 -69 -990 -107 M -927 -162 L -937 -156 -948 -159 -954 -169 -951 -180 -916 -219 -891 -242 -880 -246 -870 -240 -867 -229 Q -868 -223 -872 -219 L -895 -198 -927 -162 M -828 -278 L -820 -287 Q -781 -304 -738 -310 L -727 -307 -721 -297 Q -720 -291 -724 -286 L -734 -280 Q -773 -274 -808 -259 L -819 -259 -828 -267 -828 -278 M 0 311 Q 4 306 10 306 L 90 306 101 311 105 321 101 332 90 336 10 336 0 332 -5 321 0 311 M 265 321 L 261 332 250 336 170 336 160 332 155 321 Q 155 315 160 311 164 306 170 306 L 250 306 261 311 265 321 M 470 311 Q 474 306 480 306 L 560 306 571 311 575 321 571 332 560 336 480 336 470 332 465 321 Q 465 315 470 311 M 415 321 L 411 332 400 336 320 336 310 332 305 321 Q 305 315 310 311 314 306 320 306 L 400 306 411 311 415 321 M 631 336 L 620 332 615 322 619 311 Q 623 306 630 306 L 703 294 714 295 722 304 720 315 712 323 631 336 M 848 216 L 852 226 848 237 844 241 Q 818 268 788 287 L 777 289 Q 771 287 768 282 764 277 766 271 L 772 262 822 220 823 220 827 216 Q 831 211 837 211 843 211 848 216 M 902 81 Q 903 75 908 72 L 920 70 929 76 931 88 Q 921 130 900 167 L 891 174 880 172 873 163 Q 871 157 874 152 893 118 902 81 M 922 -84 L 929 -74 Q 938 -36 939 7 L 935 18 925 22 Q 918 22 914 18 L 909 8 Q 908 -32 900 -67 L 901 -79 Q 904 -84 911 -85 L 922 -84 M 565 -299 L 561 -288 550 -284 470 -284 460 -288 455 -299 460 -309 470 -314 550 -314 561 -309 565 -299 M 764 -263 Q 767 -268 773 -269 L 784 -267 843 -220 844 -219 Q 874 -189 895 -155 L 897 -143 890 -134 879 -132 Q 872 -134 869 -139 L 823 -198 822 -199 768 -242 762 -251 Q 760 -258 764 -263 M 713 -295 L 715 -284 708 -275 696 -273 620 -284 609 -288 605 -299 610 -310 621 -314 704 -302 713 -295 M 95 -299 L 91 -288 80 -284 0 -284 Q -6 -284 -10 -288 L -15 -299 -10 -309 0 -314 80 -314 91 -309 95 -299 M 251 -309 L 255 -299 251 -288 240 -284 160 -284 150 -288 145 -299 150 -309 160 -314 240 -314 251 -309 M 390 -314 L 401 -309 405 -299 401 -288 390 -284 310 -284 300 -288 Q 295 -293 295 -299 L 300 -309 310 -314 390 -314";
    ctx.fillStyle=tocolor(ctrans.apply([204,122,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 356 2142 L 369 2144 464 2124 478 2117 485 2103 496 2015 Q 497 2003 491 1995 L 484 1989 422 1951 382 1945 307 1960 Q 299 1960 294 1967 L 291 1970 354 2018 362 2018 Q 369 2020 366 2026 L 356 2142 M 375 2026 L 375 2023 376 2023 480 2005 375 2029 375 2026";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 375 2026 L 375 2029 480 2005 376 2023 375 2026";
    ctx.fillStyle=tocolor(ctrans.apply([254,230,162,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 291 1970 Q 288 1975 288 1981 L 287 1990 280 2063 Q 277 2084 283 2089 L 356 2142 366 2026 Q 369 2020 362 2018 L 354 2018 291 1970";
    ctx.fillStyle=tocolor(ctrans.apply([217,158,40,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 291 1970 Q 288 1975 288 1981 L 287 1990 280 2063 Q 277 2084 283 2089 L 356 2142 369 2144 464 2124 478 2117 485 2103 496 2015 Q 497 2003 491 1995 L 484 1989 422 1951 382 1945 307 1960 Q 299 1960 294 1967 L 291 1970 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="butt";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 467 2092 L 460 2094 456 2100 458 2108 463 2113 470 2110 474 2103 473 2095 467 2092";
    ctx.fillStyle=tocolor(ctrans.apply([102,51,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 479 2045 Q 477 2040 472 2045 L 467 2053";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 391 2064 L 386 2056 377 2054";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 281 2070 Q 321 2113 332 2109 L 362 2025 284 2044 281 2070";
    ctx.fillStyle=tocolor(ctrans.apply([158,109,41,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 333 2087 L 358 2034 Q 363 2027 360 2020 L 354 2013 302 1972 Q 294 1965 287 1967 L 280 1975 257 2023 333 2087";
    ctx.fillStyle=tocolor(ctrans.apply([253,190,16,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 257 2023 Q 236 2017 252 2033 L 310 2084 324 2090 Q 332 2092 333 2087 L 257 2023";
    ctx.fillStyle=tocolor(ctrans.apply([193,146,12,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 333 2087 L 358 2034 Q 363 2027 360 2020 L 354 2013 302 1972 Q 294 1965 287 1967 L 280 1975 257 2023 Q 236 2017 252 2033 L 310 2084 324 2090 Q 332 2092 333 2087 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 415 2118 L 410 2122 415 2123 415 2118";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 458 2121 L 458 2119 442 2119 443 2125 458 2121";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 419 2128 L 432 2131 441 2127 Q 446 2122 443 2117 L 409 2122 419 2128";
    ctx.fillStyle=tocolor(ctrans.apply([252,191,20,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 443 2118 L 441 2127 Q 438 2131 432 2131 L 420 2128 409 2122";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 410 2115 L 408 2122 402 2126";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 379 2121 L 386 2125 393 2123 396 2115 395 2107 388 2102 Q 384 2102 381 2105 L 377 2113 379 2121";
    ctx.fillStyle=tocolor(ctrans.apply([102,51,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 93 1964 L 98 1966 99 1970 98 1974 93 1977 89 1974 87 1970 89 1966 93 1964 M 21 1964 L 19 1967 15 1970 11 1967 9 1964 11 1959 15 1957 19 1959 21 1964 M 239 1823 L 243 1821 248 1823 249 1827 248 1831 243 1833 239 1831 237 1827 239 1823 M 239 1968 L 235 1966 232 1962 235 1957 239 1956 243 1957 245 1962 243 1966 239 1968 M 239 1892 L 235 1890 232 1886 235 1882 239 1880 243 1882 245 1886 243 1890 239 1892 M 275 2110 L 278 2105 282 2104 286 2105 288 2110 286 2114 282 2116 278 2114 275 2110 M 255 2045 L 254 2049 249 2051 246 2049 243 2045 246 2040 249 2039 254 2040 255 2045 M 150 2027 L 145 2030 141 2027 139 2023 141 2019 145 2017 150 2019 151 2023 150 2027 M 162 2114 L 157 2116 154 2114 151 2110 Q 151 2108 154 2105 L 157 2104 162 2105 163 2110 162 2114 M 158 2176 L 156 2172 158 2168 162 2166 167 2168 168 2172 167 2176 162 2178 158 2176 M -206 1882 L -208 1878 -206 1873 -202 1872 -198 1873 -196 1878 -198 1882 -202 1884 -206 1882 M -217 1935 L -214 1931 -211 1929 -206 1931 -204 1935 -206 1939 -211 1941 -214 1939 -217 1935 M -60 2063 L -56 2062 -51 2063 -50 2068 -51 2072 -56 2074 -60 2072 -62 2068 -60 2063 M -37 2010 L -40 2008 -43 2004 -40 2000 -37 1998 -32 2000 -30 2004 -32 2008 -37 2010 M -57 2143 L -62 2145 -66 2143 -68 2139 -66 2135 -62 2133 -57 2135 -56 2139 -57 2143 M -208 2124 L -207 2128 -208 2132 -213 2135 -217 2132 -219 2128 -217 2124 -213 2122 -208 2124 M -218 2070 L -221 2068 -224 2064 -221 2059 -218 2058 -213 2059 -211 2064 -213 2068 -218 2070 M -218 2012 L -221 2010 -224 2006 -221 2001 -218 2000 -213 2001 -211 2006 -213 2010 -218 2012";
    ctx.fillStyle=tocolor(ctrans.apply([2,68,219,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 21 1964 L 19 1959 15 1957 11 1959 9 1964 11 1967 15 1970 19 1967 21 1964 M 93 1964 L 89 1966 87 1970 89 1974 93 1977 98 1974 99 1970 98 1966 93 1964 M -191 1954 Q -90 1914 30 1921 L 26 1827 Q -103 1833 -185 1880 L -176 1836 -185 1880 Q -260 1924 -290 2008 -244 1974 -191 1954 -201 2072 -186 2171 -201 2072 -191 1954 M -83 2194 L -86 2194 -186 2171 Q -310 2134 -326 2060 -332 1927 -219 1859 -199 1846 -176 1836 -64 1787 117 1793 L 220 1800 Q 189 2049 277 2150 189 2049 220 1800 L 277 1808 Q 263 1892 266 1956 271 2070 328 2118 L 277 2150 Q 231 2174 179 2187 180 2124 170 2046 157 1944 54 1941 -48 1938 -70 2040 -86 2124 -83 2194 -86 2124 -70 2040 -48 1938 54 1941 157 1944 170 2046 180 2124 179 2187 L 138 2196 133 2083 Q 124 1987 53 1984 -17 1980 -32 2067 -44 2138 -41 2200 L -57 2198 -59 2198 -60 2198 -62 2197 -68 2197 -83 2194 M 239 1823 L 237 1827 239 1831 243 1833 248 1831 249 1827 248 1823 243 1821 239 1823 M 239 1892 L 243 1890 245 1886 243 1882 239 1880 235 1882 232 1886 235 1890 239 1892 M 239 1968 L 243 1966 245 1962 243 1957 239 1956 235 1957 232 1962 235 1966 239 1968 M 255 2045 L 254 2040 249 2039 246 2040 243 2045 246 2049 249 2051 254 2049 255 2045 M 275 2110 L 278 2114 282 2116 286 2114 288 2110 286 2105 282 2104 278 2105 275 2110 M 150 2027 L 151 2023 150 2019 145 2017 141 2019 139 2023 141 2027 145 2030 150 2027 M 162 2114 L 163 2110 162 2105 157 2104 154 2105 Q 151 2108 151 2110 L 154 2114 157 2116 162 2114 M 158 2176 L 162 2178 167 2176 168 2172 167 2168 162 2166 158 2168 156 2172 158 2176 M -206 1882 L -202 1884 -198 1882 -196 1878 -198 1873 -202 1872 -206 1873 -208 1878 -206 1882 M -37 2010 L -32 2008 -30 2004 -32 2000 -37 1998 -40 2000 -43 2004 -40 2008 -37 2010 M -60 2063 L -62 2068 -60 2072 -56 2074 -51 2072 -50 2068 -51 2063 -56 2062 -60 2063 M -57 2143 L -56 2139 -57 2135 -62 2133 -66 2135 -68 2139 -66 2143 -62 2145 -57 2143 M -218 2012 L -213 2010 -211 2006 -213 2001 -218 2000 -221 2001 -224 2006 -221 2010 -218 2012 M -218 2070 L -213 2068 -211 2064 -213 2059 -218 2058 -221 2059 -224 2064 -221 2068 -218 2070 M -208 2124 L -213 2122 -217 2124 -219 2128 -217 2132 -213 2135 -208 2132 -207 2128 -208 2124";
    ctx.fillStyle=tocolor(ctrans.apply([51,113,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -185 1880 Q -103 1833 26 1827 L 30 1921 Q -90 1914 -191 1954 L -185 1880 -191 1954 Q -244 1974 -290 2008 -260 1924 -185 1880 M -217 1935 L -214 1939 -211 1941 -206 1939 -204 1935 -206 1931 -211 1929 -214 1931 -217 1935";
    ctx.fillStyle=tocolor(ctrans.apply([95,142,254,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 266 1956 Q 263 1892 277 1808 377 1827 436 1869 537 1938 538 2056 539 2105 522 2145 L 495 2150 Q 473 1967 266 1956";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,0.3019608]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 456 2190 L 452 2192 448 2190 446 2186 448 2181 452 2180 456 2181 458 2186 456 2190 M 388 2189 L 384 2187 382 2183 384 2178 388 2177 393 2178 394 2183 393 2187 388 2189 M 338 2153 L 339 2158 338 2161 333 2164 329 2161 327 2158 329 2153 333 2151 338 2153 M -57 2199 L -56 2204 -57 2207 -62 2210 -66 2207 -68 2204 -66 2199 -62 2197 -60 2198 -59 2198 -57 2199 M -201 2185 L -199 2190 -201 2194 -205 2196 -209 2194 -211 2190 -209 2185 -205 2184 -203 2184 -201 2185 M -188 2231 L -187 2236 -188 2240 -193 2242 -197 2240 -199 2236 -197 2231 -193 2230 -191 2230 -188 2231";
    ctx.fillStyle=tocolor(ctrans.apply([22,1,109,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -186 2171 L -86 2194 -83 2194 -68 2197 -62 2197 -66 2199 -68 2204 -66 2207 -62 2210 -57 2207 -56 2204 -57 2199 -57 2198 -41 2200 -39 2224 -80 2224 -83 2194 -80 2224 -39 2224 -39 2225 137 2225 137 2224 138 2196 179 2187 Q 231 2174 277 2150 341 2221 466 2219 341 2221 277 2150 L 328 2118 Q 385 2167 495 2150 L 522 2145 Q 504 2187 466 2219 L 437 2240 Q 335 2305 128 2309 -10 2312 -108 2291 L -162 2276 Q -178 2227 -186 2171 -178 2227 -162 2276 L -186 2268 -196 2263 Q -314 2211 -326 2071 L -326 2060 Q -310 2134 -186 2171 M 456 2190 L 458 2186 456 2181 452 2180 448 2181 446 2186 448 2190 452 2192 456 2190 M 338 2153 L 333 2151 329 2153 327 2158 329 2161 333 2164 338 2161 339 2158 338 2153 M 388 2189 L 393 2187 394 2183 393 2178 388 2177 384 2178 382 2183 384 2187 388 2189 M 179 2187 L 178 2224 137 2224 178 2224 179 2187 M -201 2185 L -203 2184 -205 2184 -209 2185 -211 2190 -209 2194 -205 2196 -201 2194 -199 2190 -201 2185 M -188 2231 L -191 2230 -193 2230 -197 2231 -199 2236 -197 2240 -193 2242 -188 2240 -187 2236 -188 2231";
    ctx.fillStyle=tocolor(ctrans.apply([2,72,236,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 79 2042 Q 91 2054 91 2072 91 2089 79 2102 67 2114 49 2114 32 2114 19 2102 7 2089 7 2072 7 2054 19 2042 32 2030 49 2030 67 2030 79 2042";
    ctx.fillStyle=tocolor(ctrans.apply([255,183,77,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 79 2042 Q 67 2030 49 2030 32 2030 19 2042 7 2054 7 2072 7 2089 19 2102 32 2114 49 2114 67 2114 79 2102 91 2089 91 2072 91 2054 79 2042 M 95 2132 L -3 2129 -3 2191 95 2191 95 2132 M 137 2224 L 137 2225 -39 2225 -39 2224 137 2224 -39 2224 -41 2200 Q -44 2138 -32 2067 -17 1980 53 1984 124 1987 133 2083 L 138 2196 137 2224";
    ctx.fillStyle=tocolor(ctrans.apply([123,123,123,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 95 2132 L 95 2191 -3 2191 -3 2129 95 2132";
    ctx.fillStyle=tocolor(ctrans.apply([111,111,111,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 266 1956 Q 473 1967 495 2150 385 2167 328 2118 271 2070 266 1956";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,0,0.101960786]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -57 2198 L -57 2199 -59 2198 -57 2198";
    ctx.fillStyle=tocolor(ctrans.apply([1,2,169,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 220 1800 L 117 1793 Q -64 1787 -176 1836 -199 1846 -219 1859 -332 1927 -326 2060 L -326 2071 Q -314 2211 -196 2263 L -186 2268 -162 2276 -108 2291 Q -10 2312 128 2309 335 2305 437 2240 L 466 2219 Q 504 2187 522 2145 539 2105 538 2056 537 1938 436 1869 377 1827 277 1808 L 220 1800 M 277 1808 Q 263 1892 266 1956 271 2070 328 2118 385 2167 495 2150 L 522 2145 M 79 2042 Q 67 2030 49 2030 32 2030 19 2042 7 2054 7 2072 7 2089 19 2102 32 2114 49 2114 67 2114 79 2102 91 2089 91 2072 91 2054 79 2042 M -39 2224 L -39 2225 137 2225 137 2224 -39 2224 -41 2200 Q -44 2138 -32 2067 -17 1980 53 1984 124 1987 133 2083 L 138 2196 137 2224";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 466 2219 Q 341 2221 277 2150 M -83 2194 L -80 2224 -39 2224 M 137 2224 L 178 2224 179 2187 M -186 2171 Q -178 2227 -162 2276";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([22,1,109,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -185 1880 L -191 1954 Q -201 2072 -186 2171 M -83 2194 Q -86 2124 -70 2040 -48 1938 54 1941 157 1944 170 2046 180 2124 179 2187 M 277 2150 Q 189 2049 220 1800 M -176 1836 L -185 1880";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([2,68,219,1]));
    ctx.lineWidth=0.5;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -6 1633 Q 26 1650 58 1644 L 81 1635 81 1633 Q 70 1619 41 1617 12 1615 -6 1633";
    ctx.fillStyle=tocolor(ctrans.apply([255,132,51,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -85 1790 L -35 1747 -44 1726 Q -77 1750 -85 1790";
    ctx.fillStyle=tocolor(ctrans.apply([154,205,254,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -6 1633 Q -10 1656 -66 1714 -122 1769 -123 1832 -98 1866 -27 1875 50 1820 44 1761 38 1702 58 1644 26 1650 -6 1633 M -85 1790 Q -77 1750 -44 1726 L -35 1747 -85 1790";
    ctx.fillStyle=tocolor(ctrans.apply([51,194,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 58 1644 Q 38 1702 44 1761 50 1820 -27 1875 L 30 1878 Q 139 1874 190 1839 L 190 1836 Q 190 1771 136 1716 84 1662 81 1635 L 58 1644";
    ctx.fillStyle=tocolor(ctrans.apply([0,155,221,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -27 1875 Q -98 1866 -123 1832 -122 1769 -66 1714 -10 1656 -6 1633 26 1650 58 1644 L 81 1635 81 1633 Q 70 1619 41 1617 12 1615 -6 1633 M -27 1875 L 30 1878 Q 139 1874 190 1839 L 190 1836 Q 190 1771 136 1716 84 1662 81 1635";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 327 1908 Q 313 2002 338 2047 L 380 2022 397 1951 Q 367 1920 327 1908";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,0.5019608]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 397 1156 L 229 1797";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -363 1143 L -159 1831";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 401 1162 Q 414 1162 422 1154 430 1146 430 1134 430 1122 422 1113 414 1106 401 1106 389 1106 382 1113 373 1122 373 1134 373 1146 382 1154 389 1162 401 1162";
    ctx.fillStyle=tocolor(ctrans.apply([0,155,221,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 401 1162 Q 414 1162 422 1154 430 1146 430 1134 430 1122 422 1113 414 1106 401 1106 389 1106 382 1113 373 1122 373 1134 373 1146 382 1154 389 1162 401 1162 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -341 1119 Q -341 1107 -349 1098 -357 1091 -370 1091 -382 1091 -389 1098 -398 1107 -398 1119 -398 1131 -389 1139 -382 1147 -370 1147 -357 1147 -349 1139 -341 1131 -341 1119";
    ctx.fillStyle=tocolor(ctrans.apply([0,155,221,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -341 1119 Q -341 1107 -349 1098 -357 1091 -370 1091 -382 1091 -389 1098 -398 1107 -398 1119 -398 1131 -389 1139 -382 1147 -370 1147 -357 1147 -349 1139 -341 1131 -341 1119 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([102,51,0,1]));
    ctx.lineWidth=1.0;
    ctx.lineCap="round";
    ctx.lineJoin="miter";
    ctx.miterLimit=4.0;
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M -1090 439 L -1088 446 -1091 453 -1099 455 -1106 452 -1155 389 -1157 382 -1153 375 -1145 373 -1139 377 -1090 439 M -935 496 L -929 501 -928 508 -933 514 -941 515 -1021 490 -1027 485 -1027 477 -1022 471 -1015 471 -935 496 M -472 613 L -479 615 -559 602 -566 598 -568 591 -563 584 -556 582 -476 595 Q -472 596 -470 599 L -468 607 -472 613 M -714 572 L -720 567 -721 560 -717 554 -709 553 -634 568 -628 573 -626 580 -630 586 -638 588 -714 572 M -785 536 L -779 540 -778 548 -783 554 -790 555 -866 536 -872 531 -873 524 -869 518 -861 517 -785 536 M -404 608 L -397 606 -317 615 Q -313 615 -310 619 L -308 626 -311 633 -319 635 -399 626 -406 622 -408 615 -404 608 M -238 642 L -245 639 -248 631 -244 625 -237 622 -157 627 Q -153 627 -150 631 L -148 638 -151 645 -158 647 -238 642 M -1249 263 L -1251 255 -1246 249 -1239 247 -1233 252 -1187 315 -1185 323 -1189 329 -1196 331 -1203 327 -1249 263 M -1276 186 Q -1274 189 -1275 193 L -1279 200 -1287 201 -1293 197 -1335 129 -1336 122 -1332 116 -1324 115 -1318 119 -1276 186 M -1466 -166 L -1461 -161 -1429 -89 -1428 -81 -1433 -76 -1441 -75 -1447 -80 -1479 -153 -1479 -161 -1474 -166 -1466 -166 M -1401 -23 L -1395 -18 -1358 51 -1357 59 -1362 65 -1370 66 -1376 61 -1413 -9 -1413 -17 -1408 -23 -1401 -23 M -1517 -313 L -1512 -307 -1488 -233 -1489 -225 -1494 -220 -1502 -221 -1507 -226 -1531 -301 -1531 -308 -1525 -313 -1517 -313 M -1564 -468 L -1556 -466 -1552 -460 -1534 -382 Q -1533 -379 -1535 -375 L -1541 -370 -1549 -371 -1553 -377 -1572 -456 -1570 -463 -1564 -468 M -1594 -613 L -1591 -620 -1585 -624 -1577 -621 -1574 -615 -1565 -537 -1567 -530 -1573 -526 -1581 -528 -1585 -534 -1594 -613 M -1588 -783 L -1581 -780 -1578 -772 -1578 -693 -1581 -686 Q -1584 -683 -1588 -683 L -1595 -686 -1598 -692 -1598 -773 -1595 -780 -1588 -783 M -1581 -941 L -1573 -943 -1567 -939 -1565 -931 -1574 -852 Q -1574 -848 -1577 -845 L -1585 -843 Q -1589 -843 -1591 -846 L -1594 -853 -1585 -934 -1581 -941 M -1534 -1094 L -1533 -1086 -1551 -1009 -1555 -1002 -1563 -1001 -1569 -1005 -1571 -1013 -1552 -1091 -1548 -1097 -1540 -1098 -1534 -1094 M -1530 -1160 L -1530 -1168 -1504 -1244 -1499 -1250 -1491 -1250 -1486 -1245 -1485 -1237 -1511 -1162 -1516 -1156 -1524 -1155 -1530 -1160 M -1436 -1396 L -1428 -1396 -1423 -1390 Q -1422 -1386 -1424 -1382 L -1456 -1311 Q -1457 -1307 -1461 -1306 L -1469 -1306 -1474 -1311 -1474 -1319 -1442 -1391 -1436 -1396 M -1330 -1517 L -1322 -1518 -1316 -1514 -1315 -1506 -1320 -1500 -1382 -1463 -1387 -1453 -1393 -1448 -1400 -1449 -1405 -1455 -1405 -1462 -1399 -1474 -1395 -1478 -1330 -1517 M -1171 -1578 L -1177 -1573 -1249 -1538 -1257 -1537 -1263 -1542 -1263 -1550 -1258 -1556 -1185 -1591 -1177 -1591 -1172 -1586 -1171 -1578 M -75 -1800 Q -78 -1797 -82 -1797 L -162 -1796 -170 -1799 -173 -1806 -170 -1813 -163 -1816 -82 -1817 -75 -1814 -72 -1807 Q -72 -1803 -75 -1800 M -236 -1796 Q -239 -1793 -243 -1793 L -324 -1788 -331 -1790 -335 -1797 -332 -1804 -325 -1808 -244 -1813 -237 -1810 -234 -1803 -236 -1796 M -487 -1792 L -407 -1801 -399 -1798 -396 -1792 -398 -1784 Q -401 -1781 -405 -1781 L -485 -1772 -492 -1774 -496 -1781 -494 -1788 -487 -1792 M -653 -1760 L -647 -1765 -567 -1780 -560 -1778 -556 -1771 -558 -1764 -564 -1760 -643 -1745 -650 -1746 -655 -1753 -653 -1760 M -812 -1716 L -811 -1724 -805 -1728 -726 -1748 -718 -1746 -714 -1740 -715 -1732 -722 -1728 -800 -1709 -808 -1710 -812 -1716 M -954 -1662 L -961 -1663 -966 -1669 -966 -1676 -960 -1681 -883 -1706 -875 -1706 -870 -1700 Q -869 -1696 -871 -1692 L -877 -1687 -954 -1662 M -1036 -1654 L -1029 -1654 -1023 -1648 Q -1022 -1645 -1024 -1641 L -1029 -1635 -1104 -1606 -1111 -1605 -1117 -1611 -1117 -1618 -1112 -1624 -1036 -1654 M 321 614 L 328 616 332 623 330 630 323 634 243 642 236 640 232 633 235 626 Q 237 622 242 622 L 321 614 M 2 631 L 9 634 12 641 9 648 2 651 -78 650 -85 647 -88 640 -85 633 -77 630 2 631 M 162 627 Q 166 627 169 630 L 172 637 170 644 163 647 83 650 75 647 72 640 Q 72 636 75 633 78 630 82 630 L 162 627 M 479 593 L 487 595 491 601 489 609 483 613 403 625 396 623 392 616 394 609 Q 397 606 401 605 L 479 593 M 706 558 Q 704 553 707 550 L 713 546 789 526 797 527 802 532 801 540 795 545 718 565 710 564 706 558 M 643 566 L 647 572 646 580 640 584 561 600 554 598 549 592 551 585 557 580 635 565 643 566 M 871 522 L 863 521 859 515 860 507 Q 861 504 865 503 L 941 480 949 480 954 486 953 494 947 499 871 522 M 1091 428 L 1098 428 1104 434 1103 441 1098 447 1024 474 1016 473 1011 468 1011 460 1017 455 1091 428 M 1284 154 L 1290 149 1298 151 1302 157 1301 165 1254 232 1248 236 1241 234 1236 228 1238 220 1284 154 M 1369 16 Q 1371 13 1375 12 L 1382 13 1387 19 1386 26 1344 97 1337 101 1330 100 1326 93 Q 1324 89 1327 86 L 1369 16 M 1442 -125 L 1448 -130 1456 -130 1461 -124 1460 -116 1424 -44 1418 -39 1411 -40 1406 -46 1406 -53 1442 -125 M 1208 289 L 1206 296 1157 359 1150 362 1143 360 1139 353 1141 346 1190 284 Q 1192 281 1197 280 L 1204 282 1208 289 M 1506 -274 L 1511 -280 1519 -280 1524 -275 1525 -267 1494 -191 1489 -185 1481 -186 Q 1477 -187 1476 -191 L 1476 -199 1506 -274 M 1572 -430 L 1573 -422 1551 -344 1546 -338 1538 -337 1532 -342 1532 -350 1554 -427 1558 -433 1566 -434 1572 -430 M 1585 -586 L 1589 -593 1597 -595 1603 -591 1605 -583 1591 -503 1587 -496 1579 -495 1573 -499 1571 -507 1585 -586 M 1618 -744 L 1614 -664 1611 -657 1603 -655 Q 1599 -655 1597 -658 L 1594 -665 1598 -745 1601 -752 1608 -755 1615 -752 1618 -744 M 1594 -912 Q 1596 -916 1600 -916 L 1608 -913 1611 -907 1617 -826 1615 -819 Q 1612 -816 1608 -816 L 1601 -818 1597 -825 1591 -905 1594 -912 M 1581 -1072 L 1585 -1066 1600 -987 1598 -980 1592 -976 1584 -978 1580 -984 1566 -1061 Q 1564 -1066 1567 -1069 1569 -1073 1573 -1073 L 1581 -1072 M 1536 -1227 L 1541 -1221 1565 -1145 1564 -1137 1558 -1132 1550 -1133 1546 -1139 1522 -1215 1522 -1222 1528 -1227 1536 -1227 M 1475 -1374 L 1480 -1369 1513 -1296 1512 -1288 1507 -1282 1499 -1283 Q 1495 -1284 1494 -1288 L 1462 -1360 1462 -1368 1467 -1374 1475 -1374 M 1346 -1602 L 1352 -1598 1364 -1580 1365 -1573 1361 -1566 1353 -1565 1347 -1569 1337 -1584 1273 -1602 1267 -1607 Q 1264 -1611 1266 -1614 L 1270 -1620 1278 -1621 1346 -1602 M 1444 -1441 L 1445 -1434 1440 -1428 1432 -1427 1426 -1432 1389 -1502 Q 1386 -1506 1388 -1509 L 1392 -1515 1400 -1516 1406 -1512 1444 -1441 M 1107 -1654 L 1111 -1660 1119 -1661 1197 -1642 1203 -1638 1204 -1630 1199 -1624 1192 -1623 1114 -1642 1108 -1646 1107 -1654 M 958 -1679 L 952 -1684 Q 949 -1688 951 -1691 L 955 -1697 963 -1698 1040 -1680 1046 -1676 1047 -1668 1043 -1662 1035 -1661 958 -1679 M 802 -1711 L 796 -1715 794 -1723 799 -1729 806 -1731 884 -1716 891 -1711 892 -1704 888 -1697 880 -1696 802 -1711 M 644 -1739 Q 639 -1740 637 -1743 L 635 -1750 639 -1757 647 -1759 727 -1746 733 -1741 735 -1734 731 -1728 724 -1726 644 -1739 M 479 -1781 L 486 -1783 567 -1772 573 -1768 575 -1760 571 -1754 564 -1752 484 -1763 Q 480 -1764 477 -1767 L 475 -1774 479 -1781 M 322 -1781 Q 318 -1781 316 -1784 L 313 -1792 317 -1798 324 -1801 405 -1792 412 -1788 414 -1781 410 -1774 403 -1772 322 -1781 M 80 -1816 L 87 -1813 90 -1806 87 -1799 80 -1796 -1 -1797 Q -5 -1797 -8 -1800 L -11 -1807 -8 -1814 -1 -1817 80 -1816 M 154 -1796 L 151 -1803 155 -1810 162 -1813 243 -1808 250 -1804 252 -1797 249 -1790 242 -1788 161 -1793 Q 156 -1793 154 -1796";
    ctx.fillStyle=tocolor(ctrans.apply([204,122,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M -321 -2064 Q -1181 -1701 -1312 -826 -890 -1488 -102 -1741 -261 -1864 -321 -2064";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,0.5019608]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1090 -1262 L 1094 -1251 Q 1098 -1247 1105 -1247 L 1181 -1237 1192 -1239 1199 -1248 1199 -1249 1247 -1232 1246 -1221 1254 -1212 1319 -1170 Q 1323 -1166 1330 -1167 1336 -1168 1340 -1172 L 1349 -1164 1344 -1154 1349 -1143 1398 -1084 Q 1401 -1079 1407 -1077 L 1418 -1079 1441 -1033 1434 -1026 1433 -1015 1450 -938 1456 -928 1467 -925 1468 -892 1468 -879 1457 -875 1452 -865 Q 1449 -825 1439 -788 1437 -782 1440 -777 L 1449 -769 1428 -723 1418 -724 Q 1411 -723 1408 -717 1388 -684 1360 -653 L 1356 -642 1361 -632 1359 -631 1326 -601 1316 -607 1305 -604 1238 -565 1230 -556 1230 -545 1180 -530 1180 -531 1174 -540 1162 -542 1098 -537 1088 -537 1078 -532 1073 -522 1023 -522 1019 -532 1008 -537 928 -537 918 -532 913 -522 863 -522 859 -532 848 -537 768 -537 758 -532 753 -522 703 -522 699 -532 688 -537 608 -537 598 -532 593 -522 543 -522 539 -532 528 -537 448 -537 438 -532 433 -522 383 -522 379 -532 368 -537 288 -537 278 -532 273 -522 223 -522 219 -532 208 -537 128 -537 118 -532 113 -522 63 -522 59 -532 48 -537 -32 -537 -42 -532 -47 -522 -97 -522 -101 -532 -112 -537 -192 -537 -202 -532 -207 -522 -257 -522 -261 -532 -272 -537 -352 -537 -362 -532 -367 -522 -417 -522 -421 -532 -432 -537 -512 -537 -522 -532 -527 -522 -577 -522 -581 -532 -592 -537 -672 -537 -682 -532 -687 -522 -737 -522 -741 -532 -752 -537 -832 -537 -842 -532 -847 -522 -897 -522 -901 -532 -912 -537 -992 -537 -1002 -532 -1007 -522 -1057 -522 -1061 -532 -1072 -537 -1083 -537 -1148 -543 -1159 -540 -1165 -530 -1213 -544 -1213 -555 -1221 -564 Q -1255 -578 -1287 -601 L -1298 -604 -1308 -598 -1345 -631 -1348 -634 -1344 -644 -1348 -655 Q -1374 -684 -1392 -716 L -1401 -723 -1412 -722 -1432 -766 -1423 -774 Q -1421 -780 -1422 -785 -1434 -822 -1437 -861 L -1442 -871 -1452 -875 -1453 -892 -1451 -926 -1441 -929 -1435 -939 -1418 -1014 -1418 -1025 -1426 -1033 -1403 -1079 -1403 -1078 -1391 -1076 -1382 -1083 -1334 -1143 -1330 -1154 -1334 -1164 -1295 -1196 -1286 -1189 -1275 -1191 -1206 -1226 -1198 -1234 -1198 -1245 -1147 -1257 -1141 -1247 -1130 -1244 -1083 -1247 -1055 -1247 Q -1049 -1247 -1044 -1251 L -1040 -1262 -990 -1262 -985 -1251 -975 -1247 -895 -1247 -884 -1251 -880 -1262 -830 -1262 -825 -1251 -815 -1247 -735 -1247 -724 -1251 -720 -1262 -670 -1262 -665 -1251 -655 -1247 -575 -1247 -564 -1251 -560 -1262 -510 -1262 -505 -1251 -495 -1247 -415 -1247 -404 -1251 -400 -1262 -350 -1262 -345 -1251 -335 -1247 -255 -1247 Q -249 -1247 -244 -1251 L -240 -1262 -190 -1262 -185 -1251 -175 -1247 -95 -1247 Q -89 -1247 -84 -1251 L -80 -1262 -30 -1262 -25 -1251 -15 -1247 65 -1247 76 -1251 80 -1262 130 -1262 Q 130 -1256 135 -1251 139 -1247 145 -1247 L 225 -1247 236 -1251 240 -1262 290 -1262 295 -1251 Q 299 -1247 305 -1247 L 385 -1247 396 -1251 400 -1262 450 -1262 455 -1251 Q 459 -1247 465 -1247 L 545 -1247 556 -1251 560 -1262 610 -1262 Q 610 -1256 615 -1251 619 -1247 625 -1247 L 705 -1247 Q 711 -1247 716 -1251 L 720 -1262 770 -1262 775 -1251 Q 779 -1247 785 -1247 L 865 -1247 876 -1251 880 -1262 930 -1262 935 -1251 Q 939 -1247 945 -1247 L 1025 -1247 1036 -1251 1040 -1262 1090 -1262";
    ctx.fillStyle=tocolor(ctrans.apply([255,255,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1090 -1262 L 1095 -1273 1106 -1277 1188 -1266 1197 -1260 1199 -1249 1199 -1248 1192 -1239 1181 -1237 1105 -1247 Q 1098 -1247 1094 -1251 L 1090 -1262 M 1247 -1232 L 1255 -1240 1267 -1239 Q 1303 -1222 1338 -1193 L 1343 -1183 1340 -1172 Q 1336 -1168 1330 -1167 1323 -1166 1319 -1170 L 1254 -1212 1246 -1221 1247 -1232 M 1349 -1164 L 1359 -1169 1370 -1164 1423 -1100 1425 -1089 1418 -1079 1407 -1077 Q 1401 -1079 1398 -1084 L 1349 -1143 1344 -1154 1349 -1164 M 1441 -1033 L 1442 -1034 1454 -1033 1461 -1025 Q 1475 -986 1480 -942 L 1477 -931 1467 -925 1456 -928 1450 -938 1433 -1015 1434 -1026 1441 -1033 M 1468 -879 L 1479 -874 1482 -863 Q 1479 -819 1468 -780 1466 -774 1460 -771 L 1449 -769 1440 -777 Q 1437 -782 1439 -788 1449 -825 1452 -865 L 1457 -875 1468 -879 M 1428 -723 L 1429 -723 1436 -713 1434 -702 Q 1412 -666 1382 -633 1378 -628 1372 -628 1365 -628 1361 -632 L 1356 -642 1360 -653 Q 1388 -684 1408 -717 1411 -723 1418 -724 L 1428 -723 M 1326 -601 L 1329 -590 1323 -580 Q 1289 -554 1250 -537 L 1239 -537 1230 -545 1230 -556 1238 -565 1305 -604 1316 -607 1326 -601 M 1180 -530 L 1178 -519 1168 -513 1098 -507 1088 -507 1078 -511 Q 1073 -516 1073 -522 L 1078 -532 1088 -537 1098 -537 1162 -542 1174 -540 1180 -531 1180 -530 M 1023 -522 L 1019 -511 1008 -507 928 -507 918 -511 913 -522 918 -532 928 -537 1008 -537 1019 -532 1023 -522 M 863 -522 L 859 -511 848 -507 768 -507 758 -511 Q 753 -516 753 -522 L 758 -532 768 -537 848 -537 859 -532 863 -522 M 703 -522 L 699 -511 688 -507 608 -507 598 -511 Q 593 -516 593 -522 L 598 -532 608 -537 688 -537 699 -532 703 -522 M 543 -522 L 539 -511 528 -507 448 -507 438 -511 433 -522 438 -532 448 -537 528 -537 539 -532 543 -522 M 383 -522 L 379 -511 368 -507 288 -507 278 -511 Q 273 -516 273 -522 L 278 -532 288 -537 368 -537 379 -532 383 -522 M 223 -522 L 219 -511 208 -507 128 -507 118 -511 Q 113 -516 113 -522 L 118 -532 128 -537 208 -537 219 -532 223 -522 M 63 -522 L 59 -511 48 -507 -32 -507 -42 -511 -47 -522 -42 -532 -32 -537 48 -537 59 -532 63 -522 M -97 -522 L -101 -511 Q -106 -507 -112 -507 L -192 -507 -202 -511 -207 -522 -202 -532 -192 -537 -112 -537 -101 -532 -97 -522 M -257 -522 L -261 -511 Q -266 -507 -272 -507 L -352 -507 -362 -511 -367 -522 -362 -532 -352 -537 -272 -537 -261 -532 -257 -522 M -417 -522 L -421 -511 Q -426 -507 -432 -507 L -512 -507 -522 -511 -527 -522 -522 -532 -512 -537 -432 -537 -421 -532 -417 -522 M -577 -522 L -581 -511 -592 -507 -672 -507 -682 -511 -687 -522 -682 -532 -672 -537 -592 -537 -581 -532 -577 -522 M -737 -522 L -741 -511 -752 -507 -832 -507 -842 -511 -847 -522 -842 -532 -832 -537 -752 -537 -741 -532 -737 -522 M -897 -522 L -901 -511 Q -906 -507 -912 -507 L -992 -507 -1002 -511 -1007 -522 -1002 -532 -992 -537 -912 -537 -901 -532 -897 -522 M -1057 -522 L -1061 -511 Q -1066 -507 -1072 -507 L -1083 -507 -1153 -513 -1163 -519 -1165 -530 -1159 -540 -1148 -543 -1083 -537 -1072 -537 -1061 -532 -1057 -522 M -1213 -544 L -1221 -536 -1233 -536 Q -1271 -552 -1305 -577 L -1311 -586 -1308 -598 -1298 -604 -1287 -601 Q -1255 -578 -1221 -564 L -1213 -555 -1213 -544 M -1348 -634 L -1349 -634 Q -1354 -630 -1360 -630 -1366 -630 -1370 -635 -1398 -666 -1418 -701 L -1419 -713 -1412 -722 -1401 -723 -1392 -716 Q -1374 -684 -1348 -655 L -1344 -644 -1348 -634 M -1432 -766 L -1444 -767 -1451 -776 Q -1464 -816 -1467 -859 L -1463 -870 -1453 -875 -1452 -875 -1442 -871 -1437 -861 Q -1434 -822 -1422 -785 -1421 -780 -1423 -774 L -1432 -766 M -1451 -926 L -1452 -926 -1462 -932 -1465 -943 -1446 -1024 -1438 -1032 -1427 -1033 -1426 -1033 -1418 -1025 -1418 -1014 -1435 -939 -1441 -929 -1451 -926 M -1403 -1079 L -1409 -1087 -1407 -1099 -1356 -1164 -1345 -1169 -1334 -1165 -1334 -1164 -1330 -1154 -1334 -1143 -1382 -1083 -1391 -1076 -1403 -1078 -1403 -1079 M -1295 -1196 L -1297 -1207 -1291 -1216 Q -1256 -1239 -1217 -1254 L -1206 -1253 -1198 -1245 -1198 -1234 -1206 -1226 -1275 -1191 -1286 -1189 -1295 -1196 M -1147 -1257 L -1144 -1268 -1134 -1274 -1083 -1277 -1055 -1277 Q -1049 -1277 -1044 -1272 L -1040 -1262 -1044 -1251 Q -1049 -1247 -1055 -1247 L -1083 -1247 -1130 -1244 -1141 -1247 -1147 -1257 M -990 -1262 L -985 -1272 -975 -1277 -895 -1277 -884 -1272 -880 -1262 -884 -1251 -895 -1247 -975 -1247 -985 -1251 -990 -1262 M -830 -1262 L -825 -1272 -815 -1277 -735 -1277 -724 -1272 -720 -1262 -724 -1251 -735 -1247 -815 -1247 -825 -1251 -830 -1262 M -670 -1262 L -665 -1272 -655 -1277 -575 -1277 -564 -1272 -560 -1262 -564 -1251 -575 -1247 -655 -1247 -665 -1251 -670 -1262 M -510 -1262 L -505 -1272 -495 -1277 -415 -1277 -404 -1272 -400 -1262 -404 -1251 -415 -1247 -495 -1247 -505 -1251 -510 -1262 M -350 -1262 L -345 -1272 -335 -1277 -255 -1277 -244 -1272 -240 -1262 -244 -1251 Q -249 -1247 -255 -1247 L -335 -1247 -345 -1251 -350 -1262 M -190 -1262 L -185 -1272 -175 -1277 -95 -1277 -84 -1272 -80 -1262 -84 -1251 Q -89 -1247 -95 -1247 L -175 -1247 -185 -1251 -190 -1262 M -30 -1262 L -25 -1272 -15 -1277 65 -1277 76 -1272 80 -1262 76 -1251 65 -1247 -15 -1247 -25 -1251 -30 -1262 M 130 -1262 L 135 -1272 145 -1277 225 -1277 236 -1272 240 -1262 236 -1251 225 -1247 145 -1247 Q 139 -1247 135 -1251 130 -1256 130 -1262 M 290 -1262 L 295 -1272 305 -1277 385 -1277 396 -1272 400 -1262 396 -1251 385 -1247 305 -1247 Q 299 -1247 295 -1251 L 290 -1262 M 450 -1262 L 455 -1272 465 -1277 545 -1277 556 -1272 560 -1262 556 -1251 545 -1247 465 -1247 Q 459 -1247 455 -1251 L 450 -1262 M 610 -1262 L 615 -1272 625 -1277 705 -1277 716 -1272 720 -1262 716 -1251 Q 711 -1247 705 -1247 L 625 -1247 Q 619 -1247 615 -1251 610 -1256 610 -1262 M 770 -1262 L 775 -1272 785 -1277 865 -1277 876 -1272 880 -1262 876 -1251 865 -1247 785 -1247 Q 779 -1247 775 -1251 L 770 -1262 M 930 -1262 L 935 -1272 945 -1277 1025 -1277 1036 -1272 1040 -1262 1036 -1251 1025 -1247 945 -1247 Q 939 -1247 935 -1251 L 930 -1262";
    ctx.fillStyle=tocolor(ctrans.apply([204,122,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function sprite78(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 45;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-237.0],ctrans,1,(0+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2299.0],ctrans,1,0,0,time);
            break;
        case 1:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-236.0],ctrans,1,(1+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2298.0],ctrans,1,0,0,time);
            break;
        case 2:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-235.0],ctrans,1,(2+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2297.0],ctrans,1,0,0,time);
            break;
        case 3:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-234.0],ctrans,1,(3+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2296.0],ctrans,1,0,0,time);
            break;
        case 4:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-233.0],ctrans,1,(4+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2295.0],ctrans,1,0,0,time);
            break;
        case 5:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-232.0],ctrans,1,(5+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2294.0],ctrans,1,0,0,time);
            break;
        case 6:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-232.0],ctrans,1,(6+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2294.0],ctrans,1,0,0,time);
            break;
        case 7:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-231.0],ctrans,1,(7+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2293.0],ctrans,1,0,0,time);
            break;
        case 8:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-230.0],ctrans,1,(8+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2292.0],ctrans,1,0,0,time);
            break;
        case 9:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-229.0],ctrans,1,(9+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2291.0],ctrans,1,0,0,time);
            break;
        case 10:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-228.0],ctrans,1,(10+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2290.0],ctrans,1,0,0,time);
            break;
        case 11:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-227.0],ctrans,1,(11+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2289.0],ctrans,1,0,0,time);
            break;
        case 12:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-226.0],ctrans,1,(0+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2288.0],ctrans,1,0,0,time);
            break;
        case 13:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-225.0],ctrans,1,(1+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2287.0],ctrans,1,0,0,time);
            break;
        case 14:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-224.0],ctrans,1,(2+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2286.0],ctrans,1,0,0,time);
            break;
        case 15:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-223.0],ctrans,1,(3+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2285.0],ctrans,1,0,0,time);
            break;
        case 16:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-222.0],ctrans,1,(4+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2284.0],ctrans,1,0,0,time);
            break;
        case 17:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-222.0],ctrans,1,(5+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2284.0],ctrans,1,0,0,time);
            break;
        case 18:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-221.0],ctrans,1,(6+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2283.0],ctrans,1,0,0,time);
            break;
        case 19:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-220.0],ctrans,1,(7+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2282.0],ctrans,1,0,0,time);
            break;
        case 20:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-219.0],ctrans,1,(8+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2281.0],ctrans,1,0,0,time);
            break;
        case 21:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-218.0],ctrans,1,(9+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2280.0],ctrans,1,0,0,time);
            break;
        case 22:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-217.0],ctrans,1,(10+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2279.0],ctrans,1,0,0,time);
            break;
        case 23:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-218.0],ctrans,1,(11+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2280.0],ctrans,1,0,0,time);
            break;
        case 24:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-219.0],ctrans,1,(0+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2281.0],ctrans,1,0,0,time);
            break;
        case 25:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-220.0],ctrans,1,(1+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2282.0],ctrans,1,0,0,time);
            break;
        case 26:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-221.0],ctrans,1,(2+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2283.0],ctrans,1,0,0,time);
            break;
        case 27:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-222.0],ctrans,1,(3+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2284.0],ctrans,1,0,0,time);
            break;
        case 28:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-222.0],ctrans,1,(4+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2284.0],ctrans,1,0,0,time);
            break;
        case 29:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-223.0],ctrans,1,(5+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2285.0],ctrans,1,0,0,time);
            break;
        case 30:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-224.0],ctrans,1,(6+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2286.0],ctrans,1,0,0,time);
            break;
        case 31:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-225.0],ctrans,1,(7+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2287.0],ctrans,1,0,0,time);
            break;
        case 32:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-226.0],ctrans,1,(8+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2288.0],ctrans,1,0,0,time);
            break;
        case 33:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-227.0],ctrans,1,(9+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2289.0],ctrans,1,0,0,time);
            break;
        case 34:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-228.0],ctrans,1,(10+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2290.0],ctrans,1,0,0,time);
            break;
        case 35:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-229.0],ctrans,1,(11+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2291.0],ctrans,1,0,0,time);
            break;
        case 36:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-230.0],ctrans,1,(0+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2292.0],ctrans,1,0,0,time);
            break;
        case 37:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-231.0],ctrans,1,(1+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2293.0],ctrans,1,0,0,time);
            break;
        case 38:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-232.0],ctrans,1,(2+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2294.0],ctrans,1,0,0,time);
            break;
        case 39:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-232.0],ctrans,1,(3+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2294.0],ctrans,1,0,0,time);
            break;
        case 40:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-233.0],ctrans,1,(4+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2295.0],ctrans,1,0,0,time);
            break;
        case 41:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-234.0],ctrans,1,(5+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2296.0],ctrans,1,0,0,time);
            break;
        case 42:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-235.0],ctrans,1,(6+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2297.0],ctrans,1,0,0,time);
            break;
        case 43:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-236.0],ctrans,1,(7+time)%12,0,time);
            place("shape76",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2298.0],ctrans,1,0,0,time);
            break;
        case 44:
            place("sprite75",canvas,ctx,[-0.7666168212890625,0.0,0.0,0.7666168212890625,-395.0,-237.0],ctrans,1,(0+time)%12,44,time);
            place("shape77",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,-2299.0],ctrans,1,0,0,time);
            break;
    }
}

function text79(ctx,ctrans,frame,ratio,time){
}

function shape80(ctx,ctrans,frame,ratio,time){
    var pathData="M 672 3401 L -1168 3401 -1168 1041 672 1041 672 3401";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,-1168,1041);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj49);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
    var pathData="M 643 4381 L -1197 4381 -1197 2021 643 2021 643 4381";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,-1197,2021);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj49);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
    var pathData="M 2039 1760 L 2039 4120 199 4120 199 1760 2039 1760";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,199,1760);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj49);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
    var pathData="M 1375 5376 L -465 5376 -465 3016 1375 3016 1375 5376";
    drawPath(ctx,pathData,false);
    ctx.save();
    ctx.clip();
    ctx.transform(20,0,0,20,-465,3016);
    ctx.transform(1.0108695652173914,0,0,1.0084745762711864,-0.5,-0.5);
    var fimg = ctrans.applyToImage(imageObj49);
    var pat=ctx.createPattern(fimg,"repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(-16384,-16384,32768,32768);
    ctx.restore();
}

function shape81(ctx,ctrans,frame,ratio,time){
    var pathData="M 1297 266 L 1201 147 1079 288 1034 248 1158 103 1100 49 1148 10 Q 1252 91 1348 223 L 1297 266 M 955 92 L 962 158 992 161 986 219 968 217 974 266 916 272 909 210 845 203 843 245 783 239 785 197 750 192 758 137 790 139 795 103 771 107 766 52 805 48 814 7 873 12 867 42 891 40 888 6 946 0 949 37 974 37 979 92 955 92 M 857 97 L 850 144 902 150 896 94 857 97 M 889 302 L 798 313 781 313 Q 735 313 702 294 665 270 665 225 665 184 684 132 L 746 146 Q 727 184 727 212 727 238 743 249 758 262 792 262 L 878 250 889 302 M 744 122 L 677 106 693 49 Q 734 54 761 65 L 744 122 M 618 77 L 529 70 530 82 532 82 578 85 Q 601 91 612 105 623 117 623 149 L 623 155 Q 623 176 609 191 601 201 581 206 606 222 623 246 L 589 280 543 236 570 208 537 211 541 273 518 275 524 301 434 315 419 315 Q 376 315 346 299 313 279 313 242 313 189 332 122 L 387 135 Q 367 190 367 232 367 250 382 259 L 428 267 484 260 482 211 454 208 467 221 420 262 384 229 420 199 Q 393 186 393 159 393 124 420 79 L 458 87 475 85 474 66 408 61 415 14 471 17 470 0 525 -6 526 21 622 29 618 77 M 446 137 L 445 145 Q 445 157 459 160 L 479 163 477 131 446 137 M 549 163 L 565 158 571 149 Q 571 134 561 131 L 532 128 535 164 549 163 M 377 97 Q 348 83 321 77 L 335 29 391 48 377 97 M 245 90 L 245 97 239 158 233 190 258 190 263 243 135 249 124 309 71 298 78 256 55 259 49 205 88 200 108 98 80 108 61 53 105 41 121 37 130 0 183 11 178 32 179 32 Q 209 32 227 49 245 67 245 90 M 166 88 L 145 194 171 192 182 145 187 100 182 92 167 88 166 88 M 62 18 L 49 139 71 132 80 187 46 198 Q 42 256 41 315 L -10 309 -6 203 Q -29 202 -44 184 -57 169 -57 142 -57 92 -43 53 L 2 63 Q -11 102 -12 137 L -10 144 -3 147 Q 2 78 12 12 L 62 18 M 176 249 L 259 270 245 319 162 298 176 249";
    ctx.fillStyle=tocolor(ctrans.apply([255,230,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape82(ctx,ctrans,frame,ratio,time){
    var pathData="M 1297 266 L 1201 147 1079 288 1034 248 1158 103 1100 49 1148 10 Q 1252 91 1348 223 L 1297 266 M 955 92 L 962 158 992 161 986 219 968 217 974 266 916 272 909 210 845 203 843 245 783 239 785 197 750 192 758 137 790 139 795 103 771 107 766 52 805 48 814 7 873 12 867 42 891 40 888 6 946 0 949 37 974 37 979 92 955 92 M 857 97 L 850 144 902 150 896 94 857 97 M 889 302 L 798 313 781 313 Q 735 313 702 294 665 270 665 225 665 184 684 132 L 746 146 Q 727 184 727 212 727 238 743 249 758 262 792 262 L 878 250 889 302 M 744 122 L 677 106 693 49 Q 734 54 761 65 L 744 122 M 618 77 L 529 70 530 82 532 82 578 85 Q 601 91 612 105 623 117 623 149 L 623 155 Q 623 176 609 191 601 201 581 206 606 222 623 246 L 589 280 543 236 570 208 537 211 541 273 518 275 524 301 434 315 419 315 Q 376 315 346 299 313 279 313 242 313 189 332 122 L 387 135 Q 367 190 367 232 367 250 382 259 L 428 267 484 260 482 211 454 208 467 221 420 262 384 229 420 199 Q 393 186 393 159 393 124 420 79 L 458 87 475 85 474 66 408 61 415 14 471 17 470 0 525 -6 526 21 622 29 618 77 M 446 137 L 445 145 Q 445 157 459 160 L 479 163 477 131 446 137 M 549 163 L 565 158 571 149 Q 571 134 561 131 L 532 128 535 164 549 163 M 377 97 Q 348 83 321 77 L 335 29 391 48 377 97 M 245 90 L 245 97 239 158 233 190 258 190 263 243 135 249 124 309 71 298 78 256 55 259 49 205 88 200 108 98 80 108 61 53 105 41 121 37 130 0 183 11 178 32 179 32 Q 209 32 227 49 245 67 245 90 M 166 88 L 145 194 171 192 182 145 187 100 182 92 167 88 166 88 M 62 18 L 49 139 71 132 80 187 46 198 Q 42 256 41 315 L -10 309 -6 203 Q -29 202 -44 184 -57 169 -57 142 -57 92 -43 53 L 2 63 Q -11 102 -12 137 L -10 144 -3 147 Q 2 78 12 12 L 62 18 M 176 249 L 259 270 245 319 162 298 176 249";
    ctx.fillStyle=tocolor(ctrans.apply([255,230,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
    var pathData="M 1297 266 L 1201 147 1079 288 1034 248 1158 103 1100 49 1148 10 Q 1252 91 1348 223 L 1297 266 M 955 92 L 962 158 992 161 986 219 968 217 974 266 916 272 909 210 845 203 843 245 783 239 785 197 750 192 758 137 790 139 795 103 771 107 766 52 805 48 814 7 873 12 867 42 891 40 888 6 946 0 949 37 974 37 979 92 955 92 M 857 97 L 850 144 902 150 896 94 857 97 M 889 302 L 798 313 781 313 Q 735 313 702 294 665 270 665 225 665 184 684 132 L 746 146 Q 727 184 727 212 727 238 743 249 758 262 792 262 L 878 250 889 302 M 744 122 L 677 106 693 49 Q 734 54 761 65 L 744 122 M 618 77 L 529 70 530 82 532 82 578 85 Q 601 91 612 105 623 117 623 149 L 623 155 Q 623 176 609 191 601 201 581 206 606 222 623 246 L 589 280 543 236 570 208 537 211 541 273 518 275 524 301 434 315 419 315 Q 376 315 346 299 313 279 313 242 313 189 332 122 L 387 135 Q 367 190 367 232 367 250 382 259 L 428 267 484 260 482 211 454 208 467 221 420 262 384 229 420 199 Q 393 186 393 159 393 124 420 79 L 458 87 475 85 474 66 408 61 415 14 471 17 470 0 525 -6 526 21 622 29 618 77 M 446 137 L 445 145 Q 445 157 459 160 L 479 163 477 131 446 137 M 377 97 Q 348 83 321 77 L 335 29 391 48 377 97 M 245 90 L 245 97 239 158 233 190 258 190 263 243 135 249 124 309 71 298 78 256 55 259 49 205 88 200 108 98 80 108 61 53 105 41 121 37 130 0 183 11 178 32 179 32 Q 209 32 227 49 245 67 245 90 M 62 18 L 49 139 71 132 80 187 46 198 Q 42 256 41 315 L -10 309 -6 203 Q -29 202 -44 184 -57 169 -57 142 -57 92 -43 53 L 2 63 Q -11 102 -12 137 L -10 144 -3 147 Q 2 78 12 12 L 62 18 M 176 249 L 259 270 245 319 162 298 176 249";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([255,255,0,1]));
    ctx.lineWidth=4.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

    var pathData="M 549 163 L 565 158 571 149 Q 571 134 561 131 L 532 128 535 164 549 163 M 166 88 L 145 194 171 192 182 145 187 100 182 92 167 88 166 88 Z";
    var scaleMode = "NORMAL";
    ctx.strokeStyle=tocolor(ctrans.apply([255,255,0,1]));
    ctx.lineWidth=3.0;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    drawPath(ctx,pathData,true,scaleMode);

}

function shape83(ctx,ctrans,frame,ratio,time){
    var pathData="M 1297 266 L 1201 147 1079 288 1034 248 1158 103 1100 49 1148 10 Q 1252 91 1348 223 L 1297 266 M 955 92 L 962 158 992 161 986 219 968 217 974 266 916 272 909 210 845 203 843 245 783 239 785 197 750 192 758 137 790 139 795 103 771 107 766 52 805 48 814 7 873 12 867 42 891 40 888 6 946 0 949 37 974 37 979 92 955 92 M 857 97 L 850 144 902 150 896 94 857 97 M 889 302 L 798 313 781 313 Q 735 313 702 294 665 270 665 225 665 184 684 132 L 746 146 Q 727 184 727 212 727 238 743 249 758 262 792 262 L 878 250 889 302 M 744 122 L 677 106 693 49 Q 734 54 761 65 L 744 122 M 618 77 L 529 70 530 82 532 82 578 85 Q 601 91 612 105 623 117 623 149 L 623 155 Q 623 176 609 191 601 201 581 206 606 222 623 246 L 589 280 543 236 570 208 537 211 541 273 518 275 524 301 434 315 419 315 Q 376 315 346 299 313 279 313 242 313 189 332 122 L 387 135 Q 367 190 367 232 367 250 382 259 L 428 267 484 260 482 211 454 208 467 221 420 262 384 229 420 199 Q 393 186 393 159 393 124 420 79 L 458 87 475 85 474 66 408 61 415 14 471 17 470 0 525 -6 526 21 622 29 618 77 M 446 137 L 445 145 Q 445 157 459 160 L 479 163 477 131 446 137 M 549 163 L 565 158 571 149 Q 571 134 561 131 L 532 128 535 164 549 163 M 377 97 Q 348 83 321 77 L 335 29 391 48 377 97 M 245 90 L 245 97 239 158 233 190 258 190 263 243 135 249 124 309 71 298 78 256 55 259 49 205 88 200 108 98 80 108 61 53 105 41 121 37 130 0 183 11 178 32 179 32 Q 209 32 227 49 245 67 245 90 M 166 88 L 145 194 171 192 182 145 187 100 182 92 167 88 166 88 M 62 18 L 49 139 71 132 80 187 46 198 Q 42 256 41 315 L -10 309 -6 203 Q -29 202 -44 184 -57 169 -57 142 -57 92 -43 53 L 2 63 Q -11 102 -12 137 L -10 144 -3 147 Q 2 78 12 12 L 62 18 M 176 249 L 259 270 245 319 162 298 176 249";
    ctx.fillStyle=tocolor(ctrans.apply([255,102,0,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function shape84(ctx,ctrans,frame,ratio,time){
    var pathData="M 1565 421 L -235 421 -235 -89 1565 -89 1565 421";
    ctx.fillStyle=tocolor(ctrans.apply([0,0,255,1]));
    drawPath(ctx,pathData,false);
    ctx.fill("evenodd");
}

function button85(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 4;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape81",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans.merge(new cxform(0,0,0,0,256,256,256,256)),1,0,0,time);
            break;
    }
}

function sprite86(ctx,ctrans,frame,ratio,time){
    var clips = [];
    var frame_cnt = 1;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape50",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,2726.0,2662.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,3540.0,4548.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,11357.0,2662.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,7861.0,4568.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,12166.0,4538.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,7043.0,2662.0],ctrans,1,(0+time)%1,0,time);
            place("button64",canvas,ctx,[1.0,0.0,0.0,1.0,1150.0,10522.0],ctrans,1,0,0,time);
            place("button68",canvas,ctx,[1.0,0.0,0.0,1.0,17041.0,10554.0],ctrans,1,0,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,1794.0,6398.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,6115.0,6403.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,10416.0,6398.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,14597.0,6403.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,2970.0,8363.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,7712.0,8403.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,12450.0,8363.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,2887.0,10384.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,7408.0,10364.0],ctrans,1,(0+time)%1,0,time);
            place("sprite52",canvas,ctx,[1.0,0.0,0.0,1.0,11882.0,10364.0],ctrans,1,(0+time)%1,0,time);
            place("sprite78",canvas,ctx,[1.0,0.0,0.0,1.0,16431.0,4759.0],ctrans,1,(0+time)%45,0,time);
            place("text79",canvas,ctx,[1.0,0.0,0.0,1.0,15060.0,1460.0],ctrans,1,0,0,time);
            place("shape80",canvas,ctx,[1.0,0.0,0.0,1.0,0.0,0.0],ctrans,1,0,0,time);
            place("button85",canvas,ctx,[1.16796875,0.0,0.0,1.233642578125,15655.0,2283.0],ctrans,1,0,0,time);
            break;
    }
}

function main(ctx,ctrans,frame,ratio,time){
    ctx.save();
    ctx.transform(1,0,0,1,0.0,0.0);
    var clips = [];
    var frame_cnt = 1;
    frame = frame % frame_cnt;
    switch(frame){
        case 0:
            place("shape25",canvas,ctx,[0.05,0.0,0.0,0.05,0.0,0.0],ctrans,1,0,0,time);
            place("text27",canvas,ctx,[0.05,0.0,0.0,0.05,238.95,23.25],ctrans,1,0,0,time);
            place("shape28",canvas,ctx,[0.05,0.0,0.0,0.05,0.0,0.0],ctrans,1,0,0,time);
            place("text29",canvas,ctx,[0.05,0.0,0.0,0.05,140.45,23.25],ctrans,1,0,0,time);
            place("shape30",canvas,ctx,[0.05,0.0,0.0,0.05,0.0,0.0],ctrans,1,0,0,time);
            place("sprite38",canvas,ctx,[0.05,0.0,0.0,0.05,152.45,61.0],ctrans,1,(0+time)%1,0,time);
            place("sprite86",canvas,ctx,[0.05000228881835937,0.0,0.0,0.05,0.0,0.0],ctrans,1,(0+time)%1,0,time);
            place("sprite23",canvas,ctx,[0.05,0.0,0.0,0.05,37.9,-130.1],ctrans,1,(0+time)%1,0,time);
            break;
    }
    ctx.restore();
}

var frame = -1;
var time = 0;
var frames = [];
frames.push(0);

var backgroundColor = "#ffffff";
var originalWidth = 910;
var originalHeight= 560;
function nextFrame(ctx,ctrans){
    var oldframe = frame;
    frame = (frame+1)%frames.length;
    if(frame==oldframe){time++;}else{time=0;};
    drawFrame();
}

function drawFrame(){
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.save();
    ctx.transform(canvas.width/originalWidth,0,0,canvas.height/originalHeight,0,0);
    main(ctx,ctrans,frames[frame],0,time);
    ctx.restore();
}

window.setInterval(function(){nextFrame(ctx,ctrans);},41);
nextFrame(ctx,ctrans);