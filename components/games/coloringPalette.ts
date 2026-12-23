export const BASE_COLORING_PALETTE = [
  { key: 'red', rgb: [236, 84, 100] },
  { key: 'orange', rgb: [255, 157, 73] },
  { key: 'yellow', rgb: [255, 223, 91] },
  { key: 'green', rgb: [107, 196, 123] },
  { key: 'blue', rgb: [89, 169, 240] },
  { key: 'purple', rgb: [162, 129, 219] },
  { key: 'pink', rgb: [241, 150, 203] },
  { key: 'brown', rgb: [161, 119, 89] },
] as const
export const EXTRA_COLORING_PALETTE = [
  { key:'gray',rgb:[147,153,163] },
  { key:'navy',rgb:[42,67,107] },
  { key:'mint',rgb:[164,224,190] },
  { key:'lavender',rgb:[208,190,245] },
  { key:'peach',rgb:[255,190,160] },
  { key:'cream',rgb:[255,245,199] },
  { key:'teal',rgb:[35,155,158] },
  { key:'olive',rgb:[123,136,68] },
] as const
export const ALL_COLORING_PALETTE=[...BASE_COLORING_PALETTE,...EXTRA_COLORING_PALETTE]
export function swatchCheckColor(rgb:readonly[number,number,number]){
 const [r,g,b]=rgb.map(channel=>{const c=channel/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4})
 const luminance=.2126*r+.7152*g+.0722*b
 return luminance>.179?'#000000':'#ffffff'
}
