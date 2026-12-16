// Browsers keep /data files for a day (except the featured picks, which vercel.json
// has them recheck on every visit). Bump this when a release changes what the
// page code expects from them (like renaming a category), so returning visitors
// don't pair the new code with yesterday's files.
const DATA_VERSION = '2026-12-16a'

export const dataUrl = path => `/data/${path}?v=${DATA_VERSION}`
