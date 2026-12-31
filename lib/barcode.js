// บาร์โค้ด Code 128 เป็น SVG เครื่องยิงทั่วไปอ่านได้ ใช้ชุด B สำหรับตัวอักษร และชุด C (เลขคู่ละช่อง) ให้แท่งสั้นลงเมื่อเป็นตัวเลขยาว
const BARS = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
const START_B = 104, TO_C = 99, STOP = 106;

export function code128(text) {
  if (!/^[\x20-\x7e]{1,60}$/.test(text)) throw new Error('บาร์โค้ดใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข และเครื่องหมาย');
  const tail = /(?:\d\d){2,}$/.exec(text)?.[0] || '', head = text.slice(0, text.length - tail.length);
  const codes = [START_B, ...[...head].map((x) => x.charCodeAt(0) - 32), ...(tail ? [TO_C, ...tail.match(/\d\d/g).map(Number)] : [])];
  const check = codes.reduce((a, v, i) => a + v * Math.max(1, i), 0) % 103;
  return [...codes, check, STOP];
}
export function barcodeSvg(text, label) {
  let x = 10, d = ''; for (const w of code128(text).map((k) => BARS[k]).join('').split('').map(Number).entries()) { const [i, n] = w; if (i % 2 === 0) d += `M${x} 0h${n}v1h-${n}z`; x += n; }
  return `<svg class="bars" viewBox="0 0 ${x + 10} 1" preserveAspectRatio="none" role="img" aria-label="${label}" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
}
export { BARS };
