/* Illustration and Scene SVG markup, copied verbatim from studypilot-design-system/components/bundle.js. Do not redraw. */
import type { IllustrationName, SceneName } from "./types";

export const ART: Record<IllustrationName, string> = {
  book: '<path class="a-cobalt" d="M14 40V94c16-5 34-5 46 3 12-8 30-8 46-3V40"/>' +
    '<g class="a-page"><path class="a-paper" d="M60 38c-12-8-30-8-42-4v54c12-4 30-4 42 4Z"/>' +
    '<path class="a-sky" d="M60 38c12-8 30-8 42-4v54c-12-4-30-4-42 4Z"/></g>' +
    '<path class="a-none" d="M28 48h22M28 57h22M28 66h16"/>' +
    '<circle class="a-sun a-twinkle" cx="80" cy="55" r="8"/><path class="a-none" d="M70 72h22"/>' +
    '<path class="a-coral" d="M88 31v20l4-4 4 4V30"/>',
  clock: '<path class="a-none" d="M42 96l-8 10M78 96l8 10M48 21q12-8 24 0"/>' +
    '<circle class="a-coral" cx="34" cy="31" r="12"/><circle class="a-coral" cx="86" cy="31" r="12"/>' +
    '<circle class="a-sun" cx="60" cy="64" r="38"/><circle class="a-paper" cx="60" cy="64" r="28"/>' +
    '<path class="a-none" d="M60 40v5M60 83v5M36 64h5M79 64h5"/>' +
    '<path class="a-none a-hour" d="M60 64l11 6"/><path class="a-none a-hand" d="M60 64V46"/>' +
    '<circle class="a-line-fill" cx="60" cy="64" r="3.5"/>',
  cards: '<rect class="a-lilac" x="26" y="26" width="58" height="76" rx="10" transform="rotate(-14 55 64)"/>' +
    '<rect class="a-sage" x="30" y="24" width="58" height="76" rx="10" transform="rotate(-4 59 62)"/>' +
    '<g class="a-card-front"><rect class="a-paper" x="36" y="22" width="58" height="76" rx="10" transform="rotate(7 65 60)"/>' +
    '<path class="a-none" d="M50 44l26 3M48 56l20 2"/>' +
    '<circle class="a-mint" cx="70" cy="80" r="11"/><path class="a-none" d="M65 80l4 4 7-8"/></g>',
  plane: '<path class="a-none a-trail" d="M6 102C22 98 30 86 44 82s16-4 22-10"/>' +
    '<g class="a-fly"><path class="a-paper" d="M30 56l74-32-40 42Z"/>' +
    '<path class="a-sky" d="M64 66l40-42-26 72Z"/><path class="a-cobalt" d="M64 66l-6 18 12-10Z"/></g>',
  trophy: '<path class="a-none" d="M38 32c-15 0-15 22 2 22M82 32c15 0 15 22-2 22"/>' +
    '<path class="a-sun" d="M38 22h44v30c0 14-10 22-22 22s-22-8-22-22Z"/>' +
    '<path class="a-paper a-twinkle" d="M60 34l3.5 7 7.5 1-5.5 5 1.5 7.5-7-3.8-7 3.8 1.5-7.5-5.5-5 7.5-1Z"/>' +
    '<rect class="a-sun" x="54" y="74" width="12" height="12"/><rect class="a-cobalt" x="40" y="86" width="40" height="14" rx="4"/>',
  bulb: '<g class="a-rays"><path class="a-none" d="M60 4v7M24 15l5 5M96 15l-5 5M12 48h7M101 48h7"/></g>' +
    '<path class="a-sun a-glow" d="M60 20c-18 0-28 14-28 28 0 12 8 18 13 26v10h30V74c5-8 13-14 13-26 0-14-10-28-28-28Z"/>' +
    '<path class="a-none" d="M52 62l4-8 4 8 4-8 4 8"/>' +
    '<rect class="a-sage" x="45" y="84" width="30" height="8" rx="3"/><rect class="a-sage" x="47" y="92" width="26" height="8" rx="3"/>' +
    '<path class="a-line-fill" d="M54 100h12l-3 6h-6Z"/>',
  target: '<circle class="a-paper" cx="54" cy="66" r="40"/><circle class="a-coral" cx="54" cy="66" r="29"/>' +
    '<circle class="a-paper" cx="54" cy="66" r="18"/><circle class="a-coral" cx="54" cy="66" r="7"/>' +
    '<g class="a-arrow"><path class="a-none" d="M54 66L98 22"/><path class="a-cobalt" d="M94 26l2-14 10 4-6 4 6 6-12 0Z"/></g>',
  notebook: '<rect class="a-sage" x="22" y="18" width="60" height="84" rx="8"/>' +
    '<rect class="a-paper" x="34" y="30" width="40" height="22" rx="4"/><path class="a-none" d="M40 64h30M40 74h30M40 84h20"/>' +
    '<circle class="a-paper" cx="22" cy="32" r="4"/><circle class="a-paper" cx="22" cy="48" r="4"/><circle class="a-paper" cx="22" cy="64" r="4"/><circle class="a-paper" cx="22" cy="80" r="4"/>' +
    '<g class="a-pencil"><g transform="rotate(28 92 64)"><rect class="a-coral" x="86" y="22" width="12" height="10" rx="3"/>' +
    '<rect class="a-sun" x="86" y="32" width="12" height="52"/><path class="a-paper" d="M86 84h12l-6 14Z"/><path class="a-line-fill" d="M90.3 94h3.4L92 98Z"/></g></g>',
  student: '<circle class="a-sun" cx="60" cy="60" r="56" data-bg=""/>' +
    '<path class="a-cobalt" d="M24 118c0-22 16-32 36-32s36 10 36 32Z"/><rect class="a-skin" x="52" y="72" width="16" height="16"/>' +
    '<circle class="a-skin" cx="60" cy="56" r="24"/>' +
    '<path class="a-line-fill" d="M35 56c-3-22 12-30 26-30 15 0 27 10 24 30-6-8-14-12-22-11-9 1-18 1-28 11Z"/>' +
    '<g class="a-eyes"><circle class="a-line-fill" cx="51" cy="60" r="2.8"/><circle class="a-line-fill" cx="69" cy="60" r="2.8"/></g>' +
    '<path class="a-none" d="M53 68q7 6 14 0"/><circle class="a-coral a-nostroke" cx="45" cy="66" r="3.5"/><circle class="a-coral a-nostroke" cx="75" cy="66" r="3.5"/>',
  mentor: '<circle class="a-lilac" cx="60" cy="60" r="56" data-bg=""/>' +
    '<path class="a-coral" d="M24 118c0-22 16-32 36-32s36 10 36 32Z"/><rect class="a-skin-deep" x="52" y="72" width="16" height="16"/>' +
    '<circle class="a-line-fill" cx="60" cy="24" r="10"/><circle class="a-skin-deep" cx="60" cy="56" r="24"/>' +
    '<path class="a-line-fill" d="M36 54c0-18 10-26 24-26s24 8 24 26c-4-10-14-14-24-14s-20 4-24 14Z"/>' +
    '<g class="a-eyes"><circle class="a-line-fill" cx="51" cy="59" r="2.5"/><circle class="a-line-fill" cx="69" cy="59" r="2.5"/></g>' +
    '<circle class="a-none" cx="51" cy="59" r="7"/><circle class="a-none" cx="69" cy="59" r="7"/><path class="a-none" d="M58 59h4"/>' +
    '<path class="a-none" d="M53 69q7 5 14 0"/>',
  video: '<path class="a-cobalt" d="M50 88h20l4 12H46Z"/><rect class="a-sky" x="14" y="24" width="92" height="64" rx="10"/>' +
    '<path class="a-none" d="M26 78h68"/><circle class="a-sun" cx="46" cy="78" r="4.5"/>' +
    '<g class="a-twinkle"><circle class="a-coral" cx="60" cy="52" r="16"/><path class="a-paper" d="M55 44l14 8-14 8Z"/></g>',
  link: '<g transform="rotate(-40 60 60)"><g class="a-nudge-a"><rect class="a-sun" x="14" y="45" width="52" height="30" rx="15"/><rect class="a-paper" x="25" y="54" width="30" height="12" rx="6"/></g>' +
    '<g class="a-nudge-b"><rect class="a-cobalt" x="54" y="45" width="52" height="30" rx="15"/><rect class="a-paper" x="65" y="54" width="30" height="12" rx="6"/></g></g>',
  assignment: '<rect class="a-cobalt" x="24" y="20" width="68" height="86" rx="10"/><rect class="a-paper" x="32" y="30" width="52" height="68" rx="4"/>' +
    '<rect class="a-sun" x="44" y="13" width="28" height="14" rx="5"/>' +
    '<rect class="a-mint" x="39" y="41" width="10" height="10" rx="2"/><path class="a-none" d="M41.5 46l2 2 3.5-4M55 46h22"/>' +
    '<rect class="a-mint" x="39" y="57" width="10" height="10" rx="2"/><path class="a-none" d="M41.5 62l2 2 3.5-4M55 62h18"/>' +
    '<rect class="a-paper" x="39" y="73" width="10" height="10" rx="2"/><path class="a-none" d="M55 78h14"/>' +
    '<g class="a-twinkle"><circle class="a-coral" cx="92" cy="94" r="13"/><path class="a-none" d="M92 87v7l5 3"/></g>',
  quiz: '<rect class="a-lilac" x="18" y="22" width="76" height="84" rx="12" transform="rotate(-6 56 64)"/><rect class="a-paper" x="26" y="24" width="64" height="76" rx="8"/>' +
    '<path class="a-none" d="M36 38h34"/>' +
    '<circle class="a-paper" cx="41" cy="55" r="5"/><path class="a-none" d="M53 55h26"/>' +
    '<circle class="a-mint" cx="41" cy="70" r="5"/><path class="a-none" d="M53 70h22"/>' +
    '<circle class="a-paper" cx="41" cy="85" r="5"/><path class="a-none" d="M53 85h28"/>' +
    '<g class="a-twinkle"><circle class="a-sun" cx="92" cy="28" r="15"/><path class="a-none" d="M86.5 24.5c0-4 2.5-6.5 5.5-6.5s5.5 2.2 5.5 5.2c0 3.6-5.5 4.3-5.5 8"/><circle class="a-line-fill" cx="92" cy="37" r="1.6"/></g>',
  heart: '<g class="a-beat"><path class="a-coral" d="M60 100C26 78 14 60 14 42c0-14 11-24 24-24 10 0 18 6 22 14 4-8 12-14 22-14 13 0 24 10 24 24 0 18-12 36-46 58Z"/>' +
    '<path class="a-shine" d="M28 44c0-8 5-13 12-13"/></g>' +
    '<g class="a-rays"><path class="a-none" d="M104 10v10M99 15h10M14 84v8M10 88h8"/></g>',
  bell: '<g class="a-ring"><path class="a-sun" d="M60 20c-17 0-27 13-27 31v19l-10 14h74L87 70V51c0-18-10-31-27-31Z"/>' +
    '<circle class="a-coral" cx="60" cy="16" r="5"/><circle class="a-coral" cx="60" cy="93" r="8"/><path class="a-shine" d="M44 50c0-8 4-14 10-16"/></g>' +
    '<g class="a-twinkle"><circle class="a-coral" cx="90" cy="26" r="11"/></g>',
  phone: '<rect class="a-cobalt" x="30" y="8" width="58" height="104" rx="12"/><rect class="a-sky" x="37" y="20" width="44" height="76" rx="5"/>' +
    '<rect class="a-paper" x="47" y="36" width="24" height="24" rx="7"/><path class="a-cobalt" d="M52 48l13-6-5 13-2-5Z"/>' +
    '<path class="a-none" d="M44 72h30M44 82h20M52 104h14"/>' +
    '<g class="a-twinkle"><circle class="a-sun" cx="88" cy="84" r="13"/><path class="a-none" d="M88 78v12M82 84h12"/></g>'
};

