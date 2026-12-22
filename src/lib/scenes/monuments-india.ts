// Monuments of the Indian destinations, each drawn about 150 wide and up to 185 tall (see draw.ts).
import {
  arch, at, awin, battlements, block, boat, box, buddha, chhatri, circle, dome, ellipse, finial, flag, g, gopuram, hemi, lattice,
  lighthouse, minaret, palm, path, pine, row, shikhara, stroke, taper, tree, tri, wall, win, wins,
} from "./draw";

const SAND = "#efc48d";
const SAND2 = "#d9a066";
const RED = "#c9573f";
const RED2 = "#a8402f";
const WHITE = "#fdf8f0";
const CREAM = "#f3dfbd";
const STONE = "#b9a08c";
const DARK = "#5a2f38";
const GOLD = "#f0b429";
const PINK = "#ee8d78";

export const INDIA = {
  // Delhi
  indiaGate: () =>
    box(0, 0, 112, 5, SAND2) + wall(0, 5, 88, 100, SAND, [[0, 38, 78]]) + box(-34, 64, 14, 3, SAND2) + box(34, 64, 14, 3, SAND2) +
    box(0, 92, 90, 3, SAND2) + box(0, 105, 98, 6, SAND2) + block(0, 111, 80, 17, SAND) + box(0, 128, 86, 4, SAND2) + block(0, 132, 52, 7, SAND) + block(0, 139, 34, 5, SAND2) +
    row(0, 2, 68, (x) => arch(x, 12, 11, 34, SAND2)) + g("ds-flame", path("M-4 5Q-6 12 0 19Q6 12 4 5Z", "#ff7b3e") + path("M-2 5Q-2 10 0 13Q2 10 2 5Z", "#ffd257")),
  qutubMinar: () => {
    const tiers: [number, number, number, string][] = [[0, 34, 52, RED], [55, 27, 38, "#d4694c"], [96, 21, 28, RED], [127, 16, 22, "#e6b48c"], [152, 12, 18, "#d4694c"]];
    return (
      box(0, 0, 46, 4, RED2) +
      tiers.map(([y, w, h, c]) => taper(0, y + 4, w, w * 0.82, h, c) + [-0.28, -0.1, 0.08, 0.26].map((k) => stroke(`M${w * k} ${y + 4}L${w * k * 0.82} ${y + 4 + h}`, "#0000001c", 1.4)).join("") + box(0, y + 2 + h, w * 1.02, 4, "#f0c9a0")).join("") +
      hemi(0, 174, 9, 6, RED) + arch(0, 4, 9, 16, DARK) + win(0, 68, 3, 7) + win(0, 108, 3, 6)
    );
  },
  lotusTemple: () => {
    const petal = (x: number, w: number, h: number, lean: number, c: string) => path(`M${x - w / 2} 6C${x - w * 0.62 + lean * 0.3} ${h * 0.55} ${x - w * 0.3 + lean} ${h * 0.85} ${x + lean} ${h}C${x + w * 0.3 + lean} ${h * 0.8} ${x + w * 0.62 + lean * 0.3} ${h * 0.5} ${x + w / 2} 6Z`, c);
    return (
      petal(-22, 36, 92, 6, "#e6e3f2") + petal(22, 36, 92, -6, "#d3cfe6") + petal(0, 44, 100, 0, WHITE) + petal(-40, 38, 72, -4, "#f3f0fa") + petal(40, 38, 72, 4, "#ddd9ee") +
      petal(-20, 42, 64, -3, WHITE) + petal(20, 42, 64, 3, "#eceaf6") + petal(-58, 36, 42, -14, "#e6e3f2") + petal(58, 36, 42, 14, "#cfcae4") + petal(0, 38, 50, 0, "#ffffff") + petal(-36, 34, 36, -8, WHITE) + petal(36, 34, 36, 8, "#eceaf6") +
      box(0, 0, 146, 7, "#d3cfe6") + win(0, 7, 9, 15)
    );
  },
  redFort: () =>
    block(0, 0, 146, 48, RED) + battlements(0, 48, 146, 16, RED) + row(0, 2, 110, (x) => arch(x, 6, 12, 26, RED2)) + block(0, 0, 58, 72, "#d4694c") + arch(0, 0, 26, 52, RED2) + arch(0, 0, 17, 38, DARK) +
    row(0, 2, 58, (x) => taper(x, 0, 22, 18, 84, RED) + box(x, 82, 23, 4, WHITE) + chhatri(x, 86, 17, RED, WHITE)) + row(0, 7, 6.6, (x) => dome(x, 73, 6, 9, WHITE, "")) + flag(0, 82, "#ff9933", 20),
  humayunTomb: () =>
    row(0, 1, 0, () => block(0, 0, 148, 22, RED)) + row(0, 9, 16, (x) => arch(x, 2, 9, 15, DARK)) + block(0, 22, 108, 46, "#d4694c") + block(0, 22, 40, 56, RED) + arch(0, 22, 24, 46, WHITE) + awin(0, 22, 16, 36) +
    row(0, 2, 72, (x) => arch(x, 26, 18, 32, WHITE) + awin(x, 26, 11, 24)) + row(0, 2, 76, (x) => chhatri(x, 68, 17, RED, WHITE)) + block(0, 78, 44, 12, WHITE) + dome(0, 90, 58, 50, WHITE),
  // Mumbai
  gatewayOfIndia: () =>
    box(0, 0, 146, 5, SAND2) + wall(0, 5, 140, 62, SAND, [[-50, 20, 40], [0, 34, 56], [50, 20, 40]]) + wall(0, 5, 72, 82, "#f4d09c", [[0, 32, 62]]) + box(0, 87, 78, 5, SAND2) + box(-54, 67, 34, 4, SAND2) + box(54, 67, 34, 4, SAND2) +
    row(0, 4, 23, (x) => taper(x, 5, 9, 7, 98, SAND) + dome(x, 103, 9, 12, SAND2)) + dome(0, 92, 42, 24, "#f4d09c"),
  tajHotel: () =>
    block(0, 0, 146, 74, "#e9d3b0") + wins(0, 8, 13, 5, 10.6, 13, 4.4, 7) + box(0, 74, 150, 5, "#b4553f") + row(0, 2, 128, (x) => block(x, 0, 20, 86, CREAM) + wins(x, 10, 2, 5, 8, 14, 4, 7) + dome(x, 86, 21, 22, "#b4553f")) +
    row(0, 2, 62, (x) => tri(x, 79, 26, 16, "#b4553f")) + block(0, 79, 40, 14, CREAM) + dome(0, 93, 42, 42, "#b4553f") + arch(0, 0, 16, 24, DARK),
  seaLink: () => {
    const cables = Array.from({ length: 11 }, (_, i) => `M0 ${128 - i * 5}L${-14 - i * 9} 34M0 ${128 - i * 5}L${14 + i * 9} 34`).join("");
    return stroke(cables, "#ffffffcc", 1) + path("M-11 0L-3 138H3L11 0H5L0 76L-5 0Z", "#d9dcea") + path("M0 76L3 138L11 0H5Z", "", 'class="ds-s"') + box(0, 30, 260, 5, "#8a90ad") + box(0, 35, 260, 1.5, "#ffffff") + row(0, 7, 38, (x) => box(x, 0, 6, 30, "#a7acc6")) + g("ds-cars", row(0, 5, 50, (x) => win(x, 36, 6, 2.6)));
  },
  csmt: () =>
    block(0, 0, 148, 56, "#d9a877") + row(0, 11, 13, (x) => awin(x, 6, 7, 16) + awin(x, 32, 7, 16)) + box(0, 56, 150, 4, "#8d5b46") + row(0, 2, 124, (x) => block(x, 0, 24, 78, "#e6bd8d") + awin(x, 40, 9, 22) + tri(x, 78, 24, 28, "#8d5b46")) +
    block(0, 0, 46, 92, "#e6bd8d") + arch(0, 0, 22, 32, DARK) + circle(0, 72, 9, WHITE) + stroke("M0 72V78M0 72H4", DARK, 1.4) + row(0, 2, 44, (x) => taper(x, 0, 9, 8, 98, "#d9a877") + tri(x, 98, 10, 18, "#8d5b46")) + dome(0, 92, 38, 46, "#7d8f86"),
  // Bengaluru
  vidhanaSoudha: () =>
    box(0, 0, 150, 6, "#c9b79f") + block(0, 6, 148, 50, "#eadcc6") + row(0, 13, 11, (x) => win(x, 14, 5, 11) + win(x, 34, 5, 11)) + box(0, 56, 152, 4, "#c9b79f") + row(0, 2, 132, (x) => block(x, 60, 18, 12, "#eadcc6") + dome(x, 72, 20, 20, "#d8c5a8")) +
    block(0, 6, 62, 68, "#f6ebd8") + row(0, 6, 9.6, (x) => box(x, 12, 4, 48, "#d8c5a8")) + box(0, 60, 66, 5, "#d8c5a8") + taper(0, 0, 76, 60, 12, "#d8c5a8") + block(0, 74, 44, 16, "#eadcc6") + dome(0, 90, 46, 44, "#d8c5a8") + row(0, 2, 48, (x) => dome(x, 74, 14, 17, "#d8c5a8")),
  bangalorePalace: () => {
    const c = "#c9a27c";
    return (
      block(0, 0, 132, 52, c) + battlements(0, 52, 132, 14, c, 6) + row(0, 8, 15, (x) => awin(x, 8, 7, 15) + awin(x, 31, 7, 14)) +
      ([[-62, 78, 20], [-24, 100, 22], [24, 100, 22], [62, 72, 20]] as const).map(([x, h, w]) => block(x, 0, w, h, "#d9b48f") + battlements(x, h, w + 4, 4, "#d9b48f", 7) + awin(x, h - 24, 7, 14) + awin(x, h - 50, 7, 14)).join("") + arch(0, 0, 17, 30, DARK) + flag(-24, 106, "#e0444f", 22) + path("M-72 0Q-74 40 -66 60Q-60 34 -56 0ZM10 0Q14 30 20 44Q30 20 30 0Z", "#4f9d69", 'opacity=".75"')
    );
  },
  glassHouse: () => {
    const f = "#eef7f4";
    const wing = (s: number) => path(`M${s * 26} 0V38Q${s * 34} 54 ${s * 52} 54T${s * 76} 36V0Z`, "#bfe3e0", 'opacity=".9"') + stroke(`M${s * 26} 38Q${s * 34} 54 ${s * 52} 54T${s * 76} 36V0M${s * 38} 0V51M${s * 52} 0V54M${s * 64} 0V49M${s * 26} 20H${s * 76}M${s * 26} 36H${s * 76}`, f, 1.6);
    return wing(-1) + wing(1) + path("M-30 0V58Q-24 88 0 92Q24 88 30 58V0Z", "#a9d8d6") + stroke("M-30 0V58Q-24 88 0 92Q24 88 30 58V0M-30 58H30M-30 30H30M-15 0V84M0 0V92M15 0V84", f, 1.8) + hemi(0, 90, 18, 12, f) + finial(0, 101, 12) + arch(0, 0, 14, 26, "#3d7f86") + row(0, 8, 19, (x) => circle(x, 3, 5, "#4f9d69") + circle(x + 3, 5, 1.8, "#ff7ba5"));
  },
  // Hyderabad
  charminar: () => {
    const c = "#ecd2a4";
    const d = "#cfa873";
    return (
      box(0, 0, 118, 5, d) + wall(0, 5, 84, 62, c, [[0, 40, 50]]) + box(0, 62, 90, 5, d) + block(0, 67, 82, 26, c) + row(0, 7, 11, (x) => awin(x, 70, 6.5, 13)) + box(0, 87, 90, 4, d) + row(0, 13, 6.4, (x) => arch(x, 91, 4, 9, c)) + circle(0, 78, 6, WHITE) + stroke("M0 78V82M0 78H3", DARK, 1) +
      row(0, 2, 88, (x) => taper(x, 0, 20, 14, 134, c) + [36, 66, 92, 114].map((y) => box(x, y, 20 - y * 0.03, 4, d) + awin(x, y + 6, 5, 10)).join("") + box(x, 132, 18, 4, d) + row(x, 3, 5, (a) => box(a, 136, 1.6, 9, c)) + box(x, 145, 16, 3, d) + dome(x, 148, 15, 20, c))
    );
  },
  buddhaLake: () => {
    const c = "#e9e4ee";
    return (
      ellipse(0, 2, 66, 6, "#7fae7a") + block(0, 4, 62, 12, "#c9c2d2") + block(0, 16, 40, 9, "#ddd7e4") + path("M-15 25C-19 70 -17 100 -14 118Q0 126 14 118C17 100 19 70 15 25Z", c) + path("M4 25C8 70 9 100 7 121L14 118C17 100 19 70 15 25Z", "", 'class="ds-s"') +
      stroke("M-9 28Q-7 70 2 112M-2 27Q1 60 9 92", "#00000022", 1.3) + path("M-14 116Q-25 100 -20 82L-15 84Q-17 98 -10 106Z", c) + path("M13 116Q24 108 20 92Q15 90 11 97L14 101Z", c) + box(15, 95, 5, 13, c, 2) + box(0, 118, 9, 9, c) + ellipse(0, 133, 9, 11, c) + ellipse(3.5, 133, 5.5, 10, "#00000014") + ellipse(0, 144, 5, 4.5, c) +
      stroke("M-5 134Q-3 132 -1 134M1 134Q3 132 5 134M-2.5 127Q0 125.5 2.5 127", "#00000055", 0.9) + circle(0, 133, 17, "#ffe9a822") + tree(-46, 24) + tree(48, 20)
    );
  },
  golconda: () =>
    path("M-76 0Q-60 34 -34 46Q-10 74 22 72Q52 60 76 0Z", "#a98d6c") + path("M-60 26Q-30 40 -20 58L-4 68Q-20 44 -10 20Z", "#7fa06a", 'opacity=".7"') + block(6, 66, 44, 30, "#d6b083") + row(6, 3, 13, (x) => arch(x, 68, 8, 20, DARK)) + battlements(6, 96, 46, 7, "#d6b083", 6) + block(8, 102, 22, 12, "#d6b083") + arch(8, 102, 9, 9, DARK) +
    block(0, 0, 148, 26, "#c99e70") + battlements(0, 26, 148, 17, "#c99e70", 6) + ([[-56, 40], [56, 38]] as const).map(([x, h]) => block(x, 0, 26, h, "#d6b083") + battlements(x, h, 28, 5, "#d6b083", 6)).join("") + block(0, 0, 32, 38, "#e0bd92") + arch(0, 0, 17, 29, DARK) + battlements(0, 38, 34, 6, "#e0bd92", 5) + flag(8, 114, "#ff7b3e", 16),
  // Chennai
  kapaleeshwarar: () => gopuram(0, 0, 96, 168, 7, ["#3aa6a0", "#e8637a", "#f0b429", "#5b8fd6", "#e88a4a"]),
  chennaiCentral: () => {
    const c = "#b8402f";
    return (
      block(0, 0, 148, 46, c) + row(0, 12, 12, (x) => awin(x, 5, 7, 15) + awin(x, 26, 7, 14)) + box(0, 22, 150, 2, WHITE) + box(0, 46, 150, 4, WHITE) + row(0, 2, 118, (x) => block(x, 0, 28, 58, "#c9523c") + awin(x, 28, 10, 20) + box(x, 58, 31, 3, WHITE) + tri(x, 61, 28, 18, "#7d2b26")) +
      block(0, 0, 32, 110, "#c9523c") + box(0, 56, 35, 3, WHITE) + box(0, 84, 35, 3, WHITE) + arch(0, 0, 16, 28, DARK) + awin(0, 60, 12, 19) + circle(0, 98, 9, WHITE) + stroke("M0 98V104M0 98H4", DARK, 1.4) + box(0, 110, 36, 4, WHITE) + row(0, 2, 28, (x) => tri(x, 114, 7, 14, "#7d2b26")) + tri(0, 114, 24, 34, "#7d2b26") + finial(0, 146, 10)
    );
  },
  marinaLight: () =>
    path("M-76 0Q0 12 76 0Z", "#f4d9a5") + block(0, 4, 52, 16, WHITE) + wins(0, 9, 5, 1, 9, 9, 5, 6) + path("M-12 20L-9 128H9L12 20Z", "#e0503f") + [36, 68, 100].map((y) => taper(0, y, 23 - y * 0.04, 22.4 - y * 0.04, 14, WHITE)).join("") + path("M4 20L3 128H9L12 20Z", "", 'class="ds-s"') + box(0, 128, 28, 5, WHITE) + win(0, 133, 16, 11) + box(0, 144, 22, 4, "#e0503f") + finial(0, 148, 12) +
    g("ds-beam", path("M0 138l-120 20v-34z", "#ffe9a8", 'opacity=".5"') + path("M0 138l120 20v-34z", "#ffe9a8", 'opacity=".5"')) + palm(-54, 50, -8) + palm(52, 58, 8),
  // Kolkata
  howrahBridge: () => {
    const c = "#8f9bb8";
    return (
      stroke("M-150 34L-62 118L0 78L62 118L150 34", c, 4.5) + stroke("M-150 34H150", c, 3) + stroke("M-128 34V55L-106 34V76L-84 34V97L-62 34V118M-62 118L-42 34V105L-21 34V92L0 34V78M128 34V55L106 34V76L84 34V97L62 34V118M62 118L42 34V105L21 34V92L0 34", c, 1.7) +
      row(0, 2, 124, (x) => taper(x, 0, 20, 7, 118, "#7886a8") + lattice(x, 8, 9, 96, 6, "#c5cde0", 1)) + box(0, 26, 310, 5, "#66739a") + g("ds-cars", row(0, 7, 42, (x) => box(x, 31, 13, 6, GOLD, 2) + win(x + 2, 33, 4, 2.6)))
    );
  },
  victoriaMemorial: () =>
    box(0, 0, 150, 6, "#ded6e6") + block(0, 6, 140, 40, WHITE) + row(0, 2, 90, (x) => row(x, 4, 9, (a) => awin(a, 12, 5.4, 20))) + box(0, 46, 144, 4, "#e7e0ee") + row(0, 2, 124, (x) => block(x, 6, 24, 54, "#f4eef6") + awin(x, 16, 10, 24) + chhatri(x, 60, 20, WHITE)) +
    block(0, 6, 52, 58, WHITE) + arch(0, 6, 26, 44, "#d8cfe2") + awin(0, 6, 17, 34) + box(0, 64, 56, 4, "#e7e0ee") + row(0, 2, 44, (x) => chhatri(x, 68, 12, WHITE)) + block(0, 68, 36, 18, "#f4eef6") + row(0, 5, 7, (x) => awin(x, 71, 3.6, 11)) + dome(0, 86, 46, 38, WHITE, "") + path("M-4 122L0 140L4 122Z", "#4b5172") + stroke("M-6 131L0 134L7 137", "#4b5172", 1.6),
  dakshineswar: () => {
    const c = "#fbefd9";
    const r = "#c9523c";
    const spire = (x: number, y: number, w: number, h: number) => block(x, y, w, h * 0.38, c) + awin(x, y + 1, w * 0.4, h * 0.3) + shikhara(x, y + h * 0.38, w * 0.9, h * 0.6, c, "", "#c9523c66");
    return (
      box(0, 0, 124, 7, r) + block(0, 7, 104, 34, c) + row(0, 7, 13.6, (x) => awin(x, 9, 7.5, 24)) + path("M-58 41Q0 56 58 41V45Q0 61 -58 45Z", r) + row(0, 2, 82, (x) => spire(x, 44, 17, 42)) + block(0, 48, 64, 22, c) + row(0, 4, 14, (x) => awin(x, 50, 7, 15)) + path("M-36 70Q0 82 36 70V74Q0 87 -36 74Z", r) +
      row(0, 2, 48, (x) => spire(x, 74, 15, 38)) + spire(0, 78, 27, 84)
    );
  },
  // Goa
  bomJesus: () => {
    const c = "#b9694c";
    return (
      block(18, 0, 104, 48, "#c67a5b") + tri(18, 48, 108, 16, "#8d4636") + row(40, 4, 15, (x) => awin(x, 14, 7, 18)) + block(-28, 0, 64, 92, c) + [28, 56, 82].map((y) => box(-28, y, 67, 3, "#e8b592")).join("") + row(-28, 4, 18, (x) => box(x, 0, 4, 90, "#d99775")) + arch(-28, 0, 14, 24, DARK) + row(-28, 2, 36, (x) => arch(x, 0, 9, 18, DARK)) + row(-28, 3, 18, (x) => awin(x, 34, 8, 17)) +
      row(-28, 3, 18, (x) => circle(x, 69, 5, "#ffd98a")) + path("M-52 92Q-50 104 -40 106Q-40 120 -28 122Q-16 120 -16 106Q-6 104 -4 92Z", c) + circle(-28, 106, 6, WHITE) + stroke("M-28 122V138M-33 132H-23", WHITE, 2.4)
    );
  },
  immaculateChurch: () => {
    const zig = [0, 9, 18].map((y, i) => stroke(`M${-66 + i * 9} ${y + 1}L${66 - i * 9} ${y + 9}M${66 - i * 9} ${y + 1}L${-66 + i * 9} ${y + 9}`, "#ffffff", 3)).join("");
    return (
      path("M-74 0L-44 30H44L74 0Z", "#c9d9ea") + zig + block(0, 28, 84, 56, WHITE) + box(0, 54, 87, 3, "#5b8fd6") + box(0, 82, 87, 3, "#5b8fd6") + arch(0, 28, 13, 22, "#3b5f9a") + row(0, 2, 44, (x) => awin(x, 32, 8, 16) + awin(x, 60, 8, 16)) + awin(0, 60, 9, 16) +
      row(0, 2, 64, (x) => block(x, 28, 21, 72, WHITE) + awin(x, 66, 8, 16) + box(x, 98, 23, 3, "#5b8fd6") + tri(x, 101, 21, 20, "#5b8fd6")) + path("M-22 85Q-20 98 -11 99V112H11V99Q20 98 22 85Z", WHITE) + arch(0, 90, 10, 17, "#c9d9ea") + circle(0, 98, 4, GOLD) + stroke("M0 112V126M-5 121H5", "#5b8fd6", 2.4) + palm(-68, 66, -6) + palm(68, 74, 6)
    );
  },
  aguada: () =>
    path("M-76 0Q-70 24 -40 28H50Q72 22 76 0Z", "#9c7a5c") + block(0, 20, 122, 22, "#a8664c") + battlements(0, 42, 122, 12, "#a8664c", 6) + at(0, 40, lighthouse(0, 0, 32, 66, WHITE, "#f1e6d6", 4)) + palm(-60, 62, -10) + palm(58, 56, 10) + palm(70, 44, 8),
  // Ahmedabad
  sidiSaiyyed: () => {
    const c = "#e4b878";
    const branches = [-1, 1].map((s) => [22, 34, 46, 58].map((y, i) => `M0 ${y}Q${s * 10} ${y + 4} ${s * (24 - i * 3)} ${y + 16 - i}M${s * 9} ${y + 5}Q${s * 12} ${y + 14} ${s * 8} ${y + 18}`).join("")).join("");
    return (
      block(0, 0, 140, 78, c) + box(0, 78, 146, 5, SAND2) + battlements(0, 83, 146, 16, c, 6) + row(0, 2, 98, (x) => arch(x, 8, 34, 58, SAND2) + arch(x, 8, 26, 48, "#7a4a3a") + lattice(x, 12, 20, 32, 4, "#f4d9a5", 1.2)) +
      box(0, 4, 62, 72, SAND2) + path("M-28 8V42C-28 62 -14 70 0 70S28 62 28 42V8Z", "#7a4a3a") + stroke("M0 8V62", "#ffe3ad", 3.4) + stroke(branches, "#ffe3ad", 2) + [-1, 1].map((s) => circle(s * 22, 50, 4, "#ffe3ad") + circle(s * 23, 28, 3.6, "#ffe3ad") + circle(s * 15, 60, 3.4, "#ffe3ad") + circle(s * 23, 16, 3, "#ffe3ad")).join("") + circle(0, 64, 4, "#ffe3ad") + row(0, 2, 146, (x) => minaret(x, 0, 11, 100, c, SAND2))
    );
  },
  jamaMasjid: () =>
    block(0, 0, 144, 44, SAND) + row(0, 2, 96, (x) => row(x, 3, 15, (a) => arch(a, 0, 10, 32, DARK))) + battlements(0, 44, 144, 18, SAND2, 5) + block(0, 0, 60, 66, "#f4d09c") + arch(0, 0, 28, 52, SAND2) + arch(0, 0, 21, 44, DARK) + row(0, 2, 44, (x) => taper(x, 0, 14, 11, 76, SAND2) + [20, 44, 66].map((y) => box(x, y, 15, 3, SAND)).join("") + dome(x, 76, 11, 13, SAND)) +
    row(0, 2, 94, (x) => hemi(x, 49, 36, 20, SAND) + finial(x, 69, 7)) + hemi(0, 66, 40, 24, "#f4d09c") + finial(0, 90, 9),
  atalBridge: () =>
    row(0, 3, 84, (x) => taper(x, 0, 12, 7, 24, "#c5cbe0")) + path("M-124 24Q0 38 124 24V30Q0 45 -124 30Z", "#e8ebf6") +
    Array.from({ length: 13 }, (_, i) => { const x = -108 + i * 18; const c = ["#ff5b6e", "#ff9a3d", "#ffd23d", "#4fc38a", "#3da5e0", "#7a6cf0"][i % 6]; const b = 32 + 6 * (1 - (x / 124) ** 2); return path(`M${x - 9} ${b}L${x + 2} ${b + 46 - Math.abs(i - 6) * 3.4}L${x + 9} ${b}Z`, c, 'opacity=".92"') + stroke(`M${x - 9} ${b}L${x + 2} ${b + 46 - Math.abs(i - 6) * 3.4}L${x + 9} ${b}`, "#ffffff", 1.4); }).join(""),
  // Pune
  shaniwarWada: () =>
    block(0, 0, 148, 44, "#a98a78") + battlements(0, 44, 148, 18, "#a98a78", 6) + row(0, 2, 128, (x) => block(x, 0, 24, 54, "#b89a86") + battlements(x, 54, 26, 5, "#b89a86", 6)) + row(0, 2, 52, (x) => path(`M${x - 17} 0V56Q${x} 68 ${x + 17} 56V0Z`, "#c4a893") + path(`M${x + 5} 0V61L${x + 17} 56V0Z`, "", 'class="ds-s"')) + block(0, 0, 32, 58, "#d1b7a2") + arch(0, 0, 23, 44, "#6b3f2e") + row(0, 3, 6, (x) => row(0, 4, 0, (_, i) => circle(x, 7 + i * 7, 1.1, GOLD))) +
    block(0, 60, 84, 22, "#8a5a40") + row(0, 7, 11.4, (x) => awin(x, 62, 7.5, 16)) + box(0, 82, 92, 5, "#6b3f2e") + flag(0, 87, "#ff7b1b", 30),
  agaKhan: () => {
    const c = "#f7ead0";
    return (
      block(0, 0, 146, 34, c) + row(0, 11, 13, (x) => awin(x, 3, 9, 25)) + box(0, 34, 150, 4, "#c9523c") + block(0, 38, 130, 24, c) + row(0, 9, 13.6, (x) => awin(x, 40, 8, 18)) + tri(0, 62, 136, 14, "#c9523c") + row(0, 2, 112, (x) => block(x, 0, 24, 72, "#fdf5e2") + awin(x, 44, 11, 20) + awin(x, 6, 11, 22) + tri(x, 72, 30, 20, "#c9523c")) +
      block(0, 0, 36, 76, "#fdf5e2") + arch(0, 0, 18, 28, "#d8c5a8") + awin(0, 42, 18, 26) + tri(0, 76, 44, 24, "#c9523c") + finial(0, 98, 10)
    );
  },
  sinhagad: () =>
    path("M-90 0L-52 50L-44 62H-16L-4 74H30L42 62L56 58L90 0Z", "#6f9a68") + path("M10 0L18 74H30L42 62L56 58L90 0Z", "", 'class="ds-s"') + stroke("M-52 50L-60 20M-30 62L-36 30M4 74L-4 40M36 68L44 30", "#00000018", 2) + block(-28, 62, 34, 12, "#8d7a72") + battlements(-28, 74, 34, 6, "#8d7a72", 5) + block(14, 74, 34, 14, "#8d7a72") + battlements(14, 88, 34, 6, "#8d7a72", 5) + arch(14, 74, 11, 12, DARK) + flag(14, 92, "#ff7b1b", 26) + stroke("M-70 4Q-40 14 -50 26T-20 44T8 72", "#e8d2a8", 2.4) + pine(-60, 24) + pine(62, 28) + pine(48, 20),
  // Kochi
  fishingNets: () => {
    const net = (x: number, s: number) => at(x, 0, stroke("M34 0L6 62M44 0L6 62M6 62L-62 92M6 62L58 34", "#7a5238", 3) + stroke("M-62 92L-92 40M-62 92L-26 34M-62 92L-74 46M-62 92L-46 42", "#7a5238", 1.6) + path("M-92 40Q-60 6 -26 34L-46 42L-74 46Z", "#ffffff", 'opacity=".45"') + stroke("M-92 40Q-60 6 -26 34M-84 36Q-58 16 -34 36M-74 46Q-66 24 -62 20M-46 42Q-52 24 -58 20M-92 40L-46 42M-26 34L-74 46", "#fdf8f0", 1) + circle(56, 30, 4, STONE) + circle(50, 27, 3.4, STONE) + box(38, 0, 26, 5, "#8a6248"), s);
    return g("ds-dip", net(-2, 1.1)) + at(52, 0, net(0, 0.62));
  },
  stFrancis: () =>
    block(22, 0, 92, 44, "#f2dfae") + path("M-28 44L-14 66H64L72 44Z", "#b4553f") + row(30, 4, 17, (x) => awin(x, 10, 8, 22)) + block(-24, 0, 66, 62, "#fbeec6") + path("M-57 62Q-54 74 -42 76Q-38 92 -24 94Q-10 92 -6 76Q6 74 9 62Z", "#fbeec6") + path("M-24 94Q-10 92 -6 76Q6 74 9 62H-6Q-14 80 -24 94Z", "", 'class="ds-s"') +
    arch(-24, 0, 18, 30, "#7a4a3a") + row(-24, 2, 40, (x) => awin(x, 14, 9, 20)) + awin(-24, 42, 11, 19) + circle(-24, 74, 5, WHITE) + row(-24, 2, 64, (x) => taper(x, 0, 8, 7, 66, WHITE) + tri(x, 66, 8, 13, WHITE)) + stroke("M-24 94V108M-29 103H-19", "#7a4a3a", 2.4),
  houseboat: () =>
    g("ds-bob", path("M-76 22Q-66 2 -40 2H46Q68 4 80 26Q56 14 40 14H-44Q-62 14 -76 22Z", "#6b4030") + block(-2, 14, 92, 22, "#c99a5c") + row(-2, 6, 14.5, (x) => awin(x, 17, 9, 16)) + path("M-54 34C-52 66 -26 62 -14 62C-6 74 22 72 26 58C42 58 50 48 50 34Z", "#b98246") + path("M10 34Q24 50 10 68C20 68 24 62 26 58C42 58 50 48 50 34Z", "", 'class="ds-s"') + stroke("M-46 42H48M-40 50H42M-30 57H30", "#8a5a2c", 1.2) + awin(-32, 36, 14, 16)) + stroke("M-86 -4H-50M-20 -6H30M56 -4H92", "#ffffff99", 1.6),
  // Jaipur
  hawaMahal: () => {
    const w = [140, 140, 104, 72, 40];
    let y = 0;
    let out = "";
    w.forEach((ww, i) => {
      const h = [26, 24, 24, 22, 20][i];
      const k = Math.round(ww / 13);
      out += block(0, y, ww, h, i % 2 ? "#f29a84" : PINK) + row(0, k, ww / k, (x, j) => box(x, y, ww / k - 2.4, h * 0.82, j % 2 ? "#f7ae99" : "#e67e69", 2) + awin(x, y + 4, 5, h * 0.52)) + box(0, y + h - 3, ww + 3, 2.6, "#fff1e4") + (i ? "" : arch(0, 0, 13, 21, DARK));
      y += h;
      const next = w[i + 1] ?? 0;
      if (next < ww) out += row(0, k, ww / k, (x) => (Math.abs(x) > next / 2 - 3 || !next ? dome(x, y - 0.5, 10, 11, "#f7ae99", "#fff1e4") : ""));
    });
    return out;
  },
  amberFort: () => {
    const c = "#f0c884";
    return (
      path("M-88 0Q-70 30 -40 36H50Q76 26 88 0Z", "#a98d6c") + path("M-88 0Q-70 22 -40 24H50Q76 18 88 0Z", "#8fa66c") + block(0, 28, 142, 30, c) + battlements(0, 58, 142, 18, c, 5) + row(0, 11, 12.4, (x) => awin(x, 38, 6, 12)) + row(0, 2, 128, (x) => block(x, 20, 21, 50, "#e6b56c") + chhatri(x, 70, 17, c)) +
      block(-8, 58, 82, 22, "#f6d79c") + row(-8, 6, 13, (x) => awin(x, 61, 8, 14)) + box(-8, 80, 86, 3, SAND2) + row(-8, 2, 66, (x) => chhatri(x, 83, 14, c)) + block(-8, 83, 34, 14, c) + dome(-8, 97, 26, 18, "#f6d79c") + arch(34, 28, 15, 25, DARK) + stroke("M34 28Q20 16 -20 14T-60 2", "#f3dfbd", 3)
    );
  },
  jalMahal: () =>
    block(0, 0, 136, 40, "#e8b06a") + row(0, 10, 13, (x) => awin(x, 6, 7.5, 13) + awin(x, 24, 7.5, 12)) + box(0, 40, 142, 4, "#f7d59c") + row(0, 2, 116, (x) => block(x, 0, 21, 46, "#f0be7c") + awin(x, 22, 9, 16) + chhatri(x, 46, 20, "#f0be7c", "#d98a4e")) + block(0, 44, 46, 12, "#f0be7c") + row(0, 3, 14, (x) => awin(x, 45, 8, 9)) + path("M-27 56Q0 84 27 56Z", "#d98a4e") + row(0, 3, 12, (x) => finial(x, 66, 7)) + at(0, 44, row(0, 2, 62, (x) => tree(x, 20, "#5a9a5e"))),
  // Lucknow
  rumiDarwaza: () => {
    const c = "#f2dcae";
    return (
      block(0, 0, 142, 46, c) + row(0, 2, 108, (x) => arch(x, 0, 17, 32, DARK) + battlements(x, 46, 34, 5, c, 5)) + path("M-46 0V70Q-44 112 0 118Q44 112 46 70V0Z", "#e6c68c") + path("M-36 0V66Q-34 100 0 106Q34 100 36 66V0Z", "#f9ebc8") + stroke(Array.from({ length: 9 }, (_, i) => { const a = (Math.PI * (i + 0.5)) / 9; return `M${-Math.cos(a) * 22} ${62 + Math.sin(a) * 24}L${-Math.cos(a) * 35} ${64 + Math.sin(a) * 40}`; }).join(""), "#cfa46a", 2.2) +
      path("M-23 0V58Q-22 82 0 88Q22 82 23 58V0Z", "#cfa46a") + arch(0, 0, 32, 64, DARK) + Array.from({ length: 9 }, (_, i) => { const a = (Math.PI * (i + 0.5)) / 9; return circle(-Math.cos(a) * 49, 70 + Math.sin(a) * 50, 3, WHITE); }).join("") + row(0, 2, 98, (x) => minaret(x, 0, 11, 82, c, "#e6c68c")) + chhatri(0, 118, 20, c)
    );
  },
  baraImambara: () =>
    block(0, 0, 148, 40, "#ecd2a0") + row(0, 9, 15.6, (x) => arch(x, 0, 10, 26, DARK) + awin(x, 29, 6, 8)) + box(0, 40, 150, 3, SAND2) + block(0, 43, 118, 16, "#f4dfb6") + row(0, 13, 8.6, (x) => awin(x, 45, 5, 10)) + battlements(0, 59, 118, 17, "#ecd2a0", 6) + row(0, 2, 134, (x) => minaret(x, 0, 12, 70, "#f4dfb6", SAND2)) + row(0, 4, 32, (x) => chhatri(x, 62, 11, "#f4dfb6", SAND2)) + taper(0, 0, 60, 46, 6, "#f4dfb6"),
  clockTowerLucknow: () => {
    const c = "#b8563f";
    return block(0, 0, 40, 14, STONE) + block(0, 14, 30, 92, c) + row(0, 2, 28, (x) => box(x, 14, 4, 92, CREAM)) + [38, 62, 86].map((y) => box(0, y, 34, 3, CREAM)).join("") + arch(0, 14, 13, 20, DARK) + awin(0, 43, 11, 16) + awin(0, 67, 11, 16) + block(0, 106, 34, 26, "#c9674c") + circle(0, 119, 10.5, WHITE) + stroke("M0 119V126M0 119L5 116", DARK, 1.6) + box(0, 132, 39, 4, CREAM) + row(0, 3, 11, (x) => box(x, 136, 3, 12, CREAM)) + box(0, 148, 34, 3, CREAM) + dome(0, 151, 28, 22, "#d8a13c") + row(0, 2, 36, (x) => dome(x, 136, 7, 11, CREAM));
  },
  // Amritsar
  goldenTemple: () =>
    box(0, 0, 150, 4, WHITE) + row(0, 12, 12.6, (x) => win(x, 4, 2.4, 6)) + block(0, 4, 88, 24, WHITE) + row(0, 7, 12, (x) => awin(x, 6, 7, 17)) + block(0, 28, 88, 26, GOLD) + row(0, 7, 12, (x) => awin(x, 31, 7, 16)) + box(0, 52, 94, 4, "#d99a1c") + block(0, 56, 70, 13, GOLD) + row(0, 9, 7.4, (x) => awin(x, 57, 4, 9)) +
    row(0, 2, 82, (x) => chhatri(x, 56, 16, GOLD, "#ffcb47")) + row(0, 2, 58, (x) => chhatri(x, 69, 12, GOLD, "#ffcb47")) + block(0, 69, 38, 8, "#d99a1c") + dome(0, 77, 42, 32, "#ffcb47") + row(0, 5, 7, (x) => stroke(`M${x} 78Q${x * 1.3} 92 ${x * 0.3} 104`, "#d99a1c", 1.2)),
  jallianwala: () => {
    const c = "#c9674c";
    return taper(0, 0, 86, 70, 10, STONE) + path("M-19 10C-25 60 -14 110 0 138C14 110 25 60 19 10Z", c) + path("M0 10V138C14 110 25 60 19 10Z", "", 'class="ds-s"') + path("M-9 16C-12 60 -7 96 0 116C7 96 12 60 9 16Z", "#e08a68") + [34, 54, 74].map((y) => win(0, y, 6, 10)).join("") + row(0, 2, 66, (x) => path(`M${x - 8} 10C${x - 11} 30 ${x - 6} 48 ${x} 58C${x + 6} 48 ${x + 11} 30 ${x + 8} 10Z`, "#e08a68")) + tree(-62, 34) + tree(62, 38);
  },
  gobindgarh: () =>
    block(0, 0, 146, 38, "#c46f4c") + battlements(0, 38, 146, 17, "#c46f4c", 7) + row(0, 2, 124, (x) => block(x, 0, 32, 48, "#d18460") + battlements(x, 48, 34, 5, "#d18460", 7) + win(x, 24, 5, 9)) + row(0, 2, 44, (x) => block(x, 0, 18, 62, "#d18460") + battlements(x, 62, 20, 4, "#d18460", 6) + awin(x, 38, 7, 13)) + block(0, 0, 30, 54, "#e0a07c") + arch(0, 0, 21, 40, DARK) + block(0, 54, 34, 14, "#f4dfb6") + row(0, 3, 9.6, (x) => awin(x, 56, 6, 10)) + dome(0, 68, 24, 18, WHITE) + flag(-62, 54, "#ff9933", 26),
  // Srinagar
  dalLake: () =>
    block(0, 6, 126, 28, "#a8693f") + row(0, 9, 13.4, (x) => awin(x, 10, 8, 18)) + box(0, 34, 136, 4, "#7a452a") + path("M-60 38L-52 52H52L60 38Z", "#8d5432") + path("M-74 8Q-68 -2 -56 -2H56Q68 -2 74 8Z", "#7a452a") + row(0, 7, 18, (x) => circle(x, 40, 2.6, "#ff7ba5")) + boat(-44, -14, 1.15, "#b8693f", "#ff9f43") + boat(46, -18, 1.3, "#8a4b32", "#e8637a"),
  hazratbal: () =>
    box(0, 0, 140, 6, "#ded6e6") + block(0, 6, 116, 34, WHITE) + row(0, 9, 12.4, (x) => awin(x, 8, 8, 24)) + box(0, 40, 120, 4, "#e7e0ee") + block(0, 44, 52, 16, WHITE) + row(0, 5, 9.6, (x) => awin(x, 46, 5.6, 11)) + dome(0, 60, 58, 46, "#f4eef6") + minaret(56, 0, 14, 124, WHITE, "#e7e0ee", 4) + block(0, 6, 32, 42, "#fffdf8") + arch(0, 6, 18, 33, "#a9c4c0"),
  shankaracharya: () =>
    path("M-90 0C-60 24 -40 74 -14 80H16C42 72 62 26 90 0Z", "#5d8f6c") + path("M10 0Q20 50 8 80H16C42 72 62 26 90 0Z", "", 'class="ds-s"') + [[-50, 16], [-32, 36], [44, 24], [28, 48], [62, 6]].map(([x, y]) => at(x, y, pine(0, 22))).join("") + block(0, 78, 46, 11, STONE) + stroke("M0 80L-10 60L2 44L-14 26L-4 8", "#e8dcc8", 2.2) + block(0, 89, 32, 16, "#cbb6a2") + arch(0, 89, 9, 13, DARK) + path("M-17 105C-15 128 -8 136 0 138C8 136 15 128 17 105Z", "#cbb6a2") + path("M4 105Q8 126 0 138C8 136 15 128 17 105Z", "", 'class="ds-s"') + finial(0, 137, 14),
  // Leh
  lehPalace: () => {
    const c = "#d8b088";
    return path("M-92 0Q-66 34 -46 38H52Q74 30 92 0Z", "#a07f66") + [[0, 26, 128, 24], [4, 50, 112, 20], [8, 70, 92, 18], [12, 88, 68, 16], [16, 104, 42, 14]].map(([x, y, w, h]) => taper(x, y, w, w - 4, h, c) + box(x, y + h - 3, w - 2, 3, "#8d4636") + row(x, Math.round(w / 12), 11.4, (a) => win(a, y + 6, 5, 7))).join("") + stroke("M16 118L70 96M16 118L-40 88", "#ffffff99", 0.8) + [[30, 111, "#3da5e0"], [42, 106, "#ffffff"], [54, 101, "#e0444f"], [0, 109, "#4fc38a"], [-14, 101, "#ffd23d"], [-28, 94, "#3da5e0"]].map(([x, y, f]) => box(Number(x), Number(y) - 4, 6, 6, String(f))).join("");
  },
  shantiStupa: () =>
    taper(0, 0, 146, 128, 12, "#ded6e6") + block(0, 12, 112, 14, WHITE) + row(0, 9, 12, (x) => box(x, 14, 7, 8, "#e8a13c")) + block(0, 26, 84, 12, "#f4eef6") + box(0, 36, 88, 3, "#3d7fb8") + path("M-34 39C-40 78 -22 92 0 92S40 78 34 39Z", WHITE) + path("M8 39Q18 74 0 92C22 92 40 78 34 39Z", "", 'class="ds-s"') + arch(0, 39, 24, 34, GOLD) + at(0, 41, buddha(0, 0, 0.24, "#d98a1c")) + block(0, 92, 20, 9, GOLD) + Array.from({ length: 7 }, (_, i) => box(0, 101 + i * 5, 15 - i * 1.7, 3.6, GOLD)).join("") + finial(0, 135, 13),
  thiksey: () =>
    path("M-92 0L-58 34L-30 58L0 84H34L60 44L92 0Z", "#b08c6c") + path("M20 0L34 84L60 44L92 0Z", "", 'class="ds-s"') + ([[-64, 14, 24], [-40, 16, 26], [-14, 14, 26], [14, 16, 24], [42, 14, 26], [66, 12, 22], [-46, 36, 24], [-20, 38, 26], [8, 38, 26], [36, 36, 24], [-20, 60, 26], [8, 62, 28]] as const).map(([x, y, w]) => taper(x, y, w, w - 3, 19, WHITE) + box(x, y + 17, w - 1, 3, "#8d4636") + row(x, 3, 7, (a) => win(a, y + 6, 3.6, 6))).join("") + taper(12, 84, 48, 44, 26, "#b8402f") + box(12, 108, 48, 4, GOLD) + row(12, 4, 11, (x) => win(x, 91, 5, 9)) + taper(-18, 80, 22, 19, 18, GOLD) + row(12, 2, 36, (x) => finial(x, 112, 10)),
  // Bagdogra: Darjeeling and the hills
  toyTrain: () => {
    const wheel = (x: number, r: number) => circle(x, r, r, "#2a2440") + circle(x, r, r * 0.45, "#e0503f");
    const coach = (x: number) => block(x, 8, 42, 26, "#3d6fb8") + box(x, 16, 42, 2.4, "#ffe3ad") + row(x, 4, 9.6, (a) => win(a, 20, 6.4, 9)) + box(x, 34, 46, 3.6, "#e8ebf6") + wheel(x - 12, 4.5) + wheel(x + 12, 4.5);
    return path("M-120 0Q-40 8 120 0Z", "#4f9d69") + stroke("M-120 2H120", "#8a7568", 2.6) + g("ds-train", at(0, 2, coach(46) + coach(92) + block(4, 8, 24, 30, "#2f5fa8") + win(4, 22, 12, 9) + box(4, 38, 30, 3.6, "#e8ebf6") + box(-22, 10, 38, 17, "#3d6fb8", 6) + box(-30, 27, 7, 13, "#2a2440") + box(-30, 39, 10, 3, GOLD) + hemi(-16, 27, 9, 7, GOLD) + win(-42, 16, 4, 6) + tri(-42, 1, 12, 9, "#e0503f") + wheel(-30, 5.5) + wheel(-16, 5.5) + wheel(4, 6.5) + g("ds-smoke", circle(-28, 50, 6, "#ffffffd9") + circle(-20, 60, 8, "#ffffffb8") + circle(-8, 70, 10, "#ffffff8c")), 1.15));
  },
  peacePagoda: () =>
    taper(0, 0, 120, 108, 9, "#ded6e6") + block(0, 9, 92, 13, WHITE) + block(0, 22, 72, 10, "#f4eef6") + path("M-31 32C-37 68 -20 82 0 82S37 68 31 32Z", WHITE) + path("M8 32Q18 66 0 82C20 82 37 68 31 32Z", "", 'class="ds-s"') + arch(0, 32, 22, 32, "#c98a2c") + at(0, 34, buddha(0, 0, 0.22, GOLD)) + block(0, 82, 17, 8, GOLD) + Array.from({ length: 6 }, (_, i) => box(0, 90 + i * 5, 14 - i * 1.8, 3.4, GOLD)).join("") + finial(0, 119, 12) + pine(-64, 60) + pine(64, 66) + pine(76, 48),
  coronationBridge: () =>
    path("M-96 0V54Q-80 60 -70 40L-60 0Z", "#4f8a62") + path("M96 0V54Q80 60 70 40L60 0Z", "#3f7a56") + stroke("M-66 8Q0 96 66 8", "#d9a873", 7) + stroke(Array.from({ length: 11 }, (_, i) => { const x = -60 + i * 12; return `M${x} ${10 + 43 * (1 - (x / 66) ** 2)}V56`; }).join(""), "#d9a873", 2.6) + box(0, 54, 184, 6, "#f3dfbd") + box(0, 60, 184, 2, "#b98a5c") + row(0, 2, 150, (x) => block(x, 54, 13, 24, "#f7ead0") + tri(x, 78, 17, 9, "#e0503f")) + pine(-84, 84) + pine(84, 90),
  // Guwahati
  kamakhya: () => {
    const r = "#b8563f";
    const dm = (x: number, y: number, w: number, h: number) => path(`M${x - w / 2} ${y}C${x - w * 0.56} ${y + h * 0.6} ${x - w * 0.24} ${y + h * 0.9} ${x} ${y + h}C${x + w * 0.24} ${y + h * 0.9} ${x + w * 0.56} ${y + h * 0.6} ${x + w / 2} ${y}Z`, "#d9826a") + path(`M${x + w * 0.1} ${y}Q${x + w * 0.28} ${y + h * 0.6} ${x} ${y + h}C${x + w * 0.24} ${y + h * 0.9} ${x + w * 0.56} ${y + h * 0.6} ${x + w / 2} ${y}Z`, "", 'class="ds-s"') + stroke(`M${x - w * 0.25} ${y}Q${x - w * 0.26} ${y + h * 0.6} ${x} ${y + h}M${x} ${y}V${y + h}M${x - w * 0.46} ${y + h * 0.4}H${x + w * 0.46}`, "#00000022", 1.2) + finial(x, y + h, 14);
    return path("M-90 0Q0 22 90 0Z", "#5d9a6c") + block(28, 6, 88, 30, "#ecd2a0") + path("M-18 36Q28 60 76 36Z", r) + row(28, 5, 16, (x) => awin(x, 9, 8, 19)) + block(-34, 6, 58, 34, "#ecd2a0") + row(-34, 3, 17, (x) => arch(x, 8, 9, 23, r)) + box(-34, 40, 62, 4, r) + dm(-34, 44, 54, 66) + dm(28, 50, 20, 24) + dm(58, 42, 15, 19) + flag(-34, 122, "#e0444f", 18);
  },
  saraighat: () =>
    row(0, 4, 62, (x) => taper(x, 0, 14, 9, 30, "#b9bdd2")) + box(0, 30, 270, 5, "#7886a8") + box(0, 50, 270, 4, "#66739a") + stroke(Array.from({ length: 15 }, (_, i) => `M${-135 + i * 18} 34L${-126 + i * 18} 72L${-117 + i * 18} 34`).join("") + "M-126 72H126L135 34M-126 72L-135 34", "#66739a", 2.4) + g("ds-cars", row(0, 6, 30, (x) => box(x, 35, 27, 9, "#e0503f", 2) + row(x, 3, 8, (a) => win(a, 38, 5, 3.6)))),
  rhino: () => {
    const c = "#8d8a9c";
    return path("M-90 0Q0 16 90 0Z", "#7fb069") + box(-24, 4, 13, 26, "#77748a") + box(30, 4, 13, 26, "#77748a") + path("M-46 34C-44 62 -20 68 6 66C34 66 52 58 50 32C50 22 40 18 20 18H-20C-36 18 -46 24 -46 34Z", c) + path("M14 18Q40 40 30 63C44 58 52 48 50 32C50 22 40 18 20 18Z", "", 'class="ds-s"') + stroke("M-20 64Q-28 40 -16 20M20 65Q12 42 22 19", "#6b6880", 2) + box(-34, 4, 14, 26, c, 3) + box(38, 4, 14, 26, c, 3) + path("M-38 56C-50 60 -60 52 -68 42C-80 40 -82 28 -74 25C-62 20 -48 24 -40 34Z", c) + path("M-76 38Q-80 50 -88 56Q-72 54 -68 42Z", "#f3e6cc") + path("M-48 56Q-50 68 -42 68Q-38 60 -40 55Z", c) + circle(-60, 42, 1.8, "#2a2440") + stroke("M50 40Q58 32 54 22", c, 2.4) + [-78, -56, 56, 66, 78].map((x) => stroke(`M${x} 2Q${x - 3} 16 ${x - 6} 22M${x} 2Q${x + 1} 18 ${x + 3} 26M${x} 2Q${x + 5} 14 ${x + 9} 18`, "#5d9a4c", 2)).join("");
  },
  // Thiruvananthapuram
  padmanabhaswamy: () => {
    const c = "#f3dcae";
    let out = block(0, 0, 122, 26, "#d8b888") + row(0, 7, 16, (x) => arch(x, 0, 9, 19, DARK)) + box(0, 26, 126, 3, "#b98a5c");
    for (let i = 0; i < 6; i++) { const w = 112 - i * 9; out += taper(0, 29 + i * 14, w, w - 7, 11, i % 2 ? "#ecd09a" : c) + box(0, 40 + i * 14, w - 4, 3, "#cfa46a") + row(0, 9 - i, w / (9.6 - i), (x) => awin(x, 30 + i * 14, 5, 8.6)); }
    return out + path("M-28 113C-34 128 -18 130 0 130S34 128 28 113Z", "#cfa46a") + row(0, 7, 8, (x) => finial(x, 128, 9));
  },
  kovalam: () => path("M-84 0Q-70 26 -36 30H34Q64 22 84 0Z", "#8a6f5e") + path("M-60 20Q-30 34 34 30Q10 22 -20 22Z", "#5d9a6c") + at(0, 28, lighthouse(0, 0, 32, 98, "#e0503f", WHITE, 8)) + palm(-52, 66, -10) + palm(50, 60, 12) + palm(66, 46, 8),
  napierMuseum: () => {
    const w = "#d9674c";
    const roof = (x: number, y: number, a: number, h: number) => path(`M${x - a / 2} ${y}L${x - a * 0.2} ${y + h}H${x + a * 0.2}L${x + a / 2} ${y}Z`, "#8a4632") + tri(x, y, a * 0.36, h * 0.86, "#a85a40") + tri(x, y + 1, a * 0.2, h * 0.5, GOLD);
    return block(0, 0, 144, 34, w) + [8, 17, 26].map((y) => box(0, y, 144, 3, "#f7d59c")).join("") + row(0, 9, 15.4, (x) => awin(x, 6, 8, 20)) + roof(0, 34, 154, 24) + row(0, 2, 82, (x) => block(x, 0, 28, 66, "#e67e5e") + [16, 34, 52].map((y) => box(x, y, 28, 3, "#f7d59c")).join("") + awin(x, 38, 11, 20) + roof(x, 66, 38, 26) + finial(x, 92, 9)) + block(0, 34, 38, 30, "#e67e5e") + row(0, 3, 11, (x) => awin(x, 40, 7, 18)) + roof(0, 64, 52, 32) + finial(0, 96, 10);
  },
  // Chandigarh
  openHand: () =>
    taper(0, 0, 96, 84, 7, "#c5bfcc") + taper(0, 7, 11, 7, 58, "#a7a1b2") + g("ds-hand", path("M-36 84C-50 92 -56 104 -50 108C-42 110 -36 100 -28 98L-26 122C-26 130 -16 130 -15 122L-13 104L-10 130C-9 138 1 138 1 130V104L6 128C8 135 17 133 16 126L12 102L22 116C28 122 35 116 31 109L20 84C14 66 -24 64 -36 84Z", "#e8ebf6") + path("M2 68C10 80 8 92 12 102L22 116C28 122 35 116 31 109L20 84C16 74 10 70 2 68Z", "", 'class="ds-s"') + path("M-30 84C-20 76 6 76 14 86C4 82 -18 82 -30 84Z", "#e0444f") + path("M-26 90Q-6 84 13 92Q-6 90 -26 90Z", "#4fc38a")),
  assemblyPalace: () => {
    const c = "#c9c0b8";
    return box(0, 0, 150, 4, "#aaa19c") + block(10, 4, 124, 56, c) + Array.from({ length: 4 }, (_, r) => row(14, 12, 9.6, (x) => box(x, 9 + r * 13, 7, 10, "#8d8490") + win(x, 10 + r * 13, 5, 6))).join("") + path("M-66 4V48H78V54C40 54 60 66 -76 72Q-68 54 -58 48V4Z", "#ded6cc") + row(4, 7, 19, (x) => box(x, 4, 4, 46, "#ded6cc")) + box(-28, 4, 20, 26, "#e0503f") + box(-28, 14, 20, 6, GOLD) + box(-28, 4, 9, 10, "#3d7fb8") + path("M22 62C20 78 28 88 24 106H54C50 88 58 78 56 62Z", "#d3cac0") + path("M42 62C44 78 40 88 44 106H54C50 88 58 78 56 62Z", "", 'class="ds-s"') + path("M24 106L54 114V106Z", "#aaa19c") + tri(-34, 70, 26, 30, "#d3cac0");
  },
  gandhiBhawan: () => {
    const petal = (s: number, k: number, c: string) => path(`M0 8C${s * 14 * k} 20 ${s * 50 * k} 22 ${s * 72 * k} ${62 * k + 8}C${s * 44 * k} ${52 * k} ${s * 14 * k} ${70 * k} 0 ${84 * k}Z`, c);
    return ellipse(0, 3, 90, 6, "#8cc6de") + petal(-1, 1, WHITE) + petal(1, 1, "#ddd6e6") + petal(-1, 0.62, "#f1ecf6") + petal(1, 0.62, "#cfc6dc") + row(0, 5, 12, (x) => win(x, 12, 5, 18 - Math.abs(x) * 0.3)) + stroke("M0 8V84", "#b9b0c8", 1.6) + stroke("M-60 0H-20M10 -2H60", "#ffffffaa", 1.4);
  },
  // Varanasi
  ghats: () => {
    const steps = Array.from({ length: 7 }, (_, i) => box(0, i * 5, 172 - i * 5, 5, i % 2 ? "#e6b98a" : "#d9a573")).join("");
    return steps + block(-52, 35, 38, 48, "#e8b06a") + wins(-52, 42, 3, 3, 11, 14, 5, 8) + battlements(-52, 83, 40, 6, "#e8b06a", 6) + block(-10, 35, 42, 62, "#d9826a") + row(-10, 3, 12.6, (x) => awin(x, 40, 8, 18) + awin(x, 68, 8, 16)) + row(-10, 2, 34, (x) => chhatri(x, 97, 12, "#d9826a", "#f0b88a")) + block(34, 35, 34, 38, "#f0c884") + wins(34, 41, 3, 2, 10, 15, 5, 9) + at(66, 35, shikhara(0, 0, 26, 66, "#e8a07c")) +
      [-66, -30, 12, 46].map((x) => path(`M${x - 11} 24Q${x} 38 ${x + 11} 24Z`, x % 4 ? "#ff9f43" : "#e8637a") + stroke(`M${x} 14V25`, "#7a5238", 1.4)).join("") + row(0, 9, 17, (x) => g("ds-flame", path(`M${x - 1.8} 11Q${x - 2.6} 14.5 ${x} 18Q${x + 2.6} 14.5 ${x + 1.8} 11Z`, "#ffb02e"))) + boat(-44, -14, 1.2) + boat(38, -18, 1.4, "#3d6fb8");
  },
  kashiVishwanath: () =>
    box(0, 0, 134, 6, "#c98a5c") + block(0, 6, 122, 28, "#d9826a") + row(0, 9, 13, (x) => awin(x, 8, 8, 19)) + box(0, 34, 126, 4, "#f0c884") + block(-36, 38, 34, 12, "#e8a07c") + at(-36, 50, shikhara(0, 0, 32, 68, "#e8c06a", "#ff7b3e")) + dome(14, 38, 40, 36, GOLD) + at(52, 38, shikhara(0, 0, 28, 96, GOLD, "#ff7b3e", "#a8701c66")) + row(-36, 2, 34, (x) => at(x, 38, shikhara(0, 0, 11, 32, "#e8c06a", ""))),
  dhamekStupa: () => {
    const c = "#c99a72";
    return path("M-86 0Q0 10 86 0Z", "#7fb069") + block(0, 3, 82, 44, "#b98a66") + row(0, 5, 17, (x) => box(x, 3, 3, 44, "#a87a58") + (x < 40 ? arch(x + 8.5, 18, 8, 18, "#8d6248") : "")) + box(0, 28, 84, 9, "#e0b890") + stroke(Array.from({ length: 11 }, (_, i) => `M${-41 + i * 7.6} 29L${-37 + i * 7.6} 36L${-33.4 + i * 7.6} 29`).join(""), "#a87a58", 1.2) + path("M-34 47V88C-32 102 -14 108 0 108S32 102 34 88V47Z", c) + path("M10 47V106C24 104 33 98 34 88V47Z", "", 'class="ds-s"') + stroke("M-34 58H34M-34 70H34M-34 82H34M-30 94H30", "#00000016", 1.6) + tree(-66, 48) + tree(66, 40);
  },
  // Udaipur
  cityPalace: () => {
    const c = "#f7e6c4";
    return block(0, 0, 150, 34, "#e8cfa0") + row(0, 12, 12.2, (x) => arch(x, 3, 7, 22, "#cfa873")) + block(0, 34, 144, 40, c) + row(0, 14, 10, (x) => awin(x, 38, 5.6, 12) + awin(x, 56, 5.6, 12)) + box(0, 74, 148, 3, "#d9b784") + ([[-64, 22, 34], [-22, 24, 44], [24, 24, 36], [64, 22, 28]] as const).map(([x, w, h]) => block(x, 34, w, 40 + h - 12, "#fdf1d6") + awin(x, 80, 9, h - 22) + box(x, 62 + h, w + 4, 3, "#d9b784") + chhatri(x, 65 + h, w * 0.72, c, "#e8b877")).join("") + block(1, 77, 22, 18, c) + chhatri(1, 95, 15, c, "#e8b877");
  },
  lakePalace: () =>
    path("M-76 0Q0 7 76 0Z", "#ded6e6") + block(0, 2, 140, 28, WHITE) + row(0, 12, 11.6, (x) => awin(x, 6, 7, 17)) + battlements(0, 30, 140, 20, "#f1ecf6", 4) + block(-20, 30, 50, 18, "#fffdf8") + row(-20, 4, 12, (x) => awin(x, 32, 7, 12)) + block(38, 30, 38, 12, "#fffdf8") + row(0, 2, 134, (x) => block(x, 2, 14, 34, WHITE) + chhatri(x, 36, 13, WHITE)) + row(-20, 2, 40, (x) => chhatri(x, 48, 12, WHITE)) + dome(-20, 48, 20, 17, "#f1ecf6") + row(38, 2, 28, (x) => chhatri(x, 42, 10, WHITE)) + at(16, 30, tree(0, 30)) + boat(-40, -16, 1.2, "#8a4b32", "#e8637a"),
  jagdishTemple: () =>
    taper(0, 0, 120, 84, 24, "#cbb6a2") + stroke("M-46 6H46M-44 12H44M-40 18H40", "#00000022", 1.6) + block(-26, 24, 52, 24, "#e6d2ba") + row(-26, 4, 13, (x) => box(x, 24, 4, 22, WHITE)) + box(-26, 46, 58, 3, "#b9a08c") + path("M-54 49L-44 60H-10L2 49Z", "#d9c4aa") + path("M-46 60L-38 70H-18L-8 60Z", "#e6d2ba") + finial(-28, 70, 9) + block(26, 24, 46, 22, "#e6d2ba") + arch(26, 24, 12, 18, DARK) + at(26, 46, shikhara(0, 0, 44, 104, "#e6d2ba", "#e0444f")) + row(26, 2, 40, (x) => at(x, 46, shikhara(0, 0, 13, 44, "#d9c4aa", ""))),
  // Port Blair
  cellularJail: () => {
    const c = "#e8a58c";
    const wing = (s: number) => path(`M${s * 12} 0L${s * 84} 0V34L${s * 12} 52Z`, s < 0 ? c : "#d18a74") + [6, 20, 34].map((y, r) => Array.from({ length: 8 }, (_, i) => awin(s * (20 + i * 8), y * (1 - i * 0.045), 4.6, 9 - i * 0.35)).join("") + stroke(`M${s * 12} ${y + 12}L${s * 84} ${(y + 12) * 0.68}`, "#ffffffaa", r === 2 ? 2.4 : 1.4)).join("");
    return wing(-1) + wing(1) + block(0, 0, 32, 74, "#f0b8a0") + [18, 36, 54].map((y) => box(0, y, 35, 3, WHITE)).join("") + row(0, 3, 9.6, (x) => awin(x, 22, 6, 11) + awin(x, 40, 6, 11) + awin(x, 58, 6, 11)) + arch(0, 0, 12, 16, DARK) + box(0, 74, 38, 4, WHITE) + block(0, 78, 21, 15, "#f0b8a0") + row(0, 3, 6, (x) => win(x, 81, 4, 8)) + tri(0, 93, 28, 17, "#a8402f") + palm(-78, 66, -8) + palm(78, 60, 8);
  },
  aberdeenClock: () => block(0, 0, 38, 10, "#c5bfcc") + block(0, 10, 25, 66, WHITE) + [32, 54].map((y) => box(0, y, 29, 3, "#3d7fb8")).join("") + arch(0, 10, 11, 17, "#3d7fb8") + awin(0, 37, 9, 14) + block(0, 76, 30, 26, "#f4eef6") + circle(0, 89, 9.5, "#fff") + stroke("M0 89m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M0 89V95M0 89L4 87", "#3b4a6a", 1.5) + box(0, 102, 34, 3.6, "#3d7fb8") + tri(0, 105, 30, 20, "#e0503f") + finial(0, 124, 10) + palm(-46, 74, -8) + palm(44, 84, 8) + palm(60, 60, 8),
  northBay: () => path("M-90 0Q-60 18 0 18T90 0Z", "#f4d9a5") + path("M-60 10Q-20 40 36 32Q66 24 76 6Z", "#4f9d69") + at(4, 22, lighthouse(0, 0, 26, 88, "#e0503f", WHITE, 7)) + palm(-56, 64, -12) + palm(-40, 78, -8) + palm(56, 70, 10) + palm(70, 52, 10),
  // Nagpur
  deekshabhoomi: () =>
    box(0, 0, 150, 5, "#ded6e6") + block(0, 5, 128, 20, WHITE) + row(0, 10, 12.4, (x) => box(x, 5, 3, 20, "#d3cad8") + win(x + 6, 8, 5, 12)) + box(0, 25, 134, 4, "#e7e0ee") + path("M-54 29C-54 78 -26 94 0 94S54 78 54 29Z", "#fffdf8") + path("M12 29Q30 72 0 94C26 94 54 78 54 29Z", "", 'class="ds-s"') + stroke("M-52 44H52M-45 60H45", "#d3cad8", 1.6) + block(0, 5, 34, 32, "#f4eef6") + arch(0, 5, 19, 28, "#c98a2c") + block(0, 94, 21, 9, WHITE) + Array.from({ length: 5 }, (_, i) => box(0, 103 + i * 5, 17 - i * 2.6, 3.4, GOLD)).join("") + finial(0, 127, 11) + row(0, 2, 140, (x) => block(x, 5, 7, 42, STONE) + box(x, 47, 11, 4, STONE) + hemi(x, 51, 10, 8, STONE)),
  zeroMile: () => {
    const horse = (x: number, s: number) => at(x, 9, path("M-15 14C-17 22 -6 24 4 23L10 34Q12 40 18 38L25 32Q24 29 18 30L14 18C13 12 10 12 9 0H5L4 11H-8L-9 0H-13L-12 11Q-15 11 -15 14Z", "#7d6a72") + stroke("M-15 19Q-22 16 -21 8", "#7d6a72", 2.4), s);
    return taper(0, 0, 130, 118, 9, "#d9a873") + taper(8, 9, 20, 13, 84, "#e6bd8d") + [30, 52, 72].map((y) => box(8, y, 21 - y * 0.07, 3, "#b98a5c")).join("") + tri(8, 93, 15, 13, "#e6bd8d") + horse(-42, 1) + horse(-16, 0.8) + at(50, 0, `<g transform="scale(-1 1)">${horse(0, 1)}</g>`) + tree(-68, 40) + tree(76, 44);
  },
  ramtek: () =>
    path("M-90 0Q-64 40 -36 44H40Q68 34 90 0Z", "#7a9a66") + path("M20 0Q50 24 40 44Q68 34 90 0Z", "", 'class="ds-s"') + block(0, 40, 96, 18, "#a98a78") + battlements(0, 58, 96, 13, "#a98a78", 5) + arch(0, 40, 13, 16, DARK) + at(-24, 58, shikhara(0, 0, 36, 74, WHITE, "#ff7b1b")) + at(24, 58, shikhara(0, 0, 28, 54, "#f4eef6", "#ff7b1b")) + at(2, 58, shikhara(0, 0, 18, 34, WHITE, "")) + stroke("M0 40Q-24 26 -10 14T-24 0", "#e8dcc8", 3) + tree(-58, 40) + tree(62, 36),
  // Indore
  rajwada: () => {
    const wood = "#7a452a";
    return block(0, 0, 146, 58, "#e0b890") + row(0, 2, 98, (x) => row(x, 4, 11, (a) => awin(a, 8, 6.6, 17) + awin(a, 34, 6.6, 16))) + box(0, 58, 150, 4, wood) + block(0, 0, 52, 46, "#c9a27c") + arch(0, 0, 21, 38, DARK) + [46, 64, 82, 98].map((y, i) => block(0, y, 54 - i * 3, i === 3 ? 12 : 16, "#a8693f") + row(0, 6 - (i > 1 ? 1 : 0), 8.6, (x) => awin(x, y + 2, 5.6, i === 3 ? 8 : 11)) + box(0, y + (i === 3 ? 11 : 15), 60 - i * 3, 3, wood)).join("") + row(0, 2, 136, (x) => block(x, 0, 16, 70, "#d9a873") + dome(x, 70, 17, 17, "#d9a873")) + row(0, 2, 42, (x) => chhatri(x, 112, 10, "#a8693f")) + chhatri(0, 112, 17, "#c9824c") + flag(0, 132, "#ff7b1b", 16);
  },
  gandhiHall: () =>
    block(0, 0, 146, 44, "#d9826a") + row(0, 11, 13, (x) => awin(x, 4, 8.6, 20) + awin(x, 28, 6, 11)) + box(0, 44, 150, 4, WHITE) + row(0, 2, 122, (x) => block(x, 0, 25, 58, "#e8a07c") + awin(x, 28, 10, 20) + box(x, 58, 28, 3, WHITE) + dome(x, 61, 23, 22, WHITE)) + block(0, 0, 34, 88, "#e8a07c") + arch(0, 0, 19, 30, DARK) + awin(0, 40, 12, 20) + box(0, 64, 38, 3, WHITE) + circle(0, 77, 8.6, WHITE) + stroke("M0 77V82M0 77H4", DARK, 1.4) + box(0, 88, 38, 4, WHITE) + row(0, 2, 32, (x) => dome(x, 92, 8, 12, WHITE)) + dome(0, 92, 27, 32, WHITE),
  lalBagh: () =>
    box(0, 0, 150, 5, "#d3cad8") + block(0, 5, 144, 52, "#fbf1dc") + row(0, 13, 10.6, (x) => win(x, 10, 5.6, 14) + win(x, 34, 5.6, 14)) + box(0, 28, 148, 3, "#d9b784") + box(0, 57, 150, 4, "#d9b784") + row(0, 22, 6.6, (x) => box(x, 61, 2.4, 5, "#fbf1dc")) + block(0, 5, 58, 60, "#fffaf0") + row(0, 6, 9.6, (x) => taper(x, 8, 4.4, 3.6, 46, "#e0c8a0")) + box(0, 54, 62, 5, "#d9b784") + tri(0, 65, 62, 17, "#fffaf0") + circle(0, 71, 4, GOLD) + row(0, 2, 130, (x) => block(x, 5, 20, 62, "#fffaf0") + win(x, 34, 8, 17) + win(x, 10, 8, 15) + hemi(x, 67, 21, 12, "#9fb0a8")) + tree(-88, 40) + tree(88, 40),
  // Bhubaneswar
  lingaraj: () => {
    const c = "#d99a72";
    const pyramid = (x: number, w: number, y: number, k: number) => Array.from({ length: k }, (_, i) => taper(x, y + i * 5, w - i * (w / (k + 2)), w - (i + 0.7) * (w / (k + 2)), 4.2, i % 2 ? "#c98a62" : c)).join("") + ellipse(x, y + k * 5 + 2, w * 0.12, 3.4, c) + finial(x, y + k * 5 + 4, 8);
    return box(0, 0, 146, 5, "#b9805c") + block(-52, 5, 32, 18, c) + pyramid(-52, 36, 23, 4) + block(-16, 5, 40, 26, c) + arch(-16, 5, 11, 19, DARK) + pyramid(-16, 46, 31, 6) + block(34, 5, 54, 24, c) + arch(34, 5, 13, 19, DARK) + at(34, 29, shikhara(0, 0, 54, 134, c, "#e0444f", "#8d5b4666")) + stroke("M12 60H56M14 82H54M17 102H51", "#8d5b4644", 1.4);
  },
  konark: () => {
    const c = "#c98a62";
    const l = "#f0c8a0";
    const spokes = (r1: number, r2: number, k: number, off = 0) => Array.from({ length: k }, (_, i) => { const a = ((i + off) * 2 * Math.PI) / k; return `M${(Math.cos(a) * r1).toFixed(1)} ${(Math.sin(a) * r1).toFixed(1)}L${(Math.cos(a) * r2).toFixed(1)} ${(Math.sin(a) * r2).toFixed(1)}`; }).join("");
    const ring = (r: number, w: number, col: string) => stroke(`M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, col, w);
    return block(0, 0, 144, 22, "#b9785a") + row(0, 11, 13, (x) => arch(x, 4, 7, 13, "#8d5442")) + box(0, 22, 148, 4, l) + block(0, 26, 132, 78, c) + box(0, 104, 138, 5, l) + row(0, 12, 11, (x) => dome(x, 109, 8, 9, c, "")) + at(0, 62, circle(0, 0, 45, "#a8694e") + g("ds-spin", ring(42, 6, l) + ring(33, 1.8, l) + stroke(spokes(9, 42, 8), l, 4.4) + stroke(spokes(9, 40, 8, 0.5), l, 1.8) + Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return circle(Math.cos(a) * 25, Math.sin(a) * 25, 4.6, l) + circle(Math.cos(a) * 25, Math.sin(a) * 25, 2, c); }).join("") + circle(0, 0, 10, l) + circle(0, 0, 5, c)));
  },
  dhauli: () =>
    path("M-90 0Q0 24 90 0Z", "#7fb069") + taper(0, 9, 118, 106, 10, "#ded6e6") + block(0, 19, 94, 13, WHITE) + row(0, 9, 10.4, (x) => box(x, 32, 3, 6, "#ded6e6")) + path("M-37 32C-41 72 -22 84 0 84S41 72 37 32Z", "#fffdf8") + path("M10 32Q20 68 0 84C22 84 41 72 37 32Z", "", 'class="ds-s"') + arch(0, 32, 22, 30, "#c5bfcc") + at(0, 33, buddha(0, 0, 0.23, GOLD)) + block(0, 84, 17, 8, WHITE) + Array.from({ length: 5 }, (_, i) => ellipse(0, 95 + i * 6, 13 - i * 2, 2.4, "#f4eef6") + box(0, 92 + i * 6, 3, 6, "#ded6e6")).join("") + finial(0, 121, 10) + row(0, 2, 92, (x) => path(`M${x - 8} 18Q${x - 10} 34 ${x} 40Q${x + 10} 34 ${x + 8} 18Z`, "#e8b877") + circle(x, 38, 6, "#d99a4e")),
};
