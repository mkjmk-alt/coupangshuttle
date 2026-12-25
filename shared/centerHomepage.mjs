/** @param {string} code */
export function getCenterHomepage(code) {
  // The retired YON3 page now shares the official 용인3/5센터 timetable.
  const fc = code.toLowerCase();
  return 'https://coufc.coupang.com/' + encodeURIComponent(fc === 'yon3' ? 'yon5' : fc);
}