function cloud(x: number, y: number, s: number, cls?: string): string {
  return '<g class="' + (cls || "a-drift") + '"><path class="a-paper" transform="translate(' + x + ' ' + y + ') scale(' + s + ')" d="M14 52h92a20 20 0 0 0 0-40 28 28 0 0 0-52-8 22 22 0 0 0-40 14 17 17 0 0 0 0 34Z"/></g>';
}
function sparkle(x: number, y: number, s?: number): string {
  return '<g transform="translate(' + x + ' ' + y + ') scale(' + (s || 1) + ')"><path class="a-sun a-twinkle" d="M0-12C1.5-3 3-1.5 12 0 3 1.5 1.5 3 0 12-1.5 3-3 1.5-12 0-3-1.5-1.5-3 0-12Z"/></g>';
}
function bookStack(x: number, y: number): string {
  return '<g transform="translate(' + x + ' ' + y + ')">' +
    '<rect class="a-cobalt" x="0" y="54" width="124" height="28" rx="5"/><path class="a-paper" d="M112 58h8v20h-8Z"/><path class="a-none" d="M14 68h80"/>' +
    '<rect class="a-coral" x="10" y="28" width="104" height="26" rx="5"/><path class="a-paper" d="M102 32h8v18h-8Z"/><path class="a-none" d="M22 41h62"/>' +
    '<rect class="a-lilac" x="4" y="4" width="112" height="24" rx="5"/><path class="a-paper" d="M104 8h8v16h-8Z"/><path class="a-none" d="M16 16h70"/></g>';
}
function mug(x: number, y: number, cls?: string): string {
  return '<g transform="translate(' + x + ' ' + y + ')">' +
    '<g class="a-steam"><path class="a-none" d="M10 -6c-5-7 5-9 0-17M22 -6c-5-7 5-9 0-17"/></g>' +
    '<path class="a-none" d="M32 8c12 0 12 16 0 16"/><rect class="' + (cls || "a-coral") + '" x="0" y="0" width="34" height="32" rx="7"/></g>';
}
function plant(x: number, y: number): string {
  return '<g transform="translate(' + x + ' ' + y + ')">' +
    '<g class="a-sway"><path class="a-sage" d="M24 2C6-4-4-26 6-42c18 8 24 28 18 44Z"/><path class="a-sage" d="M26 2c4-20 22-30 38-22-6 18-22 26-38 22Z"/><path class="a-none" d="M25 2v-30"/></g>' +
    '<path class="a-coral" d="M4 2h44l-6 34H10Z"/><path class="a-none" d="M6 12h40"/></g>';
}
const PLANE_NO_TRAIL = function (): string { return ART.plane.replace(/<path class="a-none a-trail"[^>]*\/>/, "").replace('class="a-fly"', 'class="a-rest"'); };
export const SCENES: Record<SceneName, () => string> = {
  home: function () {
    return '<circle class="a-sun a-glow" cx="400" cy="72" r="40"/>' +
      cloud(30, 40, 1) + cloud(300, 120, .75, "a-drift-slow") + cloud(150, 8, .6, "a-drift-slow") +
      '<path class="a-none a-route" d="M70 236C110 200 140 226 176 196"/>' +
      '<ellipse class="a-ground" cx="240" cy="288" rx="210" ry="9"/>' +
      '<rect class="a-sage" x="28" y="262" width="424" height="20" rx="10"/>' +
      '<g transform="translate(40 168) scale(.88)">' + ART.book + '</g>' +
      mug(206, 230) + bookStack(312, 180) +
      '<g transform="translate(160 6) scale(1.45)">' + ART.plane + '</g>' +
      sparkle(120, 140, .9) + sparkle(456, 160, .7) + sparkle(184, 44, .6);
  },
  signin: function () {
    return '<circle class="a-sky" cx="240" cy="150" r="128"/>' +
      cloud(26, 58, .7) + sparkle(446, 140, .8) + sparkle(112, 96, .6) +
      '<ellipse class="a-ground" cx="240" cy="288" rx="210" ry="9"/>' +
      '<rect class="a-sage" x="28" y="262" width="424" height="20" rx="10"/>' +
      plant(64, 226) +
      '<rect class="a-cobalt" x="146" y="112" width="188" height="128" rx="14"/><rect class="a-paper" x="158" y="124" width="164" height="104" rx="7"/>' +
      '<rect class="a-cobalt" x="222" y="138" width="36" height="36" rx="10"/><path class="a-paper" d="M230 157l20-9-7 20-3-7Z"/>' +
      '<rect class="a-sky" x="184" y="184" width="112" height="12" rx="6"/><rect class="a-sun" x="208" y="204" width="64" height="14" rx="7"/>' +
      '<path class="a-lilac" d="M124 240h232l-14 22H138Z"/>' +
      '<g class="a-twinkle"><circle class="a-mint" cx="330" cy="116" r="15"/><path class="a-none" d="M323 116l5 5 9-10"/></g>' +
      mug(376, 230, "a-sun") +
      '<g transform="translate(316 -4) scale(1.05)">' + ART.plane + '</g>';
  },
  signout: function () {
    return '<path class="a-sun a-glow" d="M396 36a38 38 0 1 0 30 62 32 32 0 1 1-30-62Z"/>' +
      sparkle(90, 54, .9) + sparkle(250, 34, .6) + sparkle(330, 120, .7) + sparkle(170, 110, .5) +
      cloud(20, 96, .7, "a-drift-slow") + cloud(330, 150, .6) +
      '<ellipse class="a-ground" cx="240" cy="288" rx="210" ry="9"/>' +
      '<rect class="a-sage" x="28" y="262" width="424" height="20" rx="10"/>' +
      '<g transform="translate(70 150)"><rect class="a-lilac" x="22" y="102" width="40" height="10" rx="4"/><path class="a-none" d="M42 102V58l26-28"/>' +
      '<path class="a-lilac" d="M54 16l44 18-18 22-38-16Z"/></g>' +
      bookStack(180, 180) +
      '<g transform="translate(196 116) rotate(-8 60 60) scale(.95)">' + PLANE_NO_TRAIL() + '</g>' +
      mug(350, 230, "a-cobalt");
  }
};
